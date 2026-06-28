/*
 * context/AuthContext.jsx — Global authentication state.
 *
 * The JWT is stored in an HttpOnly cookie — JavaScript never sees the token.
 * On mount, we call GET /auth/me to re-hydrate the user profile from the cookie.
 * If the cookie is absent or expired, getMe() throws and user stays null.
 *
 * Role helpers exposed:
 *   isSuperAdmin()   — SUPER_ADMIN only
 *   isAdmin()        — ADMIN only (not Super Admin)
 *   isAdminOrAbove() — SUPER_ADMIN | ADMIN
 *   isRegionalUser() — REGIONAL_USER only
 */

import { createContext, useContext, useState, useEffect } from 'react';
import { getMe } from '../api/auth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true); // true while session is being checked

  // On first mount, try to restore session from the HttpOnly cookie
  useEffect(() => {
    getMe()
      .then(profile => setUser(profile))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  function login(newUser) {
    setUser(newUser);
  }

  function logout() {
    setUser(null);
  }

  const role = user?.role ?? null;
  const isSuperAdmin   = () => role === 'SUPER_ADMIN';
  const isAdmin        = () => role === 'ADMIN';
  const isAdminOrAbove = () => role === 'SUPER_ADMIN' || role === 'ADMIN';
  const isRegionalUser = () => role === 'REGIONAL_USER';

  return (
    <AuthContext.Provider value={{
      user, loading, login, logout,
      isSuperAdmin, isAdmin, isAdminOrAbove, isRegionalUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}