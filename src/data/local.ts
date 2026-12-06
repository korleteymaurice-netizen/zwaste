/**
 * Local demo implementation. Used when no Amplify backend is configured
 * (no amplify_outputs.json). Persists the snapshot to this browser only.
 * Enforces the same rules as the trusted backend, using the shared domain layer.
 */
import {
  acceptanceError,
  authorizeReview,
  authorizeTransition,
  hasSlotConflict,
  NOTIFY_TEXT,
  type Actor,
} from '../domain/booking';
import type { BookingStatus, Booking, BookingEvent, Collector, Notification, Review, Service, User, WasteCategory, Availability, Role } from '../domain/types';
import { formatGhanaPhone } from '../domain/phone';
import { SAMPLE_COLLECTORS, SAMPLE_SERVICES, SAMPLE_OWNER_USERS } from './sample';
import { collectorForUser, commit, db, id, now, fail, ok, type Result } from './state';
import {
  validateBookingFields,
  validateCollectorInput,
  validateEmail,
  validateFullName,
  validatePhone,
  validateQuote,
  validateReview,
  validateServiceInput,
} from '../domain/validation';

function notify(userId: string, title: string, message: string): Notification {
  return { id: id(), userId, title, message, read: false, createdAt: now() };
}

export function localSignUp(input: {
  email: string;
  fullName: string;
  phone: string;
  role: Role;
}): Result<User> {
  const email = input.email.trim().toLowerCase();
  const invalid = validateEmail(email) ?? validateFullName(input.fullName) ?? validatePhone(input.phone);
  if (invalid) return fail(invalid);
  if (db.users.some((u) => u.email === email)) return fail('An account with this email already exists. Sign in instead.');

  const user: User = {
    id: id(),
    email,
    fullName: input.fullName.trim(),
    phone: formatGhanaPhone(input.phone),
    role: input.role,
    createdAt: now(),
  };
  commit({ ...db, users: [...db.users, user], sessionUserId: user.id });
  return ok(user);
}

export function localSignIn(email: string): Result<User> {
  const user = db.users.find((u) => u.email === email.trim().toLowerCase());
  if (!user) return fail('No account found for this email. Create an account first.');
  commit({ ...db, sessionUserId: user.id });
  return ok(user);
}

export function localSignOut(): void {
  commit({ ...db, sessionUserId: null });
}

// ---------- Collectors and services (collector-only, own records) ----------

export interface CollectorInput {
  businessName: string;
  contactName: string;
  phone: string;
  email: string;
  description: string;
  categories: WasteCategory[];
  serviceAreas: string[];
  operatingHours: string;
  registrationNumber?: string;
  availability: Availability;
}

export function localSaveCollectorProfile(actor: Actor, input: CollectorInput): Result<Collector> {
  if (actor.role !== 'collector') return fail('Only collectors can manage a business profile.');
  const invalid = validateCollectorInput(input);
  if (invalid) return fail(invalid);
  const areas = input.serviceAreas.map((a) => a.trim()).filter(Boolean);

  const existing = collectorForUser(db, actor.userId);
  const record: Collector = {
    id: existing?.id ?? id(),
    userId: actor.userId,
    businessName: input.businessName.trim(),
    contactName: input.contactName.trim(),
    phone: formatGhanaPhone(input.phone),
    email: input.email.trim().toLowerCase(),
    description: input.description.trim(),
    categories: [...new Set(input.categories)],
    serviceAreas: [...new Set(areas)],
    operatingHours: input.operatingHours.trim(),
    availability: input.availability,
    // Submitting details never verifies a business. Verification is a separate, manual process.
    verificationStatus: existing?.verificationStatus ?? 'unverified',
    registrationNumber: input.registrationNumber?.trim() || undefined,
    isSample: false,
    createdAt: existing?.createdAt ?? now(),
  };
  const collectors = existing
    ? db.collectors.map((c) => (c.id === existing.id ? record : c))
    : [...db.collectors, record];
  commit({ ...db, collectors });
  return ok(record);
}

export interface ServiceInput {
  name: string;
  category: WasteCategory;
  description: string;
  limitations: string;
  pricingType: 'fixed' | 'quote';
  price: number | null;
  active: boolean;
}

function ownCollector(actor: Actor): Result<Collector> {
  if (actor.role !== 'collector') return fail('Only collectors can manage services.');
  const c = collectorForUser(db, actor.userId);
  if (!c) return fail('Create your business profile before adding services.');
  return ok(c);
}

