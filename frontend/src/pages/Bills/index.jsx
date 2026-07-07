import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getBills } from '../../api/bills';
import { getAreas } from '../../api/areas';
import { getProviders } from '../../api/providers';
import { fmtAmount, fmtPeriod } from '../../utils/format';
import Sidebar from '../Dashboard/components/Sidebar';
import NotesPanel from '../../components/NotesPanel';
import AlertsPanel from '../../components/AlertsPanel';
import UserAvatarMenu from '../../components/UserAvatarMenu';
import MarkPaidModal from '../../components/MarkPaidModal';
import BulkMarkPaidModal from '../../components/BulkMarkPaidModal';
import Toast from '../../components/Toast';
import BillDetailDrawer from './components/BillDetailDrawer';
import MultiSelect from '../../components/MultiSelect';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';
const MONTH_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 6 }, (_, i) => CURRENT_YEAR - i);

// ── Status pill ───────────────────────────────────────────────────────────────

const STATUS_CFG = {
  PAID:    { label: 'Paid',    bg: 'rgba(47,168,106,.12)',  color: '#2FA86A' },
  UNPAID:  { label: 'Unpaid',  bg: 'rgba(102,126,234,.12)', color: '#667eea' },
  OVERDUE: { label: 'Overdue', bg: 'rgba(222,75,69,.12)',   color: '#DE4B45' },
};

function StatusPill({ status }) {
  const cfg = STATUS_CFG[status] ?? { label: status ?? '—', bg: 'rgba(0,0,0,.06)', color: '#6b7280' };
  return (
    <span
      className="inline-flex items-center gap-[5px] text-[10px] font-bold rounded-full px-[9px] py-[3px] whitespace-nowrap"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      <span className="w-[5px] h-[5px] rounded-full flex-shrink-0 opacity-80" style={{ background: cfg.color }}/>
      {cfg.label}
    </span>
  );
}

// ── Shared dropdown select ────────────────────────────────────────────────────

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

// ── Sortable table header cell ────────────────────────────────────────────────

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

// ── Skeleton loading row ──────────────────────────────────────────────────────

function SkeletonRow() {
  const widths = [130, 80, 90, 75, 65, 55, 55, 50, 70, 60, 55];
  return (
    <tr className="border-b border-brand-shell">
      <td className="px-3 py-[12px]">
        <div className="h-[14px] w-[14px] bg-brand-shell rounded animate-pulse"/>
      </td>
      <td className="px-4 py-[12px]">
        <div className="h-[12px] w-[130px] bg-brand-shell rounded animate-pulse mb-[5px]"/>
        <div className="h-[10px] w-[85px] bg-brand-shell rounded animate-pulse"/>
      </td>
      {widths.slice(1).map((w, i) => (
        <td key={i} className="px-4 py-[12px]">
          <div className="h-[12px] bg-brand-shell rounded animate-pulse" style={{ width: w }}/>
        </td>
      ))}
    </tr>
  );
}

// ── Pagination bar ────────────────────────────────────────────────────────────

