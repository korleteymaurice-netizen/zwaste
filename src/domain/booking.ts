import type { BookingStatus, Role } from './types';

export type Actor = { userId: string; role: Role };

/** The only legal status transitions, and who may perform each. */
export const TRANSITIONS: Record<BookingStatus, Partial<Record<BookingStatus, Role[]>>> = {
  PENDING: { ACCEPTED: ['collector'], REJECTED: ['collector'], CANCELLED: ['resident'] },
  ACCEPTED: { SCHEDULED: ['collector'], CANCELLED: ['resident'] },
  SCHEDULED: { IN_PROGRESS: ['collector'], CANCELLED: ['resident'] },
  IN_PROGRESS: { COMPLETED: ['collector'] },
  COMPLETED: {},
  REJECTED: {},
  CANCELLED: {},
};

export const ACTIVE_STATUSES: BookingStatus[] = ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS'];

export function canTransition(from: BookingStatus, to: BookingStatus, actorRole: Role): boolean {
  const allowed = TRANSITIONS[from][to];
  return allowed !== undefined && allowed.includes(actorRole);
}

export interface BookingRef {
  residentId: string;
  collectorId: string;
  status: BookingStatus;
}

export interface CollectorRef {
  id: string;
  userId: string;
}

/**
 * Checks whether an actor may move a booking to `to`.
 * Residents may only act on their own bookings; collectors only on bookings
 * addressed to their own business. Returns an error message or null.
 */
export function authorizeTransition(
  booking: BookingRef,
  collector: CollectorRef | undefined,
  to: BookingStatus,
  actor: Actor,
): string | null {
  if (actor.role === 'resident') {
    if (booking.residentId !== actor.userId) return 'You can only change your own bookings.';
  } else {
    if (!collector || collector.userId !== actor.userId || booking.collectorId !== collector.id) {
      return 'You can only manage bookings addressed to your business.';
    }
  }
  if (!canTransition(booking.status, to, actor.role)) {
    return `This booking cannot move from ${booking.status} to ${to} as a ${actor.role}.`;
  }
  return null;
}

/** A resident may review only their own completed booking, once. */
export function authorizeReview(
  booking: BookingRef,
  residentUserId: string,
  alreadyReviewed: boolean,
): string | null {
  if (booking.residentId !== residentUserId) return 'You can only review your own bookings.';
  if (booking.status !== 'COMPLETED') return 'You can review a booking after its collection is completed.';
  if (alreadyReviewed) return 'You have already reviewed this booking.';
  return null;
}

export interface ConflictCandidate {
  collectorId: string;
  collectionDate: string;
  collectionTime: string;
  status: BookingStatus;
}

/** Another active booking with the same collector, date and time blocks the slot. */
export function hasSlotConflict(
  existing: ConflictCandidate[],
  collectorId: string,
  collectionDate: string,
  collectionTime: string,
): boolean {
  return existing.some(
    (b) =>
      b.collectorId === collectorId &&
      b.collectionDate === collectionDate &&
      b.collectionTime === collectionTime &&
      ACTIVE_STATUSES.includes(b.status),
  );
}

export const STATUS_LABELS: Record<BookingStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  SCHEDULED: 'Scheduled',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

/** Timeline steps shown on booking detail pages, in order. */
export const LIFECYCLE: BookingStatus[] = ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED'];

/** Acceptance requires an available collector and a fixed price. Returns an error message or null. */
export function acceptanceError(
  availability: 'available' | 'temporarily_unavailable' | 'unavailable' | undefined,
  priceStatus: 'fixed' | 'awaiting_quote',
): string | null {
  if (availability === 'unavailable') return 'Your availability is set to unavailable. Change it before accepting requests.';
  if (priceStatus === 'awaiting_quote') return 'Provide a quotation before accepting this request.';
  return null;
}

/** Notification copy for each status change, shown to the other party. */
export const NOTIFY_TEXT: Partial<Record<BookingStatus, [string, string]>> = {
  ACCEPTED: ['Booking accepted', 'The collector accepted your request.'],
  REJECTED: ['Booking rejected', 'The collector could not accept this request.'],
  SCHEDULED: ['Collection scheduled', 'Your collection is confirmed for the requested date.'],
  IN_PROGRESS: ['Collection started', 'The collector has started your collection.'],
  COMPLETED: ['Collection completed', 'Your collection is complete. You can now leave a review.'],
  CANCELLED: ['Booking cancelled', 'The resident cancelled this booking.'],
};

/** Terminal statuses release the collector's time slot. */
export const SLOT_RELEASING_STATUSES: BookingStatus[] = ['REJECTED', 'CANCELLED'];
