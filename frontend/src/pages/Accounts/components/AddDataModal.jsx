import { createPortal } from 'react-dom';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

/**
 * Merged modal for choosing between adding accounts or branches.
 * Opens a selection menu; actual modals (AddAccountModal, BulkUploadModal, etc.)
 * are rendered by the parent page component.
 */
export default function AddDataModal({
  tab = 'account',
  onTabChange,
  onClose,
  onAddAccount,
  onBulkUploadAccounts,
  onAddBranch,
  onBulkUploadBranches,
}) {
  const tabs = [
    { id: 'account', label: 'Add Account', icon: 'fa-plug' },
    { id: 'branch', label: 'Add Branch', icon: 'fa-code-branch' },
  ];

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 50, background: 'rgba(10,10,30,.4)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}
    >
      <div
        className="w-full bg-brand-card rounded-[20px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)]"
        style={{ maxWidth: 420 }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-brand-shell">
          <div className="flex items-center gap-3">
            <div
              className="w-[40px] h-[40px] rounded-[12px] flex items-center justify-center text-[16px] text-white flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
            >
              <i className={`fa ${tab === 'account' ? 'fa-plug' : 'fa-code-branch'}`}/>
            </div>
            <div>
              <div className="text-[13px] font-extrabold text-brand-text">
                {tab === 'account' ? 'Add Account' : 'Add Branch'}
              </div>
              <div className="text-[9px] text-brand-textFaint mt-[2px]">
                {tab === 'account' ? 'Create or import' : 'Create or import'}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors"
          >
            <i className="fa fa-times text-[11px]"/>
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex gap-2 px-6 pt-4 pb-4 border-b border-brand-shell">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => onTabChange(t.id)}
              className="flex items-center gap-[5px] px-3 py-[6px] rounded-[9px] text-[10px] font-semibold transition-all"
              style={
                tab === t.id
                  ? { background: GRADIENT, color: '#fff' }
                  : { background: 'transparent', color: 'var(--color-brand-textDim)' }
              }
            >
              <i className={`fa ${t.icon}`}/>
              {t.label}
            </button>
          ))}
        </div>

        {/* Action buttons */}
        <div className="px-6 py-5 space-y-2">
          {tab === 'account' ? (
            <>
              <button
                onClick={() => { onBulkUploadAccounts(); onClose(); }}
                className="w-full flex items-center justify-center gap-2 h-[40px] rounded-[11px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors"
              >
                <i className="fa fa-upload"/>
                Bulk Upload Accounts
              </button>
              <button
                onClick={() => { onAddAccount(); onClose(); }}
                className="w-full flex items-center justify-center gap-2 h-[40px] rounded-[11px] text-[11px] font-bold text-white transition-opacity hover:opacity-90"
                style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
              >
                <i className="fa fa-plus"/>
                Create Single Account
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => { onBulkUploadBranches(); onClose(); }}
                className="w-full flex items-center justify-center gap-2 h-[40px] rounded-[11px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors"
              >
                <i className="fa fa-upload"/>
                Bulk Upload Branches
              </button>
              <button
                onClick={() => { onAddBranch(); onClose(); }}
                className="w-full flex items-center justify-center gap-2 h-[40px] rounded-[11px] text-[11px] font-bold text-white transition-opacity hover:opacity-90"
                style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
              >
                <i className="fa fa-plus"/>
                Create Single Branch
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
