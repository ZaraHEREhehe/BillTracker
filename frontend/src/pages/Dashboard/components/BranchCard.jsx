import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';

// Add items here as more branch actions are built out.
// Only actions with an implemented handler need a case in handleAction().
const MENU_ITEMS = [
  { action: 'view',       label: 'View branch details', icon: 'fa-external-link-alt' },
  // Future: { action: 'mark_paid',  label: 'Mark all paid',       icon: 'fa-check-circle' },
  // Future: { action: 'view_bills', label: 'View bills',          icon: 'fa-file-invoice' },
];

export default function BranchCard({ branch, loading }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos,  setMenuPos]  = useState({ top: 0, right: 0 });
  const btnRef  = useRef(null);
  const menuRef = useRef(null);
  const navigate = useNavigate();

  // Close menu on click outside (both the trigger and the floating menu)
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e) => {
      if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const openMenu = (e) => {
    e.stopPropagation();
    const rect = btnRef.current.getBoundingClientRect();
    // Position the dropdown below and right-aligned to the button
    setMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
    setMenuOpen(true);
  };

  const handleAction = (action) => {
    setMenuOpen(false);
    if (action === 'view') navigate(`/branches/${branch.branch_id}`);
  };

  // ── Skeleton ──
  if (loading) {
    return (
      <div className="bg-brand-card rounded-[18px] border border-brand-border shadow-sm p-4">
        <div className="h-[34px] w-[34px] rounded-[10px] bg-brand-shell animate-pulse mb-3"/>
        <div className="h-3 w-32 bg-brand-shell rounded animate-pulse mb-1"/>
        <div className="h-2 w-24 bg-brand-shell rounded animate-pulse mb-3"/>
        <div className="h-[5px] w-full bg-brand-shell rounded animate-pulse"/>
      </div>
    );
  }

  const pct = branch.paid_pct ?? 0;

  return (
    <div className="bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] p-4 transition-[border-color,transform,box-shadow] duration-200 cursor-default hover:border-[rgba(102,126,234,.22)] hover:-translate-y-[2px] hover:shadow-[0_6px_18px_rgba(26,26,46,.09)]">

      {/* Card header: icon + "..." menu */}
      <div className="flex items-center justify-between mb-3">
        <div className="w-[34px] h-[34px] rounded-[10px] bg-[rgba(102,126,234,.07)] flex items-center justify-center text-[14px] text-brand-blueDeep">
          <i className="fa fa-building"/>
        </div>

        {/* "..." trigger — portal keeps the dropdown from being clipped by overflow:hidden */}
        <button
          ref={btnRef}
          onClick={openMenu}
          title="Options"
          className="w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-[13px] text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
        >
          <i className="fa fa-ellipsis-h"/>
        </button>
      </div>

      {/* Branch name + subtitle */}
      <div className="text-[12px] font-bold text-brand-text mb-[2px]">{branch.branch_name}</div>
      <div className="text-[10px] text-brand-textFaint">
        {branch.account_count} account{branch.account_count !== 1 ? 's' : ''} · {branch.area_name}
      </div>

      {/* Progress bar */}
      <div className="flex justify-between items-center mt-[9px] mb-[5px]">
        <span className="text-[10px] text-brand-textDim">Bills Paid</span>
        <span className="text-[10px] font-bold text-brand-blueDeep">{pct}%</span>
      </div>
      <div className="h-[5px] bg-brand-shell rounded-[3px]">
        <div
          className="h-full rounded-[3px] transition-[width] duration-500"
          style={{ width: `${pct}%`, background: 'linear-gradient(90deg,#667eea,#764ba2)' }}
        />
      </div>

      {/* Counts row */}
      <div className="flex justify-between mt-[10px]">
        <span className="text-[10px] text-brand-textDim">
          <b className="text-brand-text text-[11px]">{branch.paid_count}</b> paid
        </span>
        <span className="text-[10px] text-brand-textDim">
          <b className="text-brand-text text-[11px]">{branch.unpaid_count}</b> unpaid
        </span>
        <span className="text-[10px] text-brand-textDim">
          <b className="text-brand-text text-[11px]">{branch.overdue_count}</b> overdue
        </span>
      </div>

      {/* Context menu — rendered in a portal so it's never clipped */}
      {menuOpen && createPortal(
        <div
          ref={menuRef}
          style={{ position: 'fixed', top: menuPos.top, right: menuPos.right, zIndex: 9999 }}
          className="w-[172px] bg-brand-card rounded-[12px] border border-brand-border shadow-[0_8px_24px_rgba(26,26,46,.14)] overflow-hidden py-[4px]"
        >
          {MENU_ITEMS.map(item => (
            <button
              key={item.action}
              onClick={() => handleAction(item.action)}
              className="w-full flex items-center gap-[9px] px-[14px] py-[9px] text-[11px] font-medium text-brand-text hover:bg-brand-shell transition-colors text-left"
            >
              <i className={`fa ${item.icon} text-[10px] text-brand-textFaint w-[12px]`}/>
              {item.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
