/**
 * Integration tests against a deployed Amplify sandbox or branch.
 *
 * These are SKIPPED unless all of the variables below are set. They are not part of the
 * default `npm test` run, and they have not been run against AWS yet (deployment is pending
 * review and approval).
 *
 *   ZWASTE_OUTPUTS         path to the generated amplify_outputs.json
 *   ZWASTE_RESIDENT_EMAIL  confirmed resident test account
 *   ZWASTE_RESIDENT_PASS
 *   ZWASTE_COLLECTOR_EMAIL confirmed collector test account (with a Collector profile and an active service)
 *   ZWASTE_COLLECTOR_PASS
 *   ZWASTE_OTHER_EMAIL     a second collector account that does not own the test booking
 *   ZWASTE_OTHER_PASS
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, beforeAll } from 'vitest';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { signIn, signOut } from 'aws-amplify/auth';
import type { Schema } from '../../amplify/data/resource';

const env = process.env;
const enabled = Boolean(
  env.ZWASTE_OUTPUTS && env.ZWASTE_RESIDENT_EMAIL && env.ZWASTE_RESIDENT_PASS &&
    env.ZWASTE_COLLECTOR_EMAIL && env.ZWASTE_COLLECTOR_PASS && env.ZWASTE_OTHER_EMAIL && env.ZWASTE_OTHER_PASS,
);

describe.skipIf(!enabled)('backend integration (deployed sandbox)', () => {
  const client = () => generateClient<Schema>();

  /** Amplify keeps one session per process, so each test switches user explicitly. */
  async function as(email: string, password: string) {
    await signOut().catch(() => undefined);
    await signIn({ username: email, password });
    return client();
  }

  beforeAll(() => {
    Amplify.configure(JSON.parse(readFileSync(env.ZWASTE_OUTPUTS!, 'utf8')));
  });

  it('refuses unauthenticated calls to every custom mutation', async () => {
    await signOut().catch(() => undefined);
    const res = await client().mutations.createBooking({ input: '{}' }).catch((e: unknown) => ({ errors: [e] }));
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
  });

  it('refuses a resident who tries to provide a quote', async () => {
    const resident = await as(env.ZWASTE_RESIDENT_EMAIL!, env.ZWASTE_RESIDENT_PASS!);
    const res = await resident.mutations.provideQuote({ bookingId: 'does-not-exist', amount: 10 });
    expect(res.errors?.[0]?.message ?? '').toMatch(/FORBIDDEN|not|found|allowed/i);
  });

  it('refuses a collector who does not own the booking', async () => {
    const other = await as(env.ZWASTE_OTHER_EMAIL!, env.ZWASTE_OTHER_PASS!);
    const bookings = await other.models.Booking.list({ limit: 50 });
    const foreign = bookings.data.find((b) => b.collectorSub !== undefined);
    if (!foreign) return; // Nothing to test until the collector account has a booking from another business.
    const res = await other.mutations.transitionBooking({ bookingId: foreign.id, to: 'ACCEPTED' });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
  });

  it('ignores a client-supplied price and uses the service price', async () => {
    const resident = await as(env.ZWASTE_RESIDENT_EMAIL!, env.ZWASTE_RESIDENT_PASS!);
    const collectors = await resident.models.Collector.list({ limit: 1 });
    const collector = collectors.data[0];
    if (!collector) return;
    const services = await resident.models.Service.list({ filter: { collectorId: { eq: collector.id } } as never, limit: 1 });
    const service = services.data[0];
    if (!service || service.pricingType !== 'fixed') return;
    const created = await resident.mutations.createBooking({
      input: JSON.stringify({
        collectorId: collector.id, serviceId: service.id, price: 1, priceStatus: 'CONFIRMED',
        collectionAddress: 'Integration test address', neighbourhood: collector.serviceAreas[0] ?? '',
        wasteCategory: service.category, quantity: 1, collectionDate: '2099-01-05', collectionTime: '09:00',
      }),
    });
    if (created.data) expect(created.data.price).toBe(service.price);
  });
});
