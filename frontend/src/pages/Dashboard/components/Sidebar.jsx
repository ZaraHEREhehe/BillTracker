import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { logout as apiLogout } from '../../../api/auth';

const COLLAPSE_KEY = 'billtracker_sidebar_collapsed';
const EXPANDED_W   = 196;
const COLLAPSED_W  = 72;

// Each item declares which roles can see it (omit → visible to all)
const NAV_ITEMS = [
  { icon: 'fa-th-large',            title: 'Dashboard',  path: '/'          },
  { icon: 'fa-file-invoice-dollar', title: 'Bills',      path: '/bills'     },
  { icon: 'fa-code-branch',         title: 'Branches',   path: '/branches'  },
  { icon: 'fa-plug',                title: 'Accounts',   path: '/accounts'  },
  { icon: 'fa-spider',              title: 'Scraping',   path: '/scraping', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { icon: 'fa-chart-bar',            title: 'Reports',    path: '/reports'   },
  { icon: 'fa-bell',                title: 'Alerts',     path: '/alerts'    },
  { icon: 'fa-users',               title: 'Users',      path: '/users',    roles: ['SUPER_ADMIN', 'ADMIN'] },
  { icon: 'fa-history',             title: 'Audit Logs', path: '/audit-logs', roles: ['SUPER_ADMIN'] },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(COLLAPSE_KEY) !== 'false',
  );
  const { logout, user } = useAuth();
  const navigate   = useNavigate();
  const location   = useLocation();

  const role = user?.role ?? null;

  const toggle = () => {
    setCollapsed(c => {
      const next = !c;
      localStorage.setItem(COLLAPSE_KEY, String(next));
      return next;
    });
  };

  async function handleLogout() {
    try { await apiLogout(); } catch { /* ignore network errors */ }
    logout();
    navigate('/login');
  }

  const navStyle = (active) => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: collapsed ? 'center' : 'flex-start',
    height: 44,
    marginLeft:  collapsed ? 14 : 8,
    marginRight: collapsed ? 14 : 8,
    paddingLeft: collapsed ? 0 : 12,
    borderRadius: 14,
    cursor: 'pointer',
    transition: 'margin 300ms cubic-bezier(0.65,0,0.35,1), padding 300ms cubic-bezier(0.65,0,0.35,1)',
    background:  active ? 'linear-gradient(135deg,#667eea,#764ba2)' : '',
    boxShadow:   active ? '0 4px 14px rgba(102,126,234,.3)' : '',
    color:       active ? '#fff' : '',
    border: 'none',
    outline: 'none',
  });

  const labelStyle = {
    maxWidth:   collapsed ? 0 : 110,
    opacity:    collapsed ? 0 : 1,
    overflow:   'hidden',
    marginLeft: collapsed ? 0 : 10,
    whiteSpace: 'nowrap',
    fontSize:   12,
    fontWeight: 600,
    transition: 'max-width 300ms cubic-bezier(0.65,0,0.35,1), opacity 200ms, margin 300ms cubic-bezier(0.65,0,0.35,1)',
  };

  const visibleItems = NAV_ITEMS.filter(item =>
    !item.roles || (role && item.roles.includes(role))
  );

  return (
    <nav
      className="bg-brand-card border-r border-brand-border flex flex-col py-[22px] gap-[2px] flex-shrink-0 overflow-hidden"
      style={{
        width: collapsed ? COLLAPSED_W : EXPANDED_W,
        transition: 'width 300ms cubic-bezier(0.65,0,0.35,1)',
      }}
    >
      {/* Logo */}
      <svg
        className="flex-shrink-0 mb-[24px]"
        style={{ alignSelf: 'center', width: 44, height: 44, cursor: 'pointer' }}
        viewBox="0 0 60 60"
        fill="none"
        onClick={() => navigate('/')}
      >
        <polygon points="30,3 57,30 30,30"  fill="#667eea"/>
        <polygon points="3,30 30,30 30,57"  fill="#9ca3af"/>
        <polygon points="30,3 3,30 30,30"   fill="#7c3aed"/>
        <polygon points="57,30 30,30 30,57" fill="#764ba2"/>
      </svg>

      {/* Nav items */}
      {visibleItems.map(({ icon, title, path }) => {
        const active = path === '/'
          ? location.pathname === '/'
          : location.pathname.startsWith(path);

        return (
          <button
            key={title}
            onClick={() => navigate(path)}
            title={collapsed ? title : undefined}
            style={navStyle(active)}
            className={active ? '' : 'text-brand-textDim'}
            onMouseEnter={e => {
              if (!active) {
                e.currentTarget.style.background = 'rgba(102,126,234,.07)';
                e.currentTarget.style.color = '#667eea';
              }
            }}
            onMouseLeave={e => {
              if (!active) {
                e.currentTarget.style.background = '';
                e.currentTarget.style.color = '';
              }
            }}
          >
            <i className={`fa ${icon} text-[16px] flex-shrink-0`}/>
            <span style={labelStyle}>{title}</span>
          </button>
        );
      })}

      <div className="flex-1"/>

      {/* Collapse / expand toggle */}
      <button
        onClick={toggle}
        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          height: 36,
          marginLeft:  collapsed ? 14 : 8,
          marginRight: collapsed ? 14 : 8,
          paddingLeft: collapsed ? 0 : 12,
          borderRadius: 10,
          cursor: 'pointer',
          transition: 'margin 300ms cubic-bezier(0.65,0,0.35,1), padding 300ms cubic-bezier(0.65,0,0.35,1)',
          border: 'none',
          outline: 'none',
          background: '',
        }}
        className="text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
      >
        <i className={`fa ${collapsed ? 'fa-chevron-right' : 'fa-chevron-left'} text-[11px] flex-shrink-0`}/>
        <span style={{ ...labelStyle, fontSize: 11, fontWeight: 500 }}>Collapse</span>
      </button>

      {/* Logout */}
      <button
        onClick={handleLogout}
        title="Logout"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          height: 40,
          marginLeft:  collapsed ? 14 : 8,
          marginRight: collapsed ? 14 : 8,
          paddingLeft: collapsed ? 0 : 12,
          borderRadius: 12,
          cursor: 'pointer',
          transition: 'margin 300ms cubic-bezier(0.65,0,0.35,1), padding 300ms cubic-bezier(0.65,0,0.35,1)',
          border: 'none',
          outline: 'none',
          background: '',
          marginTop: 2,
        }}
        className="text-red-400/60 hover:text-red-500 hover:bg-[rgba(220,60,60,.07)] transition-colors"
      >
        <i className="fa fa-sign-out-alt text-[16px] flex-shrink-0"/>
        <span style={labelStyle}>Logout</span>
      </button>
    </nav>
  );
}
