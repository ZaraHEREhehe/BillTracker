import { useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { previewBulkUploadAccounts, commitBulkUploadAccounts } from '../../../api/accounts';
import { getProviders } from '../../../api/providers';

const ACCENT    = '#6366f1';
const GRADIENT  = 'linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%)';

const STATE_CFG = {
  NEW:             { label: 'New',             color: '#10b981', bg: 'rgba(16,185,129,.10)'  },
  UPDATE:          { label: 'Update',          color: '#f59e0b', bg: 'rgba(245,158,11,.10)'  },
  NO_CHANGE:       { label: 'No Change',       color: '#94a3b8', bg: 'rgba(148,163,184,.10)' },
  NEEDS_ATTENTION: { label: 'Needs Attention', color: '#ef4444', bg: 'rgba(239,68,68,.10)'   },
};

const CYCLE_LABEL = { MONTHLY: 'Monthly', BIMONTHLY: 'Bi-Monthly', QUARTERLY: 'Quarterly' };

// ── Step bar ─────────────────────────────────────────────────────────────────

function StepBar({ step }) {
  const steps = ['Upload', 'Review', 'Confirm'];
  return (
    <div className="flex items-center justify-center gap-0 px-8 py-5">
      {steps.map((label, i) => {
        const done   = step > i;
        const active = step === i;
        return (
          <div key={label} className="flex items-center">
            <div className="flex flex-col items-center gap-[6px]">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-extrabold transition-all duration-300"
                style={
                  done   ? { background: '#10b981', color: '#fff', boxShadow: '0 0 0 4px rgba(16,185,129,.15)' } :
                  active ? { background: GRADIENT,  color: '#fff', boxShadow: '0 0 0 4px rgba(99,102,241,.18)' } :
                           { background: 'var(--color-brand-shell,#f1f5f9)', color: '#94a3b8', border: '2px solid #e2e8f0' }
                }
              >
                {done ? <i className="fa fa-check text-[10px]"/> : i + 1}
              </div>
              <span
                className="text-[9px] font-bold tracking-wide"
                style={{ color: active ? ACCENT : done ? '#10b981' : '#94a3b8' }}
              >
                {label.toUpperCase()}
              </span>
            </div>
            {i < 2 && (
              <div
                className="w-16 h-[3px] mx-2 rounded-full transition-all duration-500 mb-5"
                style={{ background: step > i ? '#10b981' : '#e2e8f0' }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Section header ────────────────────────────────────────────────────────────

function SectionHeader({ state, count, extra }) {
  if (!count) return null;
  const cfg = STATE_CFG[state];
  return (
    <div className="flex items-center gap-3 mb-3">
      <span
        className="text-[10px] font-extrabold tracking-widest uppercase px-3 py-[5px] rounded-full"
        style={{ background: cfg.bg, color: cfg.color }}
      >
        {cfg.label}
      </span>
      <span className="text-[12px] font-bold" style={{ color: cfg.color }}>
        {count} {count === 1 ? 'row' : 'rows'}
      </span>
      {extra && (
        <span className="ml-auto text-[10px] font-semibold text-brand-textFaint">{extra}</span>
      )}
    </div>
  );
}

// ── Update card ───────────────────────────────────────────────────────────────

const DIFF_LABELS = {
  reference_no:  'Reference No.',
  billing_cycle: 'Billing Cycle',
};

function displayVal(field, val) {
  if (field === 'billing_cycle') return CYCLE_LABEL[val] ?? val ?? '—';
  return val ?? '—';
}

function UpdateCard({ row, resolution, onResolve }) {
  const diff = row.diff || [];
  return (
    <div
      className="rounded-2xl overflow-hidden mb-3 border"
      style={{ borderColor: 'rgba(245,158,11,.2)', borderLeft: '4px solid #f59e0b' }}
    >
      {/* Card header */}
      <div className="flex items-center gap-3 px-5 py-3" style={{ background: 'rgba(245,158,11,.06)' }}>
        <span className="text-[10px] font-bold text-brand-textFaint bg-brand-shell px-2 py-[2px] rounded-md">
          Row {row.row_num}
        </span>
        <span className="text-[12px] font-bold text-brand-text flex-1 truncate">{row.provider_name}</span>
        <span
          className="font-mono text-[10px] font-bold px-2 py-[3px] rounded-lg"
          style={{ background: 'rgba(245,158,11,.15)', color: '#b45309' }}
        >
          {row.consumer_no}
        </span>
      </div>

      {diff.length === 0 ? (
        <div className="px-5 py-3 text-[11px] text-brand-textFaint">No differences</div>
      ) : (
        <div>
          <div className="grid grid-cols-[130px_1fr_1fr] gap-3 px-5 py-2 border-b border-brand-shell">
            {['Field', 'Current (DB)', 'Incoming (Excel)'].map(h => (
              <span key={h} className="text-[9px] font-extrabold text-brand-textFaint uppercase tracking-[1px]">{h}</span>
            ))}
          </div>
          {diff.map(d => {
            const useExcel = resolution?.[d.field] ?? false;
            return (
              <div key={d.field} className="grid grid-cols-[130px_1fr_1fr] gap-3 px-5 py-3 items-center border-b border-brand-shell last:border-b-0">
                <span className="text-[10px] font-semibold text-brand-text">{DIFF_LABELS[d.field] ?? d.field}</span>
                <button
                  type="button"
                  onClick={() => onResolve(row.row_num, d.field, false)}
                  className="flex items-center gap-2 px-3 py-[7px] rounded-xl text-left border-2 transition-all text-[10px] font-medium"
                  style={!useExcel
                    ? { borderColor: '#10b981', background: 'rgba(16,185,129,.08)', color: '#059669', fontWeight: 700 }
                    : { borderColor: '#e2e8f0', background: 'transparent', color: '#94a3b8' }}
                >
                  <i className={`fa ${!useExcel ? 'fa-check-circle' : 'fa-circle-o'} flex-shrink-0`}/>
                  <span className="truncate">{String(displayVal(d.field, d.db_value))}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResolve(row.row_num, d.field, true)}
                  className="flex items-center gap-2 px-3 py-[7px] rounded-xl text-left border-2 transition-all text-[10px] font-medium"
                  style={useExcel
                    ? { borderColor: '#f59e0b', background: 'rgba(245,158,11,.08)', color: '#b45309', fontWeight: 700 }
                    : { borderColor: '#e2e8f0', background: 'transparent', color: '#94a3b8' }}
                >
                  <i className={`fa ${useExcel ? 'fa-check-circle' : 'fa-circle-o'} flex-shrink-0`}/>
                  <span className="truncate">{String(displayVal(d.field, d.excel_value))}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Simple row ────────────────────────────────────────────────────────────────

function SimpleRow({ row, state }) {
  const cfg = STATE_CFG[state];
  return (
    <div
      className="flex items-center gap-3 px-4 py-3 rounded-xl mb-2 border"
      style={{ background: cfg.bg, borderColor: `${cfg.color}25`, borderLeft: `3px solid ${cfg.color}` }}
    >
      <span className="text-[9px] font-bold text-brand-textFaint w-[28px] flex-shrink-0">r{row.row_num}</span>
      <span className="text-[11px] font-semibold text-brand-text flex-1 truncate">{row.provider_name}</span>
      <span className="font-mono text-[9px] font-bold text-brand-textFaint">{row.consumer_no}</span>
    </div>
  );
}

// ── Template download ─────────────────────────────────────────────────────────

const ACCOUNT_COLS = [
  { name: 'Consumer No.',  required: true  },
  { name: 'NTN',           required: false, note: 'one of NTN or Provider required' },
  { name: 'Provider',      required: false, note: 'provider name or NTN' },
  { name: 'Branch Code',   required: false },
  { name: 'Reference No.', required: false },
  { name: 'Billing Cycle', required: false },
  { name: 'Active',        required: false },
];

const ACCOUNT_SAMPLES = [
  ['12345678901', '1234567-8', 'LESCO',  'AK-LHR-001', 'REF-2024-001', 'MONTHLY',   'TRUE'],
  ['98765432100', '8765432-1', 'MEPCO',  'AK-KHI-002', 'REF-2024-002', 'BIMONTHLY', 'TRUE'],
  ['11223344556', '1122334-5', 'IESCO',  'AK-ISB-003', 'REF-2024-003', 'QUARTERLY', 'TRUE'],
];

function downloadAccountTemplate() {
  const cells = ACCOUNT_COLS.map(c => `<Cell><Data ss:Type="String">${c.name}</Data></Cell>`).join('');
  const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Accounts"><Table><Row>${cells}</Row></Table></Worksheet></Workbook>`;
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = 'accounts_template.xls'; a.click();
  URL.revokeObjectURL(url);
}

function SampleTable() {
  const [refBusy, setRefBusy] = useState(false);

  async function downloadRef() {
    setRefBusy(true);
    try {
      const providers = await getProviders().catch(() => []);
      const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const cell = v => `<Cell><Data ss:Type="String">${x(v)}</Data></Cell>`;
      const headerRow = `<Row>${cell('Provider Name')}${cell('NTN')}${cell('Utility Type')}</Row>`;
      const dataRows = providers.map(p => `<Row>${cell(p.provider_name)}${cell(p.ntn ?? '')}${cell(p.utility_type)}</Row>`).join('');
      const sheet = `<Worksheet ss:Name="Utility Providers and NTN"><Table>${headerRow}${dataRows}</Table></Worksheet>`;
      const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${sheet}</Workbook>`;
      const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'reference_utility_providers_ntn.xls'; a.click();
      URL.revokeObjectURL(url);
    } catch {}
    setRefBusy(false);
  }

  return (
    <div className="rounded-xl overflow-hidden" style={{ border: '1px solid #d0d7de' }}>
      {/* Toolbar */}
      <div
        className="flex items-center justify-between px-3 py-[8px] border-b"
        style={{ background: '#f6f8fa', borderColor: '#d0d7de' }}
      >
        <span className="text-[10px] font-semibold" style={{ color: '#57606a' }}>
          Sample — <span style={{ color: '#cf222e' }}>*</span> required · Provider matched by NTN first, then name
        </span>
        <div className="flex gap-[6px]">
          <button
            type="button"
            onClick={downloadRef}
            disabled={refBusy}
            title="Download all utility providers with their NTN numbers from DB"
            className="flex items-center gap-[5px] h-[26px] px-[10px] rounded-[7px] border text-[9px] font-semibold transition-colors disabled:opacity-60"
            style={{ borderColor: '#d0d7de', color: '#57606a', background: '#fff' }}
            onMouseEnter={e => { e.currentTarget.style.background = '#eaeef2'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#fff'; }}
          >
            {refBusy
              ? <i className="fa fa-spinner fa-spin" style={{ fontSize: 9 }}/>
              : <i className="fa fa-bolt" style={{ fontSize: 9 }}/>
            }
            Providers &amp; NTN
          </button>
          <button
            type="button"
            onClick={downloadAccountTemplate}
            className="flex items-center gap-[5px] h-[26px] px-[10px] rounded-[7px] border text-[9px] font-semibold transition-colors"
            style={{ borderColor: 'rgba(99,102,241,.35)', color: '#6366f1', background: 'rgba(99,102,241,.05)' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99,102,241,.1)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(99,102,241,.05)'; }}
          >
            <i className="fa fa-download" style={{ fontSize: 9 }}/>
            Template
          </button>
        </div>
      </div>

      {/* Spreadsheet grid */}
      <div className="overflow-x-auto">
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 580 }}>
          <thead>
            <tr>
              <th style={{ width: 30, background: '#f2f3f5', border: '1px solid #d0d7de', padding: '5px 8px', textAlign: 'center', fontSize: 10, color: '#9ca3af', fontWeight: 500 }}/>
              {ACCOUNT_COLS.map(c => (
                <th
                  key={c.name}
                  title={c.note}
                  style={{
                    background: '#f2f3f5',
                    border: '1px solid #d0d7de',
                    padding: '5px 10px',
                    textAlign: 'left',
                    fontSize: 11,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    color: c.required ? '#c0392b' : '#57606a',
                  }}
                >
                  {c.name}{c.required ? ' *' : ''}
                  {c.note && <i className="fa fa-info-circle" style={{ marginLeft: 4, fontSize: 8, opacity: 0.6 }}/>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ACCOUNT_SAMPLES.map((rowData, ri) => (
              <tr key={ri}>
                <td style={{ background: '#f6f8fa', border: '1px solid #e5e7eb', padding: '4px 8px', textAlign: 'center', fontSize: 10, color: '#9ca3af' }}>
                  {ri + 1}
                </td>
                {rowData.map((val, ci) => (
                  <td
                    key={ci}
                    style={{
                      border: '1px solid #e5e7eb',
                      padding: '5px 10px',
                      fontSize: 11,
                      fontFamily: '"Consolas","Courier New",monospace',
                      color: '#24292f',
                      whiteSpace: 'nowrap',
                      background: ri % 2 === 1 ? '#f9fafb' : '#fff',
                    }}
                  >
                    {val}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Drop zone ─────────────────────────────────────────────────────────────────

function DropZone({ onFile }) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);
  return (
    <div
      onDragOver={e => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
      onClick={() => inputRef.current?.click()}
      className="flex flex-col items-center justify-center gap-4 border-2 border-dashed rounded-2xl py-12 cursor-pointer transition-all duration-200"
      style={{
        borderColor: drag ? ACCENT : '#e2e8f0',
        background: drag ? 'rgba(99,102,241,.04)' : 'rgba(248,250,252,1)',
      }}
    >
      {/* Upload symbol in a purple box */}
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center text-[26px] text-white"
        style={{ background: GRADIENT, boxShadow: '0 8px 24px rgba(99,102,241,.3)' }}
      >
        <i className="fa fa-upload"/>
      </div>
      <div className="text-center">
        <div className="text-[14px] font-bold text-brand-text">Drop your Excel file here</div>
        <div className="text-[11px] text-brand-textFaint mt-1">.xlsx only</div>
      </div>
      {/* Explicit Upload button below */}
      <button
        type="button"
        onClick={e => { e.stopPropagation(); inputRef.current?.click(); }}
        className="flex items-center gap-[7px] px-5 py-[9px] rounded-[12px] text-[12px] font-bold text-white transition-opacity hover:opacity-90"
        style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(99,102,241,.35)' }}
      >
        <i className="fa fa-upload text-[11px]"/>
        Upload
      </button>
      <input ref={inputRef} type="file" accept=".xlsx" className="hidden"
        onChange={e => { const f = e.target.files[0]; if (f) onFile(f); }}/>
    </div>
  );
}

// ── Attention conflict list ────────────────────────────────────────────────────

const selectBase =
  'w-full appearance-none bg-white border-2 rounded-xl px-4 py-[9px] text-[11px] text-brand-text outline-none cursor-pointer transition-[border-color] duration-150 font-medium';

function AttentionConflictList({ rows, resolutions, onResolveProvider, onSkipRow, providers, effectiveDupCount }) {
  return (
    <div className="space-y-3">
      {rows.map(row => {
        const issues     = row.issues || [];
        const res        = resolutions[row.row_num] || {};
        const hasFixable = issues.some(
          i => i.resolution === 'provider_id' || i.type === 'DUPLICATE_IN_FILE',
        );
        const isAutoSkip = !hasFixable;
        const isSkipped  = !isAutoSkip && res.skip === true;

        let allDone = hasFixable;
        if (hasFixable) {
          for (const issue of issues) {
            if (issue.resolution === 'provider_id' && !res.provider_id) { allDone = false; break; }
            if (issue.type === 'DUPLICATE_IN_FILE' && !res.skip) {
              if (effectiveDupCount(row.pair_key) > 1) { allDone = false; break; }
            }
          }
        }

        const accentColor = isAutoSkip ? '#94a3b8' : isSkipped ? '#94a3b8' : allDone ? '#10b981' : '#ef4444';

        return (
          <div
            key={row.row_num}
            className="rounded-2xl border overflow-hidden"
            style={{
              borderColor: `${accentColor}30`,
              borderLeft: `4px solid ${accentColor}`,
              background: 'var(--color-brand-card,#fff)',
              boxShadow: '0 1px 6px rgba(0,0,0,.05)',
            }}
          >
            {/* Card header */}
            <div
              className="flex items-center gap-3 px-5 py-[13px]"
              style={{ background: `${accentColor}08` }}
            >
              <span className="text-[9px] font-extrabold text-brand-textFaint bg-brand-shell px-[8px] py-[3px] rounded-md tracking-wide flex-shrink-0">
                ROW {row.row_num}
              </span>

              {row.provider_name ? (
                <span
                  className="text-[10px] font-bold px-2 py-[3px] rounded-lg flex-shrink-0"
                  style={{
                    background: isAutoSkip ? 'rgba(148,163,184,.12)' : `${accentColor}15`,
                    color: accentColor,
                  }}
                >
                  {row.provider_name}
                </span>
              ) : (
                <span className="text-[10px] text-brand-textFaint px-2 flex-shrink-0">——</span>
              )}

              <span className="font-mono text-[12px] font-bold text-brand-text flex-1 truncate min-w-0">
                {row.consumer_no || <span className="italic font-normal text-brand-textFaint">No consumer no.</span>}
              </span>

              {isAutoSkip && (
                <span className="text-[9px] font-extrabold tracking-widest uppercase px-3 py-[4px] rounded-full bg-brand-shell text-brand-textFaint flex-shrink-0">
                  Auto-skip
                </span>
              )}
              {isSkipped && (
                <button
                  type="button"
                  onClick={() => onSkipRow(row.row_num, false)}
                  className="flex items-center gap-[6px] text-[9px] font-bold px-3 py-[4px] rounded-full transition-all flex-shrink-0 border"
                  style={{ background: 'rgba(148,163,184,.1)', color: '#94a3b8', borderColor: '#e2e8f0' }}
                >
                  <i className="fa fa-times-circle"/> Skipped · <span style={{ color: ACCENT }}>undo</span>
                </button>
              )}
              {!isAutoSkip && !isSkipped && allDone && (
                <span className="flex items-center gap-[5px] text-[9px] font-bold text-[#10b981] bg-[rgba(16,185,129,.1)] px-3 py-[4px] rounded-full flex-shrink-0">
                  <i className="fa fa-check"/> Resolved
                </span>
              )}
              {!isAutoSkip && !isSkipped && !allDone && (
                <span className="flex items-center gap-[5px] text-[9px] font-bold text-[#ef4444] bg-[rgba(239,68,68,.1)] px-3 py-[4px] rounded-full flex-shrink-0">
                  <i className="fa fa-exclamation"/> Action needed
                </span>
              )}
            </div>

            {/* Issue rows */}
            <div className="divide-y divide-brand-shell">
              {issues.map((issue, iidx) => {

                // ── Provider mismatch ─────────────────────────────────────
                if (issue.resolution === 'provider_id') {
                  const resolved = !!res.provider_id;
                  return (
                    <div key={iidx} className="flex items-center gap-4 px-5 py-4 flex-wrap">
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px]"
                          style={{ background: 'rgba(239,68,68,.1)', color: '#ef4444' }}
                        >
                          <i className="fa fa-bolt"/>
                        </div>
                        <span className="text-[10px] font-bold text-brand-textFaint uppercase tracking-wide">Provider</span>
                      </div>
                      <span className="text-[11px] text-brand-textDim flex-shrink-0">
                        <span className="font-mono bg-brand-shell px-[6px] py-[2px] rounded-md text-[10px] font-semibold mr-1">
                          {row.provider_ntn || row.provider_name || '—'}
                        </span>
                        not found — select correct:
                      </span>
                      <div className="flex-1 min-w-[200px] relative">
                        <select
                          value={res.provider_id ?? ''}
                          onChange={e => onResolveProvider(row.row_num, e.target.value ? Number(e.target.value) : null)}
                          className={selectBase}
                          style={{ borderColor: resolved ? '#10b981' : '#e2e8f0' }}
                        >
                          <option value="">Choose provider…</option>
                          {providers.map(p => (
                            <option key={p.provider_id} value={p.provider_id}>
                              {p.provider_name} — {p.utility_type}
                            </option>
                          ))}
                        </select>
                        <i className="fa fa-chevron-down absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
                      </div>
                      {resolved && (
                        <span className="flex items-center gap-1 text-[9px] font-bold text-[#10b981] flex-shrink-0">
                          <i className="fa fa-check-circle text-[12px]"/>
                        </span>
                      )}
                    </div>
                  );
                }

                // ── Duplicate pair in file ────────────────────────────────
                if (issue.type === 'DUPLICATE_IN_FILE') {
                  return (
                    <div key={iidx} className="px-5 py-4 space-y-3">
                      <div className="flex items-start gap-2">
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] flex-shrink-0 mt-[1px]"
                          style={{ background: 'rgba(239,68,68,.1)', color: '#ef4444' }}
                        >
                          <i className="fa fa-copy"/>
                        </div>
                        <span className="text-[11px] text-brand-textDim leading-relaxed">{issue.message}</span>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap pl-9">
                        <button
                          type="button"
                          onClick={() => onSkipRow(row.row_num, true)}
                          className="flex items-center gap-2 h-[40px] px-4 rounded-xl border-2 text-[11px] font-semibold transition-all flex-shrink-0"
                          style={{ borderColor: '#e2e8f0', color: '#94a3b8' }}
                          onMouseEnter={e => { e.currentTarget.style.borderColor = '#ef4444'; e.currentTarget.style.color = '#ef4444'; }}
                          onMouseLeave={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.color = '#94a3b8'; }}
                        >
                          <i className="fa fa-times"/> Skip this row
                        </button>
                      </div>
                    </div>
                  );
                }

                // ── Unfixable ─────────────────────────────────────────────
                return (
                  <div key={iidx} className="flex items-start gap-3 px-5 py-4" style={{ background: 'rgba(148,163,184,.04)' }}>
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center text-[10px] flex-shrink-0" style={{ background: 'rgba(148,163,184,.12)', color: '#94a3b8' }}>
                      <i className="fa fa-ban"/>
                    </div>
                    <span className="text-[11px] text-brand-textFaint leading-relaxed">{issue.message}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Main modal ────────────────────────────────────────────────────────────────

export default function AccountsBulkUploadModal({ onClose, onImportDone }) {
  const [step,    setStep]    = useState(0);
  const [preview, setPreview] = useState(null);
  const [providers, setProviders] = useState([]);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState(null);
  const [report,  setReport]  = useState(null);

  const [updateResolutions,    setUpdateResolutions]    = useState({});
  const [attentionResolutions, setAttentionResolutions] = useState({});
  const [dataLoaded,           setDataLoaded]           = useState(false);

  async function loadDropdownData() {
    if (dataLoaded) return;
    const ps = await getProviders().catch(() => []);
    setProviders(ps);
    setDataLoaded(true);
  }

  async function handleFile(file) {
    setError(null); setBusy(true);
    try {
      await loadDropdownData();
      const data = await previewBulkUploadAccounts(file);
      setPreview(data);
      setUpdateResolutions({});
      setAttentionResolutions({});
      setStep(1);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  function handleUpdateResolve(rowNum, field, useExcel) {
    setUpdateResolutions(prev => ({ ...prev, [rowNum]: { ...prev[rowNum], [field]: useExcel } }));
  }
  function handleResolveProvider(rowNum, providerId) {
    setAttentionResolutions(prev => ({ ...prev, [rowNum]: { ...prev[rowNum], provider_id: providerId } }));
  }
  function handleSkipRow(rowNum, shouldSkip) {
    setAttentionResolutions(prev => ({
      ...prev,
      [rowNum]: shouldSkip
        ? { ...prev[rowNum], skip: true }
        : { ...prev[rowNum], skip: false },
    }));
  }

  // Live duplicate count — re-evaluates as rows are skipped so the other
  // copy's flag clears automatically. Uses pair_key for grouping.
  function effectiveDupCount(pairKey) {
    if (!preview || !pairKey) return 0;
    return preview.rows.filter(r => {
      if (r.state !== 'NEEDS_ATTENTION' || r.pair_key !== pairKey) return false;
      if (!r.issues?.some(i => i.type === 'DUPLICATE_IN_FILE')) return false;
      const res = attentionResolutions[r.row_num] || {};
      return !res.skip;
    }).length;
  }

  function isAttentionRowResolved(row) {
    const issues = row.issues || [];
    const res    = attentionResolutions[row.row_num] || {};
    for (const issue of issues) {
      if (issue.resolution === 'provider_id' && !res.provider_id) return false;
      if (issue.type === 'DUPLICATE_IN_FILE') {
        if (res.skip) continue;
        if (effectiveDupCount(row.pair_key) > 1) return false;
      }
    }
    return true;
  }

  const unresolvedCount = useMemo(() => {
    if (!preview) return 0;
    return preview.rows
      .filter(r => r.state === 'NEEDS_ATTENTION')
      .filter(r => !isAttentionRowResolved(r))
      .length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, attentionResolutions]);

  function buildCommitRows() {
    if (!preview) return [];
    const rows = [];

    for (const row of preview.rows) {
      if (row.state === 'NO_CHANGE') continue;

      if (row.state === 'NEEDS_ATTENTION') {
        const issues     = row.issues || [];
        const res        = attentionResolutions[row.row_num] || {};
        const hasFixable = issues.some(
          i => i.resolution === 'provider_id' || i.type === 'DUPLICATE_IN_FILE',
        );
        if (!hasFixable) continue;
        if (res.skip)    continue;

        const needsProvider = issues.some(i => i.resolution === 'provider_id');
        const hasDup        = issues.some(i => i.type === 'DUPLICATE_IN_FILE');

        if (needsProvider && !res.provider_id) continue;
        if (hasDup && effectiveDupCount(row.pair_key) > 1) continue;

        const resolvedProviderId = res.provider_id ?? row.provider_id;
        // If branch or consumer is still missing (auto-skip case), skip
        if (!row.branch_id || !row.consumer_no || !resolvedProviderId) continue;

        rows.push({
          action:       row.db_account_id ? 'UPDATE' : 'CREATE',
          account_id:   row.db_account_id ?? null,
          branch_id:    row.branch_id,
          provider_id:  resolvedProviderId,
          consumer_no:  row.consumer_no,
          reference_no: row.reference_no,
          billing_cycle: row.billing_cycle ?? 'MONTHLY',
          is_active:    true,
        });
        continue;
      }

      if (row.state === 'NEW') {
        rows.push({
          action:       'CREATE',
          branch_id:    row.branch_id,
          provider_id:  row.provider_id,
          consumer_no:  row.consumer_no,
          reference_no: row.reference_no,
          billing_cycle: row.billing_cycle ?? 'MONTHLY',
          is_active:    true,
        });
        continue;
      }

      if (row.state === 'UPDATE') {
        const res  = updateResolutions[row.row_num] || {};
        const db   = row.db_values || {};
        const diff = row.diff || [];
        function resolveField(field, excelVal, dbVal) {
          if (!diff.find(d => d.field === field)) return dbVal;
          return res[field] ? excelVal : dbVal;
        }
        rows.push({
          action:       'UPDATE',
          account_id:   row.db_account_id,
          branch_id:    row.branch_id,
          provider_id:  row.provider_id,
          consumer_no:  row.consumer_no,
          reference_no: resolveField('reference_no',  row.reference_no,  db.reference_no),
          billing_cycle: resolveField('billing_cycle', row.billing_cycle, db.billing_cycle) ?? 'MONTHLY',
          is_active:    true,
        });
      }
    }
    return rows;
  }

  async function handleConfirm() {
    setError(null); setBusy(true);
    try {
      const result = await commitBulkUploadAccounts(buildCommitRows());
      setReport(result);
      setStep(2);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const rowsByState = useMemo(() => {
    if (!preview) return {};
    const g = { NEW: [], UPDATE: [], NO_CHANGE: [], NEEDS_ATTENTION: [] };
    for (const r of preview.rows) g[r.state]?.push(r);
    return g;
  }, [preview]);

  const summary = preview?.summary ?? {};

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 60, background: 'rgba(8,8,24,.55)', backdropFilter: 'blur(4px)' }}
      onClick={step === 0 ? onClose : undefined}
    >
      <div
        className="w-full bg-brand-card rounded-3xl overflow-hidden flex flex-col"
        style={{ maxWidth: 780, maxHeight: '92vh', boxShadow: '0 32px 80px rgba(0,0,0,.28), 0 0 0 1px rgba(255,255,255,.06)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 pt-6 pb-0 flex-shrink-0">
          <div className="flex items-center gap-4">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center text-[17px] text-white flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 6px 20px rgba(99,102,241,.4)' }}
            >
              <i className="fa fa-upload"/>
            </div>
            <div>
              <div className="text-[15px] font-extrabold text-brand-text leading-tight">Bulk Import Accounts</div>
              <div className="text-[10px] text-brand-textFaint mt-[2px]">Upload an Excel file to create or update multiple accounts at once</div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors flex-shrink-0"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
        </div>

        <StepBar step={step}/>

        <div className="h-px bg-brand-shell flex-shrink-0"/>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">

          {/* ── Step 0: Upload ── */}
          {step === 0 && (
            <div className="space-y-4">
              {error && (
                <div className="flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-[11px] font-medium">
                  <i className="fa fa-exclamation-circle text-[13px] mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}
              {busy ? (
                <div className="flex flex-col items-center py-14 gap-4">
                  <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: GRADIENT }}>
                    <i className="fa fa-spinner fa-spin text-[21px] text-white"/>
                  </div>
                  <span className="text-[12px] font-semibold text-brand-textFaint">Analysing file…</span>
                </div>
              ) : <DropZone onFile={handleFile}/>}

              <SampleTable/>
            </div>
          )}

          {/* ── Step 1: Review ── */}
          {step === 1 && preview && (
            <div className="space-y-6">
              {error && (
                <div className="flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-[11px] font-medium">
                  <i className="fa fa-exclamation-circle text-[13px] mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}

              {/* Summary bar */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: 'NEEDS_ATTENTION', n: summary.needs_attention_count, label: 'need attention' },
                  { key: 'NEW',             n: summary.new_count,             label: 'new'            },
                  { key: 'UPDATE',          n: summary.update_count,          label: 'updates'        },
                  { key: 'NO_CHANGE',       n: summary.no_change_count,       label: 'unchanged'      },
                ].filter(x => x.n > 0).map(({ key, n, label }) => (
                  <span
                    key={key}
                    className="flex items-center gap-2 px-4 py-[6px] rounded-xl text-[11px] font-semibold border"
                    style={{
                      background: STATE_CFG[key].bg,
                      color: STATE_CFG[key].color,
                      borderColor: `${STATE_CFG[key].color}25`,
                    }}
                  >
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: STATE_CFG[key].color }}/>
                    <span className="font-extrabold">{n}</span> {label}
                  </span>
                ))}
              </div>

              {/* NEEDS_ATTENTION */}
              {(rowsByState.NEEDS_ATTENTION || []).length > 0 && (
                <div>
                  <SectionHeader
                    state="NEEDS_ATTENTION"
                    count={(rowsByState.NEEDS_ATTENTION || []).length}
                    extra={unresolvedCount > 0 ? `${unresolvedCount} unresolved` : '✓ All resolved'}
                  />
                  <AttentionConflictList
                    rows={rowsByState.NEEDS_ATTENTION}
                    resolutions={attentionResolutions}
                    onResolveProvider={handleResolveProvider}
                    onSkipRow={handleSkipRow}
                    providers={providers}
                    effectiveDupCount={effectiveDupCount}
                  />
                </div>
              )}

              {/* UPDATE */}
              {(rowsByState.UPDATE || []).length > 0 && (
                <div>
                  <SectionHeader state="UPDATE" count={(rowsByState.UPDATE || []).length}/>
                  <p className="text-[10px] text-brand-textFaint mb-3 -mt-1">
                    DB value is selected by default. Click a value to override with the Excel version.
                  </p>
                  {(rowsByState.UPDATE || []).map(row => (
                    <UpdateCard key={row.row_num} row={row}
                      resolution={updateResolutions[row.row_num]}
                      onResolve={handleUpdateResolve}/>
                  ))}
                </div>
              )}

              {/* NEW */}
              {(rowsByState.NEW || []).length > 0 && (
                <div>
                  <SectionHeader state="NEW" count={(rowsByState.NEW || []).length}/>
                  {(rowsByState.NEW || []).map(row => <SimpleRow key={row.row_num} row={row} state="NEW"/>)}
                </div>
              )}

              {/* NO_CHANGE */}
              {(rowsByState.NO_CHANGE || []).length > 0 && (
                <div>
                  <SectionHeader state="NO_CHANGE" count={(rowsByState.NO_CHANGE || []).length}/>
                  {(rowsByState.NO_CHANGE || []).map(row => <SimpleRow key={row.row_num} row={row} state="NO_CHANGE"/>)}
                </div>
              )}
            </div>
          )}

          {/* ── Step 2: Done ── */}
          {step === 2 && report && (
            <div className="py-4">
              {report.errors.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-[19px] text-white bg-red-500 flex-shrink-0">
                      <i className="fa fa-times"/>
                    </div>
                    <div>
                      <div className="text-[14px] font-extrabold text-brand-bad">Import rolled back</div>
                      <div className="text-[11px] text-brand-textFaint">No changes were saved to the database.</div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-red-200 overflow-hidden mt-2">
                    {report.errors.map((e, i) => (
                      <div key={i} className="flex items-start gap-3 px-5 py-3 text-[11px] text-red-700 border-b border-red-100 last:border-b-0">
                        <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>{e}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center py-8 gap-5 text-center">
                  <div
                    className="w-20 h-20 rounded-3xl flex items-center justify-center text-[31px] text-white"
                    style={{ background: 'linear-gradient(135deg,#10b981,#059669)', boxShadow: '0 12px 40px rgba(16,185,129,.35)' }}
                  >
                    <i className="fa fa-check"/>
                  </div>
                  <div>
                    <div className="text-[19px] font-extrabold text-brand-text">Import complete!</div>
                    <div className="text-[12px] text-brand-textFaint mt-1">
                      {report.created_count > 0 && (
                        <span className="mr-3">
                          <span className="font-bold text-brand-text">{report.created_count}</span>
                          {' '}{report.created_count !== 1 ? 'accounts' : 'account'} added
                        </span>
                      )}
                      {report.updated_count > 0 && (
                        <span>
                          <span className="font-bold text-brand-text">{report.updated_count}</span>
                          {' '}{report.updated_count !== 1 ? 'accounts' : 'account'} updated
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-2 text-[10px] font-medium px-4 py-2 rounded-xl"
                    style={{ background: 'rgba(16,185,129,.08)', color: '#059669' }}
                  >
                    <i className="fa fa-shield"/> Every change has been recorded in the Audit Log
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="h-px bg-brand-shell flex-shrink-0"/>
        <div className="flex gap-3 px-6 py-4 flex-shrink-0">
          {step === 0 && (
            <button
              onClick={onClose}
              className="flex-1 h-11 rounded-2xl border-2 border-brand-border text-[12px] font-bold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors"
            >
              Cancel
            </button>
          )}
          {step === 1 && (
            <>
              <button
                onClick={() => { setStep(0); setPreview(null); setError(null); }}
                disabled={busy}
                className="h-11 px-5 rounded-2xl border-2 border-brand-border text-[12px] font-bold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50"
              >
                <i className="fa fa-arrow-left mr-2"/>Back
              </button>
              <div className="flex-1"/>
              <button
                onClick={handleConfirm}
                disabled={busy || unresolvedCount > 0}
                className="h-11 px-7 rounded-2xl text-[12px] font-extrabold text-white transition-all hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ background: GRADIENT, boxShadow: unresolvedCount === 0 && !busy ? '0 4px 20px rgba(99,102,241,.4)' : undefined }}
              >
                {busy && <i className="fa fa-spinner fa-spin text-[11px]"/>}
                {unresolvedCount > 0
                  ? `Resolve ${unresolvedCount} row${unresolvedCount !== 1 ? 's' : ''} first`
                  : busy ? 'Importing…' : 'Confirm and Import'}
              </button>
            </>
          )}
          {step === 2 && (
            <button
              onClick={() => { onImportDone(); onClose(); }}
              className="flex-1 h-11 rounded-2xl text-[12px] font-extrabold text-white"
              style={{ background: GRADIENT, boxShadow: '0 4px 20px rgba(99,102,241,.4)' }}
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
