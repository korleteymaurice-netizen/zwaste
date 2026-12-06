import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarX, Check, Star, CircleDashed } from 'lucide-react';
import { createReview, currentUser, transitionBooking, useDb } from '../data/store';
import { formatGHS } from '../domain/money';
import { formatDisplayDate } from '../domain/time';
import { LIFECYCLE, STATUS_LABELS, authorizeReview, ACTIVE_STATUSES } from '../domain/booking';
import type { Booking, BookingStatus } from '../domain/types';
import { BOOKING_STATUSES, WASTE_CATEGORY_LABELS } from '../domain/types';
import { Button, Card, ConfirmDialog, EmptyState, Field, Notice, StatusBadge, TextArea, formatDateTime } from '../components/ui';
import { PageContainer, PageHeading } from '../components/layout';
import { BookingPhotos } from '../components/MediaUpload';

type Tab = 'ALL' | BookingStatus;
const TABS: Tab[] = ['ALL', ...BOOKING_STATUSES];

export function priceText(b: Booking): string {
  return b.priceStatus === 'awaiting_quote' || b.price === null ? 'Awaiting quote' : formatGHS(b.price);
}

export function BookingsPage() {
  const db = useDb();
  const user = currentUser(db)!;
  const [tab, setTab] = useState<Tab>('ALL');
  const mine = db.bookings
    .filter((b) => b.residentId === user.id)
    .sort((a, b) => (a.collectionDate < b.collectionDate ? 1 : -1));
  const shown = tab === 'ALL' ? mine : mine.filter((b) => b.status === tab);

  return (
    <PageContainer>
      <PageHeading eyebrow="Residents" title="My bookings">
        Follow each request from pending to completed.
      </PageHeading>

      <div role="tablist" aria-label="Filter bookings by status" className="mb-8 flex gap-2 overflow-x-auto pb-2">
        {TABS.map((t) => {
          const count = t === 'ALL' ? mine.length : mine.filter((b) => b.status === t).length;
          const selected = tab === t;
          return (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={selected}
              onClick={() => setTab(t)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition-colors ${
                selected ? 'border-forest bg-forest text-white' : 'border-border bg-paper text-charcoal hover:border-forest'
              }`}
            >
              {t === 'ALL' ? 'All' : STATUS_LABELS[t]} <span className="opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={<CalendarX size={28} />} title={mine.length === 0 ? 'No bookings yet' : 'No bookings in this status'} action={<Link to="/find"><Button>Find a collector</Button></Link>}>
          When you request a collection, it appears here with its progress.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {shown.map((b) => <BookingRow key={b.id} bookingId={b.id} />)}
        </ul>
      )}
    </PageContainer>
  );
}

function BookingRow({ bookingId }: { bookingId: string }) {
  const db = useDb();
  const b = db.bookings.find((x) => x.id === bookingId);
  if (!b) return null;
  const collector = db.collectors.find((c) => c.id === b.collectorId);
  const service = db.services.find((s) => s.id === b.serviceId);
  return (
    <li>
      <Link to={`/bookings/${b.id}`} className="block">
        <Card className="flex flex-col gap-3 p-5 transition-colors hover:border-forest sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm text-muted-text">{collector?.businessName ?? 'Collector'}</p>
            <h3 className="mt-1 text-xl">{service?.name ?? 'Collection'}</h3>
            <p className="mt-1 text-sm text-muted-text">
              {formatDisplayDate(b.collectionDate)} at {b.collectionTime} · {b.collectionAddress}
            </p>
          </div>
          <div className="flex shrink-0 flex-row items-center justify-between gap-4 sm:flex-col sm:items-end">
            <StatusBadge status={b.status} />
            <span className="text-sm font-medium text-charcoal">{priceText(b)}</span>
          </div>
        </Card>
      </Link>
    </li>
  );
}

export function BookingDetailPage() {
  const { bookingId = '' } = useParams();
  const db = useDb();
  const user = currentUser(db)!;
  const b = db.bookings.find((x) => x.id === bookingId && x.residentId === user.id);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  if (!b) {
    return (
      <PageContainer>
        <EmptyState icon={<CircleDashed size={28} />} title="Booking not found" action={<Link to="/bookings" className="text-sm font-medium text-forest underline">Back to bookings</Link>}>
          This booking does not exist or is not yours.
        </EmptyState>
      </PageContainer>
    );
  }

  const collector = db.collectors.find((c) => c.id === b.collectorId);
  const service = db.services.find((s) => s.id === b.serviceId);
  const events = db.events.filter((e) => e.bookingId === b.id).sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1));
  const review = db.reviews.find((r) => r.bookingId === b.id);
  const cancellable = ACTIVE_STATUSES.includes(b.status) && b.status !== 'IN_PROGRESS';
  const reviewGate = authorizeReview(b, user.id, Boolean(review));
  const terminal = b.status === 'REJECTED' || b.status === 'CANCELLED';
  const reachedIndex = LIFECYCLE.indexOf(b.status);

  async function cancel() {
    const result = await transitionBooking({ userId: user.id, role: 'resident' }, b!.id, 'CANCELLED');
    setConfirmCancel(false);
    if (!result.ok) setCancelError(result.error);
  }

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    setReviewError(null);
    const result = await createReview({ userId: user.id, role: 'resident' }, b!.id, rating, comment);
    if (!result.ok) setReviewError(result.error);
  }

  return (
    <PageContainer>
      <Link to="/bookings" className="mb-6 inline-block text-sm font-medium text-forest">← All bookings</Link>
      <div className="grid gap-10 md:grid-cols-12">
        <div className="md:col-span-7">
          <p className="text-sm text-muted-text">{collector?.businessName}</p>
          <h1 className="mt-2 text-4xl">{service?.name ?? 'Collection'}</h1>
          <div className="mt-4"><StatusBadge status={b.status} /></div>

          <section aria-labelledby="progress" className="mt-10">
            <h2 id="progress" className="mb-5 text-2xl">Progress</h2>
            {terminal ? (
              <p className="text-sm text-muted-text">This booking is {b.status === 'REJECTED' ? 'rejected' : 'cancelled'}, so no further steps apply.</p>
            ) : (
              <ol className="flex flex-col gap-0">
                {LIFECYCLE.map((step, i) => {
                  const done = i <= reachedIndex;
                  return (
                    <li key={step} className="relative flex gap-4 pb-6 last:pb-0">
                      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${done ? 'border-forest bg-forest text-white' : 'border-border bg-paper text-muted-text'}`} aria-hidden="true">
                        {done ? <Check size={14} /> : i + 1}
                      </span>
                      <div>
                        <p className={`font-medium ${done ? 'text-charcoal' : 'text-muted-text'}`}>{STATUS_LABELS[step]}</p>
                        {done && events.find((e) => e.newStatus === step) && (
                          <p className="text-xs text-muted-text">{formatDateTime(events.find((e) => e.newStatus === step)!.createdAt)}</p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {review ? (
            <section aria-labelledby="your-review" className="mt-12">
              <h2 id="your-review" className="mb-4 text-2xl">Your review</h2>
              <Card className="p-5">
                <p className="flex items-center gap-1" aria-label={`${review.rating} out of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={16} className={n <= review.rating ? 'fill-amber text-amber' : 'text-border'} aria-hidden="true" />)}
                </p>
                <p className="mt-3 text-sm">{review.comment}</p>
                <p className="mt-3 text-xs text-muted-text">{formatDateTime(review.createdAt)}</p>
              </Card>
            </section>
          ) : b.status === 'COMPLETED' && !reviewGate ? (
            <section aria-labelledby="leave-review" className="mt-12">
              <h2 id="leave-review" className="mb-4 text-2xl">Leave a review</h2>
              <form onSubmit={submitReview} noValidate className="flex flex-col gap-5">
                <fieldset>
                  <legend className="mb-2 text-sm font-medium">Rating</legend>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <label key={n} className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                        <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only peer" />
                        <Star size={26} className={`${n <= rating ? 'fill-amber text-amber' : 'text-border'} peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-amber`} aria-hidden="true" />
                        <span className="sr-only">{n} star{n === 1 ? '' : 's'}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Field label="Your experience">
                  {({ id }) => <TextArea id={id} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="How was the collection?" />}
                </Field>
                {reviewError && <Notice tone="error">{reviewError}</Notice>}
                <Button type="submit" className="self-start">Submit review</Button>
              </form>
            </section>
          ) : null}
          <BookingPhotos
            bookingId={b.id}
            photoIds={db.photos.filter((p) => p.bookingId === b.id).map((p) => p.id)}
            canAdd={!['COMPLETED', 'REJECTED', 'CANCELLED'].includes(b.status)}
          />
        </div>

        <aside className="md:col-span-5">
          <Card className="flex flex-col gap-5 p-6">
            <h2 className="text-2xl">Details</h2>
            <dl className="flex flex-col gap-4 text-sm">
              <div><dt className="text-muted-text">Date and time</dt><dd className="mt-1 text-charcoal">{formatDisplayDate(b.collectionDate)} at {b.collectionTime}</dd></div>
              <div><dt className="text-muted-text">Address</dt><dd className="mt-1 text-charcoal">{b.collectionAddress}, {b.neighbourhood}</dd></div>
              <div><dt className="text-muted-text">Waste category</dt><dd className="mt-1 text-charcoal">{WASTE_CATEGORY_LABELS[b.wasteCategory]}</dd></div>
              <div><dt className="text-muted-text">Quantity</dt><dd className="mt-1 text-charcoal">{b.quantity}</dd></div>
              <div><dt className="text-muted-text">Price</dt><dd className="mt-1 font-medium text-charcoal">{priceText(b)}</dd></div>
              {b.instructions && <div><dt className="text-muted-text">Instructions</dt><dd className="mt-1 text-charcoal">{b.instructions}</dd></div>}
            </dl>
            {cancelError && <Notice tone="error">{cancelError}</Notice>}
            {cancellable && (
              <Button variant="secondary" onClick={() => setConfirmCancel(true)}>Cancel this booking</Button>
            )}
            <p className="text-xs text-muted-text">Collections in progress cannot be cancelled. Contact the collector instead.</p>
          </Card>
          <div className="mt-6">
            <h3 className="mb-3 text-lg">History</h3>
            <ol className="flex flex-col gap-2 text-xs text-muted-text">
              {events.map((e) => (
                <li key={e.id}>{formatDateTime(e.createdAt)}: {e.previousStatus ? `${STATUS_LABELS[e.previousStatus]} → ` : ''}{STATUS_LABELS[e.newStatus]}</li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this booking?"
        description="The collector will be notified. This cannot be undone, and you would need to make a new request."
        confirmLabel="Yes, cancel booking"
        danger
        onConfirm={cancel}
        onCancel={() => setConfirmCancel(false)}
      />
    </PageContainer>
  );
}

