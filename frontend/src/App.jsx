import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';
import LoginPage      from './pages/Login';
import DashboardPage  from './pages/Dashboard';
import BillsPage      from './pages/Bills';
import BranchesPage   from './pages/Branches';
import AccountsPage   from './pages/Accounts';
import AlertsPage     from './pages/Alerts';
import AuditLogsPage  from './pages/AuditLogs';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route path="/" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />

      {/*
        /bills and /bills/:id both render BillsPage.
        Nesting :id as a child route keeps BillsPage mounted when the drawer
        opens/closes, preserving all filter state and scroll position.
        BillsPage reads useParams() to detect the active drawer bill ID.
      */}
      <Route path="/bills" element={<ProtectedRoute><BillsPage /></ProtectedRoute>}>
        <Route path=":id" element={null} />
      </Route>

      {/*
        /branches and /branches/:id both render BranchesPage.
        Nesting :id keeps BranchesPage mounted when the detail drawer opens,
        preserving all filter/scroll state — same pattern as /bills/:id.
      */}
      <Route path="/branches" element={<ProtectedRoute><BranchesPage /></ProtectedRoute>}>
        <Route path=":id" element={null} />
      </Route>
      <Route path="/accounts"     element={<ProtectedRoute><AccountsPage /></ProtectedRoute>} />
      <Route path="/alerts"       element={<ProtectedRoute><AlertsPage /></ProtectedRoute>} />
      {/*
        /audit-logs is Super Admin only. When RBAC is enforced, wrap this in
        a RequireSuperAdmin guard. For now any authenticated admin can reach it,
        but the page itself displays a visible "Super Admin only" badge.
      */}
      <Route path="/audit-logs"   element={<ProtectedRoute><AuditLogsPage /></ProtectedRoute>} />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
