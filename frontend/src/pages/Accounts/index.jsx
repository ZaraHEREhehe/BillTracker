/**
 * Accounts page — all utility accounts across all branches.
 *
 * Visual identity: provider monogram badges (deterministic color per utility provider)
 * + scrape health pills with hover tooltips showing the last 3 scrape jobs.
 * Table-first layout mirrors the Bills page so power users can scan and sort
 * by branch, health, or last-bill date without jumping to branch drill-down.
 */
import { useState, useEffect, useRef, useCallback, Fragment } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getAccounts } from '../../api/accounts';
import { retryJob } from '../../api/scraping';
import Toast from '../../components/Toast';
import { getBills } from '../../api/bills';
import MultiSelect from '../../components/MultiSelect';
import { getProviders } from '../../api/providers';
import AccountEditModal from './components/AccountEditModal';
import BillDetailDrawer from '../Bills/components/BillDetailDrawer';
import ScrapeHealthPill from './components/ScrapeHealthPill';
import BranchSelector from './components/BranchSelector';
import AddAccountModal from './components/AddAccountModal';
import AccountsBulkUploadModal from './components/BulkUploadModal';
import AddBranchModal from '../Branches/components/AddBranchModal';
import BulkUploadModal from '../Branches/components/BulkUploadModal';
import AddDataModal from './components/AddDataModal';
import DraggableTableHead, { orderColumns } from '../../components/table/DraggableTableHead';
import useColumnOrder from '../../components/table/useColumnOrder';
import Pagination from '../../components/table/Pagination';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

// ── Provider monogram color palette ──────────────────────────────────────────
// Colors are assigned by (provider_id - 1) % 8 so each utility provider is visually
// consistent across the entire app without any server-side configuration.

const PROVIDER_COLORS = [
  { bg: 'rgba(102,126,234,.12)', color: '#667eea' },
  { bg: 'rgba(47,168,106,.12)',  color: '#2FA86A' },
  { bg: 'rgba(222,75,69,.12)',   color: '#DE4B45' },
  { bg: 'rgba(245,158,11,.12)',  color: '#D69A1F' },
  { bg: 'rgba(16,185,129,.12)',  color: '#10B981' },
  { bg: 'rgba(139,92,246,.12)',  color: '#8B5CF6' },
  { bg: 'rgba(236,72,153,.12)',  color: '#EC4899' },
  { bg: 'rgba(14,165,233,.12)',  color: '#0EA5E9' },
];

function getProviderColor(providerId) {
  return PROVIDER_COLORS[(providerId - 1) % PROVIDER_COLORS.length];
}

// ── Shared UI pieces ──────────────────────────────────────────────────────────

