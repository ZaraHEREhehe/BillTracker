import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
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
    <div className="flex-1 bg-brand-card rounded-[42px] border border-brand-border p-[16px] flex flex-col gap-3 min-w-0">
      <div className="flex items-start justify-between">
        <div className="w-[40px] h-[40px] rounded-full bg-brand-shell animate-pulse"/>
        <div className="w-[14px] h-[4px] bg-brand-shell animate-pulse rounded"/>
      </div>
      <div className="h-[14px] w-3/4 bg-brand-shell animate-pulse rounded"/>
      <div className="h-[10px] w-1/2 bg-brand-shell animate-pulse rounded"/>
      <div className="flex flex-col gap-[6px] mt-1">
        <div className="h-[10px] w-full bg-brand-shell animate-pulse rounded"/>
        <div className="h-[10px] w-full bg-brand-shell animate-pulse rounded"/>
      </div>
    </div>
  );
}

function BranchCard({ item, index, onClick }) {
  const gradient = GRADIENTS[index % GRADIENTS.length];
  const initial  = item.branch_name.charAt(0).toUpperCase();
  const hasOverdue = item.overdue_count > 0;

  return (
    <div
      onClick={onClick}
      className="flex-1 bg-brand-card rounded-[42px] border border-brand-border p-[16px] flex flex-col gap-[10px] min-w-0 cursor-pointer select-none transition-[transform,box-shadow] duration-200 hover:-translate-y-[3px] hover:shadow-[0_8px_24px_rgba(0,0,0,.1)] hover:border-[rgba(102,126,234,.25)]"
    >
      {/* Header: avatar + ellipsis */}
      <div className="flex items-start justify-between">
        <div
          className="w-[40px] h-[40px] rounded-full flex items-center justify-center text-[14px] font-bold text-white flex-shrink-0"
          style={{ background: gradient, boxShadow: '0 4px 10px rgba(102,126,234,.3)' }}
        >
          {initial}
        </div>
        <div className="text-brand-textFaint text-[14px] hover:text-brand-textDim leading-none pt-[2px]">
          <i className="fa fa-ellipsis-h"/>
        </div>
      </div>

      {/* Branch name */}
      <div>
        <div className="text-[13px] font-extrabold text-brand-text leading-snug truncate">
          {item.branch_name}
        </div>
        <div className="text-[10px] text-brand-textFaint mt-[2px]">
          {hasOverdue ? (
            <span className="text-brand-bad font-semibold">{item.overdue_count} bill{item.overdue_count !== 1 ? 's' : ''} overdue</span>
          ) : (
            <span className="text-brand-good font-semibold">No overdue bills</span>
          )}
        </div>
      </div>

      {/* Metric rows */}
      <div className="flex flex-col gap-[6px]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-brand-textFaint">Current Expense</span>
          <span className="text-[11px] font-bold text-brand-text">{fmtRsCompact(item.total_expense)}</span>
        </div>
        <div className="h-px bg-brand-shell"/>
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-brand-textFaint">Arrears</span>
          <span
            className="text-[11px] font-bold"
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
export default function BranchExposureCards({ areaIds, regionIds }) {
  const navigate = useNavigate();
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
      <div className="flex items-center justify-between flex-shrink-0">
        <span className="text-[12px] font-bold text-brand-text">Top Branches by Exposure</span>
        <span className="text-[10px] text-brand-textFaint">Unpaid + overdue · click to open</span>
      </div>

      {/* Cards row */}
      <div className="flex gap-[28px] px-2">
        {error && !loading && (
          <div className="flex-1 text-[11px] text-brand-bad flex items-center justify-center py-4">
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
          <div className="flex-1 text-[11px] text-brand-textFaint flex items-center justify-center py-4">
            No exposure data for this selection
          </div>
        )}

        {!loading && !error && data.map((item, i) => (
          <BranchCard
            key={item.branch_id}
            item={item}
            index={i}
            onClick={() => navigate(`/branches/${item.branch_id}`)}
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
