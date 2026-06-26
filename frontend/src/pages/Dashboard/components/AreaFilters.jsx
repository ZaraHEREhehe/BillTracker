import { useState, useEffect, useMemo } from 'react';
import { getAreas } from '../../../api/areas';
import { useAuth } from '../../../context/AuthContext';

/**
 * Cascading Region → Area filter pair.
 *
 * Props:
 *   selectedAreaId   — controlled area selection (int | null)
 *   onSelect         — called with (areaId: int | null) when area changes
 *   onRegionChange   — called with (regionId: int | null) when region changes
 *                      (also fires on mount with the initial region value so
 *                       the parent can read it for navigation link building)
 *
 * Role behaviour:
 *   Super Admin / Admin — full interactive Region + Area dropdowns
 *   Regional User       — region shown as non-interactive label locked to their
 *                         assigned region; Area dropdown scoped to that region
 */
export default function AreaFilters({ selectedAreaId, onSelect, onRegionChange }) {
  const { user, isRegionalUser } = useAuth();
  const isRU         = isRegionalUser();
  const userRegionId = user?.region_id ?? null;

  const [areas,            setAreas]            = useState([]);
  const [loading,          setLoading]          = useState(true);
  const [error,            setError]            = useState(null);
  const [selectedRegionId, setSelectedRegionId] = useState(isRU ? userRegionId : null);

  // Fetch areas — backend now scopes to the user's region automatically for RUs
  useEffect(() => {
    getAreas()
      .then(data => { setAreas(data); setLoading(false); })
      .catch(e   => { setError(e.message); setLoading(false); });
  }, []);

  // Tell the parent the initial region so it can build navigation URLs on mount
  useEffect(() => {
    if (onRegionChange) onRegionChange(selectedRegionId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([region_id, region_desc]) => ({ region_id, region_desc }));
  }, [areas]);

  const visibleAreas = useMemo(
    () => selectedRegionId ? areas.filter(a => a.region_id === selectedRegionId) : areas,
    [areas, selectedRegionId],
  );

  // For the locked label — derive desc from loaded areas once available
  const lockedRegionDesc = useMemo(() => {
    if (!isRU) return null;
    return areas.find(a => a.region_id === userRegionId)?.region_desc ?? null;
  }, [isRU, areas, userRegionId]);

  function handleRegionChange(e) {
    const rid = e.target.value ? Number(e.target.value) : null;
    setSelectedRegionId(rid);
    if (onRegionChange) onRegionChange(rid);
    onSelect(null); // reset area
  }

  function handleAreaChange(e) {
    onSelect(e.target.value ? Number(e.target.value) : null);
  }

  if (error) return <span className="text-[11px] text-brand-bad">Areas unavailable</span>;

  if (loading) {
    return (
      <>
        <div className="h-[36px] w-[130px] rounded-[12px] bg-brand-shell animate-pulse"/>
        <div className="h-[36px] w-[120px] rounded-[12px] bg-brand-shell animate-pulse"/>
      </>
    );
  }

  return (
    <>
      {/* Region selector — locked label for Regional Users, full dropdown for others */}
      {isRU ? (
        <div className="flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[11px] text-brand-textDim flex-shrink-0 select-none">
          <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
          <span>{lockedRegionDesc ?? `Region ${userRegionId}`}</span>
        </div>
      ) : (
        <FilterSelect
          value={selectedRegionId ?? ''}
          onChange={handleRegionChange}
          placeholder="All Regions"
          options={regions.map(r => ({ value: r.region_id, label: r.region_desc }))}
        />
      )}

      {/* Area dropdown — always interactive, scoped to selected/locked region */}
      <FilterSelect
        value={selectedAreaId ?? ''}
        onChange={handleAreaChange}
        placeholder="All Areas"
        options={visibleAreas.map(a => ({ value: a.area_id, label: a.area_name }))}
      />
    </>
  );
}

function FilterSelect({ value, onChange, placeholder, options }) {
  return (
    <div className="relative flex-shrink-0">
      <select
        value={value}
        onChange={onChange}
        className="appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[13px] pr-[30px] py-[8px] text-brand-text text-[11px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
      >
        <option value="">{placeholder}</option>
        {options.map(o => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <i className="fa fa-chevron-down absolute right-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
    </div>
  );
}
