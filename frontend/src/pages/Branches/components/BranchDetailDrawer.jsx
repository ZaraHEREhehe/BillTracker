import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { getBranchDetail } from '../../../api/branches';
import { getAccountsByBranch } from '../../../api/accounts';
import { getBills } from '../../../api/bills';
import { fmtAmount, fmtPeriod, fmtDate } from '../../../utils/format';
import BillDetailDrawer from '../../Bills/components/BillDetailDrawer';
import BranchEditModal from './BranchEditModal';
import AccountEditModal from './AccountEditModal';
import Toast from '../../../components/Toast';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

const STATUS_CFG = {
  PAID:    { label: 'Paid',    color: '#2FA86A', bg: 'rgba(47,168,106,.12)'  },
  UNPAID:  { label: 'Unpaid',  color: '#667eea', bg: 'rgba(102,126,234,.12)' },
  OVERDUE: { label: 'Overdue', color: '#DE4B45', bg: 'rgba(222,75,69,.12)'   },
};

// ── Small sub-components ──────────────────────────────────────────────────────

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] ?? { label: status ?? '—', color: '#9ca3af', bg: 'rgba(156,163,175,.12)' };
  return (
    <span
      className="inline-flex items-center gap-[5px] text-[9px] font-bold rounded-full px-[8px] py-[3px]"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      <span className="w-[4px] h-[4px] rounded-full" style={{ background: cfg.color }}/>
      {cfg.label}
    </span>
  );
}

function InfoRow({ label, value, mono = false }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[7px]">
      <span className="text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] flex-shrink-0 whitespace-nowrap">
        {label}
      </span>
      <span
        className={`text-[11px] font-medium text-brand-text text-right ${mono ? 'font-mono tabular-nums' : ''}`}
        style={{ maxWidth: '65%' }}
      >
        {value ?? '—'}
      </span>
    </div>
  );
}