function Pagination({ total, limit, offset, onChange }) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages  = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : offset + 1;
  const to   = Math.min(offset + limit, total);

  return (
    <div className="flex items-center justify-between px-4 py-[10px] border-t border-brand-shell flex-shrink-0">
      <span className="text-[11px] text-brand-textDim">
        {total === 0
          ? 'No results'
          : `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}`
        }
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

// ── Main page ─────────────────────────────────────────────────────────────────

export default function BillsPage() {
  const { user, isRegionalUser } = useAuth();
  const navigate       = useNavigate();
  const [searchParams] = useSearchParams();
  // id is populated when the URL is /bills/:id (nested child route) — drives the drawer.
  const { id: drawerIdParam } = useParams();
  const drawerBillId = drawerIdParam ? parseInt(drawerIdParam, 10) : null;
  const isRU = isRegionalUser();

  // Deep-link: initialise status from ?status=OVERDUE coming from Dashboard metric cards.
  const initialStatus    = searchParams.get('status')     ?? '';
  // Deep-link: ?account_id=X comes from Accounts page "View bills" action.
  const initialAccountId = searchParams.get('account_id') ?? '';
  // Deep-link: region_id + area_id carried from Dashboard filters.
  // Regional Users are always locked to their own region regardless.
  const initialRegionId  = searchParams.get('region_id') ?? (isRU ? String(user?.region_id ?? '') : '');
  const initialAreaId    = searchParams.get('area_id')   ?? '';

  // ── Data ─────────────────────────────────────────────────────────────────────
  const [bills,     setBills]     = useState([]);
  const [total,     setTotal]     = useState(0);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(null);
  const [areas,     setAreas]     = useState([]);
  const [providers, setProviders] = useState([]);

  // ── Filter / sort / page state ────────────────────────────────────────────────
  const [filters, setFilters] = useState({
    account_id:    initialAccountId,
    due_date_from: '',
    due_date_to:   '',
    search:        '',
    sort_by:       'billing_year',
    sort_dir:      'desc',
    limit:         20,
    offset:        0,
    // Array filters synced from multi-select Sets
    region_ids:    initialRegionId ? [Number(initialRegionId)] : [],
    area_ids:      initialAreaId   ? [Number(initialAreaId)]   : [],
    statuses:      initialStatus   ? [initialStatus]           : [],
    provider_ids:  [],
  });
  // Multi-select sets (override corresponding single-value filter keys)
  const [selectedRegionIds,   setSelectedRegionIds]   = useState(
    initialRegionId ? new Set([Number(initialRegionId)]) : new Set()
  );
  const [selectedAreaIds,     setSelectedAreaIds]     = useState(
    initialAreaId ? new Set([Number(initialAreaId)]) : new Set()
  );
  const [selectedStatuses,    setSelectedStatuses]    = useState(
    initialStatus ? new Set([initialStatus]) : new Set()
  );
  const [selectedProviderIds, setSelectedProviderIds] = useState(new Set());
  // Separate local state for the search input so we can debounce before hitting the API.
  const [searchInput, setSearchInput] = useState('');
  const searchTimer = useRef(null);

  // ── Selection state (for bulk mark-paid) ─────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkModal,   setBulkModal]   = useState(false);

  // ── Modal / toast (for table-level mark-paid) ─────────────────────────────────
  const [modal, setModal] = useState(null);   // BillSummary | null
  const [toast, setToast] = useState(null);   // string | null

  // ── Derived: regions + cascading areas ───────────────────────────────────────
  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([region_id, region_desc]) => ({ region_id, region_desc }));
  }, [areas]);

  const visibleAreas = useMemo(
    () => selectedRegionIds.size > 0
      ? areas.filter(a => selectedRegionIds.has(a.region_id))
      : areas,
    [areas, selectedRegionIds],
  );

  // Label shown in place of the region dropdown for Regional Users
  const lockedRegionDesc = useMemo(() => {
    if (!isRU) return null;
    const rid = user?.region_id ?? null;
    return areas.find(a => a.region_id === rid)?.region_desc ?? null;
  }, [isRU, areas, user?.region_id]);

  const hasActiveFilters = !!(
    selectedStatuses.size || filters.account_id || selectedRegionIds.size || selectedAreaIds.size ||
    selectedProviderIds.size || filters.due_date_from || filters.due_date_to || searchInput
  );

  const sort = { by: filters.sort_by, dir: filters.sort_dir };

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

  // ── Load reference data (areas + providers) on mount ─────────────────────────
  useEffect(() => {
    Promise.all([getAreas(), getProviders()])
      .then(([a, p]) => { setAreas(a); setProviders(p); })
      .catch(() => {});
  }, []);

  // ── Sync multi-select sets into filters ──────────────────────────────────────
  useEffect(() => {
    setFilters(f => ({
      ...f,
      region_ids:   [...selectedRegionIds],
      area_ids:     [...selectedAreaIds],
      statuses:     [...selectedStatuses],
      provider_ids: [...selectedProviderIds],
      offset:       0,
    }));
  }, [selectedRegionIds, selectedAreaIds, selectedStatuses, selectedProviderIds]);

  // ── Load bills whenever filters change ───────────────────────────────────────
  const fetchBills = useCallback(async (f) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getBills({
        account_id:    f.account_id    || undefined,
        region_ids:    f.region_ids,
        area_ids:      f.area_ids,
        statuses:      f.statuses,
        provider_ids:  f.provider_ids,
        due_date_from: f.due_date_from || undefined,
        due_date_to:   f.due_date_to   || undefined,
        search:        f.search        || undefined,
        sort_by:       f.sort_by,
        sort_dir:      f.sort_dir,
        limit:         f.limit,
        offset:        f.offset,
      });
      setBills(data.items);
      setTotal(data.total);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedIds(new Set()); // clear selection whenever filters/page changes
    fetchBills(filters);
  }, [filters, fetchBills]);

  // ── Filter handlers ───────────────────────────────────────────────────────────

  function setFilter(key, value) {
    setFilters(f => ({ ...f, [key]: value, offset: 0 }));
  }

  function handleRegionChange(newSet) {
    setSelectedRegionIds(newSet);
    setSelectedAreaIds(new Set()); // reset areas when region changes
  }

  function handleSearchChange(val) {
    setSearchInput(val);
    // Debounce: wait 350 ms of quiet before firing the API call.
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setFilters(f => ({ ...f, search: val, offset: 0 }));
    }, 350);
  }

  function clearFilters() {
    setSearchInput('');
    clearTimeout(searchTimer.current);
    setSelectedRegionIds(new Set());
    setSelectedAreaIds(new Set());
    setSelectedStatuses(new Set());
    setSelectedProviderIds(new Set());
    setFilters(f => ({
      ...f,
      account_id: '',
      region_ids: [], area_ids: [], statuses: [], provider_ids: [],
      due_date_from: '', due_date_to: '', search: '', offset: 0,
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

  // ── Table-level mark-paid (optimistic) ───────────────────────────────────────
  function handleTablePaidSuccess(billId) {
    setBills(prev => prev.map(b =>
      b.bill_id === billId ? { ...b, current_status: 'PAID' } : b
    ));
    setModal(null);
    setToast('Bill successfully marked as Paid');
  }

  // ── Bulk mark-paid success ────────────────────────────────────────────────────
  function handleBulkPaidSuccess({ succeeded, already_paid, failed }) {
    setBills(prev => prev.map(b =>
      succeeded.includes(b.bill_id) ? { ...b, current_status: 'PAID' } : b
    ));
    setSelectedIds(new Set());
    setBulkModal(false);
    const n = succeeded.length;
    const skipped = already_paid.length;
    const parts = [];
    if (n)       parts.push(`${n} bill${n !== 1 ? 's' : ''} marked as Paid`);
    if (skipped) parts.push(`${skipped} already Paid`);
    if (failed.length) parts.push(`${failed.length} failed`);
    setToast(parts.join(' · '));
  }

  // ── Drawer status sync: called by BillDetailDrawer after mark-paid ────────────
  // Updates the matching table row so it reflects PAID immediately on drawer close.
  function handleDrawerStatusChange(billId) {
    setBills(prev => prev.map(b =>
      b.bill_id === billId ? { ...b, current_status: 'PAID' } : b
    ));
  }

  // ── Drawer close: navigate back to /bills, preserving all filter state ────────
  // replace:true avoids adding an extra /bills entry on top of /bills/:id in history.
  function handleDrawerClose() {
    navigate('/bills', { replace: true });
  }

  return (
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
        <Sidebar/>

        <main
          className="flex flex-col flex-1 min-w-0 overflow-hidden"
          style={{ padding: '26px 22px 18px' }}
        >
          {/* Error banner */}
          {error && (
            <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[11px] mb-3 flex-shrink-0 flex items-center gap-2">
              <i className="fa fa-exclamation-circle"/>
              <span>{error}</span>
              <button className="underline ml-1" onClick={() => fetchBills(filters)}>Retry</button>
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
                  Bills Management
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
              <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>
              <AlertsPanel/>
              <UserAvatarMenu initials={initials}/>
            </div>
          </div>

          {/* ── Filter bar ── */}
          <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 mb-3 flex-shrink-0 shadow-[0_2px_8px_rgba(26,26,46,.04)]">
            {/* Dismissible chip shown when deep-linked from Accounts page */}
            {filters.account_id && (
              <div className="flex items-center gap-[6px] bg-[rgba(102,126,234,.1)] border border-[rgba(102,126,234,.2)] rounded-full pl-[10px] pr-[6px] py-[4px] flex-shrink-0">
                <i className="fa fa-plug text-[9px] text-brand-blueDeep"/>
                <span className="text-[10px] font-semibold text-brand-blueDeep">
                  Account #{filters.account_id}
                </span>
                <button
                  onClick={() => setFilter('account_id', '')}
                  className="w-[16px] h-[16px] rounded-full flex items-center justify-center hover:bg-[rgba(102,126,234,.2)] transition-colors"
                >
                  <i className="fa fa-times text-[8px] text-brand-blueDeep"/>
                </button>
              </div>
            )}
            <MultiSelect
              options={[
                { value: 'UNPAID',  label: 'Unpaid'  },
                { value: 'OVERDUE', label: 'Overdue' },
                { value: 'PAID',    label: 'Paid'    },
              ]}
              selected={selectedStatuses}
              onChange={setSelectedStatuses}
              placeholder="All Statuses"
              style={{ width: 140 }}
            />

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {isRU ? (
              <div className="flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[11px] text-brand-textDim flex-shrink-0 select-none">
                <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
                <span>{lockedRegionDesc ?? `Region ${user?.region_id}`}</span>
              </div>
            ) : (
              <MultiSelect
                options={regions.map(r => ({ value: r.region_id, label: r.region_desc }))}
                selected={selectedRegionIds}
                onChange={handleRegionChange}
                placeholder="All Regions"
                searchable
                style={{ width: 148 }}
              />
            )}
            <MultiSelect
              options={visibleAreas.map(a => ({ value: a.area_id, label: a.area_name }))}
              selected={selectedAreaIds}
              onChange={setSelectedAreaIds}
              placeholder="All Areas"
              searchable
              style={{ width: 140 }}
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

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <div className="flex items-center gap-[6px] flex-shrink-0">
              <span className="text-[10px] text-brand-textFaint">From</span>
              <input
                type="date"
                value={filters.due_date_from}
                onChange={e => setFilter('due_date_from', e.target.value)}
                className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none focus:border-brand-blueDeep transition-[border-color]"
                style={{ width: 138 }}
              />
            </div>
            <div className="flex items-center gap-[6px] flex-shrink-0">
              <span className="text-[10px] text-brand-textFaint">To</span>
              <input
                type="date"
                value={filters.due_date_to}
                onChange={e => setFilter('due_date_to', e.target.value)}
                className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none focus:border-brand-blueDeep transition-[border-color]"
                style={{ width: 138 }}
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <div className="relative flex-1 min-w-[140px]">
              <i className="fa fa-search absolute left-[10px] top-1/2 -translate-y-1/2 text-[10px] text-brand-textFaint pointer-events-none"/>
              <input
                type="text"
                value={searchInput}
                onChange={e => handleSearchChange(e.target.value)}
                placeholder="Search branch or consumer no."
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
                    <th className="px-3 py-[10px] text-left" style={{ width: 36 }}>
                      {(() => {
                        const selectableBills = bills.filter(b => b.current_status !== 'PAID');
                        const allSelected = selectableBills.length > 0 && selectableBills.every(b => selectedIds.has(b.bill_id));
                        const someSelected = selectableBills.some(b => selectedIds.has(b.bill_id));
                        return (
                          <input
                            type="checkbox"
                            checked={allSelected}
                            ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                            onChange={() => {
                              if (allSelected) {
                                setSelectedIds(new Set());
                              } else {
                                setSelectedIds(new Set(selectableBills.map(b => b.bill_id)));
                              }
                            }}
                            className="w-[14px] h-[14px] rounded cursor-pointer accent-[#667eea]"
                          />
                        );
                      })()}
                    </th>
                    <SortTh col="branch_name"    label="Branch"     sort={sort} onSort={handleSort} style={{ width: 190, paddingLeft: 16 }}/>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-left whitespace-nowrap" style={{ width: 110 }}>DISCO</th>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-left whitespace-nowrap" style={{ width: 115 }}>Consumer No.</th>
                    <SortTh col="amount_payable" label="Total Bill" sort={sort} onSort={handleSort} align="right" style={{ width: 105 }}/>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 80 }}>GST</th>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 78 }}>Inc. Tax</th>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 80 }}>Arrears</th>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 72 }}>Units</th>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 95 }}>Curr. Exp.</th>
                    <SortTh col="status"         label="Status"     sort={sort} onSort={handleSort} style={{ width: 88 }}/>
                    <th className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-right whitespace-nowrap" style={{ width: 100 }}>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    Array.from({ length: 8 }, (_, i) => <SkeletonRow key={i}/>)

                  ) : bills.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-[52px] text-center">
                        <div
                          className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mx-auto mb-3"
                          style={{ background: 'rgba(102,126,234,.08)' }}
                        >
                          <i className="fa fa-file-invoice-dollar text-[20px] text-brand-blueDeep"/>
                        </div>
                        <div className="text-[13px] font-semibold text-brand-text mb-[4px]">
                          No bills match these filters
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

                  ) : bills.map(bill => (
                    <tr
                      key={bill.bill_id}
                      onClick={() => navigate(`/bills/${bill.bill_id}`)}
                      className={`border-b border-brand-shell cursor-pointer transition-colors group ${selectedIds.has(bill.bill_id) ? 'bg-[rgba(102,126,234,.05)]' : 'hover:bg-[rgba(102,126,234,.025)]'}`}
                    >
                      <td className="px-3 py-[11px]" onClick={e => e.stopPropagation()}>
                        {bill.current_status !== 'PAID' && (
                          <input
                            type="checkbox"
                            checked={selectedIds.has(bill.bill_id)}
                            onChange={() => setSelectedIds(prev => {
                              const next = new Set(prev);
                              next.has(bill.bill_id) ? next.delete(bill.bill_id) : next.add(bill.bill_id);
                              return next;
                            })}
                            className="w-[14px] h-[14px] rounded cursor-pointer accent-[#667eea]"
                          />
                        )}
                      </td>
                      <td className="px-4 py-[11px]">
                        <div className="text-[12px] font-semibold text-brand-text group-hover:text-brand-blueDeep transition-colors leading-tight truncate max-w-[160px]">
                          {bill.branch_name}
                        </div>
                        <div className="text-[10px] text-brand-textFaint mt-[2px]">
                          {bill.branch_code} · {fmtPeriod(bill.billing_year, bill.billing_month)}
                        </div>
                      </td>
                      <td className="px-4 py-[11px] text-[11px] text-brand-textDim whitespace-nowrap">
                        {bill.provider_name}
                      </td>
                      <td className="px-4 py-[11px]">
                        <span className="text-[11px] font-mono text-brand-text">{bill.consumer_no}</span>
                      </td>
                      <td className="px-4 py-[11px] text-right">
                        <span className="text-[12px] font-bold text-brand-text font-mono tabular-nums">
                          {fmtAmount(bill.amount_payable)}
                        </span>
                      </td>
                      <td className="px-4 py-[11px] text-right text-[11px] text-brand-textDim font-mono tabular-nums">
                        {fmtAmount(bill.gst_amount)}
                      </td>
                      <td className="px-4 py-[11px] text-right text-[11px] text-brand-textDim font-mono tabular-nums">
                        {fmtAmount(bill.income_tax_amount)}
                      </td>
                      <td className="px-4 py-[11px] text-right text-[11px] text-brand-textDim font-mono tabular-nums">
                        {fmtAmount(bill.arrears)}
                      </td>
                      <td className="px-4 py-[11px] text-right text-[11px] text-brand-textDim tabular-nums">
                        {bill.units_consumed != null
                          ? Number(bill.units_consumed).toLocaleString('en-PK', { maximumFractionDigits: 0 })
                          : '—'
                        }
                      </td>
                      <td className="px-4 py-[11px] text-right text-[11px] text-brand-textDim font-mono tabular-nums">
                        {fmtAmount(bill.current_expense)}
                      </td>
                      <td className="px-4 py-[11px]">
                        <StatusPill status={bill.current_status}/>
                      </td>
                      {/* stopPropagation so the "Mark Paid" button doesn't also open the drawer */}
                      <td className="px-4 py-[11px] text-right" onClick={e => e.stopPropagation()}>
                        {bill.current_status !== 'PAID' && (
                          <button
                            onClick={() => setModal(bill)}
                            className="text-[10px] font-bold px-[10px] py-[5px] rounded-[8px] text-white hover:opacity-85 transition-opacity"
                            style={{ background: GRADIENT }}
                          >
                            Mark Paid
                          </button>
                        )}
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
        {/* ── Bulk action bar ── */}
        {selectedIds.size > 0 && (
          <div
            className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 px-5 py-3 rounded-[18px] shadow-[0_8px_32px_rgba(0,0,0,.22)] z-50"
            style={{ background: 'rgba(22,22,42,.96)', backdropFilter: 'blur(10px)' }}
          >
            <div className="flex items-center gap-2">
              <span
                className="text-[12px] font-bold text-white px-[9px] py-[2px] rounded-full"
                style={{ background: GRADIENT }}
              >
                {selectedIds.size}
              </span>
              <span className="text-[12px] text-white/80">
                bill{selectedIds.size !== 1 ? 's' : ''} selected
              </span>
            </div>
            <div className="w-px h-[20px] bg-white/20"/>
            <button
              onClick={() => setBulkModal(true)}
              className="flex items-center gap-2 text-[12px] font-bold text-white px-4 py-[7px] rounded-[10px] transition-opacity hover:opacity-85"
              style={{ background: GRADIENT }}
            >
              <i className="fa fa-check-double text-[10px]"/>
              Mark as Paid
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-colors"
            >
              <i className="fa fa-times text-[11px]"/>
            </button>
          </div>
        )}
        </main>

      {/* Table-level mark-paid modal */}
      {modal && (
        <MarkPaidModal
          bill={modal}
          onClose={() => setModal(null)}
          onSuccess={handleTablePaidSuccess}
        />
      )}

      {/* Bulk mark-paid modal */}
      {bulkModal && (
        <BulkMarkPaidModal
          count={selectedIds.size}
          billIds={[...selectedIds]}
          onClose={() => setBulkModal(false)}
          onSuccess={handleBulkPaidSuccess}
        />
      )}

      {/* Table-level success toast */}
      {toast && <Toast message={toast} onDone={() => setToast(null)}/>}

      {/* Slide-over drawer — rendered when URL is /bills/:id */}
      {drawerBillId && (
        <BillDetailDrawer
          billId={drawerBillId}
          onClose={handleDrawerClose}
          onStatusChange={handleDrawerStatusChange}
        />
      )}
    </div>
  );
}
