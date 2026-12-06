import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { CalendarDays, Check, ClipboardList, Inbox, LayoutDashboard, Pencil, Plus, Settings, Trash2, Wrench } from 'lucide-react';
import {
  collectorForUser,
  currentUser,
  deleteService,
  signOutCurrent,
  provideQuote,
  saveCollectorProfile,
  saveService,
  transitionBooking,
  useDb,
  type CollectorInput,
  type Db,
} from '../data/store';
import { parseGHS, formatGHS } from '../domain/money';
import { todayInAccra, formatDisplayDate } from '../domain/time';
import { ACTIVE_STATUSES, STATUS_LABELS } from '../domain/booking';
import type { Availability, Booking, BookingStatus, Collector, Service, WasteCategory } from '../domain/types';
import { WASTE_CATEGORIES, WASTE_CATEGORY_LABELS } from '../domain/types';
import { AvailabilityBadge, Button, Card, ConfirmDialog, EmptyState, Field, Notice, SelectInput, StatusBadge, TextArea, TextInput, formatDateTime } from '../components/ui';
import { priceText } from './ResidentBookings';
import { CollectorImageUpload } from '../components/MediaUpload';

type Actor = { userId: string; role: 'collector' };

function useCollectorContext() {
  const db = useDb();
  const user = currentUser(db)!;
  const collector = collectorForUser(db, user.id);
  return { db, user, actor: { userId: user.id, role: 'collector' } as Actor, collector };
}

function myBookings(db: Db, collector: Collector | undefined): Booking[] {
  return collector ? db.bookings.filter((b) => b.collectorId === collector.id) : [];
}

// ---------- Layout ----------