export function localSaveService(actor: Actor, serviceId: string | null, input: ServiceInput): Result<Service> {
  const own = ownCollector(actor);
  if (!own.ok) return own;
  const invalid = validateServiceInput(input);
  if (invalid) return fail(invalid);
  const existing = serviceId ? db.services.find((s) => s.id === serviceId) : undefined;
  if (serviceId && (!existing || existing.collectorId !== own.value.id)) {
    return fail('You can only edit your own services.');
  }
  const record: Service = {
    id: existing?.id ?? id(),
    collectorId: own.value.id,
    name: input.name.trim(),
    category: input.category,
    description: input.description.trim(),
    limitations: input.limitations.trim(),
    pricingType: input.pricingType,
    price: input.pricingType === 'fixed' ? input.price : null,
    active: input.active,
  };
  const services = existing
    ? db.services.map((s) => (s.id === existing.id ? record : s))
    : [...db.services, record];
  commit({ ...db, services });
  return ok(record);
}

export function localDeleteService(actor: Actor, serviceId: string): Result {
  const own = ownCollector(actor);
  if (!own.ok) return own;
  const target = db.services.find((s) => s.id === serviceId);
  if (!target || target.collectorId !== own.value.id) return fail('You can only remove your own services.');
  const hasActive = db.bookings.some(
    (b) => b.serviceId === serviceId && (b.status === 'PENDING' || b.status === 'ACCEPTED' || b.status === 'SCHEDULED' || b.status === 'IN_PROGRESS'),
  );
  if (hasActive) return fail('This service has active bookings. Deactivate it instead of removing it.');
  commit({ ...db, services: db.services.filter((s) => s.id !== serviceId) });
  return ok(undefined);
}

// ---------- Bookings ----------

export interface BookingInput {
  serviceId: string;
  collectionAddress: string;
  neighbourhood: string;
  wasteCategory: WasteCategory;
  quantity: string;
  collectionDate: string;
  collectionTime: string;
  instructions: string;
}

