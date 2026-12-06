import { describe, expect, it } from 'vitest';
import {
  authorizeReview,
  authorizeTransition,
  canTransition,
  hasSlotConflict,
} from './booking';
import { isNotPastDate, todayInAccra } from './time';
import { parseGHS } from './money';

const booking = { residentId: 'r1', collectorId: 'c1', status: 'PENDING' as const };
const collector = { id: 'c1', userId: 'u-collector' };

describe('booking transitions', () => {
  it('lets a collector accept a pending booking', () => {
    expect(canTransition('PENDING', 'ACCEPTED', 'collector')).toBe(true);
  });

  it('does not let a resident accept a booking', () => {
    expect(canTransition('PENDING', 'ACCEPTED', 'resident')).toBe(false);
  });

  it('rejects skipped steps', () => {
    expect(canTransition('PENDING', 'COMPLETED', 'collector')).toBe(false);
  });

  it('treats completed, rejected and cancelled as terminal', () => {
    expect(canTransition('COMPLETED', 'IN_PROGRESS', 'collector')).toBe(false);
    expect(canTransition('REJECTED', 'ACCEPTED', 'collector')).toBe(false);
    expect(canTransition('CANCELLED', 'PENDING', 'resident')).toBe(false);
  });

  it('does not let a resident cancel once collection is in progress', () => {
    expect(canTransition('IN_PROGRESS', 'CANCELLED', 'resident')).toBe(false);
  });
});

describe('authorizeTransition', () => {
  it('blocks a resident from changing another resident booking', () => {
    const err = authorizeTransition(booking, collector, 'CANCELLED', { userId: 'other', role: 'resident' });
    expect(err).not.toBeNull();
  });

  it('blocks a collector from changing a booking addressed to a different business', () => {
    const err = authorizeTransition(booking, { id: 'c2', userId: 'u-collector' }, 'ACCEPTED', {
      userId: 'u-collector',
      role: 'collector',
    });
    expect(err).not.toBeNull();
  });

  it('allows the owning collector to accept', () => {
    const err = authorizeTransition(booking, collector, 'ACCEPTED', { userId: 'u-collector', role: 'collector' });
    expect(err).toBeNull();
  });
});

describe('authorizeReview', () => {
  const completed = { ...booking, status: 'COMPLETED' as const };
  it('requires a completed booking owned by the reviewer', () => {
    expect(authorizeReview(completed, 'r1', false)).toBeNull();
    expect(authorizeReview(booking, 'r1', false)).not.toBeNull();
    expect(authorizeReview(completed, 'someone-else', false)).not.toBeNull();
  });

  it('prevents duplicate reviews', () => {
    expect(authorizeReview(completed, 'r1', true)).not.toBeNull();
  });
});

describe('hasSlotConflict', () => {
  it('blocks an active booking in the same slot', () => {
    expect(
      hasSlotConflict(
        [{ collectorId: 'c1', collectionDate: '2027-01-10', collectionTime: '09:00', status: 'ACCEPTED' }],
        'c1',
        '2027-01-10',
        '09:00',
      ),
    ).toBe(true);
  });

  it('ignores cancelled or rejected bookings', () => {
    expect(
      hasSlotConflict(
        [{ collectorId: 'c1', collectionDate: '2027-01-10', collectionTime: '09:00', status: 'CANCELLED' }],
        'c1',
        '2027-01-10',
        '09:00',
      ),
    ).toBe(false);
  });
});

describe('dates and money', () => {
  it('rejects dates in the past in Accra time', () => {
    const now = new Date('2026-12-06T11:42:00Z');
    expect(todayInAccra(now)).toBe('2026-12-06');
    expect(isNotPastDate('2026-12-05', now)).toBe(false);
    expect(isNotPastDate('2026-12-06', now)).toBe(true);
  });

  it('parses cedi amounts', () => {
    expect(parseGHS('GH₵ 1,250.5')).toBe(1250.5);
    expect(parseGHS('-4')).toBeNull();
    expect(parseGHS('')).toBeNull();
  });
});
