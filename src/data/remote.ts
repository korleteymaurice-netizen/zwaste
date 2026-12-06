/**
 * Remote (Amplify) implementation of the zwaste data operations.
 *
 * Reads come from the owner- and authenticated-rules on the Amplify models.
 * Writes are custom mutations handled by booking-ops, which enforces every rule
 * on the server. This module never decides prices, roles or ownership: it sends
 * the user's intent and then refreshes the local snapshot from the server's answer.
 */
import { generateClient } from 'aws-amplify/data';
import { fetchUserAttributes, getCurrentUser, signIn, signOut, signUp, confirmSignUp, resetPassword, confirmResetPassword } from 'aws-amplify/auth';
import type { Schema } from '../../amplify/data/resource';
import type { Actor } from '../domain/booking';
import type { Availability, Booking, BookingStatus, Collector, PricingType, Review, Role, Service, User, WasteCategory, VerificationStatus } from '../domain/types';
import { commit, db, emptyDb, fail, ok, type BookingPhotoRecord, type Db, type Result } from './state';
import type { BookingInput, CollectorInput, ServiceInput } from './local';

type Client = ReturnType<typeof generateClient<Schema>>;
let client: Client | undefined;
function api(): Client {
  client ??= generateClient<Schema>();
  return client;
}

const PENDING_PROFILE_KEY = 'zwaste.pendingProfile';

// ---------- Mapping: server rows to the snapshot types the pages use ----------

function toCollector(row: Schema['Collector']['type'], areas: string[]): Collector {
  return {
    id: row.id,
    userId: row.id,
    businessName: row.businessName,
    contactName: row.contactName ?? '',
    phone: row.phone,
    email: row.email ?? '',
    description: row.description,
    categories: (row.categories ?? []) as WasteCategory[],
    serviceAreas: areas,
    operatingHours: row.operatingHours ?? '',
    availability: row.availability as Availability,
    verificationStatus: row.verificationStatus as VerificationStatus,
    registrationNumber: row.registrationNumber ?? undefined,
    isSample: Boolean(row.isSample),
    profileImageKey: row.profileImageKey ?? null,
    coverImageKey: row.coverImageKey ?? null,
    createdAt: row.createdAt,
  };
}

function toService(row: Schema['Service']['type']): Service {
  return {
    id: row.id,
    collectorId: row.collectorId,
    name: row.name,
    category: row.category as WasteCategory,
    description: row.description ?? '',
    limitations: row.limitations ?? '',
    pricingType: row.pricingType as PricingType,
    price: row.price ?? null,
    active: Boolean(row.active),
  };
}

