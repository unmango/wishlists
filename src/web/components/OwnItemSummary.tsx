import type { OwnItem } from '../api';
import { formatAdded, formatPrice, linkHost, toNumber } from '../format';
import { ReallyWantStar, Thumbnail } from './ui';

function itemMeta(item: OwnItem): string {
  const added = formatAdded(item.addedAt);
  const parts = [linkHost(item.link) ?? 'No link', ...(added ? [added] : [])];
  if (item.openEnded) parts.unshift('As many as people give');
  else if ((toNumber(item.quantity) ?? 1) > 1) parts.unshift(`${item.quantity} wanted`);
  if (item.goodForGroupGift) parts.push('Good for a group gift');
  if (item.notes) parts.push(item.notes.split('\n')[0]!);
  return parts.join(' · ');
}

/**
 * One of my items in a row: thumbnail, name, link host, added date, first line of notes, and price.
 * With cardTop, wider screens put the thumbnail across the top of a card, as Thumbnail describes.
 */
export function OwnItemSummary({ item, cardTop }: { item: OwnItem; cardTop?: boolean }) {
  return (
    <>
      <Thumbnail src={item.thumbnail} cardTop={cardTop} />
      <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
        <div className='flex items-center gap-1.5'>
          {item.reallyWant && <ReallyWantStar label='Really want' />}
          <span className='text-base font-medium break-words'>{item.name}</span>
        </div>
        <div className='truncate text-[13px] text-muted md:whitespace-normal'>{itemMeta(item)}</div>
      </div>
      <div className='text-[15px] font-bold'>{formatPrice(item.price)}</div>
    </>
  );
}
