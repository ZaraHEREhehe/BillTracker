import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import MultiSelect from '../../components/MultiSelect';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getBranches } from '../../api/branches';
import { getAreas } from '../../api/areas';
import Sidebar from '../Dashboard/components/Sidebar';
import NotesPanel from '../../components/NotesPanel';
import AlertsPanel from '../../components/AlertsPanel';
import UserAvatarMenu from '../../components/UserAvatarMenu';
import Toast from '../../components/Toast';
import BranchDetailDrawer from './components/BranchDetailDrawer';
import AddBranchModal from './components/AddBranchModal';
import BulkUploadModal from './components/BulkUploadModal';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

// ── Health dot ────────────────────────────────────────────────────────────────
// The single deliberate design choice on this page: a tiny colored dot at the
// left edge of every row. Red = has overdue bills, green = healthy, gray = inactive.
// Users can scan 690 entries and spot problems without opening anything.

function HealthDot({ isActive, overdueCount }) {
  const color = !isActive
    ? '#cbd5e1'
    : overdueCount > 0
      ? '#DE4B45'
      : '#2FA86A';
  return (
    <div
      className="flex-shrink-0 w-[8px] h-[8px] rounded-full mt-[2px]"
      style={{ background: color, boxShadow: overdueCount > 0 && isActive ? `0 0 0 2px ${color}28` : undefined }}
    />
  );
}

// ── Badge ─────────────────────────────────────────────────────────────────────

function Badge({ children, color = '#667eea', bg }) {
  return (
    <span
      className="inline-flex items-center text-[9px] font-bold rounded-full px-[7px] py-[2px] whitespace-nowrap"
      style={{ color, background: bg ?? `${color}14` }}
    >
      {children}
    </span>
  );
}

// ── Region section header ─────────────────────────────────────────────────────

function RegionHeader({ name, count }) {
  return (
    <div className="flex items-center gap-3 px-5 py-[7px] bg-brand-shell border-b border-brand-border sticky top-0 z-[5]">
      <span className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[1.2px] whitespace-nowrap">
        {name}
      </span>
      <div className="flex-1 h-px bg-brand-border"/>
      <span className="text-[9px] text-brand-textFaint whitespace-nowrap tabular-nums">
        {count} {count === 1 ? 'branch' : 'branches'}
      </span>
    </div>
  );
}

// ── Branch row ────────────────────────────────────────────────────────────────

function BranchRow({ branch, onClick }) {
  const isConv = branch.banking_type === 'CONVENTIONAL';
  return (
    <div
      onClick={onClick}
      className="flex items-center gap-3 px-5 py-[11px] border-b border-brand-shell cursor-pointer hover:bg-[rgba(102,126,234,.03)] transition-colors group"
    >
      <HealthDot isActive={branch.is_active} overdueCount={branch.overdue_count}/>

      {/* Primary info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[12px] font-semibold text-brand-text group-hover:text-brand-blueDeep transition-colors truncate">
            {branch.branch_name}
          </span>
          {!branch.is_active && (
            <span className="text-[9px] font-bold text-brand-textFaint bg-brand-shell rounded-full px-[7px] py-[2px]">
              Inactive
            </span>
          )}
        </div>
        <div className="flex items-center gap-[6px] mt-[2px] flex-wrap">
          <span className="text-[10px] font-mono text-brand-textFaint">{branch.branch_code}</span>
          <span className="text-brand-border text-[8px]">·</span>
          <span className="text-[10px] text-brand-textFaint truncate">{branch.area_name}</span>
          <span className="text-brand-border text-[8px]">·</span>
          <span className="text-[10px] text-brand-textFaint truncate">{branch.region_desc}</span>
        </div>
      </div>

      {/* Right-side cluster */}
      <div className="flex items-center gap-[6px] flex-shrink-0">
        <Badge color={isConv ? '#667eea' : '#764ba2'}>
          {isConv ? 'Conv.' : 'Islamic'}
        </Badge>
        {branch.account_count > 0 && (
          <Badge color="#64748b" bg="rgba(100,116,139,.1)">
            <i className="fa fa-plug text-[7px] mr-[4px]"/>
            {branch.account_count}
          </Badge>
        )}
        {branch.overdue_count > 0 && (
          <Badge color="#DE4B45" bg="rgba(222,75,69,.1)">
            <i className="fa fa-exclamation-circle text-[7px] mr-[4px]"/>
            {branch.overdue_count} overdue
          </Badge>
        )}
        <i className="fa fa-chevron-right text-[9px] text-brand-textFaint group-hover:text-brand-blueDeep transition-colors ml-1"/>
      </div>
    </div>
  );
}

// ── Skeleton rows ─────────────────────────────────────────────────────────────

