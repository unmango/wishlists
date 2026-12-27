/** .NET serializes decimals as number or string; this always gives a number. */
export function toNumber(value: number | string | null | undefined): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

export function formatPrice(value: number | string | null | undefined): string {
  const n = toNumber(value);
  if (n === undefined) return '';
  return money.format(n).replace(/\.00$/, '');
}

const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const dayInYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * When an item was added, in the viewer's time zone: "Added Dec 3", with the year when it isn't this year.
 * Copies saved for offline use before items had added dates hold none, so this gives nothing for them.
 */
export function formatAdded(addedAt: string | null | undefined, now = new Date()): string | undefined {
  const date = new Date(addedAt ?? NaN);
  if (Number.isNaN(date.getTime())) return undefined;
  return `Added ${(date.getFullYear() === now.getFullYear() ? day : dayInYear).format(date)}`;
}

/** The site's host name, for showing under an item ("rei.com"). */
export function linkHost(link: string | null | undefined): string | undefined {
  if (!link) return undefined;
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

/** A wishlist's title, or "<owner>'s wishlist" when the owner never gave it one. */
export function wishlistName(title: string | null | undefined, ownerName: string): string {
  return title || `${ownerName}’s wishlist`;
}
