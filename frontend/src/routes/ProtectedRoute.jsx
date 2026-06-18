/*
 * routes/ProtectedRoute.jsx — Authentication gate for private pages.
 *
 * Wrap any <Route> element with <ProtectedRoute> to make it accessible
 * only to logged-in users. If there is no token in AuthContext (not logged
 * in, or the session was cleared after a 401), the user is immediately
 * redirected to /login without rendering the protected content.
 *
 * Usage in App.jsx:
 *   <Route
 *     path="/dashboard"
 *     element={
 *       <ProtectedRoute>
 *         <Dashboard />
 *       </ProtectedRoute>
 *     }
 *   />
 */

import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children }) {
  const { token } = useAuth();

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
