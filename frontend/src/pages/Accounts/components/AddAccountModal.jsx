import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { addAccount } from '../../../api/accounts';
import { getProviders } from '../../../api/providers';
import { searchBranches } from '../../../api/branches';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

function Field({ label, required, children }) {
  return (
    <div>
      <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
        {label}
        {required && <span className="text-brand-bad ml-[3px]">*</span>}
      </label>
      {children}
    </div>
  );
}

const inputCls =
  'w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[11px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep placeholder:text-brand-textFaint';

const selectCls =
  'w-full appearance-none bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[11px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep cursor-pointer';

// ── Inline provider typeahead ────────────────────────────────────────────────

function ProviderTypeahead({ providers, value, onChange }) {
  const [query, setQuery] = useState(value?.provider_name ?? '');
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);

  const filtered = query.trim()
    ? providers.filter(p =>
        p.provider_name.toLowerCase().includes(query.toLowerCase()) ||
        p.utility_type.toLowerCase().includes(query.toLowerCase())
      )
    : providers;

  function handleSelect(provider) {
    onChange(provider);
    setQuery(provider.provider_name);
    setOpen(false);
  }

  function handleKeyDown(e) {
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlighted(h => Math.min(h + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlighted(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && highlighted >= 0) { e.preventDefault(); handleSelect(filtered[highlighted]); }
    else if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div className="relative">
      <i className="fa fa-search absolute left-3 top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
      <input
        type="text"
        value={query}
        onChange={e => { setQuery(e.target.value); if (value) onChange(null); }}
        onKeyDown={handleKeyDown}
        onFocus={() => filtered.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search provider…"
        className={`${inputCls} pl-[30px]`}
      />
      {value && (
        <button
          type="button"
          onClick={() => { onChange(null); setQuery(''); }}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text"
        >
          <i className="fa fa-times text-[9px]"/>
        </button>
      )}
      {open && filtered.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-[4px] bg-brand-card border border-brand-border rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,.12)] overflow-hidden z-10">
          {filtered.map((p, i) => (
            <button
              key={p.provider_id}
              type="button"
              onClick={() => handleSelect(p)}
              onMouseEnter={() => setHighlighted(i)}
              className="w-full text-left px-3 py-2 text-[10px] border-b border-brand-shell last:border-b-0 hover:bg-[rgba(102,126,234,.06)] transition-colors"
              style={{ background: highlighted === i ? 'rgba(102,126,234,.08)' : '' }}
            >
              <div className="font-semibold text-brand-text">{p.provider_name}</div>
              <div className="text-[9px] text-brand-textFaint">{p.utility_type}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Inline branch typeahead ───────────────────────────────────────────────────

function BranchTypeahead({ value, onChange }) {
  const [query,       setQuery]       = useState(value?.branch_name ?? '');
  const [results,     setResults]     = useState([]);
  const [open,        setOpen]        = useState(false);
  const [loading,     setLoading]     = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const timerRef = useRef(null);

  useEffect(() => {
    if (value) setQuery(value.branch_name);
  }, [value]);

  useEffect(() => {
    if (!query.trim()) { setResults([]); setOpen(false); return; }
    if (value && query === value.branch_name) return; // already selected
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await searchBranches(query, 8);
        setResults(data);
        setOpen(data.length > 0);
        setHighlighted(-1);
      } catch { setResults([]); setOpen(false); }
      finally { setLoading(false); }
    }, 250);
    return () => clearTimeout(timerRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function handleSelect(branch) {
    onChange(branch);
    setQuery(branch.branch_name);
    setOpen(false);
    setResults([]);
  }

  function handleKeyDown(e) {
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlighted(h => Math.min(h + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlighted(h => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter' && highlighted >= 0) { e.preventDefault(); handleSelect(results[highlighted]); }
    else if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div className="relative">
      <div className="relative">
        <i className={`fa ${loading ? 'fa-circle-notch fa-spin' : 'fa-search'} absolute left-3 top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none`}/>
        <input
          type="text"
          value={query}
          onChange={e => { setQuery(e.target.value); if (value) onChange(null); }}
          onKeyDown={handleKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search branch name or code…"
          className={`${inputCls} pl-[30px]`}
        />
        {value && (
          <button
            type="button"
            onClick={() => { onChange(null); setQuery(''); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text"
          >
            <i className="fa fa-times text-[9px]"/>
          </button>
        )}
      </div>
      {open && (
        <div
          className="absolute top-full left-0 right-0 mt-[4px] bg-brand-card border border-brand-border rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,.12)] overflow-hidden"
          style={{ zIndex: 80, maxHeight: 200, overflowY: 'auto' }}
        >
          {results.map((branch, i) => (
            <div
              key={branch.branch_id}
              onMouseDown={() => handleSelect(branch)}
              className="flex items-center gap-2 px-3 py-[8px] cursor-pointer transition-colors"
              style={{ background: i === highlighted ? 'rgba(102,126,234,.07)' : undefined }}
              onMouseEnter={() => setHighlighted(i)}
            >
              <div className="w-[5px] h-[5px] rounded-full bg-brand-textFaint/40 flex-shrink-0"/>
              <div className="min-w-0">
                <div className="text-[10px] font-medium text-brand-text truncate">{branch.branch_name}</div>
                <div className="text-[9px] text-brand-textFaint">{branch.branch_code}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Main modal ────────────────────────────────────────────────────────────────

/**
 * Modal for creating a new utility account.
 * Props:
 *   onClose   — called when user dismisses without saving
 *   onSuccess — called with the new AccountDetail after a successful POST
 */
export default function AddAccountModal({ onClose, onSuccess }) {
  const [branch,       setBranch]       = useState(null);   // { branch_id, branch_name }
  const [providerId,   setProviderId]   = useState('');
  const [consumerNo,   setConsumerNo]   = useState('');
  const [referenceNo,  setReferenceNo]  = useState('');
  const [billingCycle, setBillingCycle] = useState('MONTHLY');
  const [isActive,     setIsActive]     = useState(true);

  const [providers, setProviders] = useState([]);
  const [busy,      setBusy]      = useState(false);
  const [error,     setError]     = useState(null);

  const modalRef = useRef(null);
  const firstRef = useRef(null);

  useEffect(() => {
    getProviders().then(setProviders).catch(() => {});
  }, []);

  useEffect(() => { firstRef.current?.focus(); }, []);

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

  async function handleSubmit() {
    setError(null);
    if (!branch)          { setError('Branch is required.'); return; }
    if (!providerId)      { setError('Provider is required.'); return; }
    if (!consumerNo.trim()) { setError('Consumer No. is required.'); return; }

    setBusy(true);
    try {
      const created = await addAccount({
        branch_id:    branch.branch_id,
        provider_id:  Number(providerId),
        consumer_no:  consumerNo.trim(),
        reference_no: referenceNo.trim() || null,
        billing_cycle: billingCycle,
        is_active:    isActive,
      });
      onSuccess(created);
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
        className="w-full max-w-[480px] bg-brand-card rounded-[22px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)] max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-brand-shell flex-shrink-0">
          <div className="flex items-center gap-3">
            <div
              className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[15px] text-white flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
            >
              <i className="fa fa-plus"/>
            </div>
            <div>
              <div className="text-[13px] font-extrabold text-brand-text leading-tight">Add Account</div>
              <div className="text-[9px] text-brand-textFaint mt-[2px]">New utility account entry</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors"
          >
            <i className="fa fa-times text-[11px]"/>
          </button>
        </div>

        {/* Scrollable form */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="flex items-start gap-2 bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[10px]">
              <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
              <span>{error}</span>
            </div>
          )}

          {/* Branch typeahead */}
          <Field label="Branch" required>
            <BranchTypeahead value={branch} onChange={setBranch}/>
          </Field>

          {/* Provider */}
          <Field label="Provider" required>
            <ProviderTypeahead
              providers={providers}
              value={providers.find(p => p.provider_id === Number(providerId)) || null}
              onChange={p => setProviderId(p ? String(p.provider_id) : '')}
            />
          </Field>

          {/* Consumer No. + Reference No. */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Consumer No." required>
              <input
                ref={firstRef}
                type="text"
                value={consumerNo}
                onChange={e => setConsumerNo(e.target.value)}
                placeholder="e.g. 12345678"
                className={inputCls}
              />
            </Field>
            <Field label="Reference No.">
              <input
                type="text"
                value={referenceNo}
                onChange={e => setReferenceNo(e.target.value)}
                placeholder="Optional"
                className={inputCls}
              />
            </Field>
          </div>

          {/* Billing Cycle */}
          <Field label="Billing Cycle">
            <div className="flex items-center gap-[6px] h-[38px]">
              {[
                ['MONTHLY',   'Monthly'],
                ['BIMONTHLY', 'Bi-Monthly'],
                ['QUARTERLY', 'Quarterly'],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setBillingCycle(val)}
                  className="flex-1 h-[34px] rounded-[8px] text-[10px] font-semibold transition-all border-[1.5px]"
                  style={
                    billingCycle === val
                      ? { background: GRADIENT, color: '#fff', borderColor: 'transparent' }
                      : { background: 'transparent', color: '', borderColor: 'var(--color-brand-border,#e2e8f0)' }
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>

          {/* Active toggle */}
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
              <span className="text-[11px] font-medium text-brand-text">
                {isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
          </Field>
        </div>

        {/* Actions */}
        <div className="flex gap-2 px-5 pb-5 pt-3 border-t border-brand-shell flex-shrink-0">
          <button
            onClick={onClose}
            disabled={busy}
            className="flex-1 h-[40px] rounded-[12px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={busy}
            className="flex-1 h-[40px] rounded-[12px] text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
            style={{ background: GRADIENT }}
          >
            {busy && <i className="fa fa-spinner fa-spin text-[10px]"/>}
            {busy ? 'Creating…' : 'Create Account'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
