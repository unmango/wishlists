import { ApiError, useQuery } from '../api';

/** The signed-in member: null without a session, undefined while the request runs. */
export function useMe() {
  const { data, error, isLoading } = useQuery('/api/me', undefined, { shouldRetryOnError: false });
  const signedOut = error instanceof ApiError && error.status === 401;
  return { me: signedOut ? null : data, error: signedOut ? undefined : error, isLoading };
}

export function useMembers() {
  return useQuery('/api/members');
}

export function useMyWishlist() {
  return useQuery('/api/wishlists/mine');
}

export function useWishlist(id: string) {
  return useQuery('/api/wishlists/{id}', { params: { path: { id } } });
}

/** Skipped while the app shows the saved copy, which never holds my purchases. */
export function useMyPurchases(skip = false) {
  return useQuery('/api/purchases/mine', skip ? null : undefined);
}

export function useStatusPage() {
  return useQuery('/api/status-page');
}
