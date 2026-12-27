import {
  faCheck,
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faPen,
  faPeopleGroup,
  faPlus,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { type FormEvent, useState } from 'react';
import type { GiftCopy, GiftItem, Me, OwnItem } from '../api';
import { soloCopyNumber } from '../buyingNotes';
import { BuyingNote } from '../components/BuyingNote';
import { ItemSheet } from '../components/ItemSheet';
import { SortMenu } from '../components/SortMenu';
import {
  Card,
  cardGrid,
  ErrorMessage,
  Loading,
  notificationBorder,
  ReallyWantStar,
  Screen,
  Thumbnail,
} from '../components/ui';
import { copyState, type GroupGiftState, groupGiftState } from '../copies';
import { formatAdded, formatPrice, linkHost, wishlistName } from '../format';
import {
  type GiftAction,
  href,
  useGiftAction,
  useReadOnly,
  useSort,
  useTakenFolded,
  useWishlist,
  useWishlistTheme,
} from '../hooks';
import { firstName, groupGiftLabel, shareSchema } from '../shares';
import { type Group, groupOf, type Sort, takenGroups } from '../sorting/sorts';

const outline =
  'h-11 flex-1 rounded-[10px] border-[1.5px] border-primary bg-card text-[15px] font-medium text-primary disabled:opacity-50 md:flex-auto md:px-3 md:whitespace-nowrap';
// Wider screens shrink chips to match the buying note's, so a card's controls line up.
const chip = 'h-11 rounded-[10px] bg-chip px-3.5 text-sm text-soft disabled:opacity-50 md:h-9 md:px-3 md:text-[13px]';

/** My share in a group gift, edited in place. An empty box clears it. */
function ShareEditor({ share, busy, save }: { share: string; busy: boolean; save: (share: number | null) => void }) {
  const [typed, setTyped] = useState(share);
  const [error, setError] = useState<string>();

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = shareSchema.safeParse(typed);
    setError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) save(parsed.data);
  }

  return (
    <form onSubmit={submit} noValidate className='flex flex-col gap-1'>
      <div className='flex items-center gap-2'>
        <span className='flex-1 font-medium text-primary'>You</span>
        <input
          value={typed}
          onChange={e => setTyped(e.target.value)}
          inputMode='decimal'
          placeholder='Your share'
          aria-label='Your share'
          aria-invalid={error ? true : undefined}
          className={`h-11 w-28 rounded-lg border bg-card px-2.5 text-right text-sm text-ink outline-none focus:border-primary ${
            error ? 'border-danger' : 'border-field'
          }`}
        />
        <button type='submit' disabled={busy || typed === share} className={chip}>
          Save share
        </button>
      </div>
      {error && <p role='alert' className='m-0 text-danger'>{error}</p>}
    </form>
  );
}

type SharesProps = {
  copy: GiftCopy;
  groupGiftId: string;
  funding: GroupGiftState;
  me: Me;
  busy: boolean;
  act: (a: GiftAction) => void;
};

/**
 * Each gift-giver's share in a group gift, their total, and what's still needed against the price.
 * Only I can change mine. Surprise me leaves the others out but counts their shares in the total.
 */
function Shares({ copy, groupGiftId, funding: { total, stillNeeded, covered }, me, busy, act }: SharesProps) {
  return (
    <ul className='flex flex-col gap-1.5 pl-6 text-[13px] text-soft'>
      {copy.givers.filter(g => g.id != null).map(g => {
        const share = g.share == null ? '' : String(g.share);
        return (
          <li key={g.id}>
            {g.id === me.id
              ? (
                <ShareEditor
                  key={share}
                  share={share}
                  busy={busy}
                  save={next => act({ kind: 'share', groupGiftId, share: next })}
                />
              )
              : (
                <div className='flex justify-between gap-2'>
                  <span>{firstName(g.name)}</span>
                  <span>{share ? formatPrice(share) : 'No share set'}</span>
                </div>
              )}
          </li>
        );
      })}
      {total !== undefined && (
        <li className='flex justify-between gap-2 font-medium text-ink'>
          <span>Total</span>
          <span>{formatPrice(total)}</span>
        </li>
      )}
      {stillNeeded !== undefined && (
        <li className='flex justify-between gap-2 font-medium text-ink'>
          <span>Still needed</span>
          <span>{formatPrice(stillNeeded)}</span>
        </li>
      )}
      {covered && (
        <li className='flex items-center gap-1.5 font-medium text-primary'>
          <FontAwesomeIcon icon={faCheck} aria-hidden='true' />
          Covered
        </li>
      )}
    </ul>
  );
}

type CopyProps = {
  copy: GiftCopy;
  item: GiftItem;
  /** Which of my own copies of the item this is, for a copy I took alone. */
  copyNumber: number;
  me: Me;
  label: string;
  canChipIn: boolean;
  busy: boolean;
  act: (a: GiftAction) => void;
};

