import { defineFunction } from '@aws-amplify/backend';

/**
 * Trusted server-side operations for every write in zwaste:
 * profiles, collectors, services, bookings, quotes, reviews, notifications and media.
 * Clients never write these tables directly.
 */
export const bookingOps = defineFunction({
  name: 'booking-ops',
  entry: './handler.ts',
  timeoutSeconds: 15,
  memoryMB: 512,
});
