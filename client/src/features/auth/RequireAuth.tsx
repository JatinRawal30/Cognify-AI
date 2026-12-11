import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from './auth.context';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p>Loading…</p>; // without this, a logged-in user flashes the login page on refresh
  if (!user) return <Navigate to="/login" replace />;
  return children;
}
