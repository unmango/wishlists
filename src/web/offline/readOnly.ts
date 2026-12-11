import { useSyncExternalStore } from 'react';

// The service worker marks every answer it takes from the saved copy with this header.
let fromSavedCopy = false;
const listeners = new Set<() => void>();

/** Notes whether the last API answer came from the saved copy or from the server. */
export function noteResponse(response: Response) {
  // A 5xx with no saved copy behind it proves nothing about the server, so it leaves the flag as it is.
  if (response.status >= 500) return;
  const next = response.headers.has('x-saved-copy');
  if (next === fromSavedCopy) return;
  fromSavedCopy = next;
  listeners.forEach(l => l());
}

function subscribeSaved(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function subscribeOnline(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

/** Why the app shows the saved copy read-only, or undefined while the server answers. */
export function useReadOnly(): 'offline' | 'outage' | undefined {
  const saved = useSyncExternalStore(subscribeSaved, () => fromSavedCopy);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  if (!saved) return undefined;
  return online ? 'outage' : 'offline';
}