/** One taken copy: who holds it, and what I can do with it. */
function CopyLine({ copy, item, copyNumber, me, label, canChipIn, busy, act }: CopyProps) {
  const mine = copy.givers.some(g => g.id === me.id);
  const note = (
    <BuyingNote
      note={copy.buyingNote}
      editable={mine}
      busy={busy}
      save={next => act({ kind: 'buyingNote', note: next, groupGiftId: copy.groupGiftId ?? null, copy: copyNumber })}
    />
  );

  if (copy.groupGiftId) {
    const groupGiftId = copy.groupGiftId;
    const funding = groupGiftState(item, copy);
    return (
      <li className='flex flex-col gap-1.5'>
        <div className='flex items-center gap-2 md:flex-wrap'>
          <div
            className={`flex flex-1 items-center gap-1.5 text-sm md:basis-full ${
              mine ? 'font-medium text-primary' : 'text-muted'
            }`}
          >
            <FontAwesomeIcon icon={faPeopleGroup} aria-hidden='true' />
            Group gift: {groupGiftLabel(copy, me.id)}
          </div>
          {mine && (
            <button
              type='button'
              disabled={busy}
              onClick={() => act({ kind: 'leave', groupGiftId })}
              className={chip}
            >
              Leave it
            </button>
          )}
          {!mine && canChipIn && (
            <button
              type='button'
              disabled={busy}
              onClick={() => act({ kind: 'chipIn', groupGiftId })}
              className={chip}
            >
              Chip in
            </button>
          )}
        </div>
        {note}
        {(mine || funding.total !== undefined || funding.stillNeeded !== undefined) && (
          <Shares copy={copy} groupGiftId={groupGiftId} funding={funding} me={me} busy={busy} act={act} />
        )}
      </li>
    );
  }

  if (!mine) {
    return (
      <li className='flex flex-col gap-1 text-sm text-muted'>
        {firstName(copy.givers[0]?.name)} is getting {label}
        {note}
      </li>
    );
  }

  return (
    <li className='flex flex-col gap-1.5'>
      <div className='flex items-center gap-2 md:flex-wrap'>
        <div className='flex flex-1 items-center gap-1.5 text-sm font-medium text-primary md:basis-full'>
          <FontAwesomeIcon icon={faCheck} aria-hidden='true' />
          You’re getting {label}
        </div>
        {canChipIn && (
          <button
            type='button'
            disabled={busy}
            onClick={() => act({ kind: 'start', fromMine: true, copy: copyNumber })}
            className={chip}
          >
            Open it to others
          </button>
        )}
        <button
          type='button'
          disabled={busy}
          onClick={() => act({ kind: 'unmark', copy: copyNumber })}
          className={chip}
        >
          Undo
        </button>
      </div>
      {note}
    </li>
  );
}

/** Actions that can move an item between groups, so the card keeps its place after one. */
const moves: readonly GiftAction['kind'][] = ['mark', 'unmark', 'start', 'chipIn', 'leave'];

/** Who wrote in the item, as I see it: “you”, their first name, or “someone” when Surprise me hides them. */
function writerName(item: GiftItem, me: Me) {
  if (!item.writer) return undefined;
  if (item.writer.id === me.id) return 'you';
  return item.writer.id ? firstName(item.writer.name) : 'someone';
}

type RowProps = {
  item: GiftItem;
  wishlistId: string;
  ownerName: string;
  me: Me;
  keep: (item: GiftItem) => void;
  edit: (item: GiftItem) => void;
};

