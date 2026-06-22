import { useRef, useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getTopExposure } from '../../../api/dashboard';

// ── Formatters ────────────────────────────────────────────────────────────────

function fmtRsCompact(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `Rs.${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)     return `Rs.${(v / 1_000).toFixed(0)}K`;
  return `Rs.${v.toFixed(0)}`;
}

function yTickFmt(v) {
  const n = Number(v);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

function truncate(str, max) {
  return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

// ── Chart colors matching the rest of the app ─────────────────────────────────
const COLOR_EXPENSE = '#667eea'; // brand gradient blue  — Current Expense
const COLOR_ARREARS = '#DE4B45'; // brand danger/bad red — Arrears

// ── Spinner (same as ExpenditureChart) ───────────────────────────────────────
function Spinner() {
  return (
    <svg className="animate-spin" width="20" height="20" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke={COLOR_EXPENSE} strokeWidth="4"/>
      <path className="opacity-75" fill={COLOR_EXPENSE} d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
    </svg>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

/**
 * Grouped bar chart: Top 5 branches by financial exposure (current_expense + arrears),
 * scoped to UNPAID and OVERDUE bills.
 *
 * Props:
 *   areaId — from Dashboard's Region/Area filter (null = all areas)
 *
 * Click on any bar → navigate to /branches/{branch_id}
 * Responds live to areaId changes, exactly like ExpenditureChart.
 */
export default function TopExposureChart({ areaId }) {
  const canvasRef  = useRef(null);
  const chartRef   = useRef(null);
  const dataRef    = useRef([]);   // kept in ref so Chart.js onClick can read it
  const navigate   = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);
  const [isEmpty, setIsEmpty] = useState(false);

  const buildChart = useCallback((data) => {
    if (!canvasRef.current || !window.Chart) return;
    chartRef.current?.destroy();
    dataRef.current = data;

    const labels = data.map(d => {
      const name = truncate(d.branch_name, 15);
      return d.overdue_count > 0
        ? [name, `${d.overdue_count} overdue`]
        : [name];
    });

    chartRef.current = new window.Chart(canvasRef.current.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Current Expense',
            data: data.map(d => Number(d.total_expense)),
            backgroundColor: `${COLOR_EXPENSE}cc`,
            borderColor: COLOR_EXPENSE,
            borderWidth: 1.5,
            borderRadius: 4,
            borderSkipped: false,
          },
          {
            label: 'Arrears',
            data: data.map(d => Number(d.total_arrears)),
            backgroundColor: `${COLOR_ARREARS}cc`,
            borderColor: COLOR_ARREARS,
            borderWidth: 1.5,
            borderRadius: 4,
            borderSkipped: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
        interaction: { mode: 'index', intersect: false },
        onClick: (_evt, elements) => {
          if (elements.length > 0) {
            const item = dataRef.current[elements[0].index];
            if (item) navigate(`/branches/${item.branch_id}`);
          }
        },
        onHover: (_evt, elements, chart) => {
          chart.canvas.style.cursor = elements.length > 0 ? 'pointer' : 'default';
        },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              boxWidth: 10,
              font: { size: 10 },
              color: '#6b7280',
              usePointStyle: true,
              pointStyle: 'rect',
              padding: 16,
            },
          },
          tooltip: {
            backgroundColor: '#fff',
            borderColor: 'rgba(102,126,234,.15)',
            borderWidth: 1,
            padding: 10,
            titleColor: '#1a1a2e',
            bodyColor: '#6b7280',
            footerColor: '#DE4B45',
            footerFont: { size: 10, weight: '600' },
            displayColors: true,
            callbacks: {
              label: ctx => ` ${ctx.dataset.label}: ${fmtRsCompact(ctx.raw)}`,
              footer: (contexts) => {
                const idx = contexts[0]?.dataIndex;
                const item = dataRef.current[idx];
                if (!item || item.overdue_count === 0) return [];
                return [`⚠ ${item.overdue_count} bill${item.overdue_count !== 1 ? 's' : ''} overdue`];
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: (ctx) => {
                // Second line (overdue count) in red, branch name in default gray
                return ctx.index !== undefined && ctx.tick?.label && Array.isArray(ctx.tick.label) && ctx.tick.label.length > 1
                  ? ['#9ca3af', '#DE4B45'][ctx.labelIndex ?? 0] ?? '#9ca3af'
                  : '#9ca3af';
              },
              font: { size: 10 },
              maxRotation: 0,
            },
          },
          y: {
            grid: { color: '#f0f2f6' },
            ticks: {
              color: '#9ca3af',
              font: { size: 10 },
              callback: yTickFmt,
            },
            beginAtZero: true,
          },
        },
      },
    });
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setIsEmpty(false);

    getTopExposure(areaId, 5)
      .then(data => {
        if (cancelled) return;
        setLoading(false);
        if (data.length === 0) {
          setIsEmpty(true);
          chartRef.current?.destroy();
          chartRef.current = null;
        } else {
          buildChart(data);
        }
      })
      .catch(e => {
        if (!cancelled) { setLoading(false); setError(e.message); }
      });

    return () => {
      cancelled = true;
    };
  }, [areaId, buildChart]);

  // Destroy chart on unmount
  useEffect(() => () => { chartRef.current?.destroy(); }, []);

  return (
    <div
      className="bg-brand-card rounded-[20px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_12px_rgba(26,26,46,.06)] p-5 flex flex-col gap-3"
      style={{ width: '100%', maxWidth: 660 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[13px] font-bold text-brand-text">Top 5 Branches by Exposure</span>
          <span className="text-[10px] text-brand-textFaint ml-[8px]">Unpaid + overdue bills</span>
        </div>
        <div className="flex items-center gap-[6px]">
          <span className="inline-flex items-center gap-[5px] text-[10px] text-brand-textFaint">
            <span className="inline-block w-[10px] h-[10px] rounded-[2px]" style={{ background: COLOR_EXPENSE }}/>
            Expense
          </span>
          <span className="inline-flex items-center gap-[5px] text-[10px] text-brand-textFaint">
            <span className="inline-block w-[10px] h-[10px] rounded-[2px]" style={{ background: COLOR_ARREARS }}/>
            Arrears
          </span>
        </div>
      </div>

      {/* Chart area */}
      <div className="relative" style={{ height: 180 }}>
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/60 z-10 rounded-lg">
            <Spinner/>
          </div>
        )}

        {error && !loading && (
          <div className="absolute inset-0 flex items-center justify-center text-[11px] text-brand-bad text-center px-4">
            {error}
          </div>
        )}

        {isEmpty && !loading && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <div
              className="w-[36px] h-[36px] rounded-[11px] flex items-center justify-center"
              style={{ background: 'rgba(102,126,234,.07)' }}
            >
              <i className="fa fa-chart-bar text-[16px] text-brand-blueDeep"/>
            </div>
            <div className="text-[12px] font-semibold text-brand-text">No exposure data for this selection</div>
            <div className="text-[10px] text-brand-textFaint">No unpaid or overdue bills in this area</div>
          </div>
        )}

        <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }}/>
      </div>

      {/* Footer note */}
      <div className="text-[9px] text-brand-textFaint text-center">
        Click a branch to open its detail drawer · Hover for exact amounts
      </div>
    </div>
  );
}
