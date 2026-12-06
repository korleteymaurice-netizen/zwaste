import { useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Clock, MapPin, Star, SearchX } from 'lucide-react';
import { averageRating, createBooking, currentUser, startingPrice, useDb } from '../data/store';
import { formatGHS } from '../domain/money';
import { isNotPastDate, todayInAccra, formatDisplayDate } from '../domain/time';
import type { WasteCategory } from '../domain/types';
import { WASTE_CATEGORY_LABELS } from '../domain/types';
import { AvailabilityBadge, Button, Card, EmptyState, Field, Notice, SelectInput, TextArea, TextInput, formatDateTime } from '../components/ui';
import { PageContainer } from '../components/layout';

const TIME_SLOTS = Array.from({ length: 11 }, (_, i) => `${String(i + 7).padStart(2, '0')}:00`); // 07:00–17:00

function Stars({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={14} className={n <= Math.round(value) ? 'fill-amber text-amber' : 'text-border'} aria-hidden="true" />
      ))}
    </span>
  );
}

export function CollectorProfilePage() {
  const { collectorId = '' } = useParams();
  const db = useDb();
  const user = currentUser(db);
  const collector = db.collectors.find((c) => c.id === collectorId);
  if (!collector) {
    return (
      <PageContainer>
        <EmptyState icon={<SearchX size={28} />} title="Collector not found" action={<Link to="/find" className="text-sm font-medium text-forest underline">Back to search</Link>}>
          This listing may have been removed.
        </EmptyState>
      </PageContainer>
    );
  }
  const services = db.services.filter((s) => s.collectorId === collector.id);
  const reviews = db.reviews.filter((r) => r.collectorId === collector.id);
  const rating = averageRating(db, collector.id);
  const price = startingPrice(db, collector.id);
  const canBook = collector.availability !== 'unavailable' && services.some((s) => s.active);

  return (
    <div>
      <div className="h-40 bg-forest md:h-56" aria-hidden="true" />
      <PageContainer className="-mt-16 md:-mt-20">
        <Link to="/find" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-white md:text-charcoal md:hover:text-forest">
          <ArrowLeft size={16} aria-hidden="true" /> Back to search
        </Link>
        <div className="grid gap-10 md:grid-cols-12">
          <article className="md:col-span-8">
            <div className="rounded-[var(--radius-md)] border border-border bg-paper p-7 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  {collector.isSample && (
                    <span className="mb-3 inline-block rounded bg-amber/20 px-2 py-0.5 text-[11px] font-medium text-amber-ink">Sample listing, not a real business</span>
                  )}
                  <h1 className="text-4xl md:text-5xl">{collector.businessName}</h1>
                  <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-text">
                    <MapPin size={15} aria-hidden="true" /> {collector.serviceAreas.join(' · ')}
                  </p>
                </div>
                <AvailabilityBadge availability={collector.availability} />
              </div>
              <p className="mt-6 text-base leading-relaxed text-charcoal">{collector.description}</p>
              <dl className="mt-6 grid gap-4 border-t border-border pt-6 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-text">Operating hours</dt>
                  <dd className="mt-1 flex items-center gap-2 text-charcoal"><Clock size={15} aria-hidden="true" /> {collector.operatingHours || 'Not stated'}</dd>
                </div>
                <div>
                  <dt className="text-muted-text">Waste categories</dt>
                  <dd className="mt-1 text-charcoal">{collector.categories.map((c) => WASTE_CATEGORY_LABELS[c]).join(', ')}</dd>
                </div>
              </dl>
            </div>

            <section className="mt-10" aria-labelledby="services-heading">
              <h2 id="services-heading" className="mb-5 text-3xl">Services and pricing</h2>
              {services.filter((s) => s.active).length === 0 ? (
                <p className="text-sm text-muted-text">This collector has not published any active services yet.</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {services.filter((s) => s.active).map((s) => (
                    <li key={s.id}>
                      <Card className="flex flex-col gap-2 p-5 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <h3 className="text-xl">{s.name}</h3>
                          <p className="mt-1 text-sm text-muted-text">{s.description}</p>
                          {s.limitations && <p className="mt-2 text-xs text-muted-text">Limitations: {s.limitations}</p>}
                        </div>
                        <p className="shrink-0 font-medium text-charcoal">
                          {s.pricingType === 'fixed' && s.price !== null ? formatGHS(s.price) : 'Quote after assessment'}
                        </p>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mt-10" aria-labelledby="reviews-heading">
              <h2 id="reviews-heading" className="mb-5 text-3xl">Customer reviews</h2>
              {reviews.length === 0 ? (
                <p className="text-sm text-muted-text">No reviews yet. Reviews appear here after a completed collection.</p>
              ) : (
                <>
                  {rating && (
                    <p className="mb-5 flex items-center gap-3 text-sm text-charcoal">
                      <Stars value={rating.average} /> {rating.average.toFixed(1)} from {rating.count} review{rating.count === 1 ? '' : 's'}
                    </p>
                  )}
                  <ul className="flex flex-col gap-4">
                    {reviews.map((r) => (
                      <li key={r.id}>
                        <Card className="p-5">
                          <Stars value={r.rating} />
                          <p className="mt-3 text-sm text-charcoal">{r.comment}</p>
                          <p className="mt-3 text-xs text-muted-text">{formatDateTime(r.createdAt)}</p>
                        </Card>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </article>

          <aside className="md:col-span-4">
            <div className="sticky top-28 flex flex-col gap-4 rounded-[var(--radius-md)] border border-border bg-paper p-6">
              <div>
                <p className="text-sm text-muted-text">Starting from</p>
                <p className="font-serif text-3xl text-forest">{price !== null ? formatGHS(price) : 'Quote only'}</p>
              </div>
              {collector.availability === 'temporarily_unavailable' && (
                <Notice tone="warning">This collector is temporarily unavailable. You can view their services, but new requests may not be accepted.</Notice>
              )}
              {collector.availability === 'unavailable' && (
                <Notice tone="warning">This collector is not taking requests right now.</Notice>
              )}
              {user?.role === 'collector' ? (
                <p className="text-sm text-muted-text">You are signed in as a collector. Residents book from their own accounts.</p>
              ) : canBook ? (
                <Link to={`/collectors/${collector.id}/book`} className="block">
                  <Button className="w-full">Request a collection</Button>
                </Link>
              ) : null}
              {!user && (
                <p className="text-sm text-muted-text">
                  <Link to="/sign-in" state={{ from: `/collectors/${collector.id}/book` }} className="font-medium text-forest underline">Sign in</Link> to request a collection.
                </p>
              )}
            </div>
          </aside>
        </div>
      </PageContainer>
    </div>
  );
}

export function BookPage() {
  const { collectorId = '' } = useParams();
  const db = useDb();
  const user = currentUser(db);
  const navigate = useNavigate();
  const collector = db.collectors.find((c) => c.id === collectorId);
  const services = useMemo(
    () => db.services.filter((s) => s.collectorId === collectorId && s.active),
    [db.services, collectorId],
  );

  const [serviceId, setServiceId] = useState('');
  const [wasteCategory, setWasteCategory] = useState<WasteCategory | ''>('');
  const [neighbourhood, setNeighbourhood] = useState('');
  const [address, setAddress] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [quantity, setQuantity] = useState('');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);

  if (!collector) return <Navigate to="/find" replace />;
  if (!user) return <Navigate to="/sign-in" replace state={{ from: `/collectors/${collector.id}/book` }} />;

  const service = services.find((s) => s.id === serviceId);
  const today = todayInAccra();

  if (confirmedId) {
    const b = db.bookings.find((x) => x.id === confirmedId);
    return (
      <PageContainer className="max-w-2xl">
        <Notice tone="success">
          <p className="font-medium">Your request has been sent to {collector.businessName}.</p>
          <p className="mt-1">
            {b && <>{formatDisplayDate(b.collectionDate)} at {b.collectionTime} · {b.neighbourhood}. </>}
            {b?.priceStatus === 'awaiting_quote' ? 'This booking is awaiting a quotation from the collector.' : 'The price shown is the configured service price.'}
          </p>
        </Notice>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link to={`/bookings/${confirmedId}`}><Button>View booking</Button></Link>
          <Link to="/bookings"><Button variant="secondary">All my bookings</Button></Link>
        </div>
      </PageContainer>
    );
  }

  const priceLine = service
    ? service.pricingType === 'fixed' && service.price !== null
      ? { label: 'Service price', value: formatGHS(service.price), note: 'Fixed price from the collector’s published service.' }
      : { label: 'Price', value: 'Awaiting quote', note: 'The collector will confirm a quotation before accepting this request.' }
    : null;

  function selectService(id: string) {
    setServiceId(id);
    const s = services.find((x) => x.id === id);
    if (s) setWasteCategory(s.category);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!service || !wasteCategory || !neighbourhood) {
      setError('Choose a service, waste category and neighbourhood.');
      return;
    }
    if (!isNotPastDate(date)) {
      setError('Choose today or a later date.');
      return;
    }
    const result = await createBooking({ userId: user!.id, role: 'resident' }, collector!.id, {
      serviceId,
      collectionAddress: address,
      neighbourhood,
      wasteCategory,
      quantity,
      collectionDate: date,
      collectionTime: time,
      instructions,
    });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setConfirmedId(result.value.id);
    navigate(`/collectors/${collector!.id}/book`, { replace: true });
  }

  return (
    <PageContainer>
      <Link to={`/collectors/${collector.id}`} className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-forest">
        <ArrowLeft size={16} aria-hidden="true" /> {collector.businessName}
      </Link>
      <div className="grid gap-10 md:grid-cols-12">
        <form onSubmit={submit} noValidate className="flex flex-col gap-6 md:col-span-7">
          <div>
            <h1 className="text-4xl">Request a collection</h1>
            <p className="mt-3 text-sm text-muted-text">Choose the service, when, and where. The collector confirms the request.</p>
          </div>
          {services.length === 0 ? (
            <Notice tone="warning">This collector has no active services to book.</Notice>
          ) : (
            <>
              <Field label="Service">
                {({ id }) => (
                  <SelectInput id={id} value={serviceId} onChange={(e) => selectService(e.target.value)} required>
                    <option value="">Choose a service</option>
                    {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </SelectInput>
                )}
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Waste category">
                  {({ id }) => (
                    <SelectInput id={id} value={wasteCategory} onChange={(e) => setWasteCategory(e.target.value as WasteCategory)} required>
                      <option value="">Choose a category</option>
                      {collector.categories.map((c) => <option key={c} value={c}>{WASTE_CATEGORY_LABELS[c]}</option>)}
                    </SelectInput>
                  )}
                </Field>
                <Field label="Neighbourhood">
                  {({ id }) => (
                    <SelectInput id={id} value={neighbourhood} onChange={(e) => setNeighbourhood(e.target.value)} required>
                      <option value="">Choose a neighbourhood</option>
                      {collector.serviceAreas.map((a) => <option key={a} value={a}>{a}</option>)}
                    </SelectInput>
                  )}
                </Field>
              </div>
              <Field label="Collection address" hint="Include the house or building number, street and landmark.">
                {({ id, describedBy, invalid }) => (
                  <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={address} onChange={(e) => setAddress(e.target.value)} required />
                )}
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Preferred date">
                  {({ id }) => <TextInput id={id} type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} required />}
                </Field>
                <Field label="Preferred time">
                  {({ id }) => (
                    <SelectInput id={id} value={time} onChange={(e) => setTime(e.target.value)} required>
                      <option value="">Choose a time</option>
                      {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </SelectInput>
                  )}
                </Field>
              </div>
              <Field label="Estimated quantity or size" hint="For example, two standard bins, or one sofa and a bag of cartons.">
                {({ id, describedBy, invalid }) => (
                  <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
                )}
              </Field>
              <Field label="Additional instructions" hint="Access, gate codes, or anything the collector should know. Optional.">
                {({ id }) => <TextArea id={id} value={instructions} onChange={(e) => setInstructions(e.target.value)} />}
              </Field>
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" className="self-start">Send request</Button>
            </>
          )}
        </form>

        <aside className="md:col-span-5">
          <Card className="sticky top-28 flex flex-col gap-4 p-6">
            <h2 className="text-2xl">Price breakdown</h2>
            {priceLine ? (
              <>
                <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <p className="font-medium text-charcoal">{priceLine.label}</p>
                    <p className="mt-1 text-xs text-muted-text">{priceLine.note}</p>
                  </div>
                  <p className="font-medium text-charcoal">{priceLine.value}</p>
                </div>
                <p className="flex items-center gap-2 text-xs text-muted-text">
                  <CalendarDays size={14} aria-hidden="true" />
                  Dates in the past cannot be booked.
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-text">Choose a service to see the price.</p>
            )}
            {service && (
              <p className="text-xs text-muted-text">
                Your request is sent to {collector.businessName} and stays pending until they accept or decline it.
              </p>
            )}
          </Card>
        </aside>
      </div>
    </PageContainer>
  );
}

