/**
 * Trusted server-side operations for zwaste.
 *
 * Every operation:
 *  1. Derives the caller from the verified Cognito identity (never from input).
 *  2. Loads the records it depends on and checks ownership and role there.
 *  3. Validates input with the shared domain rules (src/domain/validation.ts).
 *  4. Writes through Store.transact, so related writes succeed or fail together,
 *     and conditional writes stop races and duplicate slots.
 *
 * This module has no AWS SDK imports. The DynamoDB and S3 adapters are injected,
 * which keeps the authorization logic unit-testable.
 */
import {
  acceptanceError,
  authorizeTransition,
  NOTIFY_TEXT,
  SLOT_RELEASING_STATUSES,
} from '../../../src/domain/booking';
import { formatGhanaPhone } from '../../../src/domain/phone';
import {
  validateBookingFields,
  validateCollectorInput,
  validateEmail,
  validateFullName,
  validatePhone,
  validateQuote,
  validateReview,
  validateServiceInput,
} from '../../../src/domain/validation';
import { WASTE_CATEGORIES, type BookingStatus, type Role } from '../../../src/domain/types';

// ---------- Ports ----------

export type TableName =
  | 'UserProfile'
  | 'Collector'
  | 'ServiceArea'
  | 'Service'
  | 'Booking'
  | 'BookingEvent'
  | 'BookingPhoto'
  | 'Review'
  | 'Notification';

export type Item = { id: string; __typename: string } & Record<string, unknown>;

export type TxOp =
  | { op: 'put'; table: TableName; item: Item; ifAbsent?: boolean }
  | { op: 'update'; table: TableName; id: string; set: Record<string, unknown>; expect?: Record<string, unknown> }
  | { op: 'delete'; table: TableName; id: string; expect?: Record<string, unknown> };

/** Thrown by Store.transact when a condition fails. Nothing is written. */
export class ConditionFailedError extends Error {
  constructor() {
    super('Condition failed');
    this.name = 'ConditionFailedError';
  }
}

export interface Store {
  get(table: TableName, id: string): Promise<Item | undefined>;
  /** Applies all ops atomically, or none. Throws ConditionFailedError. */
  transact(ops: TxOp[]): Promise<void>;
}

export interface MediaPort {
  head(key: string): Promise<{ contentLength: number; contentType?: string } | undefined>;
  presignPost(opts: { key: string; contentType: string; maxBytes: number; expiresSec: number }): Promise<{ url: string; fields: Record<string, string> }>;
  presignGet(key: string, expiresSec: number): Promise<string>;
  remove(key: string): Promise<void>;
}

export interface Ctx {
  store: Store;
  media: MediaPort;
  now: () => Date;
  newId: () => string;
}

export interface Caller {
  sub: string;
}

// ---------- Errors ----------

export type OpErrorCode = 'FORBIDDEN' | 'INVALID_STATE' | 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT';

export class OpError extends Error {
  constructor(
    public readonly code: OpErrorCode,
    message: string,
  ) {
    super(message);
    this.name = code;
  }
}

const forbidden = (m: string) => new OpError('FORBIDDEN', m);
const invalid = (m: string) => new OpError('VALIDATION', m);
const invalidState = (m: string) => new OpError('INVALID_STATE', m);
const notFound = (m: string) => new OpError('NOT_FOUND', m);
const conflict = (m: string) => new OpError('CONFLICT', m);

// ---------- Helpers ----------

const SLOT_PREFIX = 'SLOT#';
const REVIEW_LOCK_PREFIX = 'REVIEWLOCK#';
const MAX_PHOTOS_PER_BOOKING = 5;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const AVAILABILITY_VALUES = ['available', 'temporarily_unavailable', 'unavailable'] as const;
const PRICING_VALUES = ['fixed', 'quote'] as const;
const BOOKING_STATUS_VALUES: BookingStatus[] = ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED'];

