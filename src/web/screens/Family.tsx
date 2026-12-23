import { faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';
import type { Me, Member } from '../api';
import { cardFadeBackground, themeFor } from '../appearance/appearance';
import { Avatar, Card, ErrorMessage, Loading, Screen } from '../components/ui';
import { YouSheet } from '../components/YouSheet';
import { toNumber, wishlistName } from '../format';
import { href, useMembers } from '../hooks';

function summary(member: Member): string {
  const items = toNumber(member.itemCount) ?? 0;
  const reallyWant = toNumber(member.reallyWantCount) ?? 0;
  if (items === 0) return 'Nothing added yet';
  const base = `${items} ${items === 1 ? 'item' : 'items'}`;
  return reallyWant > 0 ? `${base} · ${reallyWant} really want` : base;
}

export function Family({ me }: { me: Me }) {
  const { data, error, isLoading, mutate } = useMembers();
  const [youOpen, setYouOpen] = useState(false);
  const others = data?.filter(m => m.id !== me.id) ?? [];
  const viewer = themeFor(me.appearance?.themeId);

  return (
    <Screen>
      <header className='mb-4 flex items-end gap-2 bg-hero px-5 pt-14 pb-6 text-white'>
        <div className='flex flex-1 flex-col gap-1'>
          <div className='text-sm text-hero-muted'>Hi, {me.displayName}</div>
          <h1 className='m-0 font-display text-[32px] leading-tight font-extrabold tracking-tight'>Family</h1>
        </div>
        <button
          type='button'
          aria-label='You: display name, appearance, Surprise me and sign out'
          aria-haspopup='dialog'
          onClick={() => setYouOpen(true)}
          className='rounded-full'
        >
          <Avatar id={me.id} name={me.displayName} url={me.avatarUrl} />
        </button>
      </header>
      <YouSheet me={me} open={youOpen} onClose={() => setYouOpen(false)} />

      {isLoading && <Loading />}
      {error && <ErrorMessage error={error} retry={() => void mutate()} />}
      {data && others.length === 0 && (
        <p className='px-5 text-muted'>
          No other lists yet. You’ll see each member’s list here once they open the app.
        </p>
      )}

      <ul className='grid grid-cols-1 gap-2.5 px-4 md:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] md:gap-3'>
        {others.map(member => {
          const background = cardFadeBackground(viewer, member.wishlistThemeId);
          return (
            <li key={member.id}>
              <Card className='h-full' style={{ background }}>
                <a
                  href={href({ name: 'list', id: member.wishlistId })}
                  className='flex h-full min-h-11 items-center gap-3.5 px-4 py-3.5 text-ink'
                >
                  <Avatar id={member.id} name={member.displayName} url={member.avatarUrl} />
                  <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
                    <div className='truncate text-[17px] font-medium'>
                      {wishlistName(member.wishlistTitle, member.displayName)}
                    </div>
                    <div className='truncate text-sm text-soft'>{member.displayName}</div>
                    {/* Muted text doesn’t reach 4.5:1 on the fade, so a faded card shows its summary in soft. */}
                    <div className={`text-[13px] ${background ? 'text-soft' : 'text-muted'}`}>{summary(member)}</div>
                  </div>
                  <FontAwesomeIcon icon={faChevronRight} className='text-faint' aria-hidden='true' />
                </a>
              </Card>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}
