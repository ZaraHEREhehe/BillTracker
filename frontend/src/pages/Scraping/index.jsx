/**
 * Scraping / Job Monitor page — "is our automation actually working?"
 *
 * Layout:
 *   - Summary strip (4 KPI stat cards: Succeeded Today / Failed / Retrying / Running)
 *   - Filter bar (Status, Provider, Date range)
 *   - Dense, polished job list — status pills, truncated error, expandable row, Retry action
 *   - Empty state when no failed/retrying jobs
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getScrapingSummary, getScrapingJobs, retryJob } from '../../api/scraping';
import { getProviders } from '../../api/providers';
import MultiSelect from '../../components/MultiSelect';
import KpiCard from '../Dashboard/components/KpiCard';
import useColumnOrder from '../../components/table/useColumnOrder';
import DraggableTableHead, { orderColumns } from '../../components/table/DraggableTableHead';
import Pagination from '../../components/table/Pagination';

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

// Uses the dashboard's <KpiCard> so both pages' cards are identical.
// `status` is the filter each card applies when clicked; `tone` picks the gradient.
const SUMMARY_CARDS = [
  { key: 'succeeded_today', label: 'Succeeded Today', icon: 'fa-check-circle', tone: 'success', status: 'SUCCESS',  sub: 'bills fetched today'   },
  { key: 'failed',          label: 'Failed',           icon: 'fa-times-circle', tone: 'danger',  status: 'FAILED',   sub: 'all retries exhausted' },
  { key: 'retrying',        label: 'Retrying',         icon: 'fa-redo',         tone: 'warn',    status: 'RETRYING', sub: 'waiting to try again'  },
  { key: 'running',         label: 'Running',          icon: 'fa-circle-notch', tone: 'info',    status: 'RUNNING',  sub: 'in progress now'       },
];

const STATUS_FILTER_OPTIONS = [
  { value: 'FAILED',   label: 'Failed'   },
  { value: 'RETRYING', label: 'Retrying' },
  { value: 'RUNNING',  label: 'Running'  },
  { value: 'SUCCESS',  label: 'Success'  },
  { value: 'PENDING',  label: 'Pending'  },
  { value: 'SKIPPED',  label: 'Skipped'  },
];

const PAGE_SIZE = 20;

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
  const weeks = Math.floor(days / 7);
  if (weeks < 4)    return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  if (months < 12)  return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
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
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[10px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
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

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] ?? STATUS_CFG.PENDING;
  const spinning = status === 'RUNNING';
  return (
    <span
      className="inline-flex items-center gap-[5px] text-[9px] font-bold rounded-full px-[8px] py-[3px] whitespace-nowrap select-none"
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
      className="text-[9px] font-semibold px-[7px] py-[2px] rounded-full"
      style={{
        background: full ? 'rgba(222,75,69,.1)' : 'rgba(102,126,234,.1)',
        color:      full ? '#DE4B45' : '#667eea',
      }}
    >
      {count}/{max}
    </span>
  );
}

// ── Column definitions (drag-reorderable; header + body both driven by this) ──

const JOB_COLUMNS_BASE = [
  { id: 'select',   label: '',          sortable: false, width: 40  },
  { id: 'job_id',   label: 'ID',        sortable: false, width: 64  },
  { id: 'account',  label: 'Account',   sortable: false },
  { id: 'provider', label: 'Provider',  sortable: false },
  { id: 'status',   label: 'Status',    sortable: false, width: 100 },
  { id: 'attempts', label: 'Attempts',  sortable: false, width: 80  },
  { id: 'error',    label: 'Error',     sortable: false },
  { id: 'updated',  label: 'Updated',   sortable: false, width: 90  },
  { id: 'action',   label: 'Action',    sortable: false, width: 90  },
];

function JobRow({ job, onRetry, columns, order, selected, onToggleSelect }) {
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

  function renderCell(colId) {
    switch (colId) {
      case 'select':
        return canRetry ? (
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(job.job_id)}
            onClick={e => e.stopPropagation()}
            className="w-[14px] h-[14px] cursor-pointer accent-[#667eea]"
          />
        ) : null;

      case 'job_id':
        return <span className="text-[10px] text-brand-textFaint font-mono">#{job.job_id}</span>;

      case 'account':
        return (
          <>
            <div className="text-[10px] font-semibold text-brand-text">{job.consumer_no ?? '—'}</div>
            <div className="text-[9px] text-brand-textFaint">acct {job.account_id}</div>
          </>
        );

      case 'provider':
        return <span className="text-[10px] text-brand-textDim">{job.provider_name ?? `#${job.provider_id}`}</span>;

      case 'status':
        return <StatusPill status={job.status}/>;

      case 'attempts':
        return <AttemptsBadge count={job.attempt_count} max={job.max_attempts}/>;

      case 'error':
        return errorDisplay ? (
          <div className="flex items-start gap-[6px]">
            <span className="text-[9px] text-brand-textFaint leading-[1.5] break-words">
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
          <span className="text-[9px] text-brand-textFaint/50">—</span>
        );

      case 'updated':
        return (
          <span title={fmtAbsolute(job.updated_at)} className="text-[10px] text-brand-textDim whitespace-nowrap">
            {timeAgo(job.updated_at)}
          </span>
        );

      case 'action':
        return retryMsg ? (
          <span
            className="text-[9px] font-semibold"
            style={{ color: retryMsg.ok ? '#2FA86A' : '#DE4B45' }}
          >
            <i className={`fa ${retryMsg.ok ? 'fa-check' : 'fa-times'} mr-[4px]`}/>
            {retryMsg.text}
          </span>
        ) : canRetry ? (
          <button
            onClick={handleRetry}
            disabled={retrying}
            className="inline-flex items-center gap-[5px] text-[9px] font-bold text-white px-[10px] py-[5px] rounded-[8px] transition-all disabled:opacity-60 disabled:cursor-not-allowed hover:opacity-90 active:scale-95"
            style={{ background: GRADIENT, boxShadow: retrying ? 'none' : GRADIENT_SHADOW }}
          >
            {retrying ? (
              <><i className="fa fa-circle-notch fa-spin text-[9px]"/>Retrying…</>
            ) : (
              <><i className="fa fa-redo text-[9px]"/>Retry</>
            )}
          </button>
        ) : null;

      default:
        return null;
    }
  }

  const ordered = orderColumns(order, columns);

  return (
    <>
      <tr
        className={`group border-b border-brand-shell hover:bg-[rgba(102,126,234,.03)] transition-colors cursor-default ${selected ? 'bg-[rgba(102,126,234,.05)]' : ''}`}
      >
        {ordered.map(col => (
          <td
            key={col.id}
            className={col.id === 'error' ? 'px-[14px] py-[11px] max-w-[260px]' : 'px-[14px] py-[11px]'}
          >
            {renderCell(col.id)}
          </td>
        ))}
      </tr>

      {/* Expanded full-error row */}
      {expanded && errorTruncated && (
        <tr className="bg-[rgba(222,75,69,.03)]">
          <td colSpan={ordered.length} className="px-[14px] pb-[12px] pt-0">
            <div
              className="text-[9px] text-brand-textDim leading-[1.6] bg-brand-shell/60 rounded-[10px] px-[12px] py-[10px] break-all font-mono"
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
  const [searchParams, setSearchParams] = useSearchParams();

  // Filters
  const [selectedStatuses,    setSelectedStatuses]    = useState(() => new Set(searchParams.getAll('status')));
  const [selectedProviderIds, setSelectedProviderIds] = useState(() => new Set(searchParams.getAll('provider_id')));
  const [dateFrom,            setDateFrom]            = useState(searchParams.get('from') ?? '');
  const [dateTo,              setDateTo]              = useState(searchParams.get('to')   ?? '');
  const [searchInput,         setSearchInput]        = useState(searchParams.get('search') ?? '');
  const [search,              setSearch]             = useState(searchParams.get('search') ?? '');
  const searchTimer = useRef(null);

  // Data
  const [summary,  setSummary]  = useState(null);
  const [jobs,     setJobs]     = useState([]);
  const [total,    setTotal]    = useState(0);
  const [offset,   setOffset]   = useState(0);
  const [providers, setProviders] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [sumLoading, setSumLoading] = useState(true);
  const [error,    setError]    = useState(null);

  // Bulk-select for multi-job retry
  const [selectedJobIds, setSelectedJobIds] = useState(new Set());
  const [bulkRetrying,   setBulkRetrying]   = useState(false);
  const [bulkResult,     setBulkResult]     = useState(null); // { ok: number, failed: number }

  // Reorderable columns
  const [columnOrder, moveColumn, resetColumnOrder] = useColumnOrder('scraping-table-columns', JOB_COLUMNS_BASE.map(c => c.id));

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
        ...(search   && { search }),
      };
      const data = await getScrapingJobs(params);
      setJobs(data.items ?? []);
      setTotal(data.total ?? 0);
      setOffset(off);
      setSelectedJobIds(new Set()); // clear selection whenever the page/filters change
      setBulkResult(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedStatuses, selectedProviderIds, dateFrom, dateTo, search]);

  useEffect(() => { load(0); }, [load]);

  // Sync filters to URL
  useEffect(() => {
    const p = new URLSearchParams();
    [...selectedStatuses].forEach(s => p.append('status', s));
    [...selectedProviderIds].forEach(id => p.append('provider_id', id));
    if (dateFrom) p.set('from', dateFrom);
    if (dateTo)   p.set('to', dateTo);
    if (search)   p.set('search', search);
    setSearchParams(p, { replace: true });
  }, [selectedStatuses, selectedProviderIds, dateFrom, dateTo, search, setSearchParams]);

  // Debounce the search box: wait 350 ms of quiet before firing the API call.
  function handleSearchChange(val) {
    setSearchInput(val);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setSearch(val), 350);
  }

  const hasFilters = !!(selectedStatuses.size || selectedProviderIds.size || dateFrom || dateTo || searchInput);

  // After a successful retry, optimistically update the row and refresh summary counts
  const handleRetry = useCallback(async (jobId) => {
    await retryJob(jobId);
    setJobs(prev => prev.map(j => j.job_id === jobId ? { ...j, status: 'PENDING', last_error: null } : j));
    loadSummary();
  }, [loadSummary]);

  // ── Multi-select bulk retry ──────────────────────────────────────────────
  const retryableJobs = jobs.filter(j => j.status === 'FAILED' || j.status === 'RETRYING');
  const allRetryableSelected = retryableJobs.length > 0 && retryableJobs.every(j => selectedJobIds.has(j.job_id));

  const toggleJobSelection = useCallback((jobId) => {
    setSelectedJobIds(prev => {
      const next = new Set(prev);
      if (next.has(jobId)) next.delete(jobId); else next.add(jobId);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedJobIds(prev => {
      if (retryableJobs.length > 0 && retryableJobs.every(j => prev.has(j.job_id))) {
        return new Set();
      }
      return new Set(retryableJobs.map(j => j.job_id));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs]);

  const handleBulkRetry = useCallback(async () => {
    const ids = [...selectedJobIds];
    if (ids.length === 0) return;
    setBulkRetrying(true);
    setBulkResult(null);
    const results = await Promise.allSettled(ids.map(id => retryJob(id)));
    const succeededIds = ids.filter((_, i) => results[i].status === 'fulfilled');
    setJobs(prev => prev.map(j => succeededIds.includes(j.job_id) ? { ...j, status: 'PENDING', last_error: null } : j));
    setBulkResult({
      ok:     succeededIds.length,
      failed: ids.length - succeededIds.length,
    });
    setSelectedJobIds(new Set());
    setBulkRetrying(false);
    loadSummary();
  }, [selectedJobIds, loadSummary]);

  // Header cell content for the select-all checkbox column
  const jobColumns = JOB_COLUMNS_BASE.map(col => col.id === 'select'
    ? {
        ...col,
        label: retryableJobs.length > 0 ? (
          <input
            type="checkbox"
            checked={allRetryableSelected}
            onChange={toggleSelectAll}
            title="Select all retryable jobs"
            className="w-[14px] h-[14px] cursor-pointer accent-[#667eea]"
          />
        ) : null,
      }
    : col);

  return (
    <div className="flex flex-col font-sans" style={{ padding: '20px 22px 18px' }}>

      {/* ── Page title (page-specific — lives in content, not the global header) ── */}
      <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
        <div>
          <div className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px] flex items-center gap-[10px]">
            Scraping Monitor
            {!loading && (
              <span
                className="text-[9px] font-bold text-white px-[9px] py-[3px] rounded-full"
                style={{ background: GRADIENT }}
              >
                {total.toLocaleString()} job{total !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Summary strip — the dashboard's KpiCard; each toggles its status filter ── */}
      <div className="grid gap-[14px] mb-4" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
        {SUMMARY_CARDS.map(card => {
          const active = selectedStatuses.size === 1 && selectedStatuses.has(card.status);
          return (
            <KpiCard
              key={card.key}
              tone={card.tone}
              icon={card.icon}
              label={card.label}
              value={sumLoading ? '—' : String(summary?.[card.key] ?? 0)}
              sub={sumLoading ? '' : card.sub}
              loading={sumLoading}
              active={active}
              // Clicking an already-active card clears the filter; otherwise applies it.
              onClick={() => setSelectedStatuses(active ? new Set() : new Set([card.status]))}
            />
          );
        })}
      </div>

      {/* ── Filters (page-specific, directly above the table) ── */}
      <div className="mb-4">
        <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 shadow-[0_2px_8px_rgba(26,26,46,.04)]">
          {/* Search — leads the bar, proportionally wider */}
          <div className="relative flex-[1.6] min-w-[150px]">
            <i className="fa fa-search absolute left-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
            <input
              type="text"
              value={searchInput}
              onChange={e => handleSearchChange(e.target.value)}
              placeholder="Search consumer no. or provider"
              className="w-full bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[28px] pr-[10px] py-[7px] text-[10px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
            />
          </div>
          <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>
          <div className="flex-1 min-w-0">
            <MultiSelect
              options={STATUS_FILTER_OPTIONS}
              selected={selectedStatuses}
              onChange={setSelectedStatuses}
              placeholder="All Statuses"
              style={{ width: '100%' }}
            />
          </div>
          <div className="flex-1 min-w-0">
            <MultiSelect
              options={providers.map(p => ({ value: String(p.provider_id), label: p.provider_name }))}
              selected={selectedProviderIds}
              onChange={setSelectedProviderIds}
              placeholder="All Utility Providers"
              searchable
              style={{ width: '100%' }}
            />
          </div>
          <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>
          {/* Filters on the job's LAST UPDATED time (when it last changed state) —
              not the bill's date and not when it was scheduled. Labelled because
              an unlabelled date range here was ambiguous. */}
          <div className="flex items-center gap-[6px] flex-shrink-0">
            <span
              className="text-[9px] font-semibold text-brand-textDim whitespace-nowrap"
              title="Filters by when the job last changed state (its Updated column) — not the bill's due date"
            >
              Last updated
            </span>
            <span className="text-[9px] text-brand-textFaint flex-shrink-0">from</span>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              title="Show jobs last updated on or after this date"
              className="bg-brand-shell border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[10px] outline-none"
              style={{ width: 132 }}
            />
            <span className="text-[9px] text-brand-textFaint flex-shrink-0">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              title="Show jobs last updated on or before this date"
              className="bg-brand-shell border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[10px] outline-none"
              style={{ width: 132 }}
            />
          </div>
          {hasFilters && (
            <button
              onClick={() => { setSelectedStatuses(new Set()); setSelectedProviderIds(new Set()); setDateFrom(''); setDateTo(''); setSearchInput(''); clearTimeout(searchTimer.current); setSearch(''); }}
              className="flex-shrink-0 text-[9px] text-brand-textFaint hover:text-brand-bad transition-colors"
            >
              <i className="fa fa-times mr-[4px]"/>Clear filters
            </button>
          )}
          <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>
          <button
            onClick={resetColumnOrder}
            title="Restore default column order"
            className="flex-shrink-0 w-[30px] h-[30px] rounded-[10px] flex items-center justify-center text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
          >
            <i className="fa fa-undo text-[10px]"/>
          </button>
        </div>
      </div>

      {/* ── Bulk action bar — appears once one or more retryable jobs are selected ── */}
      {selectedJobIds.size > 0 && (
        <div
          className="flex items-center justify-between mb-4 rounded-[14px] px-4 py-[10px]"
          style={{ background: 'rgba(102,126,234,.08)', border: '1px solid rgba(102,126,234,.18)' }}
        >
          <span className="text-[10px] font-semibold text-brand-text">
            {selectedJobIds.size} job{selectedJobIds.size !== 1 ? 's' : ''} selected
          </span>
          <div className="flex items-center gap-3">
            {bulkResult && (
              <span className="text-[10px] font-semibold" style={{ color: bulkResult.failed ? '#DE4B45' : '#2FA86A' }}>
                {bulkResult.ok} re-queued{bulkResult.failed ? `, ${bulkResult.failed} failed` : ''}
              </span>
            )}
            <button
              onClick={() => setSelectedJobIds(new Set())}
              className="text-[9px] text-brand-textFaint hover:text-brand-text transition-colors"
            >
              Clear
            </button>
            <button
              onClick={handleBulkRetry}
              disabled={bulkRetrying}
              className="inline-flex items-center gap-[6px] text-[10px] font-bold text-white px-[12px] py-[6px] rounded-[8px] transition-all disabled:opacity-60 disabled:cursor-not-allowed hover:opacity-90 active:scale-95"
              style={{ background: GRADIENT, boxShadow: bulkRetrying ? 'none' : GRADIENT_SHADOW }}
            >
              {bulkRetrying ? (
                <><i className="fa fa-circle-notch fa-spin text-[9px]"/>Retrying…</>
              ) : (
                <><i className="fa fa-redo text-[9px]"/>Retry Selected ({selectedJobIds.size})</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ── Content ── */}
      <div>
        {error && (
          <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[10px] mb-4">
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
              className="w-[56px] h-[56px] rounded-[18px] flex items-center justify-center text-[21px] text-white"
              style={{ background: GRADIENT }}
            >
              <i className="fa fa-spider"/>
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-brand-text mb-1">
                {hasFilters ? 'No jobs match these filters' : 'All scrapers running cleanly'}
              </div>
              <div className="text-[11px] text-brand-textDim">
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
              <DraggableTableHead
                columns={jobColumns}
                order={columnOrder}
                onReorder={moveColumn}
              />
              <tbody>
                {jobs.map(job => (
                  <JobRow
                    key={job.job_id}
                    job={job}
                    onRetry={handleRetry}
                    columns={jobColumns}
                    order={columnOrder}
                    selected={selectedJobIds.has(job.job_id)}
                    onToggleSelect={toggleJobSelection}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!loading && !error && total > 0 && (
          <div className="mt-[16px]">
            <Pagination total={total} limit={PAGE_SIZE} offset={offset} onChange={load}/>
          </div>
        )}
      </div>
    </div>
  );
}
