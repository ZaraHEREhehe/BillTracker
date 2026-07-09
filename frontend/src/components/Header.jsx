/**
 * Global application header — fixed at the top across every page.
 * Contains ONLY: app title, notifications, alerts, and the user/profile menu.
 * Page-specific branding, filters, and widgets live in each page's own
 * content area instead (see AppLayout).
 */
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import NotesPanel          from './NotesPanel';
import AlertsPanel         from './AlertsPanel';
import UserAvatarMenu      from './UserAvatarMenu';
import ChangePasswordModal from './ChangePasswordModal';

export default function Header() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [showChangePassword, setShowChangePassword] = useState(false);

  return (
    <header
      className="flex items-center justify-between flex-shrink-0 bg-brand-card border-b border-brand-border"
      style={{ height: 56, padding: '0 20px' }}
    >
      <div
        className="flex items-center gap-[8px] cursor-pointer select-none"
        onClick={() => navigate('/')}
      >
        <span className="text-[14px] font-extrabold text-brand-text tracking-[-0.3px]">
          Bill Tracker
        </span>
      </div>

      <div className="flex items-center gap-2">
        <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>
        <AlertsPanel/>
        <button
          onClick={() => setShowChangePassword(true)}
          title="Change password"
          className="w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-[13px] text-brand-textDim hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-[background,color] duration-150 flex-shrink-0"
        >
          <i className="fa fa-key"/>
        </button>
        <UserAvatarMenu/>
      </div>

      {showChangePassword && (
        <ChangePasswordModal onClose={() => setShowChangePassword(false)}/>
      )}
    </header>
  );
}
