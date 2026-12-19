import { faCheck, faInfinity, faPeopleGroup, faStar } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { type FormEvent, useId, useState } from 'react';
import type { OwnItem } from '../api';
import { useAddItem, useAddWriteIn, useEditItem, useEditWriteIn, useRemoveItem, useRemoveWriteIn } from '../hooks';
import { BottomSheet } from './BottomSheet';
import { fieldsFrom, type ItemErrors, type ItemFields, itemSchema, saveErrors, validationErrors } from './itemForm';

type Props = {
  /** The item or write-in to edit, or null to add a new one. Undefined closes the sheet. */
  item: OwnItem | null | undefined;
  /**
   * The id of someone else's wishlist, for a write-in on it. The form then leaves out “really want”, which only the owner
   * can say, and offers “I’m getting this” on adding.
   */
  writeInOn?: string;
  onClose: () => void;
};

export function ItemSheet({ item, writeInOn, onClose }: Props) {
  const titleId = useId();
  return (
    <BottomSheet open={item !== undefined} onClose={onClose} labelledBy={titleId}>
      {/* Keyed so each opening resets the form to the item's current values. */}
      {item !== undefined && (
        <ItemForm key={item?.id ?? 'new'} item={item} writeInOn={writeInOn} titleId={titleId} onDone={onClose} />
      )}
    </BottomSheet>
  );
}

type FormProps = { item: OwnItem | null; writeInOn: string | undefined; titleId: string; onDone: () => void };

