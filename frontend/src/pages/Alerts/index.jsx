/**
 * Alerts page — full log of all system alerts, grouped by severity.
 *
 * Layout: Critical (red) → Warning (amber) → Info (blue).
 * Each severity group is only rendered when it has matching alerts.
 * Filters: severity, status, alert type, date range — all AND-combined.
 */
import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getAlerts, acknowledgeAlert, resolveAlert } from '../../api/alerts';
import Sidebar from '../Dashboard/components/Sidebar';
import NotesPanel from '../../components/NotesPanel';
import AlertsPanel from '../../components/AlertsPanel';
import UserAvatarMenu from '../../components/UserAvatarMenu';
import MultiSelect from '../../components/MultiSelect';
import { useAuth } from '../../context/AuthContext';

// ---------------------------------------------------------------------------
// Constants & helpers
// ---------------------------------------------------------------------------

const TYPE_LABELS = {
  OVERDUE_BILL:    'Overdue Bill',
  MISSING_BILL:    'Missing Bill',
  ABNORMAL_SPIKE:  'Bill Spike',
  UNUSUAL_ARREARS: 'Unusual Arrears',
  SYSTEM_ERROR:    'System Error',
};

const SEVERITY_META = {
  CRITICAL: {
    label:   'Critical',
    color:   '#c42b2b',
    bg:      'rgba(196,43,43,.07)',
    border:  'rgba(196,43,43,.2)',
    badgeBg: 'rgba(196,43,43,.12)',
    icon:    'fa-exclamation-circle',
  },
  WARNING: {
    label:   'Warning',
    color:   '#e07b00',
    bg:      'rgba(224,123,0,.06)',
    border:  'rgba(224,123,0,.2)',
    badgeBg: 'rgba(224,123,0,.12)',
    icon:    'fa-exclamation-triangle',
  },
  INFO: {
    label:   'Info',
    color:   '#667eea',
    bg:      'rgba(102,126,234,.06)',
    border:  'rgba(102,126,234,.2)',
    badgeBg: 'rgba(102,126,234,.1)',
    icon:    'fa-info-circle',
  },
};

const STATUS_META = {
  OPEN:         { label: 'Open',         color: '#c42b2b', bg: 'rgba(196,43,43,.1)'  },
  ACKNOWLEDGED: { label: 'Acknowledged', color: '#e07b00', bg: 'rgba(224,123,0,.1)'  },
  RESOLVED:     { label: 'Resolved',     color: '#2fa86a', bg: 'rgba(47,168,106,.1)' },
};