function SectionLabel({ title, onEdit, onHistory }) {
  return (
    <div className="flex items-center justify-between mb-1">
      <span className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[1px]">
        {title}
      </span>
      <div className="flex items-center gap-[10px]">
        {onHistory && (
          <button
            onClick={onHistory}
            className="flex items-center gap-[4px] text-[9px] font-medium text-brand-textFaint hover:text-brand-blueDeep transition-colors"
          >
            <i className="fa fa-history text-[8px]"/>
            Change history
          </button>
        )}
        {onEdit && (
          <button
            onClick={onEdit}
            className="flex items-center gap-[4px] text-[9px] font-medium text-brand-textFaint hover:text-brand-blueDeep transition-colors"
          >
            <i className="fa fa-pen text-[8px]"/>
            Edit
          </button>
        )}
      </div>
    </div>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

function DrawerSkeleton() {
  return (
    <>
      <div className="flex-shrink-0 px-5 pt-5 pb-6" style={{ background: GRADIENT }}>
        <div className="h-[10px] w-[80px] bg-white/20 rounded mb-2 animate-pulse"/>
        <div className="h-[20px] w-[220px] bg-white/20 rounded mb-3 animate-pulse"/>
        <div className="flex gap-2">
          <div className="h-[20px] w-[60px] bg-white/20 rounded-full animate-pulse"/>
          <div className="h-[20px] w-[50px] bg-white/20 rounded-full animate-pulse"/>
        </div>
      </div>
      <div className="px-5 py-4 space-y-[10px] flex-1">
        {[120, 90, 150, 110, 80, 130, 95, 70, 110, 80].map((w, i) => (
          <div key={i} className="flex justify-between">
            <div className="h-[9px] w-[50px] bg-brand-shell rounded animate-pulse"/>
            <div className="h-[10px] bg-brand-shell rounded animate-pulse" style={{ width: w }}/>
          </div>
        ))}
      </div>
    </>
  );
}

// ── Mini bill row (inside an account's expanded section) ──────────────────────

function BillRow({ bill, onOpen }) {
  return (
    <div
      onClick={() => onOpen(bill.bill_id)}
      className="flex items-center justify-between py-[6px] cursor-pointer hover:bg-[rgba(102,126,234,.04)] rounded-[6px] px-[6px] -mx-[6px] transition-colors group"
    >
      <div className="text-[10px] text-brand-textDim">
        {fmtPeriod(bill.billing_year, bill.billing_month)}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-mono font-semibold text-brand-text tabular-nums">
          Rs.{fmtAmount(bill.amount_payable)}
        </span>
        <StatusPill status={bill.current_status}/>
        <i className="fa fa-chevron-right text-[8px] text-brand-textFaint group-hover:text-brand-blueDeep transition-colors"/>
      </div>
    </div>
  );
}

// ── Main drawer ───────────────────────────────────────────────────────────────

/**
 * Slide-over detail panel for a single branch.
 *
 * Props:
 *   branchId       — numeric branch ID to load
 *   onClose        — called (after slide-out animation) to update parent URL/state
 *   onBranchUpdate — called with updated BranchDetail when a branch edit succeeds,
 *                    so the parent list row reflects the new name/status without a re-fetch
 *
 * Drill-down state management:
 *   The drawer owns three layers of nested state:
 *     branch        → loaded once on mount via GET /branches/{id}
 *     accounts      → loaded once on mount via GET /accounts/?branch_id=X
 *     accountBills  → lazily loaded per account via GET /bills/?account_id=X
 *                     stored as a map { [accountId]: bills[] } so expanding the same
 *                     account a second time uses the cached result, not a new fetch
 *   When a bill row is clicked, activeBillId drives the elevated BillDetailDrawer which
 *   floats at z-index 70–100, safely above this drawer's 40–60 range.
 */
export default function BranchDetailDrawer({ branchId, onClose, onBranchUpdate }) {
  const navigate  = useNavigate();
  const [visible, setVisible] = useState(false);

  // ── Core data ────────────────────────────────────────────────────────────────
  const [branch,   setBranch]   = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);
  const [notFound, setNotFound] = useState(false);

  // ── Drill-down: which account is expanded, and its lazily-loaded bills ───────
  // expandedAccountId — only one account is open at a time.
  // accountBills      — { [accountId]: BillSummary[] } cached so re-expanding is free.
  // loadingBills      — { [accountId]: boolean } spinner per account.
  const [expandedAccountId, setExpandedAccountId] = useState(null);
  const [accountBills,      setAccountBills]       = useState({});
  const [loadingBills,      setLoadingBills]       = useState({});

  // ── Modals and secondary drawers ─────────────────────────────────────────────
  const [editingBranch,  setEditingBranch]  = useState(false);
  const [editingAccount, setEditingAccount] = useState(null); // AccountSummary | null
  const [activeBillId,   setActiveBillId]   = useState(null); // drives elevated BillDetailDrawer
  const [toast,          setToast]          = useState(null);

  // ── Animation: paint hidden first, then transition in ────────────────────────
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const close = useCallback(() => {
    setVisible(false);
    setTimeout(onClose, 330);
  }, [onClose]);

  // Escape closes the drawer — but only when no modal or bill drawer is open.
  useEffect(() => {
    function handler(e) {
      if (e.key === 'Escape' && !editingBranch && !editingAccount && !activeBillId) {
        close();
      }
    }
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [close, editingBranch, editingAccount, activeBillId]);

  // ── Fetch branch detail + accounts in parallel on open ───────────────────────
  const fetchData = useCallback(() => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    Promise.all([
      getBranchDetail(branchId),
      getAccountsByBranch(branchId),
    ])
      .then(([b, accts]) => {
        setBranch(b);
        setAccounts(accts);
      })
      .catch(e => {
        if (e.code === 404) setNotFound(true);
        else setError(e.message);
      })
      .finally(() => setLoading(false));
  }, [branchId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Expand / collapse account — lazy-loads bills on first expand ──────────────
  function handleAccountToggle(accountId) {
    if (expandedAccountId === accountId) {
      // Collapse
      setExpandedAccountId(null);
      return;
    }
    setExpandedAccountId(accountId);

    // Bills are already cached — skip the fetch.
    if (accountBills[accountId]) return;

    setLoadingBills(prev => ({ ...prev, [accountId]: true }));
    getBills({ account_id: accountId, limit: 20, sort_by: 'billing_year', sort_dir: 'desc' })
      .then(data => setAccountBills(prev => ({ ...prev, [accountId]: data.items })))
      .catch(() => setAccountBills(prev => ({ ...prev, [accountId]: [] })))
      .finally(() => setLoadingBills(prev => ({ ...prev, [accountId]: false })));
  }

  // ── Branch edit success: update local branch state + notify parent list ───────
  function handleBranchEditSuccess(updatedBranch) {
    setBranch(updatedBranch);
    setEditingBranch(false);
    setToast('Branch updated successfully');
    onBranchUpdate(updatedBranch);
  }

  // ── Account edit success: update account in local accounts list ───────────────
  function handleAccountEditSuccess(updatedAccount) {
    setAccounts(prev => prev.map(a =>
      a.account_id === updatedAccount.account_id ? { ...a, ...updatedAccount } : a
    ));
    setEditingAccount(null);
    setToast('Account updated successfully');
  }

  // ── Error / not-found render helper ──────────────────────────────────────────
  function renderError(title, body) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="flex-shrink-0 px-5 pt-5 pb-6 relative" style={{ background: GRADIENT }}>
          <button
            onClick={close}
            className="absolute top-4 right-4 w-[28px] h-[28px] rounded-[8px] bg-white/15 flex items-center justify-center text-white/70 hover:bg-white/25 hover:text-white transition-colors"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
          <div className="text-[17px] font-extrabold text-white pr-8">{title}</div>
        </div>
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center max-w-[220px]">
            <div
              className="w-[48px] h-[48px] rounded-[15px] mx-auto mb-3 flex items-center justify-center"
              style={{ background: notFound ? 'rgba(222,75,69,.1)' : 'rgba(102,126,234,.08)' }}
            >
              <i className={`text-[20px] ${notFound ? 'fa fa-exclamation-triangle text-brand-bad' : 'fa fa-wifi text-brand-blueDeep'}`}/>
            </div>
            <div className="text-[12px] font-semibold text-brand-text mb-1">{title}</div>
            <p className="text-[11px] text-brand-textFaint mb-4 leading-relaxed">{body}</p>
            {!notFound && (
              <button onClick={fetchData} className="text-[11px] font-semibold text-brand-blueDeep hover:underline">
                <i className="fa fa-redo text-[10px] mr-1"/>Retry
              </button>
            )}
            <button onClick={close} className="block mx-auto mt-2 text-[11px] text-brand-textFaint hover:text-brand-text hover:underline transition-colors">
              <i className="fa fa-arrow-left text-[9px] mr-1"/>Back to Branches
            </button>
          </div>
        </div>
      </div>
    );
  }

  return createPortal(
    <>
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 transition-opacity duration-300"
        style={{ zIndex: 40, background: 'rgba(10,10,30,.42)', backdropFilter: 'blur(1px)', opacity: visible ? 1 : 0 }}
        onClick={close}
      />

      {/* Slide-over panel */}
      <div
        className="fixed top-0 right-0 h-full bg-brand-card flex flex-col overflow-hidden"
        style={{
          zIndex: 50,
          width: 460,
          boxShadow: '-8px 0 48px rgba(26,26,46,.18)',
          transform: visible ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 320ms cubic-bezier(0.65,0,0.35,1)',
          willChange: 'transform',
        }}
      >
        {loading ? (
          <DrawerSkeleton/>

        ) : notFound ? (
          renderError(`Branch #${branchId} not found`, 'This branch may have been removed or the link is invalid.')

        ) : error ? (
          renderError('Failed to load branch', error)

        ) : branch ? (
          <>
            {/* ── Gradient header ── */}
            <div className="flex-shrink-0 px-5 pt-5 pb-5 relative" style={{ background: GRADIENT }}>
              <div className="absolute top-4 right-4 flex items-center gap-[6px]">
                <button
                  onClick={() => { navigate(`/audit-logs?entity_type=branch&entity_id=${branch.branch_id}`); }}
                  className="w-[28px] h-[28px] rounded-[8px] bg-white/15 flex items-center justify-center text-white/70 hover:bg-white/25 hover:text-white transition-colors"
                  aria-label="View change history"
                  title="View change history in Audit Logs"
                >
                  <i className="fa fa-history text-[11px]"/>
                </button>
                <button
                  onClick={close}
                  className="w-[28px] h-[28px] rounded-[8px] bg-white/15 flex items-center justify-center text-white/70 hover:bg-white/25 hover:text-white transition-colors"
                  aria-label="Close"
                >
                  <i className="fa fa-times text-[12px]"/>
                </button>
              </div>

              <div className="text-[11px] font-semibold text-white/55 mb-[3px] tracking-[0.3px]">
                {branch.branch_code} · {branch.banking_type === 'CONVENTIONAL' ? 'Conventional' : 'Islamic'}
              </div>
              <div className="text-[18px] font-extrabold text-white tracking-[-0.3px] leading-snug pr-8 mb-3">
                {branch.branch_name}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-[10px] font-bold rounded-full px-[9px] py-[3px]"
                  style={{
                    background: branch.is_active ? 'rgba(47,168,106,.25)' : 'rgba(255,255,255,.12)',
                    color: branch.is_active ? '#a7f3d0' : 'rgba(255,255,255,.6)',
                    border: `1px solid ${branch.is_active ? 'rgba(47,168,106,.4)' : 'rgba(255,255,255,.2)'}`,
                  }}
                >
                  {branch.is_active ? 'Active' : 'Inactive'}
                </span>
                <span
                  className="text-[10px] font-medium rounded-full px-[9px] py-[3px]"
                  style={{ background: 'rgba(255,255,255,.13)', color: 'rgba(255,255,255,.75)', border: '1px solid rgba(255,255,255,.2)' }}
                >
                  {branch.area_name} · {branch.region_desc}
                </span>
              </div>
            </div>

            {/* ── Scrollable body ── */}
            <div
              className="flex-1 overflow-y-auto"
              style={{ scrollbarWidth: 'thin', scrollbarColor: '#d0d0d8 #f0f2f6' }}
            >
              {/* Branch Details */}
              <div className="px-5 py-4 border-b border-brand-shell">
                <SectionLabel
                  title="Branch Details"
                  onEdit={() => setEditingBranch(true)}
                />
                <div className="divide-y divide-[rgba(0,0,0,.04)]">
                  {branch.address && <InfoRow label="Address" value={branch.address}/>}
                  {branch.bank_group && <InfoRow label="Group" value={branch.bank_group}/>}
                  <InfoRow label="Banking Type" value={branch.banking_type === 'CONVENTIONAL' ? 'Conventional' : 'Islamic'}/>
                  <InfoRow label="Created" value={fmtDate(branch.created_at)}/>
                  <InfoRow label="Last Updated" value={fmtDate(branch.updated_at)}/>
                </div>
              </div>

              {/* Geography chain */}
              <div className="px-5 py-4 border-b border-brand-shell">
                <SectionLabel title="Geography"/>
                <div className="divide-y divide-[rgba(0,0,0,.04)]">
                  <InfoRow label="City"     value={branch.city_name}/>
                  <InfoRow label="Tehsil"   value={branch.tehsil_name}/>
                  <InfoRow label="District" value={branch.district_name}/>
                  <InfoRow label="Division" value={branch.division_name}/>
                  <InfoRow label="Province" value={branch.province_name}/>
                </div>
              </div>

              {/* Accounts */}
              <div className="px-5 py-4">
                <SectionLabel title={`Accounts (${accounts.length})`}/>

                {accounts.length === 0 ? (
                  <p className="text-[11px] text-brand-textFaint py-2">No utility accounts on record.</p>
                ) : (
                  <div className="space-y-[6px] mt-2">
                    {accounts.map(acct => {
                      const isExpanded = expandedAccountId === acct.account_id;
                      const bills = accountBills[acct.account_id] ?? [];
                      const billsLoading = loadingBills[acct.account_id] ?? false;

                      return (
                        <div
                          key={acct.account_id}
                          className="rounded-[12px] border border-brand-border overflow-hidden"
                        >
                          {/* Account header row */}
                          <div
                            onClick={() => handleAccountToggle(acct.account_id)}
                            className="flex items-center gap-3 px-3 py-[9px] bg-brand-shell cursor-pointer hover:bg-[rgba(102,126,234,.05)] transition-colors"
                          >
                            <div
                              className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-[11px] text-white flex-shrink-0"
                              style={{ background: GRADIENT }}
                            >
                              <i className="fa fa-plug"/>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-[11px] font-semibold text-brand-text truncate">
                                {acct.provider_name}
                                <span className="text-brand-textFaint font-normal"> · {acct.utility_type}</span>
                              </div>
                              <div className="text-[9px] font-mono text-brand-textFaint mt-[1px]">
                                {acct.consumer_no}
                                {!acct.is_active && <span className="ml-2 text-brand-bad">(Inactive)</span>}
                              </div>
                            </div>
                            <button
                              onClick={e => { e.stopPropagation(); setEditingAccount(acct); }}
                              className="flex-shrink-0 w-[24px] h-[24px] rounded-[6px] flex items-center justify-center text-brand-textFaint hover:bg-brand-card hover:text-brand-blueDeep transition-colors"
                              title="Edit account"
                            >
                              <i className="fa fa-pen text-[9px]"/>
                            </button>
                            <i
                              className="fa fa-chevron-down text-[9px] text-brand-textFaint transition-transform flex-shrink-0"
                              style={{ transform: isExpanded ? 'rotate(180deg)' : '' }}
                            />
                          </div>

                          {/* Expanded: account details + bills */}
                          {isExpanded && (
                            <div className="px-3 py-2 bg-brand-card border-t border-brand-border">
                              {/* Account meta */}
                              <div className="divide-y divide-[rgba(0,0,0,.04)] mb-3">
                                {acct.reference_no && (
                                  <InfoRow label="Ref. No." value={acct.reference_no} mono/>
                                )}
                                {acct.account_label && (
                                  <InfoRow label="Label" value={acct.account_label}/>
                                )}
                                <InfoRow label="Billing" value={acct.billing_cycle}/>
                                {acct.provider_gst_no && (
                                  <InfoRow label="Provider GST No." value={acct.provider_gst_no} mono/>
                                )}
                              </div>

                              {/* Recent bills */}
                              <div className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[0.8px] mb-[6px]">
                                Recent Bills
                              </div>
                              {billsLoading ? (
                                <div className="py-2 flex items-center gap-2 text-[10px] text-brand-textFaint">
                                  <i className="fa fa-spinner fa-spin text-[10px]"/>
                                  Loading…
                                </div>
                              ) : bills.length === 0 ? (
                                <p className="text-[10px] text-brand-textFaint py-1">No bills recorded.</p>
                              ) : (
                                <div>
                                  {bills.slice(0, 6).map(bill => (
                                    <BillRow
                                      key={bill.bill_id}
                                      bill={bill}
                                      onOpen={setActiveBillId}
                                    />
                                  ))}
                                  {bills.length > 6 && (
                                    <div className="text-[9px] text-brand-textFaint pt-1">
                                      + {bills.length - 6} older bills — view on Bills page
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="h-4"/>
            </div>
          </>
        ) : null}
      </div>

      {/* Branch edit modal — z-[60], above the drawer panel (z-50) */}
      {editingBranch && branch && (
        <BranchEditModal
          branch={branch}
          onClose={() => setEditingBranch(false)}
          onSuccess={handleBranchEditSuccess}
        />
      )}

      {/* Account edit modal — z-[60] */}
      {editingAccount && (
        <AccountEditModal
          account={editingAccount}
          onClose={() => setEditingAccount(null)}
          onSuccess={handleAccountEditSuccess}
        />
      )}

      {/* Elevated bill detail drawer — z-indexes 70–100, safely above this drawer */}
      {activeBillId && (
        <BillDetailDrawer
          billId={activeBillId}
          onClose={() => setActiveBillId(null)}
          onStatusChange={() => {}}
          elevated
        />
      )}

      {/* Success toast */}
      {toast && <Toast message={toast} onDone={() => setToast(null)}/>}
    </>,
    document.body,
  );
}
