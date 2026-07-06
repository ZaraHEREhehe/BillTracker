import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { bulkMarkBillsPaid } from '../api/bills';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

/**
 * Confirmation modal for bulk marking bills as Paid.
 *
 * Props:
 *   count     — number of selected bills
 *   billIds   — array of bill IDs to mark paid
 *   onClose   — called on cancel / backdrop click
 *   onSuccess — called with { succeeded, already_paid, failed } after API call
 */
export default function BulkMarkPaidModal({ count, billIds, onClose, onSuccess }) {
  const [note,  setNote]  = useState('');
  const [busy,  setBusy]  = useState(false);
  const [error, setError] = useState(null);
  const modalRef    = useRef(null);
  const firstFocusRef = useRef(null);

  useEffect(() => { firstFocusRef.current?.focus(); }, []);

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
      const result = await bulkMarkBillsPaid(billIds, note.trim() || null);
      onSuccess(result);
    } catch {
      setError('Network error — please try again.');
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 60, background: 'rgba(10,10,30,.4)', backdropFilter: 'blur(2px)' }}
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
              <i className="fa fa-check-double"/>
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-brand-text leading-tight">
                Mark {count} Bill{count !== 1 ? 's' : ''} as Paid
              </div>
              <div className="text-[10px] text-brand-textFaint mt-[2px]">Each change is recorded in the audit log</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-[12px]">
          <div className="bg-[rgba(102,126,234,.06)] border border-[rgba(102,126,234,.12)] rounded-[12px] px-4 py-3 text-[12px] text-brand-textDim">
            <i className="fa fa-info-circle text-brand-blueDeep mr-2"/>
            Bills already marked as Paid will be skipped automatically.
          </div>

          {error && (
            <div className="flex items-start gap-2 bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[11px]">
              <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
              Note (optional — applied to all selected bills)
            </label>
            <textarea
              ref={firstFocusRef}
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="e.g. Paid via bank transfer batch reference #12345"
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
            {busy ? 'Processing…' : `Confirm ${count} Payment${count !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
