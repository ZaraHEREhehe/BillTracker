import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getSummary, getBranches, getUpcomingDues, getRecentJobs } from '../../api/dashboard';

import Sidebar               from './components/Sidebar';
import AreaFilters           from './components/AreaFilters';
import ExpenditureChart      from './components/ExpenditureChart';
import MetricCard            from './components/MetricCard';
import BranchCard            from './components/BranchCard';
import FinancialSummary      from './components/FinancialSummary';
import UpcomingDues          from './components/UpcomingDues';
import BranchSearchTypeahead from './components/BranchSearchTypeahead';
import NotesPanel            from '../../components/NotesPanel';
import AlertsPanel           from '../../components/AlertsPanel';
import { fmtRs, fmtUnits }  from './utils';

export default function DashboardPage() {
  const { user }  = useAuth();
  const navigate  = useNavigate();

  // ── Area filter ──────────────────────────────────────────────────────────
  const [selectedAreaId, setSelectedAreaId] = useState(null);

  // ── Data ─────────────────────────────────────────────────────────────────
  const [summary,      setSummary]      = useState(null);
  const [branches,     setBranches]     = useState([]);
  const [upcomingDues, setUpcomingDues] = useState([]);
  const [recentJobs,   setRecentJobs]   = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);

  const fetchAll = useCallback(async (areaId) => {
    setLoading(true);
    setError(null);
    try {
      const [sum, brs, dues, jobs] = await Promise.all([
        getSummary(areaId),
        getBranches(areaId),
        getUpcomingDues(areaId),
        getRecentJobs(areaId),
      ]);
      setSummary(sum);
      setBranches(brs);
      setUpcomingDues(dues);
      setRecentJobs(jobs);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(selectedAreaId); }, [selectedAreaId, fetchAll]);

  // ── Avatar initials ───────────────────────────────────────────────────────
  const initials = user?.full_name
    ? user.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (user?.username?.slice(0, 2).toUpperCase() ?? 'AK');

  // ── Metric percentages ───────────────────────────────────────────────────
  const totalBills   = summary?.total_bills   ?? 0;
  const overdueCount = summary?.overdue_count ?? 0;
  const unpaidCount  = summary?.unpaid_count  ?? 0;
  const overduePct   = totalBills > 0 ? (overdueCount / totalBills) * 100 : 0;
  const unpaidPct    = totalBills > 0 ? (unpaidCount  / totalBills) * 100 : 0;

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-[20px] font-sans">

      {/* ── DASHBOARD CARD ── */}
      <div
        className="w-full max-w-[1340px] rounded-[28px] overflow-hidden border border-[rgba(102,126,234,.1)] bg-brand-shell"
        style={{
          height: '91vh',
          minHeight: 640,
          display: 'flex',          // flex so sidebar width-transition auto-adjusts main
          boxShadow: '0 8px 40px rgba(26,26,46,.12), 0 2px 8px rgba(26,26,46,.06)',
        }}
      >
        {/* ── SIDEBAR (self-manages its width + localStorage collapse state) ── */}
        <Sidebar/>

        {/* ── MAIN ── */}
        <main
          className="flex flex-col gap-4 overflow-hidden flex-1 min-w-0"
          style={{ padding: '26px 22px 18px' }}
        >
          {/* Error banner */}
          {error && (
            <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[11px]">
              {error} — <button className="underline" onClick={() => fetchAll(selectedAreaId)}>Retry</button>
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
              <AreaFilters selectedAreaId={selectedAreaId} onSelect={setSelectedAreaId}/>

              {/* Branch search typeahead — navigates to /branches/:id */}
              <BranchSearchTypeahead/>

              {/* Notes dropdown (localStorage-backed personal reminders) */}
              <NotesPanel userId={user?.user_id ?? user?.username ?? 'default'}/>

              {/* Alerts dropdown (dummy data until GET /alerts is built) */}
              <AlertsPanel/>

              {/* Avatar */}
              <div
                className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[12px] font-bold text-white cursor-pointer flex-shrink-0"
                style={{ background: 'linear-gradient(135deg,#667eea,#764ba2)', boxShadow: '0 4px 12px rgba(102,126,234,.3)' }}
              >
                {initials}
              </div>
            </div>
          </div>

          {/* ── TOP ROW: chart + metric cards ── */}
          <div className="grid gap-[14px] flex-1 min-h-0" style={{ gridTemplateColumns: '1.55fr 1fr' }}>
            <ExpenditureChart areaId={selectedAreaId} summary={summary} loadingSummary={loading}/>

            <div className="flex flex-col gap-3 min-h-0 overflow-hidden">
              <MetricCard
                variant="overdue"
                count={loading ? '—' : overdueCount}
                units={loading ? '—' : fmtUnits(summary?.overdue_units ?? 0)}
                amount={loading ? '—' : fmtRs(summary?.overdue_amount ?? 0)}
                pct={overduePct}
                loading={loading}
                onClick={() => navigate('/bills?status=OVERDUE')}
              />
              <MetricCard
                variant="unpaid"
                count={loading ? '—' : unpaidCount}
                units={loading ? '—' : fmtUnits(summary?.unpaid_units ?? 0)}
                amount={loading ? '—' : fmtRs(summary?.unpaid_amount ?? 0)}
                pct={unpaidPct}
                loading={loading}
                onClick={() => navigate('/bills?status=UNPAID')}
              />
            </div>
          </div>

          {/* ── BOTTOM ROW: branch cards (top 6 by paid%) ── */}
          <div className="grid gap-[14px]" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {loading
              ? [0, 1, 2].map(i => <BranchCard key={i} loading/>)
              : branches.length === 0
                ? <p className="col-span-3 text-[11px] text-brand-textFaint py-2">No branches found.</p>
                : branches.slice(0, 6).map(b => (
                    <BranchCard key={b.branch_id} branch={b}/>
                  ))
            }
          </div>
        </main>

        {/* ── RIGHT PANEL ── */}
        <aside
          className="border-l border-[rgba(102,126,234,.07)] bg-brand-card flex flex-col gap-[18px] overflow-y-auto flex-shrink-0"
          style={{ width: 296, padding: '24px 18px', scrollbarWidth: 'thin', scrollbarColor: '#c0c0c0 #f0f2f6' }}
        >
          <FinancialSummary summary={loading ? null : summary} loading={loading}/>
          <div className="h-px bg-brand-shell"/>
          <UpcomingDues dues={upcomingDues} loading={loading}/>
        </aside>

      </div>
    </div>
  );
}
