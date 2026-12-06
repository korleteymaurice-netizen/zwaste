/**
 * DynamoDB adapter. Uses TransactWriteItems so that every op in a call commits
 * together or not at all. Conditional expressions implement the optimistic
 * checks in ops.ts (ifAbsent, expected attribute values).
 *
 * Table names come from TABLE_<Model> environment variables, set in amplify/backend.ts.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { ConditionFailedError, type Item, type Store, type TableName, type TxOp } from './ops';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

function tableName(table: TableName): string {
  const name = process.env[`TABLE_${table}`];
  if (!name) throw new Error(`Missing environment variable TABLE_${table}`);
  return name;
}

/** Builds an equality condition over attribute values, plus an optional existence guard. */
function conditionFor(expect: Record<string, unknown> | undefined, ifAbsent: boolean) {
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  const parts: string[] = [];
  if (ifAbsent) {
    names['#id'] = 'id';
    parts.push('attribute_not_exists(#id)');
  }
  Object.entries(expect ?? {}).forEach(([attr, value], i) => {
    names[`#e${i}`] = attr;
    values[`:e${i}`] = value;
    parts.push(`#e${i} = :e${i}`);
  });
  return {
    ConditionExpression: parts.length ? parts.join(' AND ') : undefined,
    ExpressionAttributeNames: Object.keys(names).length ? names : undefined,
    ExpressionAttributeValues: Object.keys(values).length ? values : undefined,
  };
}

function toTransactItem(op: TxOp) {
  if (op.op === 'put') {
    return {
      Put: {
        TableName: tableName(op.table),
        Item: op.item,
        ...conditionFor(undefined, Boolean(op.ifAbsent)),
      },
    };
  }
  if (op.op === 'update') {
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    const sets = Object.entries(op.set).map(([attr, value], i) => {
      names[`#s${i}`] = attr;
      values[`:s${i}`] = value;
      return `#s${i} = :s${i}`;
    });
    const cond = conditionFor(op.expect, false);
    return {
      Update: {
        TableName: tableName(op.table),
        Key: { id: op.id },
        UpdateExpression: `SET ${sets.join(', ')}`,
        ExpressionAttributeNames: { ...names, ...cond.ExpressionAttributeNames },
        ExpressionAttributeValues: { ...values, ...cond.ExpressionAttributeValues },
        ConditionExpression: cond.ConditionExpression,
      },
    };
  }
  const cond = conditionFor(op.expect, false);
  return {
    Delete: {
      TableName: tableName(op.table),
      Key: { id: op.id },
      ...cond,
    },
  };
}

export const dynamoStore: Store = {
  async get(table, id) {
    const out = await client.send(new GetCommand({ TableName: tableName(table), Key: { id }, ConsistentRead: true }));
    return out.Item as Item | undefined;
  },

  async transact(ops) {
    if (ops.length === 0) return;
    try {
      await client.send(new TransactWriteCommand({ TransactItems: ops.map(toTransactItem) }));
    } catch (err) {
      const reasons = (err as { CancellationReasons?: { Code?: string }[] }).CancellationReasons ?? [];
      if (reasons.some((r) => r.Code === 'ConditionalCheckFailed')) throw new ConditionFailedError();
      throw err;
    }
  },
};