export function localCreateBooking(actor: Actor, collectorId: string, input: BookingInput): Result<Booking> {
  if (actor.role !== 'resident') return fail('Only residents can request a collection.');
  const collector = db.collectors.find((c) => c.id === collectorId);
  if (!collector) return fail('This collector could not be found.');
  if (collector.availability === 'unavailable') return fail('This collector is not taking requests right now.');
  const service = db.services.find((s) => s.id === input.serviceId);
  if (!service || service.collectorId !== collectorId || !service.active) {
    return fail('Choose an active service offered by this collector.');
  }
  if (!collector.categories.includes(input.wasteCategory)) {
    return fail('This collector does not handle the selected waste category.');
  }
  if (!collector.serviceAreas.includes(input.neighbourhood)) {
    return fail('This collector does not serve the selected neighbourhood.');
  }
  const invalidFields = validateBookingFields(input);
  if (invalidFields) return fail(invalidFields);
  if (hasSlotConflict(db.bookings, collectorId, input.collectionDate, input.collectionTime)) {
    return fail('This collector already has a request for that date and time. Choose another slot.');
  }

  const timestamp = now();
  const booking: Booking = {
    id: id(),
    residentId: actor.userId,
    collectorId,
    serviceId: service.id,
    collectionAddress: input.collectionAddress.trim(),
    neighbourhood: input.neighbourhood,
    wasteCategory: input.wasteCategory,
    quantity: input.quantity.trim(),
    collectionDate: input.collectionDate,
    collectionTime: input.collectionTime,
    price: service.pricingType === 'fixed' ? service.price : null,
    priceStatus: service.pricingType === 'fixed' ? 'fixed' : 'awaiting_quote',
    status: 'PENDING',
    instructions: input.instructions.trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const event: BookingEvent = {
    id: id(),
    bookingId: booking.id,
    previousStatus: null,
    newStatus: 'PENDING',
    changedByUserId: actor.userId,
    createdAt: timestamp,
  };
  const note = notify(collector.userId, 'New booking request', `${booking.neighbourhood}, ${booking.collectionDate}.`);
  commit({
    ...db,
    bookings: [...db.bookings, booking],
    events: [...db.events, event],
    notifications: [...db.notifications, note],
  });
  return ok(booking);
}

/** Moves a booking through the lifecycle. Every change is authorized and recorded. */
export function localTransitionBooking(actor: Actor, bookingId: string, to: BookingStatus): Result<Booking> {
  const booking = db.bookings.find((b) => b.id === bookingId);
  if (!booking) return fail('Booking not found.');
  const collector = db.collectors.find((c) => c.id === booking.collectorId);
  const denied = authorizeTransition(booking, collector, to, actor);
  if (denied) return fail(denied);
  if (to === 'ACCEPTED') {
    const blocked = acceptanceError(collector?.availability, booking.priceStatus);
    if (blocked) return fail(blocked);
  }

  const timestamp = now();
  const updated: Booking = { ...booking, status: to, updatedAt: timestamp };
  const event: BookingEvent = {
    id: id(),
    bookingId,
    previousStatus: booking.status,
    newStatus: to,
    changedByUserId: actor.userId,
    createdAt: timestamp,
  };
  const recipient = actor.role === 'collector' ? booking.residentId : collector?.userId;
  const [title, message] = NOTIFY_TEXT[to] ?? ['Booking updated', `Status is now ${to}.`];
  const notifications = recipient
    ? [...db.notifications, notify(recipient, title, message)]
    : db.notifications;
  commit({
    ...db,
    bookings: db.bookings.map((b) => (b.id === bookingId ? updated : b)),
    events: [...db.events, event],
    notifications,
  });
  return ok(updated);
}

/** A collector provides a quotation for a booking awaiting one. Allowed only before acceptance. */
export function localProvideQuote(actor: Actor, bookingId: string, amount: number): Result<Booking> {
  const booking = db.bookings.find((b) => b.id === bookingId);
  if (!booking) return fail('Booking not found.');
  const collector = db.collectors.find((c) => c.id === booking.collectorId);
  if (!collector || actor.role !== 'collector' || collector.userId !== actor.userId) {
    return fail('You can only quote bookings addressed to your business.');
  }
  if (booking.priceStatus !== 'awaiting_quote') return fail('This booking already has a fixed price.');
  if (booking.status !== 'PENDING') return fail('Quotes can only be provided for pending requests.');
  const invalidQuote = validateQuote(amount);
  if (invalidQuote) return fail(invalidQuote);
  const updated: Booking = { ...booking, price: amount, priceStatus: 'fixed', updatedAt: now() };
  const note = notify(booking.residentId, 'Quotation provided', `The collector quoted ${amount.toFixed(2)} GH₵.`);
  commit({ ...db, bookings: db.bookings.map((b) => (b.id === bookingId ? updated : b)), notifications: [...db.notifications, note] });
  return ok(updated);
}

// ---------- Reviews ----------

export function localCreateReview(actor: Actor, bookingId: string, rating: number, comment: string): Result<Review> {
  const booking = db.bookings.find((b) => b.id === bookingId);
  if (!booking) return fail('Booking not found.');
  const invalidReview = validateReview(rating, comment);
  if (invalidReview) return fail(invalidReview);
  const already = db.reviews.some((r) => r.bookingId === bookingId);
  const denied = authorizeReview(booking, actor.userId, already);
  if (denied) return fail(denied);
  const review: Review = {
    id: id(),
    bookingId,
    residentId: actor.userId,
    collectorId: booking.collectorId,
    rating,
    comment: comment.trim(),
    createdAt: now(),
  };
  const collector = db.collectors.find((c) => c.id === booking.collectorId);
  const note = collector ? notify(collector.userId, 'New review', `You received a ${rating}-star review.`) : null;
  commit({
    ...db,
    reviews: [...db.reviews, review],
    notifications: note ? [...db.notifications, note] : db.notifications,
  });
  return ok(review);
}

// ---------- Notifications ----------

export function localMarkNotificationsRead(userId: string): void {
  commit({
    ...db,
    notifications: db.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)),
  });
}

// ---------- Sample listings ----------

/**
 * Adds clearly labelled sample collectors so the marketplace can be explored.
 * Sample listings have no reviews and are marked isSample on every record.
 */
export function localLoadSampleListings(): Result<number> {
  const existing = new Set(db.users.map((u) => u.email));
  const newUsers = SAMPLE_OWNER_USERS.filter((u) => !existing.has(u.email)).map((u) => ({
    ...u,
    id: id(),
    createdAt: now(),
  }));
  const usersByEmail = new Map([...db.users, ...newUsers].map((u) => [u.email, u]));
  const collectors: Collector[] = [];
  const services: Service[] = [];
  for (const sample of SAMPLE_COLLECTORS) {
    const owner = usersByEmail.get(sample.ownerEmail);
    if (!owner || db.collectors.some((c) => c.userId === owner.id)) continue;
    const collector: Collector = { ...sample.collector, id: id(), userId: owner.id, createdAt: now() };
    collectors.push(collector);
    for (const svc of SAMPLE_SERVICES.filter((s) => s.collectorKey === sample.key)) {
      services.push({ ...svc.service, id: id(), collectorId: collector.id });
    }
  }
  commit({
    ...db,
    users: [...db.users, ...newUsers],
    collectors: [...db.collectors, ...collectors],
    services: [...db.services, ...services],
  });
  return ok(collectors.length);
}

// ---------- Derived, computed only from records ----------
