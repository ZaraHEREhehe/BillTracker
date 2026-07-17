import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { getSummary, getUpcomingDues } from '../../api/dashboard';
import { fmtRs, daysUntil } from './utils';

import useBillFilters   from '../Bills/useBillFilters';
import BillsFilterBar   from '../Bills/BillsFilterBar';
import BillsTableView   from '../Bills/BillsTableView';
import KpiCard          from './components/KpiCard';
import ExpenditureChart from './components/ExpenditureChart';
import UpcomingDues     from './components/UpcomingDues';
import TopBranches      from './components/TopBranches';
import BillDetailDrawer from '../Bills/components/BillDetailDrawer';
import Toast            from '../../components/Toast';

// Local YYYY-MM-DD (no UTC shift), used for the "Due This Week" table filter.
function isoLocal(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export default function DashboardPage() {
  const f = useBillFilters();   // one shared filter bar drives cards, chart AND table

  const [summary,      setSummary]      = useState(null);
  const [dues,         setDues]         = useState([]);
  const [wLoading,     setWLoading]     = useState(true);
  const [activeBillId, setActiveBillId] = useState(null);
  const [exportErr,    setExportErr]    = useState(null);
  const [refreshKey,   setRefreshKey]   = useState(0);

  const tableSectionRef = useRef(null);

  // Region/area scope comes from the shared filter bar.
  const regionIds = useMemo(() => [...f.selectedRegionIds], [f.selectedRegionIds]);
  const areaIds   = useMemo(() => [...f.selectedAreaIds],   [f.selectedAreaIds]);
  const scopeKey  = `${regionIds.join(',')}|${areaIds.join(',')}`;

  // ── Fetch region-scoped summary + dues (limit ≤ 50, the endpoint's cap) ──────
  const fetchWidgets = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setWLoading(true);
    try {
      const [s, d] = await Promise.all([getSummary(areaIds, regionIds), getUpcomingDues(areaIds, regionIds, 50)]);
      setSummary(s);
      setDues(d);
    } catch { /* keep last-known values on a transient error */ }
    finally { if (!silent) setWLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  useEffect(() => { fetchWidgets(); }, [fetchWidgets]);
  const refreshAfterPaid = useCallback(() => {
    fetchWidgets({ silent: true });
    setRefreshKey(k => k + 1);   // also refresh Top Branches exposure
  }, [fetchWidgets]);

  // Clicking a top branch filters the bills table to it (search matches branch name).
  const handleBranchClick = (name) => {
    f.handleSearchChange(name);
    tableSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ── Derived card values (straight off the summary — exact) ───────────────────
  const todayStr = useMemo(() => isoLocal(new Date()), []);
  const weekStr  = useMemo(() => { const d = new Date(); d.setDate(d.getDate() + 7); return isoLocal(d); }, []);

  const totalBills = summary?.total_bills ?? 0;
  const paidCount  = summary?.paid_count  ?? 0;
  const collectPct = totalBills > 0 ? (paidCount / totalBills) * 100 : 0;
  const collectLabel = wLoading
    ? '—'
    : paidCount > 0 && Math.round(collectPct) === 0 ? '<1%' : `${collectPct.toFixed(0)}%`;

  // "Bills Due This Week" panel: unpaid bills due within the next 7 days only.
  // Anything already past its due date is excluded — that's the Overdue card's job.
  const dueThisWeek = useMemo(
    () => dues.filter(d => { const n = daysUntil(d.due_date); return n >= 0 && n <= 7; }),
    [dues],
  );

  // ── Which card matches the table's current filter (for the active highlight) ──
  const st = [...f.selectedStatuses];
  const only = (s) => st.length === 1 && st[0] === s;
  const dueActive     = only('UNPAID') && f.filters.due_date_from === todayStr && f.filters.due_date_to === weekStr;
  const overdueActive = only('OVERDUE');
  const unpaidActive  = only('UNPAID') && !f.filters.due_date_from && !f.filters.due_date_to;
  const paidActive    = only('PAID');

  const apply = (active, quick) => {
    f.applyQuickFilter(active ? {} : quick);
    if (!active) tableSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex flex-col gap-4 font-sans mx-auto w-full" style={{ padding: '18px 22px 24px', maxWidth: 1600 }}>
      {/* ── Global filter bar (drives cards, chart & table) ── */}
      <BillsFilterBar f={f} onError={setExportErr}/>

      {/* ── KPI cards — each click filters the bills table below ── */}
      <div className="grid gap-[14px]" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
        <KpiCard
          tone="danger" icon="fa-exclamation-triangle" label="Overdue"
          value={wLoading ? '—' : fmtRs(summary?.overdue_amount ?? 0)}
          sub={wLoading ? '' : `${summary?.overdue_count ?? 0} bill${(summary?.overdue_count ?? 0) !== 1 ? 's' : ''} · pay now`}
          active={overdueActive} loading={wLoading}
          onClick={() => apply(overdueActive, { statuses: ['OVERDUE'] })}
        />
        <KpiCard
          tone="warn" icon="fa-clock" label="Due This Week"
          value={wLoading ? '—' : fmtRs(summary?.due_week_amount ?? 0)}
          sub={wLoading ? '' : `${summary?.due_week_count ?? 0} bill${(summary?.due_week_count ?? 0) !== 1 ? 's' : ''} · next 7 days`}
          active={dueActive} loading={wLoading}
          onClick={() => apply(dueActive, { statuses: ['UNPAID'], dueFrom: todayStr, dueTo: weekStr })}
        />
        <KpiCard
          tone="info" icon="fa-file-invoice-dollar" label="Unpaid"
          value={wLoading ? '—' : fmtRs(summary?.unpaid_amount ?? 0)}
          sub={wLoading ? '' : `${summary?.unpaid_count ?? 0} outstanding`}
          active={unpaidActive} loading={wLoading}
          onClick={() => apply(unpaidActive, { statuses: ['UNPAID'] })}
        />
        <KpiCard
          tone="success" icon="fa-check-circle" label="Collection Rate"
          value={collectLabel}
          sub={wLoading ? '' : `${paidCount.toLocaleString()} of ${totalBills.toLocaleString()} paid`}
          pct={collectPct}
          active={paidActive} loading={wLoading}
          onClick={() => apply(paidActive, { statuses: ['PAID'] })}
        />
      </div>

      {/* ── Middle row: Top Branches (where the risk is) + chart + next-to-pay dues ── */}
      <div className="grid gap-4" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.35fr) minmax(0,0.92fr)', height: 320 }}>
        <div className="border border-[rgba(102,126,234,.12)] bg-brand-card rounded-[20px] min-h-0 overflow-hidden"
             style={{ padding: '15px 14px' }}>
          <TopBranches
            areaIds={f.selectedAreaIds}
            regionIds={f.selectedRegionIds}
            refreshKey={refreshKey}
            onBranchClick={handleBranchClick}
          />
        </div>

        <div className="grid min-w-0">
          <ExpenditureChart
            areaIds={f.selectedAreaIds}
            regionIds={f.selectedRegionIds}
            summary={summary}
            loadingSummary={wLoading}
          />
        </div>

        <aside className="border border-[rgba(102,126,234,.12)] rounded-[20px] overflow-y-auto min-h-0"
               style={{ padding: '16px 14px', background: 'linear-gradient(180deg,#fff 0%,#faf9ff 100%)' }}>
          <UpcomingDues
            dues={dueThisWeek}
            loading={wLoading}
            onViewAll={() => apply(false, { statuses: ['UNPAID'], dueFrom: todayStr, dueTo: weekStr })}
            onBillClick={setActiveBillId}
          />
        </aside>
      </div>

      {/* ── The bills table ── */}
      <div ref={tableSectionRef} style={{ scrollMarginTop: 12 }}>
        <BillsTableView f={f} title="Bills" onOpenBill={setActiveBillId} onDataChange={refreshAfterPaid}/>
      </div>

      {activeBillId && (
        <BillDetailDrawer
          billId={activeBillId}
          onClose={() => setActiveBillId(null)}
          onStatusChange={billId => { f.markPaidLocal(billId); refreshAfterPaid(); }}
        />
      )}
      {exportErr && <Toast message={exportErr} onDone={() => setExportErr(null)}/>}
    </div>
  );
}
