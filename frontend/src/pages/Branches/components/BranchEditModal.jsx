import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { updateBranch } from '../../../api/branches';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * Modal for editing branch name, address, and active status.
 *
 * Props:
 *   branch    — BranchDetail object (needs branch_id, branch_name, address, is_active)
 *   onClose   — called when user dismisses without saving
 *   onSuccess — called with the updated BranchDetail after a successful PUT
 */
export default function BranchEditModal({ branch, onClose, onSuccess }) {
  const [name,     setName]     = useState(branch.branch_name ?? '');
  const [address,  setAddress]  = useState(branch.address ?? '');
  const [isActive, setIsActive] = useState(branch.is_active);
  const [busy,     setBusy]     = useState(false);
  const [error,    setError]    = useState(null);
  const modalRef   = useRef(null);
  const firstRef   = useRef(null);

  useEffect(() => { firstRef.current?.focus(); }, []);

  // Escape + focus trap
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = [...modalRef.current.querySelectorAll(
          'button:not([disabled]),input,textarea,select,[tabindex]:not([tabindex="-1"])'
        )];
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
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

  async function handleSave() {
    if (!name.trim()) { setError('Branch name is required.'); return; }
    setBusy(true);
    setError(null);
    try {
      const updated = await updateBranch(branch.branch_id, {
        branch_name: name.trim(),
        address:     address.trim() || null,
        is_active:   isActive,
      });
      onSuccess(updated);
    } catch (e) {
      setError(e.message);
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
              <i className="fa fa-edit"/>
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-brand-text leading-tight">Edit Branch</div>
              <div className="text-[10px] text-brand-textFaint mt-[2px]">{branch.branch_code}</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
        </div>

        {/* Form */}
        <div className="px-5 py-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[11px]">
              <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
              <span>{error}</span>
            </div>
          )}

          <Field label="Branch Name">
            <input
              ref={firstRef}
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[12px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
            />
          </Field>

          <Field label="Address">
            <textarea
              value={address}
              onChange={e => setAddress(e.target.value)}
              rows={2}
              placeholder="Street address (optional)"
              className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[12px] text-brand-text placeholder:text-brand-textFaint resize-none outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
            />
          </Field>

          <Field label="Status">
            <div className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                onClick={() => setIsActive(v => !v)}
                className="relative w-[38px] h-[22px] rounded-full transition-colors flex-shrink-0"
                style={{ background: isActive ? '#2FA86A' : '#cbd5e1' }}
              >
                <span
                  className="absolute top-[3px] w-[16px] h-[16px] bg-white rounded-full shadow transition-all"
                  style={{ left: isActive ? '19px' : '3px' }}
                />
              </button>
              <span className="text-[12px] font-medium text-brand-text">
                {isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
          </Field>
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
            onClick={handleSave}
            disabled={busy}
            className="flex-1 h-[40px] rounded-[12px] text-[12px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
            style={{ background: GRADIENT }}
          >
            {busy && <i className="fa fa-spinner fa-spin text-[11px]"/>}
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
