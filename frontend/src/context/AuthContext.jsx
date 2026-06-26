/*
 * context/AuthContext.jsx — Global authentication state.
 *
 * Holds token + user profile (including role, region_id, must_change_password).
 * Provides login(), logout() and a useAuth() hook.
 *
 * Role helpers exposed:
 *   isSuperAdmin()  — SUPER_ADMIN only
 *   isAdmin()       — ADMIN only (not Super Admin)
 *   isAdminOrAbove() — SUPER_ADMIN | ADMIN
 *   isRegionalUser() — REGIONAL_USER only
 */

import { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('auth_token'));

  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('auth_user'));
    } catch {
      return null;
    }
  });

  function login(newToken, newUser = null) {
    localStorage.setItem('auth_token', newToken);
    localStorage.setItem('auth_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  }

  function logout() {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    setToken(null);
    setUser(null);
  }

  // Role helpers — safe to call even when user is null
  const role = user?.role ?? null;
  const isSuperAdmin   = () => role === 'SUPER_ADMIN';
  const isAdmin        = () => role === 'ADMIN';
  const isAdminOrAbove = () => role === 'SUPER_ADMIN' || role === 'ADMIN';
  const isRegionalUser = () => role === 'REGIONAL_USER';

  return (
    <AuthContext.Provider value={{
      token, user, login, logout,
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
