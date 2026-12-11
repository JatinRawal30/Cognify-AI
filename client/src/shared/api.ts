import { ApiError } from './types';

export const API_URL = 'http://localhost:3000';

export async function api<T>(path: string, options: RequestInit = {}, retried = false): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });

  if (res.status === 204) return undefined as T;

  const body = await res.json().catch(() => ({}));

  // access token expired: refresh once, then retry the same request
  if (res.status === 401 && body.code === 'TOKEN_EXPIRED' && !retried) {
    const refreshed = await fetch(`${API_URL}/api/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (refreshed.ok) return api<T>(path, options, true);
  }

  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}