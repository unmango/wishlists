import { faCheck, faChevronLeft, faPeopleGroup } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { GiftCopy, GiftItem, Me } from '../api';
import { SortMenu } from '../components/SortMenu';
import { Card, cardGrid, ErrorMessage, Loading, ReallyWantStar, Screen, Thumbnail } from '../components/ui';
import { copyState } from '../copies';
import { formatPrice, linkHost } from '../format';
import { type GiftAction, href, useGiftAction, useReadOnly, useSort, useWishlist } from '../hooks';
import { type Sort, takenGroups } from '../sorting/sorts';

const firstName = (name: string) => name.split(' ')[0] || 'Someone';
const outline =
  'h-11 flex-1 rounded-[10px] border-[1.5px] border-primary bg-card text-[15px] font-medium text-primary disabled:opacity-50 md:flex-auto md:px-3 md:whitespace-nowrap';
const chip = 'h-11 rounded-[10px] bg-chip px-3.5 text-sm text-soft disabled:opacity-50';

type CopyProps = {
  copy: GiftCopy;
  me: Me;
  label: string;
  canChipIn: boolean;
  busy: boolean;
  act: (a: GiftAction) => void;
};

/** One taken copy: who holds it, and what I can do with it. */
function CopyLine({ copy, me, label, canChipIn, busy, act }: CopyProps) {
  const mine = copy.givers.some(g => g.id === me.id);
  const names = copy.givers.map(g => (g.id === me.id ? 'you' : firstName(g.name))).join(', ');

  if (copy.groupGiftId) {
    const groupGiftId = copy.groupGiftId;
    return (
      <li className='flex items-center gap-2 md:flex-wrap'>
        <div
          className={`flex flex-1 items-center gap-1.5 text-sm md:basis-full ${
            mine ? 'font-medium text-primary' : 'text-muted'
          }`}
        >
          <FontAwesomeIcon icon={faPeopleGroup} aria-hidden='true' />
          Group gift: {names}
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
      </li>
    );
  }

  if (!mine) return <li className='text-sm text-muted'>{firstName(copy.givers[0]?.name ?? '')} is getting {label}</li>;

  return (
    <li className='flex items-center gap-2 md:flex-wrap'>
      <div className='flex flex-1 items-center gap-1.5 text-sm font-medium text-primary md:basis-full'>
        <FontAwesomeIcon icon={faCheck} aria-hidden='true' />
        You’re getting {label}
      </div>
      {canChipIn && (
        <button
          type='button'
          disabled={busy}
          onClick={() => act({ kind: 'start', fromMine: true })}
          className={chip}
        >
          Open it to others
        </button>
      )}
      <button type='button' disabled={busy} onClick={() => act({ kind: 'unmark' })} className={chip}>
        Undo
      </button>
    </li>
  );
}

function ItemRow(
  { item, wishlistId, ownerName, me }: { item: GiftItem; wishlistId: string; ownerName: string; me: Me },
) {
  const action = useGiftAction(wishlistId, item.id);
  const act = (arg: GiftAction) => void action.trigger(arg);
  const busy = action.isMutating;
  const readOnly = useReadOnly();
  const { quantity, free, progress, wantsFewer } = copyState(item, me.id);
  // The saved copy holds no marks, so it can't tell which copies are free.
  const open = free && !item.removedByOwner && !readOnly;
  const host = linkHost(item.link);

  return (
    <li>
      <Card className={`flex h-full flex-col gap-2.5 px-4 py-3.5 ${item.removedByOwner ? 'opacity-70' : ''}`}>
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
              ? <div className='text-[13px] text-muted'>Removed by {ownerName}</div>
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
            {item.notes && <p className='m-0 text-[13px] whitespace-pre-line text-soft'>{item.notes}</p>}
            {quantity > 1 && <div className='text-[13px] font-medium text-soft'>{progress}</div>}
            {item.goodForGroupGift && !item.removedByOwner && (
              <div className='text-[13px] text-soft'>{ownerName} welcomes a group gift for this</div>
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
                me={me}
                label={quantity > 1 ? 'one' : 'this'}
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
              {item.copies.length > 0 && quantity > 1 ? 'I’ll get one' : 'I’ll get this'}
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
          <p className='m-0 text-sm text-accent'>{ownerName} removed this from their list</p>
        )}
        {wantsFewer && !item.removedByOwner && (
          <p className='m-0 text-sm text-accent'>{ownerName} now wants fewer: {progress}</p>
        )}

        {action.error && (
          <p role='alert' className='m-0 text-sm text-danger'>
            {action.error instanceof Error ? action.error.message : 'That didn’t work. Try again.'}
          </p>
        )}
      </Card>
    </li>
  );
}

type ItemsProps = { items: GiftItem[]; wishlistId: string; ownerName: string; me: Me; sort: Sort };

/** Lists free items first, then taken items under a label, then the items the owner removed. */
function Items({ items, sort, ...props }: ItemsProps) {
  const { free, taken, removed } = takenGroups(items, sort);
  const row = (item: GiftItem) => <ItemRow key={item.id} item={item} {...props} />;

  return (
    <ul className={`${cardGrid} pt-1`}>
      {free.map(row)}
      {taken.length > 0 && (
        <li className='col-span-full mx-1 mt-2'>
          <h2 className='m-0 text-[13px] font-bold tracking-wide text-muted uppercase'>Already taken</h2>
        </li>
      )}
      {taken.map(row)}
      {removed.map(row)}
    </ul>
  );
}

export function TheirList({ id, me }: { id: string; me: Me }) {
  const { data, error, isLoading, mutate } = useWishlist(id);
  const ownerName = data?.ownerName.split(' ')[0] ?? '';
  const [sort, setSort] = useSort();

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
            {data?.name ?? 'Wishlist'}
          </h1>
          {data && <div className='text-[13px] text-muted'>{ownerName} can’t see who’s getting what</div>}
        </div>
      </header>

      {isLoading && <Loading />}
      {error && <ErrorMessage error={error} retry={() => void mutate()} />}
      {data && data.items.length === 0 && <p className='px-5 text-muted'>{ownerName} hasn’t added anything yet.</p>}

      {data && data.items.length > 0 && (
        <div className='px-3 pb-1'>
          <SortMenu sort={sort} onChange={setSort} ownerName={ownerName || 'Owner'} />
        </div>
      )}

      {data && <Items items={data.items} wishlistId={data.id} ownerName={ownerName} me={me} sort={sort} />}
    </Screen>
  );
}
