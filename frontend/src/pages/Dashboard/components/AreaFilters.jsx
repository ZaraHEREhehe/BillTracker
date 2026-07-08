import { useState, useEffect, useMemo } from 'react';
import { getAreas } from '../../../api/areas';
import { useAuth } from '../../../context/AuthContext';
import MultiSelect from '../../../components/MultiSelect';

/**
 * Cascading Region → Area multi-select filter pair.
 *
 * Props:
 *   selectedAreaIds    — Set<int>
 *   selectedRegionIds  — Set<int>
 *   onAreaChange       — (Set<int>) => void
 *   onRegionChange     — (Set<int>) => void
 *
 * Regional Users: region shown as locked label, area scoped to their region.
 */
export default function AreaFilters({ selectedAreaIds, selectedRegionIds, onAreaChange, onRegionChange }) {
  const { user, isRegionalUser } = useAuth();
  const isRU         = isRegionalUser();
  const userRegionId = user?.region_id ?? null;

  const [areas,   setAreas]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    getAreas()
      .then(data => { setAreas(data); setLoading(false); })
      .catch(e   => { setError(e.message); setLoading(false); });
  }, []);

  // Notify parent of initial region on mount for RU
  useEffect(() => {
    if (isRU && userRegionId && onRegionChange) {
      onRegionChange(new Set([userRegionId]));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const regionOptions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([value, label]) => ({ value, label }));
  }, [areas]);

  const areaOptions = useMemo(() => {
    const filteredAreas = isRU
      ? areas.filter(a => a.region_id === userRegionId)
      : selectedRegionIds && selectedRegionIds.size > 0
        ? areas.filter(a => selectedRegionIds.has(a.region_id))
        : areas;
    return filteredAreas.map(a => ({ value: a.area_id, label: a.area_name }));
  }, [areas, selectedRegionIds, isRU, userRegionId]);

  const lockedRegionDesc = useMemo(() => {
    if (!isRU) return null;
    return areas.find(a => a.region_id === userRegionId)?.region_desc ?? null;
  }, [isRU, areas, userRegionId]);

  function handleRegionChange(newSet) {
    if (onRegionChange) onRegionChange(newSet);
    // Reset area selections that no longer belong to selected regions
    if (onAreaChange && selectedAreaIds) {
      const validAreaIds = new Set(
        areas.filter(a => newSet.size === 0 || newSet.has(a.region_id)).map(a => a.area_id)
      );
      const filteredAreas = new Set([...selectedAreaIds].filter(id => validAreaIds.has(id)));
      onAreaChange(filteredAreas);
    }
  }

  if (error) return <span className="text-[10px] text-brand-bad">Areas unavailable</span>;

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
      {isRU ? (
        <div className="flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[10px] text-brand-textDim flex-shrink-0 select-none">
          <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
          <span>{lockedRegionDesc ?? `Region ${userRegionId}`}</span>
        </div>
      ) : (
        <MultiSelect
          options={regionOptions}
          selected={selectedRegionIds ?? new Set()}
          onChange={handleRegionChange}
          placeholder="All Regions"
          searchable
          style={{ width: 148 }}
        />
      )}

      <MultiSelect
        options={areaOptions}
        selected={selectedAreaIds ?? new Set()}
        onChange={onAreaChange}
        placeholder="All Areas"
        searchable
        style={{ width: 138 }}
      />
    </>
  );
}
