import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getSummary, getUpcomingDues, getRecentJobs } from '../../api/dashboard';

import Sidebar               from './components/Sidebar';
import AreaFilters           from './components/AreaFilters';
import ExpenditureChart      from './components/ExpenditureChart';
import MetricCard            from './components/MetricCard';
import BranchExposureCards   from './components/BranchExposureCards';
import FinancialSummary      from './components/FinancialSummary';
import UpcomingDues          from './components/UpcomingDues';
import BranchSearchTypeahead from './components/BranchSearchTypeahead';
import BillDetailDrawer      from '../Bills/components/BillDetailDrawer';
import NotesPanel            from '../../components/NotesPanel';
import AlertsPanel           from '../../components/AlertsPanel';
import UserAvatarMenu        from '../../components/UserAvatarMenu';
import { fmtRs, fmtUnits }  from './utils';

export default function DashboardPage() {
  const { user }  = useAuth();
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
    // Backend accepts single IDs; pass first selected or null for all
    const areaId   = areaIds   && areaIds.size   === 1 ? [...areaIds][0]   : null;
    const regionId = regionIds && regionIds.size  === 1 ? [...regionIds][0] : null;
    setLoading(true);
    setError(null);
    try {
      const [sum, dues, jobs] = await Promise.all([
        getSummary(areaId, regionId),
        getUpcomingDues(areaId, regionId),
        getRecentJobs(areaId, regionId),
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

  // ── Avatar initials ───────────────────────────────────────────────────────
  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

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
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
        {/* ── SIDEBAR (self-manages its width + localStorage collapse state) ── */}
        <Sidebar/>

        {/* ── MAIN ── */}
        <main
          className="flex flex-col gap-5 overflow-hidden flex-1 min-w-0"
          style={{ padding: '28px 28px 22px' }}
        >
          {/* Error banner */}
          {error && (
            <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[11px]">
              {error} — <button className="underline" onClick={() => fetchAll(selectedAreaIds, selectedRegionIds)}>Retry</button>
            </div>
          )}

          {/* ── HEADER ── */}
          <div className="flex items-start justify-between flex-wrap gap-[10px]">
            <div>
              <div className="text-[11px] text-brand-textDim uppercase tracking-[1px]">Askari Bank · Utility Tracker</div>
              <div className="text-[21px] font-extrabold text-brand-text tracking-[-0.4px] mt-[2px]">Bill Overview</div>
            </div>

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

              {/* Notes dropdown (localStorage-backed personal reminders) */}
              <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>

              {/* Alerts dropdown (dummy data until GET /alerts is built) */}
              <AlertsPanel/>

              <UserAvatarMenu initials={initials}/>
            </div>
          </div>

          {/* ── TOP ROW: chart + metric cards ── */}
          <div className="grid gap-[20px] flex-1 min-h-0" style={{ gridTemplateColumns: '1.85fr 1fr' }}>
            <ExpenditureChart
              areaId={selectedAreaIds.size === 1 ? [...selectedAreaIds][0] : null}
              regionId={selectedRegionIds.size === 1 ? [...selectedRegionIds][0] : null}
              summary={summary} loadingSummary={loading}
            />

            <div className="flex flex-col gap-[36px] justify-center h-full px-6">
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
                style={{ flex: 'none', height: 240 }}
              />
            </div>
          </div>

          {/* ── BOTTOM ROW: top 3 branches by financial exposure ── */}
          <BranchExposureCards
            areaId={selectedAreaIds.size === 1 ? [...selectedAreaIds][0] : null}
            regionId={selectedRegionIds.size === 1 ? [...selectedRegionIds][0] : null}
          />
        </main>

        {/* ── RIGHT PANEL ── */}
        <aside
          className="border-l border-[rgba(102,126,234,.07)] bg-brand-card flex flex-col gap-[24px] overflow-y-auto flex-shrink-0"
          style={{ width: 300, padding: '26px 20px', scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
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
