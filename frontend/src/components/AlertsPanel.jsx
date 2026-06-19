import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

// ---------------------------------------------------------------------------
// Alerts panel — unread-badge bell icon + notification dropdown.
//
// Currently uses dummy data. TO MIGRATE TO A REAL API:
//   - Replace DUMMY_ALERTS initial state with a GET /alerts API call
//     (wrap in useEffect, same pattern as other dashboard fetches)
//   - Replace markRead() with PATCH /alerts/:id { isRead: true }
//   - Replace markAllRead() with POST /alerts/mark-all-read
//
// Expected alert shape (do not change without updating the real API too):
//   { id: string, type: string, message: string,
//     severity: 'high' | 'medium' | 'low', isRead: boolean, createdAt: ISO }
// ---------------------------------------------------------------------------

const DUMMY_ALERTS = [
  {
    id: '1',
    type: 'overdue',
    message: '5 bills in Lahore Area are now overdue',
    severity: 'high',
    isRead: false,
    createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  },
  {
    id: '2',
    type: 'scraping',
    message: 'WAPDA scraping failed for 3 accounts in Central Region',
    severity: 'medium',
    isRead: false,
    createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
  },
  {
    id: '3',
    type: 'due',
    message: '12 bills are due within the next 3 days',
    severity: 'low',
    isRead: true,
    createdAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
  },
  {
    id: '4',
    type: 'system',
    message: 'Nightly scraping run completed — 98 of 101 accounts updated',
    severity: 'low',
    isRead: true,
    createdAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
  },
];

const SEVERITY = {
  high:   { dot: '#c42b2b', rowBg: 'rgba(196,43,43,.06)' },
  medium: { dot: '#e07b00', rowBg: 'rgba(224,123,0,.06)'  },
  low:    { dot: '#667eea', rowBg: 'rgba(102,126,234,.04)' },
};

function timeAgo(isoStr) {
  const diff    = Date.now() - new Date(isoStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)   return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function AlertsPanel() {
  const [open,   setOpen]   = useState(false);
  const [alerts, setAlerts] = useState(DUMMY_ALERTS);
  const panelRef = useRef(null);
  const navigate = useNavigate();

  const unreadCount = alerts.filter(a => !a.isRead).length;

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (!panelRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const markRead = (id) => {
    setAlerts(prev => prev.map(a => a.id === id ? { ...a, isRead: true } : a));
  };

  const markAllRead = () => {
    setAlerts(prev => prev.map(a => ({ ...a, isRead: true })));
  };

  return (
    <div className="relative flex-shrink-0" ref={panelRef}>

      {/* Trigger button */}
      <button
        onClick={() => setOpen(o => !o)}
        title="Alerts"
        className={[
          'relative w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-[14px]',
          'transition-[background,color] duration-150',
          open
            ? 'text-brand-blueDeep bg-[rgba(102,126,234,.1)]'
            : 'text-brand-textDim hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)]',
        ].join(' ')}
      >
        <i className="fa fa-bell"/>
        {unreadCount > 0 && (
          <span className="absolute -top-[3px] -right-[3px] min-w-[15px] h-[15px] rounded-full bg-brand-bad text-white text-[8px] font-bold flex items-center justify-center px-[3px] leading-none pointer-events-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] w-[300px] bg-brand-card rounded-[16px] border border-brand-border shadow-[0_8px_32px_rgba(26,26,46,.14)] z-50 overflow-hidden flex flex-col">

          {/* Header */}
          <div className="flex items-center justify-between px-[14px] pt-[13px] pb-[9px] border-b border-brand-shell">
            <span className="text-[12px] font-bold text-brand-text">
              <i className="fa fa-bell mr-[6px]" style={{ color: '#e07b00' }}/>
              Alerts
              {unreadCount > 0 && (
                <span className="ml-[7px] text-[9px] font-bold text-brand-bad bg-brand-bad/10 px-[6px] py-[2px] rounded-full">
                  {unreadCount} unread
                </span>
              )}
            </span>
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="text-[10px] text-brand-blueDeep hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>

          {/* Alert list */}
          <div
            className="overflow-y-auto"
            style={{ maxHeight: 264, scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
          >
            {alerts.map(alert => {
              const sev = SEVERITY[alert.severity] ?? SEVERITY.low;
              return (
                <div
                  key={alert.id}
                  onClick={() => markRead(alert.id)}
                  className={[
                    'flex items-start gap-[10px] px-[14px] py-[10px] cursor-pointer',
                    'border-b border-brand-shell last:border-b-0 transition-colors',
                    alert.isRead ? 'hover:bg-brand-shell/30' : 'hover:brightness-95',
                  ].join(' ')}
                  style={!alert.isRead ? { background: sev.rowBg } : undefined}
                >
                  {/* Read/unread dot */}
                  <div className="flex-shrink-0 mt-[5px]">
                    <div
                      className="w-[7px] h-[7px] rounded-full transition-colors"
                      style={{ background: alert.isRead ? '#e0e0e0' : sev.dot }}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[11px] leading-[1.45] ${alert.isRead ? 'text-brand-textDim' : 'text-brand-text font-medium'}`}>
                      {alert.message}
                    </p>
                    <p className="text-[10px] text-brand-textFaint mt-[2px]">
                      {timeAgo(alert.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className="border-t border-brand-shell py-[9px] text-center">
            <button
              onClick={() => { navigate('/alerts'); setOpen(false); }}
              className="text-[11px] text-brand-blueDeep font-semibold hover:underline"
            >
              See all alerts →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
