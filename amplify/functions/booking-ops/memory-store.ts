/**
 * In-memory Store with the same conditional-write semantics as the DynamoDB adapter:
 * all conditions are checked before any write, and a failed condition writes nothing.
 * Used by unit tests. It proves the logic, not the DynamoDB behaviour itself;
 * that is covered by the deployed integration tests.
 */
import { ConditionFailedError, type Item, type Store, type TableName, type TxOp } from './ops';

export class MemoryStore implements Store {
  readonly tables = new Map<TableName, Map<string, Item>>();

  private table(name: TableName) {
    let t = this.tables.get(name);
    if (!t) {
      t = new Map();
      this.tables.set(name, t);
    }
    return t;
  }

  async get(table: TableName, id: string): Promise<Item | undefined> {
    const item = this.table(table).get(id);
    return item ? structuredClone(item) : undefined;
  }

  async transact(ops: TxOp[]): Promise<void> {
    // 1. Check every condition against the current state before writing anything.
    for (const op of ops) {
      const current = this.table(op.table).get(op.op === 'put' ? op.item.id : op.id);
      if (op.op === 'put' && op.ifAbsent && this.table(op.table).has(op.item.id)) throw new ConditionFailedError();
      if ((op.op === 'update' || op.op === 'delete') && op.expect) {
        if (!current) throw new ConditionFailedError();
        for (const [attr, value] of Object.entries(op.expect)) {
          if (current[attr] !== value) throw new ConditionFailedError();
        }
      }
      if (op.op === 'update' && !current) throw new ConditionFailedError();
    }
    // 2. Apply all writes.
    for (const op of ops) {
      const t = this.table(op.table);
      if (op.op === 'put') {
        t.set(op.item.id, structuredClone(op.item));
      } else if (op.op === 'update') {
        const current = t.get(op.id) as Item;
        t.set(op.id, { ...current, ...op.set });
      } else {
        t.delete(op.id);
      }
    }
  }
}
