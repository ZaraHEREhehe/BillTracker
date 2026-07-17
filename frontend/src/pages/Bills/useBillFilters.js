import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getBills } from '../../api/bills';
import { getAreas } from '../../api/areas';
import { getProviders } from '../../api/providers';

/**
 * All bills filter + data state in one place, so the filter bar and the table
 * can be rendered in different spots on the page (e.g. the dashboard puts the
 * bar at the very top and the table lower down) while staying in sync.
 *
 * Both the standalone /bills page and the dashboard call this hook and share
 * the same <BillsFilterBar> + <BillsTableView> pair.
 */
export default function useBillFilters(initial = {}) {
  const { user, isRegionalUser } = useAuth();
  const isRU = isRegionalUser();

  const initialStatus    = initial.status     ?? '';
  const initialAccountId = initial.account_id ?? '';
  const initialRegionId  = initial.region_id  ?? (isRU ? String(user?.region_id ?? '') : '');
  const initialAreaId    = initial.area_id    ?? '';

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
    region_ids:    initialRegionId ? [Number(initialRegionId)] : [],
    area_ids:      initialAreaId   ? [Number(initialAreaId)]   : [],
    statuses:      initialStatus   ? [initialStatus]           : [],
    provider_ids:  [],
  });
  const [selectedRegionIds,   setSelectedRegionIds]   = useState(
    initialRegionId ? new Set([Number(initialRegionId)]) : new Set());
  const [selectedAreaIds,     setSelectedAreaIds]     = useState(
    initialAreaId ? new Set([Number(initialAreaId)]) : new Set());
  const [selectedStatuses,    setSelectedStatuses]    = useState(
    initialStatus ? new Set([initialStatus]) : new Set());
  const [selectedProviderIds, setSelectedProviderIds] = useState(new Set());
  const [searchInput, setSearchInput] = useState('');
  const searchTimer = useRef(null);

  // ── Derived: regions + cascading areas ───────────────────────────────────────
  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([region_id, region_desc]) => ({ region_id, region_desc }));
  }, [areas]);

  const visibleAreas = useMemo(
    () => selectedRegionIds.size > 0 ? areas.filter(a => selectedRegionIds.has(a.region_id)) : areas,
    [areas, selectedRegionIds],
  );

  const lockedRegionDesc = useMemo(() => {
    if (!isRU) return null;
    return areas.find(a => a.region_id === user?.region_id)?.region_desc ?? null;
  }, [isRU, areas, user?.region_id]);

  const hasActiveFilters = !!(
    selectedStatuses.size || filters.account_id || selectedRegionIds.size || selectedAreaIds.size ||
    selectedProviderIds.size || filters.due_date_from || filters.due_date_to || searchInput
  );

  const sort = { by: filters.sort_by, dir: filters.sort_dir };

  // ── Load reference data once ──────────────────────────────────────────────────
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

  useEffect(() => { fetchBills(filters); }, [filters, fetchBills]);

  // ── Handlers ──────────────────────────────────────────────────────────────────
  const setFilter = useCallback((key, value) => {
    setFilters(f => ({ ...f, [key]: value, offset: 0 }));
  }, []);

  const handleRegionChange = useCallback((newSet) => {
    setSelectedRegionIds(newSet);
    setSelectedAreaIds(new Set()); // reset areas when region changes
  }, []);

  const handleSearchChange = useCallback((val) => {
    setSearchInput(val);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setFilters(f => ({ ...f, search: val, offset: 0 }));
    }, 350);
  }, []);

  const clearFilters = useCallback(() => {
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
  }, []);

  const handleSort = useCallback((col) => {
    setFilters(f => ({
      ...f,
      sort_by:  col,
      sort_dir: f.sort_by === col && f.sort_dir === 'desc' ? 'asc' : 'desc',
      offset:   0,
    }));
  }, []);

  // KPI-card quick filter: set a status (and optional due-date window) at once.
  const applyQuickFilter = useCallback(({ statuses = [], dueFrom = '', dueTo = '' } = {}) => {
    setSelectedStatuses(new Set(statuses));
    setFilters(f => ({ ...f, due_date_from: dueFrom, due_date_to: dueTo, offset: 0 }));
  }, []);

  // Reflect a mark-paid (row / bulk / drawer) in the loaded rows immediately.
  const markPaidLocal = useCallback((billId) => {
    setBills(prev => prev.map(b => b.bill_id === billId ? { ...b, current_status: 'PAID' } : b));
  }, []);

  const markManyPaidLocal = useCallback((billIds) => {
    const idset = new Set(billIds);
    setBills(prev => prev.map(b => idset.has(b.bill_id) ? { ...b, current_status: 'PAID' } : b));
  }, []);

  return {
    // auth
    isRU, user,
    // data
    bills, setBills, total, loading, error, refetch: () => fetchBills(filters),
    // reference
    areas, providers, regions, visibleAreas, lockedRegionDesc,
    // filter state
    filters, setFilters, setFilter,
    selectedRegionIds, selectedAreaIds, selectedStatuses, selectedProviderIds,
    setSelectedAreaIds, setSelectedStatuses, setSelectedProviderIds,
    handleRegionChange, searchInput, handleSearchChange,
    clearFilters, hasActiveFilters, sort, handleSort,
    // actions
    applyQuickFilter, markPaidLocal, markManyPaidLocal,
  };
}
