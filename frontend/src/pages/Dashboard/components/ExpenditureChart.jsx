import { useRef, useEffect, useState } from 'react';
import { getExpenditure } from '../../../api/dashboard';
import { fmtRs } from '../utils';

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export default function ExpenditureChart({ areaIds, regionIds, summary, loadingSummary }) {
  const canvasRef = useRef(null);
  const chartRef  = useRef(null);
  const [months,  setMonths]  = useState(6);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    getExpenditure([...areaIds], [...regionIds], months)
      .then(data => { if (!cancelled) { setLoading(false); buildChart(data); } })
      .catch(e   => { if (!cancelled) { setLoading(false); setError(e.message); } });

    return () => { cancelled = true; };
  }, [areaIds, regionIds, months]);

  // Destroy chart + remove mouseleave listener on unmount
  useEffect(() => () => {
    if (canvasRef.current?._clearTooltip) {
      canvasRef.current.removeEventListener('mouseleave', canvasRef.current._clearTooltip);
    }
    chartRef.current?.destroy();
  }, []);

  function buildChart(data) {
    if (!canvasRef.current || !window.Chart) return;
    chartRef.current?.destroy();

    const ctx      = canvasRef.current.getContext('2d');
    const gradBlue = ctx.createLinearGradient(0, 0, 0, 150);
    gradBlue.addColorStop(0, 'rgba(102,126,234,.15)');
    gradBlue.addColorStop(1, 'rgba(102,126,234,0)');

    chartRef.current = new window.Chart(ctx, {
      type: 'line',
      data: {
        labels: data.map(d => MONTH_NAMES[d.month - 1]),
        datasets: [
          {
            label: 'Amount Due (000s)',
            data:  data.map(d => (Number(d.amount_due) / 1000).toFixed(1)),
            borderColor: '#667eea', backgroundColor: gradBlue,
            borderWidth: 2.5, pointRadius: 4,
            pointBackgroundColor: '#667eea', pointBorderColor: '#fff', pointBorderWidth: 2,
            fill: true, tension: 0.42,
          },
          {
            label: 'Amount Paid (000s)',
            data:  data.map(d => (Number(d.amount_paid) / 1000).toFixed(1)),
            borderColor: '#2FA86A', backgroundColor: 'transparent',
            borderWidth: 2, pointRadius: 3,
            pointBackgroundColor: '#2FA86A', pointBorderColor: '#fff', pointBorderWidth: 2,
            fill: false, tension: 0.42, borderDash: [5, 4],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        // Explicitly include mouseout so Chart.js dismisses the tooltip when the cursor leaves
        events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove', 'touchend'],
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              boxWidth: 8, font: { size: 10 }, color: '#6b7280',
              usePointStyle: true, pointStyle: 'circle', padding: 14,
            },
          },
          tooltip: {
            backgroundColor: '#fff',
            borderColor: 'rgba(102,126,234,.15)',
            borderWidth: 1,
            padding: 10,
            titleColor: '#1a1a2e',
            bodyColor: '#6b7280',
            displayColors: true,
            callbacks: { label: c => ` ${c.dataset.label}: Rs.${Number(c.parsed.y).toFixed(0)}K` },
          },
        },
        scales: {
          x: { grid: { color: '#f0f2f6' }, ticks: { color: '#9ca3af', font: { size: 10 } } },
          y: { grid: { color: '#f0f2f6' }, ticks: { color: '#9ca3af', font: { size: 10 }, callback: v => `Rs.${v}K` } },
        },
      },
    });

    // Manually clear tooltip on mouseleave — guards against Chart.js leaving it open
    // after a rebuild while the cursor is already over the canvas
    const canvas = canvasRef.current;
    if (canvas._clearTooltip) canvas.removeEventListener('mouseleave', canvas._clearTooltip);
    canvas._clearTooltip = () => {
      const chart = chartRef.current;
      if (!chart) return;
      chart.tooltip.setActiveElements([], { x: 0, y: 0 });
      chart.update('none');
    };
    canvas.addEventListener('mouseleave', canvas._clearTooltip);
  }

  const outstanding = loadingSummary
    ? '—'
    : fmtRs(Number(summary?.overdue_amount ?? 0) + Number(summary?.unpaid_amount ?? 0));
  const currentExp  = loadingSummary ? '—' : fmtRs(summary?.total_current_expense ?? 0);
  const arrears     = loadingSummary ? '—' : fmtRs(summary?.total_arrears ?? 0);

  return (
    <div className="bg-brand-card rounded-[28px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_12px_rgba(26,26,46,.06)] p-5 flex flex-col gap-3 relative overflow-hidden">
      <div className="absolute -top-[50px] -right-[30px] w-[180px] h-[180px] rounded-full pointer-events-none"
           style={{ background: 'radial-gradient(circle,rgba(102,126,234,.05) 0%,transparent 70%)' }}/>

      <div className="flex items-center justify-between">
        <span className="text-[12px] font-bold text-brand-text">Expenditure Trend</span>
        <select
          value={months}
          onChange={e => setMonths(Number(e.target.value))}
          className="bg-brand-shell border-[1.5px] border-brand-border text-brand-text px-[11px] py-[5px] rounded-[10px] text-[10px] outline-none cursor-pointer font-sans"
        >
          <option value={6}>Last 6 Months</option>
          <option value={3}>Last 3 Months</option>
          <option value={12}>Last 1 Year</option>
        </select>
      </div>

      <div className="flex-1 min-h-0 relative">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/60 z-10 rounded-lg">
            <Spinner/>
          </div>
        )}
        {error && !loading && (
          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-brand-bad">
            {error}
          </div>
        )}
        {/* Absolutely positioned so Chart.js resizes never feed back into and
            grow the page layout (which broke the dashboard on filter change). */}
        <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}/>
      </div>

      <div className="flex items-center justify-between border-t border-brand-shell pt-[9px]">
        <CompactStat label="Outstanding"    value={outstanding}/>
        <span className="w-px h-[22px] bg-brand-shell"/>
        <CompactStat label="Current Expense" value={currentExp}/>
        <span className="w-px h-[22px] bg-brand-shell"/>
        <CompactStat label="Arrears"        value={arrears} danger/>
      </div>
    </div>
  );
}

function CompactStat({ label, value, danger }) {
  return (
    <div className="flex-1 flex flex-col items-center px-[6px]">
      <div className="text-[8px] text-brand-textFaint uppercase tracking-[0.8px] leading-none mb-[3px]">{label}</div>
      <div className={`text-[14px] font-extrabold tracking-[-0.4px] leading-none ${danger ? 'text-brand-bad' : 'text-brand-text'}`}>{value}</div>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin" width="20" height="20" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="#667eea" strokeWidth="4"/>
      <path className="opacity-75" fill="#667eea" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
    </svg>
  );
}
