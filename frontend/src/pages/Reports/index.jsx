/**
 * Reports page — Bill Report and Summary by Utility Provider.
 *
 * NOTE: the DISCO_BILLS / DISCO_SUMMARY keys below are the backend's report_type
 * enum values and must stay as-is; only the labels shown to users were renamed
 * ("DISCO" is jargon — the UI says "utility provider" everywhere).
 *
 * Layout:
 *   Two report cards side by side (stack on narrow viewports).
 *   Recent Reports history list below.
 *
 * Access: Super Admin, Admin, Regional User.
 * Regional Users see their region locked (same AreaFilters pattern as Dashboard).
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import MultiSelect from '../../components/MultiSelect';
import useColumnOrder from '../../components/table/useColumnOrder';
import DraggableTableHead, { orderColumns } from '../../components/table/DraggableTableHead';
import Pagination, { DEFAULT_PAGE_SIZE } from '../../components/table/Pagination';
import { getAreas } from '../../api/areas';
import { getProviders } from '../../api/providers';
import { generateDiscoBillsReport, generateDiscoSummaryReport, getReportHistory } from '../../api/reports';

const GRADIENT        = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';
const GRADIENT_SHADOW = '0 4px 12px rgba(102,126,234,.3)';

const FORMAT_LABELS = { XLSX: 'Excel (.xlsx)', CSV: 'CSV (.csv)' };
const TYPE_LABELS   = { DISCO_BILLS: 'Bill Report', DISCO_SUMMARY: 'Summary by Utility Provider' };
const FILENAME_BASE = { DISCO_BILLS: 'bill_report', DISCO_SUMMARY: 'utility_provider_summary_report' };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtDateTime(isoStr) {
  if (!isoStr) return '—';
  const utcStr = isoStr.endsWith('Z') || isoStr.includes('+') ? isoStr : isoStr + 'Z';
  return new Date(utcStr).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function timeAgo(isoStr) {
  if (!isoStr) return '—';
  // Ensure JS treats the timestamp as UTC even if the 'Z' / '+00:00' is absent
  const utcStr  = isoStr.endsWith('Z') || isoStr.includes('+') ? isoStr : isoStr + 'Z';
  const diff    = Date.now() - new Date(utcStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1)  return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)   return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

// Trigger a browser file download from a Blob.
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

// ---------------------------------------------------------------------------
// Shared sub-components
// ---------------------------------------------------------------------------

function FilterSelect({ value, onChange, placeholder, options, style, disabled }) {
  return (
    <div className="relative flex-shrink-0" style={style}>
      <select
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[10px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep disabled:opacity-60 disabled:cursor-default"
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

function DateInput({ label, value, onChange }) {
  return (
    <div className="flex items-center gap-[6px]">
      <span className="text-[10px] text-brand-textFaint flex-shrink-0">{label}</span>
      <input
        type="date"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[10px] outline-none focus:border-brand-blueDeep transition-[border-color]"
        style={{ width: 140 }}
      />
    </div>
  );
}

function DownloadButton({ format, loading, onClick }) {
  const isXlsx  = format === 'XLSX';
  const icon    = isXlsx ? 'fa-file-excel' : 'fa-file-csv';
  const label   = isXlsx ? 'Download Excel' : 'Download CSV';

  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="flex items-center gap-[7px] h-[36px] px-[14px] rounded-[11px] text-[10px] font-bold text-white disabled:opacity-60 hover:opacity-90 active:scale-95 transition-all flex-shrink-0"
      style={{ background: GRADIENT, boxShadow: loading ? 'none' : GRADIENT_SHADOW }}
    >
      {loading
        ? <><i className="fa fa-circle-notch fa-spin text-[9px]"/>Generating…</>
        : <><i className={`fa ${icon} text-[10px]`}/>{label}</>
      }
    </button>
  );
}

function RegionAreaFilter({ regionIds, areaIds, onRegionChange, onAreaChange, areas }) {
  const { user, isRegionalUser } = useAuth();
  const isRU         = isRegionalUser();
  const userRegionId = user?.region_id ?? null;

  const regionOptions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([value, label]) => ({ value, label }));
  }, [areas]);

  const areaOptions = useMemo(() => {
    const filtered = isRU
      ? areas.filter(a => a.region_id === userRegionId)
      : regionIds && regionIds.size > 0
        ? areas.filter(a => regionIds.has(a.region_id))
        : areas;
    return filtered.map(a => ({ value: a.area_id, label: a.area_name }));
  }, [areas, regionIds, isRU, userRegionId]);

  const lockedDesc = useMemo(
    () => isRU ? (areas.find(a => a.region_id === userRegionId)?.region_desc ?? `Region ${userRegionId}`) : null,
    [isRU, areas, userRegionId],
  );

  function handleRegionChange(newSet) {
    onRegionChange(newSet);
    onAreaChange(new Set()); // reset areas
  }

  return (
    <>
      {isRU ? (
        <div className="flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[10px] text-brand-textDim flex-shrink-0 select-none">
          <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
          <span>{lockedDesc}</span>
        </div>
      ) : (
        <MultiSelect
          options={regionOptions}
          selected={regionIds ?? new Set()}
          onChange={handleRegionChange}
          placeholder="All Regions"
          searchable
          style={{ width: 155 }}
        />
      )}
      <MultiSelect
        options={areaOptions}
        selected={areaIds ?? new Set()}
        onChange={onAreaChange}
        placeholder="All Areas"
        searchable
        style={{ width: 145 }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Report cards
// ---------------------------------------------------------------------------

function DiscoBillsCard({ areas, providers, onGenerated }) {
  const { user, isRegionalUser } = useAuth();
  const isRU = isRegionalUser();

  const [regionIds,   setRegionIds]   = useState(isRU && user?.region_id ? new Set([user.region_id]) : new Set());
  const [areaIds,     setAreaIds]     = useState(new Set());
  const [discoIds,    setDiscoIds]    = useState(new Set());
  const [dateFrom,    setDateFrom]    = useState('');
  const [dateTo,      setDateTo]      = useState('');
  const [loadingXlsx, setLoadingXlsx] = useState(false);
  const [loadingCsv,  setLoadingCsv]  = useState(false);
  const [error,       setError]       = useState(null);

  const discoOptions = providers.map(p => ({ value: p.provider_id, label: p.provider_name }));

  async function handleDownload(format) {
    const setter = format === 'XLSX' ? setLoadingXlsx : setLoadingCsv;
    setter(true);
    setError(null);
    try {
      const regionId = regionIds.size === 1 ? [...regionIds][0] : null;
      const areaId   = areaIds.size   === 1 ? [...areaIds][0]   : null;
      const blob = await generateDiscoBillsReport({
        region_id:  regionId,
        area_id:    areaId,
        disco_ids:  [...discoIds],
        date_from:  dateFrom || null,
        date_to:    dateTo   || null,
        format,
      });
      const ext  = format === 'XLSX' ? 'xlsx' : 'csv';
      downloadBlob(blob, `disco_bill_report.${ext}`);
      onGenerated();
    } catch (e) {
      setError(e.message);
    } finally {
      setter(false);
    }
  }

  return (
    <div
      className="flex-1 min-w-0 bg-brand-card rounded-[22px] border border-brand-border flex flex-col"
      style={{ boxShadow: '0 2px 12px rgba(0,0,0,.06)' }}
    >
      {/* Card header */}
      <div
        className="px-[22px] py-[18px] border-b border-brand-border rounded-t-[22px] flex items-center gap-[12px]"
        style={{ background: 'rgba(102,126,234,.04)' }}
      >
        <div
          className="w-[34px] h-[34px] rounded-[11px] flex items-center justify-center text-[13px] text-white flex-shrink-0"
          style={{ background: GRADIENT }}
        >
          <i className="fa fa-file-invoice-dollar"/>
        </div>
        <div>
          <div className="text-[12px] font-extrabold text-brand-text tracking-[-0.2px]">Bill Report</div>
          <div className="text-[9px] text-brand-textFaint mt-[1px]">Detailed bill listing per branch / consumer</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-[14px] p-[22px] flex-1">
        {/* Region + Area */}
        <div>
          <label className="text-[9px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Scope
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <RegionAreaFilter
              regionIds={regionIds}
              areaIds={areaIds}
              onRegionChange={setRegionIds}
              onAreaChange={setAreaIds}
              areas={areas}
            />
          </div>
        </div>

        {/* Utility provider multi-select dropdown */}
        <div>
          <label className="text-[9px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Utility Provider
            {discoIds.size === 0 && (
              <span className="ml-[5px] font-normal normal-case text-brand-textFaint">all selected by default</span>
            )}
          </label>
          <MultiSelect
            options={discoOptions}
            selected={discoIds}
            onChange={setDiscoIds}
            placeholder="All Utility Providers"
            searchable
            style={{ width: '100%' }}
          />
        </div>

        {/* Date range */}
        <div>
          <label className="text-[9px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Due Date Range
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <DateInput label="From" value={dateFrom} onChange={setDateFrom}/>
            <DateInput label="To"   value={dateTo}   onChange={setDateTo}/>
          </div>
        </div>

        {error && (
          <div className="text-[10px] text-brand-bad bg-brand-bad/8 rounded-[10px] px-[12px] py-[8px]">
            <i className="fa fa-times-circle mr-[5px]"/>{error}
          </div>
        )}

        {/* Download buttons */}
        <div className="flex items-center gap-[8px] flex-wrap mt-auto pt-[4px]">
          <DownloadButton format="XLSX" loading={loadingXlsx} onClick={() => handleDownload('XLSX')}/>
          <DownloadButton format="CSV"  loading={loadingCsv}  onClick={() => handleDownload('CSV')}/>
        </div>
      </div>
    </div>
  );
}


