import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { addBranch } from '../../../api/branches';
import { getAreas, getCities } from '../../../api/areas';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

function Field({ label, required, children }) {
  return (
    <div>
      <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
        {label}
        {required && <span className="text-brand-bad ml-[3px]">*</span>}
      </label>
      {children}
    </div>
  );
}

const inputCls =
  'w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[12px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep placeholder:text-brand-textFaint';

const selectCls =
  'w-full appearance-none bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[12px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep cursor-pointer';

/**
 * Modal for creating a new branch.
 * Props:
 *   onClose   — called when user dismisses without saving
 *   onSuccess — called with the new BranchDetail after a successful POST
 */
export default function AddBranchModal({ onClose, onSuccess }) {
  // Form state
  const [branchCode,   setBranchCode]   = useState('');
  const [branchName,   setBranchName]   = useState('');
  const [address,      setAddress]      = useState('');
  const [bankGroup,    setBankGroup]    = useState('');
  const [bankingType,  setBankingType]  = useState('CONVENTIONAL');
  const [isActive,     setIsActive]     = useState(true);
  const [regionId,     setRegionId]     = useState('');
  const [areaId,       setAreaId]       = useState('');
  const [cityId,       setCityId]       = useState('');

  // Data
  const [areas,  setAreas]  = useState([]);
  const [cities, setCities] = useState([]);

  // UI state
  const [busy,   setBusy]   = useState(false);
  const [error,  setError]  = useState(null);

  const modalRef = useRef(null);
  const firstRef = useRef(null);

  // Load areas + cities on mount
  useEffect(() => {
    getAreas().then(setAreas).catch(() => {});
    getCities().then(setCities).catch(() => {});
  }, []);

  // Focus first input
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

  // Derived: unique regions from areas
  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => {
      if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc);
    });
    return [...seen.entries()].map(([region_id, region_desc]) => ({ region_id, region_desc }));
  }, [areas]);

  // Derived: areas filtered by selected region
  const visibleAreas = useMemo(
    () => regionId ? areas.filter(a => a.region_id === Number(regionId)) : areas,
    [areas, regionId],
  );

  function handleRegionChange(e) {
    setRegionId(e.target.value);
    setAreaId('');   // reset area when region changes
  }

  async function handleSubmit() {
    setError(null);

    // Client-side validation
    if (!branchCode.trim()) { setError('Branch Code is required.'); return; }
    if (!branchName.trim()) { setError('Branch Name is required.'); return; }
    if (!areaId)            { setError('Area is required.'); return; }
    if (!cityId)            { setError('City is required.'); return; }

    setBusy(true);
    try {
      const created = await addBranch({
        branch_code:  branchCode.trim(),
        branch_name:  branchName.trim(),
        area_id:      Number(areaId),
        city_id:      Number(cityId),
        address:      address.trim() || null,
        bank_group:   bankGroup.trim() || null,
        banking_type: bankingType,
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
              className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[16px] text-white flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
            >
              <i className="fa fa-plus"/>
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-brand-text leading-tight">Add Branch</div>
              <div className="text-[10px] text-brand-textFaint mt-[2px]">New branch entry</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
        </div>

        {/* Scrollable form */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto flex-1" style={{ scrollbarWidth: 'thin' }}>
          {error && (
            <div className="flex items-start gap-2 bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[11px]">
              <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
              <span>{error}</span>
            </div>
          )}

          {/* Row: Branch Code + Branch Name */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Branch Code" required>
              <input
                ref={firstRef}
                type="text"
                value={branchCode}
                onChange={e => setBranchCode(e.target.value)}
                placeholder="e.g. 0101"
                className={inputCls}
              />
            </Field>
            <Field label="Branch Name" required>
              <input
                type="text"
                value={branchName}
                onChange={e => setBranchName(e.target.value)}
                placeholder="Branch display name"
                className={inputCls}
              />
            </Field>
          </div>

          {/* Row: Region + Area (cascading) */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Region" required>
              <div className="relative">
                <select value={regionId} onChange={handleRegionChange} className={selectCls}>
                  <option value="">Select Region</option>
                  {regions.map(r => (
                    <option key={r.region_id} value={r.region_id}>{r.region_desc}</option>
                  ))}
                </select>
                <i className="fa fa-chevron-down absolute right-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              </div>
            </Field>
            <Field label="Area" required>
              <div className="relative">
                <select
                  value={areaId}
                  onChange={e => setAreaId(e.target.value)}
                  className={selectCls}
                  disabled={!regionId}
                >
                  <option value="">{regionId ? 'Select Area' : 'Select Region first'}</option>
                  {visibleAreas.map(a => (
                    <option key={a.area_id} value={a.area_id}>{a.area_name}</option>
                  ))}
                </select>
                <i className="fa fa-chevron-down absolute right-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              </div>
            </Field>
          </div>

          {/* City */}
          <Field label="City" required>
            <div className="relative">
              <select value={cityId} onChange={e => setCityId(e.target.value)} className={selectCls}>
                <option value="">Select City</option>
                {cities.map(c => (
                  <option key={c.city_id} value={c.city_id}>
                    {c.city_name}{c.district_name ? ` — ${c.district_name}` : ''}
                  </option>
                ))}
              </select>
              <i className="fa fa-chevron-down absolute right-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
            </div>
          </Field>

          {/* Row: Bank Group + Banking Type */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bank Group">
              <input
                type="text"
                value={bankGroup}
                onChange={e => setBankGroup(e.target.value)}
                placeholder="Optional"
                className={inputCls}
              />
            </Field>
            <Field label="Banking Type">
              <div className="flex items-center gap-[6px] h-[38px]">
                {['CONVENTIONAL', 'ISLAMIC'].map(bt => (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => setBankingType(bt)}
                    className="flex-1 h-[34px] rounded-[8px] text-[11px] font-semibold transition-all border-[1.5px]"
                    style={
                      bankingType === bt
                        ? { background: GRADIENT, color: '#fff', borderColor: 'transparent' }
                        : { background: 'transparent', color: '', borderColor: 'var(--color-brand-border, #e2e8f0)' }
                    }
                  >
                    {bt === 'CONVENTIONAL' ? 'Conv.' : 'Islamic'}
                  </button>
                ))}
              </div>
            </Field>
          </div>

          {/* Address */}
          <Field label="Address">
            <textarea
              value={address}
              onChange={e => setAddress(e.target.value)}
              rows={2}
              placeholder="Street address (optional)"
              className={`${inputCls} resize-none`}
            />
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
              <span className="text-[12px] font-medium text-brand-text">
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
            className="flex-1 h-[40px] rounded-[12px] border-[1.5px] border-brand-border text-[12px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={busy}
            className="flex-1 h-[40px] rounded-[12px] text-[12px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
            style={{ background: GRADIENT }}
          >
            {busy && <i className="fa fa-spinner fa-spin text-[11px]"/>}
            {busy ? 'Creating…' : 'Create Branch'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
