import { faCheck, faGift } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { type FormEvent, useId, useState } from 'react';
import type { Me } from '../api';
import { modes, themeFor, themes } from '../appearance/appearance';
import { displayNameLimit, memberUsingName, parseDisplayName } from '../displayName';
import { useMembers, useReadOnly, useSetAppearance, useSetDisplayName, useSetSurpriseMe, useSignOut } from '../hooks';
import { BottomSheet } from './BottomSheet';
import { YouSheetCircles } from '../prototype/circleSwitcher';
import { ErrorMessage } from './ui';

type Props = { me: Me; open: boolean; onClose: () => void };

/** Edits the name other members see. Blank or "Use my Google name" brings back the Google name. */
function DisplayNameForm({ me, readOnly }: { me: Me; readOnly: boolean }) {
  const inputId = useId();
  const [name, setName] = useState(me.chosenName ?? '');
  const setDisplayName = useSetDisplayName();
  const { data: members } = useMembers();
  const parsed = parseDisplayName(name);
  const chosen = parsed.success ? parsed.data : undefined;
  const unchanged = chosen === me.chosenName;
  // The API accepts a shared name, so the warning only asks the member to confirm it.
  const taken = chosen && !unchanged ? memberUsingName(chosen, members ?? [], me.id) : undefined;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (chosen !== undefined && !unchanged) void setDisplayName.trigger(chosen);
  }

  function clearName() {
    setName('');
    void setDisplayName.trigger(null);
  }

  return (
    <form onSubmit={submit} className='flex flex-col gap-2'>
      <label htmlFor={inputId} className='text-sm font-medium text-muted'>Display name</label>
      <div className='flex gap-2'>
        <input
          id={inputId}
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder={me.googleName}
          maxLength={displayNameLimit}
          disabled={readOnly}
          autoComplete='nickname'
          className='h-11 min-w-0 flex-1 rounded-xl border-[1.5px] border-field bg-card px-3.5 text-base text-ink outline-none focus:border-primary'
        />
        <button
          type='submit'
          disabled={readOnly || unchanged || chosen === undefined || setDisplayName.isMutating}
          className='h-11 shrink-0 rounded-[10px] bg-primary px-4 font-medium text-on-primary disabled:opacity-50'
        >
          {taken ? 'Save anyway' : 'Save'}
        </button>
      </div>
      {taken && (
        <p role='status' className='m-0 text-sm text-soft'>
          {taken.displayName} already uses this name. Save it anyway, or pick another so members can tell you apart.
        </p>
      )}
      {!parsed.success && <p role='alert' className='m-0 text-sm text-danger'>{parsed.error.issues[0]?.message}</p>}
      {me.chosenName && !readOnly && (
        <button
          type='button'
          onClick={clearName}
          disabled={setDisplayName.isMutating}
          className='h-9 self-start text-sm font-medium text-primary disabled:opacity-50'
        >
          Use my Google name ({me.googleName})
        </button>
      )}
      {setDisplayName.error && <ErrorMessage error={setDisplayName.error} />}
    </form>
  );
}

/** A toggle that hides which other gift-giver is getting each item, on every wishlist I look at. */
function SurpriseMeSwitch({ me, readOnly }: { me: Me; readOnly: boolean }) {
  const setSurpriseMe = useSetSurpriseMe();
  const on = me.surpriseMe;
  return (
    <div className='flex flex-col gap-2'>
      <button
        type='button'
        aria-pressed={on}
        disabled={readOnly || setSurpriseMe.isMutating}
        onClick={() => void setSurpriseMe.trigger(!on)}
        className={`flex h-13 items-center gap-2.5 rounded-xl border px-3.5 text-left text-base disabled:opacity-50 ${
          on ? 'border-primary bg-chip' : 'border-field bg-card'
        }`}
      >
        <FontAwesomeIcon icon={faGift} className={`text-lg ${on ? 'text-primary' : 'text-field'}`} aria-hidden='true' />
        Surprise me
      </button>
      <p className='m-0 text-sm text-soft'>
        Hides who’s getting what on other wishlists. You still see which items someone took.
      </p>
      {setSurpriseMe.error && <ErrorMessage error={setSurpriseMe.error} />}
    </div>
  );
}

/** The signed-in member's own sheet: their display name, appearance, Surprise me, and signing out. */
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

      <YouSheetCircles />

      <DisplayNameForm me={me} readOnly={readOnly} />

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

      <SurpriseMeSwitch me={me} readOnly={readOnly} />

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