function DiscoSummaryCard({ areas, onGenerated }) {
  const { user, isRegionalUser } = useAuth();
  const isRU = isRegionalUser();

  const [regionIds,   setRegionIds]   = useState(isRU && user?.region_id ? new Set([user.region_id]) : new Set());
  const [areaIds,     setAreaIds]     = useState(new Set());
  const [dateFrom,    setDateFrom]    = useState('');
  const [dateTo,      setDateTo]      = useState('');
  const [loadingXlsx, setLoadingXlsx] = useState(false);
  const [loadingCsv,  setLoadingCsv]  = useState(false);
  const [error,       setError]       = useState(null);

  async function handleDownload(format) {
    const setter = format === 'XLSX' ? setLoadingXlsx : setLoadingCsv;
    setter(true);
    setError(null);
    try {
      const regionId = regionIds.size === 1 ? [...regionIds][0] : null;
      const areaId   = areaIds.size   === 1 ? [...areaIds][0]   : null;
      const blob = await generateDiscoSummaryReport({
        region_id:  regionId,
        area_id:    areaId,
        date_from:  dateFrom || null,
        date_to:    dateTo   || null,
        format,
      });
      const ext  = format === 'XLSX' ? 'xlsx' : 'csv';
      downloadBlob(blob, `disco_summary_report.${ext}`);
      onGenerated();
    } catch (e) {
      setError(e.message);
    } finally {
      setter(false);
    }
  }

  return (
    <div
      className="flex-1 min-w-0 bg-brand-card rounded-[22px] border border-brand-border flex flex-col"
      style={{ boxShadow: '0 2px 12px rgba(0,0,0,.06)' }}
    >
      {/* Card header */}
      <div
        className="px-[22px] py-[18px] border-b border-brand-border rounded-t-[22px] flex items-center gap-[12px]"
        style={{ background: 'rgba(102,126,234,.04)' }}
      >
        <div
          className="w-[34px] h-[34px] rounded-[11px] flex items-center justify-center text-[13px] text-white flex-shrink-0"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#764ba2)' }}
        >
          <i className="fa fa-chart-bar"/>
        </div>
        <div>
          <div className="text-[12px] font-extrabold text-brand-text tracking-[-0.2px]">Summary by Utility Provider</div>
          <div className="text-[9px] text-brand-textFaint mt-[1px]">Bill count + total amount grouped by utility provider</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-[14px] p-[22px] flex-1">
        {/* Region + Area */}
        <div>
          <label className="text-[9px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Scope
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <RegionAreaFilter
              regionIds={regionIds}
              areaIds={areaIds}
              onRegionChange={setRegionIds}
              onAreaChange={setAreaIds}
              areas={areas}
            />
          </div>
        </div>

        {/* Date range */}
        <div>
          <label className="text-[9px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Due Date Range
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <DateInput label="From" value={dateFrom} onChange={setDateFrom}/>
            <DateInput label="To"   value={dateTo}   onChange={setDateTo}/>
          </div>
        </div>

        {error && (
          <div className="text-[10px] text-brand-bad bg-brand-bad/8 rounded-[10px] px-[12px] py-[8px]">
            <i className="fa fa-times-circle mr-[5px]"/>{error}
          </div>
        )}

        {/* Download buttons */}
        <div className="flex items-center gap-[8px] flex-wrap mt-auto pt-[4px]">
          <DownloadButton format="XLSX" loading={loadingXlsx} onClick={() => handleDownload('XLSX')}/>
          <DownloadButton format="CSV"  loading={loadingCsv}  onClick={() => handleDownload('CSV')}/>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recent Reports history
// ---------------------------------------------------------------------------

const REPORT_COLUMNS = [
  {
    id: 'type', label: 'Report Type', sortable: false,
    render: r => (
      <div className="text-[10px] font-semibold text-brand-text">
        {TYPE_LABELS[r.report_type] ?? r.report_type}
      </div>
    ),
  },
  {
    id: 'scope', label: 'Scope', sortable: false,
    render: r => {
      const p = r.params_json ?? {};
      const scopeParts = [];
      if (p.region_id) scopeParts.push(`Region ${p.region_id}`);
      if (p.area_id)   scopeParts.push(`Area ${p.area_id}`);
      const scopeStr = scopeParts.length ? scopeParts.join(', ') : 'All';
      const rowCount = p.row_count != null ? `${p.row_count} rows` : null;
      return (
        <>
          <div className="text-[10px] text-brand-textDim">{scopeStr}</div>
          {rowCount && <div className="text-[9px] text-brand-textFaint">{rowCount}</div>}
        </>
      );
    },
  },
  {
    id: 'format', label: 'Format', sortable: false, width: 80,
    render: r => {
      const isXlsx = r.format === 'XLSX';
      return (
        <span
          className="inline-flex items-center gap-[4px] text-[9px] font-bold px-[7px] py-[2px] rounded-full"
          style={isXlsx
            ? { background: 'rgba(47,168,106,.1)',   color: '#2FA86A' }
            : { background: 'rgba(14,165,233,.1)',   color: '#0EA5E9' }}
        >
          <i className={`fa ${isXlsx ? 'fa-file-excel' : 'fa-file-csv'} text-[9px]`}/>
          {r.format}
        </span>
      );
    },
  },
  {
    id: 'status', label: 'Status', sortable: false, width: 90,
    render: r => {
      const isSuccess = r.status === 'SUCCESS';
      return (
        <span
          className="text-[9px] font-semibold px-[7px] py-[2px] rounded-full"
          style={isSuccess
            ? { background: 'rgba(47,168,106,.1)',  color: '#2FA86A' }
            : { background: 'rgba(222,75,69,.1)',   color: '#DE4B45' }}
        >
          {r.status}
        </span>
      );
    },
  },
  {
    id: 'generated', label: 'Generated', sortable: false, width: 130,
    render: r => (
      <span className="text-[9px] text-brand-textFaint whitespace-nowrap" title={fmtDateTime(r.started_at)}>
        {timeAgo(r.started_at)}
      </span>
    ),
  },
  {
    id: 'rerun', label: 'Re-run', sortable: false, width: 100,
    render: r => <ReRunButton run={r}/>,
  },
];

function RecentReports({ refreshKey }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offset,  setOffset]  = useState(0);

  const [columnOrder, moveColumn, resetColumnOrder] = useColumnOrder('reports-table-columns', REPORT_COLUMNS.map(c => c.id));
  const orderedColumns = orderColumns(columnOrder, REPORT_COLUMNS);
  const pagedHistory = history.slice(offset, offset + DEFAULT_PAGE_SIZE);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getReportHistory();
      setHistory(data);
      setOffset(0);
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center gap-[8px] py-6 text-[10px] text-brand-textFaint">
        <i className="fa fa-circle-notch fa-spin"/>Loading history…
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
        <div
          className="w-[44px] h-[44px] rounded-[14px] flex items-center justify-center text-[17px] text-white"
          style={{ background: GRADIENT }}
        >
          <i className="fa fa-history"/>
        </div>
        <div>
          <div className="text-[12px] font-extrabold text-brand-text mb-1">No reports yet</div>
          <div className="text-[10px] text-brand-textDim">Generated reports will appear here for re-download.</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative bg-brand-card rounded-[20px] border border-brand-border overflow-hidden"
      style={{ boxShadow: '0 1px 8px rgba(0,0,0,.05)' }}
    >
      <button
        onClick={resetColumnOrder}
        title="Restore default column order"
        className="absolute top-[10px] right-[12px] z-10 w-[26px] h-[26px] rounded-[8px] flex items-center justify-center text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
      >
        <i className="fa fa-undo text-[9px]"/>
      </button>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <DraggableTableHead
            columns={REPORT_COLUMNS}
            order={columnOrder}
            onReorder={moveColumn}
          />
          <tbody>
            {pagedHistory.map(r => (
              <tr
                key={r.report_id}
                className="border-b border-brand-shell hover:bg-[rgba(102,126,234,.03)] transition-colors"
              >
                {orderedColumns.map(col => (
                  <td key={col.id} className="px-[16px] py-[11px]">{col.render(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination total={history.length} limit={DEFAULT_PAGE_SIZE} offset={offset} onChange={setOffset}/>
    </div>
  );
}

function ReRunButton({ run }) {
  const [loading, setLoading] = useState(false);
  const [done,    setDone]    = useState(false);
  const [error,   setError]   = useState(null);

  const p          = run.params_json ?? {};
  const isDiscoB   = run.report_type === 'DISCO_BILLS';

  async function handleReRun() {
    setLoading(true);
    setError(null);
    setDone(false);
    try {
      const params = {
        region_id: p.region_id ?? null,
        area_id:   p.area_id   ?? null,
        date_from: p.date_from ?? null,
        date_to:   p.date_to   ?? null,
        format:    run.format,
      };
      let blob;
      if (isDiscoB) {
        blob = await generateDiscoBillsReport({ ...params, disco_ids: p.disco_ids ?? [] });
      } else {
        blob = await generateDiscoSummaryReport(params);
      }
      const ext  = run.format === 'XLSX' ? 'xlsx' : 'csv';
      const base = FILENAME_BASE[run.report_type] ?? 'report';
      const dateStr = run.started_at ? new Date(run.started_at).toISOString().slice(0, 10) : null;
      downloadBlob(blob, dateStr ? `${base}_${dateStr}.${ext}` : `${base}.${ext}`);
      setDone(true);
      setTimeout(() => setDone(false), 3000);
    } catch (e) {
      setError(e.message);
      setTimeout(() => setError(null), 4000);
    } finally {
      setLoading(false);
    }
  }

  if (done) return <span className="text-[9px] text-brand-good font-semibold"><i className="fa fa-check mr-[4px]"/>Downloaded</span>;
  if (error) return <span className="text-[9px] text-brand-bad">{error.slice(0, 30)}</span>;

  return (
    <button
      onClick={handleReRun}
      disabled={loading}
      className="inline-flex items-center gap-[5px] text-[9px] font-semibold text-brand-blueDeep hover:underline disabled:opacity-50"
    >
      {loading
        ? <><i className="fa fa-circle-notch fa-spin text-[9px]"/>Generating…</>
        : <><i className="fa fa-download text-[9px]"/>Download again</>
      }
    </button>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ReportsPage() {
  const [areas,      setAreas]      = useState([]);
  const [providers,  setProviders]  = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    getAreas().then(setAreas).catch(() => {});
    getProviders().then(setProviders).catch(() => {});
  }, []);

  function handleGenerated() {
    // Bump key to re-fetch history after a successful report generation
    setRefreshKey(k => k + 1);
  }

  return (
    <main style={{ padding: '20px 22px 18px' }}>

        {/* ── Page title (page-specific — lives in content, not the global header) ── */}
        <div className="mb-4">
          <div className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px]">
            Reports
          </div>
        </div>

        {/* Two report cards */}
        <div className="flex gap-[18px] flex-wrap">
          <DiscoBillsCard
            areas={areas}
            providers={providers}
            onGenerated={handleGenerated}
          />
          <DiscoSummaryCard
            areas={areas}
            onGenerated={handleGenerated}
          />
        </div>

        {/* Recent Reports history */}
        <div className="mt-[28px]">
          <div className="flex items-center gap-[10px] mb-[14px]">
            <div className="text-[13px] font-extrabold text-brand-text tracking-[-0.2px]">
              Recent Reports
            </div>
            <div className="flex-1 h-px bg-brand-border"/>
            <span className="text-[9px] text-brand-textFaint">Your reports only</span>
          </div>
          <RecentReports refreshKey={refreshKey}/>
        </div>
    </main>
  );
}
