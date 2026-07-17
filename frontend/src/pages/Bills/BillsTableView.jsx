import { useState, useEffect } from 'react';
import { fmtAmount, fmtPeriod, fmtDate } from '../../utils/format';
import { daysUntil } from '../Dashboard/utils';
import MarkPaidModal from '../../components/MarkPaidModal';
import BulkMarkPaidModal from '../../components/BulkMarkPaidModal';
import Toast from '../../components/Toast';
import Pagination from '../../components/table/Pagination';
import useColumnOrder from '../../components/table/useColumnOrder';
import DraggableTableHead, { orderColumns } from '../../components/table/DraggableTableHead';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

const STATUS_CFG = {
  PAID:    { label: 'Paid',    bg: 'rgba(47,168,106,.12)',  color: '#2FA86A' },
  UNPAID:  { label: 'Unpaid',  bg: 'rgba(102,126,234,.12)', color: '#667eea' },
  OVERDUE: { label: 'Overdue', bg: 'rgba(222,75,69,.12)',   color: '#DE4B45' },
};

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] ?? { label: status ?? '—', bg: 'rgba(0,0,0,.06)', color: '#6b7280' };
  return (
    <span
      className="inline-flex items-center gap-[5px] text-[9px] font-bold rounded-full px-[9px] py-[3px] whitespace-nowrap"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      <span className="w-[5px] h-[5px] rounded-full flex-shrink-0 opacity-80" style={{ background: cfg.color }}/>
      {cfg.label}
    </span>
  );
}

function SkeletonRow() {
  const widths = [130, 80, 90, 100, 90, 80, 72, 95, 88, 60, 55];
  return (
    <tr className="border-b border-brand-shell">
      <td className="px-3 py-[12px]"><div className="h-[14px] w-[14px] bg-brand-shell rounded animate-pulse"/></td>
      <td className="px-4 py-[12px]">
        <div className="h-[12px] w-[130px] bg-brand-shell rounded animate-pulse mb-[5px]"/>
        <div className="h-[10px] w-[85px] bg-brand-shell rounded animate-pulse"/>
      </td>
      {widths.slice(1).map((w, i) => (
        <td key={i} className="px-4 py-[12px]"><div className="h-[12px] bg-brand-shell rounded animate-pulse" style={{ width: w }}/></td>
      ))}
    </tr>
  );
}

/**
 * The bills table itself: header (title + count + column reset), the sortable /
 * reorderable table, pagination, row + bulk mark-paid, and toasts. Driven by the
 * shared useBillFilters() bundle passed as `f`.
 */