export function slotKey(collectorId: string, date: string, time: string): string {
  return `${SLOT_PREFIX}${collectorId}#${date}#${time}`;
}

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseInput<T>(raw: unknown): T {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw invalid('Request body is not valid JSON.');
    }
  }
  if (raw && typeof raw === 'object') return raw as T;
  throw invalid('Missing request body.');
}

async function requireProfile(ctx: Ctx, caller: Caller, role: Role): Promise<Item> {
  const profile = await ctx.store.get('UserProfile', caller.sub);
  if (!profile) throw forbidden('Complete your profile before using this feature.');
  if (profile.role !== role) {
    throw forbidden(role === 'collector' ? 'Only collectors can do this.' : 'Only residents can do this.');
  }
  return profile;
}

async function requireCollector(ctx: Ctx, caller: Caller): Promise<Item> {
  await requireProfile(ctx, caller, 'collector');
  const collector = await ctx.store.get('Collector', caller.sub);
  if (!collector) throw forbidden('Create your business profile before using this feature.');
  return collector;
}

async function loadBooking(ctx: Ctx, bookingId: string): Promise<Item> {
  const booking = await ctx.store.get('Booking', bookingId);
  if (!booking) throw notFound('Booking not found.');
  return booking;
}

function notification(ctx: Ctx, userSub: string, title: string, message: string): TxOp {
  const now = ctx.now().toISOString();
  return {
    op: 'put',
    table: 'Notification',
    item: { id: ctx.newId(), __typename: 'Notification', userSub, title, message, read: false, createdAt: now, updatedAt: now },
  };
}

/** Maps a store failure to a domain error. Only the ConditionFailed case is recoverable here. */
async function runTx(ctx: Ctx, ops: TxOp[], onConflict: string): Promise<void> {
  try {
    await ctx.store.transact(ops);
  } catch (err) {
    if (err instanceof ConditionFailedError) throw conflict(onConflict);
    throw err;
  }
}

// ---------- Profiles ----------

export async function registerProfile(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{ role: string; fullName: string; phone: string }>(rawInput);
  const existing = await ctx.store.get('UserProfile', caller.sub);
  if (existing) {
    if (input.role !== existing.role) throw invalid(`Your account is already registered as a ${existing.role}.`);
    return existing;
  }
  if (input.role !== 'resident' && input.role !== 'collector') throw invalid('Choose resident or collector.');
  const invalidField = validateFullName(input.fullName) ?? validatePhone(input.phone);
  if (invalidField) throw invalid(invalidField);

  const now = ctx.now().toISOString();
  const item: Item = {
    id: caller.sub,
    __typename: 'UserProfile',
    sub: caller.sub,
    role: input.role,
    fullName: input.fullName.trim(),
    phone: formatGhanaPhone(input.phone),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await ctx.store.transact([{ op: 'put', table: 'UserProfile', item, ifAbsent: true }]);
  } catch (err) {
    if (err instanceof ConditionFailedError) {
      const raced = await ctx.store.get('UserProfile', caller.sub);
      if (raced) return raced;
    }
    throw err;
  }
  return item;
}

// ---------- Collector and services ----------

