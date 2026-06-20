import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { getAccountScrapeHistory } from '../../../api/accounts';

// ── Config ────────────────────────────────────────────────────────────────────

const HEALTH_CFG = {
  SUCCESS:  { label: 'Healthy',  color: '#2FA86A', icon: 'fa-check-circle' },
  FAILED:   { label: 'Failed',   color: '#DE4B45', icon: 'fa-times-circle' },
  RETRYING: { label: 'Retrying', color: '#D69A1F', icon: 'fa-redo' },
  RUNNING:  { label: 'Running',  color: '#667eea', icon: 'fa-circle-notch fa-spin' },
  SKIPPED:  { label: 'Skipped',  color: '#9ca3af', icon: 'fa-minus-circle' },
  NEVER:    { label: 'Never run', color: '#cbd5e1', icon: 'fa-clock' },
};

const ATTEMPT_CFG = {
  SUCCESS: { label: 'Passed', color: '#2FA86A' },
  FAILED:  { label: 'Failed', color: '#DE4B45' },
  TIMEOUT: { label: 'Timed out', color: '#D69A1F' },
};

// Module-level cache: each account's history is fetched at most once per page session.
const _historyCache = new Map();

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtAgo(dateStr) {
  if (!dateStr) return '—';
  const ms = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── Tooltip portal ────────────────────────────────────────────────────────────

function TooltipPortal({ anchorRef, history, loading, error }) {
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!anchorRef.current) return;
    const r = anchorRef.current.getBoundingClientRect();
    setPos({
      top:  r.bottom + 6 + window.scrollY,
      left: r.left + window.scrollX,
    });
  }, [anchorRef]);

  return createPortal(
    <div
      className="absolute bg-brand-card border border-brand-border rounded-[14px] shadow-[0_8px_32px_rgba(0,0,0,.16)] p-3 min-w-[240px] max-w-[300px]"
      style={{ top: pos.top, left: pos.left, zIndex: 200 }}
    >
      <div className="text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-2">
        Last 3 scrape jobs
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-2">
          <i className="fa fa-circle-notch fa-spin text-[10px] text-brand-textFaint"/>
          <span className="text-[11px] text-brand-textFaint">Loading history…</span>
        </div>
      ) : error ? (
        <div className="text-[11px] text-brand-bad py-1">{error}</div>
      ) : history.length === 0 ? (
        <div className="text-[11px] text-brand-textFaint py-1">No scrape jobs yet</div>
      ) : (
        <div className="space-y-[8px]">
          {history.map(job => {
            const jobCfg = HEALTH_CFG[
              job.status === 'PENDING' || job.status === 'RUNNING' ? 'RUNNING' : job.status
            ] ?? HEALTH_CFG.NEVER;
            const attCfg = job.attempt_status ? ATTEMPT_CFG[job.attempt_status] : null;
            return (
              <div key={job.job_id} className="flex items-start gap-[8px]">
                <i
                  className={`fa ${jobCfg.icon} text-[11px] mt-[1px] flex-shrink-0`}
                  style={{ color: jobCfg.color }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-[6px]">
                    <span className="text-[11px] font-semibold" style={{ color: jobCfg.color }}>
                      {jobCfg.label}
                    </span>
                    {attCfg && (
                      <span
                        className="text-[9px] font-bold px-[5px] py-[1px] rounded-full"
                        style={{ background: `${attCfg.color}18`, color: attCfg.color }}
                      >
                        {attCfg.label}
                      </span>
                    )}
                    <span className="text-[9px] text-brand-textFaint ml-auto">
                      {fmtAgo(job.finished_at || job.started_at)}
                    </span>
                  </div>
                  {job.last_error && (
                    <div className="text-[10px] text-brand-textFaint mt-[2px] truncate">
                      {job.last_error}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>,
    document.body,
  );
}

// ── Main component ────────────────────────────────────────────────────────────

/**
 * Scrape health pill with hover tooltip showing the last 3 scrape jobs.
 *
 * Props:
 *   health    — string (SUCCESS/FAILED/RETRYING/RUNNING/SKIPPED/NEVER)
 *   accountId — number (used to lazy-fetch history on first hover)
 */
export default function ScrapeHealthPill({ health, accountId }) {
  const cfg = HEALTH_CFG[health] ?? HEALTH_CFG.NEVER;
  const [open,    setOpen]    = useState(false);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState(null);
  const anchorRef = useRef(null);
  const timerRef  = useRef(null);

  const fetchHistory = useCallback(async () => {
    if (_historyCache.has(accountId)) {
      setHistory(_historyCache.get(accountId));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getAccountScrapeHistory(accountId);
      _historyCache.set(accountId, data);
      setHistory(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  function handleMouseEnter() {
    timerRef.current = setTimeout(() => {
      setOpen(true);
      fetchHistory();
    }, 300);
  }

  function handleMouseLeave() {
    clearTimeout(timerRef.current);
    setOpen(false);
  }

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return (
    <div className="relative inline-flex" onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
      <span
        ref={anchorRef}
        className="inline-flex items-center gap-[5px] text-[10px] font-bold rounded-full px-[8px] py-[3px] whitespace-nowrap cursor-default select-none"
        style={{ background: `${cfg.color}18`, color: cfg.color }}
      >
        <i className={`fa ${cfg.icon} text-[9px]`}/>
        {cfg.label}
      </span>

      {open && (
        <TooltipPortal
          anchorRef={anchorRef}
          history={history}
          loading={loading}
          error={error}
        />
      )}
    </div>
  );
}