export default function BillsTableView({ f, title, onOpenBill, onDataChange }) {
  const { bills, total, loading, error, sort, handleSort, filters, setFilters, hasActiveFilters,
          clearFilters, refetch, markPaidLocal, markManyPaidLocal } = f;

  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkModal,   setBulkModal]   = useState(false);
  const [modal,       setModal]       = useState(null);
  const [toast,       setToast]       = useState(null);

  // Clear selection whenever the loaded rows change (filter / page change).
  const billIdsKey = bills.map(b => b.bill_id).join(',');
  useEffect(() => { setSelectedIds(new Set()); }, [billIdsKey]);

  function handleTablePaidSuccess(billId) {
    markPaidLocal(billId);
    setModal(null);
    setToast('Bill successfully marked as Paid');
    onDataChange?.();
  }

  function handleBulkPaidSuccess({ succeeded, already_paid, failed }) {
    markManyPaidLocal(succeeded);
    setSelectedIds(new Set());
    setBulkModal(false);
    const parts = [];
    if (succeeded.length)   parts.push(`${succeeded.length} bill${succeeded.length !== 1 ? 's' : ''} marked as Paid`);
    if (already_paid.length) parts.push(`${already_paid.length} already Paid`);
    if (failed.length)      parts.push(`${failed.length} failed`);
    setToast(parts.join(' · '));
    onDataChange?.();
  }

  const selectableBills = bills.filter(b => b.current_status !== 'PAID');
  const allSelected  = selectableBills.length > 0 && selectableBills.every(b => selectedIds.has(b.bill_id));
  const someSelected = selectableBills.some(b => selectedIds.has(b.bill_id));

  const columns = [
    {
      id: 'select', label: (
        <input
          type="checkbox"
          checked={allSelected}
          ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
          onChange={() => setSelectedIds(allSelected ? new Set() : new Set(selectableBills.map(b => b.bill_id)))}
          className="w-[14px] h-[14px] rounded cursor-pointer accent-[#667eea]"
        />
      ), sortable: false, width: 36,
      render: (bill) => bill.current_status !== 'PAID' && (
        <input
          type="checkbox"
          checked={selectedIds.has(bill.bill_id)}
          onChange={() => setSelectedIds(prev => {
            const next = new Set(prev);
            next.has(bill.bill_id) ? next.delete(bill.bill_id) : next.add(bill.bill_id);
            return next;
          })}
          className="w-[14px] h-[14px] rounded cursor-pointer accent-[#667eea]"
        />
      ),
      tdClassName: 'px-3 py-[11px]',
    },
    {
      id: 'branch_name', label: 'Branch', sortKey: 'branch_name', sortable: true, width: 190,
      render: (bill) => (
        <>
          <div className="text-[11px] font-semibold text-brand-text group-hover:text-brand-blueDeep transition-colors leading-tight truncate max-w-[160px]">
            {bill.branch_name}
          </div>
          <div className="text-[9px] text-brand-textFaint mt-[2px]">
            {bill.branch_code} · {fmtPeriod(bill.billing_year, bill.billing_month)}
          </div>
        </>
      ),
    },
    { id: 'provider_name', label: 'Utility Provider', sortable: false, width: 130,
      render: (bill) => <span className="text-[10px] text-brand-textDim whitespace-nowrap">{bill.provider_name}</span> },
    { id: 'consumer_no', label: 'Consumer No.', sortable: false, width: 115,
      render: (bill) => <span className="text-[10px] font-mono text-brand-text">{bill.consumer_no}</span> },
    {
      id: 'due_date', label: 'Due Date', sortKey: 'due_date', sortable: true, width: 100,
      render: (bill) => {
        const d = daysUntil(bill.due_date);
        const overdue = bill.current_status !== 'PAID' && d < 0;
        const soon    = bill.current_status !== 'PAID' && d >= 0 && d <= 7;
        return (
          <div className="whitespace-nowrap">
            <div className={`text-[10px] tabular-nums ${overdue ? 'text-brand-bad font-bold' : 'text-brand-text'}`}>
              {fmtDate(bill.due_date)}
            </div>
            {(overdue || soon) && (
              <div className={`text-[8px] font-semibold mt-[1px] ${overdue ? 'text-brand-bad' : 'text-[#D98A1F]'}`}>
                {overdue ? `${Math.abs(d)}d overdue` : d === 0 ? 'due today' : `in ${d}d`}
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: 'amount_payable', label: 'Total Bill', sortKey: 'amount_payable', sortable: true, align: 'right', width: 105,
      render: (bill) => <span className="text-[11px] font-bold text-brand-text font-mono tabular-nums">{fmtAmount(bill.amount_payable)}</span>,
      tdClassName: 'px-4 py-[11px] text-right',
    },
    { id: 'tax_amount', label: 'Tax', sortable: false, align: 'right', width: 90,
      render: (bill) => {
        // New bills carry a single tax_amount; fall back to GST + income tax for old rows.
        const tax = bill.tax_amount ?? (
          bill.gst_amount != null || bill.income_tax_amount != null
            ? Number(bill.gst_amount || 0) + Number(bill.income_tax_amount || 0)
            : null
        );
        return fmtAmount(tax);
      },
      tdClassName: 'px-4 py-[11px] text-right text-[10px] text-brand-textDim font-mono tabular-nums' },
    { id: 'arrears', label: 'Arrears', sortable: false, align: 'right', width: 80,
      render: (bill) => fmtAmount(bill.arrears), tdClassName: 'px-4 py-[11px] text-right text-[10px] text-brand-textDim font-mono tabular-nums' },
    {
      id: 'units_consumed', label: 'Units', sortable: false, align: 'right', width: 72,
      render: (bill) => bill.units_consumed != null
        ? Number(bill.units_consumed).toLocaleString('en-PK', { maximumFractionDigits: 0 }) : '—',
      tdClassName: 'px-4 py-[11px] text-right text-[10px] text-brand-textDim tabular-nums',
    },
    { id: 'current_expense', label: 'Curr. Exp.', sortable: false, align: 'right', width: 95,
      render: (bill) => fmtAmount(bill.current_expense), tdClassName: 'px-4 py-[11px] text-right text-[10px] text-brand-textDim font-mono tabular-nums' },
    { id: 'status', label: 'Status', sortKey: 'status', sortable: true, width: 88,
      render: (bill) => <StatusPill status={bill.current_status}/> },
    {
      id: 'action', label: 'Action', sortable: false, align: 'right', width: 100,
      render: (bill) => bill.current_status !== 'PAID' && (
        <button
          onClick={() => setModal(bill)}
          className="text-[9px] font-bold px-[10px] py-[5px] rounded-[8px] text-white hover:opacity-85 transition-opacity"
          style={{ background: GRADIENT }}
        >
          Mark Paid
        </button>
      ),
      tdClassName: 'px-4 py-[11px] text-right',
    },
  ];
  const [columnOrder, moveColumn, resetColumnOrder] = useColumnOrder('bills-table-columns', columns.map(c => c.id));

  return (
    <div>
      {error && (
        <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[10px] mb-3 flex items-center gap-2">
          <i className="fa fa-exclamation-circle"/>
          <span>{error}</span>
          <button className="underline ml-1" onClick={refetch}>Retry</button>
        </div>
      )}

      {/* Section header: title + live count + column reset */}
      <div className="flex items-center gap-[10px] mb-[12px]">
        {title && <div className="text-[16px] font-extrabold text-brand-text tracking-[-0.3px]">{title}</div>}
        {!loading && (
          <span className="text-[9px] font-bold text-white px-[9px] py-[3px] rounded-full" style={{ background: GRADIENT }}>
            {total.toLocaleString()}
          </span>
        )}
        <button
          onClick={resetColumnOrder}
          title="Restore default column order"
          className="ml-auto flex-shrink-0 w-[28px] h-[28px] rounded-[9px] flex items-center justify-center text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
        >
          <i className="fa fa-undo text-[10px]"/>
        </button>
      </div>

      {/* Table card */}
      <div className="bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ minWidth: 1080 }}>
            <DraggableTableHead columns={columns} order={columnOrder} onReorder={moveColumn} sort={sort} onSort={handleSort}/>
            <tbody>
              {loading ? (
                Array.from({ length: 8 }, (_, i) => <SkeletonRow key={i}/>)
              ) : bills.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="py-[52px] text-center">
                    <div className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mx-auto mb-3" style={{ background: 'rgba(102,126,234,.08)' }}>
                      <i className="fa fa-file-invoice-dollar text-[19px] text-brand-blueDeep"/>
                    </div>
                    <div className="text-[12px] font-semibold text-brand-text mb-[4px]">No bills match these filters</div>
                    <div className="text-[10px] text-brand-textFaint">Try adjusting or clearing the filter bar above</div>
                    {hasActiveFilters && (
                      <button onClick={clearFilters} className="mt-[10px] text-[10px] font-medium text-brand-blueDeep hover:underline">
                        Clear all filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : bills.map(bill => (
                <tr
                  key={bill.bill_id}
                  onClick={() => onOpenBill?.(bill.bill_id)}
                  className={`border-b border-brand-shell cursor-pointer transition-colors group ${selectedIds.has(bill.bill_id) ? 'bg-[rgba(102,126,234,.05)]' : 'hover:bg-[rgba(102,126,234,.025)]'}`}
                >
                  {orderColumns(columnOrder, columns).map(col => (
                    <td
                      key={col.id}
                      className={col.tdClassName ?? 'px-4 py-[11px]'}
                      onClick={col.id === 'select' || col.id === 'action' ? e => e.stopPropagation() : undefined}
                    >
                      {col.render(bill)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Pagination
          total={total}
          limit={filters.limit}
          offset={filters.offset}
          onChange={newOffset => setFilters(fl => ({ ...fl, offset: newOffset }))}
        />
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 px-5 py-3 rounded-[18px] shadow-[0_8px_32px_rgba(0,0,0,.22)] z-50"
             style={{ background: 'rgba(22,22,42,.96)', backdropFilter: 'blur(10px)' }}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-white px-[9px] py-[2px] rounded-full" style={{ background: GRADIENT }}>{selectedIds.size}</span>
            <span className="text-[11px] text-white/80">bill{selectedIds.size !== 1 ? 's' : ''} selected</span>
          </div>
          <div className="w-px h-[20px] bg-white/20"/>
          <button
            onClick={() => setBulkModal(true)}
            className="flex items-center gap-2 text-[11px] font-bold text-white px-4 py-[7px] rounded-[10px] transition-opacity hover:opacity-85"
            style={{ background: GRADIENT }}
          >
            <i className="fa fa-check-double text-[9px]"/>Mark as Paid
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-colors"
          >
            <i className="fa fa-times text-[10px]"/>
          </button>
        </div>
      )}

      {modal && <MarkPaidModal bill={modal} onClose={() => setModal(null)} onSuccess={handleTablePaidSuccess}/>}
      {bulkModal && (
        <BulkMarkPaidModal count={selectedIds.size} billIds={[...selectedIds]} onClose={() => setBulkModal(false)} onSuccess={handleBulkPaidSuccess}/>
      )}
      {toast && <Toast message={toast} onDone={() => setToast(null)}/>}
    </div>
  );
}
