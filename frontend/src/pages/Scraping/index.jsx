/**
 * Scraping / Job Monitor page — "is our automation actually working?"
 *
 * Layout:
 *   - Summary strip (4 KPI stat cards: Succeeded Today / Failed / Retrying / Running)
 *   - Filter bar (Status, Provider, Date range)
 *   - Dense, polished job list — status pills, truncated error, expandable row, Retry action
 *   - Empty state when no failed/retrying jobs
 */
import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getScrapingSummary, getScrapingJobs, retryJob } from '../../api/scraping';
import { getProviders } from '../../api/providers';
import Sidebar from '../Dashboard/components/Sidebar';
import NotesPanel from '../../components/NotesPanel';
import AlertsPanel from '../../components/AlertsPanel';
import UserAvatarMenu from '../../components/UserAvatarMenu';
import MultiSelect from '../../components/MultiSelect';
import { useAuth } from '../../context/AuthContext';

// ---------------------------------------------------------------------------
// Design tokens / config
// ---------------------------------------------------------------------------

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';
const GRADIENT_SHADOW = '0 4px 12px rgba(102,126,234,.3)';

const STATUS_CFG = {
  SUCCESS:  { label: 'Success',  color: '#2FA86A', bg: 'rgba(47,168,106,.12)',   icon: 'fa-check-circle'   },
  FAILED:   { label: 'Failed',   color: '#DE4B45', bg: 'rgba(222,75,69,.12)',    icon: 'fa-times-circle'   },
  RETRYING: { label: 'Retrying', color: '#D69A1F', bg: 'rgba(214,154,31,.12)',   icon: 'fa-redo'           },
  RUNNING:  { label: 'Running',  color: '#667eea', bg: 'rgba(102,126,234,.12)',  icon: 'fa-circle-notch'   },
  PENDING:  { label: 'Pending',  color: '#9ca3af', bg: 'rgba(156,163,175,.12)',  icon: 'fa-clock'          },
  SKIPPED:  { label: 'Skipped',  color: '#94a3b8', bg: 'rgba(148,163,184,.12)',  icon: 'fa-minus-circle'   },
};

const SUMMARY_CARDS = [
  { key: 'succeeded_today', label: 'Succeeded Today', icon: 'fa-check-circle',   color: '#2FA86A', colorBg: 'rgba(47,168,106,.1)'   },
  { key: 'failed',          label: 'Failed',           icon: 'fa-times-circle',   color: '#DE4B45', colorBg: 'rgba(222,75,69,.1)'    },
  { key: 'retrying',        label: 'Retrying',         icon: 'fa-redo',           color: '#D69A1F', colorBg: 'rgba(214,154,31,.1)'   },
  { key: 'running',         label: 'Running',          icon: 'fa-circle-notch',   color: '#667eea', colorBg: 'rgba(102,126,234,.1)'  },
];

const STATUS_FILTER_OPTIONS = [
  { value: 'FAILED',   label: 'Failed'   },
  { value: 'RETRYING', label: 'Retrying' },
  { value: 'RUNNING',  label: 'Running'  },
  { value: 'SUCCESS',  label: 'Success'  },
  { value: 'PENDING',  label: 'Pending'  },
  { value: 'SKIPPED',  label: 'Skipped'  },
];

