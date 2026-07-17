import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { logout as apiLogout } from '../../../api/auth';

const COLLAPSE_KEY = 'billtracker_sidebar_collapsed';
const EXPANDED_W   = 196;
const COLLAPSED_W  = 72;

// Each item declares which roles can see it (omit → visible to all)
const NAV_ITEMS = [
  { icon: 'fa-tachometer-alt',      title: 'Dashboard',  path: '/'          },
  { icon: 'fa-file-invoice-dollar', title: 'Bills',      path: '/bills'     },
  // Branches + Accounts merged into one "Network" hub (a toggle inside switches views).
  { icon: 'fa-sitemap',            title: 'Network',    path: '/network', match: ['/network', '/branches', '/accounts'] },
  { icon: 'fa-robot',              title: 'Scraping',   path: '/scraping', roles: ['SUPER_ADMIN', 'ADMIN'] },
  { icon: 'fa-chart-bar',            title: 'Reports',    path: '/reports'   },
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
      className="bg-brand-card border-r border-brand-border flex flex-col flex-shrink-0 overflow-hidden"
      style={{
        width: collapsed ? COLLAPSED_W : EXPANDED_W,
        transition: 'width 300ms cubic-bezier(0.65,0,0.35,1)',
      }}
    >
      {/*
        Logo box — same height/border as the Header row (see Header.jsx), so its
        bottom border lines up with the Header's border-bottom and, combined with
        this nav's own border-r (full height), forms one clean box in the top-left
        corner instead of the logo sitting on top of either line.
      */}
      <div
        className="flex-shrink-0 flex items-center justify-center border-b border-brand-border cursor-pointer overflow-hidden w-full"
        style={{ height: 56 }}
        onClick={() => navigate('/')}
        title="Askari Bank"
      >
        <img
          src="/logo.png"
          alt="Askari Bank"
          style={{
            width: collapsed ? 30 : 38,
            height: 'auto',
            objectFit: 'contain',
            transition: 'width 300ms cubic-bezier(0.65,0,0.35,1)',
          }}
        />
      </div>

      <div className="flex flex-col flex-1 min-h-0 py-[22px] gap-[2px] overflow-hidden">

      {/* Nav items */}
      {visibleItems.map(({ icon, title, path, match }) => {
        const active = path === '/'
          ? location.pathname === '/'
          : (match ?? [path]).some(p => location.pathname.startsWith(p));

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
            <i className={`fa ${icon} text-[15px] flex-shrink-0`}/>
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
          transition: 'margin 300ms cubic-bezier(0.65,0,0.35,1), padding 300ms cubic-bezier(0.65,0,0.35,1)',
          border: 'none',
          outline: 'none',
          background: '',
        }}
        className="text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
      >
        <i className={`fa ${collapsed ? 'fa-chevron-right' : 'fa-chevron-left'} text-[10px] flex-shrink-0`}/>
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
          transition: 'margin 300ms cubic-bezier(0.65,0,0.35,1), padding 300ms cubic-bezier(0.65,0,0.35,1)',
          border: 'none',
          outline: 'none',
          background: '',
          marginTop: 2,
        }}
        className="text-red-400/60 hover:text-red-500 hover:bg-[rgba(220,60,60,.07)] transition-colors"
      >
        <i className="fa fa-sign-out-alt text-[15px] flex-shrink-0"/>
        <span style={labelStyle}>Logout</span>
      </button>
      </div>
    </nav>
  );
}
