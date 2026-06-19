import { useState, useEffect, useMemo } from 'react';
import { getAreas } from '../../../api/areas';

export default function AreaFilters({ selectedAreaId, onSelect }) {
  const [areas,           setAreas]           = useState([]);
  const [loading,         setLoading]         = useState(true);
  const [error,           setError]           = useState(null);
  const [selectedRegionId, setSelectedRegionId] = useState(null);

  useEffect(() => {
    getAreas()
      .then(data => { setAreas(data); setLoading(false); })
      .catch(e   => { setError(e.message); setLoading(false); });
  }, []);

  // Derive unique regions from the areas response (already has region_id + region_desc)
  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([region_id, region_desc]) => ({ region_id, region_desc }));
  }, [areas]);

  // Only show areas that belong to the selected region (or all areas if no region chosen)
  const visibleAreas = useMemo(
    () => selectedRegionId ? areas.filter(a => a.region_id === selectedRegionId) : areas,
    [areas, selectedRegionId],
  );

  const handleRegionChange = (e) => {
    const rid = e.target.value ? Number(e.target.value) : null;
    setSelectedRegionId(rid);
    onSelect(null); // reset area → dashboard re-fetches with no area filter
  };

  const handleAreaChange = (e) => {
    onSelect(e.target.value ? Number(e.target.value) : null);
  };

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
      <FilterSelect
        value={selectedRegionId ?? ''}
        onChange={handleRegionChange}
        placeholder="All Regions"
        options={regions.map(r => ({ value: r.region_id, label: r.region_desc }))}
      />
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
