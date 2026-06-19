import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute    from './routes/ProtectedRoute';
import LoginPage         from './pages/Login';
import DashboardPage     from './pages/Dashboard';
import BillsPage         from './pages/Bills';
import BranchDetailPage  from './pages/Branches/Detail';
import AlertsPage        from './pages/Alerts';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route path="/" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="/bills" element={<ProtectedRoute><BillsPage /></ProtectedRoute>} />
      <Route path="/branches/:id" element={<ProtectedRoute><BranchDetailPage /></ProtectedRoute>} />
      <Route path="/alerts" element={<ProtectedRoute><AlertsPage /></ProtectedRoute>} />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
