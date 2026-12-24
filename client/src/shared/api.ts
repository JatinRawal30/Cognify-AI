import { ApiError } from './types';

// set VITE_API_URL in client/.env (or as a Docker build arg) to point at another server
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// The browser deletes the accessToken cookie when the token expires (both last 15 min), so an expired login
// usually arrives as NO_TOKEN, not TOKEN_EXPIRED. Both mean: try the 7-day refresh token.
export const LOGIN_EXPIRED = ['NO_TOKEN', 'TOKEN_EXPIRED'];

// One refresh at a time: the server rotates refresh tokens and treats a reused one as theft,
// so two parallel refreshes with the same cookie would log the user out.
let refreshing: Promise<boolean> | null = null;

export function refreshLogin(): Promise<boolean> {
  refreshing ??= fetch(`${API_URL}/api/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then((r) => r.ok, () => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });

  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => ({}));

  // access token expired or gone: refresh once, then retry the same request
  if (res.status === 401 && LOGIN_EXPIRED.includes(body.code) && !retried && (await refreshLogin())) {
    return api<T>(path, options, true);
  }

  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}