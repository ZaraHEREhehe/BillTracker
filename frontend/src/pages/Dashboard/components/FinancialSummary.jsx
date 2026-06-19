import { fmtRs, fmtUnits } from '../utils';

/**
 * Right-panel "Financial Summary" widget.
 * Receives `summary` from GET /dashboard/summary.
 */
export default function FinancialSummary({ summary, loading }) {
  const rows = summary
    ? [
        { icon: 'fa-bolt',               iconColor: '#e07b00', label: 'Current Expense',  value: fmtRs(summary.total_current_expense), cls: 'highlight' },
        { icon: 'fa-percent',            iconColor: '#667eea', label: 'GST (17%)',         value: fmtRs(summary.total_gst) },
        { icon: 'fa-landmark',           iconColor: '#667eea', label: 'Income Tax',        value: fmtRs(summary.total_tax) },
        { icon: 'fa-exclamation-circle', iconColor: '#c42b2b', label: 'Arrears',           value: fmtRs(summary.total_arrears), cls: 'danger' },
        { icon: 'fa-tachometer-alt',     iconColor: '#6b7280', label: 'Units Consumed',    value: `${fmtUnits(summary.total_units)} kWh` },
      ]
    : [];

  const total = summary
    ? Number(summary.total_current_expense) + Number(summary.total_arrears)
    : 0;

  return (
    <div>
      <SectionTitle icon="fa-receipt" iconColor="#667eea" title="Financial Summary"/>

      {loading && <TableSkeleton/>}

      {!loading && !summary && (
        <p className="text-[11px] text-brand-textFaint py-2">No data available.</p>
      )}

      {!loading && summary && (
        <table className="w-full border-collapse">
          <tbody>
            {rows.map(({ icon, iconColor, label, value, cls }) => (
              <tr key={label} className="border-b border-brand-shell last:border-b-0">
                <td className="py-[7px] px-[4px] text-[11px]">
                  <div className="flex items-center gap-[6px] text-brand-textDim font-medium">
                    <i className={`fa ${icon} text-[10px] w-[13px] text-center`} style={{ color: iconColor }}/>
                    {label}
                  </div>
                </td>
                <td className={`py-[7px] px-[4px] text-right text-[11px] font-bold tabular-nums ${
                  cls === 'highlight' ? 'text-brand-blueDeep' :
                  cls === 'danger'    ? 'text-brand-bad'      : 'text-brand-text'
                }`}>
                  {value}
                </td>
              </tr>
            ))}

            {/* Divider */}
            <tr><td colSpan={2}><div className="h-px bg-brand-shell my-[3px]"/></td></tr>

            {/* Total */}
            <tr>
              <td className="pt-[9px] px-[4px] text-[12px] font-bold text-brand-text">
                <div className="flex items-center gap-[6px]">
                  <i className="fa fa-file-invoice-dollar text-[10px] w-[13px] text-center" style={{ color: '#667eea' }}/>
                  Total Bill
                </div>
              </td>
              <td className="pt-[9px] px-[4px] text-right text-[14px] font-bold text-brand-blueDeep tabular-nums">
                {fmtRs(total)}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}

function SectionTitle({ icon, iconColor, title }) {
  return (
    <div className="flex justify-between items-center mb-[11px]">
      <span className="text-[12px] font-bold text-brand-text tracking-[0.2px]">
        <i className={`fa ${icon} mr-[5px]`} style={{ color: iconColor }}/>
        {title}
      </span>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="flex flex-col gap-[10px]">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="flex justify-between">
          <div className="h-[10px] w-28 bg-brand-shell rounded animate-pulse"/>
          <div className="h-[10px] w-20 bg-brand-shell rounded animate-pulse"/>
        </div>
      ))}
    </div>
  );
}
