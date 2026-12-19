import { useState } from 'react';
import { toSort } from '../sorting/sorts';

// Private windows and blocked site data make storage throw an error: then the app keeps the setting only for this visit.
function read<T>(key: string, parse: (saved: string | null) => T): T {
  try {
    return parse(localStorage.getItem(key));
  } catch (error) {
    console.debug(`Couldn’t read ${key}, so using the default.`, error);
    return parse(null);
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.debug(`Couldn’t save ${key} on this device.`, error);
  }
}

/** A setting remembered on this device. One setting for every wishlist, never saved to the account. */
function useRemembered<T extends string | boolean>(key: string, parse: (saved: string | null) => T) {
  const [value, setValue] = useState(() => read(key, parse));
  return [value, (next: T) => {
    setValue(next);
    write(key, String(next));
  }] as const;
}

/** The member's sort. */
export const useSort = () => useRemembered('wishlists.sort', toSort);

/** Whether the "Already taken" group on another member's wishlist is folded. A device with no saved choice shows it open. */
export const useTakenFolded = () => useRemembered('wishlists.takenFolded', saved => saved === 'true');
