import { useReadOnly, useStatusPage } from '../hooks';

const outageText = 'Wishlists is down. It’s not you.';

/** The status page's health badge and a link to it, or nothing until the maintainer sets one up. */
function StatusLink() {
  const { data } = useStatusPage();
  if (!data?.url) return null;
  return (
    <a href={data.url} target='_blank' rel='noopener noreferrer' className='flex items-center gap-2 underline'>
      {data.badge && <img src={data.badge} alt='' className='h-5' />}
      Check the status page
    </a>
  );
}

/** Tells the member why the app shows the saved copy, and that nobody can change it. */
export function ReadOnlyBanner({ theirs }: { theirs: boolean }) {
  const readOnly = useReadOnly();
  if (!readOnly) return null;
  return (
    <div
      role='status'
      className='sticky top-0 z-10 bg-primary md:top-12 px-5 pt-[max(env(safe-area-inset-top),12px)] pb-3 text-sm text-on-primary'
    >
      <div className='mx-auto flex max-w-md flex-col gap-1.5 md:max-w-[1150px]'>
        <p className='m-0 font-medium'>{readOnly === 'offline' ? 'You’re offline.' : outageText}</p>
        {readOnly === 'outage' && <StatusLink />}
        {theirs && <p className='m-0'>Bought marks are hidden, so check before you buy.</p>}
      </div>
    </div>
  );
}

/** Fills the whole screen during an outage when the phone has no saved copy yet. */
export function OutagePage() {
  return (
    <main className='mx-auto flex min-h-svh max-w-md flex-col items-start justify-center gap-4 px-6'>
      <h1 className='m-0 font-display text-[32px] leading-tight font-extrabold tracking-tight'>{outageText}</h1>
      <div className='text-primary'>
        <StatusLink />
      </div>
      <button
        type='button'
        onClick={() => window.location.reload()}
        className='h-11 rounded-[10px] bg-primary px-4 font-medium text-on-primary'
      >
        Try again
      </button>
    </main>
  );
}
