/**
 * The gradient "Overdue / Unpaid" feature cards.
 *
 * Props:
 *   variant  'overdue' | 'unpaid'
 *   count    number of bills
 *   units    units consumed (formatted string)
 *   amount   amount string e.g. "Rs.6.2M"
 *   pct      0-100 progress bar fill
 *   loading  bool
 *   onClick  optional — pass to make the card clickable (e.g. navigate to /bills?status=X)
 */

const VARIANTS = {
  overdue: {
    gradient:  'linear-gradient(135deg,#667eea 0%,#764ba2 100%)',
    badge:     'Urgent',
    label:     'Overdue Bills',
    icon:      'fa-exclamation-triangle',
    iconColor: '#ffd166',
  },
  unpaid: {
    gradient:  'linear-gradient(145deg,#7c3aed 0%,#764ba2 100%)',
    badge:     'Pending',
    label:     'Unpaid Bills',
    icon:      'fa-clock',
    iconColor: '#a8d8ff',
  },
};

export default function MetricCard({ variant, count, units, amount, pct = 0, loading, onClick, style }) {
  const v = VARIANTS[variant];

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      style={{ background: v.gradient, ...(style ?? {}) }}
      className={[
        'flex-1 rounded-[20px] p-[18px] flex flex-col justify-between relative overflow-hidden',
        'transition-[transform,box-shadow] duration-200',
        onClick
          ? 'cursor-pointer hover:-translate-y-[4px] hover:shadow-[0_10px_28px_rgba(0,0,0,.18)]'
          : 'cursor-default hover:-translate-y-[3px] hover:shadow-[0_8px_24px_rgba(0,0,0,.14)]',
      ].join(' ')}
    >
      {/* Decorative circle */}
      <div className="absolute -bottom-[28px] -right-[28px] w-[110px] h-[110px] rounded-full bg-white/[0.06] pointer-events-none"/>

      <div className="flex items-center justify-between">
        <div className="w-[40px] h-[40px] rounded-[13px] flex items-center justify-center text-[16px] bg-white/[0.18]">
          <i className={`fa ${v.icon}`} style={{ color: v.iconColor }}/>
        </div>
        <span className="text-[9px] font-bold tracking-[1px] uppercase px-[9px] py-[4px] rounded-[20px] bg-white/[0.18] text-white/90">
          {v.badge}
        </span>
      </div>

      <div className="mt-2">
        <div className="text-[12px] text-white/70 font-medium">{v.label}</div>
        {loading
          ? <div className="h-7 w-16 bg-white/20 rounded animate-pulse mt-1"/>
          : <div className="text-[28px] font-extrabold text-white tracking-[-1px] leading-none mt-1">{count}</div>
        }
        {loading
          ? <div className="h-3 w-32 bg-white/15 rounded animate-pulse mt-1"/>
          : <div className="text-[10px] text-white/55 mt-[3px]">
              Units: <b>{units}</b> kWh · {amount}
            </div>
        }
      </div>

      <div className="h-[4px] bg-white/20 rounded-[2px] mt-[10px]">
        <div className="h-full rounded-[2px] bg-white/75 transition-[width] duration-500" style={{ width: `${pct}%` }}/>
      </div>

      {/* Clickable hint arrow */}
      {onClick && (
        <div className="absolute bottom-[14px] right-[14px] text-white/40 text-[11px] pointer-events-none">
          <i className="fa fa-chevron-right"/>
        </div>
      )}
    </div>
  );
}
