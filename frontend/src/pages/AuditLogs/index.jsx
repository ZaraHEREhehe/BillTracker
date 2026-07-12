/**
 * Audit Logs page — complete change history for the BillTracker system.
 *
 * NOTE — SUPER ADMIN ONLY:
 * This page is intended exclusively for Super Admin users. RBAC is not yet
 * enforced in the auth layer; when role gating is added, this route must be
 * wrapped in a `RequireSuperAdmin` guard (both here and in the backend router).
 * Until then the "Super Admin only" badge in the header serves as a visible
 * signal that this data is sensitive and should not be exposed to lower roles.
 */
import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getAuditLogs, getAuditDistinctValues, getAuditActors } from '../../api/auditLogs';
import { computeDiff, fmtDiffValue } from './diff';
import MultiSelect from '../../components/MultiSelect';
import useColumnOrder from '../../components/table/useColumnOrder';
import DraggableTableHead, { orderColumns } from '../../components/table/DraggableTableHead';
import Pagination from '../../components/table/Pagination';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

// ── Display helpers ───────────────────────────────────────────────────────────

const ENTITY_TYPE_LABELS = {
  branch:           'Branch',
  utility_account:  'Account',
  bill:             'Bill',
};

const ACTION_LABELS = {
  BRANCH_UPDATE:  'Branch Updated',
  ACCOUNT_UPDATE: 'Account Updated',
  BILL_IMPORT:    'Bill Imported',
  BILL_CREATE:    'Bill Created',
};

function fmtEntityType(et) {
  return ENTITY_TYPE_LABELS[et] ?? et;
}

function fmtAction(action) {
  return ACTION_LABELS[action] ?? action.replace(/_/g, ' ');
}

function actionStyle(action) {
  const a = action.toUpperCase();
  if (a.includes('UPDATE')) return { bg: 'rgba(102,126,234,.12)', color: '#667eea' };
  if (a.includes('CREATE')) return { bg: 'rgba(47,168,106,.12)',  color: '#2FA86A' };
  if (a.includes('DELETE')) return { bg: 'rgba(222,75,69,.12)',   color: '#DE4B45' };
  if (a.includes('IMPORT')) return { bg: 'rgba(245,158,11,.12)',  color: '#D69A1F' };
  return { bg: 'rgba(156,163,175,.12)', color: '#9ca3af' };
}

