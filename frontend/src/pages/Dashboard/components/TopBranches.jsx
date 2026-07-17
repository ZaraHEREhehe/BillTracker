import { useState, useEffect } from 'react';
import { getTopExposure } from '../../../api/dashboard';
import { fmtRs } from '../utils';

/**
 * "Top Branches by Outstanding" — the branches carrying the most unpaid +
 * overdue money (current_expense + arrears on UNPAID/OVERDUE bills). This is
 * the "where's the risk concentrated" view a manager checks often; clicking a
 * branch filters the bills table to it.
 */
export default function TopBranches({ areaIds, regionIds, refreshKey, onBranchClick }) {
  const [rows,    setRows]    = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getTopExposure([...areaIds], [...regionIds], 6)
      .then(d => { if (!cancelled) setRows(d); })
      .catch(() => { if (!cancelled) setRows([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [areaIds, regionIds, refreshKey]);

  const maxOut = Math.max(1, ...rows.map(r => Number(r.total_expense) + Number(r.total_arrears)));

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-[6px] mb-[10px] flex-shrink-0">
        <i className="fa fa-building text-[11px]" style={{ color: '#764ba2' }}/>
        <span className="text-[11px] font-bold text-brand-text tracking-[0.2px]">Top Branches</span>
        <span className="text-[9px] text-brand-textFaint">by outstanding</span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto -mr-[4px] pr-[4px]">
        {loading && (
          <div className="flex flex-col gap-[7px]">
            {[...Array(5)].map((_, i) => <div key={i} className="h-[42px] rounded-[10px] bg-brand-shell animate-pulse"/>)}
          </div>
        )}

        {!loading && rows.length === 0 && (
          <p className="text-[10px] text-brand-textFaint py-2">No outstanding bills.</p>
        )}

        {!loading && rows.map((r, i) => {
          const outstanding = Number(r.total_expense) + Number(r.total_arrears);
          const pct = Math.round((outstanding / maxOut) * 100);
          return (
            <button
              key={r.branch_id}
              onClick={() => onBranchClick?.(r.branch_name)}
              className="w-full text-left rounded-[10px] px-[9px] py-[7px] mb-[6px] hover:bg-[rgba(102,126,234,.05)] transition-colors group"
            >
              <div className="flex items-center gap-[8px]">
                <span className="w-[18px] h-[18px] rounded-[6px] flex items-center justify-center text-[9px] font-extrabold text-white flex-shrink-0"
                      style={{ background: 'linear-gradient(135deg,#667eea,#764ba2)' }}>
                  {i + 1}
                </span>
                <span className="flex-1 min-w-0 text-[10px] font-semibold text-brand-text truncate group-hover:text-brand-blueDeep transition-colors">
                  {r.branch_name}
                </span>
                <span className="text-[10px] font-bold text-brand-text tabular-nums flex-shrink-0">{fmtRs(outstanding)}</span>
              </div>
              <div className="flex items-center gap-[7px] mt-[5px] pl-[26px]">
                <div className="flex-1 h-[4px] rounded-full bg-brand-shell overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'linear-gradient(90deg,#667eea,#764ba2)' }}/>
                </div>
                {r.overdue_count > 0 && (
                  <span className="text-[8px] font-bold text-brand-bad flex-shrink-0 whitespace-nowrap">
                    {r.overdue_count} overdue
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
