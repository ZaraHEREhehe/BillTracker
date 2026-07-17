import { useState } from 'react';
import AccountsPage from '../Accounts';
import BranchesPage from '../Branches';
import BranchDetailDrawer from '../Branches/components/BranchDetailDrawer';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

/**
 * Unified "Network" hub — one tab replacing the old Branches + Accounts tabs.
 *
 *   Accounts (flat)   — one row per utility account; expand a row to see its bills.
 *   Branches (grouped)— region ▸ branch; open a branch to drill accounts ▸ bills.
 *
 * Both views are the existing pages rendered in `embedded` mode (their own page
 * title hidden — this shell provides the title + view toggle). The branch
 * drill-down opens the BranchDetailDrawer here so grouped mode never leaves the
 * Network tab.
 */
export default function NetworkPage() {
  const [mode,           setMode]           = useState('accounts'); // 'accounts' | 'branches'
  const [activeBranchId, setActiveBranchId] = useState(null);

  const TABS = [
    { id: 'accounts', label: 'Accounts', icon: 'fa-plug' },
    { id: 'branches', label: 'Branches', icon: 'fa-code-branch' },
  ];

  return (
    <div className="flex flex-col font-sans" style={{ padding: '20px 22px 0' }}>
      {/* Header: title + view toggle */}
      <div className="flex items-center gap-3 flex-wrap mb-[14px] flex-shrink-0">
        <div className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px]">Network</div>

        <div className="flex items-center bg-brand-shell rounded-[12px] p-[3px] border border-brand-border">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setMode(t.id)}
              className="px-[13px] py-[6px] rounded-[9px] text-[10px] font-bold transition-all flex items-center gap-[6px]"
              style={{
                background: mode === t.id ? GRADIENT : 'transparent',
                color:      mode === t.id ? '#fff' : 'var(--brand-textDim)',
              }}
            >
              <i className={`fa ${t.icon} text-[10px]`}/>
              {t.label}
            </button>
          ))}
        </div>

        <span className="text-[9px] text-brand-textFaint hidden sm:block">
          {mode === 'accounts' ? 'One row per account · expand for its bills' : 'Grouped by region · open a branch to drill down'}
        </span>
      </div>

      {mode === 'accounts'
        ? <AccountsPage embedded/>
        : <BranchesPage embedded onOpenBranch={setActiveBranchId}/>}

      {/* Branch drill-down drawer (grouped mode) — kept here so it never leaves /network */}
      {activeBranchId && (
        <BranchDetailDrawer
          branchId={activeBranchId}
          onClose={() => setActiveBranchId(null)}
          onBranchUpdate={() => {}}
        />
      )}
    </div>
  );
}
