import { type FormEvent, useState } from 'react';
import { buyingNoteSchema } from '../buyingNotes';
import { itemLimits } from '../itemRules';

const chip = 'h-9 shrink-0 rounded-[10px] bg-chip px-3 text-[13px] text-soft disabled:opacity-50';

type Props = {
  note: string | null | undefined;
  /** True when I'm on the copy, so I can change its note. */
  editable: boolean;
  busy: boolean;
  save: (note: string | null) => void;
};

/**
 * What the gift-givers on a copy are getting. The note fits one line until someone taps it to read all of it.
 * Gift-givers on the copy can add, change or clear it.
 */
export function BuyingNote({ note, editable, busy, save }: Props) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string>();

  function edit() {
    setTyped(note ?? '');
    setError(undefined);
    setEditing(true);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = buyingNoteSchema.safeParse(typed);
    setError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (!parsed.success) return;
    save(parsed.data);
    setEditing(false);
  }

  if (editing) {
    return (
      <form onSubmit={submit} noValidate className='flex flex-col gap-1'>
        <div className='flex items-center gap-2'>
          <input
            value={typed}
            onChange={e => setTyped(e.target.value)}
            maxLength={itemLimits.buyingNote}
            placeholder='What you’re getting'
            aria-label='Buying note'
            aria-invalid={error ? true : undefined}
            autoFocus
            className={`h-9 min-w-0 flex-1 rounded-lg border bg-card px-2.5 text-sm text-ink outline-none focus:border-primary ${
              error ? 'border-danger' : 'border-field'
            }`}
          />
          <button type='submit' disabled={busy} className={chip}>Save</button>
          <button type='button' onClick={() => setEditing(false)} className={chip}>Cancel</button>
        </div>
        {error && <p role='alert' className='m-0 text-[13px] text-danger'>{error}</p>}
      </form>
    );
  }

  if (!note && !editable) return null;

  return (
    <div className='flex min-w-0 items-center gap-2'>
      {note
        ? (
          <button
            type='button'
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            className={`min-w-0 flex-1 text-left text-[13px] text-soft italic ${
              expanded ? 'break-words whitespace-pre-line' : 'truncate'
            }`}
          >
            {note}
          </button>
        )
        : <span className='flex-1 md:hidden' />}
      {editable && (
        <button type='button' disabled={busy} onClick={edit} className={chip}>
          {note ? 'Edit buying note' : 'Add a buying note'}
        </button>
      )}
    </div>
  );
}
