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
    label:     'Overdue Bills',
    icon:      'fa-exclamation-triangle',
    iconColor: '#ffd166',
  },
  unpaid: {
    gradient:  'linear-gradient(145deg,#7c3aed 0%,#764ba2 100%)',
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
        'rounded-[28px] p-[20px] flex flex-col relative overflow-hidden',
        'transition-[transform,box-shadow] duration-200',
        onClick
          ? 'cursor-pointer hover:-translate-y-[4px] hover:shadow-[0_10px_28px_rgba(0,0,0,.18)]'
          : 'cursor-default hover:-translate-y-[3px] hover:shadow-[0_8px_24px_rgba(0,0,0,.14)]',
      ].join(' ')}
    >
      {/* Decorative circle */}
      <div className="absolute -bottom-[28px] -right-[28px] w-[110px] h-[110px] rounded-full bg-white/[0.06] pointer-events-none"/>

      {/* Top row: icon, card heading, and share-of-total */}
      <div className="grid grid-cols-[40px_1fr_40px] items-center">
        <div className="w-[40px] h-[40px] rounded-[13px] flex items-center justify-center text-[16px] bg-white/[0.18]">
          <i className={`fa ${v.icon}`} style={{ color: v.iconColor }}/>
        </div>
        <div className="text-center text-[17px] font-extrabold text-white tracking-[0.2px] whitespace-nowrap">
          {v.label}
        </div>
        {!loading && (
          <span className="w-[40px] h-[40px] rounded-[13px] bg-white/[0.18] text-white tabular-nums flex flex-col items-center justify-center leading-none">
            <span className="text-[15px] font-extrabold">{pct.toFixed(0)}%</span>
          </span>
        )}
      </div>

      {/* Centered heading + hero count — flex-1 centers it evenly between the top
          row and the divider (space above and below, never touching the line) */}
      <div className="flex-1 flex flex-col items-center justify-center text-center">
        {loading
          ? <div className="h-10 w-20 bg-white/20 rounded animate-pulse"/>
          : <div className="text-[40px] font-extrabold text-white tracking-[-1px] leading-none">{count}</div>
        }
      </div>

      {/* Footer: divider + two labelled stats — pb lifts it off the card bottom */}
      <div className="pb-[4px]">
        <div className="h-px bg-white/15 mb-[10px]"/>
        <div className="flex items-center gap-[10px]">
          <FooterStat
            icon="fa-bolt" iconColor="#ffd166"
            value={loading ? null : `${units} kWh`} label="Units Consumed"
          />
          <FooterStat
            icon="fa-coins" iconColor="#a8d8ff"
            value={loading ? null : amount} label="Outstanding Amount"
          />
        </div>
      </div>
    </div>
  );
}

function FooterStat({ icon, iconColor, value, label }) {
  return (
    <div className="flex items-center gap-[7px] flex-1 min-w-0">
      <div className="w-[26px] h-[26px] rounded-[8px] bg-white/[0.16] flex items-center justify-center flex-shrink-0">
        <i className={`fa ${icon} text-[11px]`} style={{ color: iconColor }}/>
      </div>
      <div className="min-w-0">
        {value == null
          ? <div className="h-[11px] w-[46px] bg-white/20 rounded animate-pulse"/>
          : <div className="text-[11px] font-bold text-white leading-tight truncate">{value}</div>
        }
        <div className="text-[8px] text-white/60 leading-tight mt-[1px]">{label}</div>
      </div>
    </div>
  );
}
11
