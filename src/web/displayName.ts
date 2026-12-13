import { z } from 'zod';
import type { Member } from './api';

/** The longest display name the API accepts, after trimming. */
export const displayNameLimit = 40;

/** A display name from the You sheet: trimmed, and null when blank, which brings back the Google name. */
const displayNameSchema = z
  .string()
  .trim()
  .max(displayNameLimit, `Keep your name to ${displayNameLimit} characters or fewer.`)
  .transform(v => v || null);

export const parseDisplayName = (input: string) => displayNameSchema.safeParse(input);

/** Another member who already shows this name, ignoring case and surrounding spaces. */
export function memberUsingName<T extends Pick<Member, 'id' | 'displayName'>>(
  name: string,
  members: readonly T[],
  myId: string,
): T | undefined {
  const wanted = name.trim().toLocaleLowerCase();
  if (!wanted) return undefined;
  return members.find(x => x.id !== myId && x.displayName.trim().toLocaleLowerCase() === wanted);
}
