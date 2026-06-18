import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';

// Placeholder elements — replace each with the real page component
// once that page is built under src/pages/.
function LoginPlaceholder() {
  return <p className="p-8 font-sans text-brand-text">Login page — coming soon.</p>;
}

function DashboardPlaceholder() {
  return <p className="p-8 font-sans text-brand-text">Dashboard — coming soon.</p>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPlaceholder />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <DashboardPlaceholder />
          </ProtectedRoute>
        }
      />

      {/* Catch-all: redirect unknown paths to root */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
