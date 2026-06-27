/**
 * Reports page — DISCO Bill Report and DISCO Summary Report.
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
import Sidebar from '../Dashboard/components/Sidebar';
import NotesPanel from '../../components/NotesPanel';
import AlertsPanel from '../../components/AlertsPanel';
import UserAvatarMenu from '../../components/UserAvatarMenu';
import { getAreas } from '../../api/areas';
import { getProviders } from '../../api/providers';
import { generateDiscoBillsReport, generateDiscoSummaryReport, getReportHistory } from '../../api/reports';

const GRADIENT        = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';
const GRADIENT_SHADOW = '0 4px 12px rgba(102,126,234,.3)';

const FORMAT_LABELS = { XLSX: 'Excel (.xlsx)', CSV: 'CSV (.csv)' };
const TYPE_LABELS   = { DISCO_BILLS: 'DISCO Bill Report', DISCO_SUMMARY: 'DISCO Summary Report' };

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
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[11px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep disabled:opacity-60 disabled:cursor-default"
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
      <span className="text-[11px] text-brand-textFaint flex-shrink-0">{label}</span>
      <input
        type="date"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] px-[10px] py-[7px] text-brand-text text-[11px] outline-none focus:border-brand-blueDeep transition-[border-color]"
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
      className="flex items-center gap-[7px] h-[36px] px-[14px] rounded-[11px] text-[11px] font-bold text-white disabled:opacity-60 hover:opacity-90 active:scale-95 transition-all flex-shrink-0"
      style={{ background: GRADIENT, boxShadow: loading ? 'none' : GRADIENT_SHADOW }}
    >
      {loading
        ? <><i className="fa fa-circle-notch fa-spin text-[10px]"/>Generating…</>
        : <><i className={`fa ${icon} text-[11px]`}/>{label}</>
      }
    </button>
  );
}

// Cascading Region → Area filter pair (mirrors Dashboard's AreaFilters but
// returns raw region_id / area_id rather than navigating).
function RegionAreaFilter({ regionId, areaId, onRegionChange, onAreaChange, areas, locked }) {
  const { user, isRegionalUser } = useAuth();
  const isRU         = isRegionalUser();
  const userRegionId = user?.region_id ?? null;

  const regions = useMemo(() => {
    const seen = new Map();
    areas.forEach(a => { if (!seen.has(a.region_id)) seen.set(a.region_id, a.region_desc); });
    return [...seen.entries()].map(([rid, desc]) => ({ value: rid, label: desc }));
  }, [areas]);

  const visibleAreas = useMemo(
    () => regionId ? areas.filter(a => a.region_id === regionId) : areas,
    [areas, regionId],
  );

  const lockedDesc = useMemo(
    () => isRU ? (areas.find(a => a.region_id === userRegionId)?.region_desc ?? `Region ${userRegionId}`) : null,
    [isRU, areas, userRegionId],
  );

  return (
    <>
      {isRU ? (
        <div className="flex items-center gap-[6px] h-[36px] px-[11px] bg-brand-card border-[1.5px] border-brand-border rounded-[12px] text-[11px] text-brand-textDim flex-shrink-0 select-none">
          <i className="fa fa-map-marker-alt text-[9px] text-brand-textFaint"/>
          <span>{lockedDesc}</span>
        </div>
      ) : (
        <FilterSelect
          value={regionId ?? ''}
          onChange={e => { onRegionChange(e.target.value ? Number(e.target.value) : null); onAreaChange(null); }}
          placeholder="All Regions"
          options={regions}
          style={{ width: 150 }}
        />
      )}
      <FilterSelect
        value={areaId ?? ''}
        onChange={e => onAreaChange(e.target.value ? Number(e.target.value) : null)}
        placeholder="All Areas"
        options={visibleAreas.map(a => ({ value: a.area_id, label: a.area_name }))}
        style={{ width: 140 }}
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

  const [regionId,    setRegionId]    = useState(isRU ? (user?.region_id ?? null) : null);
  const [areaId,      setAreaId]      = useState(null);
  const [discoIds,    setDiscoIds]    = useState([]);
  const [dateFrom,    setDateFrom]    = useState('');
  const [dateTo,      setDateTo]      = useState('');
  const [loadingXlsx, setLoadingXlsx] = useState(false);
  const [loadingCsv,  setLoadingCsv]  = useState(false);
  const [error,       setError]       = useState(null);

  function toggleDisco(id) {
    setDiscoIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function handleDownload(format) {
    const setter = format === 'XLSX' ? setLoadingXlsx : setLoadingCsv;
    setter(true);
    setError(null);
    try {
      const blob = await generateDiscoBillsReport({
        region_id:  regionId,
        area_id:    areaId,
        disco_ids:  discoIds,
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
          className="w-[34px] h-[34px] rounded-[11px] flex items-center justify-center text-[14px] text-white flex-shrink-0"
          style={{ background: GRADIENT }}
        >
          <i className="fa fa-file-invoice-dollar"/>
        </div>
        <div>
          <div className="text-[13px] font-extrabold text-brand-text tracking-[-0.2px]">DISCO Bill Report</div>
          <div className="text-[10px] text-brand-textFaint mt-[1px]">Detailed bill listing per branch / consumer</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-[14px] p-[22px] flex-1">
        {/* Region + Area */}
        <div>
          <label className="text-[10px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Scope
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <RegionAreaFilter
              regionId={regionId}
              areaId={areaId}
              onRegionChange={setRegionId}
              onAreaChange={setAreaId}
              areas={areas}
            />
          </div>
        </div>

        {/* DISCO multi-select */}
        <div>
          <label className="text-[10px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            DISCO
            {discoIds.length > 0 && (
              <button
                onClick={() => setDiscoIds([])}
                className="ml-[7px] font-normal normal-case text-brand-blueDeep hover:underline"
              >
                Clear {discoIds.length} selected
              </button>
            )}
            {discoIds.length === 0 && (
              <span className="ml-[5px] font-normal normal-case text-brand-textFaint">all selected by default</span>
            )}
          </label>
          <div className="flex flex-wrap gap-[5px]">
            {providers.map(p => {
              const selected = discoIds.includes(p.provider_id);
              return (
                <button
                  key={p.provider_id}
                  onClick={() => toggleDisco(p.provider_id)}
                  title={p.provider_name}
                  className="text-[10px] font-semibold px-[8px] py-[3px] rounded-full border transition-colors max-w-[110px]"
                  style={selected ? {
                    background: 'rgba(102,126,234,.12)',
                    color: '#667eea',
                    borderColor: 'rgba(102,126,234,.35)',
                  } : {
                    background: 'transparent',
                    color: '#5C6B78',
                    borderColor: '#E4EAEF',
                  }}
                >
                  <span className="flex items-center gap-[4px]">
                    {selected && <i className="fa fa-check text-[8px] flex-shrink-0"/>}
                    <span className="truncate">{p.provider_name}</span>
                  </span>
                </button>
              );
            })}
            {providers.length === 0 && (
              <span className="text-[10px] text-brand-textFaint">No providers loaded</span>
            )}
          </div>
        </div>

        {/* Date range */}
        <div>
          <label className="text-[10px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Due Date Range
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <DateInput label="From" value={dateFrom} onChange={setDateFrom}/>
            <DateInput label="To"   value={dateTo}   onChange={setDateTo}/>
          </div>
        </div>

        {error && (
          <div className="text-[11px] text-brand-bad bg-brand-bad/8 rounded-[10px] px-[12px] py-[8px]">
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

  const [regionId,    setRegionId]    = useState(isRU ? (user?.region_id ?? null) : null);
  const [areaId,      setAreaId]      = useState(null);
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
          className="w-[34px] h-[34px] rounded-[11px] flex items-center justify-center text-[14px] text-white flex-shrink-0"
          style={{ background: 'linear-gradient(135deg,#7c3aed,#764ba2)' }}
        >
          <i className="fa fa-chart-bar"/>
        </div>
        <div>
          <div className="text-[13px] font-extrabold text-brand-text tracking-[-0.2px]">DISCO Summary Report</div>
          <div className="text-[10px] text-brand-textFaint mt-[1px]">Bill count + total amount grouped by DISCO</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-[14px] p-[22px] flex-1">
        {/* Region + Area */}
        <div>
          <label className="text-[10px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Scope
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <RegionAreaFilter
              regionId={regionId}
              areaId={areaId}
              onRegionChange={setRegionId}
              onAreaChange={setAreaId}
              areas={areas}
            />
          </div>
        </div>

        {/* Date range */}
        <div>
          <label className="text-[10px] font-bold text-brand-textDim uppercase tracking-[0.5px] mb-[8px] block">
            Due Date Range
          </label>
          <div className="flex items-center gap-[8px] flex-wrap">
            <DateInput label="From" value={dateFrom} onChange={setDateFrom}/>
            <DateInput label="To"   value={dateTo}   onChange={setDateTo}/>
          </div>
        </div>

        {error && (
          <div className="text-[11px] text-brand-bad bg-brand-bad/8 rounded-[10px] px-[12px] py-[8px]">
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

function RecentReports({ refreshKey }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getReportHistory();
      setHistory(data);
    } catch { /* non-fatal */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center gap-[8px] py-6 text-[11px] text-brand-textFaint">
        <i className="fa fa-circle-notch fa-spin"/>Loading history…
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
        <div
          className="w-[44px] h-[44px] rounded-[14px] flex items-center justify-center text-[18px] text-white"
          style={{ background: GRADIENT }}
        >
          <i className="fa fa-history"/>
        </div>
        <div>
          <div className="text-[13px] font-extrabold text-brand-text mb-1">No reports yet</div>
          <div className="text-[11px] text-brand-textDim">Generated reports will appear here for re-download.</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="bg-brand-card rounded-[20px] border border-brand-border overflow-hidden"
      style={{ boxShadow: '0 1px 8px rgba(0,0,0,.05)' }}
    >
      <table className="w-full border-collapse">
        <thead>
          <tr
            className="border-b border-brand-border text-left"
            style={{ background: 'rgba(102,126,234,.04)' }}
          >
            <th className="px-[16px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px]">Report Type</th>
            <th className="px-[16px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px]">Scope</th>
            <th className="px-[16px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[80px]">Format</th>
            <th className="px-[16px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[90px]">Status</th>
            <th className="px-[16px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[130px]">Generated</th>
            <th className="px-[16px] py-[10px] text-[10px] font-bold text-brand-textFaint uppercase tracking-[0.6px] w-[100px]">Re-run</th>
          </tr>
        </thead>
        <tbody>
          {history.map(r => {
            const p        = r.params_json ?? {};
            const scopeParts = [];
            if (p.region_id) scopeParts.push(`Region ${p.region_id}`);
            if (p.area_id)   scopeParts.push(`Area ${p.area_id}`);
            const scopeStr = scopeParts.length ? scopeParts.join(', ') : 'All';
            const rowCount = p.row_count != null ? `${p.row_count} rows` : null;
            const isXlsx   = r.format === 'XLSX';
            const isSuccess = r.status === 'SUCCESS';

            return (
              <tr
                key={r.report_id}
                className="border-b border-brand-shell hover:bg-[rgba(102,126,234,.03)] transition-colors"
              >
                <td className="px-[16px] py-[11px]">
                  <div className="text-[11px] font-semibold text-brand-text">
                    {TYPE_LABELS[r.report_type] ?? r.report_type}
                  </div>
                </td>
                <td className="px-[16px] py-[11px]">
                  <div className="text-[11px] text-brand-textDim">{scopeStr}</div>
                  {rowCount && <div className="text-[10px] text-brand-textFaint">{rowCount}</div>}
                </td>
                <td className="px-[16px] py-[11px]">
                  <span
                    className="inline-flex items-center gap-[4px] text-[10px] font-bold px-[7px] py-[2px] rounded-full"
                    style={isXlsx
                      ? { background: 'rgba(47,168,106,.1)',   color: '#2FA86A' }
                      : { background: 'rgba(14,165,233,.1)',   color: '#0EA5E9' }}
                  >
                    <i className={`fa ${isXlsx ? 'fa-file-excel' : 'fa-file-csv'} text-[9px]`}/>
                    {r.format}
                  </span>
                </td>
                <td className="px-[16px] py-[11px]">
                  <span
                    className="text-[10px] font-semibold px-[7px] py-[2px] rounded-full"
                    style={isSuccess
                      ? { background: 'rgba(47,168,106,.1)',  color: '#2FA86A' }
                      : { background: 'rgba(222,75,69,.1)',   color: '#DE4B45' }}
                  >
                    {r.status}
                  </span>
                </td>
                <td
                  className="px-[16px] py-[11px] text-[10px] text-brand-textFaint whitespace-nowrap"
                  title={fmtDateTime(r.started_at)}
                >
                  {timeAgo(r.started_at)}
                </td>
                <td className="px-[16px] py-[11px]">
                  <ReRunButton run={r}/>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
      const ext = run.format === 'XLSX' ? 'xlsx' : 'csv';
      downloadBlob(blob, `report_rerun_${run.report_id}.${ext}`);
      setDone(true);
      setTimeout(() => setDone(false), 3000);
    } catch (e) {
      setError(e.message);
      setTimeout(() => setError(null), 4000);
    } finally {
      setLoading(false);
    }
  }

  if (done) return <span className="text-[10px] text-brand-good font-semibold"><i className="fa fa-check mr-[4px]"/>Downloaded</span>;
  if (error) return <span className="text-[10px] text-brand-bad">{error.slice(0, 30)}</span>;

  return (
    <button
      onClick={handleReRun}
      disabled={loading}
      className="inline-flex items-center gap-[5px] text-[10px] font-semibold text-brand-blueDeep hover:underline disabled:opacity-50"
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
  const { user } = useAuth();
  const [areas,      setAreas]      = useState([]);
  const [providers,  setProviders]  = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

  useEffect(() => {
    getAreas().then(setAreas).catch(() => {});
    getProviders().then(setProviders).catch(() => {});
  }, []);

  function handleGenerated() {
    // Bump key to re-fetch history after a successful report generation
    setRefreshKey(k => k + 1);
  }

  return (
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
      <Sidebar/>

      <main className="flex flex-col flex-1 min-w-0 overflow-hidden">

        {/* ── Header ── */}
        <div
          className="flex items-start justify-between flex-wrap gap-3 flex-shrink-0"
          style={{ padding: '28px 28px 0' }}
        >
          <div>
            <div className="text-[11px] text-brand-textDim uppercase tracking-[1px]">
              Askari Bank · Utility Tracker
            </div>
            <div className="text-[21px] font-extrabold text-brand-text tracking-[-0.4px] mt-[2px]">
              Reports
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>
            <AlertsPanel/>
            <UserAvatarMenu initials={initials}/>
          </div>
        </div>

        {/* ── Content ── */}
        <div
          className="flex-1 overflow-y-auto"
          style={{ padding: '20px 28px 28px', scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
        >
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
              <div className="text-[14px] font-extrabold text-brand-text tracking-[-0.2px]">
                Recent Reports
              </div>
              <div className="flex-1 h-px bg-brand-border"/>
              <span className="text-[10px] text-brand-textFaint">Your reports only</span>
            </div>
            <RecentReports refreshKey={refreshKey}/>
          </div>
        </div>
      </main>
    </div>
  );
}
