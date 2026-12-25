import { api } from '../../shared/api';
import type { User } from '../../shared/types';

type UserResponse = { user: User };
const post = (body: object) => ({ method: 'POST', body: JSON.stringify(body) });

export const authApi = {
  me: () => api<UserResponse>('/api/auth/me').then((r) => r.user),
  login: (email: string, password: string) =>
    api<UserResponse>('/api/auth/login', post({ email, password })).then((r) => r.user),
  register: (name: string, email: string, password: string) =>
    api<UserResponse>('/api/auth/register', post({ name, email, password })).then((r) => r.user),
  forgotPassword: (email: string) => api<void>('/api/auth/forgot-password', post({ email })),
  resetPassword: (token: string, password: string) => api<void>('/api/auth/reset-password', post({ token, password })),
  logout: () => api<void>('/api/auth/logout', { method: 'POST' }),
};
