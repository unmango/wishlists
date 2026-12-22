// PROTOTYPE for "How does a member switch circles on the phone?" (#598). Throwaway: never merge to main.
// Three variants of where the circle switcher lives, picked with ?variant=A|B|C, and ?circles=0|1|3 for how many
// circles the member belongs to. The circles are made up and switching one changes no data.
import { faCheck, faChevronDown, faChevronLeft, faChevronRight, faEnvelopeOpenText } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { BottomSheet } from '../components/BottomSheet';
import { Screen } from '../components/ui';
import { useSignOut } from '../hooks';

const variants = { A: 'Title menu', B: 'In the You sheet', C: 'Circle chips' } as const;
type Variant = keyof typeof variants;
const allCircles = [
  { id: 'c1', name: 'The household' },
  { id: 'c2', name: 'Ski trip crew' },
  { id: 'c3', name: 'Book club' },
];

const params = () => new URLSearchParams(window.location.search);
const listeners = new Set<() => void>();
let currentId = 'c1';

function setParam(key: string, value: string) {
  const p = params();
  p.set(key, value);
  history.replaceState(null, '', `?${p}${window.location.hash}`);
  listeners.forEach(l => l());
}

function pick(id: string) {
  currentId = id;
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

export function useCircles() {
  const snapshot = useSyncExternalStore(subscribe, () => `${window.location.search}|${currentId}`);
  const p = new URLSearchParams(snapshot.split('|')[0]);
  const variant = (p.get('variant') ?? 'A') as Variant;
  const circles = allCircles.slice(0, Number(p.get('circles') ?? 3));
  const current = circles.find(c => c.id === currentId) ?? circles[0];
  return { variant, circles, current, many: circles.length > 1 };
}

function CircleList({ onPicked }: { onPicked?: () => void }) {
  const { circles, current } = useCircles();
  return (
    <ul className='m-0 flex list-none flex-col gap-1 p-0'>
      {circles.map(c => (
        <li key={c.id}>
          <button
            type='button'
            onClick={() => (pick(c.id), onPicked?.())}
            className={`flex h-13 w-full items-center gap-3 rounded-xl border px-3.5 text-left text-base ${
              c.id === current?.id ? 'border-primary bg-chip font-medium' : 'border-field bg-card'
            }`}
          >
            <span className='flex-1'>{c.name}</span>
            {c.id === current?.id && <FontAwesomeIcon icon={faCheck} className='text-primary' />}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Variant A: the circle's name is the Family title, and tapping it opens a sheet of circles. */
function TitleMenu({ name }: { name: string }) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type='button' onClick={() => setOpen(true)} className='flex items-center gap-2 text-left text-white'>
        <h1 className='m-0 font-display text-[32px] leading-tight font-extrabold tracking-tight'>{name}</h1>
        <FontAwesomeIcon icon={faChevronDown} className='text-lg text-hero-muted' />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} labelledBy={titleId}>
        <h2 id={titleId} className='m-0 text-center font-display text-lg font-extrabold'>Your circles</h2>
        <CircleList onPicked={() => setOpen(false)} />
        <p className='m-0 text-sm text-soft'>Family, My list and Buying all show the circle you pick.</p>
      </BottomSheet>
    </>
  );
}

/** Replaces the Family screen's "Family" title. */
export function CircleTitle() {
  const { variant, current, many } = useCircles();
  if (!current) return null;
  if (variant === 'A' && many) return <TitleMenu name={current.name} />;
  return <h1 className='m-0 font-display text-[32px] leading-tight font-extrabold tracking-tight'>{current.name}</h1>;
}

/** The eyebrow on My list and What I'm buying, so a member in several circles knows which one they're looking at. */
export function circleEyebrow(base: string | undefined, variant: Variant, name: string | undefined, many: boolean) {
  if (!many || variant === 'C' || !name) return base;
  return base ? `${name} · ${base}` : name;
}

/** Variant B: a "Circles" section at the top of the You sheet. */
export function YouSheetCircles() {
  const { variant, many } = useCircles();
  if (variant !== 'B' || !many) return null;
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='m-0 text-sm font-medium text-muted'>Circles</h3>
      <CircleList />
    </section>
  );
}

/** Variant C: a row of circle chips pinned above every screen. */
export function CircleChips() {
  const { variant, circles, current, many } = useCircles();
  if (variant !== 'C' || !many) return null;
  return (
    <div className='sticky top-0 z-10 flex gap-2 overflow-x-auto border-b border-line bg-card px-4 py-2.5'>
      {circles.map(c => (
        <button
          key={c.id}
          type='button'
          onClick={() => pick(c.id)}
          className={`h-9 shrink-0 rounded-full px-4 text-sm ${
            c.id === current?.id ? 'bg-primary font-medium text-on-primary' : 'bg-chip text-soft'
          }`}
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}

/** A signed-in person in no circle sees this instead of the tabs. */
export function NoCircle({ name }: { name: string }) {
  const signOut = useSignOut();
  return (
    <Screen>
      <div className='flex min-h-svh flex-col items-center justify-center gap-4 px-8 text-center'>
        <FontAwesomeIcon icon={faEnvelopeOpenText} className='text-5xl text-primary' />
        <h1 className='m-0 font-display text-[28px] font-extrabold tracking-tight'>Ask for an invite</h1>
        <p className='m-0 text-soft'>
          Hi, {name}. You’re not in a circle yet. Ask someone in a circle to send you an invite link, then open it on
          this phone.
        </p>
        <button
          type='button'
          onClick={() => void signOut.trigger()}
          className='h-12 rounded-xl border border-field px-6 text-base font-medium text-danger'
        >
          Sign out
        </button>
      </div>
    </Screen>
  );
}

/** Floating bar for flipping variants and circle counts. Dev builds only. */
export function PrototypeSwitcher() {
  const { variant, circles } = useCircles();
  const keys = Object.keys(variants) as Variant[];
  const step = (d: number) => setParam('variant', keys[(keys.indexOf(variant) + d + keys.length) % keys.length] ?? 'A');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!import.meta.env.DEV) return null;
  return (
    <div data-prototype-bar className='fixed inset-x-0 bottom-24 z-50 flex justify-center'>
      <div className='flex items-center gap-1 rounded-full bg-black px-2 py-1 text-sm text-white shadow-lg'>
        <button type='button' aria-label='Previous variant' onClick={() => step(-1)} className='size-8'>
          <FontAwesomeIcon icon={faChevronLeft} />
        </button>
        <span className='px-1'>{variant} ({variants[variant]})</span>
        <button type='button' aria-label='Next variant' onClick={() => step(1)} className='size-8'>
          <FontAwesomeIcon icon={faChevronRight} />
        </button>
        {[0, 1, 3].map(n => (
          <button
            key={n}
            type='button'
            onClick={() => setParam('circles', String(n))}
            className={`size-8 rounded-full ${circles.length === n ? 'bg-white text-black' : ''}`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