function FilterSelect({ value, onChange, placeholder, options, style }) {
  return (
    <div className="relative flex-shrink-0" style={style}>
      <select
        value={value}
        onChange={onChange}
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[10px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
      >
        <option value="">{placeholder}</option>
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <i className="fa fa-chevron-down absolute right-[8px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
    </div>
  );
}

function SkeletonRow() {
  return (
    <tr className="border-b border-brand-shell">
      <td className="px-4 py-[12px]">
        <div className="flex items-center gap-[10px]">
          <div className="w-[34px] h-[34px] rounded-[10px] bg-brand-shell animate-pulse flex-shrink-0"/>
          <div>
            <div className="h-[12px] w-[120px] bg-brand-shell rounded animate-pulse mb-[5px]"/>
            <div className="h-[10px] w-[80px] bg-brand-shell rounded animate-pulse"/>
          </div>
        </div>
      </td>
      {[130, 90, 80, 90, 60, 80, 70].map((w, i) => (
        <td key={i} className="px-4 py-[12px]">
          <div className="h-[12px] bg-brand-shell rounded animate-pulse" style={{ width: w }}/>
        </td>
      ))}
    </tr>
  );
}

// ── Provider monogram badge ───────────────────────────────────────────────────

function ProviderBadge({ provider_id, provider_name }) {
  const { bg, color } = getProviderColor(provider_id);
  const initials = provider_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('');
  return (
    <div
      className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center text-[10px] font-extrabold flex-shrink-0 select-none"
      style={{ background: bg, color }}
      title={provider_name}
    >
      {initials}
    </div>
  );
}

// ── Billing cycle pill ────────────────────────────────────────────────────────

const CYCLE_LABEL = { MONTHLY: 'Monthly', BIMONTHLY: 'Bi-Monthly', QUARTERLY: 'Quarterly' };

const BILL_STATUS_CFG = {
  PAID:    { label: 'Paid',    color: '#2FA86A', bg: 'rgba(47,168,106,.12)'  },
  UNPAID:  { label: 'Unpaid',  color: '#667eea', bg: 'rgba(102,126,234,.12)' },
  OVERDUE: { label: 'Overdue', color: '#DE4B45', bg: 'rgba(222,75,69,.12)'   },
};

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// ── Main table column ids (order persisted via useColumnOrder) ────────────────
const ACCOUNTS_COLUMN_IDS = [
  'branch', 'consumer_no', 'branch_details', 'utility_type',
  'bill_count', 'scrape_health', 'actions',
];

// ── Inline expanded bills (shown under an account row) ────────────────────────

function ExpandedBills({ loading, bills, onBillClick }) {
  if (loading) {
    return (
      <div className="grid gap-[6px]" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[40px] rounded-[10px] bg-brand-shell animate-pulse"/>)}
      </div>
    );
  }
  if (!bills.length) {
    return <div className="text-[10px] text-brand-textFaint py-2 pl-1">No bills recorded for this account.</div>;
  }
  return (
    <div>
      <div className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[0.6px] mb-[7px] pl-1">
        Recent bills
      </div>
      <div className="grid gap-[6px]" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
        {bills.map(bill => {
          const cfg = BILL_STATUS_CFG[bill.current_status] ?? { label: bill.current_status, color: '#9ca3af', bg: 'rgba(156,163,175,.12)' };
          return (
            <button
              key={bill.bill_id}
              onClick={() => onBillClick(bill.bill_id)}
              className="flex items-center justify-between gap-2 px-[10px] py-[7px] rounded-[10px] bg-brand-card border border-brand-border hover:border-brand-blueDeep hover:bg-[rgba(102,126,234,.04)] transition-colors text-left group"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-brand-text">
                  {MONTH_NAMES[(bill.billing_month ?? 1) - 1]} {bill.billing_year}
                </div>
                <div className="text-[9px] text-brand-textFaint tabular-nums">Rs.{Number(bill.amount_payable ?? 0).toLocaleString()}</div>
              </div>
              <span className="text-[8px] font-bold px-[7px] py-[2px] rounded-full flex-shrink-0" style={{ background: cfg.bg, color: cfg.color }}>
                {cfg.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AccountsPage({ embedded = false }) {
  const { user, isSuperAdmin }   = useAuth();
  // ── Data ──────────────────────────────────────────────────────────────────
  const [accounts,  setAccounts]  = useState([]);
  const [total,     setTotal]     = useState(0);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(null);
  const [providers, setProviders] = useState([]);

  // ── Filter / sort / page ──────────────────────────────────────────────────
  const [filters, setFilters] = useState({
    branch_id:             '',
    branch_name:           '',   // display-only (not sent to API)
    provider_id:           '',
    provider_ids:          [],
    is_active:             '',
    billing_cycle:         [],
    scrape_health:         [],
    recently_changed_days: '',
    search:                '',
    sort_by:               'branch_name',
    sort_dir:              'asc',
    limit:                 20,
    offset:                0,
  });
  const [searchInput,       setSearchInput]       = useState('');
  const [selectedProviderIds, setSelectedProviderIds] = useState(new Set());
  const [selectedBillingCycles, setSelectedBillingCycles] = useState(new Set());
  const [selectedScrapeHealths, setSelectedScrapeHealths] = useState(new Set());
  const searchTimer = useRef(null);

  // ── Edit modal ─────────────────────────────────────────────────────────────
  const [editing,              setEditing]              = useState(null);   // AccountSummary | null
  const [showDataModal,        setShowDataModal]        = useState(false);  // merged add account/branch modal
  const [dataModalTab,         setDataModalTab]         = useState('account'); // 'account' | 'branch'
  const [showAddAccountModal,  setShowAddAccountModal]  = useState(false);
  const [showBulkAccountsUpload, setShowBulkAccountsUpload] = useState(false);
  const [showAddBranchModal,   setShowAddBranchModal]   = useState(false);
  const [showBulkBranchesUpload, setShowBulkBranchesUpload] = useState(false);
  const [toast,                setToast]                = useState(null);   // success/error messages
  const [retryingJobId,        setRetryingJobId]        = useState(null);   // job currently being retried
  // Inline drill-down: expand an account row to reveal its recent bills — no modal,
  // no round-trip to the branch drawer. One open at a time; bills cached per account.
  const [expandedId,    setExpandedId]    = useState(null);
  const [expandBills,   setExpandBills]   = useState({});   // { [accountId]: BillSummary[] }
  const [expandLoading, setExpandLoading] = useState({});
  const [activeBillId,  setActiveBillId]  = useState(null); // bill drawer opened from an inline row

  const hasActiveFilters = !!(
    filters.branch_id || selectedProviderIds.size || filters.is_active ||
    selectedBillingCycles.size || selectedScrapeHealths.size ||
    filters.recently_changed_days || searchInput
  );

  const sort = { by: filters.sort_by, dir: filters.sort_dir };

  // ── Column order (drag-to-reorder, persisted for this session) ─────────────
  const [order, moveColumn, resetColumnOrder] = useColumnOrder('accounts-table-columns', ACCOUNTS_COLUMN_IDS);

  // ── Load providers once ────────────────────────────────────────────────────
  useEffect(() => {
    getProviders().then(setProviders).catch(() => {});
  }, []);

  // ── Load accounts ──────────────────────────────────────────────────────────
  const fetchAccounts = useCallback(async (f) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAccounts({
        branch_id:             f.branch_id             || undefined,
        provider_ids:          f.provider_ids          ?? [],
        is_active:             f.is_active !== ''      ? f.is_active : undefined,
        billing_cycle:         f.billing_cycle         ?? [],
        scrape_health:         f.scrape_health         ?? [],
        has_bills:             f.has_bills             ?? [],
        recently_changed_days: f.recently_changed_days || undefined,
        search:                f.search               || undefined,
        sort_by:               f.sort_by,
        sort_dir:              f.sort_dir,
        limit:                 f.limit,
        offset:                f.offset,
      });
      setAccounts(data.items);
      setTotal(data.total);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setFilters(f => ({ ...f, provider_ids: [...selectedProviderIds], provider_id: '', offset: 0 }));
  }, [selectedProviderIds]);

  useEffect(() => {
    setFilters(f => ({ ...f, billing_cycle: [...selectedBillingCycles], offset: 0 }));
  }, [selectedBillingCycles]);

  useEffect(() => {
    setFilters(f => ({ ...f, scrape_health: [...selectedScrapeHealths], offset: 0 }));
  }, [selectedScrapeHealths]);

  useEffect(() => { fetchAccounts(filters); }, [filters, fetchAccounts]);

  // ── Filter helpers ─────────────────────────────────────────────────────────

  function setFilter(key, value) {
    setFilters(f => ({ ...f, [key]: value, offset: 0 }));
  }

  function handleSearchChange(val) {
    setSearchInput(val);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setFilters(f => ({ ...f, search: val, offset: 0 }));
    }, 350);
  }

  function clearFilters() {
    setSearchInput('');
    clearTimeout(searchTimer.current);
    setSelectedProviderIds(new Set());
    setSelectedBillingCycles(new Set());
    setSelectedScrapeHealths(new Set());
    setFilters(f => ({
      ...f,
      branch_id: '', branch_name: '', provider_id: '', provider_ids: [], is_active: '',
      billing_cycle: [], scrape_health: [],
      recently_changed_days: '', search: '', offset: 0,
    }));
  }

  function handleSort(col) {
    setFilters(f => ({
      ...f,
      sort_by:  col,
      sort_dir: f.sort_by === col && f.sort_dir === 'desc' ? 'asc' : 'desc',
      offset:   0,
    }));
  }

  function handleBranchSelect(branch) {
    setFilters(f => ({ ...f, branch_id: branch.branch_id, branch_name: branch.branch_name, offset: 0 }));
  }

  function handleBranchClear() {
    setFilters(f => ({ ...f, branch_id: '', branch_name: '', offset: 0 }));
  }

  // ── After edit: update row in-place ───────────────────────────────────────
  function handleEditSuccess(updated) {
    setAccounts(prev => prev.map(a =>
      a.account_id === updated.account_id
        ? { ...a, consumer_no: updated.consumer_no, reference_no: updated.reference_no,
            billing_cycle: updated.billing_cycle, is_active: updated.is_active }
        : a
    ));
    setEditing(null);
  }

  function handleAddSuccess() {
    setShowAddModal(false);
    fetchAccounts(filters);
  }

  // ── Inline bills drill-down ────────────────────────────────────────────────
  const loadExpandBills = useCallback((accountId) => {
    setExpandLoading(p => ({ ...p, [accountId]: true }));
    return getBills({ account_id: accountId, limit: 12, sort_by: 'billing_year', sort_dir: 'desc' })
      .then(d => setExpandBills(p => ({ ...p, [accountId]: d.items })))
      .catch(() => setExpandBills(p => ({ ...p, [accountId]: [] })))
      .finally(() => setExpandLoading(p => ({ ...p, [accountId]: false })));
  }, []);

  function toggleExpand(accountId) {
    if (expandedId === accountId) { setExpandedId(null); return; }
    setExpandedId(accountId);
    if (!expandBills[accountId]) loadExpandBills(accountId);
  }

  // ── Retry scrape job ───────────────────────────────────────────────────────
  async function handleRetry(acct) {
    if (!acct.scrape_job_id) {
      setToast('No scrape job found for this account.');
      return;
    }
    setRetryingJobId(acct.scrape_job_id);
    try {
      await retryJob(acct.scrape_job_id);
      setToast(`Retrying scrape for ${acct.branch_name}…`);
      setTimeout(() => fetchAccounts(filters), 1000);
    } catch (e) {
      setToast(`Retry failed: ${e.message}`);
    } finally {
      setRetryingJobId(null);
    }
  }

  // ── Column definitions (render closures need access to state/handlers above) ─
  const columns = [
    {
      id: 'branch', label: 'Branch & Provider', sortKey: 'branch_name', sortable: true,
      width: 200, style: { paddingLeft: 16 },
      render: acct => (
        <div className="flex items-center gap-[8px]">
          <ProviderBadge
            provider_id={acct.provider_id}
            provider_name={acct.provider_name}
          />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-brand-text group-hover:text-brand-blueDeep transition-colors truncate">
              {acct.branch_name}
            </div>
            <div className="text-[9px] text-brand-textFaint mt-[1px] truncate">
              {acct.provider_name}{!acct.is_active && ' (inactive)'}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'consumer_no', label: 'Consumer No.', sortable: false, width: 120,
      render: acct => (
        <>
          <span className="text-[10px] font-mono text-brand-text">{acct.consumer_no}</span>
          {acct.reference_no && (
            <div className="text-[9px] font-mono text-brand-textFaint mt-[1px]">{acct.reference_no}</div>
          )}
        </>
      ),
    },
    {
      id: 'branch_details', label: 'Location & Code', sortable: false, width: 140,
      render: acct => (
        <>
          <div className="text-[10px] text-brand-text font-mono font-semibold">{acct.branch_code}</div>
          <div className="text-[9px] text-brand-textFaint mt-[1px]">
            {acct.area_name} · {acct.region_desc}
          </div>
        </>
      ),
    },
    {
      id: 'utility_type', label: 'Type', sortable: false, width: 100,
      render: acct => (
        <span className="inline-flex items-center text-[9px] font-bold px-[8px] py-[3px] rounded-full"
          style={{ color: PROVIDER_COLORS[(acct.provider_id - 1) % PROVIDER_COLORS.length].color,
                   background: PROVIDER_COLORS[(acct.provider_id - 1) % PROVIDER_COLORS.length].bg }}>
          {acct.utility_type}
        </span>
      ),
    },
    {
      id: 'bill_count', label: 'Bills', sortable: false, align: 'right', width: 65,
      render: acct => (
        <span className="text-[10px] text-brand-textDim tabular-nums">
          {acct.bill_count.toLocaleString()}
        </span>
      ),
    },
    {
      id: 'scrape_health', label: 'Scrape Health', sortKey: 'scrape_health', sortable: true, width: 130,
      render: acct => (
        <ScrapeHealthPill
          health={acct.scrape_health}
          accountId={acct.account_id}
        />
      ),
    },
    {
      id: 'actions', label: 'Actions', sortable: false, align: 'right', width: 145,
      render: acct => (
        <div className="flex items-center justify-end gap-[5px]">
          <button
            onClick={() => toggleExpand(acct.account_id)}
            title="View this account's bills"
            className={`h-[28px] px-[6px] rounded-[8px] text-[9px] font-semibold border transition-colors flex items-center gap-[4px] whitespace-nowrap ${
              expandedId === acct.account_id
                ? 'border-brand-blueDeep text-brand-blueDeep bg-[rgba(102,126,234,.06)]'
                : 'border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep'
            }`}
          >
            <i className={`fa fa-chevron-${expandedId === acct.account_id ? 'up' : 'down'} text-[8px]`}/>
            <span className="hidden sm:inline">Bills</span>
          </button>
          {(acct.scrape_health === 'FAILED' || acct.scrape_health === 'RETRYING') && (
            <button
              onClick={() => handleRetry(acct)}
              disabled={retryingJobId === acct.scrape_job_id}
              title="Retry scraping this account"
              className={`h-[28px] px-[6px] rounded-[8px] text-[9px] font-semibold border transition-colors flex items-center gap-[4px] whitespace-nowrap ${
                retryingJobId === acct.scrape_job_id
                  ? 'border-[#f59e0b] bg-[rgba(245,158,11,.06)] text-[#f59e0b] cursor-wait'
                  : 'border-brand-border text-brand-textDim hover:border-[#f59e0b] hover:text-[#f59e0b]'
              }`}
            >
              <i className={`fa ${retryingJobId === acct.scrape_job_id ? 'fa-spinner fa-spin' : 'fa-refresh'} text-[8px]`}/>
              <span className="hidden sm:inline">Retry</span>
            </button>
          )}
          {isSuperAdmin() && (
            <button
              onClick={() => setEditing(acct)}
              title="Edit account"
              className="h-[28px] w-[28px] rounded-[8px] text-[9px] border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors flex items-center justify-center flex-shrink-0"
            >
              <i className="fa fa-pencil-alt text-[9px]"/>
            </button>
          )}
        </div>
      ),
    },
  ];
  const orderedColumns = orderColumns(order, columns);

  return (
    <div className="flex flex-col font-sans" style={{ padding: embedded ? '0 0 18px' : '26px 22px 18px' }}>
          {error && (
            <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[10px] mb-3 flex-shrink-0 flex items-center gap-2">
              <i className="fa fa-exclamation-circle"/>
              <span>{error}</span>
              <button className="underline ml-1" onClick={() => fetchAccounts(filters)}>Retry</button>
            </div>
          )}

          {/* ── Page header ── */}
          <div className="flex items-start justify-between flex-wrap gap-[10px] mb-[18px] flex-shrink-0">
            <div>
              <div className="flex items-center gap-[10px]">
                {!embedded && (
                  <div className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px]">
                    Utility Accounts
                  </div>
                )}
                {!loading && (
                  <span
                    className="text-[9px] font-bold text-white px-[9px] py-[3px] rounded-full"
                    style={{ background: GRADIENT }}
                  >
                    {total.toLocaleString()}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Merged Add Account/Branch button — Super Admin only */}
              {isSuperAdmin() && (
                <button
                  onClick={() => setShowDataModal(true)}
                  className="flex items-center gap-[6px] h-[40px] px-[16px] rounded-[12px] text-[11px] font-bold text-white transition-all hover:opacity-90 flex-shrink-0"
                  style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
                >
                  <i className="fa fa-database text-[10px]"/>
                  Add Data
                </button>
              )}
            </div>
          </div>

          {/* ── Filter bar — search leads (proportionally wider), every dropdown
                 flex-grows to an equal share so the row fills edge to edge with no gap ── */}
          <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 mb-3 flex-shrink-0 shadow-[0_2px_8px_rgba(26,26,46,.04)]">

            <div className="relative flex-[1.6] min-w-[150px]">
              <i className="fa fa-search absolute left-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              <input
                type="text"
                value={searchInput}
                onChange={e => handleSearchChange(e.target.value)}
                placeholder="Search consumer / reference no."
                className="w-full bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[28px] pr-[10px] py-[7px] text-[10px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {/* Branch typeahead */}
            <BranchSelector
              value={filters.branch_name}
              onSelect={handleBranchSelect}
              onClear={handleBranchClear}
            />

            <div className="flex-1 min-w-0">
              <MultiSelect
                options={providers.map(p => ({ value: p.provider_id, label: p.provider_name }))}
                selected={selectedProviderIds}
                onChange={setSelectedProviderIds}
                placeholder="All Utility Providers"
                searchable
                style={{ width: '100%' }}
              />
            </div>

            <div className="flex-1 min-w-0">
              <MultiSelect
                options={[
                  { value: 'MONTHLY',   label: 'Monthly'    },
                  { value: 'BIMONTHLY', label: 'Bi-Monthly' },
                  { value: 'QUARTERLY', label: 'Quarterly'  },
                ]}
                selected={selectedBillingCycles}
                onChange={setSelectedBillingCycles}
                placeholder="Billing Cycle"
                style={{ width: '100%' }}
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <div className="flex-1 min-w-0">
              <MultiSelect
                options={[
                  { value: 'SUCCESS',  label: 'Healthy'  },
                  { value: 'FAILED',   label: 'Failed'   },
                  { value: 'RETRYING', label: 'Retrying' },
                  { value: 'RUNNING',  label: 'Running'  },
                  { value: 'NEVER',    label: 'Never run'},
                ]}
                selected={selectedScrapeHealths}
                onChange={setSelectedScrapeHealths}
                placeholder="Scrape Health"
                style={{ width: '100%' }}
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {/* Active toggle: three-state */}
            <div className="flex rounded-[10px] border border-brand-border overflow-hidden flex-shrink-0 text-[9px] font-semibold">
              {[['', 'All'], ['true', 'Active'], ['false', 'Inactive']].map(([v, label]) => (
                <button
                  key={v}
                  onClick={() => setFilter('is_active', v)}
                  className="px-[10px] py-[6px] transition-colors whitespace-nowrap"
                  style={
                    filters.is_active === v
                      ? { background: GRADIENT, color: '#fff' }
                      : { color: 'var(--brand-textDim)' }
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="flex-shrink-0 flex items-center gap-[5px] text-[10px] font-medium text-brand-textDim hover:text-brand-bad transition-colors whitespace-nowrap"
              >
                <i className="fa fa-times-circle text-[10px]"/>
                Clear
              </button>
            )}

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <button
              onClick={resetColumnOrder}
              title="Restore default column order"
              className="flex-shrink-0 w-[30px] h-[30px] rounded-[10px] flex items-center justify-center text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
            >
              <i className="fa fa-undo text-[10px]"/>
            </button>
          </div>

          {/* ── Table card ── */}
          <div className="bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" style={{ minWidth: 1080 }}>
                <DraggableTableHead
                  columns={columns}
                  order={order}
                  onReorder={moveColumn}
                  sort={sort}
                  onSort={handleSort}
                />

                <tbody>
                  {loading ? (
                    Array.from({ length: 10 }, (_, i) => <SkeletonRow key={i}/>)

                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={orderedColumns.length} className="py-[52px] text-center">
                        <div
                          className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mx-auto mb-3"
                          style={{ background: 'rgba(102,126,234,.08)' }}
                        >
                          <i className="fa fa-plug text-[19px] text-brand-blueDeep"/>
                        </div>
                        <div className="text-[12px] font-semibold text-brand-text mb-[4px]">
                          No accounts match these filters
                        </div>
                        <div className="text-[10px] text-brand-textFaint">
                          Try adjusting or clearing the filter bar above
                        </div>
                        {hasActiveFilters && (
                          <button
                            onClick={clearFilters}
                            className="mt-[10px] text-[10px] font-medium text-brand-blueDeep hover:underline"
                          >
                            Clear all filters
                          </button>
                        )}
                      </td>
                    </tr>

                  ) : accounts.map(acct => (
                    <Fragment key={acct.account_id}>
                      <tr
                        onClick={() => toggleExpand(acct.account_id)}
                        className={`border-b border-brand-shell transition-colors group cursor-pointer ${
                          expandedId === acct.account_id ? 'bg-[rgba(102,126,234,.04)]' : 'hover:bg-[rgba(102,126,234,.02)]'
                        }`}
                      >
                        {orderedColumns.map(col => (
                          <td
                            key={col.id}
                            className={col.align === 'right' ? 'px-4 py-[10px] text-right' : 'px-4 py-[10px]'}
                            onClick={col.id === 'actions' ? e => e.stopPropagation() : undefined}
                          >
                            {col.render(acct)}
                          </td>
                        ))}
                      </tr>
                      {expandedId === acct.account_id && (
                        <tr>
                          <td colSpan={orderedColumns.length} className="px-5 py-3 bg-[rgba(102,126,234,.025)] border-b border-brand-shell">
                            <ExpandedBills
                              loading={expandLoading[acct.account_id]}
                              bills={expandBills[acct.account_id] ?? []}
                              onBillClick={setActiveBillId}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              total={total}
              limit={filters.limit}
              offset={filters.offset}
              onChange={newOffset => setFilters(f => ({ ...f, offset: newOffset }))}
            />
          </div>

      {/* Edit modal — reuses the same AccountEditModal from BranchDetailDrawer */}
      {editing && (
        <AccountEditModal
          account={editing}
          onClose={() => setEditing(null)}
          onSuccess={handleEditSuccess}
        />
      )}

      {showDataModal && (
        <AddDataModal
          tab={dataModalTab}
          onTabChange={setDataModalTab}
          onClose={() => setShowDataModal(false)}
          onAddAccount={() => setShowAddAccountModal(true)}
          onBulkUploadAccounts={() => setShowBulkAccountsUpload(true)}
          onAddBranch={() => setShowAddBranchModal(true)}
          onBulkUploadBranches={() => setShowBulkBranchesUpload(true)}
        />
      )}

      {showAddAccountModal && (
        <AddAccountModal
          onClose={() => setShowAddAccountModal(false)}
          onSuccess={() => { setShowAddAccountModal(false); handleAddSuccess(); }}
        />
      )}

      {showBulkAccountsUpload && (
        <AccountsBulkUploadModal
          onClose={() => setShowBulkAccountsUpload(false)}
          onImportDone={() => { setShowBulkAccountsUpload(false); handleAddSuccess(); }}
        />
      )}

      {showAddBranchModal && (
        <AddBranchModal
          onClose={() => setShowAddBranchModal(false)}
          onSuccess={() => { setShowAddBranchModal(false); fetchAccounts(filters); }}
        />
      )}

      {showBulkBranchesUpload && (
        <BulkUploadModal
          onClose={() => setShowBulkBranchesUpload(false)}
          onImportDone={() => { setShowBulkBranchesUpload(false); fetchAccounts(filters); }}
        />
      )}

      {/* Bill detail opened from an inline expanded row */}
      {activeBillId && (
        <BillDetailDrawer
          billId={activeBillId}
          onClose={() => setActiveBillId(null)}
          onStatusChange={() => { if (expandedId) loadExpandBills(expandedId); }}
        />
      )}

      {/* Toast for retry feedback */}
      {toast && <Toast message={toast} onDone={() => setToast(null)}/>}
    </div>
  );
}