function Pagination({ total, limit, offset, onChange }) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages  = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : offset + 1;
  const to   = Math.min(offset + limit, total);
  return (
    <div className="flex items-center justify-between px-5 py-[10px] border-t border-brand-shell flex-shrink-0">
      <span className="text-[11px] text-brand-textDim">
        {total === 0 ? 'No results' : `${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()}`}
      </span>
      <div className="flex items-center gap-2">
        <button disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}
          className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-medium border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          <i className="fa fa-chevron-left text-[9px] mr-[5px]"/>Prev
        </button>
        <span className="text-[11px] text-brand-textDim tabular-nums px-1">{currentPage} / {totalPages}</span>
        <button disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}
          className="h-[30px] px-[10px] rounded-[8px] text-[11px] font-medium border border-brand-border text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          Next<i className="fa fa-chevron-right text-[9px] ml-[5px]"/>
        </button>
      </div>
    </div>
  );
}

function SkeletonRows() {
  return Array.from({ length: 12 }, (_, i) => (
    <div key={i} className="flex items-center gap-3 px-5 py-[11px] border-b border-brand-shell">
      <div className="w-[8px] h-[8px] rounded-full bg-brand-shell animate-pulse flex-shrink-0"/>
      <div className="flex-1 min-w-0">
        <div className="h-[12px] w-[200px] bg-brand-shell rounded animate-pulse mb-[6px]"/>
        <div className="h-[10px] w-[140px] bg-brand-shell rounded animate-pulse"/>
      </div>
      <div className="flex gap-[6px]">
        <div className="h-[18px] w-[42px] bg-brand-shell rounded-full animate-pulse"/>
        <div className="h-[18px] w-[28px] bg-brand-shell rounded-full animate-pulse"/>
      </div>
    </div>
  ));
}

// ── Filter select ─────────────────────────────────────────────────────────────

