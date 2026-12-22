import type { MyPurchase } from '../api';
import { BuyingNote } from '../components/BuyingNote';
import { Card, ErrorMessage, Loading, PageHeader, Screen, Thumbnail } from '../components/ui';
import { formatPrice, linkHost, toNumber } from '../format';
import { href, useGiftAction, useMyPurchases, useReadOnly } from '../hooks';
import { firstName, plural } from '../shares';
import { circleEyebrow, useCircles } from '../prototype/circleSwitcher';

function groupByOwner(purchases: MyPurchase[]) {
  const groups = new Map<string, { ownerName: string; wishlistId: string; items: MyPurchase[] }>();
  for (const p of purchases) {
    const group = groups.get(p.ownerId) ?? { ownerName: p.ownerName, wishlistId: p.wishlistId, items: [] };
    group.items.push(p);
    groups.set(p.ownerId, group);
  }
  return [...groups.values()];
}

/** What the owner, or a write-in's writer, changed since I took the copy, if anything. */
function note(item: MyPurchase, ownerName: string) {
  const owner = ownerName.split(' ')[0];
  if (item.removedByOwner && item.writeIn) {
    return `Removed by ${item.writerName ? firstName(item.writerName) : 'someone'}`;
  }
  if (item.removedByOwner) return `${owner} removed this from their list`;
  if (item.ownerWantsFewer) return `${owner} now wants fewer of these`;
  return undefined;
}

/** Who else is in my group gift. Surprise me leaves out their names, so this counts them instead. */
function groupGiftWith(item: MyPurchase) {
  if (item.others.length > 0) return `Group gift with ${item.others.map(firstName).join(', ')}`;
  const count = toNumber(item.otherCount) ?? 0;
  return count > 0 ? `Group gift with ${plural(count, 'other')}` : 'Group gift, nobody else in it yet';
}

/** One copy I took, with its buying note under it. */
function PurchaseRow({ item, ownerName }: { item: MyPurchase; ownerName: string }) {
  const action = useGiftAction(item.wishlistId, item.itemId);
  return (
    <li className='flex flex-col'>
      <a
        href={href({ name: 'list', id: item.wishlistId })}
        className='flex min-h-14 items-center gap-2.5 px-4 py-3 text-ink'
      >
        <Thumbnail src={item.thumbnail} />
        <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
          <span
            className={`text-base font-medium break-words ${item.removedByOwner ? 'line-through' : ''}`}
          >
            {item.name}
          </span>
          {item.writeIn && (
            <span className='self-start rounded-md bg-chip px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-soft uppercase'>
              Write-in
            </span>
          )}
          <span className={`text-[13px] ${note(item, ownerName) ? 'text-accent' : 'text-muted'}`}>
            {note(item, ownerName) ?? linkHost(item.link) ?? 'No link'}
          </span>
          {item.groupGiftId && (
            <span className='text-[13px] text-soft'>
              {groupGiftWith(item)}
              {item.share != null && ` · Your share ${formatPrice(item.share)}`}
            </span>
          )}
        </div>
        <span className='text-[15px] font-bold'>{formatPrice(item.price)}</span>
      </a>
      <div className='px-4 pb-3'>
        <BuyingNote
          note={item.buyingNote}
          editable
          busy={action.isMutating}
          save={buyingNote =>
            void action.trigger({
              kind: 'buyingNote',
              note: buyingNote,
              groupGiftId: item.groupGiftId ?? null,
              copy: toNumber(item.copy) ?? 0,
            })}
        />
        {action.error && (
          <p role='alert' className='m-0 text-sm text-danger'>
            {action.error instanceof Error ? action.error.message : 'That didn’t work. Try again.'}
          </p>
        )}
      </div>
    </li>
  );
}

export function Buying() {
  const readOnly = !!useReadOnly();
  const circle = useCircles();
  const { data, error, isLoading, mutate } = useMyPurchases(readOnly);
  // The total leaves out group gifts and counts only the copies I buy alone.
  const total = data?.reduce((sum, p) => sum + (p.groupGiftId ? 0 : (toNumber(p.price) ?? 0)), 0) ?? 0;
  const count = data?.length ?? 0;
  const eyebrow = data
    ? `${count} ${count === 1 ? 'gift' : 'gifts'}${total > 0 ? ` · ${formatPrice(total)} so far` : ''}`
    : undefined;

  return (
    <Screen>
      <PageHeader eyebrow={circleEyebrow(eyebrow, circle.variant, circle.current?.name, circle.many)} title='What I’m buying' />

      {isLoading && <Loading />}
      {readOnly && <p className='px-5 text-muted'>Available when you’re back online.</p>}
      {error && <ErrorMessage error={error} retry={() => void mutate()} />}
      {data && count === 0 && (
        <p className='px-5 text-muted'>Nothing yet. Tap “I’ll get this” on someone’s list to add it here.</p>
      )}

      <div className='flex flex-col gap-4.5 px-4'>
        {data
          && groupByOwner(data).map(group => (
            <section key={group.wishlistId} className='flex flex-col gap-2'>
              <h2 className='mx-1 my-0 text-[13px] font-bold tracking-wide text-muted uppercase'>
                For {group.ownerName.split(' ')[0]}
              </h2>
              <Card>
                <ul className='divide-y divide-line'>
                  {group.items.map((item, i) => (
                    <PurchaseRow
                      key={`${item.itemId}-${item.groupGiftId ?? i}`}
                      item={item}
                      ownerName={group.ownerName}
                    />
                  ))}
                </ul>
              </Card>
            </section>
          ))}
      </div>
    </Screen>
  );
}