function ItemRow({ item, wishlistId, ownerName, me, keep, edit }: RowProps) {
  const action = useGiftAction(wishlistId, item.id);
  const act = (arg: GiftAction) => {
    if (moves.includes(arg.kind)) keep(item);
    void action.trigger(arg);
  };
  const busy = action.isMutating;
  const readOnly = useReadOnly();
  const { quantity, free, progress, wantsFewer } = copyState(item, me.id);
  const notified = wantsFewer && !item.removedByOwner;
  // The saved copy holds no marks, so it can't tell which copies are free.
  const open = free && !item.removedByOwner && !readOnly;
  const host = linkHost(item.link);
  const added = formatAdded(item.addedAt);
  const writer = writerName(item, me);
  // A write-in's writer removes it, not the owner.
  const remover = writer ?? ownerName;

  return (
    <li>
      <Card
        className={`flex h-full flex-col gap-2.5 px-4 py-3.5 ${item.removedByOwner ? 'opacity-70' : ''} ${
          notified ? notificationBorder : ''
        }`}
      >
        {/* Wider screens grow this block and put notes above the controls, which pins those to the bottom. */}
        <div className='flex items-start gap-2.5 md:-order-1 md:flex-1 md:flex-wrap md:content-start'>
          <Thumbnail src={item.thumbnail} cardTop />
          <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
            <div className='flex items-center gap-1.5'>
              {item.reallyWant && <ReallyWantStar label={`${ownerName} really wants this`} />}
              <span className={`text-base font-medium break-words ${item.removedByOwner ? 'line-through' : ''}`}>
                {item.name}
              </span>
            </div>
            {item.removedByOwner
              ? <div className='text-[13px] text-muted'>Removed by {remover}</div>
              : host
              ? (
                <a
                  href={item.link!}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='self-start text-[13px] text-primary underline-offset-2 hover:underline'
                >
                  {host}
                </a>
              )
              : <div className='text-[13px] text-muted'>No link</div>}
            {added && <div className='text-[13px] text-muted'>{added}</div>}
            {item.notes && <p className='m-0 text-[13px] whitespace-pre-line text-soft'>{item.notes}</p>}
            {item.openEnded && !item.removedByOwner
              ? (
                <div className='flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-soft'>
                  <span className='rounded-md bg-chip px-1.5 py-0.5 text-primary'>As many as you like</span>
                  {item.copies.length > 0 && progress}
                </div>
              )
              : quantity > 1 && <div className='text-[13px] font-medium text-soft'>{progress}</div>}
            {item.goodForGroupGift && !item.removedByOwner && (
              <div className='text-[13px] text-soft'>
                {writer ? 'Good for a group gift' : `${ownerName} welcomes a group gift for this`}
              </div>
            )}
            {writer && (
              <div className='flex items-center gap-2 text-[13px] text-muted'>
                Written in by {writer}
                {writer === 'you' && !item.removedByOwner && !readOnly && (
                  <button
                    type='button'
                    disabled={busy}
                    onClick={() => edit(item)}
                    className='-my-0.5 px-1 py-0.5 font-medium text-primary disabled:opacity-50'
                  >
                    <FontAwesomeIcon icon={faPen} className='mr-1' aria-hidden='true' />
                    Edit
                  </button>
                )}
              </div>
            )}
          </div>
          <div className='text-[15px] font-bold'>{formatPrice(item.price)}</div>
        </div>

        {item.copies.length > 0 && (
          <ul className='flex flex-col gap-2 md:order-1'>
            {item.copies.map((copy, i) => (
              <CopyLine
                key={copy.groupGiftId ?? i}
                copy={copy}
                item={item}
                copyNumber={soloCopyNumber(item.copies, i, me.id)}
                me={me}
                label={quantity > 1 || item.openEnded ? 'one' : 'this'}
                canChipIn={!item.removedByOwner}
                busy={busy}
                act={act}
              />
            ))}
          </ul>
        )}

        {open && (
          <div className='flex gap-2 md:order-1 md:flex-wrap'>
            <button type='button' disabled={busy} onClick={() => act({ kind: 'mark' })} className={outline}>
              {item.copies.length > 0 && (quantity > 1 || item.openEnded) ? 'I’ll get one' : 'I’ll get this'}
            </button>
            <button
              type='button'
              disabled={busy}
              onClick={() => act({ kind: 'start', fromMine: false })}
              className={outline}
            >
              Start a group gift
            </button>
          </div>
        )}

        {item.removedByOwner && item.copies.some(c => c.givers.some(g => g.id === me.id)) && (
          <p className='m-0 text-sm text-accent'>
            {writer ? `Removed by ${remover}, but you still have it` : `${ownerName} removed this from their list`}
          </p>
        )}
        {notified && <p className='m-0 text-sm text-accent'>{ownerName} now wants fewer: {progress}</p>}

        {action.error && (
          <p role='alert' className='m-0 text-sm text-danger'>
            {action.error instanceof Error ? action.error.message : 'That didn’t work. Try again.'}
          </p>
        )}
      </Card>
    </li>
  );
}

type ItemsProps = Omit<RowProps, 'item' | 'keep'> & {
  items: GiftItem[];
  sort: Sort;
  /** Names the taken group and the empty message, so two lists on one screen read differently. */
  takenLabel: string;
  allTaken: string;
};

/**
 * Lists available items first, then taken items under a header that folds them, then the removed items. A
 * card I act on keeps its place, and stays visible in a folded group, until I leave the wishlist.
 */