function toBooking(row: Schema['Booking']['type']): Booking {
  return {
    id: row.id,
    residentId: row.residentSub,
    collectorId: row.collectorId,
    serviceId: row.serviceId,
    collectionAddress: row.collectionAddress,
    neighbourhood: row.neighbourhood,
    wasteCategory: row.wasteCategory as WasteCategory,
    quantity: row.quantity,
    collectionDate: row.collectionDate,
    collectionTime: row.collectionTime,
    price: row.price ?? null,
    priceStatus: row.priceStatus as 'fixed' | 'awaiting_quote',
    status: row.status as BookingStatus,
    instructions: row.instructions ?? '',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ---------- Refresh ----------

/** Loads everything this user may see into the shared snapshot. */
export async function refreshRemote(): Promise<void> {
  const c = api();
  let sub: string | undefined;
  let email = '';
  try {
    sub = (await getCurrentUser()).userId;
    email = (await fetchUserAttributes()).email ?? '';
  } catch {
    commit(emptyDb());
    return;
  }

  // Each list is independent: one denied list does not blank the whole app.
  const list = async <T>(fn: () => Promise<{ data: T[]; errors?: unknown[] }>): Promise<T[]> => {
    try {
      const { data } = await fn();
      return data;
    } catch {
      return [];
    }
  };

  const [profiles, collectors, areas, services, bookings, events, reviews, notifications, photos] = await Promise.all([
    list(() => c.models.UserProfile.list()),
    list(() => c.models.Collector.list()),
    list(() => c.models.ServiceArea.list()),
    list(() => c.models.Service.list()),
    list(() => c.models.Booking.list()),
    list(() => c.models.BookingEvent.list()),
    list(() => c.models.Review.list()),
    list(() => c.models.Notification.list()),
    list(() => c.models.BookingPhoto.list()),
  ]);

  const mine = profiles.find((p) => p.sub === sub);
  const users: User[] = mine
    ? [{ id: mine.sub, email, fullName: mine.fullName, phone: mine.phone, role: mine.role as Role, createdAt: mine.createdAt }]
    : [];

  const next: Db = {
    ...emptyDb(),
    users,
    collectors: collectors.map((row) => toCollector(row, areas.filter((a) => a.collectorId === row.id).map((a) => a.neighbourhood))),
    services: services.map(toService),
    bookings: bookings.map(toBooking),
    events: events.map((e) => ({
      id: e.id,
      bookingId: e.bookingId,
      previousStatus: (e.previousStatus ?? null) as BookingStatus | null,
      newStatus: e.newStatus as BookingStatus,
      changedByUserId: e.changedByUserSub,
      createdAt: e.createdAt,
    })),
    reviews: reviews.map((r) => ({
      id: r.id,
      bookingId: r.bookingId,
      residentId: r.residentSub,
      collectorId: r.collectorId,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
    })) as Review[],
    notifications: notifications.map((n) => ({ id: n.id, userId: n.userSub, title: n.title, message: n.message, read: Boolean(n.read), createdAt: n.createdAt })),
    photos: photos.map((p): BookingPhotoRecord => ({ id: p.id, bookingId: p.bookingId, s3Key: p.s3Key, residentId: p.residentSub, collectorId: p.collectorSub, createdAt: p.createdAt })),
    sessionUserId: sub ?? null,
  };
  commit(next);
}

/** True when the signed-in user has no server-side profile yet. */
export function needsProfile(): boolean {
  return db.sessionUserId !== null && db.users.length === 0;
}

// ---------- Auth ----------

export async function remoteSignUp(input: { email: string; password: string; fullName: string; phone: string; role: Role }): Promise<Result<{ needsConfirmation: boolean }>> {
  try {
    const res = await signUp({
      username: input.email.trim().toLowerCase(),
      password: input.password,
      options: { userAttributes: { email: input.email.trim().toLowerCase(), name: input.fullName.trim() } },
    });
    // Remember the chosen role until the profile is created after sign-in. The server still validates it.
    sessionStorage.setItem(PENDING_PROFILE_KEY, JSON.stringify({ role: input.role, fullName: input.fullName.trim(), phone: input.phone }));
    return ok({ needsConfirmation: res.nextStep.signUpStep !== 'DONE' });
  } catch (err) {
    return fail(messageOf(err));
  }
}

export async function remoteConfirmSignUp(email: string, code: string): Promise<Result> {
  try {
    await confirmSignUp({ username: email.trim().toLowerCase(), confirmationCode: code.trim() });
    return ok(undefined);
  } catch (err) {
    return fail(messageOf(err));
  }
}

export async function remoteSignIn(email: string, password: string): Promise<Result<{ needsConfirmation: boolean }>> {
  try {
    const res = await signIn({ username: email.trim().toLowerCase(), password });
    if (res.nextStep.signInStep === 'CONFIRM_SIGN_UP') return ok({ needsConfirmation: true });
    await completePendingProfile();
    await refreshRemote();
    return ok({ needsConfirmation: false });
  } catch (err) {
    return fail(messageOf(err));
  }
}

/** Creates the server profile from the role chosen at sign-up, if one is waiting. */
async function completePendingProfile(): Promise<void> {
  const raw = sessionStorage.getItem(PENDING_PROFILE_KEY);
  if (!raw) return;
  try {
    const pending = JSON.parse(raw) as { role: Role; fullName: string; phone: string };
    const res = await api().mutations.registerProfile({ input: JSON.stringify(pending) });
    if (!res.errors?.length) sessionStorage.removeItem(PENDING_PROFILE_KEY);
  } catch {
    // Leave it for the complete-profile screen to handle.
  }
}

export async function remoteCompleteProfile(role: Role, fullName: string, phone: string): Promise<Result> {
  const res = await api().mutations.registerProfile({ input: JSON.stringify({ role, fullName: fullName.trim(), phone }) });
  if (res.errors?.length) return fail(res.errors[0]!.message);
  sessionStorage.removeItem(PENDING_PROFILE_KEY);
  await refreshRemote();
  return ok(undefined);
}

export async function remoteSignOut(): Promise<void> {
  try {
    await signOut();
  } finally {
    commit(emptyDb());
  }
}

export async function remoteResetPassword(email: string): Promise<Result> {
  try {
    await resetPassword({ username: email.trim().toLowerCase() });
    return ok(undefined);
  } catch (err) {
    return fail(messageOf(err));
  }
}

export async function remoteConfirmResetPassword(email: string, code: string, newPassword: string): Promise<Result> {
  try {
    await confirmResetPassword({ username: email.trim().toLowerCase(), confirmationCode: code.trim(), newPassword });
    return ok(undefined);
  } catch (err) {
    return fail(messageOf(err));
  }
}

// ---------- Data operations ----------

async function mutate<T>(p: PromiseLike<{ data?: T | null; errors?: { message: string }[] }>): Promise<Result<NonNullable<T>>> {
  const res = await p;
  if (res.errors?.length) return fail(res.errors[0]!.message);
  if (res.data == null) return fail('No response from the server. Try again.');
  return ok(res.data as NonNullable<T>);
}

export async function remoteSaveCollectorProfile(_actor: Actor, input: CollectorInput): Promise<Result<Collector>> {
  const r = await mutate(api().mutations.upsertCollector({ input: JSON.stringify(input) }));
  if (!r.ok) return r;
  await refreshRemote();
  const savedId = r.value.id;
  const saved = db.collectors.find((c) => c.id === savedId);
  return saved ? ok(saved) : fail('Your profile could not be loaded. Refresh and try again.');
}

export async function remoteSaveService(_actor: Actor, serviceId: string | null, input: ServiceInput): Promise<Result<Service>> {
  const r = await mutate(api().mutations.upsertService({ input: JSON.stringify({ ...input, serviceId: serviceId ?? undefined }) }));
  if (!r.ok) return r;
  await refreshRemote();
  return ok(toService(r.value));
}

export async function remoteArchiveService(_actor: Actor, serviceId: string): Promise<Result> {
  const r = await mutate(api().mutations.archiveService({ serviceId }));
  if (!r.ok) return r;
  await refreshRemote();
  return ok(undefined);
}

export async function remoteCreateBooking(_actor: Actor, collectorId: string, input: BookingInput): Promise<Result<Booking>> {
  // The client sends intent only. The server takes the price from the service and sets the resident.
  const r = await mutate(api().mutations.createBooking({ input: JSON.stringify({ ...input, collectorId }) }));
  if (!r.ok) return r;
  await refreshRemote();
  return ok(toBooking(r.value));
}

export async function remoteTransitionBooking(_actor: Actor, bookingId: string, to: BookingStatus): Promise<Result<Booking>> {
  const r = await mutate(api().mutations.transitionBooking({ bookingId, to }));
  if (!r.ok) return r;
  await refreshRemote();
  return ok(toBooking(r.value));
}

export async function remoteProvideQuote(_actor: Actor, bookingId: string, amount: number): Promise<Result<Booking>> {
  const r = await mutate(api().mutations.provideQuote({ bookingId, amount }));
  if (!r.ok) return r;
  await refreshRemote();
  return ok(toBooking(r.value));
}

export async function remoteCreateReview(_actor: Actor, bookingId: string, rating: number, comment: string): Promise<Result<Review>> {
  const r = await mutate(api().mutations.createReview({ input: JSON.stringify({ bookingId, rating, comment }) }));
  if (!r.ok) return r;
  await refreshRemote();
  const reviewId = r.value.id;
  const review = db.reviews.find((x) => x.id === reviewId);
  return review ? ok(review) : fail('Your review was saved but could not be displayed. Refresh the page.');
}

// ---------- Media ----------

export type MediaKind = 'PROFILE' | 'COVER' | 'BOOKING_PHOTO';

/** Uploads a validated image through a server-issued presigned POST. */
async function uploadThroughServer(kind: MediaKind, file: File, bookingId?: string): Promise<Result<string>> {
  const target = await mutate(
    api().mutations.requestMediaUpload({ input: JSON.stringify({ kind, contentType: file.type, sizeBytes: file.size, bookingId }) }),
  );
  if (!target.ok) return target;
  const upload = target.value;
  const form = new FormData();
  const fields = JSON.parse(String(upload.fields)) as Record<string, string>;
  Object.entries(fields).forEach(([k, v]) => form.append(k, String(v)));
  form.append('file', file);
  const res = await fetch(String(upload.url), { method: 'POST', body: form });
  if (!res.ok) return fail('The upload did not complete. Try again.');
  return ok(String(upload.key));
}

export async function remoteUploadCollectorMedia(kind: 'PROFILE' | 'COVER', file: File): Promise<Result<Collector>> {
  const up = await uploadThroughServer(kind, file);
  if (!up.ok) return up;
  const r = await mutate(api().mutations.commitCollectorMedia({ input: JSON.stringify({ key: up.value, kind }) }));
  if (!r.ok) return r;
  await refreshRemote();
  const updatedId = r.value.id;
  const updated = db.collectors.find((c) => c.id === updatedId);
  return updated ? ok(updated) : fail('The image was saved but could not be displayed.');
}

export async function remoteUploadBookingPhoto(bookingId: string, file: File): Promise<Result> {
  const up = await uploadThroughServer('BOOKING_PHOTO', file, bookingId);
  if (!up.ok) return up;
  const r = await mutate(api().mutations.commitBookingPhoto({ input: JSON.stringify({ bookingId, key: up.value }) }));
  if (!r.ok) return r;
  await refreshRemote();
  return ok(undefined);
}

/** Short-lived read URL for collector media or a booking photo the caller may see. */
export async function remoteMediaUrl(target: { key: string } | { bookingPhotoId: string }): Promise<Result<string>> {
  return mutate(api().mutations.getMediaUrl({ input: JSON.stringify(target) }));
}

// ---------- helpers ----------

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return 'Something went wrong. Please try again.';
}

