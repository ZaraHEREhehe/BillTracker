import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { getBillDetail, getBillHistory } from '../../../api/bills';
import MarkPaidModal from '../../../components/MarkPaidModal';
import Toast from '../../../components/Toast';
import { fmtAmount, fmtPeriod, fmtDate, fmtDateTime } from '../../../utils/format';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

const STATUS_CFG = {
  PAID:    { label: 'Paid',    color: '#2FA86A', bg: 'rgba(47,168,106,.13)'  },
  UNPAID:  { label: 'Unpaid',  color: '#667eea', bg: 'rgba(102,126,234,.13)' },
  OVERDUE: { label: 'Overdue', color: '#DE4B45', bg: 'rgba(222,75,69,.13)'   },
};

// ── Sub-components ────────────────────────────────────────────────────────────

function StatusPill({ status, dark = false }) {
  const cfg = STATUS_CFG[status] ?? { label: status ?? '—', color: '#9ca3af', bg: 'rgba(156,163,175,.13)' };
  if (dark) {
    return (
      <span
        className="inline-flex items-center gap-[5px] text-[10px] font-bold rounded-full px-[9px] py-[3px]"
        style={{ background: 'rgba(255,255,255,.18)', color: '#fff', border: '1px solid rgba(255,255,255,.28)' }}
      >
        <span className="w-[5px] h-[5px] rounded-full flex-shrink-0" style={{ background: cfg.color }}/>
        {cfg.label}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-[5px] text-[10px] font-bold rounded-full px-[9px] py-[3px]"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      <span className="w-[5px] h-[5px] rounded-full flex-shrink-0" style={{ background: cfg.color }}/>
      {cfg.label}
    </span>
  );
}

// Faint uppercase label + confident right-aligned value
function InfoRow({ label, value, mono = false, accent = null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[7px]">
      <span className="text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] flex-shrink-0 whitespace-nowrap">
        {label}
      </span>
      <span
        className={`text-[12px] font-medium text-right ${mono ? 'font-mono tabular-nums' : ''}`}
        style={{ color: accent ?? '#1a1a2e' }}
      >
        {value ?? '—'}
      </span>
    </div>
  );
}

// Visually grouped section with a faint heading label
function Section({ title, children }) {
  return (
    <div className="px-5 py-3">
      <div className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[1px] mb-1">
        {title}
      </div>
      <div className="divide-y divide-[rgba(0,0,0,.04)]">
        {children}
      </div>
    </div>
  );
}

// Skeleton while data is loading — mirrors the real layout so there's no layout shift
function DrawerSkeleton() {
  return (
    <>
      <div className="flex-shrink-0 px-5 pt-5 pb-6" style={{ background: GRADIENT }}>
        <div className="h-[10px] w-[90px] bg-white/20 rounded mb-2 animate-pulse"/>
        <div className="h-[20px] w-[210px] bg-white/20 rounded mb-3 animate-pulse"/>
        <div className="flex gap-2">
          <div className="h-[22px] w-[80px] bg-white/20 rounded-full animate-pulse"/>
          <div className="h-[22px] w-[58px] bg-white/20 rounded-full animate-pulse"/>
        </div>
      </div>
      <div className="px-5 py-4 border-b border-brand-shell flex-shrink-0">
        <div className="h-[9px] w-[100px] bg-brand-shell rounded mb-2 animate-pulse"/>
        <div className="h-[32px] w-[170px] bg-brand-shell rounded mb-3 animate-pulse"/>
        <div className="flex gap-5">
          {[70, 60, 55].map((w, i) => (
            <div key={i}>
              <div className="h-[7px] w-[42px] bg-brand-shell rounded mb-1 animate-pulse"/>
              <div className="h-[12px] bg-brand-shell rounded animate-pulse" style={{ width: w }}/>
            </div>
          ))}
        </div>
      </div>
      <div className="px-5 py-4 space-y-[14px]">
        {[100, 80, 120, 90, 70, 110, 95, 60].map((w, i) => (
          <div key={i} className="flex justify-between">
            <div className="h-[9px] w-[55px] bg-brand-shell rounded animate-pulse"/>
            <div className="h-[10px] bg-brand-shell rounded animate-pulse" style={{ width: w }}/>
          </div>
        ))}
      </div>
    </>
  );
}

// ── Main Drawer ───────────────────────────────────────────────────────────────

/**
 * Slide-over detail panel for a single bill.
 *
 * Props:
 *   billId         — numeric bill ID to load
 *   onClose        — called (after slide-out animation) to update parent URL/state
 *   onStatusChange — called with billId when mark-paid succeeds, so the parent
 *                    table row is updated without a re-fetch
 */
/**
 * elevated — when true, uses z-indexes 70/80/90/100 instead of the default
 * 40/50/60/70, so it can stack above another drawer (e.g. BranchDetailDrawer).
 */
export default function BillDetailDrawer({ billId, onClose, onStatusChange, elevated = false }) {
  const zBackdrop = elevated ? 70 : 40;
  const zPanel    = elevated ? 80 : 50;
  const zModal    = elevated ? 90 : 60;
  const zToast    = elevated ? 100 : 70;

  const [visible,   setVisible]   = useState(false);
  const [bill,      setBill]      = useState(null);
  const [history,   setHistory]   = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(null);
  const [notFound,  setNotFound]  = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [toast,     setToast]     = useState(null);

  // GPU-accelerated slide-in: paint translateX(100%) first, then transition to 0.
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Slide out, then let the parent update the URL (unmounting this component).
  const close = useCallback(() => {
    setVisible(false);
    setTimeout(onClose, 330);
  }, [onClose]);

  // Escape key closes the drawer.
  useEffect(() => {
    function handler(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [close]);

  // Fetch both detail + history in parallel when billId changes.
  const fetchData = useCallback(() => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    Promise.all([getBillDetail(billId), getBillHistory(billId)])
      .then(([b, h]) => { setBill(b); setHistory(h); })
      .catch(e => {
        if (e.code === 404) setNotFound(true);
        else setError(e.message);
      })
      .finally(() => setLoading(false));
  }, [billId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Optimistic update after mark-paid: update the drawer's local state and
  // notify the parent table row so it reflects the new status immediately.
  function handlePaidSuccess(paidBillId) {
    setBill(prev => ({ ...prev, current_status: 'PAID' }));
    setHistory(prev => [
      ...prev,
      {
        status_id:       Date.now(),
        bill_id:         paidBillId,
        status:          'PAID',
        is_manual:       true,
        changed_by:      null,
        changed_by_name: 'You',
        note:            null,
        changed_at:      new Date().toISOString(),
      },
    ]);
    setShowModal(false);
    setToast('Bill successfully marked as Paid');
    onStatusChange(paidBillId); // keep parent table row in sync
  }

  // Shared error state renderer (not-found + generic error share a layout)
  function renderError(title, body) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="flex-shrink-0 px-5 pt-5 pb-6 relative" style={{ background: GRADIENT }}>
          <button
            onClick={close}
            className="absolute top-4 right-4 w-[28px] h-[28px] rounded-[8px] bg-white/15 flex items-center justify-center text-white/70 hover:bg-white/25 hover:text-white transition-colors"
          >
            <i className="fa fa-times text-[12px]"/>
          </button>
          <div className="text-[17px] font-extrabold text-white pr-8">{title}</div>
        </div>
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center max-w-[220px]">
            <div
              className="w-[48px] h-[48px] rounded-[15px] mx-auto mb-3 flex items-center justify-center"
              style={{ background: notFound ? 'rgba(222,75,69,.1)' : 'rgba(102,126,234,.08)' }}
            >
              <i className={`text-[20px] ${notFound ? 'fa fa-exclamation-triangle text-brand-bad' : 'fa fa-wifi text-brand-blueDeep'}`}/>
            </div>
            <div className="text-[12px] font-semibold text-brand-text mb-1">{title}</div>
            <p className="text-[11px] text-brand-textFaint mb-4 leading-relaxed">{body}</p>
            {!notFound && (
              <button
                onClick={fetchData}
                className="text-[11px] font-semibold text-brand-blueDeep hover:underline"
              >
                <i className="fa fa-redo text-[10px] mr-1"/>Retry
              </button>
            )}
            <button onClick={close} className="block mx-auto mt-2 text-[11px] text-brand-textFaint hover:text-brand-text hover:underline transition-colors">
              <i className="fa fa-arrow-left text-[9px] mr-1"/>Back to Bills
            </button>
          </div>
        </div>
      </div>
    );
  }

  return createPortal(
    <>
      {/* Dimmed backdrop — clicking it closes the drawer */}
      <div
        className="fixed inset-0 transition-opacity duration-300"
        style={{ zIndex: zBackdrop, background: 'rgba(10,10,30,.42)', backdropFilter: 'blur(1px)', opacity: visible ? 1 : 0 }}
        onClick={close}
      />

      {/* Slide-over panel */}
      <div
        className="fixed top-0 right-0 h-full bg-brand-card flex flex-col overflow-hidden"
        style={{ zIndex: zPanel,
          width: 440,
          boxShadow: '-8px 0 48px rgba(26,26,46,.18)',
          transform: visible ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 320ms cubic-bezier(0.65,0,0.35,1)',
          willChange: 'transform',
        }}
      >
        {loading ? (
          <DrawerSkeleton/>

        ) : notFound ? (
          renderError(`Bill #${billId} not found`, 'This bill may have been removed or the link is invalid.')

        ) : error ? (
          renderError('Failed to load bill', error)

        ) : bill ? (
          <>
            {/* ── Gradient header — the panel's defining visual moment ── */}
            <div
              className="flex-shrink-0 px-5 pt-5 pb-6 relative"
              style={{ background: GRADIENT }}
            >
              <button
                onClick={close}
                className="absolute top-4 right-4 w-[28px] h-[28px] rounded-[8px] bg-white/15 flex items-center justify-center text-white/70 hover:bg-white/25 hover:text-white transition-colors"
                aria-label="Close"
              >
                <i className="fa fa-times text-[12px]"/>
              </button>

              {/* Branch code + utility type on one dim line above the name */}
              <div className="text-[11px] font-semibold text-white/55 mb-[3px] tracking-[0.3px]">
                {bill.branch_code} · {bill.utility_type}
              </div>

              {/* Branch name — the primary identification */}
              <div className="text-[19px] font-extrabold text-white tracking-[-0.3px] leading-snug pr-8 mb-3">
                {bill.branch_name}
              </div>

              {/* DISCO badge + Status pill in the gradient context */}
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="text-[10px] font-bold rounded-full px-[9px] py-[3px]"
                  style={{ background: 'rgba(255,255,255,.15)', color: 'rgba(255,255,255,.9)', border: '1px solid rgba(255,255,255,.22)' }}
                >
                  {bill.provider_name}
                </span>
                <StatusPill status={bill.current_status} dark/>
              </div>
            </div>

            {/* ── Hero amount — the most important number, given real weight ── */}
            <div className="flex-shrink-0 px-5 py-4 border-b border-brand-shell bg-white">
              <div className="text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] mb-[4px]">
                Total Bill Amount
              </div>
              <div
                className="text-[30px] font-extrabold text-brand-text leading-none font-mono"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                Rs.{fmtAmount(bill.amount_payable)}
              </div>
              {/* Secondary figures below the main amount */}
              <div className="flex items-center gap-5 mt-[10px] flex-wrap">
                {bill.current_expense != null && (
                  <div>
                    <div className="text-[8px] text-brand-textFaint uppercase tracking-[0.5px] mb-[2px]">Current Exp.</div>
                    <div className="text-[12px] font-semibold text-brand-textDim font-mono tabular-nums">
                      Rs.{fmtAmount(bill.current_expense)}
                    </div>
                  </div>
                )}
                {bill.arrears != null && (
                  <div>
                    <div className="text-[8px] text-brand-textFaint uppercase tracking-[0.5px] mb-[2px]">Arrears</div>
                    <div className="text-[12px] font-semibold font-mono tabular-nums" style={{ color: '#DE4B45' }}>
                      Rs.{fmtAmount(bill.arrears)}
                    </div>
                  </div>
                )}
                {bill.units_consumed != null && (
                  <div>
                    <div className="text-[8px] text-brand-textFaint uppercase tracking-[0.5px] mb-[2px]">Units</div>
                    <div className="text-[12px] font-semibold text-brand-textDim font-mono tabular-nums">
                      {Number(bill.units_consumed).toLocaleString('en-PK', { maximumFractionDigits: 0 })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ── Scrollable body — info sections + timeline ── */}
            <div
              className="flex-1 overflow-y-auto"
              style={{ scrollbarWidth: 'thin', scrollbarColor: '#d0d0d8 #f0f2f6' }}
            >
              {/* Amounts group */}
              <Section title="Amounts">
                <InfoRow label="GST"            value={`Rs. ${fmtAmount(bill.gst_amount)}`}        mono/>
                <InfoRow label="Income Tax"      value={`Rs. ${fmtAmount(bill.income_tax_amount)}`} mono/>
                {bill.total_tax != null && (
                  <InfoRow label="Total Tax" value={`Rs. ${fmtAmount(bill.total_tax)}`} mono/>
                )}
                {bill.amount_after_due != null && (
                  <InfoRow label="After Due Date" value={`Rs. ${fmtAmount(bill.amount_after_due)}`} mono/>
                )}
                {bill.ocr_confidence != null && (
                  <InfoRow
                    label="OCR Confidence"
                    value={`${(Number(bill.ocr_confidence) * 100).toFixed(0)}%`}
                    accent={Number(bill.ocr_confidence) >= 0.9 ? '#2FA86A' : Number(bill.ocr_confidence) >= 0.7 ? '#D69A1F' : '#DE4B45'}
                  />
                )}
              </Section>

              <div className="h-px bg-brand-shell mx-5"/>

              {/* Dates group */}
              <Section title="Dates">
                <InfoRow label="Billing Period" value={fmtPeriod(bill.billing_year, bill.billing_month)}/>
                <InfoRow label="Issue Date"     value={fmtDate(bill.issue_date)}/>
                <InfoRow label="Due Date"       value={fmtDate(bill.due_date)}/>
                <InfoRow label="Retrieved"      value={fmtDate(bill.retrieved_at)}/>
              </Section>

              <div className="h-px bg-brand-shell mx-5"/>

              {/* Account group */}
              <Section title="Account">
                <InfoRow label="Consumer No." value={bill.consumer_no} mono/>
                <InfoRow label="Provider"     value={bill.provider_name}/>
                <InfoRow label="Utility Type" value={bill.utility_type}/>
                {bill.provider_gst_no && (
                  <InfoRow label="Provider GST No." value={bill.provider_gst_no} mono/>
                )}
              </Section>

              <div className="h-px bg-brand-shell mx-5"/>

              {/* ── Status history — refined vertical timeline ── */}
              <div className="px-5 py-4">
                <div className="text-[9px] font-bold text-brand-textFaint uppercase tracking-[1px] mb-4">
                  Status History
                </div>

                {history.length === 0 ? (
                  <p className="text-[11px] text-brand-textFaint">No status history recorded yet.</p>
                ) : (
                  <div className="relative">
                    {/* Continuous vertical line connecting all dots */}
                    <div
                      className="absolute left-[7px] top-[8px] bottom-[8px] w-px"
                      style={{ background: '#e0e4ea' }}
                    />

                    <div className="space-y-5">
                      {history.map((entry) => {
                        const cfg = STATUS_CFG[entry.status] ?? { label: entry.status, color: '#9ca3af' };
                        return (
                          <div key={entry.status_id} className="flex items-start gap-3 relative">
                            {/* Colored dot sits on the timeline line */}
                            <div
                              className="w-[15px] h-[15px] rounded-full flex-shrink-0 relative z-10 mt-[1px] ring-2 ring-white"
                              style={{ background: cfg.color, boxShadow: `0 0 0 3px ${cfg.color}22` }}
                            />

                            <div className="flex-1 min-w-0">
                              {/* Status label + manual/system badge side by side */}
                              <div className="flex items-center gap-2 flex-wrap mb-[3px]">
                                <span className="text-[11px] font-bold" style={{ color: cfg.color }}>
                                  {cfg.label}
                                </span>
                                {entry.is_manual ? (
                                  <span className="inline-flex items-center gap-[3px] text-[9px] font-medium text-brand-textDim bg-brand-shell rounded-full px-[7px] py-[2px]">
                                    <i className="fa fa-user text-[7px]"/>Manual
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-[3px] text-[9px] font-medium text-brand-textDim bg-brand-shell rounded-full px-[7px] py-[2px]">
                                    <i className="fa fa-cog text-[7px]"/>System
                                  </span>
                                )}
                              </div>

                              {/* Who made the manual change */}
                              {entry.is_manual && entry.changed_by_name && (
                                <div className="text-[10px] text-brand-textDim mb-[2px]">
                                  by {entry.changed_by_name}
                                </div>
                              )}

                              {/* Optional note */}
                              {entry.note && (
                                <div className="text-[10px] text-brand-textDim italic mb-[2px]">
                                  "{entry.note}"
                                </div>
                              )}

                              <div className="text-[9px] text-brand-textFaint">
                                {fmtDateTime(entry.changed_at)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom breathing room so the last timeline item isn't flush with the CTA */}
              <div className="h-4"/>
            </div>

            {/* ── Mark as Paid — sticky gradient CTA, only for actionable statuses ── */}
            {bill.current_status !== 'PAID' && (
              <div className="flex-shrink-0 px-5 py-4 border-t border-brand-shell">
                <button
                  onClick={() => setShowModal(true)}
                  className="w-full h-[44px] rounded-[14px] text-[13px] font-bold text-white hover:opacity-90 active:opacity-80 transition-opacity flex items-center justify-center gap-2"
                  style={{ background: GRADIENT, boxShadow: '0 4px 16px rgba(102,126,234,.35)' }}
                >
                  <i className="fa fa-check-circle"/>
                  Mark as Paid
                </button>
              </div>
            )}
          </>
        ) : null}
      </div>

      {showModal && bill && (
        <MarkPaidModal
          bill={bill}
          onClose={() => setShowModal(false)}
          onSuccess={handlePaidSuccess}
          zIndex={zModal}
        />
      )}

      {toast && <Toast message={toast} onDone={() => setToast(null)} zIndex={zToast}/>}
    </>,
    document.body,
  );
}
