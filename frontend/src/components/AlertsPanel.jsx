import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAlerts, acknowledgeAlert } from '../api/alerts';

// Maps API severity (CRITICAL/WARNING/INFO) to the UI color scheme.
const SEVERITY = {
  CRITICAL: { dot: '#c42b2b', rowBg: 'rgba(196,43,43,.06)' },
  WARNING:  { dot: '#e07b00', rowBg: 'rgba(224,123,0,.06)'  },
  INFO:     { dot: '#667eea', rowBg: 'rgba(102,126,234,.04)' },
};

const TYPE_LABELS = {
  OVERDUE_BILL:    'Overdue Bill',
  MISSING_BILL:    'Missing Bill',
  SCRAPE_FAILURE:  'Scrape Failure',
  ABNORMAL_SPIKE:  'Bill Spike',
  UNUSUAL_ARREARS: 'Unusual Arrears',
  SYSTEM_ERROR:    'System Error',
};

function timeAgo(isoStr) {
  const diff    = Date.now() - new Date(isoStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1)  return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)   return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function AlertsPanel() {
  const [open,    setOpen]    = useState(false);
  const [alerts,  setAlerts]  = useState([]);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef(null);
  const navigate = useNavigate();

  // "Unread" = status OPEN (not yet acknowledged).
  const unreadCount = alerts.filter(a => a.status === 'OPEN').length;

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAlerts({ limit: 10, offset: 0 });
      setAlerts(data.items ?? []);
    } catch {
      // Silently ignore fetch errors in the dropdown — full page has better error handling.
    } finally {
      setLoading(false);
    }
  }, []);

  // Reload whenever the dropdown opens.
  useEffect(() => {
    if (open) fetchAlerts();
  }, [open, fetchAlerts]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (!panelRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const markRead = async (alertId) => {
    // Optimistically flip the status in local state immediately for snappy UX.
    setAlerts(prev => prev.map(a => a.alert_id === alertId ? { ...a, status: 'ACKNOWLEDGED' } : a));
    try {
      await acknowledgeAlert(alertId);
    } catch {
      // On failure, revert the optimistic update.
      setAlerts(prev => prev.map(a => a.alert_id === alertId ? { ...a, status: 'OPEN' } : a));
    }
  };

  const markAllRead = async () => {
    const openAlerts = alerts.filter(a => a.status === 'OPEN');
    // Optimistic update.
    setAlerts(prev => prev.map(a => ({ ...a, status: a.status === 'OPEN' ? 'ACKNOWLEDGED' : a.status })));
    // Fire acknowledge calls for each (small list — at most 10 in dropdown).
    await Promise.allSettled(openAlerts.map(a => acknowledgeAlert(a.alert_id)));
  };

  return (
    <div className="relative flex-shrink-0" ref={panelRef}>

      {/* Bell trigger */}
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

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] w-[310px] bg-brand-card rounded-[16px] border border-brand-border shadow-[0_8px_32px_rgba(26,26,46,.14)] z-50 overflow-hidden flex flex-col">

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
              <button onClick={markAllRead} className="text-[10px] text-brand-blueDeep hover:underline">
                Mark all read
              </button>
            )}
          </div>

          {/* List */}
          <div className="overflow-y-auto" style={{ maxHeight: 264, scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}>
            {loading && (
              <div className="flex items-center justify-center py-6">
                <svg className="animate-spin" width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="#667eea" strokeWidth="4"/>
                  <path className="opacity-75" fill="#667eea" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                </svg>
              </div>
            )}

            {!loading && alerts.length === 0 && (
              <div className="text-center py-6 text-[11px] text-brand-textFaint">
                No alerts — everything looks healthy.
              </div>
            )}

            {!loading && alerts.map(alert => {
              const isUnread = alert.status === 'OPEN';
              const sev      = SEVERITY[alert.severity] ?? SEVERITY.INFO;
              const typeLabel = TYPE_LABELS[alert.alert_type] ?? alert.alert_type;

              return (
                <div
                  key={alert.alert_id}
                  onClick={() => isUnread && markRead(alert.alert_id)}
                  className={[
                    'flex items-start gap-[10px] px-[14px] py-[10px]',
                    'border-b border-brand-shell last:border-b-0 transition-colors',
                    isUnread ? 'cursor-pointer hover:brightness-95' : 'hover:bg-brand-shell/30',
                  ].join(' ')}
                  style={isUnread ? { background: sev.rowBg } : undefined}
                >
                  <div className="flex-shrink-0 mt-[5px]">
                    <div
                      className="w-[7px] h-[7px] rounded-full"
                      style={{ background: isUnread ? sev.dot : '#e0e0e0' }}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-[10px] font-bold uppercase tracking-[0.5px] mb-[1px] ${isUnread ? '' : 'text-brand-textFaint'}`}
                       style={{ color: isUnread ? sev.dot : undefined }}>
                      {typeLabel}
                    </p>
                    <p className={`text-[11px] leading-[1.45] ${isUnread ? 'text-brand-text font-medium' : 'text-brand-textDim'}`}>
                      {alert.message}
                    </p>
                    <p className="text-[10px] text-brand-textFaint mt-[2px]">
                      {timeAgo(alert.created_at)}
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
