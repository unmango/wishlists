import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId } from 'react';
import type { Me } from '../api';
import { modes, themeFor, themes } from '../appearance/appearance';
import { useReadOnly, useSetAppearance, useSignOut } from '../hooks';
import { BottomSheet } from './BottomSheet';
import { ErrorMessage } from './ui';

type Props = { me: Me; open: boolean; onClose: () => void };

/** The signed-in member's own sheet: their appearance, and signing out. */
export function YouSheet({ me, open, onClose }: Props) {
  const titleId = useId();
  const setAppearance = useSetAppearance();
  const signOut = useSignOut();
  const readOnly = !!useReadOnly();
  const current = me.appearance;
  const theme = themeFor(current?.themeId);
  const mode = current?.mode ?? 'phone';
  // Keeps a theme id this build doesn't know, such as one a newer release saved.
  const themeId = current?.themeId ?? theme.id;

  return (
    <BottomSheet open={open} onClose={onClose} labelledBy={titleId}>
      <div className='flex items-center justify-between'>
        <span className='min-w-16' />
        <h2 id={titleId} className='m-0 font-display text-lg font-extrabold'>You</h2>
        <button type='button' onClick={onClose} className='h-11 min-w-16 text-right text-base font-medium text-primary'>
          Done
        </button>
      </div>

      <fieldset disabled={readOnly} className='m-0 flex flex-col gap-2 border-0 p-0'>
        <legend className='mb-2 text-sm font-medium text-muted'>Appearance</legend>
        <div className='grid grid-cols-3 gap-1 rounded-xl bg-chip p-1'>
          {modes.map(x => (
            <label
              key={x.mode}
              className='flex h-11 cursor-pointer items-center justify-center rounded-lg text-center text-sm text-soft has-checked:bg-card has-checked:font-medium has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-primary'
            >
              <input
                type='radio'
                name='mode'
                className='sr-only'
                checked={mode === x.mode}
                onChange={() => void setAppearance.trigger({ themeId, mode: x.mode })}
              />
              {x.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={readOnly} className='m-0 flex flex-col gap-2 border-0 p-0'>
        <legend className='mb-2 text-sm font-medium text-muted'>Theme</legend>
        <div className='flex flex-wrap gap-3'>
          {themes.map(x => (
            <label key={x.id} className='flex cursor-pointer flex-col items-center gap-1 text-[13px] text-soft'>
              <input
                type='radio'
                name='theme'
                className='peer sr-only'
                checked={theme.id === x.id}
                onChange={() =>
                  void setAppearance.trigger({ themeId: x.id, mode })}
              />
              <span
                aria-hidden='true'
                className='flex size-11 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-primary'
                style={{
                  background: `linear-gradient(135deg, ${x.light.colors.primary} 50%, ${x.light.colors.accent} 50%)`,
                }}
              >
                {theme.id === x.id && <FontAwesomeIcon icon={faCheck} />}
              </span>
              {x.name}
            </label>
          ))}
        </div>
      </fieldset>

      {setAppearance.error && <ErrorMessage error={setAppearance.error} />}
      {signOut.error && <ErrorMessage error={signOut.error} />}

      <button
        type='button'
        onClick={() => void signOut.trigger()}
        disabled={signOut.isMutating}
        className='h-12 rounded-xl border border-field text-base font-medium text-danger disabled:opacity-50'
      >
        Sign out
      </button>
    </BottomSheet>
  );
}
