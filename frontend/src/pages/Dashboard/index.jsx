import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getSummary, getUpcomingDues, getRecentJobs } from '../../api/dashboard';

import AreaFilters           from './components/AreaFilters';
import ExpenditureChart      from './components/ExpenditureChart';
import MetricCard            from './components/MetricCard';
import BranchExposureCards   from './components/BranchExposureCards';
import FinancialSummary      from './components/FinancialSummary';
import UpcomingDues          from './components/UpcomingDues';
import BranchSearchTypeahead from './components/BranchSearchTypeahead';
import BillDetailDrawer      from '../Bills/components/BillDetailDrawer';
import { fmtRs, fmtUnits }  from './utils';

export default function DashboardPage() {
  const navigate  = useNavigate();

  // ── Area / region filter (multi-select Sets) ─────────────────────────────
  const [selectedAreaIds,   setSelectedAreaIds]   = useState(new Set());
  const [selectedRegionIds, setSelectedRegionIds] = useState(new Set());

  // ── Data ─────────────────────────────────────────────────────────────────
  const [summary,      setSummary]      = useState(null);
  const [upcomingDues, setUpcomingDues] = useState([]);
  const [recentJobs,   setRecentJobs]   = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);
  const [activeBillId, setActiveBillId] = useState(null);

  const fetchAll = useCallback(async (areaIds, regionIds) => {
    const aIds = [...(areaIds  ?? [])];
    const rIds = [...(regionIds ?? [])];
    setLoading(true);
    setError(null);
    try {
      const [sum, dues, jobs] = await Promise.all([
        getSummary(aIds, rIds),
        getUpcomingDues(aIds, rIds),
        getRecentJobs(aIds, rIds),
      ]);
      setSummary(sum);
      setUpcomingDues(dues);
      setRecentJobs(jobs);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(selectedAreaIds, selectedRegionIds); }, [selectedAreaIds, selectedRegionIds, fetchAll]);

  // ── Build Bills URL carrying current region/area filter context ─────────
  function billsUrl(status) {
    const p = new URLSearchParams({ status });
    if (selectedRegionIds.size === 1) p.set('region_id', String([...selectedRegionIds][0]));
    if (selectedAreaIds.size   === 1) p.set('area_id',   String([...selectedAreaIds][0]));
    return `/bills?${p.toString()}`;
  }

  // ── Metric percentages ───────────────────────────────────────────────────
  const totalBills   = summary?.total_bills   ?? 0;
  const overdueCount = summary?.overdue_count ?? 0;
  const unpaidCount  = summary?.unpaid_count  ?? 0;
  const overduePct   = totalBills > 0 ? (overdueCount / totalBills) * 100 : 0;
  const unpaidPct    = totalBills > 0 ? (unpaidCount  / totalBills) * 100 : 0;

  return (
    <div className="flex gap-4 font-sans" style={{ padding: '20px 22px 18px' }}>
      {/* ── MAIN COLUMN ── */}
      <main className="flex flex-col gap-4 flex-1 min-w-0">
        {/* Error banner */}
        {error && (
          <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[10px]">
            {error} — <button className="underline" onClick={() => fetchAll(selectedAreaIds, selectedRegionIds)}>Retry</button>
          </div>
        )}

        {/* ── Filters (page-specific, lives in content, not the global header) ── */}
        <div className="flex items-center justify-end flex-wrap gap-[10px]">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Cascading area filters */}
            <AreaFilters
              selectedAreaIds={selectedAreaIds}
              selectedRegionIds={selectedRegionIds}
              onAreaChange={setSelectedAreaIds}
              onRegionChange={setSelectedRegionIds}
            />

            {/* Branch search typeahead — navigates to /branches/:id */}
            <BranchSearchTypeahead/>
          </div>
        </div>

        {/* ── TOP ROW: chart + metric cards ── */}
        <div className="grid gap-[16px]" style={{ gridTemplateColumns: '1.85fr 1fr', height: 420 }}>
          <ExpenditureChart
            areaIds={selectedAreaIds}
            regionIds={selectedRegionIds}
            summary={summary} loadingSummary={loading}
          />

          <div className="flex flex-col gap-[28px] justify-center h-full px-4">
            <MetricCard
              variant="overdue"
              count={loading ? '—' : overdueCount}
              units={loading ? '—' : fmtUnits(summary?.overdue_units ?? 0)}
              amount={loading ? '—' : fmtRs(summary?.overdue_amount ?? 0)}
              pct={overduePct}
              loading={loading}
              onClick={() => navigate(billsUrl('OVERDUE'))}
              style={{ flex: 'none', height: 165 }}
            />
            <MetricCard
              variant="unpaid"
              count={loading ? '—' : unpaidCount}
              units={loading ? '—' : fmtUnits(summary?.unpaid_units ?? 0)}
              amount={loading ? '—' : fmtRs(summary?.unpaid_amount ?? 0)}
              pct={unpaidPct}
              loading={loading}
              onClick={() => navigate(billsUrl('UNPAID'))}
              style={{ flex: 'none', height: 195 }}
            />
          </div>
        </div>

        {/* ── BOTTOM ROW: top 3 branches by financial exposure ── */}
        <div className="mt-3">
          <BranchExposureCards
            areaIds={selectedAreaIds}
            regionIds={selectedRegionIds}
          />
        </div>
      </main>

      {/* ── RIGHT PANEL ── */}
      <aside
        className="border border-[rgba(102,126,234,.07)] bg-brand-card rounded-[20px] flex flex-col gap-[20px] flex-shrink-0 overflow-y-auto"
        style={{ width: 300, padding: '20px 16px', scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
      >
        <FinancialSummary summary={loading ? null : summary} loading={loading}/>
        <div className="h-px bg-brand-shell"/>
        <UpcomingDues
          dues={upcomingDues}
          loading={loading}
          onViewAll={() => navigate(billsUrl('OVERDUE'))}
          onBillClick={setActiveBillId}
        />
      </aside>

      {activeBillId && (
        <BillDetailDrawer
          billId={activeBillId}
          onClose={() => setActiveBillId(null)}
          onStatusChange={() => {}}
        />
      )}
    </div>
  );
}
