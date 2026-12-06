import type { ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { collectorForUser, currentUser, signOutCurrent, useDb } from '../data/store';
import type { Role } from '../domain/types';
import { Button, Notice } from './ui';

export function Wordmark() {
  return (
    <Link to="/" className="group inline-flex flex-col leading-none" aria-label="zwaste home">
      <span className="font-serif text-3xl text-forest">zwaste</span>
      <span className="mt-1 text-[10px] font-medium tracking-[0.22em] text-amber-ink">A CLEANER WAY FORWARD</span>
    </Link>
  );
}

const PUBLIC_LINKS = [
  { to: '/find', label: 'Find Collectors' },
  { to: '/#how-it-works', label: 'How It Works' },
  { to: '/#become-a-collector', label: 'Become a Collector' },
];

export function SiteHeader() {
  const db = useDb();
  const user = currentUser(db);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const home = user ? (user.role === 'collector' ? '/collector' : '/find') : '/';
  const links = user?.role === 'resident'
    ? [{ to: '/find', label: 'Find Collectors' }, { to: '/bookings', label: 'My Bookings' }]
    : user?.role === 'collector'
      ? [{ to: '/collector', label: 'Business Overview' }]
      : PUBLIC_LINKS;

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-ivory/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <Link to={home}>
          <Wordmark />
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-6 md:flex">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className="text-sm font-medium text-charcoal hover:text-forest">
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <span className="text-sm text-muted-text">{user.fullName.split(' ')[0]}</span>
              <Button
                variant="secondary"
                onClick={() => {
                  void signOutCurrent();
                  navigate('/');
                }}
              >
                <LogOut size={16} aria-hidden="true" /> Sign out
              </Button>
            </>
          ) : (
            <>
              <Link to="/sign-in" className="px-3 py-2 text-sm font-medium text-forest hover:underline">
                Sign In
              </Link>
              <Link to="/sign-up" className="inline-flex min-h-11 items-center rounded-[var(--radius-sm)] bg-forest px-4 text-sm font-medium text-white hover:bg-forest-deep">
                Get Started
              </Link>
            </>
          )}
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-sm)] text-forest md:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-border bg-paper px-5 py-4 md:hidden">
          <ul className="flex flex-col">
            {links.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} onClick={() => setOpen(false)} className="flex min-h-11 items-center text-base text-charcoal">
                  {l.label}
                </NavLink>
              </li>
            ))}
            {user ? (
              <li>
                <button
                  type="button"
                  className="flex min-h-11 items-center text-base text-forest"
                  onClick={() => {
                    void signOutCurrent();
                    setOpen(false);
                    navigate('/');
                  }}
                >
                  Sign out
                </button>
              </li>
            ) : (
              <>
                <li><Link to="/sign-in" onClick={() => setOpen(false)} className="flex min-h-11 items-center text-base text-forest">Sign In</Link></li>
                <li><Link to="/sign-up" onClick={() => setOpen(false)} className="flex min-h-11 items-center text-base text-forest">Get Started</Link></li>
              </>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-border bg-paper">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-3">
        <div>
          <Wordmark />
          <p className="mt-4 max-w-xs text-sm text-muted-text">
            Find trusted waste collectors around you and arrange a collection when you need one. Starting in Ghana.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-6 text-sm md:col-span-2">
          <div className="flex flex-col gap-2">
            <p className="font-medium text-charcoal">Residents</p>
            <Link to="/find" className="text-muted-text hover:text-forest">Find collectors</Link>
            <Link to="/bookings" className="text-muted-text hover:text-forest">My bookings</Link>
          </div>
          <div className="flex flex-col gap-2">
            <p className="font-medium text-charcoal">Collectors</p>
            <Link to="/sign-up" className="text-muted-text hover:text-forest">Join as a collector</Link>
            <Link to="/sign-in" className="text-muted-text hover:text-forest">Sign in</Link>
          </div>
        </nav>
      </div>
      <p className="border-t border-border px-5 py-6 text-center text-xs text-muted-text">
        © {new Date().getFullYear()} zwaste. Sample listings are labelled and are not real businesses.
      </p>
    </footer>
  );
}

export function PublicLayout() {
  const { hash, pathname } = useLocation();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash, pathname]);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}

/** Blocks access unless a user is signed in with the required role. Server-side checks still apply on every write. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const db = useDb();
  const location = useLocation();
  const user = currentUser(db);
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  if (user.role !== role) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16">
        <Notice tone="warning">
          This page is for {role === 'collector' ? 'collectors' : 'residents'}. You are signed in as a {user.role}.
        </Notice>
      </div>
    );
  }
  if (role === 'collector' && !collectorForUser(db, user.id) && location.pathname !== '/collector/profile') {
    return <Navigate to="/collector/profile" replace state={{ needsProfile: true }} />;
  }
  return <>{children}</>;
}

export function PageContainer({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 py-10 md:py-14 ${className}`}>{children}</div>;
}

export function PageHeading({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-10 max-w-3xl">
      {eyebrow && <p className="mb-3 text-xs font-medium uppercase tracking-[0.18em] text-amber-ink">{eyebrow}</p>}
      <h1 className="text-4xl md:text-5xl">{title}</h1>
      {children && <div className="mt-4 text-base text-muted-text">{children}</div>}
    </div>
  );
}

export function NotFound() {
  const location = useLocation();
  return (
    <PageContainer>
      <PageHeading eyebrow="Not found" title="This page does not exist">
        <span>Nothing lives at {location.pathname}.</span>
      </PageHeading>
      <Link to="/" className="font-medium text-forest underline underline-offset-4">Return to zwaste</Link>
    </PageContainer>
  );
}

export { Outlet };
