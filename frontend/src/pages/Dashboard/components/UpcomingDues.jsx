import { fmtRs, daysUntil } from '../utils';

/**
 * "Bills Due This Week" — unpaid bills falling due within the next 7 days.
 * Overdue bills are deliberately excluded (the caller filters them out): this
 * panel answers "what must I pay next", while anything already past due is the
 * Overdue KPI card's job.
 */
export default function UpcomingDues({ dues, loading, onViewAll, onBillClick }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-[11px]">
        <span className="text-[11px] font-bold text-brand-text tracking-[0.2px]">
          <i className="fa fa-calendar-alt mr-[5px]" style={{ color: '#e07b00' }}/>
          Bills Due This Week
        </span>
        <button
          onClick={onViewAll}
          className="text-[9px] text-brand-blueDeep hover:underline"
        >
          View All
        </button>
      </div>

      {loading && (
        <div className="flex flex-col gap-[7px]">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-[58px] rounded-[12px] bg-brand-shell animate-pulse"/>
          ))}
        </div>
      )}

      {!loading && dues.length === 0 && (
        <p className="text-[10px] text-brand-textFaint py-2">No bills due in the next 7 days.</p>
      )}

      {!loading && dues.map(due => {
        const days      = daysUntil(due.due_date);
        const isOverdue = days < 0;
        const absDays   = Math.abs(days);
        const urgency   = (isOverdue || days <= 1) ? 'urgent' : days <= 3 ? 'warn' : 'safe';

        const dayBoxCls = {
          urgent: 'bg-[rgba(196,43,43,.1)] text-[#c42b2b]',
          warn:   'bg-[rgba(224,123,0,.1)]  text-[#e07b00]',
          safe:   'bg-[rgba(102,126,234,.08)] text-brand-blueDeep',
        }[urgency];

        // Shrink font for 3-digit counts so they fit the 40px box
        const numCls = absDays >= 100 ? 'text-[9px]' : 'text-[13px]';

        return (
          <div
            key={due.bill_id}
            onClick={() => onBillClick(due.bill_id)}
            className="bg-brand-bg border border-brand-border rounded-[12px] px-[11px] py-[9px] mb-[7px] flex items-center gap-[10px] cursor-pointer hover:border-brand-blueDeep/40 hover:bg-[rgba(102,126,234,.03)] transition-colors"
          >
            <div className={`min-w-[40px] h-[40px] rounded-[10px] flex flex-col items-center justify-center flex-shrink-0 ${dayBoxCls}`}>
              {isOverdue ? (
                <>
                  <span className={`${numCls} font-extrabold leading-none`}>{absDays}</span>
                  <span className="text-[7px] uppercase tracking-[0.5px] opacity-80 mt-[2px]">ago</span>
                </>
              ) : (
                <>
                  <span className={`${numCls} font-extrabold leading-none`}>{days}</span>
                  <span className="text-[8px] uppercase tracking-[1px] opacity-70">{days === 1 ? 'day' : 'days'}</span>
                </>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-[10px] font-semibold text-brand-text truncate">
                {due.branch_name} · {due.provider_name}
              </div>
              <div className="text-[9px] text-brand-textFaint mt-[1px] truncate">
                {due.consumer_no} · {formatMonth(due.due_date)}
              </div>
            </div>

            <div className="text-[10px] font-bold text-brand-blueDeep flex-shrink-0 tabular-nums">
              {fmtRs(due.amount_payable)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function formatMonth(dueDateStr) {
  if (!dueDateStr) return '';
  const [y, m] = dueDateStr.slice(0, 10).split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}