export async function upsertCollector(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{
    businessName: string;
    contactName?: string;
    phone: string;
    email: string;
    description: string;
    categories: string[];
    serviceAreas: string[];
    operatingHours?: string;
    registrationNumber?: string;
    availability: string;
  }>(rawInput);
  await requireProfile(ctx, caller, 'collector');

  const categories = (input.categories ?? []).filter((c): c is (typeof WASTE_CATEGORIES)[number] =>
    (WASTE_CATEGORIES as readonly string[]).includes(c),
  );
  if (categories.length !== (input.categories ?? []).length) throw invalid('Unknown waste category.');
  const areas = [...new Set((input.serviceAreas ?? []).map((a) => a.trim()).filter(Boolean))];
  const invalidField = validateCollectorInput({
    businessName: input.businessName ?? '',
    phone: input.phone ?? '',
    description: input.description ?? '',
    categories,
    serviceAreas: areas,
  });
  if (invalidField) throw invalid(invalidField);
  if (input.email && validateEmail(input.email)) throw invalid('Enter a valid business email.');
  if (!(AVAILABILITY_VALUES as readonly string[]).includes(input.availability)) throw invalid('Choose a valid availability.');

  const existing = await ctx.store.get('Collector', caller.sub);
  const now = ctx.now().toISOString();
  const item: Item = {
    id: caller.sub,
    __typename: 'Collector',
    businessName: input.businessName.trim(),
    contactName: input.contactName?.trim() ?? '',
    phone: formatGhanaPhone(input.phone),
    email: input.email?.trim().toLowerCase() ?? '',
    description: input.description.trim(),
    categories,
    serviceAreas: areas,
    operatingHours: input.operatingHours?.trim() ?? '',
    availability: input.availability,
    // Never taken from input. Verification is a separate process.
    verificationStatus: (existing?.verificationStatus as string | undefined) ?? 'unverified',
    registrationNumber: input.registrationNumber?.trim() ?? '',
    isSample: false,
    profileImageKey: (existing?.profileImageKey as string | undefined) ?? '',
    coverImageKey: (existing?.coverImageKey as string | undefined) ?? '',
    createdAt: (existing?.createdAt as string | undefined) ?? now,
    updatedAt: now,
  };

  const oldAreas = (existing?.serviceAreas as string[] | undefined) ?? [];
  const ops: TxOp[] = [{ op: 'put', table: 'Collector', item }];
  for (const area of areas) {
    ops.push({
      op: 'put',
      table: 'ServiceArea',
      item: { id: `${caller.sub}#${area}`, __typename: 'ServiceArea', collectorId: caller.sub, neighbourhood: area },
    });
  }
  for (const area of oldAreas.filter((a) => !areas.includes(a))) {
    ops.push({ op: 'delete', table: 'ServiceArea', id: `${caller.sub}#${area}` });
  }
  await ctx.store.transact(ops);
  return item;
}

export async function upsertService(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{
    serviceId?: string;
    name: string;
    category: string;
    description?: string;
    limitations?: string;
    pricingType: string;
    price: number | null;
    active?: boolean;
  }>(rawInput);
  const collector = await requireCollector(ctx, caller);

  if (!(collector.categories as string[]).includes(input.category)) {
    throw invalid('Choose a waste category your business supports.');
  }
  if (!(PRICING_VALUES as readonly string[]).includes(input.pricingType)) throw invalid('Choose a pricing type.');
  const price = input.pricingType === 'fixed' && typeof input.price === 'number' ? money(input.price) : null;
  const invalidField = validateServiceInput({
    name: input.name ?? '',
    pricingType: input.pricingType as 'fixed' | 'quote',
    price: input.pricingType === 'fixed' ? price : (input.price ?? null),
  });
  if (invalidField) throw invalid(invalidField);

  let id = ctx.newId();
  let createdAt = ctx.now().toISOString();
  if (input.serviceId) {
    const existing = await ctx.store.get('Service', input.serviceId);
    if (!existing || existing.collectorId !== caller.sub) throw forbidden('You can only edit your own services.');
    id = existing.id;
    createdAt = (existing.createdAt as string | undefined) ?? createdAt;
  }
  const item: Item = {
    id,
    __typename: 'Service',
    collectorId: caller.sub,
    name: input.name.trim(),
    category: input.category,
    description: input.description?.trim() ?? '',
    limitations: input.limitations?.trim() ?? '',
    pricingType: input.pricingType,
    price,
    active: input.active !== false,
    createdAt,
    updatedAt: ctx.now().toISOString(),
  };
  await ctx.store.transact([{ op: 'put', table: 'Service', item }]);
  return item;
}

/**
 * Services with bookings are kept for history, so "remove" archives them:
 * they stop appearing to residents and no new bookings can be made.
 */
