import { createContext, useContext } from 'react';
import type { User } from '../../shared/types';

export type AuthState = {
  user: User | null;
  loading: boolean; // true until we know whether the user is logged in
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
