import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';
import AppLayout from './components/AppLayout';
import LoginPage         from './pages/Login';
import DashboardPage     from './pages/Dashboard';
import BillsPage         from './pages/Bills';
import BranchesPage      from './pages/Branches';
import AccountsPage      from './pages/Accounts';
import NetworkPage       from './pages/Network';
import AlertsPage        from './pages/Alerts';
import AuditLogsPage     from './pages/AuditLogs';
import ChangePasswordPage from './pages/ChangePassword';
import UsersPage         from './pages/Users';
import ScrapingPage      from './pages/Scraping';
import ReportsPage       from './pages/Reports';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* Forced password change — accessible to any logged-in user */}
      <Route
        path="/change-password"
        element={
          <ProtectedRoute skipForceCheck>
            <ChangePasswordPage />
          </ProtectedRoute>
        }
      />

      <Route path="/" element={<ProtectedRoute><AppLayout><DashboardPage /></AppLayout></ProtectedRoute>} />

      <Route path="/bills" element={<ProtectedRoute><AppLayout><BillsPage /></AppLayout></ProtectedRoute>}>
        <Route path=":id" element={null} />
      </Route>

      <Route path="/branches" element={<ProtectedRoute><AppLayout><BranchesPage /></AppLayout></ProtectedRoute>}>
        <Route path=":id" element={null} />
      </Route>

      <Route path="/accounts" element={<ProtectedRoute><AppLayout><AccountsPage /></AppLayout></ProtectedRoute>} />
      <Route path="/network"  element={<ProtectedRoute><AppLayout><NetworkPage /></AppLayout></ProtectedRoute>} />
      <Route path="/alerts"   element={<ProtectedRoute><AppLayout><AlertsPage /></AppLayout></ProtectedRoute>} />

      {/* Scraping Monitor — Super Admin + Admin only */}
      <Route
        path="/scraping"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN']}>
            <AppLayout><ScrapingPage /></AppLayout>
          </ProtectedRoute>
        }
      />

      {/* Reports — all roles */}
      <Route path="/reports" element={<ProtectedRoute><AppLayout><ReportsPage /></AppLayout></ProtectedRoute>} />

      {/* Audit Logs — Super Admin only */}
      <Route
        path="/audit-logs"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN']}>
            <AppLayout><AuditLogsPage /></AppLayout>
          </ProtectedRoute>
        }
      />

      {/* User Management — Super Admin + Admin */}
      <Route
        path="/users"
        element={
          <ProtectedRoute roles={['SUPER_ADMIN', 'ADMIN']}>
            <AppLayout><UsersPage /></AppLayout>
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
