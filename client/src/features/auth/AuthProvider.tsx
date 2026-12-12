import { useEffect, useState, type ReactNode } from 'react';
import type { User } from '../../shared/types';
import { authApi } from './auth.api';
import { AuthContext, type AuthState } from './auth.context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authApi.me()
      .then(setUser)
      .catch(() => setUser(null)) // 401 = not logged in, which is fine
      .finally(() => setLoading(false));
  }, []);

  const value: AuthState = {
    user,
    loading,
    login: async (email, password) => setUser(await authApi.login(email, password)),
    register: async (name, email, password) => setUser(await authApi.register(name, email, password)),
    logout: async () => {
      try {
        await authApi.logout();
      } finally {
        setUser(null); // logged out on this page even if the server couldn't be reached
      }
    },
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}
