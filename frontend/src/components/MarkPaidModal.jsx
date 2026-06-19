import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { markBillPaid } from '../api/bills';
import { fmtAmount, fmtPeriod } from '../utils/format';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

function ModalRow({ label, value }) {
  return (
    <div className="flex justify-between items-center gap-4">
      <span className="text-[11px] text-brand-textDim flex-shrink-0">{label}</span>
      <span className="text-[12px] font-semibold text-brand-text text-right truncate">{value}</span>
    </div>
  );
}

/**
 * Confirmation modal for marking a bill as Paid.
 *
 * Props:
 *   bill      — BillSummary or BillDetail object (needs bill_id, branch_name, branch_code,
 *               consumer_no, provider_name, billing_year, billing_month, amount_payable)
 *   onClose   — called when the user dismisses without confirming
 *   onSuccess — called with (billId) after the API call succeeds
 */
export default function MarkPaidModal({ bill, onClose, onSuccess, zIndex = 60 }) {
  const [note,  setNote]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState(null);
  const modalRef    = useRef(null);
  const firstFocusRef = useRef(null);

  useEffect(() => { firstFocusRef.current?.focus(); }, []);

  // Escape closes; Tab is trapped inside the modal.
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = [...modalRef.current.querySelectorAll(
          'button:not([disabled]),textarea,input,[tabindex]:not([tabindex="-1"])'
        )];
        if (!focusable.length) return;
        const first = focusable[0];
        const last  = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault(); last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault(); first.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await markBillPaid(bill.bill_id, note.trim() || null);
      if (res.status === 409) {
        setError('This bill is already marked as Paid.');
        setBusy(false);
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.detail ?? `Server error (${res.status})`);
        setBusy(false);
        return;
      }
      onSuccess(bill.bill_id);
    } catch {
      setError('Network error — please try again.');
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex, background: 'rgba(10,10,30,.4)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}
    >
      <div
        ref={modalRef}
        className="w-full max-w-[420px] bg-brand-card rounded-[22px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-brand-shell">
          <div className="flex items-center gap-3">
            <div
              className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[16px] text-white flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
            >
              <i className="fa fa-check"/>
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-brand-text leading-tight">Mark as Paid</div>
              <div className="text-[10px] text-brand-textFaint mt-[2px]">This is recorded in the audit log</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
        </div>

        {/* Bill info */}
        <div className="px-5 py-4 space-y-[9px]">
          <ModalRow label="Branch"       value={`${bill.branch_name} · ${bill.branch_code}`}/>
          <ModalRow label="Consumer No." value={bill.consumer_no}/>
          <ModalRow label="Provider"     value={bill.provider_name}/>
          <ModalRow label="Period"       value={fmtPeriod(bill.billing_year, bill.billing_month)}/>

          {/* Amount — visually weighted */}
          <div className="flex justify-between items-center py-[9px] border-t border-b border-brand-shell my-1">
            <span className="text-[11px] font-medium text-brand-textDim">Amount Due</span>
            <span className="text-[18px] font-extrabold text-brand-text" style={{ fontVariantNumeric: 'tabular-nums' }}>
              Rs.{fmtAmount(bill.amount_payable)}
            </span>
          </div>

          {error && (
            <div className="flex items-start gap-2 bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[11px]">
              <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
              Note (optional)
            </label>
            <textarea
              ref={firstFocusRef}
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="e.g. Paid via bank transfer reference #12345"
              rows={2}
              className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-2 text-[12px] text-brand-text placeholder:text-brand-textFaint resize-none outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-2 px-5 pb-5">
          <button
            onClick={onClose}
            disabled={busy}
            className="flex-1 h-[40px] rounded-[12px] border-[1.5px] border-brand-border text-[12px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={busy}
            className="flex-1 h-[40px] rounded-[12px] text-[12px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
            style={{ background: GRADIENT }}
          >
            {busy && <i className="fa fa-spinner fa-spin text-[11px]"/>}
            {busy ? 'Confirming…' : 'Confirm Payment'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