function timeAgo(isoStr) {
  const diff    = Date.now() - new Date(isoStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1)  return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)   return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7)     return `${days}d ago`;
  return new Date(isoStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtAbsolute(isoStr) {
  return new Date(isoStr).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// Deep-link to the affected entity in the relevant page.
function entityUrl(alert) {
  if (alert.entity_type === 'bill')    return `/bills/${alert.entity_id}`;
  if (alert.branch_id)                 return `/branches/${alert.branch_id}`;
  if (alert.account_id)                return `/accounts`;
  return null;
}

function entityLabel(alert) {
  if (alert.consumer_no)  return alert.consumer_no;
  if (alert.branch_name)  return alert.branch_name;
  if (alert.entity_id)    return `#${alert.entity_id}`;
  return null;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function FilterSelect({ value, onChange, placeholder, options, style }) {
  return (
    <div className="relative flex-shrink-0" style={style}>
      <select
        value={value}
        onChange={onChange}
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[11px] font-sans outline-none cursor-pointer"
      >
        <option value="">{placeholder}</option>
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <i className="fa fa-chevron-down absolute right-[8px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
    </div>
  );
}

function AlertCard({ alert, onAcknowledge, onResolve }) {
  const sev        = SEVERITY_META[alert.severity]  ?? SEVERITY_META.INFO;
  const statusMeta = STATUS_META[alert.status]      ?? STATUS_META.OPEN;
  const typeLabel  = TYPE_LABELS[alert.alert_type]  ?? alert.alert_type;
  const url        = entityUrl(alert);
  const label      = entityLabel(alert);
  const canAck     = alert.status === 'OPEN';
  const canResolve = alert.status === 'OPEN' || alert.status === 'ACKNOWLEDGED';
  const navigate   = useNavigate();

  return (
    <div
      className="bg-brand-card rounded-[20px] border p-[18px] flex flex-col gap-[12px]"
      style={{ borderColor: sev.border }}
    >
      {/* Top row: type badge + status pill + timestamp */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-[8px]">
          <span
            className="text-[10px] font-bold px-[9px] py-[3px] rounded-full"
            style={{ background: sev.badgeBg, color: sev.color }}
          >
            <i className={`fa ${sev.icon} mr-[5px]`}/>
            {typeLabel}
          </span>
          <span
            className="text-[10px] font-semibold px-[8px] py-[3px] rounded-full"
            style={{ background: statusMeta.bg, color: statusMeta.color }}
          >
            {statusMeta.label}
          </span>
        </div>
        <span className="text-[10px] text-brand-textFaint flex-shrink-0" title={fmtAbsolute(alert.created_at)}>
          {timeAgo(alert.created_at)}
        </span>
      </div>

      {/* Message */}
      <p className="text-[12px] text-brand-text leading-[1.55]">{alert.message}</p>

      {/* Entity link + actions */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-[10px]">
          {url && label && (
            <button
              onClick={() => navigate(url)}
              className="flex items-center gap-[5px] text-[10px] text-brand-blueDeep hover:underline font-semibold"
            >
              <i className="fa fa-external-link-alt text-[9px]"/>
              {label}
            </button>
          )}
          {alert.branch_name && alert.entity_type !== 'bill' && (
            <span className="text-[10px] text-brand-textFaint">
              {alert.branch_name}
            </span>
          )}
        </div>

        {/* Actions — only shown when the alert is still actionable */}
        <div className="flex items-center gap-[6px]">
          {canAck && (
            <button
              onClick={() => onAcknowledge(alert.alert_id)}
              className="text-[10px] font-semibold px-[10px] py-[4px] rounded-[8px] border border-brand-border text-brand-textDim hover:text-brand-text hover:border-brand-blueDeep/40 transition-colors"
            >
              Acknowledge
            </button>
          )}
          {canResolve && (
            <button
              onClick={() => onResolve(alert.alert_id)}
              className="text-[10px] font-semibold px-[10px] py-[4px] rounded-[8px] text-white transition-colors"
              style={{ background: sev.color }}
            >
              Resolve
            </button>
          )}
          {alert.resolved_by_name && (
            <span className="text-[10px] text-brand-textFaint">
              Resolved by {alert.resolved_by_name}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function SeveritySection({ severity, alerts, onAcknowledge, onResolve }) {
  if (alerts.length === 0) return null;
  const meta = SEVERITY_META[severity];

  return (
    <div className="flex flex-col gap-[12px]">
      {/* Section header */}
      <div className="flex items-center gap-[10px]">
        <div
          className="w-[28px] h-[28px] rounded-[9px] flex items-center justify-center text-[12px] text-white flex-shrink-0"
          style={{ background: meta.color }}
        >
          <i className={`fa ${meta.icon}`}/>
        </div>
        <span className="text-[13px] font-extrabold text-brand-text">{meta.label}</span>
        <span
          className="text-[10px] font-bold px-[8px] py-[2px] rounded-full"
          style={{ background: meta.badgeBg, color: meta.color }}
        >
          {alerts.length}
        </span>
        <div className="flex-1 h-px" style={{ background: meta.border }}/>
      </div>

      {/* Cards */}
      <div className="flex flex-col gap-[10px]">
        {alerts.map(a => (
          <AlertCard
            key={a.alert_id}
            alert={a}
            onAcknowledge={onAcknowledge}
            onResolve={onResolve}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const PAGE_SIZE = 50;

export default function AlertsPage() {
  const { user }  = useAuth();
  const navigate  = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Filters — multi-select Sets + date range
  const [selectedSeverities, setSelectedSeverities] = useState(new Set());
  const [selectedStatuses2,  setSelectedStatuses2]  = useState(new Set());
  const [selectedTypes,      setSelectedTypes]      = useState(new Set());
  const [dateFrom,   setDateFrom]   = useState(searchParams.get('from') ?? '');
  const [dateTo,     setDateTo]     = useState(searchParams.get('to')   ?? '');
  // Single-value derived from sets (backend accepts one at a time for now)
  const severity    = selectedSeverities.size === 1 ? [...selectedSeverities][0] : '';
  const alertStatus = selectedStatuses2.size  === 1 ? [...selectedStatuses2][0]  : '';
  const alertType   = selectedTypes.size      === 1 ? [...selectedTypes][0]      : '';

  const [alerts,  setAlerts]  = useState([]);
  const [total,   setTotal]   = useState(0);
  const [offset,  setOffset]  = useState(0);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

  const load = useCallback(async (off = 0) => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        limit:  PAGE_SIZE,
        offset: off,
        ...(severity    && { severity }),
        ...(alertStatus && { status: alertStatus }),
        ...(alertType   && { alert_type: alertType }),
        ...(dateFrom    && { created_from: dateFrom }),
        ...(dateTo      && { created_to: dateTo }),
      };
      const data = await getAlerts(params);
      setAlerts(data.items ?? []);
      setTotal(data.total ?? 0);
      setOffset(off);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [severity, alertStatus, alertType, dateFrom, dateTo]);  // eslint-disable-line

  useEffect(() => { load(0); }, [load]);

  // Sync filters to URL params.
  useEffect(() => {
    const p = {};
    if (severity)    p.severity    = severity;
    if (alertStatus) p.status      = alertStatus;
    if (alertType)   p.alert_type  = alertType;
    if (dateFrom)    p.from        = dateFrom;
    if (dateTo)      p.to          = dateTo;
    setSearchParams(p, { replace: true });
  }, [severity, alertStatus, alertType, dateFrom, dateTo, setSearchParams]);  // eslint-disable-line

  const handleAcknowledge = async (alertId) => {
    // Optimistic update.
    setAlerts(prev => prev.map(a =>
      a.alert_id === alertId ? { ...a, status: 'ACKNOWLEDGED', acknowledged_at: new Date().toISOString() } : a
    ));
    try {
      const updated = await acknowledgeAlert(alertId);
      setAlerts(prev => prev.map(a => a.alert_id === alertId ? updated : a));
    } catch {
      load(offset); // revert by reloading
    }
  };

  const handleResolve = async (alertId) => {
    setAlerts(prev => prev.map(a =>
      a.alert_id === alertId ? { ...a, status: 'RESOLVED', resolved_at: new Date().toISOString() } : a
    ));
    try {
      const updated = await resolveAlert(alertId);
      setAlerts(prev => prev.map(a => a.alert_id === alertId ? updated : a));
    } catch {
      load(offset);
    }
  };

  // Group by severity for the three-section layout.
  const critical = alerts.filter(a => a.severity === 'CRITICAL');
  const warning  = alerts.filter(a => a.severity === 'WARNING');
  const info     = alerts.filter(a => a.severity === 'INFO');

  const hasMore  = offset + PAGE_SIZE < total;
  const hasPrev  = offset > 0;

  return (
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
      <Sidebar/>

      <main className="flex flex-col flex-1 min-w-0 overflow-hidden">

        {/* ── Header ── */}
        <div
          className="flex items-start justify-between flex-wrap gap-3 flex-shrink-0"
          style={{ padding: '28px 28px 0' }}
        >
          <div>
            <div className="text-[11px] text-brand-textDim uppercase tracking-[1px]">
              Askari Bank · Utility Tracker
            </div>
            <div className="text-[21px] font-extrabold text-brand-text tracking-[-0.4px] mt-[2px] flex items-center gap-[10px]">
              Alerts
              {!loading && (
                <span className="text-[12px] font-semibold text-brand-textFaint tracking-normal">
                  {total} alert{total !== 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>
            <AlertsPanel/>
            <UserAvatarMenu initials={initials}/>
          </div>
        </div>

        {/* ── Filters ── */}
        <div
          className="flex items-center gap-[10px] flex-shrink-0"
          style={{ padding: '14px 28px' }}
        >
          <MultiSelect
            options={[
              { value: 'CRITICAL', label: 'Critical' },
              { value: 'WARNING',  label: 'Warning'  },
              { value: 'INFO',     label: 'Info'      },
            ]}
            selected={selectedSeverities}
            onChange={setSelectedSeverities}
            placeholder="All Severities"
            style={{ width: 148 }}
          />
          <MultiSelect
            options={[
              { value: 'OPEN',         label: 'Open'         },
              { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
              { value: 'RESOLVED',     label: 'Resolved'     },
            ]}
            selected={selectedStatuses2}
            onChange={setSelectedStatuses2}
            placeholder="All Statuses"
            style={{ width: 148 }}
          />
          <MultiSelect
            options={Object.entries(TYPE_LABELS).map(([v, l]) => ({ value: v, label: l }))}
            selected={selectedTypes}
            onChange={setSelectedTypes}
            placeholder="All Types"
            searchable
            style={{ width: 160 }}
          />

          <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

          {/* Date range */}
          <div className="flex items-center gap-[6px] flex-shrink-0">
            <span className="text-[11px] text-brand-textFaint">From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none focus:border-brand-blueDeep transition-[border-color]"
              style={{ width: 140 }}
            />
            <span className="text-[11px] text-brand-textFaint">To</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none focus:border-brand-blueDeep transition-[border-color]"
              style={{ width: 140 }}
            />
          </div>

          {(selectedSeverities.size || selectedStatuses2.size || selectedTypes.size || dateFrom || dateTo) ? (
            <button
              onClick={() => {
                setSelectedSeverities(new Set());
                setSelectedStatuses2(new Set());
                setSelectedTypes(new Set());
                setDateFrom('');
                setDateTo('');
              }}
              className="flex items-center gap-[5px] text-[11px] font-medium text-brand-textDim hover:text-brand-bad transition-colors whitespace-nowrap flex-shrink-0"
            >
              <i className="fa fa-times-circle text-[11px]"/>Clear
            </button>
          ) : null}
        </div>

        {/* ── Content ── */}
        <div className="flex-1 overflow-y-auto" style={{ padding: '0 28px 28px', scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}>

          {error && (
            <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[11px] mb-4">
              {error} — <button className="underline" onClick={() => load(offset)}>Retry</button>
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center py-16">
              <svg className="animate-spin" width="24" height="24" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="#667eea" strokeWidth="4"/>
                <path className="opacity-75" fill="#667eea" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
            </div>
          )}

          {!loading && !error && alerts.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
              <div
                className="w-[56px] h-[56px] rounded-[18px] flex items-center justify-center text-[22px] text-white"
                style={{ background: 'linear-gradient(135deg,#667eea,#764ba2)' }}
              >
                <i className="fa fa-check-circle"/>
              </div>
              <div>
                <div className="text-[15px] font-extrabold text-brand-text mb-1">No alerts found</div>
                <div className="text-[12px] text-brand-textDim">
                  {(selectedSeverities.size || selectedStatuses2.size || selectedTypes.size || dateFrom || dateTo)
                    ? 'Try clearing the filters.'
                    : 'Everything looks healthy — no active alerts.'}
                </div>
              </div>
            </div>
          )}

          {!loading && !error && alerts.length > 0 && (
            <div className="flex flex-col gap-[28px]">
              <SeveritySection severity="CRITICAL" alerts={critical} onAcknowledge={handleAcknowledge} onResolve={handleResolve}/>
              <SeveritySection severity="WARNING"  alerts={warning}  onAcknowledge={handleAcknowledge} onResolve={handleResolve}/>
              <SeveritySection severity="INFO"     alerts={info}     onAcknowledge={handleAcknowledge} onResolve={handleResolve}/>
            </div>
          )}

          {/* Pagination */}
          {!loading && !error && total > PAGE_SIZE && (
            <div className="flex items-center justify-between mt-[24px] pt-[16px] border-t border-brand-shell">
              <span className="text-[11px] text-brand-textFaint">
                Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
              </span>
              <div className="flex gap-[8px]">
                <button
                  onClick={() => load(offset - PAGE_SIZE)}
                  disabled={!hasPrev}
                  className="px-[14px] py-[6px] rounded-[10px] border border-brand-border text-[11px] text-brand-textDim hover:text-brand-text disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <button
                  onClick={() => load(offset + PAGE_SIZE)}
                  disabled={!hasMore}
                  className="px-[14px] py-[6px] rounded-[10px] border border-brand-border text-[11px] text-brand-textDim hover:text-brand-text disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
