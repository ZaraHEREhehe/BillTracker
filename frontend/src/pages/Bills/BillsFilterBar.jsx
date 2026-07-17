import { useState, useRef, useEffect } from 'react';
import MultiSelect from '../../components/MultiSelect';
import { generateDiscoBillsReport, generateDiscoSummaryReport } from '../../api/reports';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

function isoLocal(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * The full bills filter bar — search, status, region, area, utility provider,
 * due-date range, clear, and a two-option Export (detailed bills / summary).
 * Fully driven by the shared useBillFilters() bundle passed as `f`.
 *
 * Opening the Export menu highlights the filters the report actually honours
 * (region, area, provider, due date) — the report API ignores search + status,
 * which was confusing when the exported file didn't match the on-screen table.
 */
export default function BillsFilterBar({ f, onError }) {
  const {
    isRU, user, providers, regions, visibleAreas, lockedRegionDesc,
    filters, setFilter, selectedRegionIds, selectedAreaIds, selectedStatuses, selectedProviderIds,
    setSelectedAreaIds, setSelectedStatuses, setSelectedProviderIds,
    handleRegionChange, searchInput, handleSearchChange, clearFilters, hasActiveFilters,
  } = f;

  const [exportOpen, setExportOpen] = useState(false);
  const [exporting,  setExporting]  = useState(false);
  const exportRef = useRef(null);

  useEffect(() => {
    if (!exportOpen) return;
    const h = (e) => { if (!exportRef.current?.contains(e.target)) setExportOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [exportOpen]);

  const regionId = selectedRegionIds.size === 1 ? [...selectedRegionIds][0] : (isRU ? user?.region_id ?? null : null);
  const areaId   = selectedAreaIds.size === 1 ? [...selectedAreaIds][0] : null;

  // Ring the filters the export honours while the Export menu is open.
  const hi = exportOpen
    ? 'rounded-[12px] ring-2 ring-[#764ba2] ring-offset-2 ring-offset-brand-card'
    : '';

  async function runExport(kind) {
    setExportOpen(false);
    setExporting(true);
    try {
      const common = { region_id: regionId, area_id: areaId, date_from: filters.due_date_from || null, date_to: filters.due_date_to || null, format: 'XLSX' };
      const stamp = isoLocal(new Date());
      if (kind === 'summary') {
        const blob = await generateDiscoSummaryReport(common);
        downloadBlob(blob, `bills-summary-${stamp}.xlsx`);
      } else {
        const blob = await generateDiscoBillsReport({ ...common, disco_ids: [...selectedProviderIds] });
        downloadBlob(blob, `bills-detailed-${stamp}.xlsx`);
      }
    } catch (e) {
      onError?.(e.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 flex-shrink-0 shadow-[0_2px_8px_rgba(26,26,46,.04)]">
      <div className="relative flex-[1.6] min-w-[150px]">
        <i className="fa fa-search absolute left-[10px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
        <input
          type="text"
          value={searchInput}
          onChange={e => handleSearchChange(e.target.value)}
          placeholder="Search branch or consumer no."
          className="w-full bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[28px] pr-[10px] py-[7px] text-[10px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
        />
      </div>

      <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

      {filters.account_id && (
        <div className="flex items-center gap-[6px] bg-[rgba(102,126,234,.1)] border border-[rgba(102,126,234,.2)] rounded-full pl-[10px] pr-[6px] py-[4px] flex-shrink-0">
          <i className="fa fa-plug text-[9px] text-brand-blueDeep"/>
          <span className="text-[9px] font-semibold text-brand-blueDeep">Account #{filters.account_id}</span>
          <button
            onClick={() => setFilter('account_id', '')}
            className="w-[16px] h-[16px] rounded-full flex items-center justify-center hover:bg-[rgba(102,126,234,.2)] transition-colors"
          >
            <i className="fa fa-times text-[8px] text-brand-blueDeep"/>
          </button>
        </div>
      )}
      <div className="flex-1 min-w-0">
        <MultiSelect
          options={[
            { value: 'UNPAID',  label: 'Unpaid'  },
            { value: 'OVERDUE', label: 'Overdue' },
            { value: 'PAID',    label: 'Paid'    },
          ]}
          selected={selectedStatuses}
          onChange={setSelectedStatuses}
          placeholder="All Statuses"
          style={{ width: '100%' }}
        />
      </div>

      {isRU ? (
        <div className={`flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[10px] text-brand-textDim flex-1 min-w-0 select-none ${hi}`}>
          <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
          <span className="truncate">{lockedRegionDesc ?? `Region ${user?.region_id}`}</span>
        </div>
      ) : (
        <div className={`flex-1 min-w-0 ${hi}`}>
          <MultiSelect
            options={regions.map(r => ({ value: r.region_id, label: r.region_desc }))}
            selected={selectedRegionIds}
            onChange={handleRegionChange}
            placeholder="All Regions"
            searchable
            style={{ width: '100%' }}
          />
        </div>
      )}
      <div className={`flex-1 min-w-0 ${hi}`}>
        <MultiSelect
          options={visibleAreas.map(a => ({ value: a.area_id, label: a.area_name }))}
          selected={selectedAreaIds}
          onChange={setSelectedAreaIds}
          placeholder="All Areas"
          searchable
          style={{ width: '100%' }}
        />
      </div>

      <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

      <div className={`flex-1 min-w-0 ${hi}`}>
        <MultiSelect
          options={providers.map(p => ({ value: p.provider_id, label: p.provider_name }))}
          selected={selectedProviderIds}
          onChange={setSelectedProviderIds}
          placeholder="All Utility Providers"
          searchable
          style={{ width: '100%' }}
        />
      </div>

      <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

      {/* Due-date range — labelled so it's clear this filters on the bill's DUE DATE */}
      <div className={`flex items-center gap-[6px] flex-shrink-0 px-[7px] py-[3px] ${hi}`}>
        <span className="text-[9px] font-semibold text-brand-textDim whitespace-nowrap" title="Filters bills by their due date">
          Due date
        </span>
        <span className="text-[9px] text-brand-textFaint">from</span>
        <input
          type="date"
          value={filters.due_date_from}
          onChange={e => setFilter('due_date_from', e.target.value)}
          title="Show bills due on or after this date"
          className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[10px] outline-none focus:border-brand-blueDeep transition-[border-color]"
          style={{ width: 124 }}
        />
        <span className="text-[9px] text-brand-textFaint">to</span>
        <input
          type="date"
          value={filters.due_date_to}
          onChange={e => setFilter('due_date_to', e.target.value)}
          title="Show bills due on or before this date"
          className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[10px] outline-none focus:border-brand-blueDeep transition-[border-color]"
          style={{ width: 124 }}
        />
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

      {/* Export — detailed bills or summary by utility provider */}
      <div className="relative flex-shrink-0" ref={exportRef}>
        <button
          onClick={() => setExportOpen(o => !o)}
          disabled={exporting}
          className="flex items-center gap-[6px] text-[10px] font-bold text-white px-[12px] py-[7px] rounded-[10px] transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ background: GRADIENT }}
        >
          <i className={`fa ${exporting ? 'fa-spinner fa-spin' : 'fa-file-excel'} text-[10px]`}/>
          {exporting ? 'Exporting…' : 'Export'}
          {!exporting && <i className="fa fa-chevron-down text-[8px] opacity-80"/>}
        </button>

        {exportOpen && !exporting && (
          <div className="absolute right-0 top-[calc(100%+6px)] w-[260px] bg-brand-card rounded-[12px] border border-brand-border shadow-[0_8px_28px_rgba(26,26,46,.16)] z-50 overflow-hidden py-[4px]">
            {/* Which filters the report honours — the ringed ones in the bar */}
            <div className="px-[12px] pt-[6px] pb-[8px] border-b border-brand-shell">
              <div className="text-[8px] font-bold uppercase tracking-[0.6px] mb-[4px]" style={{ color: '#764ba2' }}>
                <i className="fa fa-circle-info mr-[4px]"/>Report uses the highlighted filters
              </div>
              <div className="text-[8px] text-brand-textFaint leading-[1.5]">
                Region · Area · Utility Provider · Due date.
                <br/>
                <span className="text-brand-bad">Search and Status are ignored</span> — the file won't match the table exactly.
              </div>
            </div>

            <button
              onClick={() => runExport('detailed')}
              className="w-full flex items-start gap-[9px] px-[12px] py-[8px] hover:bg-brand-shell transition-colors text-left"
            >
              <i className="fa fa-table text-[11px] text-brand-blueDeep w-[14px] text-center mt-[1px]"/>
              <span>
                <span className="block text-[10px] font-bold text-brand-text">Detailed Bills</span>
                <span className="block text-[8px] text-brand-textFaint">One row per bill · uses Region, Area, Utility Provider, Due date</span>
              </span>
            </button>
            <button
              onClick={() => runExport('summary')}
              className="w-full flex items-start gap-[9px] px-[12px] py-[8px] hover:bg-brand-shell transition-colors text-left"
            >
              <i className="fa fa-layer-group text-[11px] text-brand-blueDeep w-[14px] text-center mt-[1px]"/>
              <span>
                <span className="block text-[10px] font-bold text-brand-text">Summary by Utility Provider</span>
                <span className="block text-[8px] text-brand-textFaint">Count + total per provider · uses Region, Area, Due date</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