function Items({ items, sort, takenLabel, allTaken, ...props }: ItemsProps) {
  const [kept, setKept] = useState<ReadonlyMap<string, Group>>(new Map());
  const { available, taken, removed, takenCount } = takenGroups(items, sort, kept);
  const [folded, setFolded] = useTakenFolded();
  const keep = (item: GiftItem) => setKept(k => k.has(item.id) ? k : new Map(k).set(item.id, groupOf(item)));
  const row = (item: GiftItem) => <ItemRow key={item.id} item={item} keep={keep} {...props} />;

  return (
    <ul className={`${cardGrid} pt-1`}>
      {available.map(row)}
      {available.length === 0 && takenCount > 0 && folded && (
        <li className='col-span-full mx-1 text-muted'>{allTaken}</li>
      )}
      {takenCount > 0 && (
        <li className='col-span-full mt-2'>
          <h2 className='m-0'>
            <button
              type='button'
              aria-expanded={!folded}
              onClick={() => setFolded(!folded)}
              className='flex min-h-11 w-full items-center gap-2 px-1 text-[13px] font-bold tracking-wide text-muted uppercase'
            >
              <FontAwesomeIcon icon={folded ? faChevronRight : faChevronDown} aria-hidden='true' />
              {takenLabel} ({takenCount})
            </button>
          </h2>
        </li>
      )}
      {taken.filter(x => !folded || kept.has(x.id)).map(row)}
      {removed.map(row)}
    </ul>
  );
}

export function TheirList({ id, me }: { id: string; me: Me }) {
  const { data, error, isLoading, mutate } = useWishlist(id);
  useWishlistTheme(data?.themeId);
  const ownerName = data?.ownerName.split(' ')[0] ?? '';
  const [sort, setSort] = useSort();
  const readOnly = useReadOnly();
  // The write-in to edit, or null to write in a new one. Undefined closes the sheet.
  const [sheetItem, setSheetItem] = useState<OwnItem | null>();

  return (
    <Screen>
      <header className='flex items-center gap-1 px-3 pt-12 pb-3'>
        <a
          href={href({ name: 'family' })}
          aria-label='Back to Family'
          className='flex size-11 shrink-0 items-center justify-center text-ink'
        >
          <FontAwesomeIcon icon={faChevronLeft} className='text-xl' aria-hidden='true' />
        </a>
        <div className='flex min-w-0 flex-col'>
          <h1 className='m-0 font-display text-2xl font-extrabold tracking-tight break-words'>
            {data ? wishlistName(data.title, data.ownerName) : 'Wishlist'}
          </h1>
          {data && <div className='text-sm text-soft'>{data.ownerName}</div>}
          {data && <div className='text-[13px] text-muted'>{ownerName} can’t see who’s getting what</div>}
        </div>
      </header>

      {isLoading && <Loading />}
      {error && <ErrorMessage error={error} retry={() => void mutate()} />}
      {data && data.items.length === 0 && <p className='px-5 text-muted'>{ownerName} hasn’t added anything yet.</p>}

      {data && (data.items.length > 0 || data.writeIns.length > 0) && (
        <div className='px-3 pb-1'>
          <SortMenu sort={sort} onChange={setSort} ownerName={ownerName || 'Owner'} />
        </div>
      )}

      {data && (
        <>
          <Items
            key={data.id}
            items={data.items}
            sort={sort}
            takenLabel='Already taken'
            allTaken='Everything’s been taken.'
            {...{ wishlistId: data.id, ownerName, me, edit: setSheetItem }}
          />
          {/* A dashed, tinted panel sets the write-ins apart from the owner's own items. */}
          <section className='mx-2 mt-6 mb-4 flex flex-col gap-1.5 rounded-2xl border-[1.5px] border-dashed border-primary/50 bg-primary/15 pt-4 pb-3'>
            <div className='mx-3.5 flex items-center justify-between gap-2'>
              <div>
                <h2 className='m-0 flex items-center gap-2 font-display text-lg font-extrabold'>
                  <FontAwesomeIcon icon={faPen} className='text-base text-primary' aria-hidden='true' />
                  Write-ins
                </h2>
                <p className='m-0 text-[13px] text-muted'>
                  Other gift-givers added these. {ownerName} never sees them.
                </p>
              </div>
              {!readOnly && (
                <button
                  type='button'
                  onClick={() => setSheetItem(null)}
                  className={`${chip.replace('bg-chip', 'bg-card')} shrink-0`}
                >
                  <FontAwesomeIcon icon={faPlus} className='mr-1.5' aria-hidden='true' />
                  Write in an item
                </button>
              )}
            </div>
            {/* Its own list, so the sort and the taken group apply inside the write-ins alone. */}
            <Items
              key={`${data.id}-write-ins`}
              items={data.writeIns}
              sort={sort}
              takenLabel='Taken write-ins'
              allTaken='Every write-in’s been taken.'
              {...{ wishlistId: data.id, ownerName, me, edit: setSheetItem }}
            />
          </section>
          <ItemSheet item={sheetItem} writeInOn={data.id} onClose={() => setSheetItem(undefined)} />
        </>
      )}
    </Screen>
  );
}