export async function archiveService(ctx: Ctx, caller: Caller, serviceId: string): Promise<Item> {
  await requireCollector(ctx, caller);
  const service = await ctx.store.get('Service', serviceId);
  if (!service || service.collectorId !== caller.sub) throw forbidden('You can only remove your own services.');
  const updated: Item = { ...service, active: false, updatedAt: ctx.now().toISOString() };
  await ctx.store.transact([{ op: 'update', table: 'Service', id: serviceId, set: { active: false, updatedAt: updated.updatedAt } }]);
  return updated;
}

// ---------- Bookings ----------

export async function createBooking(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{
    collectorId: string;
    serviceId: string;
    collectionAddress: string;
    neighbourhood: string;
    wasteCategory: string;
    quantity: string;
    collectionDate: string;
    collectionTime: string;
    instructions?: string;
    // Any price or role sent by the client is ignored. Prices come from the Service record.
  }>(rawInput);
  await requireProfile(ctx, caller, 'resident');

  const collector = await ctx.store.get('Collector', input.collectorId ?? '');
  if (!collector) throw notFound('This collector could not be found.');
  if (collector.availability === 'unavailable') throw invalidState('This collector is not taking requests right now.');

  const service = await ctx.store.get('Service', input.serviceId ?? '');
  if (!service || service.collectorId !== collector.id || service.active !== true) {
    throw invalid('Choose an active service offered by this collector.');
  }
  if (!(collector.categories as string[]).includes(input.wasteCategory)) {
    throw invalid('This collector does not handle the selected waste category.');
  }
  if (!(collector.serviceAreas as string[]).includes(input.neighbourhood)) {
    throw invalid('This collector does not serve the selected neighbourhood.');
  }
  const fieldError = validateBookingFields(
    { collectionAddress: input.collectionAddress ?? '', quantity: input.quantity ?? '', collectionDate: input.collectionDate ?? '', collectionTime: input.collectionTime ?? '' },
    ctx.now(),
  );
  if (fieldError) throw invalid(fieldError);
  const instructions = (input.instructions ?? '').trim();
  if (instructions.length > 1000) throw invalid('Instructions must be 1000 characters or fewer.');
  if ((input.quantity ?? '').trim().length > 200) throw invalid('Quantity must be 200 characters or fewer.');

  const bookingId = ctx.newId();
  const now = ctx.now().toISOString();
  const fixed = service.pricingType === 'fixed' && typeof service.price === 'number';
  const booking: Item = {
    id: bookingId,
    __typename: 'Booking',
    residentSub: caller.sub,
    collectorSub: collector.id,
    collectorId: collector.id,
    serviceId: service.id,
    collectionAddress: input.collectionAddress.trim(),
    neighbourhood: input.neighbourhood,
    wasteCategory: input.wasteCategory,
    quantity: input.quantity.trim(),
    collectionDate: input.collectionDate,
    collectionTime: input.collectionTime,
    price: fixed ? (service.price as number) : null,
    priceStatus: fixed ? 'fixed' : 'awaiting_quote',
    status: 'PENDING',
    instructions,
    photoCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const event: TxOp = {
    op: 'put',
    table: 'BookingEvent',
    item: {
      id: ctx.newId(),
      __typename: 'BookingEvent',
      bookingId,
      residentSub: caller.sub,
      collectorSub: collector.id,
      previousStatus: null,
      newStatus: 'PENDING',
      changedByUserSub: caller.sub,
      createdAt: now,
      updatedAt: now,
    },
  };
  // The slot lock is the database-level guarantee against duplicate active bookings.
  // It sits in the same transaction as the booking, so either both exist or neither does.
  const lock: TxOp = {
    op: 'put',
    table: 'Booking',
    item: { id: slotKey(collector.id, input.collectionDate, input.collectionTime), __typename: 'SlotLock', bookingId, createdAt: now, updatedAt: now },
    ifAbsent: true,
  };
  await runTx(
    ctx,
    [{ op: 'put', table: 'Booking', item: booking, ifAbsent: true }, lock, event, notification(ctx, collector.id, 'New booking request', `${booking.neighbourhood}, ${booking.collectionDate}.`)],
    'This collector already has a request for that date and time. Choose another slot.',
  );
  return booking;
}

export async function transitionBooking(ctx: Ctx, caller: Caller, bookingId: string, to: string): Promise<Item> {
  if (!(BOOKING_STATUS_VALUES as string[]).includes(to)) throw invalid('Unknown booking status.');
  const booking = await loadBooking(ctx, bookingId);
  const isResident = booking.residentSub === caller.sub;
  const isCollector = booking.collectorSub === caller.sub;
  if (!isResident && !isCollector) throw forbidden('You can only change bookings you are part of.');
  const role: Role = isResident ? 'resident' : 'collector';

  const from = booking.status as BookingStatus;
  const denied = authorizeTransition(
    { residentId: booking.residentSub as string, collectorId: booking.collectorId as string, status: from },
    { id: booking.collectorId as string, userId: booking.collectorSub as string },
    to as BookingStatus,
    { userId: caller.sub, role },
  );
  if (denied) throw invalidState(denied);

  if (to === 'ACCEPTED') {
    const collector = await ctx.store.get('Collector', booking.collectorId as string);
    const blocked = acceptanceError(collector?.availability as 'available' | undefined, booking.priceStatus as 'fixed' | 'awaiting_quote');
    if (blocked) throw invalidState(blocked);
  }

  const now = ctx.now().toISOString();
  const ops: TxOp[] = [
    // Conditional on the expected current status: a concurrent change makes this fail instead of overwriting.
    { op: 'update', table: 'Booking', id: bookingId, set: { status: to, updatedAt: now }, expect: { status: from } },
    {
      op: 'put',
      table: 'BookingEvent',
      item: {
        id: ctx.newId(),
        __typename: 'BookingEvent',
        bookingId,
        residentSub: booking.residentSub,
        collectorSub: booking.collectorSub,
        previousStatus: from,
        newStatus: to,
        changedByUserSub: caller.sub,
        createdAt: now,
        updatedAt: now,
      },
    },
  ];
  if (SLOT_RELEASING_STATUSES.includes(to as BookingStatus)) {
    ops.push({
      op: 'delete',
      table: 'Booking',
      id: slotKey(booking.collectorId as string, booking.collectionDate as string, booking.collectionTime as string),
      expect: { bookingId },
    });
  }
  const copy = NOTIFY_TEXT[to as BookingStatus];
  if (copy) {
    const recipient = isResident ? (booking.collectorSub as string) : (booking.residentSub as string);
    ops.push(notification(ctx, recipient, copy[0], copy[1]));
  }
  await runTx(ctx, ops, 'This booking changed while you were working on it. Refresh and try again.');
  return { ...booking, status: to, updatedAt: now };
}

export async function provideQuote(ctx: Ctx, caller: Caller, bookingId: string, amount: number): Promise<Item> {
  const booking = await loadBooking(ctx, bookingId);
  if (booking.collectorSub !== caller.sub) throw forbidden('You can only quote bookings addressed to your business.');
  if (booking.priceStatus !== 'awaiting_quote') throw invalidState('This booking already has a fixed price.');
  if (booking.status !== 'PENDING') throw invalidState('Quotes can only be provided for pending requests.');
  const numeric = Number(amount);
  const invalidField = validateQuote(numeric);
  if (invalidField) throw invalid(invalidField);
  const price = money(numeric);
  const now = ctx.now().toISOString();
  await runTx(
    ctx,
    [
      {
        op: 'update',
        table: 'Booking',
        id: bookingId,
        set: { price, priceStatus: 'fixed', updatedAt: now },
        expect: { status: 'PENDING', priceStatus: 'awaiting_quote' },
      },
      notification(ctx, booking.residentSub as string, 'Quotation provided', `The collector quoted ${price.toFixed(2)} GH₵.`),
    ],
    'This booking changed while you were working on it. Refresh and try again.',
  );
  return { ...booking, price, priceStatus: 'fixed', updatedAt: now };
}

// ---------- Reviews ----------

export async function createReview(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{ bookingId: string; rating: number; comment: string }>(rawInput);
  const booking = await loadBooking(ctx, input.bookingId);
  if (booking.residentSub !== caller.sub) throw forbidden('You can only review your own bookings.');
  if (booking.status !== 'COMPLETED') throw invalidState('You can review a booking after its collection is completed.');
  const invalidField = validateReview(Number(input.rating), input.comment ?? '');
  if (invalidField) throw invalid(invalidField);

  const now = ctx.now().toISOString();
  const review: Item = {
    id: ctx.newId(),
    __typename: 'Review',
    bookingId: input.bookingId,
    residentSub: caller.sub,
    collectorId: booking.collectorId,
    rating: Number(input.rating),
    comment: input.comment.trim(),
    createdAt: now,
    updatedAt: now,
  };
  // One review per booking, enforced by a conditional lock item in the same transaction.
  const lock: TxOp = {
    op: 'put',
    table: 'Review',
    item: { id: `${REVIEW_LOCK_PREFIX}${input.bookingId}`, __typename: 'ReviewLock', createdAt: now, updatedAt: now },
    ifAbsent: true,
  };
  await runTx(
    ctx,
    [{ op: 'put', table: 'Review', item: review, ifAbsent: true }, lock, notification(ctx, booking.collectorSub as string, 'New review', `You received a ${review.rating}-star review.`)],
    'You have already reviewed this booking.',
  );
  return review;
}

// ---------- Notifications ----------

export async function markNotificationRead(ctx: Ctx, caller: Caller, notificationId: string): Promise<Item> {
  const note = await ctx.store.get('Notification', notificationId);
  if (!note) throw notFound('Notification not found.');
  if (note.userSub !== caller.sub) throw forbidden('You can only read your own notifications.');
  await ctx.store.transact([{ op: 'update', table: 'Notification', id: notificationId, set: { read: true, updatedAt: ctx.now().toISOString() } }]);
  return { ...note, read: true };
}

// ---------- Media ----------

export interface UploadRequest {
  kind: 'PROFILE' | 'COVER' | 'BOOKING_PHOTO';
  contentType: string;
  sizeBytes: number;
  bookingId?: string;
}

export async function requestMediaUpload(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<{ key: string; url: string; fields: string }> {
  const input = parseInput<UploadRequest>(rawInput);
  const ext = ALLOWED_IMAGE_TYPES[input.contentType];
  if (!ext) throw invalid('Upload a JPEG, PNG or WebP image.');
  if (!(Number(input.sizeBytes) > 0) || Number(input.sizeBytes) > MAX_UPLOAD_BYTES) throw invalid('Images must be 5 MB or smaller.');

  let key: string;
  if (input.kind === 'PROFILE' || input.kind === 'COVER') {
    await requireCollector(ctx, caller);
    key = `collector-media/${caller.sub}/${input.kind.toLowerCase()}-${ctx.newId()}.${ext}`;
  } else if (input.kind === 'BOOKING_PHOTO') {
    const booking = await loadBooking(ctx, input.bookingId ?? '');
    if (booking.residentSub !== caller.sub) throw forbidden('You can only add photos to your own bookings.');
    if (booking.status === 'REJECTED' || booking.status === 'CANCELLED') throw invalidState('Photos cannot be added to a closed booking.');
    if (Number(booking.photoCount ?? 0) >= MAX_PHOTOS_PER_BOOKING) throw invalidState(`You can add up to ${MAX_PHOTOS_PER_BOOKING} photos per booking.`);
    key = `booking-photos/${booking.id}/${ctx.newId()}.${ext}`;
  } else {
    throw invalid('Unknown upload type.');
  }

  const target = await ctx.media.presignPost({ key, contentType: input.contentType, maxBytes: MAX_UPLOAD_BYTES, expiresSec: 600 });
  return { key, url: target.url, fields: JSON.stringify(target.fields) };
}

/** Confirms an upload exists and is a valid image, then records it. Head checks run server-side, not on the client's word. */
async function verifiedObject(ctx: Ctx, key: string): Promise<void> {
  const meta = await ctx.media.head(key);
  if (!meta) throw invalid('The upload was not found. Try again.');
  if (meta.contentLength <= 0 || meta.contentLength > MAX_UPLOAD_BYTES) throw invalid('The uploaded file is not a valid size.');
  if (meta.contentType && !Object.keys(ALLOWED_IMAGE_TYPES).includes(meta.contentType)) throw invalid('The uploaded file is not a supported image.');
}

export async function commitCollectorMedia(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{ key: string; kind: 'PROFILE' | 'COVER' }>(rawInput);
  const collector = await requireCollector(ctx, caller);
  const prefix = `collector-media/${caller.sub}/`;
  if (!input.key?.startsWith(prefix)) throw forbidden('This upload does not belong to your business.');
  const wanted = input.kind === 'COVER' ? 'cover' : 'profile';
  if (!input.key.slice(prefix.length).startsWith(`${wanted}-`)) throw invalid('This upload does not match the image type.');
  await verifiedObject(ctx, input.key);

  const field = input.kind === 'COVER' ? 'coverImageKey' : 'profileImageKey';
  const previous = (collector[field] as string | undefined) ?? '';
  const now = ctx.now().toISOString();
  await ctx.store.transact([{ op: 'update', table: 'Collector', id: caller.sub, set: { [field]: input.key, updatedAt: now } }]);
  if (previous && previous !== input.key) await ctx.media.remove(previous).catch(() => undefined);
  return { ...collector, [field]: input.key, updatedAt: now };
}

export async function commitBookingPhoto(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<Item> {
  const input = parseInput<{ bookingId: string; key: string }>(rawInput);
  const booking = await loadBooking(ctx, input.bookingId);
  if (booking.residentSub !== caller.sub) throw forbidden('You can only add photos to your own bookings.');
  if (!input.key?.startsWith(`booking-photos/${booking.id}/`)) throw forbidden('This upload does not belong to this booking.');
  if (Number(booking.photoCount ?? 0) >= MAX_PHOTOS_PER_BOOKING) throw invalidState(`You can add up to ${MAX_PHOTOS_PER_BOOKING} photos per booking.`);
  await verifiedObject(ctx, input.key);

  const now = ctx.now().toISOString();
  const photo: Item = {
    id: ctx.newId(),
    __typename: 'BookingPhoto',
    bookingId: booking.id,
    s3Key: input.key,
    residentSub: booking.residentSub,
    collectorSub: booking.collectorSub,
    createdAt: now,
    updatedAt: now,
  };
  await ctx.store.transact([
    { op: 'put', table: 'BookingPhoto', item: photo, ifAbsent: true },
    { op: 'update', table: 'Booking', id: booking.id, set: { photoCount: Number(booking.photoCount ?? 0) + 1, updatedAt: now } },
  ]);
  return photo;
}

/**
 * Returns a short-lived read URL. Collector media is visible to signed-in users
 * (it is part of the public listing). Booking photos are visible only to the
 * booking's resident and assigned collector.
 */
export async function getMediaUrl(ctx: Ctx, caller: Caller, rawInput: unknown): Promise<string> {
  const input = parseInput<{ key?: string; bookingPhotoId?: string }>(rawInput);
  if (input.bookingPhotoId) {
    const photo = await ctx.store.get('BookingPhoto', input.bookingPhotoId);
    if (!photo) throw notFound('Photo not found.');
    if (photo.residentSub !== caller.sub && photo.collectorSub !== caller.sub) throw forbidden('You cannot view this photo.');
    return ctx.media.presignGet(photo.s3Key as string, 300);
  }
  if (input.key && input.key.startsWith('collector-media/')) {
    return ctx.media.presignGet(input.key, 3600);
  }
  throw forbidden('You cannot view this file.');
}
