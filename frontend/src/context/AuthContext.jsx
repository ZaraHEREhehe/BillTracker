/*
 * context/AuthContext.jsx — Global authentication state.
 *
 * This is the single source of truth for "is the user logged in?"
 * across the whole app. Wrap your component tree with <AuthProvider>
 * (done once in main.jsx) and then call useAuth() inside any component
 * to read or change auth state.
 *
 * What it holds:
 *   token  — the raw JWT string, or null when logged out
 *   user   — the admin profile object returned by GET /auth/me (or null)
 *
 * What it provides:
 *   login(token, user)  — saves token + user to state AND localStorage
 *                         so a page refresh does not log the user out
 *   logout()            — clears state + localStorage; navigation back
 *                         to /login happens automatically because
 *                         ProtectedRoute watches `token` reactively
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
    // No navigate() call here — ProtectedRoute detects token === null
    // and redirects to /login on its own next render.
  }

  return (
    <AuthContext.Provider value={{ token, user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Hook to access auth state and actions from any component.
 *
 * const { token, user, login, logout } = useAuth();
 */
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