function fmtField(f) {
  return f.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function fmtTimeAgo(dt) {
  const ms = Date.now() - new Date(dt).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7)  return `${d}d ago`;
  return new Date(dt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtAbsolute(dt) {
  return new Date(dt).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function actorInitials(name) {
  if (!name || name === 'System') return 'SYS';
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

// ── Shared filter select ──────────────────────────────────────────────────────

function FilterSelect({ value, onChange, placeholder, options, style }) {
  return (
    <div className="relative flex-shrink-0" style={style}>
      <select
        value={value}
        onChange={onChange}
        className="w-full appearance-none bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[11px] pr-[26px] py-[7px] text-brand-text text-[10px] font-sans outline-none cursor-pointer transition-[border-color] duration-200 focus:border-brand-blueDeep"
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

// ── Diff view (expanded per entry) ───────────────────────────────────────────

function DiffView({ entry }) {
  const changes = computeDiff(entry.before_json, entry.after_json);

  if (changes.length === 0) {
    return (
      <div className="px-[60px] pb-[10px] text-[10px] text-brand-textFaint italic">
        No field changes recorded for this event.
      </div>
    );
  }

  return (
    <div className="px-[60px] pb-[12px]">
      <div className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[0.8px] mb-[8px]">
        Changed Fields
      </div>
      <div className="space-y-[6px]">
        {changes.map(({ field, before, after }) => (
          <div key={field} className="flex items-start gap-[10px] text-[10px]">
            <span
              className="text-brand-textFaint flex-shrink-0 font-medium"
              style={{ minWidth: 130 }}
            >
              {fmtField(field)}
            </span>
            <div className="flex items-center gap-[8px] flex-wrap">
              {before !== null ? (
                <span
                  className="px-[7px] py-[2px] rounded-[5px] font-mono text-[9px]"
                  style={{
                    background: 'rgba(222,75,69,.08)',
                    color: '#DE4B45',
                    textDecoration: 'line-through',
                  }}
                >
                  {fmtDiffValue(before)}
                </span>
              ) : (
                <span className="text-[9px] text-brand-textFaint italic">—</span>
              )}
              <i className="fa fa-long-arrow-alt-right text-[9px] text-brand-textFaint flex-shrink-0"/>
              {after !== null ? (
                <span
                  className="px-[7px] py-[2px] rounded-[5px] font-mono text-[9px]"
                  style={{ background: 'rgba(47,168,106,.08)', color: '#2FA86A' }}
                >
                  {fmtDiffValue(after)}
                </span>
              ) : (
                <span className="text-[9px] text-brand-textFaint italic">—</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Column definitions (drag-reorderable; header + body both driven by this) ──

const AUDIT_COLUMNS = [
  {
    id: 'actor', label: 'Actor', sortable: false, width: 170,
    render: entry => (
      <div className="flex items-center gap-[9px]" title={entry.actor_name ?? 'System'}>
        <div
          className="w-[30px] h-[30px] rounded-full flex-shrink-0 flex items-center justify-center text-[9px] font-bold leading-none"
          style={
            entry.actor_id === null
              ? { background: 'rgba(156,163,175,.15)', color: '#9ca3af' }
              : { background: GRADIENT, color: '#fff' }
          }
        >
          {actorInitials(entry.actor_name)}
        </div>
        <span className="text-[10px] font-medium text-brand-text truncate">
          {entry.actor_name ?? 'System'}
        </span>
      </div>
    ),
  },
  {
    id: 'action', label: 'Action', sortable: false,
    render: entry => {
      const actionSty = actionStyle(entry.action);
      return (
        <span
          className="text-[9px] font-bold rounded-full px-[9px] py-[3px] whitespace-nowrap"
          style={{ background: actionSty.bg, color: actionSty.color }}
        >
          {fmtAction(entry.action)}
        </span>
      );
    },
  },
  {
    id: 'entity', label: 'Entity', sortable: false,
    render: entry => (
      <div className="flex items-center gap-[6px] min-w-0">
        <span className="text-[10px] text-brand-textFaint flex-shrink-0">
          {fmtEntityType(entry.entity_type)}
        </span>
        <span className="text-[10px] font-semibold text-brand-text font-mono flex-shrink-0">
          #{entry.entity_id}
        </span>
        <span className="text-[10px] text-brand-textFaint truncate">
          by {entry.actor_name}
        </span>
      </div>
    ),
  },
  {
    id: 'changes', label: 'Changes', sortable: false,
    render: entry => {
      const hasDiff   = entry.before_json || entry.after_json;
      const diffCount = hasDiff ? computeDiff(entry.before_json, entry.after_json).length : 0;
      return diffCount > 0 ? (
        <span className="text-[9px] text-brand-textFaint whitespace-nowrap">
          {diffCount} field{diffCount !== 1 ? 's' : ''} changed
        </span>
      ) : null;
    },
  },
  {
    id: 'when', label: 'When', sortable: false, align: 'right',
    render: entry => (
      <span
        className="text-[10px] text-brand-textFaint whitespace-nowrap tabular-nums"
        title={fmtAbsolute(entry.created_at)}
      >
        {fmtTimeAgo(entry.created_at)}
      </span>
    ),
  },
  {
    id: 'expand', label: '', sortable: false, width: 32,
    render: (entry, { expanded, hasDiff }) => hasDiff ? (
      <i
        className="fa fa-chevron-down text-[9px] text-brand-textFaint transition-transform"
        style={{ transform: expanded ? 'rotate(180deg)' : '' }}
      />
    ) : null,
  },
];

// ── Single audit entry row ────────────────────────────────────────────────────

function AuditEntryRow({ entry, isLast, columns }) {
  const [expanded, setExpanded] = useState(false);
  const hasDiff   = entry.before_json || entry.after_json;
  const rowBorder = !isLast ? 'border-b border-brand-shell' : '';

  return (
    <>
      {/* Main row */}
      <tr
        className={`${rowBorder} transition-colors ${hasDiff ? 'cursor-pointer hover:bg-[rgba(102,126,234,.02)]' : ''}`}
        onClick={() => hasDiff && setExpanded(e => !e)}
      >
        {columns.map(col => (
          <td
            key={col.id}
            className={`px-[14px] py-[10px] ${col.align === 'right' ? 'text-right' : 'text-left'}`}
          >
            {col.render(entry, { expanded, hasDiff })}
          </td>
        ))}
      </tr>

      {/* Expanded diff panel — animate in */}
      {hasDiff && (
        <tr className={rowBorder}>
          <td colSpan={columns.length} className="p-0">
            <div
              style={{
                display: 'grid',
                gridTemplateRows: expanded ? '1fr' : '0fr',
                transition: 'grid-template-rows 200ms ease',
              }}
            >
              <div style={{ overflow: 'hidden' }}>
                <DiffView entry={entry}/>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ── Skeleton row ──────────────────────────────────────────────────────────────

function SkeletonRow({ colSpan }) {
  return (
    <tr className="border-b border-brand-shell">
      <td colSpan={colSpan} className="px-4 py-[10px]">
        <div className="flex items-center gap-[12px]">
          <div className="w-[32px] h-[32px] rounded-full bg-brand-shell animate-pulse flex-shrink-0"/>
          <div className="w-[90px] h-[20px] rounded-full bg-brand-shell animate-pulse flex-shrink-0"/>
          <div className="flex flex-1 gap-[8px]">
            <div className="w-[50px] h-[13px] rounded bg-brand-shell animate-pulse"/>
            <div className="w-[28px] h-[13px] rounded bg-brand-shell animate-pulse"/>
            <div className="w-[90px] h-[13px] rounded bg-brand-shell animate-pulse"/>
          </div>
          <div className="w-[55px] h-[13px] rounded bg-brand-shell animate-pulse flex-shrink-0"/>
        </div>
      </td>
    </tr>
  );
}

// ── Main page component ───────────────────────────────────────────────────────

export default function AuditLogsPage() {
  const [searchParams] = useSearchParams();

  // Deep-link support: /audit-logs?entity_type=branch&entity_id=42
  const initEntityType = searchParams.get('entity_type') ?? '';
  const initEntityId   = searchParams.get('entity_id')   ?? '';

  const [filters, setFilters] = useState({
    entity_type: initEntityType ? [initEntityType] : [],
    action:      [],
    actor_id:    [],
    entity_id:   initEntityId,
    date_from:   '',
    date_to:     '',
    search:      '',
    limit:       20,
    offset:      0,
  });

  // Multi-select sets for entity_type, action, actor
  const [selectedEntityTypes, setSelectedEntityTypes] = useState(
    initEntityType ? new Set([initEntityType]) : new Set()
  );
  const [selectedActions, setSelectedActions] = useState(new Set());
  const [selectedActorIds, setSelectedActorIds] = useState(new Set());

  const [logs,    setLogs]    = useState([]);
  const [total,   setTotal]   = useState(0);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  // Filter dropdown options — loaded once on mount
  const [entityTypes, setEntityTypes] = useState([]);
  const [actions,     setActions]     = useState([]);
  const [actors,      setActors]      = useState([]);

  useEffect(() => {
    getAuditDistinctValues()
      .then(d => { setEntityTypes(d.entity_types); setActions(d.actions); })
      .catch(() => {});
    getAuditActors().then(setActors).catch(() => {});
  }, []);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAuditLogs(filters);
      setLogs(data.items);
      setTotal(data.total);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { fetchLogs(); }, [fetchLogs]);

  // Sync multi-select sets → array filter fields
  useEffect(() => {
    setFilters(f => ({
      ...f,
      entity_type: [...selectedEntityTypes],
      action:      [...selectedActions],
      actor_id:    [...selectedActorIds],
      offset: 0,
    }));
  }, [selectedEntityTypes, selectedActions, selectedActorIds]);

  function setFilter(key, value) {
    setFilters(f => ({ ...f, [key]: value, offset: 0 }));
  }

  function clearFilters() {
    setSelectedEntityTypes(new Set());
    setSelectedActions(new Set());
    setSelectedActorIds(new Set());
    setFilters({
      entity_type: [], action: [], actor_id: [], entity_id: '',
      date_from: '', date_to: '', search: '', limit: 20, offset: 0,
    });
  }

  const hasActiveFilters = !!(
    selectedEntityTypes.size || selectedActions.size || selectedActorIds.size ||
    filters.entity_id || filters.date_from || filters.date_to || filters.search
  );

  const isDeepLinked = !!(initEntityType && initEntityId);

  const [columnOrder, moveColumn, resetColumnOrder] = useColumnOrder('audit-logs-table-columns', AUDIT_COLUMNS.map(c => c.id));
  const orderedColumns = orderColumns(columnOrder, AUDIT_COLUMNS);

  return (
    <main className="flex flex-col gap-3" style={{ padding: '20px 22px 18px' }}>

          {/* ── Page header ── */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px]">
                Audit Logs
              </h1>
              <p className="text-[10px] text-brand-textFaint mt-[2px]">
                Complete change history — who edited what and when
              </p>
            </div>
            {/* Super Admin badge — visible reminder until RBAC is enforced */}
            <div
              className="flex items-center gap-[6px] text-[9px] font-semibold rounded-full px-[10px] py-[4px]"
              style={{
                background: 'rgba(222,75,69,.08)',
                color: '#DE4B45',
                border: '1px solid rgba(222,75,69,.2)',
              }}
            >
              <i className="fa fa-shield-alt text-[9px]"/>
              Super Admin only
            </div>
          </div>

          {/* ── Filter bar — search leads (proportionally wider), the dropdowns
                 flex-grow to an equal share so the row fills edge to edge with no gap ── */}
          <div className="bg-brand-card rounded-[16px] border border-brand-border px-4 py-[10px] flex items-center gap-2 flex-shrink-0 shadow-[0_2px_8px_rgba(26,26,46,.04)]">

            {/* Free-text search */}
            <div className="relative flex-[1.6] min-w-[150px]">
              <i className="fa fa-search absolute left-[9px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              <input
                type="text"
                value={filters.search}
                onChange={e => setFilter('search', e.target.value)}
                placeholder="Search action or entity ID…"
                className="w-full bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[24px] pr-[8px] py-[7px] text-[10px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <div className="flex-1 min-w-0">
              <MultiSelect
                options={entityTypes.map(et => ({ value: et, label: fmtEntityType(et) }))}
                selected={selectedEntityTypes}
                onChange={setSelectedEntityTypes}
                placeholder="Entity Type"
                style={{ width: '100%' }}
              />
            </div>

            <div className="flex-1 min-w-0">
              <MultiSelect
                options={actions.map(a => ({ value: a, label: fmtAction(a) }))}
                selected={selectedActions}
                onChange={setSelectedActions}
                placeholder="Action"
                searchable
                style={{ width: '100%' }}
              />
            </div>

            <div className="flex-1 min-w-0">
              <MultiSelect
                options={actors.map(a => ({ value: String(a.user_id), label: a.display_name }))}
                selected={selectedActorIds}
                onChange={setSelectedActorIds}
                placeholder="Actor"
                searchable
                style={{ width: '100%' }}
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {/* Entity ID */}
            <div className="relative flex-shrink-0">
              <i className="fa fa-hashtag absolute left-[9px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              <input
                type="text"
                value={filters.entity_id}
                onChange={e => setFilter('entity_id', e.target.value)}
                placeholder="Entity ID"
                className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[24px] pr-[8px] py-[7px] text-[10px] text-brand-text placeholder:text-brand-textFaint outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
                style={{ width: 100 }}
              />
            </div>

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            {/* Date range */}
            <div className="relative flex-shrink-0">
              <i className="fa fa-calendar absolute left-[9px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              <input
                type="date"
                value={filters.date_from}
                onChange={e => setFilter('date_from', e.target.value)}
                className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[24px] pr-[8px] py-[7px] text-[10px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
                style={{ width: 140 }}
              />
            </div>
            <span className="text-[9px] text-brand-textFaint flex-shrink-0">to</span>
            <div className="relative flex-shrink-0">
              <i className="fa fa-calendar absolute left-[9px] top-1/2 -translate-y-1/2 text-[9px] text-brand-textFaint pointer-events-none"/>
              <input
                type="date"
                value={filters.date_to}
                onChange={e => setFilter('date_to', e.target.value)}
                className="bg-brand-card border-[1.5px] border-brand-border rounded-[12px] pl-[24px] pr-[8px] py-[7px] text-[10px] text-brand-text outline-none transition-[border-color] duration-200 focus:border-brand-blueDeep"
                style={{ width: 140 }}
              />
            </div>

            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="flex items-center gap-[5px] text-[10px] font-medium text-brand-textDim hover:text-brand-bad transition-colors whitespace-nowrap flex-shrink-0"
              >
                <i className="fa fa-times-circle text-[10px]"/>
                Clear filters
              </button>
            )}

            <div className="w-px h-[26px] bg-brand-border flex-shrink-0"/>

            <button
              onClick={resetColumnOrder}
              title="Restore default column order"
              className="flex-shrink-0 w-[30px] h-[30px] rounded-[10px] flex items-center justify-center text-brand-textFaint hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)] transition-colors"
            >
              <i className="fa fa-undo text-[10px]"/>
            </button>
          </div>

          {/* ── Deep-link context banner ── */}
          {isDeepLinked && (selectedEntityTypes.size > 0 || filters.entity_id) && (
            <div className="flex items-center gap-[8px] bg-[rgba(102,126,234,.06)] border border-[rgba(102,126,234,.15)] rounded-[12px] px-[12px] py-[8px] flex-shrink-0">
              <i className="fa fa-filter text-[9px] text-brand-blueDeep flex-shrink-0"/>
              <span className="text-[10px] text-brand-textDim">
                Showing change history for{' '}
                <strong className="text-brand-text font-semibold">
                  {fmtEntityType([...selectedEntityTypes][0] ?? filters.entity_type)} #{filters.entity_id}
                </strong>
              </span>
              <button
                onClick={clearFilters}
                className="ml-auto text-[10px] text-brand-textFaint hover:text-brand-bad transition-colors"
                title="Clear filter"
              >
                <i className="fa fa-times"/>
              </button>
            </div>
          )}

          {/* ── Log list ── */}
          <div className="bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <DraggableTableHead
                  columns={AUDIT_COLUMNS}
                  order={columnOrder}
                  onReorder={moveColumn}
                />
                <tbody>
                  {loading ? (
                    Array.from({ length: 14 }, (_, i) => <SkeletonRow key={i} colSpan={orderedColumns.length}/>)

                  ) : error ? (
                    <tr>
                      <td colSpan={orderedColumns.length} className="py-[64px] text-center">
                        <div
                          className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mx-auto mb-3"
                          style={{ background: 'rgba(222,75,69,.08)' }}
                        >
                          <i className="fa fa-exclamation-triangle text-[19px] text-brand-bad"/>
                        </div>
                        <div className="text-[12px] font-semibold text-brand-text mb-1">Failed to load audit logs</div>
                        <div className="text-[10px] text-brand-textFaint mb-4">{error}</div>
                        <button
                          onClick={fetchLogs}
                          className="text-[10px] font-semibold text-brand-blueDeep hover:underline"
                        >
                          <i className="fa fa-redo text-[9px] mr-1"/>Retry
                        </button>
                      </td>
                    </tr>

                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={orderedColumns.length} className="py-[64px] text-center">
                        <div
                          className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center mx-auto mb-3"
                          style={{ background: 'rgba(102,126,234,.08)' }}
                        >
                          <i className="fa fa-history text-[19px] text-brand-blueDeep"/>
                        </div>
                        <div className="text-[12px] font-semibold text-brand-text mb-1">No audit history found</div>
                        <div className="text-[10px] text-brand-textFaint">
                          {hasActiveFilters
                            ? 'No events match these filters.'
                            : 'No audit events have been recorded yet.'}
                        </div>
                        {hasActiveFilters && (
                          <button
                            onClick={clearFilters}
                            className="mt-[10px] text-[10px] font-medium text-brand-blueDeep hover:underline"
                          >
                            Clear all filters
                          </button>
                        )}
                      </td>
                    </tr>

                  ) : (
                    logs.map((entry, i) => (
                      <AuditEntryRow
                        key={entry.audit_id}
                        entry={entry}
                        isLast={i === logs.length - 1}
                        columns={orderedColumns}
                      />
                    ))
                  )}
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

    </main>
  );
}
