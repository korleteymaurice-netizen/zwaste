import { Link } from 'react-router-dom';
import { MapPin, Star } from 'lucide-react';
import { averageRating, startingPrice, type Db } from '../data/store';
import type { Collector } from '../domain/types';
import { WASTE_CATEGORY_LABELS } from '../domain/types';
import { formatGHS } from '../domain/money';
import { AvailabilityBadge, Card } from './ui';

export function CollectorCard({ db, collector }: { db: Db; collector: Collector }) {
  const price = startingPrice(db, collector.id);
  const rating = averageRating(db, collector.id);
  return (
    <Card className="flex flex-col gap-4 p-5 transition-shadow hover:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-4">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-forest font-serif text-xl text-amber"
          >
            {collector.businessName.charAt(0)}
          </div>
          <div>
            <h3 className="text-xl leading-snug">
              <Link to={`/collectors/${collector.id}`} className="hover:underline underline-offset-4">
                {collector.businessName}
              </Link>
            </h3>
            {collector.isSample && (
              <span className="mt-1 inline-block rounded bg-amber/20 px-2 py-0.5 text-[11px] font-medium text-amber-ink">
                Sample listing
              </span>
            )}
          </div>
        </div>
      </div>
      <p className="flex items-center gap-1.5 text-sm text-muted-text">
        <MapPin size={15} aria-hidden="true" />
        {collector.serviceAreas.join(', ')}
      </p>
      <ul className="flex flex-wrap gap-2" aria-label="Services">
        {collector.categories.map((c) => (
          <li key={c} className="rounded-full border border-border px-2.5 py-1 text-xs text-charcoal">
            {WASTE_CATEGORY_LABELS[c]}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-col gap-1">
          <AvailabilityBadge availability={collector.availability} />
          {rating ? (
            <span className="flex items-center gap-1 text-sm text-charcoal">
              <Star size={14} className="fill-amber text-amber" aria-hidden="true" />
              {rating.average.toFixed(1)} from {rating.count} review{rating.count === 1 ? '' : 's'}
            </span>
          ) : (
            <span className="text-sm text-muted-text">No reviews yet</span>
          )}
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-text">Starting from</p>
          <p className="font-medium text-charcoal">{price !== null ? formatGHS(price) : 'Quote only'}</p>
        </div>
      </div>
    </Card>
  );
}
