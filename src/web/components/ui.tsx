import { faBagShopping, faGift, faStar, faUsers } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { isTrouble, troubleMessage } from '../api';
import { href, type Route } from '../hooks';

const tints = ['#0f6e7a', '#c2362c', '#8f5b12', '#6b3f86', '#2f5f9e', '#3d6b2f'];

function tintFor(id: string): string {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) | 0;
  return tints[Math.abs(hash) % tints.length]!;
}

export function Avatar({ id, name, url }: { id: string; name: string; url?: string | null }) {
  if (url) {
    return <img src={url} alt='' referrerPolicy='no-referrer' className='size-11 shrink-0 rounded-full object-cover' />;
  }

  return (
    <div
      aria-hidden='true'
      className='flex size-11 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white'
      style={{ background: tintFor(id) }}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </div>
  );
}

export function ReallyWantStar({ label }: { label: string }) {
  return <FontAwesomeIcon icon={faStar} className='text-sm text-accent' aria-label={label} title={label} />;
}

/** Page frame: a phone-width column with room for the tab bar. Tablets and computers widen it. */
export function Screen({ children }: { children: ReactNode }) {
  return <div className='mx-auto min-h-svh max-w-md pb-28 md:max-w-[1150px] md:pb-12'>{children}</div>;
}

/** Lays out cards in one column on phones, and in as many ~230px columns as wider screens hold. */
export const cardGrid = 'grid grid-cols-1 gap-2.5 px-4 md:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-3';

export function PageHeader(
  { eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode },
) {
  return (
    <header className='flex items-end gap-2 px-5 pt-14 pb-4'>
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        {eyebrow && <div className='text-sm text-muted'>{eyebrow}</div>}
        <h1 className='m-0 font-display text-[32px] leading-tight font-extrabold tracking-tight break-words'>
          {title}
        </h1>
        {subtitle && <div className='text-sm text-muted'>{subtitle}</div>}
      </div>
      {action}
    </header>
  );
}

/** Draws the accent border on an item card or row that holds a notification for me. An outline paints over a card-top thumbnail, which an inset ring can't. */
export const notificationBorder = 'rounded-[10px] outline-2 -outline-offset-2 outline-accent';

export function Card(
  { children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties },
) {
  return (
    <div className={`rounded-[10px] bg-card shadow-[0_1px_2px_rgba(0,0,0,0.06)] ${className}`} style={style}>
      {children}
    </div>
  );
}

/**
 * An item's thumbnail, or nothing at all when it has none or the browser can't load the image.
 * With cardTop, wider screens stretch it into a square across the top of its card.
 */
export function Thumbnail({ src, cardTop }: { src: string | null; cardTop?: boolean }) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) return null;
  return (
    <img
      src={src}
      alt=''
      loading='lazy'
      onError={() => setFailed(src)}
      className={`size-14 shrink-0 rounded-md bg-chip object-cover ${
        cardTop
          ? 'md:-mx-4 md:-mt-3.5 md:mb-1 md:aspect-square md:h-auto md:w-[calc(100%+2rem)] md:max-w-none md:rounded-none md:rounded-t-[10px]'
          : ''
      }`}
    />
  );
}

export function Loading() {
  return <p className='px-5 py-8 text-center text-muted'>Loading…</p>;
}

/** An error, with a Try again button when the server or the network failed, not the member's input. */
export function ErrorMessage({ error, retry }: { error: unknown; retry?: () => void }) {
  const trouble = isTrouble(error);
  return (
    <div
      role='alert'
      className='mx-4 flex items-center gap-3 rounded-[10px] bg-accent-soft px-4 py-3 text-sm text-danger'
    >
      <p className='m-0 flex-1'>{trouble || !(error instanceof Error) ? troubleMessage : error.message}</p>
      {trouble && retry && (
        <button type='button' onClick={retry} className='h-9 shrink-0 rounded-lg bg-card px-3 font-medium text-ink'>
          Try again
        </button>
      )}
    </div>
  );
}

const tabs: { route: Route; label: string; icon: typeof faUsers }[] = [
  { route: { name: 'family' }, label: 'Family', icon: faUsers },
  { route: { name: 'mine' }, label: 'My list', icon: faGift },
  { route: { name: 'buying' }, label: 'Buying', icon: faBagShopping },
];

export function TabBar({ active }: { active: Route['name'] }) {
  // The Family tab covers someone else's list.
  const current = active === 'list' ? 'family' : active;

  return (
    <nav className='fixed inset-x-0 bottom-0 border-t border-line bg-card pb-[max(env(safe-area-inset-bottom),12px)] md:top-0 md:bottom-auto md:z-20 md:border-t-0 md:border-b md:pb-0'>
      <ul className='mx-auto grid max-w-md grid-cols-3 md:flex md:h-12 md:max-w-[1150px] md:gap-1 md:px-3'>
        {tabs.map(tab => {
          const selected = tab.route.name === current;
          return (
            <li key={tab.label}>
              <a
                href={href(tab.route)}
                aria-current={selected ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 pt-2 text-xs md:h-full md:min-h-0 md:flex-row md:gap-2 md:px-4 md:pt-0 md:text-sm ${
                  selected ? 'font-bold text-primary' : 'text-muted'
                }`}
              >
                <FontAwesomeIcon icon={tab.icon} className='text-xl md:text-base' aria-hidden='true' />
                {tab.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
