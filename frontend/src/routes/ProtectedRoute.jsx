/*
 * routes/ProtectedRoute.jsx — Authentication + role gate for private pages.
 *
 * Props:
 *   children    — the page to render when access is granted
 *   roles       — optional string[] of allowed roles (e.g. ['SUPER_ADMIN'])
 *                 omit to allow any authenticated user
 *
 * Behaviour:
 *   No token        → redirect to /login
 *   must_change_password && not already on /change-password → redirect there
 *   Authenticated but wrong role → redirect to / (silently, not an error page)
 */

import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, roles, skipForceCheck }) {
  const { token, user } = useAuth();

  if (!token) return <Navigate to="/login" replace />;

  // Force password change intercept (skipped on the change-password page itself)
  if (!skipForceCheck && user?.must_change_password) {
    return <Navigate to="/change-password" replace />;
  }

  // Role gate
  if (roles && user && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}
