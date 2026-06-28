/*
 * routes/ProtectedRoute.jsx — Authentication + role gate for private pages.
 *
 * Props:
 *   children        — the page to render when access is granted
 *   roles           — optional string[] of allowed roles (e.g. ['SUPER_ADMIN'])
 *                     omit to allow any authenticated user
 *   skipForceCheck  — set on the /change-password route itself
 *
 * Behaviour:
 *   Loading         → render nothing (session hydration in progress)
 *   No session      → redirect to /login
 *   must_change_password && not on /change-password → redirect there
 *   Authenticated but wrong role → redirect to /
 */

import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, roles, skipForceCheck }) {
  const { user, loading } = useAuth();

  if (loading) return null; // Wait for /auth/me to resolve

  if (!user) return <Navigate to="/login" replace />;

  if (!skipForceCheck && user?.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}