import { useState, useEffect } from 'react';
import { getTopExposure } from '../../../api/dashboard';

function fmtRsCompact(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `Rs.${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)     return `Rs.${(v / 1_000).toFixed(0)}K`;
  return `Rs.${v.toFixed(0)}`;
}

// Cycles through the same gradient family as the Overdue/Unpaid MetricCards
const GRADIENTS = [
  'linear-gradient(135deg,#667eea 0%,#764ba2 100%)',
  'linear-gradient(145deg,#7c3aed 0%,#764ba2 100%)',
  'linear-gradient(135deg,#764ba2 0%,#667eea 100%)',
];

function SkeletonCard() {
  return (
    <div className="flex-1 min-w-0 bg-brand-card rounded-[32px] border border-brand-border py-[14px] px-[20px] flex flex-col gap-[11px]">
      <div className="flex flex-col items-center gap-[7px]">
        <div className="w-[46px] h-[46px] rounded-[14px] bg-brand-shell animate-pulse"/>
        <div className="h-[14px] w-3/5 bg-brand-shell animate-pulse rounded"/>
        <div className="h-[10px] w-2/5 bg-brand-shell animate-pulse rounded"/>
      </div>
      <div className="h-px bg-brand-shell"/>
      <div className="flex flex-col gap-[9px]">
        <div className="h-[13px] w-full bg-brand-shell animate-pulse rounded"/>
        <div className="h-[13px] w-full bg-brand-shell animate-pulse rounded"/>
      </div>
    </div>
  );
}

function BranchCard({ item, index, onClick }) {
  const gradient = GRADIENTS[index % GRADIENTS.length];
  const hasOverdue = item.overdue_count > 0;

  return (
    <div
      onClick={onClick}
      className="flex-1 min-w-0 bg-brand-card rounded-[32px] border border-brand-border py-[14px] px-[20px] flex flex-col gap-[11px] cursor-pointer select-none transition-[transform,box-shadow] duration-200 hover:-translate-y-[3px] hover:shadow-[0_8px_24px_rgba(0,0,0,.1)] hover:border-[rgba(102,126,234,.25)]"
    >
      {/* Header: centered building icon + name + overdue status */}
      <div className="flex flex-col items-center text-center gap-[7px]">
        <div
          className="w-[46px] h-[46px] rounded-[14px] flex items-center justify-center text-[18px] text-white flex-shrink-0"
          style={{ background: gradient, boxShadow: '0 6px 16px rgba(102,126,234,.32)' }}
        >
          <i className="fa fa-building"/>
        </div>
        <div className="min-w-0 w-full">
          <div className="text-[15px] font-extrabold text-brand-text leading-snug truncate">
            {item.branch_name}
          </div>
          <div className="text-[10px] font-semibold mt-[2px]">
            {hasOverdue ? (
              <span className="text-brand-bad">{item.overdue_count} bill{item.overdue_count !== 1 ? 's' : ''} overdue</span>
            ) : (
              <span className="text-brand-good">No overdue bills</span>
            )}
          </div>
        </div>
      </div>

      <div className="h-px bg-brand-shell"/>

      {/* Metric rows */}
      <div className="flex flex-col gap-[9px]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-brand-textFaint font-medium">Current Expense</span>
          <span className="text-[14px] font-extrabold text-brand-text tabular-nums">{fmtRsCompact(item.total_expense)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-brand-textFaint font-medium">Arrears</span>
          <span
            className="text-[14px] font-extrabold tabular-nums"
            style={{ color: Number(item.total_arrears) > 0 ? '#DE4B45' : '#9ca3af' }}
          >
            {fmtRsCompact(item.total_arrears)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Top 3 branches by financial exposure (current_expense + arrears),
 * rendered as card-style widgets. Replaces the grouped bar chart.
 * Same backend endpoint as TopExposureChart — just limit=3, different presentation.
 * Click a card → navigate to /branches/{branch_id}.
 */
export default function BranchExposureCards({ areaIds, regionIds, onBranchClick }) {
  const [data,    setData]    = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    getTopExposure([...areaIds], [...regionIds], 3)
      .then(rows => { if (!cancelled) { setData(rows); setLoading(false); } })
      .catch(e  => { if (!cancelled) { setError(e.message); setLoading(false); } });

    return () => { cancelled = true; };
  }, [areaIds, regionIds]);

  return (
    <div className="flex flex-col gap-[14px] flex-shrink-0">
      {/* Section label */}
      <div className="flex items-center flex-shrink-0">
        <span className="text-[11px] font-bold text-brand-text">Top Branches by Exposure</span>
      </div>

      {/* Cards row */}
      <div className="flex gap-[18px] px-2">
        {error && !loading && (
          <div className="flex-1 text-[10px] text-brand-bad flex items-center justify-center py-4">
            {error}
          </div>
        )}

        {loading && !error && (
          <>
            <SkeletonCard/>
            <SkeletonCard/>
            <SkeletonCard/>
          </>
        )}

        {!loading && !error && data.length === 0 && (
          <div className="flex-1 text-[10px] text-brand-textFaint flex items-center justify-center py-4">
            No exposure data for this selection
          </div>
        )}

        {!loading && !error && data.map((item, i) => (
          <BranchCard
            key={item.branch_id}
            item={item}
            index={i}
            onClick={() => onBranchClick(item.branch_id)}
          />
        ))}

        {/* Pad with ghost cards so the row always looks like 3 slots */}
        {!loading && !error && data.length > 0 && data.length < 3 &&
          Array.from({ length: 3 - data.length }).map((_, i) => (
            <div key={`ghost-${i}`} className="flex-1 min-w-0"/>
          ))
        }
      </div>
    </div>
  );
}
