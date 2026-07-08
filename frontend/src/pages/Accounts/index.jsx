/**
 * Accounts page — all utility accounts across all branches.
 *
 * Visual identity: provider monogram badges (deterministic color per DISCO)
 * + scrape health pills with hover tooltips showing the last 3 scrape jobs.
 * Table-first layout mirrors the Bills page so power users can scan and sort
 * by branch, health, or last-bill date without jumping to branch drill-down.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { getAccounts } from '../../api/accounts';
import { getBills } from '../../api/bills';
import MultiSelect from '../../components/MultiSelect';
import { getProviders } from '../../api/providers';
import Sidebar from '../Dashboard/components/Sidebar';
import NotesPanel from '../../components/NotesPanel';
import AlertsPanel from '../../components/AlertsPanel';
import UserAvatarMenu from '../../components/UserAvatarMenu';
import AccountEditModal from '../Branches/components/AccountEditModal';
import BranchDetailDrawer from '../Branches/components/BranchDetailDrawer';
import BillDetailDrawer from '../Bills/components/BillDetailDrawer';
import ScrapeHealthPill from './components/ScrapeHealthPill';
import BranchSelector from './components/BranchSelector';
import AddAccountModal from './components/AddAccountModal';
import AccountsBulkUploadModal from './components/BulkUploadModal';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

// ── Provider monogram color palette ──────────────────────────────────────────
// Colors are assigned by (provider_id - 1) % 8 so each DISCO is visually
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
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[11px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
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

function SortTh({ col, label, sort, onSort, align = 'left', style }) {
  const active = sort.by === col;
  return (
    <th
      onClick={() => onSort(col)}
      className={`px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] cursor-pointer select-none whitespace-nowrap transition-colors hover:text-brand-blueDeep ${align === 'right' ? 'text-right' : 'text-left'}`}
      style={style}
    >
      {label}
      {active
        ? <i className={`fa fa-chevron-${sort.dir === 'desc' ? 'down' : 'up'} ml-[5px] text-[8px] text-brand-blueDeep`}/>
        : <i className="fa fa-sort ml-[5px] text-[8px] opacity-30"/>
      }
    </th>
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

function Pagination({ total, limit, offset, onChange }) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages  = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : offset + 1;
  const to   = Math.min(offset + limit, total);
  return (
    <div className="flex items-center justify-between px-4 py-[10px] border-t border-brand-shell flex-shrink-0">
      <span className="text-[11px] text-brand-textDim">
        {total === 0 ? 'No results' : `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}`}
      </span>
      <div className="flex items-center gap-2">
        <button
          disabled={offset === 0}
          onClick={() => onChange(Math.max(0, offset - limit))}
          className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-medium border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <i className="fa fa-chevron-left text-[9px] mr-[5px]"/>Prev
        </button>
        <span className="text-[11px] text-brand-textDim tabular-nums px-1">
          {currentPage} / {totalPages}
        </span>
        <button
          disabled={offset + limit >= total}
          onClick={() => onChange(offset + limit)}
          className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-medium border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          Next<i className="fa fa-chevron-right text-[9px] ml-[5px]"/>
        </button>
      </div>
    </div>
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
      className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center text-[11px] font-extrabold flex-shrink-0 select-none"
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

// ── Account bills side-drawer ─────────────────────────────────────────────────

function AccountBillsModal({ account, onClose }) {
  const [bills,        setBills]        = useState([]);
  const [total,        setTotal]        = useState(0);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);
  const [offset,       setOffset]       = useState(0);
  const [activeBillId, setActiveBillId] = useState(null);
  const limit = 20;

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(null);
    getBills({ account_id: account.account_id, limit, offset, sort_by: 'billing_year', sort_dir: 'desc' })
      .then(data => { if (!cancelled) { setBills(data.items); setTotal(data.total); setLoading(false); } })
      .catch(e  => { if (!cancelled) { setError(e.message); setLoading(false); } });
    return () => { cancelled = true; };
  }, [account.account_id, offset]);

  const totalPages  = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;

  return createPortal(
    <>
      <div
        className="fixed inset-0"
        style={{ zIndex: 60, background: 'rgba(8,8,24,.45)', backdropFilter: 'blur(3px)' }}
        onClick={onClose}
      />
      <div
        className="fixed top-0 right-0 h-screen bg-brand-card flex flex-col overflow-hidden"
        style={{ zIndex: 61, width: 480, boxShadow: '-8px 0 40px rgba(0,0,0,.18)', borderLeft: '1px solid rgba(102,126,234,.1)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between px-5 py-4 flex-shrink-0" style={{ background: GRADIENT }}>
          <div className="min-w-0">
            <div className="text-white/60 text-[9px] font-semibold uppercase tracking-[1px]">Account Bills</div>
            <div className="text-white text-[14px] font-bold mt-[3px] font-mono truncate">{account.consumer_no}</div>
            <div className="text-white/70 text-[11px] mt-[2px] truncate">{account.branch_name} · {account.provider_name}</div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-white hover:bg-white/25 transition-colors flex-shrink-0 ml-3 mt-[2px]"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
        </div>

        {/* Bill list */}
        <div className="flex-1 overflow-y-auto px-4 py-3" style={{ scrollbarWidth: 'thin' }}>
          {error && (
            <div className="text-[11px] text-brand-bad py-4 text-center">{error}</div>
          )}
          {loading && !error && (
            <div className="space-y-2 pt-1">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="flex items-center justify-between px-3 py-[10px] rounded-xl bg-brand-shell animate-pulse">
                  <div className="h-[10px] w-[60px] bg-brand-border rounded"/>
                  <div className="flex items-center gap-2">
                    <div className="h-[10px] w-[80px] bg-brand-border rounded"/>
                    <div className="h-[18px] w-[50px] bg-brand-border rounded-full"/>
                  </div>
                </div>
              ))}
            </div>
          )}
          {!loading && !error && bills.length === 0 && (
            <div className="text-[12px] text-brand-textFaint text-center py-10">No bills found for this account</div>
          )}
          {!loading && !error && bills.map(bill => {
            const cfg = BILL_STATUS_CFG[bill.current_status] ?? { label: bill.current_status, color: '#9ca3af', bg: 'rgba(156,163,175,.12)' };
            return (
              <div
                key={bill.bill_id}
                onClick={() => setActiveBillId(bill.bill_id)}
                className="flex items-center justify-between px-3 py-[10px] rounded-xl mb-1 cursor-pointer hover:bg-[rgba(102,126,234,.05)] border border-transparent hover:border-[rgba(102,126,234,.12)] transition-all group"
              >
                <div>
                  <div className="text-[12px] font-semibold text-brand-text">
                    {MONTH_NAMES[(bill.billing_month ?? 1) - 1]} {bill.billing_year}
                  </div>
                  {bill.due_date && (
                    <div className="text-[10px] text-brand-textFaint mt-[1px]">Due {bill.due_date}</div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold tabular-nums text-brand-text">
                    Rs.{Number(bill.amount_payable ?? 0).toLocaleString()}
                  </span>
                  <span
                    className="text-[9px] font-bold px-[8px] py-[3px] rounded-full"
                    style={{ background: cfg.bg, color: cfg.color }}
                  >
                    {cfg.label}
                  </span>
                  <i className="fa fa-chevron-right text-[8px] text-brand-textFaint group-hover:text-brand-blueDeep transition-colors"/>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pagination footer */}
        {total > limit && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-brand-shell flex-shrink-0">
            <span className="text-[11px] text-brand-textFaint">{total} total · page {currentPage}/{totalPages}</span>
            <div className="flex gap-2">
              <button
                disabled={offset === 0}
                onClick={() => setOffset(o => Math.max(0, o - limit))}
                className="h-[28px] px-3 rounded-[8px] text-[10px] border border-brand-border text-brand-textDim disabled:opacity-40 hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors"
              >
                <i className="fa fa-chevron-left"/>
              </button>
              <button
                disabled={offset + limit >= total}
                onClick={() => setOffset(o => o + limit)}
                className="h-[28px] px-3 rounded-[8px] text-[10px] border border-brand-border text-brand-textDim disabled:opacity-40 hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors"
              >
                <i className="fa fa-chevron-right"/>
              </button>
            </div>
          </div>
        )}
      </div>

      {activeBillId && (
        <BillDetailDrawer
          billId={activeBillId}
          elevated
          onClose={() => setActiveBillId(null)}
          onStatusChange={() => {
            getBills({ account_id: account.account_id, limit, offset, sort_by: 'billing_year', sort_dir: 'desc' })
              .then(data => { setBills(data.items); setTotal(data.total); })
              .catch(() => {});
          }}
        />
      )}
    </>,
    document.body,
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AccountsPage() {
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
    billing_cycle:         '',
    scrape_health:         '',
    has_bills:             '',
    recently_changed_days: '',
    search:                '',
    sort_by:               'branch_name',
    sort_dir:              'asc',
    limit:                 20,
    offset:                0,
  });
  const [searchInput,       setSearchInput]       = useState('');
  const [selectedProviderIds, setSelectedProviderIds] = useState(new Set());
  const searchTimer = useRef(null);

  // ── Edit modal ─────────────────────────────────────────────────────────────
  const [editing,          setEditing]          = useState(null);   // AccountSummary | null
  const [showAddModal,     setShowAddModal]      = useState(false);
  const [showBulkUpload,   setShowBulkUpload]    = useState(false);
  const [viewBranchId,     setViewBranchId]      = useState(null);  // opens BranchDetailDrawer
  const [viewAccountBills, setViewAccountBills]  = useState(null);  // opens AccountBillsModal

  const hasActiveFilters = !!(
    filters.branch_id || selectedProviderIds.size || filters.is_active ||
    filters.billing_cycle || filters.scrape_health || filters.has_bills ||
    filters.recently_changed_days || searchInput
  );

  const sort = { by: filters.sort_by, dir: filters.sort_dir };

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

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
        billing_cycle:         f.billing_cycle         || undefined,
        scrape_health:         f.scrape_health         || undefined,
        has_bills:             f.has_bills !== ''      ? f.has_bills : undefined,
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
    setFilters(f => ({
      ...f,
      branch_id: '', branch_name: '', provider_id: '', provider_ids: [], is_active: '',
      billing_cycle: '', scrape_health: '', has_bills: '',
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

  return (
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
        <Sidebar/>

        <main
          className="flex flex-col flex-1 min-w-0 overflow-hidden"
          style={{ padding: '26px 22px 18px' }}
        >
          {error && (
            <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[11px] mb-3 flex-shrink-0 flex items-center gap-2">
              <i className="fa fa-exclamation-circle"/>
              <span>{error}</span>
              <button className="underline ml-1" onClick={() => fetchAccounts(filters)}>Retry</button>
            </div>
          )}

          {/* ── Page header ── */}
          <div className="flex items-start justify-between flex-wrap gap-[10px] mb-[18px] flex-shrink-0">
            <div>
              <div className="text-[11px] text-brand-textDim uppercase tracking-[1px]">
                Askari Bank · Utility Tracker
              </div>
              <div className="flex items-center gap-[10px] mt-[2px]">
                <div className="text-[21px] font-extrabold text-brand-text tracking-[-0.4px]">
                  Utility Accounts
                </div>
                {!loading && (
                  <span
                    className="text-[10px] font-bold text-white px-[9px] py-[3px] rounded-full"
                    style={{ background: GRADIENT }}
                  >
                    {total.toLocaleString()}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Bulk Upload + Add Account — Super Admin only */}
              {isSuperAdmin() && (<>
                <button
                  onClick={() => setShowBulkUpload(true)}
                  className="flex items-center gap-[6px] h-[36px] px-[12px] rounded-[12px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors flex-shrink-0"
                >
                  <i className="fa fa-upload text-[10px]"/>
                  Bulk Upload
                </button>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex items-center gap-[6px] h-[36px] px-[14px] rounded-[12px] text-[11px] font-bold text-white transition-opacity hover:opacity-90 flex-shrink-0"
                  style={{ background: GRADIENT, boxShadow: '0 4px 12px rgba(102,126,234,.3)' }}
                >
                  <i className="fa fa-plus text-[10px]"/>
                  Add Account
                </button>
              </>)}

              <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

              <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>
              <AlertsPanel/>

              <UserAvatarMenu initials={initials}/>
            </div>
          </div>

          {/* ── Filter bar ── */}
          <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 mb-3 flex-shrink-0 shadow-[0_2px_8px_rgba(26,26,46,.04)]">

            {/* Branch typeahead */}
            <BranchSelector
              value={filters.branch_name}
              onSelect={handleBranchSelect}
              onClear={handleBranchClear}
            />

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <MultiSelect
              options={providers.map(p => ({ value: p.provider_id, label: p.provider_name }))}
              selected={selectedProviderIds}
              onChange={setSelectedProviderIds}
              placeholder="All DISCOs"
              searchable
              style={{ width: 148 }}
            />

            <FilterSelect
              value={filters.billing_cycle}
              onChange={e => setFilter('billing_cycle', e.target.value)}
              placeholder="Billing Cycle"
              options={[
                { value: 'MONTHLY',   label: 'Monthly'    },
                { value: 'BIMONTHLY', label: 'Bi-Monthly' },
                { value: 'QUARTERLY', label: 'Quarterly'  },
              ]}
              style={{ width: 122 }}
            />

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <FilterSelect
              value={filters.scrape_health}
              onChange={e => setFilter('scrape_health', e.target.value)}
              placeholder="Scrape Health"
              options={[
                { value: 'SUCCESS',  label: 'Healthy'  },
                { value: 'FAILED',   label: 'Failed'   },
                { value: 'RETRYING', label: 'Retrying' },
                { value: 'RUNNING',  label: 'Running'  },
                { value: 'NEVER',    label: 'Never run'},
              ]}
              style={{ width: 122 }}
            />

            <FilterSelect
              value={filters.has_bills}
              onChange={e => setFilter('has_bills', e.target.value)}
              placeholder="Bills?"
              options={[
                { value: 'true',  label: 'Has bills'  },
                { value: 'false', label: 'No bills'   },
              ]}
              style={{ width: 98 }}
            />

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {/* Active toggle: three-state */}
            <div className="flex rounded-[10px] border border-brand-border overflow-hidden flex-shrink-0 text-[10px] font-semibold">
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

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {/* Search — grows to fill remaining space */}
            <div className="relative flex-1 min-w-[140px]">
              <i className="fa fa-search absolute left-[10px] top-1/2 -translate-y-1/2 text-[10px] text-brand-textFaint pointer-events-none"/>
              <input
                type="text"
                value={searchInput}
                onChange={e => handleSearchChange(e.target.value)}
                placeholder="Search consumer / reference no."
                className="w-full bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[28px] pr-[10px] py-[7px] text-[11px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
              />
            </div>

            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="flex-shrink-0 flex items-center gap-[5px] text-[11px] font-medium text-brand-textDim hover:text-brand-bad transition-colors whitespace-nowrap"
              >
                <i className="fa fa-times-circle text-[11px]"/>
                Clear
              </button>
            )}
          </div>

          {/* ── Table card ── */}
          <div className="flex-1 min-h-0 overflow-hidden bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] flex flex-col">
            <div
              className="flex-1 overflow-auto"
              style={{ scrollbarWidth: 'thin', scrollbarColor: '#d0d0d8 #f0f2f6' }}
            >
              <table className="w-full border-collapse" style={{ minWidth: 1080 }}>
                <thead>
                  <tr className="sticky top-0 z-10 bg-brand-shell border-b border-[rgba(102,126,234,.08)]">
                    <SortTh col="branch_name"   label="Branch / Provider" sort={sort} onSort={handleSort} style={{ width: 240, paddingLeft: 16 }}/>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-left whitespace-nowrap" style={{ width: 130 }}>Consumer No.</th>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-left whitespace-nowrap" style={{ width: 115 }}>Area · Region</th>
                    <SortTh col="billing_cycle" label="Cycle"        sort={sort} onSort={handleSort} style={{ width: 90 }}/>
                    <SortTh col="last_bill_date" label="Last Bill"   sort={sort} onSort={handleSort} style={{ width: 88 }}/>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 68 }}>Bills</th>
                    <SortTh col="scrape_health" label="Scrape"       sort={sort} onSort={handleSort} style={{ width: 110 }}/>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 130 }}>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    Array.from({ length: 10 }, (_, i) => <SkeletonRow key={i}/>)

                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-[52px] text-center">
                        <div
                          className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mx-auto mb-3"
                          style={{ background: 'rgba(102,126,234,.08)' }}
                        >
                          <i className="fa fa-plug text-[20px] text-brand-blueDeep"/>
                        </div>
                        <div className="text-[13px] font-semibold text-brand-text mb-[4px]">
                          No accounts match these filters
                        </div>
                        <div className="text-[11px] text-brand-textFaint">
                          Try adjusting or clearing the filter bar above
                        </div>
                        {hasActiveFilters && (
                          <button
                            onClick={clearFilters}
                            className="mt-[10px] text-[11px] font-medium text-brand-blueDeep hover:underline"
                          >
                            Clear all filters
                          </button>
                        )}
                      </td>
                    </tr>

                  ) : accounts.map(acct => (
                    <tr
                      key={acct.account_id}
                      className="border-b border-brand-shell hover:bg-[rgba(102,126,234,.02)] transition-colors group"
                    >
                      {/* Branch + provider monogram */}
                      <td className="px-4 py-[10px]">
                        <div className="flex items-center gap-[10px]">
                          <ProviderBadge
                            provider_id={acct.provider_id}
                            provider_name={acct.provider_name}
                          />
                          <div className="min-w-0">
                            <div className="text-[12px] font-semibold text-brand-text group-hover:text-brand-blueDeep transition-colors truncate">
                              {acct.branch_name}
                            </div>
                            <div className="text-[10px] text-brand-textFaint mt-[1px]">
                              {acct.branch_code} · {acct.provider_name}
                              {!acct.is_active && (
                                <span className="ml-[5px] text-[9px] text-brand-textFaint/60">(inactive)</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Consumer no. */}
                      <td className="px-4 py-[10px]">
                        <span className="text-[11px] font-mono text-brand-text">{acct.consumer_no}</span>
                        {acct.reference_no && (
                          <div className="text-[10px] font-mono text-brand-textFaint mt-[1px]">{acct.reference_no}</div>
                        )}
                      </td>

                      {/* Area · Region */}
                      <td className="px-4 py-[10px]">
                        <div className="text-[11px] text-brand-textDim truncate">{acct.area_name}</div>
                        <div className="text-[10px] text-brand-textFaint mt-[1px] truncate">{acct.region_desc}</div>
                      </td>

                      {/* Billing cycle */}
                      <td className="px-4 py-[10px]">
                        <span className="text-[11px] text-brand-textDim">
                          {CYCLE_LABEL[acct.billing_cycle] ?? acct.billing_cycle}
                        </span>
                      </td>

                      {/* Last bill */}
                      <td className="px-4 py-[10px]">
                        {acct.last_bill_year
                          ? (
                            <div className="text-[11px] text-brand-textDim tabular-nums">
                              {['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][acct.last_bill_month - 1]}
                              {' '}{acct.last_bill_year}
                            </div>
                          ) : (
                            <span className="text-[11px] text-brand-textFaint">—</span>
                          )
                        }
                      </td>

                      {/* Bill count */}
                      <td className="px-4 py-[10px] text-right">
                        <span className="text-[11px] text-brand-textDim tabular-nums">
                          {acct.bill_count.toLocaleString()}
                        </span>
                      </td>

                      {/* Scrape health pill (hover → tooltip) */}
                      <td className="px-4 py-[10px]">
                        <ScrapeHealthPill
                          health={acct.scrape_health}
                          accountId={acct.account_id}
                        />
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-[10px] text-right">
                        <div className="flex items-center justify-end gap-[6px]">
                          <button
                            onClick={() => setViewBranchId(acct.branch_id)}
                            title="View branch"
                            className="h-[28px] px-[8px] rounded-[8px] text-[10px] font-semibold border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors flex items-center gap-[5px]"
                          >
                            <i className="fa fa-building text-[9px]"/>
                            Branch
                          </button>
                          <button
                            onClick={() => setViewAccountBills(acct)}
                            title="View bills for this account"
                            className="h-[28px] px-[8px] rounded-[8px] text-[10px] font-semibold border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors flex items-center gap-[5px]"
                          >
                            <i className="fa fa-file-invoice text-[9px]"/>
                            Bills
                          </button>
                          {isSuperAdmin() && (
                            <button
                              onClick={() => setEditing(acct)}
                              title="Edit account"
                              className="h-[28px] w-[28px] rounded-[8px] text-[10px] border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors flex items-center justify-center"
                            >
                              <i className="fa fa-pencil-alt text-[9px]"/>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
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
        </main>

      {/* Edit modal — reuses the same AccountEditModal from BranchDetailDrawer */}
      {editing && (
        <AccountEditModal
          account={editing}
          onClose={() => setEditing(null)}
          onSuccess={handleEditSuccess}
        />
      )}

      {showAddModal && (
        <AddAccountModal
          onClose={() => setShowAddModal(false)}
          onSuccess={handleAddSuccess}
        />
      )}

      {showBulkUpload && (
        <AccountsBulkUploadModal
          onClose={() => setShowBulkUpload(false)}
          onImportDone={() => fetchAccounts(filters)}
        />
      )}

      {viewBranchId && (
        <BranchDetailDrawer
          branchId={viewBranchId}
          onClose={() => setViewBranchId(null)}
          onBranchUpdate={() => {}}
        />
      )}

      {viewAccountBills && (
        <AccountBillsModal
          account={viewAccountBills}
          onClose={() => setViewAccountBills(null)}
        />
      )}
    </div>
  );
}
