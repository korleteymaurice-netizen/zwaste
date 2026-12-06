import { Link } from 'react-router-dom';
import { ArrowRight, CalendarCheck, Recycle, ShieldCheck, Trash2, Truck, Wallet } from 'lucide-react';
import { useDb, computeImpact } from '../data/store';
import { WASTE_CATEGORIES, WASTE_CATEGORY_LABELS } from '../domain/types';
import { Button } from '../components/ui';
import { CollectorCard } from '../components/CollectorCard';

const CATEGORY_ICONS = {
  household: Trash2,
  commercial: Truck,
  recyclable: Recycle,
  bulky: Truck,
  construction: Truck,
} as const;

export function LandingPage() {
  const db = useDb();
  const impact = computeImpact(db);
  const featured = db.collectors
    .filter((c) => c.availability === 'available')
    .slice(0, 3);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-forest text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-12 md:py-24">
          <div className="md:col-span-7">
            <p className="mb-5 text-xs font-medium tracking-[0.22em] text-amber">A CLEANER WAY FORWARD</p>
            <h1 className="text-5xl leading-[1.05] text-white md:text-7xl">
              Your waste. Your neighbourhood. <span className="text-amber">A cleaner tomorrow.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/85">
              Find trusted waste collectors around you and arrange a collection when you need one.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link to="/find" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-amber px-5 py-2.5 text-sm font-medium text-charcoal hover:bg-amber/90">
                Find a Collector <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/sign-up" className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-white/40 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10">
                Become a Collector
              </Link>
            </div>
          </div>
          <div className="flex flex-col justify-end gap-4 md:col-span-5">
            <div className="rounded-[var(--radius-md)] border border-white/15 bg-forest-deep/60 p-6">
              <p className="font-serif text-2xl leading-snug text-white">Start in your neighbourhood.</p>
              <p className="mt-3 text-sm text-white/75">
                Compare collectors who actually serve your area, see prices before you book, and follow each collection from request to completion.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-20">
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.18em] text-amber-ink">How zwaste works</p>
        <h2 className="max-w-2xl text-4xl md:text-5xl">Three steps from a full bin to a completed collection.</h2>
        <ol className="mt-12 grid gap-8 md:grid-cols-3">
          {[
            { n: '01', t: 'Find a collector', b: 'Search by neighbourhood and waste category. Only collectors who serve your area appear.' },
            { n: '02', t: 'Request a collection', b: 'See the price for fixed-price services before you submit. Quote-based services are labelled as awaiting a quote.' },
            { n: '03', t: 'Follow it through', b: 'Track each stage from pending to completed, then leave a review once the collection is done.' },
          ].map((step) => (
            <li key={step.n} className="border-t-2 border-forest pt-5">
              <span className="font-serif text-3xl text-amber-ink">{step.n}</span>
              <h3 className="mt-3 text-2xl">{step.t}</h3>
              <p className="mt-3 text-sm text-muted-text">{step.b}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Categories */}
      <section className="bg-paper py-20">
        <div className="mx-auto max-w-6xl px-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.18em] text-amber-ink">Waste categories</p>
          <h2 className="max-w-2xl text-4xl">Collectors list the categories they actually handle.</h2>
          <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {WASTE_CATEGORIES.map((c) => {
              const Icon = CATEGORY_ICONS[c];
              return (
                <li key={c}>
                  <Link to={`/find?category=${c}`} className="flex h-full flex-col gap-3 rounded-[var(--radius-md)] border border-border bg-ivory p-5 hover:border-forest">
                    <Icon size={20} className="text-forest" aria-hidden="true" />
                    <span className="font-medium text-charcoal">{WASTE_CATEGORY_LABELS[c]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Featured collectors */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mb-3 text-xs font-medium uppercase tracking-[0.18em] text-amber-ink">Featured collectors</p>
            <h2 className="text-4xl">Collectors taking requests now.</h2>
          </div>
          <Link to="/find" className="text-sm font-medium text-forest underline underline-offset-4">See all collectors</Link>
        </div>
        {featured.length === 0 ? (
          <p className="rounded-[var(--radius-md)] border border-dashed border-forest/30 p-8 text-sm text-muted-text">
            No collectors are listed yet. Collectors who join will appear here once their business profile and services are complete.
          </p>
        ) : (
          <div className="grid gap-6 md:grid-cols-3">
            {featured.map((c) => <CollectorCard key={c.id} db={db} collector={c} />)}
          </div>
        )}
      </section>

      {/* Benefits */}
      <section className="mx-auto grid max-w-6xl gap-10 px-5 pb-20 md:grid-cols-2">
        <div className="rounded-[var(--radius-md)] border border-border bg-paper p-8">
          <Wallet className="text-forest" size={24} aria-hidden="true" />
          <h2 className="mt-4 text-3xl">For residents</h2>
          <ul className="mt-5 flex flex-col gap-3 text-sm text-charcoal">
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" /> Compare services and starting prices before you book.</li>
            <li className="flex gap-2"><CalendarCheck size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" /> Pick a date and time that works, and see when a collector is unavailable.</li>
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" /> Reviews are only possible after a completed collection.</li>
          </ul>
        </div>
        <div id="become-a-collector" className="scroll-mt-24 rounded-[var(--radius-md)] bg-muted-green p-8">
          <Truck className="text-forest" size={24} aria-hidden="true" />
          <h2 className="mt-4 text-3xl">For collectors</h2>
          <ul className="mt-5 flex flex-col gap-3 text-sm text-charcoal">
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" /> Publish your services, prices and the neighbourhoods you cover.</li>
            <li className="flex gap-2"><CalendarCheck size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" /> Accept or decline requests and manage your schedule in one place.</li>
            <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" /> Joining does not mean you are verified. Verification is a separate process.</li>
          </ul>
          <div className="mt-6">
            <Link to="/sign-up"><Button>Join as a collector</Button></Link>
          </div>
        </div>
      </section>

      {/* Impact, from records only */}
      <section className="bg-forest py-20 text-white">
        <div className="mx-auto max-w-6xl px-5">
          <p className="mb-3 text-xs font-medium uppercase tracking-[0.18em] text-amber">Community impact</p>
          <h2 className="max-w-2xl text-4xl text-white md:text-5xl">Calculated from platform records only.</h2>
          <dl className="mt-12 grid grid-cols-2 gap-8 md:grid-cols-4">
            {[
              { k: 'Completed collections', v: impact.completedCollections },
              { k: 'Active collectors', v: impact.activeCollectors },
              { k: 'Neighbourhoods served', v: impact.neighbourhoodsServed },
              { k: 'Waste categories collected', v: impact.wasteCategoriesCollected },
            ].map((s) => (
              <div key={s.k} className="border-t border-white/25 pt-4">
                <dt className="text-sm text-white/75">{s.k}</dt>
                <dd className="mt-2 font-serif text-5xl text-amber">{s.v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 max-w-2xl text-sm text-white/70">
            zwaste does not report tonnes diverted or emissions avoided yet. Those figures need a measurement method and supporting data, so they are not shown.
          </p>
        </div>
      </section>
    </div>
  );
}