const NAV = [
  { to: '/collector', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/collector/requests', label: 'Requests', icon: Inbox },
  { to: '/collector/schedule', label: 'Schedule', icon: CalendarDays },
  { to: '/collector/services', label: 'Services and pricing', icon: Wrench },
  { to: '/collector/profile', label: 'Business profile', icon: Settings },
];

export function CollectorLayout() {
  const { collector } = useCollectorContext();
  const location = useLocation();
  const navigate = useNavigate();
  const needsProfile = (location.state as { needsProfile?: boolean } | null)?.needsProfile;
  return (
    <div className="min-h-dvh bg-ivory md:grid md:grid-cols-[17rem_1fr]">
      <aside className="relative border-b border-forest-deep bg-forest text-white md:sticky md:top-0 md:h-dvh md:border-b-0">
        <div className="flex items-center justify-between px-5 py-5 md:block md:px-6 md:pb-8 md:pt-8">
          <Link to="/collector" className="font-serif text-2xl text-white">zwaste</Link>
          <p className="hidden text-[10px] font-medium tracking-[0.2em] text-amber md:mt-1 md:block">COLLECTOR</p>
        </div>
        <nav aria-label="Collector" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:px-3 md:pb-0">
          {NAV.map((n) => {
            const Icon = n.icon;
            return (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `flex min-h-11 shrink-0 items-center gap-3 rounded-[var(--radius-sm)] px-3 text-sm ${isActive ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}`
                }
              >
                <Icon size={18} aria-hidden="true" />
                {n.label}
              </NavLink>
            );
          })}
        </nav>
        {collector && (
          <p className="hidden px-6 pt-8 text-xs text-white/60 md:block">{collector.businessName}</p>
        )}
        <div className="px-3 pb-4 md:absolute md:bottom-0 md:left-0 md:w-full md:px-6 md:pb-8">
          <button
            type="button"
            onClick={() => {
              void signOutCurrent();
              navigate('/');
            }}
            className="flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-sm)] px-3 text-sm text-white/75 hover:bg-white/10 hover:text-white"
          >
            <LogOut size={18} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0">
        <div className="mx-auto max-w-5xl px-5 py-10 md:px-10 md:py-12">
          {needsProfile && !collector && (
            <div className="mb-8">
              <Notice tone="info">Complete your business profile before you can publish services or receive requests.</Notice>
            </div>
          )}
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function Header({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-10">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-amber-ink">{eyebrow}</p>
      <h1 className="mt-2 text-4xl md:text-5xl">{title}</h1>
      {children && <p className="mt-3 max-w-2xl text-sm text-muted-text">{children}</p>}
    </header>
  );
}

// ---------- Overview ----------

export function CollectorOverview() {
  const { db, collector } = useCollectorContext();
  const bookings = myBookings(db, collector);
  const today = todayInAccra();
  const todays = bookings.filter((b) => b.collectionDate === today && ACTIVE_STATUSES.includes(b.status));
  const pending = bookings.filter((b) => b.status === 'PENDING').length;
  const accepted = bookings.filter((b) => b.status === 'ACCEPTED' || b.status === 'SCHEDULED').length;
  const completed = bookings.filter((b) => b.status === 'COMPLETED');
  const completedValue = completed.reduce((sum, b) => sum + (b.price ?? 0), 0);
  const bookingIds = new Set(bookings.map((b) => b.id));
  const recent = db.events
    .filter((e) => bookingIds.has(e.bookingId))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 8);

  if (!collector) return <EmptyState icon={<Settings size={28} />} title="Set up your business">Create your business profile to see your overview.</EmptyState>;

  return (
    <>
      <Header eyebrow="Overview" title={collector.businessName}>
        Figures are calculated from your booking records.
      </Header>
      <div className="mb-10 flex flex-wrap items-center gap-6 rounded-[var(--radius-md)] border border-border bg-paper p-5">
        <span className="text-sm text-muted-text">Availability</span>
        <AvailabilityBadge availability={collector.availability} />
        {collector.verificationStatus !== 'verified' && (
          <span className="text-sm text-muted-text">Not verified. Submitting your details does not verify your business.</span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[
          { k: "Today's bookings", v: todays.length },
          { k: 'Pending requests', v: pending },
          { k: 'Accepted or scheduled', v: accepted },
          { k: 'Completed collections', v: completed.length },
        ].map((s) => (
          <Card key={s.k} className="p-5">
            <dt className="text-sm text-muted-text">{s.k}</dt>
            <dd className="mt-2 font-serif text-4xl text-forest">{s.v}</dd>
          </Card>
        ))}
      </dl>
      <Card className="mt-4 p-5">
        <p className="text-sm text-muted-text">Value of completed collections</p>
        <p className="mt-2 font-serif text-3xl text-forest">{formatGHS(completedValue)}</p>
        <p className="mt-2 text-xs text-muted-text">
          This is the booking value of completed collections with a fixed or quoted price. It is not a record of payments received. zwaste does not process payments in this build.
        </p>
      </Card>
      <section className="mt-12" aria-labelledby="recent">
        <h2 id="recent" className="mb-4 text-2xl">Recent activity</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-text">Activity appears here once requests arrive.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-border rounded-[var(--radius-md)] border border-border bg-paper">
            {recent.map((e) => (
              <li key={e.id} className="px-5 py-3 text-sm">
                {e.previousStatus ? `${STATUS_LABELS[e.previousStatus]} → ` : 'New request: '}
                {STATUS_LABELS[e.newStatus]}
                <span className="ml-2 text-xs text-muted-text">{formatDateTime(e.createdAt)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

// ---------- Requests ----------

type Confirm = { bookingId: string; kind: 'accept' | 'reject' } | null;

export function CollectorRequests() {
  const { db, actor, collector } = useCollectorContext();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [error, setError] = useState<string | null>(null);
  const [quotes, setQuotes] = useState<Record<string, string>>({});
  const pending = myBookings(db, collector).filter((b) => b.status === 'PENDING').sort((a, b) => (a.collectionDate < b.collectionDate ? -1 : 1));

  async function run(bookingId: string, to: BookingStatus) {
    setError(null);
    const r = await transitionBooking(actor, bookingId, to);
    if (!r.ok) setError(r.error);
  }

  async function quote(bookingId: string) {
    setError(null);
    const amount = parseGHS(quotes[bookingId] ?? '');
    if (amount === null || amount <= 0) {
      setError('Enter a quotation in GH₵ greater than zero.');
      return;
    }
    const r = await provideQuote(actor, bookingId, amount);
    if (!r.ok) setError(r.error);
  }

  return (
    <>
      <Header eyebrow="Requests" title="Incoming requests">
        Review each request before you accept. Accepting or rejecting is recorded against your business.
      </Header>
      {error && <div className="mb-6"><Notice tone="error">{error}</Notice></div>}
      {pending.length === 0 ? (
        <EmptyState icon={<Inbox size={28} />} title="No pending requests">New requests from residents appear here.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-5">
          {pending.map((b) => {
            const service = db.services.find((s) => s.id === b.serviceId);
            const needsQuote = b.priceStatus === 'awaiting_quote';
            return (
              <li key={b.id}>
                <Card className="flex flex-col gap-4 p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-2xl">{service?.name ?? 'Collection'}</h2>
                      <p className="mt-1 text-sm text-muted-text">{WASTE_CATEGORY_LABELS[b.wasteCategory]} · {b.neighbourhood}</p>
                    </div>
                    <StatusBadge status={b.status} />
                  </div>
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-muted-text">Preferred date and time</dt><dd>{formatDisplayDate(b.collectionDate)} at {b.collectionTime}</dd></div>
                    <div><dt className="text-muted-text">Collection address</dt><dd>{b.collectionAddress}</dd></div>
                    <div><dt className="text-muted-text">Estimated quantity</dt><dd>{b.quantity}</dd></div>
                    <div><dt className="text-muted-text">Proposed price</dt><dd className="font-medium">{priceText(b)}</dd></div>
                    {b.instructions && <div className="sm:col-span-2"><dt className="text-muted-text">Instructions</dt><dd>{b.instructions}</dd></div>}
                  </dl>
                  {needsQuote && (
                    <div className="flex flex-col gap-3 rounded-[var(--radius-sm)] bg-amber/10 p-4 sm:flex-row sm:items-end">
                      <Field label="Quotation (GH₵)" hint="Provide a quote before you can accept this request.">
                        {({ id }) => (
                          <TextInput id={id} inputMode="decimal" value={quotes[b.id] ?? ''} onChange={(e) => setQuotes({ ...quotes, [b.id]: e.target.value })} placeholder="e.g. 120.00" />
                        )}
                      </Field>
                      <Button variant="secondary" onClick={() => quote(b.id)}>Send quotation</Button>
                    </div>
                  )}
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button onClick={() => setConfirm({ bookingId: b.id, kind: 'accept' })} disabled={needsQuote}>
                      <Check size={16} aria-hidden="true" /> Accept request
                    </Button>
                    <Button variant="secondary" onClick={() => setConfirm({ bookingId: b.id, kind: 'reject' })}>Reject</Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'accept' ? 'Accept this request?' : 'Reject this request?'}
        description={confirm?.kind === 'accept' ? 'The resident will be notified that you accepted. You can then confirm the schedule.' : 'The resident will be notified that you could not accept this request. This cannot be undone.'}
        confirmLabel={confirm?.kind === 'accept' ? 'Accept' : 'Reject'}
        danger={confirm?.kind === 'reject'}
        onConfirm={() => {
          if (confirm) run(confirm.bookingId, confirm.kind === 'accept' ? 'ACCEPTED' : 'REJECTED');
          setConfirm(null);
        }}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}

// ---------- Schedule ----------

const NEXT_ACTION: Partial<Record<BookingStatus, { to: BookingStatus; label: string }>> = {
  ACCEPTED: { to: 'SCHEDULED', label: 'Confirm schedule' },
  SCHEDULED: { to: 'IN_PROGRESS', label: 'Start collection' },
  IN_PROGRESS: { to: 'COMPLETED', label: 'Mark completed' },
};

export function CollectorSchedule() {
  const { db, actor, collector } = useCollectorContext();
  const [view, setView] = useState<'daily' | 'weekly'>('daily');
  const [date, setDate] = useState(todayInAccra());
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(() => {
    const base = new Date(`${date}T12:00:00Z`);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setUTCDate(base.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [date]);

  const bookings = myBookings(db, collector).filter((b) =>
    view === 'daily' ? b.collectionDate === date : days.includes(b.collectionDate),
  ).filter((b) => ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED'].includes(b.status))
    .sort((a, b) => (a.collectionDate === b.collectionDate ? (a.collectionTime < b.collectionTime ? -1 : 1) : a.collectionDate < b.collectionDate ? -1 : 1));

  async function advance(b: Booking) {
    const next = NEXT_ACTION[b.status];
    if (!next) return;
    setError(null);
    const r = await transitionBooking(actor, b.id, next.to);
    if (!r.ok) setError(r.error);
  }

  return (
    <>
      <Header eyebrow="Schedule" title="Collections">
        Confirm each accepted collection, then update its progress as it happens.
      </Header>
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <Field label="Date">
          {({ id }) => <TextInput id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <div role="group" aria-label="View" className="flex gap-2">
          {(['daily', 'weekly'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`min-h-11 rounded-[var(--radius-sm)] border px-4 text-sm font-medium ${view === v ? 'border-forest bg-forest text-white' : 'border-border bg-paper text-charcoal'}`}>
              {v === 'daily' ? 'Daily' : 'Next 7 days'}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="mb-6"><Notice tone="error">{error}</Notice></div>}
      {bookings.length === 0 ? (
        <EmptyState icon={<CalendarDays size={28} />} title="Nothing scheduled">Accepted collections for this period appear here.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {bookings.map((b) => {
            const action = NEXT_ACTION[b.status];
            return (
              <li key={b.id}>
                <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm text-muted-text">{formatDisplayDate(b.collectionDate)} · {b.collectionTime}</p>
                    <h2 className="mt-1 text-xl">{b.neighbourhood}</h2>
                    <p className="mt-1 text-sm text-muted-text">{b.collectionAddress}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={b.status} />
                    {action && <Button variant="secondary" onClick={() => advance(b)}>{action.label}</Button>}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

// ---------- Services ----------

interface ServiceForm {
  name: string;
  category: WasteCategory;
  description: string;
  limitations: string;
  pricingType: 'fixed' | 'quote';
  price: string;
  active: boolean;
}

const EMPTY_FORM: ServiceForm = { name: '', category: 'household', description: '', limitations: '', pricingType: 'fixed', price: '', active: true };

export function CollectorServices() {
  const { db, actor, collector } = useCollectorContext();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [form, setForm] = useState<ServiceForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const services = collector ? db.services.filter((s) => s.collectorId === collector.id) : [];

  function startEdit(s: Service | null) {
    setError(null);
    setNotice(null);
    setEditing(s ? s.id : 'new');
    setForm(
      s
        ? { name: s.name, category: s.category, description: s.description, limitations: s.limitations, pricingType: s.pricingType, price: s.price !== null ? String(s.price) : '', active: s.active }
        : { ...EMPTY_FORM, category: collector?.categories[0] ?? 'household' },
    );
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const price = form.pricingType === 'fixed' ? parseGHS(form.price) : null;
    if (form.pricingType === 'fixed' && price === null) {
      setError('Enter a price in GH₵ for fixed-price services.');
      return;
    }
    const r = await saveService(actor, editing === 'new' ? null : editing, {
      name: form.name,
      category: form.category,
      description: form.description,
      limitations: form.limitations,
      pricingType: form.pricingType,
      price,
      active: form.active,
    });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setEditing(null);
    setNotice(`Saved “${r.value.name}”.`);
  }

  if (!collector) return <EmptyState icon={<Wrench size={28} />} title="Create your business profile first">Services are attached to your business profile.</EmptyState>;

  return (
    <>
      <Header eyebrow="Services" title="Services and pricing">
        Only services you publish here appear to residents. Fixed prices are shown before booking. Quote-based services are labelled as awaiting a quote.
      </Header>
      {notice && <div className="mb-6"><Notice tone="success">{notice}</Notice></div>}
      {error && <div className="mb-6"><Notice tone="error">{error}</Notice></div>}

      {editing === null && (
        <Button onClick={() => startEdit(null)} className="mb-8"><Plus size={16} aria-hidden="true" /> Add a service</Button>
      )}

      {editing !== null && (
        <form onSubmit={save} noValidate className="mb-10 flex flex-col gap-5 rounded-[var(--radius-md)] border border-border bg-paper p-6">
          <h2 className="text-2xl">{editing === 'new' ? 'New service' : 'Edit service'}</h2>
          <Field label="Service name">
            {({ id }) => <TextInput id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />}
          </Field>
          <Field label="Waste category">
            {({ id }) => (
              <SelectInput id={id} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as WasteCategory })}>
                {collector.categories.map((c) => <option key={c} value={c}>{WASTE_CATEGORY_LABELS[c]}</option>)}
              </SelectInput>
            )}
          </Field>
          <Field label="Description">
            {({ id }) => <TextArea id={id} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
          </Field>
          <Field label="Limitations" hint="For example, items that cannot be collected or size limits.">
            {({ id }) => <TextArea id={id} value={form.limitations} onChange={(e) => setForm({ ...form, limitations: e.target.value })} />}
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Pricing</legend>
            <div className="flex flex-col gap-3 sm:flex-row">
              {([['fixed', 'Fixed price'], ['quote', 'Quote after assessment']] as const).map(([value, label]) => (
                <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="radio" name="pricing" value={value} checked={form.pricingType === value} onChange={() => setForm({ ...form, pricingType: value })} className="accent-forest" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {form.pricingType === 'fixed' && (
            <Field label="Price (GH₵)">
              {({ id }) => <TextInput id={id} inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="e.g. 60.00" />}
            </Field>
          )}
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-forest" />
            Published to residents
          </label>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit">Save service</Button>
          </div>
        </form>
      )}

      {services.length === 0 ? (
        <EmptyState icon={<ClipboardList size={28} />} title="No services yet">Add a service so residents can see what you offer and what it costs.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {services.map((s) => (
            <li key={s.id}>
              <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-xl">{s.name}</h2>
                  <p className="mt-1 text-sm text-muted-text">{WASTE_CATEGORY_LABELS[s.category]} · {s.pricingType === 'fixed' && s.price !== null ? formatGHS(s.price) : 'Quote after assessment'} · {s.active ? 'Published' : 'Hidden from residents'}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => startEdit(s)} aria-label={`Edit ${s.name}`}><Pencil size={15} aria-hidden="true" /> Edit</Button>
                  <Button variant="ghost" onClick={() => setRemoveId(s.id)} aria-label={`Remove ${s.name}`}><Trash2 size={15} aria-hidden="true" /> Remove</Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removeId !== null}
        title="Remove this service?"
        description="Residents will no longer see it. Services with active bookings cannot be removed; hide them instead."
        confirmLabel="Remove service"
        danger
        onConfirm={async () => {
          if (removeId) {
            const r = await deleteService(actor, removeId);
            if (!r.ok) setError(r.error);
          }
          setRemoveId(null);
        }}
        onCancel={() => setRemoveId(null)}
      />
    </>
  );
}

// ---------- Profile ----------

export function CollectorProfileSettings() {
  const { user, actor, collector } = useCollectorContext();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState(() => ({
    businessName: collector?.businessName ?? '',
    contactName: collector?.contactName ?? user.fullName,
    phone: collector?.phone ?? user.phone,
    email: collector?.email ?? user.email,
    description: collector?.description ?? '',
    categories: (collector?.categories ?? []) as WasteCategory[],
    serviceAreas: collector?.serviceAreas.join(', ') ?? '',
    operatingHours: collector?.operatingHours ?? '',
    availability: (collector?.availability ?? 'available') as Availability,
    registrationNumber: collector?.registrationNumber ?? '',
  }));

  function toggleCategory(c: WasteCategory) {
    setForm((f) => ({ ...f, categories: f.categories.includes(c) ? f.categories.filter((x) => x !== c) : [...f.categories, c] }));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const input: CollectorInput = {
      businessName: form.businessName,
      contactName: form.contactName,
      phone: form.phone,
      email: form.email,
      description: form.description,
      categories: form.categories,
      serviceAreas: form.serviceAreas.split(','),
      operatingHours: form.operatingHours,
      availability: form.availability,
      registrationNumber: form.registrationNumber,
    };
    const r = await saveCollectorProfile(actor, input);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setSaved(true);
    if (!collector) navigate('/collector', { replace: true });
  }

  return (
    <>
      <Header eyebrow="Business" title={collector ? 'Business profile' : 'Create your business profile'}>
        {collector
          ? 'Keep your details, service areas, hours and availability current.'
          : 'Tell residents who you are and where you work. Submitting this form does not verify your business.'}
      </Header>
      {collector && (
        <div className="mb-8 grid max-w-3xl gap-8 sm:grid-cols-2">
          <CollectorImageUpload kind="PROFILE" label="Profile picture" currentKey={collector.profileImageKey} />
          <CollectorImageUpload kind="COVER" label="Cover image" currentKey={collector.coverImageKey} />
        </div>
      )}
      <form onSubmit={save} noValidate className="flex max-w-3xl flex-col gap-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Business name">
            {({ id }) => <TextInput id={id} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} required />}
          </Field>
          <Field label="Contact person">
            {({ id }) => <TextInput id={id} value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />}
          </Field>
          <Field label="Business phone" hint="For example 024 123 4567.">
            {({ id }) => <TextInput id={id} type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}
          </Field>
          <Field label="Business email">
            {({ id }) => <TextInput id={id} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
          </Field>
        </div>
        <Field label="Business description" hint="At least 20 characters. Describe what you collect and how you work.">
          {({ id }) => <TextArea id={id} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Waste categories you support</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {WASTE_CATEGORIES.map((c) => (
              <label key={c} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={form.categories.includes(c)} onChange={() => toggleCategory(c)} className="accent-forest" />
                {WASTE_CATEGORY_LABELS[c]}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Neighbourhoods you serve" hint="Separate with commas, for example: East Legon, Spintex.">
          {({ id }) => <TextInput id={id} value={form.serviceAreas} onChange={(e) => setForm({ ...form, serviceAreas: e.target.value })} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Operating hours">
            {({ id }) => <TextInput id={id} value={form.operatingHours} onChange={(e) => setForm({ ...form, operatingHours: e.target.value })} placeholder="Mon–Sat, 07:00–17:00" />}
          </Field>
          <Field label="Availability">
            {({ id }) => (
              <SelectInput id={id} value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value as Availability })}>
                <option value="available">Available</option>
                <option value="temporarily_unavailable">Temporarily unavailable</option>
                <option value="unavailable">Unavailable</option>
              </SelectInput>
            )}
          </Field>
        </div>
        <Field label="Business registration number (optional)" hint="Providing this does not verify your business.">
          {({ id }) => <TextInput id={id} value={form.registrationNumber} onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })} />}
        </Field>
        {collector && (
          <p className="text-sm text-muted-text">Verification status: {collector.verificationStatus === 'verified' ? 'Verified' : collector.verificationStatus === 'pending' ? 'Pending review' : 'Not verified'}.</p>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        {saved && <Notice tone="success">Your business profile is saved.</Notice>}
        <Button type="submit" className="self-start">{collector ? 'Save changes' : 'Create business profile'}</Button>
      </form>
    </>
  );
}

