import { fmtRs, daysUntil } from '../utils';

export default function UpcomingDues({ dues, loading }) {
  return (
    <div>
      <div className="flex justify-between items-center mb-[11px]">
        <span className="text-[12px] font-bold text-brand-text tracking-[0.2px]">
          <i className="fa fa-calendar-alt mr-[5px]" style={{ color: '#e07b00' }}/>
          Upcoming Dues
        </span>
        <span className="text-[10px] text-brand-blueDeep cursor-pointer hover:underline">View All</span>
      </div>

      {loading && (
        <div className="flex flex-col gap-[7px]">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-[58px] rounded-[12px] bg-brand-shell animate-pulse"/>
          ))}
        </div>
      )}

      {!loading && dues.length === 0 && (
        <p className="text-[11px] text-brand-textFaint py-2">No upcoming dues.</p>
      )}

      {!loading && dues.map(due => {
        const days      = daysUntil(due.due_date);
        const isOverdue = days < 0;
        const urgency   = (isOverdue || days <= 1) ? 'urgent' : days <= 3 ? 'warn' : 'safe';

        const dayBoxCls = {
          urgent: 'bg-[rgba(196,43,43,.1)] text-[#c42b2b]',
          warn:   'bg-[rgba(224,123,0,.1)]  text-[#e07b00]',
          safe:   'bg-[rgba(102,126,234,.08)] text-brand-blueDeep',
        }[urgency];

        return (
          <div
            key={due.bill_id}
            className="bg-brand-bg border border-brand-border rounded-[12px] px-[11px] py-[9px] mb-[7px] flex items-center gap-[10px]"
          >
            <div className={`min-w-[40px] h-[40px] rounded-[10px] flex flex-col items-center justify-center flex-shrink-0 ${dayBoxCls}`}>
              {isOverdue ? (
                <>
                  <i className="fa fa-exclamation text-[13px] leading-none"/>
                  <span className="text-[7px] uppercase tracking-[0.5px] opacity-80 mt-[2px]">overdue</span>
                </>
              ) : (
                <>
                  <span className="text-[14px] font-extrabold leading-none">{days}</span>
                  <span className="text-[8px] uppercase tracking-[1px] opacity-70">{days === 1 ? 'day' : 'days'}</span>
                </>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-semibold text-brand-text truncate">
                {due.branch_name} · {due.provider_name}
              </div>
              <div className="text-[10px] text-brand-textFaint mt-[1px] truncate">
                {due.consumer_no} · {formatMonth(due.due_date)}
              </div>
            </div>

            <div className="text-[11px] font-bold text-brand-blueDeep flex-shrink-0 tabular-nums">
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
