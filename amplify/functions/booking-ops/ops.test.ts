/**
 * Integration-style tests of the trusted operations, run against an in-memory store.
 * They cover authorization, ownership, role checks, transitions, duplicate slots,
 * server-side pricing, stale-write protection and media access.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import * as ops from './ops';
import { OpError, type Ctx, type MediaPort } from './ops';
import { MemoryStore } from './memory-store';

const NOW = new Date('2026-12-06T11:00:00Z');
const RESIDENT = 'sub-resident-ama';
const OTHER_RESIDENT = 'sub-resident-kofi';
const COLLECTOR = 'sub-collector-green';
const OTHER_COLLECTOR = 'sub-collector-osu';

function fakeMedia(): MediaPort & { objects: Map<string, { contentLength: number; contentType: string }> } {
  const objects = new Map<string, { contentLength: number; contentType: string }>();
  return {
    objects,
    async head(key) {
      return objects.get(key);
    },
    async presignPost({ key }) {
      return { url: 'https://upload.example/bucket', fields: { key } };
    },
    async presignGet(key, expiresSec) {
      return `https://read.example/${key}?expires=${expiresSec}`;
    },
    async remove(key) {
      objects.delete(key);
    },
  };
}

interface World {
  ctx: Ctx;
  store: MemoryStore;
  media: ReturnType<typeof fakeMedia>;
  service: string;
  bookingInput: (overrides?: Record<string, unknown>) => Record<string, unknown>;
}

async function setup(): Promise<World> {
  const store = new MemoryStore();
  const media = fakeMedia();
  let n = 0;
  const ctx: Ctx = { store, media, now: () => NOW, newId: () => `id-${++n}` };

  await ops.registerProfile(ctx, { sub: RESIDENT }, { role: 'resident', fullName: 'Ama Mensah', phone: '0241234567' });
  await ops.registerProfile(ctx, { sub: OTHER_RESIDENT }, { role: 'resident', fullName: 'Kofi Boateng', phone: '0551234567' });
  await ops.registerProfile(ctx, { sub: COLLECTOR }, { role: 'collector', fullName: 'Efua Asante', phone: '0201112222' });
  await ops.registerProfile(ctx, { sub: OTHER_COLLECTOR }, { role: 'collector', fullName: 'Yaw Owusu', phone: '0209998888' });

  const collectorInput = {
    businessName: 'Green Haulers',
    phone: '024 000 0001',
    email: 'green@example.com',
    description: 'A household and recyclables collector serving East Legon.',
    categories: ['household', 'recyclable'],
    serviceAreas: ['East Legon', 'Spintex'],
    operatingHours: 'Mon–Sat, 07:00–17:00',
    availability: 'available',
  };
  await ops.upsertCollector(ctx, { sub: COLLECTOR }, collectorInput);
  await ops.upsertCollector(ctx, { sub: OTHER_COLLECTOR }, {
    ...collectorInput,
    businessName: 'Osu Routes',
    categories: ['household'],
    serviceAreas: ['Osu'],
  });

  const svc = (await ops.upsertService(ctx, { sub: COLLECTOR }, {
    name: 'Weekly household bin pickup',
    category: 'household',
    description: 'Standard bin collection.',
    pricingType: 'fixed',
    price: 60,
    active: true,
  })) as { id: string };

  const bookingInput = (overrides: Record<string, unknown> = {}) => ({
    collectorId: COLLECTOR,
    serviceId: svc.id,
    collectionAddress: '14 Okponglo Road, East Legon',
    neighbourhood: 'East Legon',
    wasteCategory: 'household',
    quantity: 'One standard bin',
    collectionDate: '2026-12-07',
    collectionTime: '09:00',
    instructions: '',
    ...overrides,
  });

  return { ctx, store, media, service: svc.id, bookingInput };
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toMatchObject({ code });
  await promise.catch((e) => {
    expect(e).toBeInstanceOf(OpError);
  });
}

describe('profiles and roles', () => {
  it('stores the role server-side and refuses to change it', async () => {
    const w = await setup();
    const again = await ops.registerProfile(w.ctx, { sub: RESIDENT }, { role: 'resident', fullName: 'X', phone: '0241234567' });
    expect((again as unknown as { role: string }).role).toBe('resident');
    await expect(ops.registerProfile(w.ctx, { sub: RESIDENT }, { role: 'collector', fullName: 'X', phone: '0241234567' })).rejects.toThrow(/already registered/);
  });

  it('refuses a resident who tries to manage a business profile', async () => {
    const w = await setup();
    await expectCode(ops.upsertCollector(w.ctx, { sub: RESIDENT }, { businessName: 'Fake Co', phone: '0241234567', email: '', description: 'A long enough description here.', categories: ['household'], serviceAreas: ['East Legon'], availability: 'available' }), 'FORBIDDEN');
  });

  it('refuses a collector who tries to create a booking', async () => {
    const w = await setup();
    await expectCode(ops.createBooking(w.ctx, { sub: COLLECTOR }, w.bookingInput()), 'FORBIDDEN');
  });

  it('never trusts a verification status sent by the client', async () => {
    const w = await setup();
    const c = (await ops.upsertCollector(w.ctx, { sub: COLLECTOR }, {
      businessName: 'Green Haulers',
      phone: '0240000001',
      email: '',
      description: 'A household and recyclables collector serving East Legon.',
      categories: ['household'],
      serviceAreas: ['East Legon'],
      availability: 'available',
      verificationStatus: 'verified',
    })) as unknown as { verificationStatus: string };
    expect(c.verificationStatus).toBe('unverified');
  });

  it('rejects a client-supplied role other than resident or collector', async () => {
    const w = await setup();
    await expect(ops.registerProfile(w.ctx, { sub: 'sub-new' }, { role: 'admin', fullName: 'Admin', phone: '0241234567' })).rejects.toThrow(/resident or collector/);
  });
});

describe('services', () => {
  it('lets a collector edit only their own service', async () => {
    const w = await setup();
    await expectCode(
      ops.upsertService(w.ctx, { sub: OTHER_COLLECTOR }, { serviceId: w.service, name: 'Hijack', category: 'household', pricingType: 'fixed', price: 1, active: true }),
      'FORBIDDEN',
    );
  });

  it('refuses a category the business does not support', async () => {
    const w = await setup();
    await expectCode(
      ops.upsertService(w.ctx, { sub: COLLECTOR }, { name: 'Construction', category: 'construction', pricingType: 'quote', price: null, active: true }),
      'VALIDATION',
    );
  });

  it('archives rather than deletes a service', async () => {
    const w = await setup();
    const archived = (await ops.archiveService(w.ctx, { sub: COLLECTOR }, w.service)) as unknown as { active: boolean };
    expect(archived.active).toBe(false);
    expect(w.store.tables.get('Service')?.get(w.service)).toBeDefined();
  });
});

describe('booking creation', () => {
  it('takes the price from the service record and ignores any client price', async () => {
    const w = await setup();
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput({ price: 1 }))) as unknown as { price: number; priceStatus: string };
    expect(b.price).toBe(60);
    expect(b.priceStatus).toBe('fixed');
  });

  it('uses the server clock to refuse past dates', async () => {
    const w = await setup();
    await expectCode(ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput({ collectionDate: '2026-12-05' })), 'VALIDATION');
  });

  it('refuses a neighbourhood or category the collector does not serve', async () => {
    const w = await setup();
    await expectCode(ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput({ neighbourhood: 'Madina' })), 'VALIDATION');
    await expectCode(ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput({ wasteCategory: 'bulky' })), 'VALIDATION');
  });

  it('blocks a second active booking in the same slot, atomically', async () => {
    const w = await setup();
    await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput());
    await expectCode(ops.createBooking(w.ctx, { sub: OTHER_RESIDENT }, w.bookingInput()), 'CONFLICT');
    // The failed attempt must not leave a booking behind.
    const bookings = [...(w.store.tables.get('Booking')?.values() ?? [])].filter((i) => i.__typename === 'Booking');
    expect(bookings).toHaveLength(1);
  });

  it('frees the slot when the booking is cancelled', async () => {
    const w = await setup();
    const first = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput())) as { id: string };
    await ops.transitionBooking(w.ctx, { sub: RESIDENT }, first.id, 'CANCELLED');
    await expect(ops.createBooking(w.ctx, { sub: OTHER_RESIDENT }, w.bookingInput())).resolves.toBeDefined();
  });

  it('refuses a fixed-price service that has been archived', async () => {
    const w = await setup();
    await ops.archiveService(w.ctx, { sub: COLLECTOR }, w.service);
    await expectCode(ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput()), 'VALIDATION');
  });
});

describe('booking transitions', () => {
  async function pending(w: World) {
    return (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput())) as { id: string };
  }

  it('walks the full lifecycle and records each step', async () => {
    const w = await setup();
    const b = await pending(w);
    await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'ACCEPTED');
    await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'SCHEDULED');
    await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'IN_PROGRESS');
    const done = (await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'COMPLETED')) as unknown as { status: string };
    expect(done.status).toBe('COMPLETED');
    const events = [...(w.store.tables.get('BookingEvent')?.values() ?? [])].filter((e) => e.bookingId === b.id);
    expect(events.map((e) => e.newStatus)).toEqual(['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED']);
  });

  it('stops another resident from changing a booking', async () => {
    const w = await setup();
    const b = await pending(w);
    await expectCode(ops.transitionBooking(w.ctx, { sub: OTHER_RESIDENT }, b.id, 'CANCELLED'), 'FORBIDDEN');
  });

  it('stops another collector from accepting a booking addressed to a different business', async () => {
    const w = await setup();
    const b = await pending(w);
    await expectCode(ops.transitionBooking(w.ctx, { sub: OTHER_COLLECTOR }, b.id, 'ACCEPTED'), 'FORBIDDEN');
  });

  it('stops a resident from accepting their own booking', async () => {
    const w = await setup();
    const b = await pending(w);
    await expectCode(ops.transitionBooking(w.ctx, { sub: RESIDENT }, b.id, 'ACCEPTED'), 'INVALID_STATE');
  });

  it('stops a collector from cancelling a booking (only residents cancel)', async () => {
    const w = await setup();
    const b = await pending(w);
    await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'ACCEPTED');
    await expectCode(ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'CANCELLED'), 'INVALID_STATE');
  });

  it('refuses to skip steps', async () => {
    const w = await setup();
    const b = await pending(w);
    await expectCode(ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'COMPLETED'), 'INVALID_STATE');
  });

  it('refuses to cancel once collection is in progress', async () => {
    const w = await setup();
    const b = await pending(w);
    for (const to of ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS']) await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, to);
    await expectCode(ops.transitionBooking(w.ctx, { sub: RESIDENT }, b.id, 'CANCELLED'), 'INVALID_STATE');
  });

  it('rejects a stale write instead of overwriting a concurrent change', async () => {
    const w = await setup();
    const b = await pending(w);
    await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'ACCEPTED');
    // Simulate a reader that saw PENDING before the accept above happened.
    const realGet = w.store.get.bind(w.store);
    w.store.get = async (table, id) => {
      const item = await realGet(table, id);
      return table === 'Booking' && id === b.id && item ? { ...item, status: 'PENDING' } : item;
    };
    await expectCode(ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'REJECTED'), 'CONFLICT');
    w.store.get = realGet;
    const current = (await realGet('Booking', b.id)) as unknown as { status: string };
    expect(current.status).toBe('ACCEPTED');
  });

  it('blocks acceptance while a quotation is awaited, until a quote is sent', async () => {
    const w = await setup();
    const quoteService = (await ops.upsertService(w.ctx, { sub: COLLECTOR }, { name: 'Bulky removal', category: 'household', pricingType: 'quote', price: null, active: true })) as { id: string };
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput({ serviceId: quoteService.id, collectionTime: '11:00' }))) as unknown as { id: string; priceStatus: string; price: number | null };
    expect(b.priceStatus).toBe('awaiting_quote');
    expect(b.price).toBeNull();
    await expectCode(ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'ACCEPTED'), 'INVALID_STATE');
    await ops.provideQuote(w.ctx, { sub: COLLECTOR }, b.id, 85);
    const accepted = (await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'ACCEPTED')) as unknown as { status: string };
    expect(accepted.status).toBe('ACCEPTED');
  });

  it('lets only the owning collector provide a quote', async () => {
    const w = await setup();
    const quoteService = (await ops.upsertService(w.ctx, { sub: COLLECTOR }, { name: 'Bulky', category: 'household', pricingType: 'quote', price: null, active: true })) as { id: string };
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput({ serviceId: quoteService.id, collectionTime: '12:00' }))) as { id: string };
    await expectCode(ops.provideQuote(w.ctx, { sub: OTHER_COLLECTOR }, b.id, 50), 'FORBIDDEN');
    await expectCode(ops.provideQuote(w.ctx, { sub: COLLECTOR }, b.id, 0), 'VALIDATION');
  });

  it('refuses acceptance when the collector has become unavailable', async () => {
    const w = await setup();
    const b = await pending(w);
    await ops.upsertCollector(w.ctx, { sub: COLLECTOR }, {
      businessName: 'Green Haulers',
      phone: '0240000001',
      email: '',
      description: 'A household and recyclables collector serving East Legon.',
      categories: ['household', 'recyclable'],
      serviceAreas: ['East Legon', 'Spintex'],
      availability: 'unavailable',
    });
    await expectCode(ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, 'ACCEPTED'), 'INVALID_STATE');
  });
});

describe('reviews', () => {
  async function completedBooking(w: World) {
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput())) as { id: string };
    for (const to of ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED']) await ops.transitionBooking(w.ctx, { sub: COLLECTOR }, b.id, to);
    return b.id;
  }

  it('allows the resident to review a completed booking once', async () => {
    const w = await setup();
    const id = await completedBooking(w);
    await ops.createReview(w.ctx, { sub: RESIDENT }, { bookingId: id, rating: 5, comment: 'Punctual and tidy.' });
    await expectCode(ops.createReview(w.ctx, { sub: RESIDENT }, { bookingId: id, rating: 1, comment: 'Second attempt.' }), 'CONFLICT');
  });

  it('refuses a review from someone who is not the resident', async () => {
    const w = await setup();
    const id = await completedBooking(w);
    await expectCode(ops.createReview(w.ctx, { sub: OTHER_RESIDENT }, { bookingId: id, rating: 5, comment: 'Not my booking.' }), 'FORBIDDEN');
  });

  it('refuses a review before the collection is completed', async () => {
    const w = await setup();
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput())) as { id: string };
    await expectCode(ops.createReview(w.ctx, { sub: RESIDENT }, { bookingId: b.id, rating: 5, comment: 'Too early.' }), 'INVALID_STATE');
  });
});

describe('notifications', () => {
  it('lets only the recipient mark a notification read', async () => {
    const w = await setup();
    await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput());
    const note = [...(w.store.tables.get('Notification')?.values() ?? [])].find((n) => n.userSub === COLLECTOR);
    expect(note).toBeDefined();
    await expectCode(ops.markNotificationRead(w.ctx, { sub: RESIDENT }, note!.id), 'FORBIDDEN');
    const read = (await ops.markNotificationRead(w.ctx, { sub: COLLECTOR }, note!.id)) as unknown as { read: boolean };
    expect(read.read).toBe(true);
  });
});

describe('media', () => {
  it('refuses file types other than JPEG, PNG and WebP', async () => {
    const w = await setup();
    await expectCode(ops.requestMediaUpload(w.ctx, { sub: COLLECTOR }, { kind: 'PROFILE', contentType: 'application/pdf', sizeBytes: 1000 }), 'VALIDATION');
  });

  it('refuses files larger than 5 MB', async () => {
    const w = await setup();
    await expectCode(ops.requestMediaUpload(w.ctx, { sub: COLLECTOR }, { kind: 'PROFILE', contentType: 'image/jpeg', sizeBytes: 6 * 1024 * 1024 }), 'VALIDATION');
  });

  it('issues a collector upload key under the caller, and only after the object is verified', async () => {
    const w = await setup();
    const target = await ops.requestMediaUpload(w.ctx, { sub: COLLECTOR }, { kind: 'PROFILE', contentType: 'image/png', sizeBytes: 1000 });
    expect(target.key.startsWith(`collector-media/${COLLECTOR}/profile-`)).toBe(true);
    await expectCode(ops.commitCollectorMedia(w.ctx, { sub: COLLECTOR }, { key: target.key, kind: 'PROFILE' }), 'VALIDATION');
    w.media.objects.set(target.key, { contentLength: 1000, contentType: 'image/png' });
    const updated = (await ops.commitCollectorMedia(w.ctx, { sub: COLLECTOR }, { key: target.key, kind: 'PROFILE' })) as unknown as { profileImageKey: string };
    expect(updated.profileImageKey).toBe(target.key);
  });

  it('refuses to commit another business’s media key', async () => {
    const w = await setup();
    const key = `collector-media/${OTHER_COLLECTOR}/profile-x.png`;
    w.media.objects.set(key, { contentLength: 1000, contentType: 'image/png' });
    await expectCode(ops.commitCollectorMedia(w.ctx, { sub: COLLECTOR }, { key, kind: 'PROFILE' }), 'FORBIDDEN');
  });

  it('keeps booking photos private: only the resident and the assigned collector can read them', async () => {
    const w = await setup();
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput())) as { id: string };
    const target = await ops.requestMediaUpload(w.ctx, { sub: RESIDENT }, { kind: 'BOOKING_PHOTO', contentType: 'image/jpeg', sizeBytes: 2000, bookingId: b.id });
    w.media.objects.set(target.key, { contentLength: 2000, contentType: 'image/jpeg' });
    const photo = (await ops.commitBookingPhoto(w.ctx, { sub: RESIDENT }, { bookingId: b.id, key: target.key })) as { id: string };

    expect(await ops.getMediaUrl(w.ctx, { sub: RESIDENT }, { bookingPhotoId: photo.id })).toContain(target.key);
    expect(await ops.getMediaUrl(w.ctx, { sub: COLLECTOR }, { bookingPhotoId: photo.id })).toContain(target.key);
    await expectCode(ops.getMediaUrl(w.ctx, { sub: OTHER_RESIDENT }, { bookingPhotoId: photo.id }), 'FORBIDDEN');
    await expectCode(ops.getMediaUrl(w.ctx, { sub: OTHER_COLLECTOR }, { bookingPhotoId: photo.id }), 'FORBIDDEN');
  });

  it('does not hand out URLs for booking-photo keys by key', async () => {
    const w = await setup();
    await expectCode(ops.getMediaUrl(w.ctx, { sub: RESIDENT }, { key: 'booking-photos/some-booking/x.jpg' }), 'FORBIDDEN');
  });

  it('caps photos per booking at five', async () => {
    const w = await setup();
    const b = (await ops.createBooking(w.ctx, { sub: RESIDENT }, w.bookingInput())) as { id: string };
    for (let i = 0; i < 5; i++) {
      const t = await ops.requestMediaUpload(w.ctx, { sub: RESIDENT }, { kind: 'BOOKING_PHOTO', contentType: 'image/webp', sizeBytes: 500, bookingId: b.id });
      w.media.objects.set(t.key, { contentLength: 500, contentType: 'image/webp' });
      await ops.commitBookingPhoto(w.ctx, { sub: RESIDENT }, { bookingId: b.id, key: t.key });
    }
    await expectCode(ops.requestMediaUpload(w.ctx, { sub: RESIDENT }, { kind: 'BOOKING_PHOTO', contentType: 'image/webp', sizeBytes: 500, bookingId: b.id }), 'INVALID_STATE');
  });
});

describe('input handling', () => {
  it('rejects malformed JSON input', async () => {
    const w = await setup();
    await expectCode(ops.createBooking(w.ctx, { sub: RESIDENT }, '{not json'), 'VALIDATION');
  });
});

beforeEach(() => undefined);
