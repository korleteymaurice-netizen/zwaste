/**
 * AppSync resolver entry point. Routes each mutation to its operation and
 * supplies the verified caller. The caller comes from event.identity, which
 * AppSync populates from the Cognito access token. Input is never trusted for identity.
 */
import { randomUUID } from 'node:crypto';
import * as ops from './ops';
import type { Caller, Ctx, OpError } from './ops';
import { dynamoStore } from './dynamo-store';
import { s3Media } from './s3-media';

interface ResolverEvent {
  arguments: Record<string, unknown>;
  identity?: { sub?: string } | null;
  info: { fieldName: string };
}

const ctx: Ctx = {
  store: dynamoStore,
  media: s3Media,
  now: () => new Date(),
  newId: () => randomUUID(),
};

type Handler = (ctx: Ctx, caller: Caller, args: Record<string, unknown>) => Promise<unknown>;

const routes: Record<string, Handler> = {
  registerProfile: (c, u, a) => ops.registerProfile(c, u, a.input),
  upsertCollector: (c, u, a) => ops.upsertCollector(c, u, a.input),
  upsertService: (c, u, a) => ops.upsertService(c, u, a.input),
  archiveService: (c, u, a) => ops.archiveService(c, u, String(a.serviceId)),
  createBooking: (c, u, a) => ops.createBooking(c, u, a.input),
  transitionBooking: (c, u, a) => ops.transitionBooking(c, u, String(a.bookingId), String(a.to)),
  provideQuote: (c, u, a) => ops.provideQuote(c, u, String(a.bookingId), Number(a.amount)),
  createReview: (c, u, a) => ops.createReview(c, u, a.input),
  markNotificationRead: (c, u, a) => ops.markNotificationRead(c, u, String(a.notificationId)),
  requestMediaUpload: (c, u, a) => ops.requestMediaUpload(c, u, a.input),
  commitCollectorMedia: (c, u, a) => ops.commitCollectorMedia(c, u, a.input),
  commitBookingPhoto: (c, u, a) => ops.commitBookingPhoto(c, u, a.input),
  getMediaUrl: (c, u, a) => ops.getMediaUrl(c, u, a.input),
};

export const handler = async (event: ResolverEvent): Promise<unknown> => {
  const sub = event.identity?.sub;
  if (!sub) {
    const err = new Error('Sign in to continue.');
    err.name = 'FORBIDDEN';
    throw err;
  }
  const route = routes[event.info.fieldName];
  if (!route) {
    const err = new Error(`Unknown operation ${event.info.fieldName}`);
    err.name = 'VALIDATION';
    throw err;
  }
  try {
    return await route(ctx, { sub }, event.arguments ?? {});
  } catch (err) {
    // Surface domain errors with their code; unexpected errors are logged and returned generically.
    if (err instanceof Error && err.name in { FORBIDDEN: 1, INVALID_STATE: 1, VALIDATION: 1, NOT_FOUND: 1, CONFLICT: 1 }) throw err;
    console.error('booking-ops failure', { field: event.info.fieldName, error: err });
    const generic = new Error('Something went wrong. Please try again.');
    generic.name = 'INTERNAL';
    throw generic;
  }
};

export type { OpError };