function ItemForm({ item, writeInOn, titleId, onDone }: FormProps) {
  const [fields, setFields] = useState(() => fieldsFrom(item));
  const [gettingIt, setGettingIt] = useState(true);
  const [invalid, setInvalid] = useState<ItemErrors>({});
  const errorId = useId();
  const add = useAddItem();
  const edit = useEditItem();
  const remove = useRemoveItem();
  const addWriteIn = useAddWriteIn(writeInOn ?? '');
  const editWriteIn = useEditWriteIn(writeInOn ?? '');
  const removeWriteIn = useRemoveWriteIn(writeInOn ?? '');
  const all = [add, edit, remove, addWriteIn, editWriteIn, removeWriteIn];
  const busy = all.some(x => x.isMutating);
  const failed = add.error ?? edit.error ?? addWriteIn.error ?? editWriteIn.error;
  const removeFailed = remove.error ?? removeWriteIn.error;
  const errors: ItemErrors = {
    ...(failed && saveErrors(failed, 'Couldn’t save your change. Try again.')),
    ...(removeFailed && saveErrors(removeFailed, 'Couldn’t remove the item. Try again.')),
    ...invalid,
  };

  const set = <K extends keyof ItemFields>(key: K, value: ItemFields[K]) => setFields(f => ({ ...f, [key]: value }));

  function save(e: FormEvent) {
    e.preventDefault();
    const result = itemSchema.safeParse(fields);
    if (!result.success) {
      const found = validationErrors(result.error);
      setInvalid(found);
      // Move to the first bad field so screen readers announce its error.
      const first = (['name', 'link', 'price', 'quantity', 'notes'] as const).find(f => found[f]);
      if (first) (e.currentTarget as HTMLFormElement).querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setInvalid({});
    const done = { onSuccess: onDone };
    if (writeInOn) {
      const writeIn = { ...result.data, reallyWant: false, gettingIt: !item && gettingIt };
      if (item) void editWriteIn.trigger({ itemId: item.id, item: writeIn }, done);
      else void addWriteIn.trigger(writeIn, done);
    } else if (item) void edit.trigger({ itemId: item.id, item: result.data }, done);
    else void add.trigger(result.data, done);
  }

  function removeItem() {
    if (!item) return;
    if (!window.confirm(writeInOn ? `Remove your write-in “${item.name}”?` : `Remove “${item.name}” from your list?`)) {
      return;
    }
    if (writeInOn) void removeWriteIn.trigger(item.id, { onSuccess: onDone });
    else void remove.trigger(item.id, { onSuccess: onDone });
  }

  /** Props tying an input to its error message. */
  const described = (field: keyof ItemFields) => ({
    name: field,
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? `${errorId}-${field}` : undefined,
  });

  const input = (field: keyof ItemErrors) =>
    `h-12 w-full rounded-xl border bg-card px-3.5 text-base text-ink outline-none focus:border-primary focus:border-[1.5px] ${
      errors[field] ? 'border-danger' : 'border-field'
    }`;

  return (
    <form onSubmit={save} noValidate className='flex flex-col gap-3.5'>
      <div className='flex items-center justify-between'>
        <button type='button' onClick={onDone} className='h-11 min-w-16 text-left text-base text-soft'>
          Cancel
        </button>
        <h2 id={titleId} className='m-0 font-display text-lg font-extrabold'>
          {writeInOn ? (item ? 'Edit write-in' : 'Write in an item') : item ? 'Edit item' : 'Add item'}
        </h2>
        <button
          type='submit'
          disabled={busy}
          className='h-11 min-w-16 text-right text-base font-bold text-primary disabled:opacity-50'
        >
          Save
        </button>
      </div>

      {errors.form && (
        <p role='alert' className='m-0 rounded-[10px] bg-accent-soft px-3.5 py-2.5 text-sm text-danger'>
          {errors.form}
        </p>
      )}

      <label className='flex flex-col gap-1.5 text-[13px] font-medium text-soft'>
        What is it?
        <input
          {...described('name')}
          className={input('name')}
          value={fields.name}
          onChange={e => set('name', e.target.value)}
          placeholder='Wool hiking socks'
          maxLength={200}
          required
          autoFocus
        />
        {errors.name && <span id={`${errorId}-name`} className='text-danger'>{errors.name}</span>}
      </label>

      <label className='flex flex-col gap-1.5 text-[13px] font-medium text-soft'>
        Link (optional)
        <input
          {...described('link')}
          className={input('link')}
          type='url'
          inputMode='url'
          value={fields.link}
          onChange={e => set('link', e.target.value)}
          placeholder='https://'
        />
        {errors.link && <span id={`${errorId}-link`} className='text-danger'>{errors.link}</span>}
      </label>

      <div className='flex gap-3'>
        <label className='flex flex-1 flex-col gap-1.5 text-[13px] font-medium text-soft'>
          Price (optional)
          <input
            {...described('price')}
            className={input('price')}
            inputMode='decimal'
            value={fields.price}
            onChange={e => set('price', e.target.value)}
            placeholder='$0.00'
          />
          {errors.price && <span id={`${errorId}-price`} className='text-danger'>{errors.price}</span>}
        </label>

        {!fields.openEnded && (
          <label className='flex w-28 flex-col gap-1.5 text-[13px] font-medium text-soft'>
            How many?
            <input
              {...described('quantity')}
              className={input('quantity')}
              inputMode='numeric'
              value={fields.quantity}
              onChange={e => set('quantity', e.target.value)}
              maxLength={2}
            />
            {errors.quantity && <span id={`${errorId}-quantity`} className='text-danger'>{errors.quantity}</span>}
          </label>
        )}
      </div>
      {item?.openEnded && !fields.openEnded && fields.quantity === '' && (
        <p className='m-0 text-[13px] text-soft'>Leave “How many?” empty to keep every copy gift-givers took.</p>
      )}

      <button
        type='button'
        aria-pressed={fields.openEnded}
        onClick={() => set('openEnded', !fields.openEnded)}
        className={`flex h-13 items-center gap-2.5 rounded-xl border px-3.5 text-left text-base ${
          fields.openEnded ? 'border-primary bg-chip' : 'border-field bg-card'
        }`}
      >
        <FontAwesomeIcon
          icon={faInfinity}
          className={`text-lg ${fields.openEnded ? 'text-primary' : 'text-field'}`}
          aria-hidden='true'
        />
        As many as people give
      </button>

      <label className='flex flex-col gap-1.5 text-[13px] font-medium text-soft'>
        Notes (optional)
        <textarea
          {...described('notes')}
          className={`${input('notes')} h-auto resize-none py-3`}
          rows={2}
          value={fields.notes}
          onChange={e => set('notes', e.target.value)}
          placeholder='Size, color, anything that helps'
          maxLength={2000}
        />
        {errors.notes && <span id={`${errorId}-notes`} className='text-danger'>{errors.notes}</span>}
      </label>

      {!writeInOn && (
        <button
          type='button'
          aria-pressed={fields.reallyWant}
          onClick={() => set('reallyWant', !fields.reallyWant)}
          className={`flex h-13 items-center gap-2.5 rounded-xl border px-3.5 text-left text-base ${
            fields.reallyWant ? 'border-accent bg-accent-soft' : 'border-field bg-card'
          }`}
        >
          <FontAwesomeIcon
            icon={faStar}
            className={`text-lg ${fields.reallyWant ? 'text-accent' : 'text-field'}`}
            aria-hidden='true'
          />
          I really want this
        </button>
      )}

      <button
        type='button'
        aria-pressed={fields.goodForGroupGift}
        onClick={() => set('goodForGroupGift', !fields.goodForGroupGift)}
        className={`flex h-13 items-center gap-2.5 rounded-xl border px-3.5 text-left text-base ${
          fields.goodForGroupGift ? 'border-primary bg-chip' : 'border-field bg-card'
        }`}
      >
        <FontAwesomeIcon
          icon={faPeopleGroup}
          className={`text-lg ${fields.goodForGroupGift ? 'text-primary' : 'text-field'}`}
          aria-hidden='true'
        />
        Good for a group gift
      </button>

      {writeInOn && !item && (
        <button
          type='button'
          aria-pressed={gettingIt}
          onClick={() => setGettingIt(x => !x)}
          className={`flex h-13 items-center gap-2.5 rounded-xl border px-3.5 text-left text-base ${
            gettingIt ? 'border-primary bg-chip' : 'border-field bg-card'
          }`}
        >
          <FontAwesomeIcon
            icon={faCheck}
            className={`text-lg ${gettingIt ? 'text-primary' : 'text-field'}`}
            aria-hidden='true'
          />
          I’m getting this
        </button>
      )}

      {item && (
        <button
          type='button'
          onClick={removeItem}
          disabled={busy}
          className='h-11 text-base font-medium text-danger disabled:opacity-50'
        >
          {writeInOn ? 'Remove write-in' : 'Remove from my list'}
        </button>
      )}
    </form>
  );
}
