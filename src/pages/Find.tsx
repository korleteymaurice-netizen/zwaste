import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { averageRating, currentUser, loadSampleListings, startingPrice, useDb } from '../data/store';
import { useState } from 'react';
import { WASTE_CATEGORIES, WASTE_CATEGORY_LABELS, type Availability, type WasteCategory } from '../domain/types';
import { CollectorCard } from '../components/CollectorCard';
import { PageContainer, PageHeading } from '../components/layout';
import { Button, EmptyState, Field, Notice, SelectInput, TextInput } from '../components/ui';


type Sort = 'price' | 'rating' | 'name';

function isCategory(v: string | null): v is WasteCategory {
  return (WASTE_CATEGORIES as readonly string[]).includes(v ?? '');
}

export function FindPage() {
  const db = useDb();
  const user = currentUser(db);
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const category = isCategory(params.get('category')) ? (params.get('category') as WasteCategory) : '';
  const neighbourhood = params.get('area') ?? '';
  const availability = (params.get('availability') ?? '') as Availability | '';
  const maxPrice = params.get('max') ?? '';
  const sort = (params.get('sort') ?? 'name') as Sort;

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const neighbourhoods = useMemo(
    () => [...new Set(db.collectors.flatMap((c) => c.serviceAreas))].sort(),
    [db.collectors],
  );

  const [sampleMessage, setSampleMessage] = useState<string | null>(null);

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const cap = maxPrice !== '' ? Number(maxPrice) : null;
    const filtered = db.collectors.filter((c) => {
      if (needle && !c.businessName.toLowerCase().includes(needle) && !c.serviceAreas.some((a) => a.toLowerCase().includes(needle))) return false;
      if (category && !c.categories.includes(category)) return false;
      if (neighbourhood && !c.serviceAreas.includes(neighbourhood)) return false;
      if (availability && c.availability !== availability) return false;
      if (cap !== null && Number.isFinite(cap)) {
        const p = startingPrice(db, c.id);
        if (p !== null && p > cap) return false;
      }
      return true;
    });
    return filtered.sort((a, b) => {
      if (sort === 'price') {
        const pa = startingPrice(db, a.id) ?? Number.POSITIVE_INFINITY;
        const pb = startingPrice(db, b.id) ?? Number.POSITIVE_INFINITY;
        return pa - pb;
      }
      if (sort === 'rating') {
        const ra = averageRating(db, a.id)?.average ?? -1;
        const rb = averageRating(db, b.id)?.average ?? -1;
        return rb - ra;
      }
      return a.businessName.localeCompare(b.businessName);
    });
  }, [db, q, category, neighbourhood, availability, maxPrice, sort]);

  return (
    <PageContainer>
      <PageHeading
        eyebrow={user?.role === 'resident' || !user ? 'Discovery' : 'Browse'}
        title={user ? `Hello, ${user.fullName.split(' ')[0]}.` : 'Find a collector'}
      >
        Collectors who serve your neighbourhood, with their categories, starting prices and availability.
      </PageHeading>

      <form role="search" aria-label="Find collectors" className="mb-8 grid gap-4 rounded-[var(--radius-md)] border border-border bg-paper p-5 md:grid-cols-12" onSubmit={(e) => e.preventDefault()}>
        <div className="md:col-span-4">
          <Field label="Search by collector or neighbourhood">
            {({ id }) => <TextInput id={id} type="search" value={q} placeholder="e.g. East Legon" onChange={(e) => update('q', e.target.value)} />}
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Waste category">
            {({ id }) => (
              <SelectInput id={id} value={category} onChange={(e) => update('category', e.target.value)}>
                <option value="">All categories</option>
                {WASTE_CATEGORIES.map((c) => <option key={c} value={c}>{WASTE_CATEGORY_LABELS[c]}</option>)}
              </SelectInput>
            )}
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Neighbourhood">
            {({ id }) => (
              <SelectInput id={id} value={neighbourhood} onChange={(e) => update('area', e.target.value)}>
                <option value="">All neighbourhoods</option>
                {neighbourhoods.map((n) => <option key={n} value={n}>{n}</option>)}
              </SelectInput>
            )}
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Availability">
            {({ id }) => (
              <SelectInput id={id} value={availability} onChange={(e) => update('availability', e.target.value)}>
                <option value="">Any</option>
                <option value="available">Available</option>
                <option value="temporarily_unavailable">Temporarily unavailable</option>
                <option value="unavailable">Unavailable</option>
              </SelectInput>
            )}
          </Field>
        </div>
        <div className="md:col-span-1">
          <Field label="Max GH₵">
            {({ id }) => <TextInput id={id} type="number" min={0} inputMode="decimal" value={maxPrice} onChange={(e) => update('max', e.target.value)} />}
          </Field>
        </div>
        <div className="md:col-span-1">
          <Field label="Sort by">
            {({ id }) => (
              <SelectInput id={id} value={sort} onChange={(e) => update('sort', e.target.value)}>
                <option value="name">Name</option>
                <option value="price">Price</option>
                <option value="rating">Rating</option>
              </SelectInput>
            )}
          </Field>
        </div>
      </form>

      <p className="mb-5 text-sm text-muted-text" aria-live="polite">
        {results.length} collector{results.length === 1 ? '' : 's'} found
      </p>

      {sampleMessage && (
        <div className="mb-8">
          <Notice tone="success">{sampleMessage}</Notice>
        </div>
      )}

      {db.collectors.length === 0 && (
        <div className="mb-8">
          <Notice tone="info">
            <p>No collectors are listed yet. You can load clearly labelled sample listings to explore the marketplace. They are not real businesses.</p>
            <div className="mt-3">
              <Button
                variant="secondary"
                onClick={async () => {
                  const r = await loadSampleListings();
                  setSampleMessage(r.ok ? `Loaded ${r.value} sample listing${r.value === 1 ? '' : 's'}.` : r.error);
                }}
              >
                Load sample listings
              </Button>
            </div>
          </Notice>
        </div>
      )}

      {results.length === 0 ? (
        <EmptyState icon={<SearchX size={28} />} title="No collectors match these filters">
          Try another neighbourhood or category, or remove the price limit.
        </EmptyState>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {results.map((c) => <CollectorCard key={c.id} db={db} collector={c} />)}
        </div>
      )}
    </PageContainer>
  );
}
