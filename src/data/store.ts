/**
 * Public data API for the pages. Every write dispatches to the active
 * implementation: the Amplify backend when configured, otherwise the local demo.
 * Pages use the same calls in both modes.
 */
import type { Actor } from '../domain/booking';
import type { BookingStatus, Booking, Collector, Review, Service, WasteCategory } from '../domain/types';
import { isRemoteEnabled } from './backend';
import * as local from './local';
import * as remote from './remote';
import { db, type Db, type Result, currentUser, collectorForUser, useDb, getDb, subscribe } from './state';
import type { BookingInput, CollectorInput, ServiceInput } from './local';

export type { Db, Result, BookingInput, CollectorInput, ServiceInput };
export { currentUser, collectorForUser, useDb, getDb, subscribe, db };
export { isGhanaPhone, formatGhanaPhone } from '../domain/phone';
export { isRemoteEnabled };

/** True when writes go to the live Amplify backend. */
export const remoteMode = (): boolean => isRemoteEnabled();

export async function saveCollectorProfile(actor: Actor, input: CollectorInput): Promise<Result<Collector>> {
  return remoteMode() ? remote.remoteSaveCollectorProfile(actor, input) : local.localSaveCollectorProfile(actor, input);
}

export async function saveService(actor: Actor, serviceId: string | null, input: ServiceInput): Promise<Result<Service>> {
  return remoteMode() ? remote.remoteSaveService(actor, serviceId, input) : local.localSaveService(actor, serviceId, input);
}

/** "Remove" archives in remote mode, so booking history stays intact. Local demo removes when no bookings exist. */
export async function deleteService(actor: Actor, serviceId: string): Promise<Result> {
  return remoteMode() ? remote.remoteArchiveService(actor, serviceId) : local.localDeleteService(actor, serviceId);
}

export async function createBooking(actor: Actor, collectorId: string, input: BookingInput): Promise<Result<Booking>> {
  return remoteMode() ? remote.remoteCreateBooking(actor, collectorId, input) : local.localCreateBooking(actor, collectorId, input);
}

export async function transitionBooking(actor: Actor, bookingId: string, to: BookingStatus): Promise<Result<Booking>> {
  return remoteMode() ? remote.remoteTransitionBooking(actor, bookingId, to) : local.localTransitionBooking(actor, bookingId, to);
}

export async function provideQuote(actor: Actor, bookingId: string, amount: number): Promise<Result<Booking>> {
  return remoteMode() ? remote.remoteProvideQuote(actor, bookingId, amount) : local.localProvideQuote(actor, bookingId, amount);
}

export async function createReview(actor: Actor, bookingId: string, rating: number, comment: string): Promise<Result<Review>> {
  return remoteMode() ? remote.remoteCreateReview(actor, bookingId, rating, comment) : local.localCreateReview(actor, bookingId, rating, comment);
}

/** Sample listings are a local demo feature. They cannot be created on the live service, because they need real owner accounts. */
export async function loadSampleListings(): Promise<Result<number>> {
  if (remoteMode()) return { ok: false, error: 'Sample listings are not available on the live service.' };
  return local.localLoadSampleListings();
}

/** Demo sign-in and sign-up. Remote mode uses `remoteAuth` (password, email confirmation, recovery). */
export { localSignUp as signUpLocal, localSignIn as signInLocal } from './local';

/** Cognito flows. Only called when remoteMode() is true. */
export const remoteAuth = {
  signUp: remote.remoteSignUp,
  confirmSignUp: remote.remoteConfirmSignUp,
  signIn: remote.remoteSignIn,
  completeProfile: remote.remoteCompleteProfile,
  resetPassword: remote.remoteResetPassword,
  confirmResetPassword: remote.remoteConfirmResetPassword,
  needsProfile: remote.needsProfile,
};

export type MediaImageKind = 'PROFILE' | 'COVER';

/** Media goes to the live service only. The demo has no file storage. */
export async function uploadCollectorMedia(kind: MediaImageKind, file: File): Promise<Result<Collector>> {
  if (!remoteMode()) return { ok: false, error: 'Image uploads are available on the live service.' };
  return remote.remoteUploadCollectorMedia(kind, file);
}

export async function uploadBookingPhoto(bookingId: string, file: File): Promise<Result> {
  if (!remoteMode()) return { ok: false, error: 'Photo uploads are available on the live service.' };
  return remote.remoteUploadBookingPhoto(bookingId, file);
}

export async function mediaUrl(target: { key: string } | { bookingPhotoId: string }): Promise<Result<string>> {
  if (!remoteMode()) return { ok: false, error: 'Media is available on the live service.' };
  return remote.remoteMediaUrl(target);
}

/** Restores the signed-in session from the live backend on page load. */
export async function restoreSession(): Promise<void> {
  if (remoteMode()) await remote.refreshRemote();
}

export async function signOutCurrent(): Promise<void> {
  if (remoteMode()) {
    await remote.remoteSignOut();
  } else {
    local.localSignOut();
  }
}

// ---------- Derived, computed only from records ----------

export interface Impact {
  completedCollections: number;
  activeCollectors: number;
  neighbourhoodsServed: number;
  wasteCategoriesCollected: number;
}

export function computeImpact(state: Db): Impact {
  const completed = state.bookings.filter((b) => b.status === 'COMPLETED');
  const activeCollectorIds = new Set(state.services.filter((s) => s.active).map((s) => s.collectorId));
  const neighbourhoods = new Set(
    state.collectors.filter((c) => activeCollectorIds.has(c.id)).flatMap((c) => c.serviceAreas),
  );
  return {
    completedCollections: completed.length,
    activeCollectors: activeCollectorIds.size,
    neighbourhoodsServed: neighbourhoods.size,
    wasteCategoriesCollected: new Set<WasteCategory>(completed.map((b) => b.wasteCategory)).size,
  };
}

export function averageRating(state: Db, collectorId: string): { average: number; count: number } | null {
  const rs = state.reviews.filter((r) => r.collectorId === collectorId);
  if (rs.length === 0) return null;
  return { average: rs.reduce((s, r) => s + r.rating, 0) / rs.length, count: rs.length };
}

export function startingPrice(state: Db, collectorId: string): number | null {
  const prices = state.services
    .filter((s) => s.collectorId === collectorId && s.active && s.price !== null)
    .map((s) => s.price as number);
  return prices.length ? Math.min(...prices) : null;
}