function FilterSelect({ value, onChange, placeholder, options, style }) {
  return (
    <div className="relative flex-shrink-0" style={style}>
      <select
        value={value}
        onChange={onChange}
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[11px] outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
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

// ── Active state toggle ───────────────────────────────────────────────────────

function ActiveToggle({ value, onChange }) {
  const opts = [
    { v: '',     label: 'All'      },
    { v: 'true', label: 'Active'   },
    { v: 'false', label: 'Inactive' },
  ];
  return (
    <div className="flex items-center bg-brand-shell rounded-[12px] p-[3px] flex-shrink-0 border border-brand-border">
      {opts.map(o => (
        <button
          key={o.v}
          onClick={() => onChange(o.v)}
          className="px-[10px] py-[5px] rounded-[9px] text-[11px] font-medium transition-all"
          style={{
            background: value === o.v ? GRADIENT : 'transparent',
            color: value === o.v ? '#fff' : '',
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function BranchesPage() {
  const { user, isSuperAdmin, isRegionalUser } = useAuth();
  const navigate   = useNavigate();
  const isRU = isRegionalUser();
  // id is populated when URL is /branches/:id (nested child route) — drives the drawer.
  const { id: drawerIdParam } = useParams();
  const drawerBranchId = drawerIdParam ? parseInt(drawerIdParam, 10) : null;

  // ── Data ────────────────────────────────────────────────────────────────────
  const [branches,       setBranches]       = useState([]);
  const [total,          setTotal]          = useState(0);
  const [areas,          setAreas]          = useState([]);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState(null);

  // ── Modals ───────────────────────────────────────────────────────────────────
  const [showAddModal,    setShowAddModal]    = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [toast,           setToast]           = useState(null);

  // ── Filters + pagination ─────────────────────────────────────────────────────
  const [filters, setFilters] = useState({
    is_active:    '',
    region_id:    isRU ? String(user?.region_id ?? '') : '',
    area_id:      '',
    region_ids:   isRU && user?.region_id ? [user.region_id] : [],
    area_ids:     [],
    banking_type: '',
    search:       '',
    limit:        20,
    offset:       0,
  });
  const [selectedRegionIds,  setSelectedRegionIds]  = useState(
    isRU && user?.region_id ? new Set([user.region_id]) : new Set()
  );
  const [selectedAreaIds,    setSelectedAreaIds]    = useState(new Set());
  const [searchInput, setSearchInput] = useState('');
  const searchTimer = useRef(null);

  // ── Derived: regions + cascading areas ──────────────────────────────────────
  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([region_id, region_desc]) => ({ region_id, region_desc }));
  }, [areas]);

  const visibleAreas = useMemo(() => {
    return selectedRegionIds.size > 0
      ? areas.filter(a => selectedRegionIds.has(a.region_id))
      : areas;
  }, [areas, selectedRegionIds]);

  const lockedRegionDesc = useMemo(() => {
    if (!isRU) return null;
    return regions.find(r => selectedRegionIds.has(r.region_id))?.region_desc ?? null;
  }, [isRU, regions, selectedRegionIds]);

  const hasActiveFilters = !!(
    filters.is_active || selectedRegionIds.size || selectedAreaIds.size ||
    filters.banking_type || searchInput
  );

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

  // ── Load areas on mount ──────────────────────────────────────────────────────
  useEffect(() => {
    getAreas().then(setAreas).catch(() => {});
  }, []);

  // ── Sync region/area multiselects into array filter fields ──────────────────
  useEffect(() => {
    setFilters(f => ({
      ...f,
      region_ids: [...selectedRegionIds],
      area_ids:   [...selectedAreaIds],
      region_id:  isRU ? String(user?.region_id ?? '') : '',
      area_id:    '',
      offset:     0,
    }));
  }, [selectedRegionIds, selectedAreaIds, isRU, user?.region_id]);

  // ── Fetch branches whenever filters change ───────────────────────────────────
  const fetchBranches = useCallback(async (f) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getBranches({
        is_active:    f.is_active    || undefined,
        region_ids:   f.region_ids   ?? [],
        area_ids:     f.area_ids     ?? [],
        banking_type: f.banking_type || undefined,
        search:       f.search       || undefined,
        limit:        f.limit,
        offset:       f.offset,
      });
      setBranches(data.items);
      setTotal(data.total);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchBranches(filters); }, [filters, fetchBranches]);

  // ── Filter handlers ──────────────────────────────────────────────────────────

  function setFilter(key, value) {
    setFilters(f => ({ ...f, [key]: value, offset: 0 }));
  }

  function handleRegionChange(newSet) {
    setSelectedRegionIds(newSet);
    // Drop area selections that no longer belong to selected regions
    if (newSet.size > 0) {
      const validIds = new Set(areas.filter(a => newSet.has(a.region_id)).map(a => a.area_id));
      setSelectedAreaIds(prev => new Set([...prev].filter(id => validIds.has(id))));
    } else {
      setSelectedAreaIds(new Set());
    }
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
    setSelectedRegionIds(isRU && user?.region_id ? new Set([user.region_id]) : new Set());
    setSelectedAreaIds(new Set());
    setFilters(f => ({
      ...f,
      is_active: '',
      region_id: isRU ? String(user?.region_id ?? '') : '',
      area_id: '',
      region_ids: isRU && user?.region_id ? [user.region_id] : [],
      area_ids: [],
      banking_type: '',
      search: '',
      offset: 0,
    }));
  }

  // ── Group branches by region for display ─────────────────────────────────────
  const grouped = useMemo(() => {
    const map = new Map();
    branches.forEach(b => {
      if (!map.has(b.region_id)) {
        map.set(b.region_id, { regionDesc: b.region_desc, branches: [] });
      }
      map.get(b.region_id).branches.push(b);
    });
    return [...map.values()];
  }, [branches]);

  // ── Drawer close: navigate back to /branches, preserving filter state ────────
  function handleDrawerClose() {
    navigate('/branches', { replace: true });
  }

  // ── Drawer branch update: sync the list row ──────────────────────────────────
  function handleDrawerBranchUpdate(updatedBranch) {
    setBranches(prev => prev.map(b =>
      b.branch_id === updatedBranch.branch_id
        ? { ...b, branch_name: updatedBranch.branch_name, is_active: updatedBranch.is_active }
        : b
    ));
  }

  // ── Add Branch modal handlers ─────────────────────────────────────────────────
  function handleAddBranchSuccess(newBranch) {
    setShowAddModal(false);
    setToast(`Branch '${newBranch.branch_name}' created successfully`);
    fetchBranches(filters);   // refresh list
  }

  // ── Bulk Upload modal handlers ────────────────────────────────────────────────
  function handleImportDone() {
    setToast('Bulk import complete — branch list updated');
    fetchBranches(filters);   // refresh list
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
              <button className="underline ml-1" onClick={() => fetchBranches(filters)}>Retry</button>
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
                  Branch Network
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
              {/* Action buttons — Super Admin only */}
              {isSuperAdmin() && (<>
                <button
                  onClick={() => setShowUploadModal(true)}
                  className="flex items-center gap-[6px] h-[36px] px-4 rounded-[11px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors flex-shrink-0"
                >
                  <i className="fa fa-upload text-[10px]"/>
                  Upload Excel
                </button>
                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex items-center gap-[6px] h-[36px] px-4 rounded-[11px] text-[11px] font-bold text-white flex-shrink-0 hover:opacity-90 transition-opacity"
                  style={{ background: GRADIENT, boxShadow: '0 3px 10px rgba(102,126,234,.3)' }}
                >
                  <i className="fa fa-plus text-[10px]"/>
                  Add Branch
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
            <ActiveToggle
              value={filters.is_active}
              onChange={v => setFilter('is_active', v)}
            />

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {isRU ? (
              <div className="flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[11px] text-brand-textDim flex-shrink-0 select-none">
                <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
                <span>{lockedRegionDesc ?? `Region ${filters.region_id}`}</span>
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
              options={[
                { value: 'CONVENTIONAL', label: 'Conventional' },
                { value: 'ISLAMIC',      label: 'Islamic'      },
              ]}
              selected={new Set(filters.banking_type ? [filters.banking_type] : [])}
              onChange={s => setFilter('banking_type', s.size === 1 ? [...s][0] : '')}
              placeholder="All Types"
              style={{ width: 130 }}
            />

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <div className="relative flex-1 min-w-[140px]">
              <i className="fa fa-search absolute left-[10px] top-1/2 -translate-y-1/2 text-[10px] text-brand-textFaint pointer-events-none"/>
              <input
                type="text"
                value={searchInput}
                onChange={e => handleSearchChange(e.target.value)}
                placeholder="Search branch name or code"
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

          {/* ── Legend + list card ── */}
          <div className="flex-1 min-h-0 overflow-hidden bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] flex flex-col">

            {/* Compact legend row */}
            <div className="flex items-center gap-4 px-5 py-[7px] border-b border-brand-shell flex-shrink-0">
              {[
                { color: '#DE4B45', label: 'Has overdue' },
                { color: '#2FA86A', label: 'Healthy'     },
                { color: '#cbd5e1', label: 'Inactive'    },
              ].map(({ color, label }) => (
                <div key={label} className="flex items-center gap-[5px]">
                  <div className="w-[6px] h-[6px] rounded-full flex-shrink-0" style={{ background: color }}/>
                  <span className="text-[9px] text-brand-textFaint">{label}</span>
                </div>
              ))}
              <div className="flex-1"/>
              <span className="text-[9px] text-brand-textFaint">Click a row to view accounts & bills</span>
            </div>

            {/* Scrollable list */}
            <div
              className="flex-1 min-h-0 overflow-auto"
              style={{ scrollbarWidth: 'thin', scrollbarColor: '#d0d0d8 #f0f2f6' }}
            >
              {loading ? (
                <SkeletonRows/>
              ) : branches.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-[60px] text-center">
                  <div
                    className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mb-3"
                    style={{ background: 'rgba(102,126,234,.08)' }}
                  >
                    <i className="fa fa-code-branch text-[20px] text-brand-blueDeep"/>
                  </div>
                  <div className="text-[13px] font-semibold text-brand-text mb-[4px]">
                    No branches match these filters
                  </div>
                  <div className="text-[11px] text-brand-textFaint mb-[10px]">
                    Try adjusting or clearing the filters above
                  </div>
                  {hasActiveFilters && (
                    <button
                      onClick={clearFilters}
                      className="text-[11px] font-medium text-brand-blueDeep hover:underline"
                    >
                      Clear all filters
                    </button>
                  )}
                </div>
              ) : (
                grouped.map(group => (
                  <div key={group.regionDesc}>
                    <RegionHeader name={group.regionDesc} count={group.branches.length}/>
                    {group.branches.map(branch => (
                      <BranchRow
                        key={branch.branch_id}
                        branch={branch}
                        onClick={() => navigate(`/branches/${branch.branch_id}`)}
                      />
                    ))}
                  </div>
                ))
              )}
            </div>
            <Pagination
              total={total}
              limit={filters.limit}
              offset={filters.offset}
              onChange={off => setFilters(f => ({ ...f, offset: off }))}
            />
          </div>
        </main>

      {/* Slide-over drawer — rendered when URL is /branches/:id */}
      {drawerBranchId && (
        <BranchDetailDrawer
          branchId={drawerBranchId}
          onClose={handleDrawerClose}
          onBranchUpdate={handleDrawerBranchUpdate}
        />
      )}

      {/* Add Branch modal */}
      {showAddModal && (
        <AddBranchModal
          onClose={() => setShowAddModal(false)}
          onSuccess={handleAddBranchSuccess}
        />
      )}

      {/* Bulk Upload modal */}
      {showUploadModal && (
        <BulkUploadModal
          onClose={() => setShowUploadModal(false)}
          onImportDone={handleImportDone}
        />
      )}

      {/* Success toast */}
      {toast && <Toast message={toast} onDone={() => setToast(null)}/>}
    </div>
  );
}
