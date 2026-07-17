/**
 * A single dashboard KPI card — the purple gradient look from the original
 * overdue / unpaid cards, reused across all four so the set complements the
 * app theme. Clicking a card filters the bills table below, so the card
 * headline and the table stay in sync.
 *
 * Props:
 *   tone     'danger' | 'warn' | 'info' | 'success'  — gradient + icon accent
 *   icon     Font-Awesome class, e.g. 'fa-exclamation-triangle'
 *   label    short heading, e.g. 'Overdue'
 *   value    hero string, e.g. 'Rs.6.20M'  (or a % when `pct` is set)
 *   sub      supporting line, e.g. '12 bills · pay now'
 *   pct      0-100 — when provided, renders a progress bar
 *   active   bool — the table is currently filtered by this card
 *   loading  bool
 *   onClick  filters the table to this card's slice
 */

const GRAD_A = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)'; // the old "overdue" gradient
const GRAD_B = 'linear-gradient(145deg,#7c3aed 0%,#764ba2 100%)'; // the old "unpaid"  gradient

const TONES = {
  danger:  { gradient: GRAD_A, iconColor: '#ffd166' },
  warn:    { gradient: GRAD_B, iconColor: '#ffe0a8' },
  info:    { gradient: GRAD_A, iconColor: '#a8d8ff' },
  success: { gradient: GRAD_B, iconColor: '#a8f0c6' },
};

export default function KpiCard({ tone = 'info', icon, label, value, sub, pct, active, loading, onClick }) {
  const t = TONES[tone] ?? TONES.info;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`${label}: ${loading ? 'loading' : value}${sub ? `, ${sub}` : ''}. Filter bills by ${label}.`}
      className={[
        'group relative overflow-hidden text-left w-full rounded-[18px] p-[16px] flex flex-col gap-[9px] text-white',
        'transition-[transform,box-shadow] duration-200 cursor-pointer',
        'hover:-translate-y-[3px]',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-brand-shell',
      ].join(' ')}
      style={{
        background: t.gradient,
        boxShadow: active
          ? '0 0 0 2px rgba(255,255,255,.9), 0 12px 26px rgba(118,75,162,.40)'
          : '0 6px 18px rgba(118,75,162,.22)',
      }}
    >
      {/* Decorative circle */}
      <div className="absolute -bottom-[26px] -right-[24px] w-[100px] h-[100px] rounded-full bg-white/[0.07] pointer-events-none" aria-hidden="true"/>

      {/* Header: icon chip + label + active dot */}
      <div className="flex items-center gap-[9px] relative">
        <span className="w-[30px] h-[30px] rounded-[10px] flex items-center justify-center flex-shrink-0 bg-white/[0.18]">
          <i className={`fa ${icon} text-[13px]`} style={{ color: t.iconColor }}/>
        </span>
        <span className="text-[11px] font-bold uppercase tracking-[0.5px] leading-tight text-white/90">
          {label}
        </span>
        {active && <span className="ml-auto w-[7px] h-[7px] rounded-full bg-white flex-shrink-0" aria-hidden="true"/>}
      </div>

      {/* Hero value */}
      {loading
        ? <div className="h-[26px] w-[90px] rounded animate-pulse bg-white/25"/>
        : <div className="text-[26px] font-extrabold tracking-[-0.6px] leading-none text-white relative">{value}</div>
      }

      {/* Progress bar (rate cards) or a sub line */}
      {pct != null ? (
        <div className="flex flex-col gap-[6px] relative">
          <div className="h-[6px] rounded-full overflow-hidden bg-white/25">
            <div className="h-full rounded-full bg-white transition-[width] duration-500"
                 style={{ width: `${loading ? 0 : Math.min(100, Math.max(0, pct))}%` }}/>
          </div>
          {sub && <div className="text-[10px] font-semibold text-white/75">{sub}</div>}
        </div>
      ) : (
        sub && (
          <div className="text-[11px] font-semibold text-white/75 relative">
            {loading ? <span className="inline-block h-[10px] w-[70px] rounded animate-pulse align-middle bg-white/25"/> : sub}
          </div>
        )
      )}
    </button>
  );
}