const PAGE_SIZE = 50;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function timeAgo(isoStr) {
  if (!isoStr) return '—';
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
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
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
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[11px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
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

function SummaryCard({ label, icon, color, colorBg, value, loading }) {
  return (
    <div
      className="flex-1 min-w-[130px] bg-brand-card rounded-[18px] border border-brand-border p-[18px] flex flex-col gap-[10px]"
      style={{ boxShadow: '0 1px 6px rgba(0,0,0,.06)' }}
    >
      <div className="flex items-center gap-[8px]">
        <div
          className="w-[30px] h-[30px] rounded-[10px] flex items-center justify-center text-[13px] flex-shrink-0"
          style={{ background: colorBg, color }}
        >
          <i className={`fa ${icon}`}/>
        </div>
        <span className="text-[11px] text-brand-textDim font-medium">{label}</span>
      </div>
      <div className="text-[28px] font-extrabold tracking-[-0.5px]" style={{ color }}>
        {loading ? (
          <div className="w-[40px] h-[28px] bg-brand-shell rounded animate-pulse"/>
        ) : (
          value ?? 0
        )}
      </div>
    </div>
  );
}

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG.PENDING;
  const spinning = status === 'RUNNING';
  return (
    <span
      className="inline-flex items-center gap-[5px] text-[10px] font-bold rounded-full px-[8px] py-[3px] whitespace-nowrap select-none"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      <i className={`fa ${cfg.icon} text-[9px]${spinning ? ' fa-spin' : ''}`}/>
      {cfg.label}
    </span>
  );
}

function AttemptsBadge({ count, max }) {
  const full = count >= max;
  return (
    <span
      className="text-[10px] font-semibold px-[7px] py-[2px] rounded-full"
      style={{
        background: full ? 'rgba(222,75,69,.1)' : 'rgba(102,126,234,.1)',
        color:      full ? '#DE4B45' : '#667eea',
      }}
    >
      {count}/{max}
    </span>
  );
}

function JobRow({ job, onRetry }) {
  const [expanded, setExpanded] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryMsg, setRetryMsg] = useState(null); // { ok: bool, text: string }

  const canRetry = job.status === 'FAILED' || job.status === 'RETRYING';
  const hasError = !!job.last_error;
  const errorTruncated = hasError && job.last_error.length > 60;
  const errorDisplay = hasError
    ? (expanded ? job.last_error : job.last_error.slice(0, 60) + (errorTruncated ? '…' : ''))
    : null;

  async function handleRetry() {
    setRetrying(true);
    setRetryMsg(null);
    try {
      await onRetry(job.job_id);
      setRetryMsg({ ok: true, text: 'Re-queued' });
    } catch (e) {
      setRetryMsg({ ok: false, text: e.message });
    } finally {
      setRetrying(false);
      // Clear confirmation after 4 s
      setTimeout(() => setRetryMsg(null), 4000);
    }
  }

  return (
    <>
      <tr
        className="group border-b border-brand-shell hover:bg-[rgba(102,126,234,.03)] transition-colors cursor-default"
      >
        {/* Job ID */}
        <td className="px-[14px] py-[11px] text-[11px] text-brand-textFaint font-mono">
          #{job.job_id}
        </td>

        {/* Account */}
        <td className="px-[14px] py-[11px]">
          <div className="text-[11px] font-semibold text-brand-text">{job.consumer_no ?? '—'}</div>
          <div className="text-[10px] text-brand-textFaint">acct {job.account_id}</div>
        </td>

        {/* Provider */}
        <td className="px-[14px] py-[11px] text-[11px] text-brand-textDim">
          {job.provider_name ?? `#${job.provider_id}`}
        </td>

        {/* Status */}
        <td className="px-[14px] py-[11px]">
          <StatusPill status={job.status}/>
        </td>

        {/* Attempts */}
        <td className="px-[14px] py-[11px]">
          <AttemptsBadge count={job.attempt_count} max={job.max_attempts}/>
        </td>

        {/* Error */}
        <td className="px-[14px] py-[11px] max-w-[260px]">
          {errorDisplay ? (
            <div className="flex items-start gap-[6px]">
              <span className="text-[10px] text-brand-textFaint leading-[1.5] break-words">
                {errorDisplay}
              </span>
              {errorTruncated && (
                <button
                  onClick={() => setExpanded(v => !v)}
                  className="flex-shrink-0 text-[9px] text-brand-blueDeep hover:underline font-semibold mt-[1px]"
                >
                  {expanded ? 'less' : 'more'}
                </button>
              )}
            </div>
          ) : (
            <span className="text-[10px] text-brand-textFaint/50">—</span>
          )}
        </td>

        {/* Updated */}
        <td className="px-[14px] py-[11px] text-[10px] text-brand-textFaint whitespace-nowrap" title={fmtAbsolute(job.updated_at)}>
          {timeAgo(job.updated_at)}
        </td>

        {/* Retry action */}
        <td className="px-[14px] py-[11px]">
          {retryMsg ? (
            <span
              className="text-[10px] font-semibold"
              style={{ color: retryMsg.ok ? '#2FA86A' : '#DE4B45' }}
            >
              <i className={`fa ${retryMsg.ok ? 'fa-check' : 'fa-times'} mr-[4px]`}/>
              {retryMsg.text}
            </span>
          ) : canRetry ? (
            <button
              onClick={handleRetry}
              disabled={retrying}
              className="inline-flex items-center gap-[5px] text-[10px] font-bold text-white px-[10px] py-[5px] rounded-[8px] transition-all disabled:opacity-60 disabled:cursor-not-allowed hover:opacity-90 active:scale-95"
              style={{ background: GRADIENT, boxShadow: retrying ? 'none' : GRADIENT_SHADOW }}
            >
              {retrying ? (
                <><i className="fa fa-circle-notch fa-spin text-[9px]"/>Retrying…</>
              ) : (
                <><i className="fa fa-redo text-[9px]"/>Retry</>
              )}
            </button>
          ) : null}
        </td>
      </tr>

      {/* Expanded full-error row */}
      {expanded && errorTruncated && (
        <tr className="bg-[rgba(222,75,69,.03)]">
          <td colSpan={8} className="px-[14px] pb-[12px] pt-0">
            <div
              className="text-[10px] text-brand-textDim leading-[1.6] bg-brand-shell/60 rounded-[10px] px-[12px] py-[10px] break-all font-mono"
            >
              {job.last_error}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ScrapingPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Filters
  const [selectedStatuses,    setSelectedStatuses]    = useState(() => new Set(searchParams.getAll('status')));
  const [selectedProviderIds, setSelectedProviderIds] = useState(() => new Set(searchParams.getAll('provider_id')));
  const [dateFrom,            setDateFrom]            = useState(searchParams.get('from') ?? '');
  const [dateTo,              setDateTo]              = useState(searchParams.get('to')   ?? '');

  // Data
  const [summary,  setSummary]  = useState(null);
  const [jobs,     setJobs]     = useState([]);
  const [total,    setTotal]    = useState(0);
  const [offset,   setOffset]   = useState(0);
  const [providers, setProviders] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [sumLoading, setSumLoading] = useState(true);
  const [error,    setError]    = useState(null);

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

  // Load providers once for the filter dropdown
  useEffect(() => {
    getProviders().then(setProviders).catch(() => {});
  }, []);

  // Load summary
  const loadSummary = useCallback(async () => {
    setSumLoading(true);
    try {
      const data = await getScrapingSummary();
      setSummary(data);
    } catch { /* non-fatal */ }
    finally { setSumLoading(false); }
  }, []);

  useEffect(() => { loadSummary(); }, [loadSummary]);

  // Load jobs
  const load = useCallback(async (off = 0) => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        limit:        PAGE_SIZE,
        offset:       off,
        statuses:     [...selectedStatuses],
        provider_ids: [...selectedProviderIds].map(Number),
        ...(dateFrom && { date_from: dateFrom }),
        ...(dateTo   && { date_to:   dateTo   }),
      };
      const data = await getScrapingJobs(params);
      setJobs(data.items ?? []);
      setTotal(data.total ?? 0);
      setOffset(off);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedStatuses, selectedProviderIds, dateFrom, dateTo]);

  useEffect(() => { load(0); }, [load]);

  // Sync filters to URL
  useEffect(() => {
    const p = new URLSearchParams();
    [...selectedStatuses].forEach(s => p.append('status', s));
    [...selectedProviderIds].forEach(id => p.append('provider_id', id));
    if (dateFrom) p.set('from', dateFrom);
    if (dateTo)   p.set('to', dateTo);
    setSearchParams(p, { replace: true });
  }, [selectedStatuses, selectedProviderIds, dateFrom, dateTo, setSearchParams]);

  const hasFilters = !!(selectedStatuses.size || selectedProviderIds.size || dateFrom || dateTo);
  const hasMore = offset + PAGE_SIZE < total;
  const hasPrev = offset > 0;

  // After a successful retry, optimistically update the row and refresh summary counts
  const handleRetry = useCallback(async (jobId) => {
    await retryJob(jobId);
    setJobs(prev => prev.map(j => j.job_id === jobId ? { ...j, status: 'PENDING', last_error: null } : j));
    loadSummary();
  }, [loadSummary]);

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
              Scraping Monitor
              {!loading && (
                <span className="text-[12px] font-semibold text-brand-textFaint tracking-normal">
                  {total} job{total !== 1 ? 's' : ''}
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

        {/* ── Summary strip ── */}
        <div
          className="flex gap-[12px] flex-wrap flex-shrink-0"
          style={{ padding: '18px 28px 0' }}
        >
          {SUMMARY_CARDS.map(card => (
            <SummaryCard
              key={card.key}
              label={card.label}
              icon={card.icon}
              color={card.color}
              colorBg={card.colorBg}
              value={summary?.[card.key]}
              loading={sumLoading}
            />
          ))}
        </div>

        {/* ── Filters ── */}
        <div className="flex-shrink-0" style={{ padding: '14px 28px' }}>
          <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 shadow-[0_2px_8px_rgba(26,26,46,.04)] flex-wrap">
            <MultiSelect
              options={STATUS_FILTER_OPTIONS}
              selected={selectedStatuses}
              onChange={setSelectedStatuses}
              placeholder="All Statuses"
              style={{ width: 160 }}
            />
            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>
            <MultiSelect
              options={providers.map(p => ({ value: String(p.provider_id), label: p.provider_name }))}
              selected={selectedProviderIds}
              onChange={setSelectedProviderIds}
              placeholder="All Providers"
              searchable
              style={{ width: 190 }}
            />
            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>
            <div className="flex items-center gap-[6px]">
              <span className="text-[11px] text-brand-textFaint flex-shrink-0">From</span>
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="bg-brand-shell border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none"
                style={{ width: 140 }}
              />
              <span className="text-[11px] text-brand-textFaint flex-shrink-0">To</span>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="bg-brand-shell border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none"
                style={{ width: 140 }}
              />
            </div>
            {hasFilters && (
              <button
                onClick={() => { setSelectedStatuses(new Set()); setSelectedProviderIds(new Set()); setDateFrom(''); setDateTo(''); }}
                className="flex-shrink-0 text-[10px] text-brand-textFaint hover:text-brand-bad transition-colors ml-auto"
              >
                <i className="fa fa-times mr-[4px]"/>Clear filters
              </button>
            )}
          </div>
        </div>

        {/* ── Content ── */}
        <div
          className="flex-1 overflow-y-auto"
          style={{ padding: '0 28px 28px', scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
        >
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

          {/* Empty state */}
          {!loading && !error && jobs.length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
              <div
                className="w-[56px] h-[56px] rounded-[18px] flex items-center justify-center text-[22px] text-white"
                style={{ background: GRADIENT }}
              >
                <i className="fa fa-spider"/>
              </div>
              <div>
                <div className="text-[15px] font-extrabold text-brand-text mb-1">
                  {hasFilters ? 'No jobs match these filters' : 'All scrapers running cleanly'}
                </div>
                <div className="text-[12px] text-brand-textDim">
                  {hasFilters
                    ? 'Try clearing the filters to see all jobs.'
                    : 'No failed or retrying jobs right now — everything looks healthy.'}
                </div>
              </div>
            </div>
          )}

          {/* Job table */}
          {!loading && !error && jobs.length > 0 && (
            <div
              className="bg-brand-card rounded-[20px] border border-brand-border overflow-hidden"
              style={{ boxShadow: '0 1px 8px rgba(0,0,0,.06)' }}
            >
              <table className="w-full border-collapse">
                <thead>
                  <tr
                    className="border-b border-brand-border text-left"
                    style={{ background: 'rgba(102,126,234,.04)' }}
                  >
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[64px]">ID</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px]">Account</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px]">Provider</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[100px]">Status</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[80px]">Attempts</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px]">Error</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[90px]">Updated</th>
                    <th className="px-[14px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[90px]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map(job => (
                    <JobRow
                      key={job.job_id}
                      job={job}
                      onRetry={handleRetry}
                    />
                  ))}
                </tbody>
              </table>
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
