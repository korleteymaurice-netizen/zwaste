/**
 * Shared client state for zwaste: the snapshot every page reads, persistence,
 * and subscriptions. Both the local (demo) and remote (Amplify) implementations
 * write into this one snapshot, so pages do not need to know which is active.
 */
import { useSyncExternalStore } from 'react';
import { isRemoteEnabled } from './backend';
import type {
  Booking,
  BookingEvent,
  Collector,
  Notification,
  Review,
  Service,
  User,
} from '../domain/types';

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: string): Result<never> => ({ ok: false, error });

export interface BookingPhotoRecord {
  id: string;
  bookingId: string;
  s3Key: string;
  residentId: string;
  collectorId: string;
  createdAt: string;
}

export interface Db {
  version: 1;
  users: User[];
  collectors: Collector[];
  services: Service[];
  bookings: Booking[];
  events: BookingEvent[];
  reviews: Review[];
  notifications: Notification[];
  photos: BookingPhotoRecord[];
  sessionUserId: string | null;
}

export const now = () => new Date().toISOString();
export const id = () => crypto.randomUUID();

const KEY = 'zwaste.db.v1';

export function emptyDb(): Db {
  return {
    version: 1,
    users: [],
    collectors: [],
    services: [],
    bookings: [],
    events: [],
    reviews: [],
    notifications: [],
    photos: [],
    sessionUserId: null,
  };
}

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Db;
    // Snapshots saved before photos existed are upgraded in place.
    return parsed.version === 1 ? { ...emptyDb(), ...parsed } : emptyDb();
  } catch {
    return emptyDb();
  }
}

// The live backend is the source of truth. Its snapshot is never persisted in the browser.
export let db: Db = isRemoteEnabled() ? emptyDb() : load();
const listeners = new Set<() => void>();

export function commit(next: Db) {
  db = next;
  if (!isRemoteEnabled()) {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      // Storage full or unavailable: keep the in-memory state so the session still works.
    }
  }
  listeners.forEach((l) => l());
}

export function getDb(): Db {
  return db;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** React hook returning the current database snapshot. */
export function useDb(): Db {
  return useSyncExternalStore(subscribe, getDb, getDb);
}

export function currentUser(state: Db = db): User | undefined {
  return state.users.find((u) => u.id === state.sessionUserId);
}

export function collectorForUser(state: Db, userId: string): Collector | undefined {
  return state.collectors.find((c) => c.userId === userId);
}
