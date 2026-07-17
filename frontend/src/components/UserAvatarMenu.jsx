/**
 * UserAvatarMenu — settings-gear trigger that opens a small profile dropdown.
 *
 * For Super Admins: includes "Reset System Data" which opens a two-step
 * modal (password re-entry → explicit confirmation of what is wiped).
 */
import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { resetData } from '../api/admin';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

const WIPED_TABLES = [
  { label: 'bill',                icon: 'fa-file-invoice-dollar', desc: 'All scraped bills'        },
  { label: 'bill_status_history', icon: 'fa-history',             desc: 'Bill payment history'      },
  { label: 'scrape_job',         icon: 'fa-spider',              desc: 'All scrape jobs'           },
  { label: 'scrape_attempt',     icon: 'fa-redo',                desc: 'All scrape attempt logs'   },
];

const KEPT_TABLES = [
  { label: 'branch',            desc: 'Branch master data'      },
  { label: 'utility_account',   desc: 'Utility accounts'        },
  { label: 'utility_provider',  desc: 'Utility provider config' },
  { label: 'admin_user',        desc: 'Admin accounts'          },
  { label: 'audit_log',         desc: 'Audit trail'             },
];

// ---------------------------------------------------------------------------
// Reset Modal
// ---------------------------------------------------------------------------

function ResetModal({ onClose }) {
  const [step,     setStep]     = useState(1); // 1=password, 2=confirm
  const [password, setPassword] = useState('');
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState(null);
  const [done,     setDone]     = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 80);
  }, [step]);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    if (!password.trim()) return;
    setLoading(true);
    setError(null);
    try {
      // Verify password by attempting a dry-run: we'll do the real reset in step 2.
      // Store the password and move to confirm step.
      // (Actual reset happens on final confirm.)
      setStep(2);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmReset() {
    setLoading(true);
    setError(null);
    try {
      await resetData(password);
      setDone(true);
    } catch (e) {
      setError(e.message);
      // If password was wrong, go back to step 1
      if (e.message?.toLowerCase().includes('password')) {
        setStep(1);
        setPassword('');
      }
    } finally {
      setLoading(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center"
      style={{ background: 'rgba(16,24,31,.55)', backdropFilter: 'blur(3px)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="bg-brand-card rounded-[24px] shadow-[0_24px_80px_rgba(0,0,0,.28)] w-full max-w-[440px] mx-4 overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header strip — red danger gradient */}
        <div
          className="px-[28px] py-[22px] flex items-center gap-[14px]"
          style={{ background: 'linear-gradient(135deg,#b91c1c 0%,#dc2626 100%)' }}
        >
          <div className="w-[40px] h-[40px] rounded-[14px] bg-white/15 flex items-center justify-center text-white text-[17px] flex-shrink-0">
            <i className="fa fa-exclamation-triangle"/>
          </div>
          <div>
            <div className="text-[14px] font-extrabold text-white tracking-[-0.3px]">
              Reset System Data
            </div>
            <div className="text-[10px] text-white/70 mt-[1px]">
              {done ? 'Data wiped successfully' : step === 1 ? 'Re-enter your password to continue' : 'Final confirmation required'}
            </div>
          </div>
        </div>

        <div className="p-[28px]">
          {/* ── DONE state ── */}
          {done && (
            <div className="flex flex-col items-center gap-[16px] py-[8px]">
              <div className="w-[52px] h-[52px] rounded-[18px] bg-[rgba(47,168,106,.12)] flex items-center justify-center text-[21px] text-brand-good">
                <i className="fa fa-check-circle"/>
              </div>
              <div className="text-center">
                <div className="text-[13px] font-extrabold text-brand-text mb-1">Data wiped successfully</div>
                <div className="text-[10px] text-brand-textDim">The 4 transactional tables have been cleared. An audit log entry has been recorded.</div>
              </div>
              <button
                onClick={onClose}
                className="mt-2 w-full h-[40px] rounded-[12px] text-[11px] font-bold text-white"
                style={{ background: GRADIENT }}
              >
                Close
              </button>
            </div>
          )}

          {/* ── STEP 1: Password ── */}
          {!done && step === 1 && (
            <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-[16px]">
              <p className="text-[11px] text-brand-textDim leading-[1.6]">
                This action permanently deletes all bill, scrape job, and attempt data.
                Enter your current password to proceed.
              </p>

              <div className="flex flex-col gap-[6px]">
                <label className="text-[9px] font-bold text-brand-textDim uppercase tracking-[0.5px]">
                  Current Password
                </label>
                <input
                  ref={inputRef}
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full h-[40px] bg-brand-shell rounded-[12px] px-[14px] text-[11px] text-brand-text placeholder:text-brand-textFaint outline-none border-[1.5px] border-transparent focus:border-brand-blueDeep transition-[border-color]"
                />
              </div>

              {error && (
                <div className="text-[10px] text-brand-bad bg-brand-bad/8 rounded-[10px] px-[12px] py-[8px]">
                  <i className="fa fa-times-circle mr-[6px]"/>{error}
                </div>
              )}

              <div className="flex gap-[10px] mt-[4px]">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 h-[40px] rounded-[12px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!password.trim() || loading}
                  className="flex-1 h-[40px] rounded-[12px] text-[11px] font-bold text-white disabled:opacity-50 transition-opacity"
                  style={{ background: 'linear-gradient(135deg,#b91c1c,#dc2626)' }}
                >
                  Continue
                </button>
              </div>
            </form>
          )}

          {/* ── STEP 2: Confirm ── */}
          {!done && step === 2 && (
            <div className="flex flex-col gap-[18px]">
              <p className="text-[11px] text-brand-textDim leading-[1.6]">
                Review exactly what will be permanently deleted and what will be preserved.
              </p>

              {/* What gets wiped */}
              <div>
                <div className="text-[9px] font-bold text-brand-bad uppercase tracking-[0.6px] mb-[8px] flex items-center gap-[6px]">
                  <i className="fa fa-trash-alt"/>Permanently deleted
                </div>
                <div className="flex flex-col gap-[6px]">
                  {WIPED_TABLES.map(t => (
                    <div
                      key={t.label}
                      className="flex items-center gap-[10px] px-[12px] py-[8px] rounded-[10px]"
                      style={{ background: 'rgba(222,75,69,.07)', border: '1px solid rgba(222,75,69,.18)' }}
                    >
                      <i className={`fa ${t.icon} text-[11px] text-brand-bad w-[14px] text-center flex-shrink-0`}/>
                      <div>
                        <div className="text-[10px] font-bold text-brand-bad font-mono">{t.label}</div>
                        <div className="text-[9px] text-brand-bad/70">{t.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* What's kept */}
              <div>
                <div className="text-[9px] font-bold text-brand-good uppercase tracking-[0.6px] mb-[8px] flex items-center gap-[6px]">
                  <i className="fa fa-shield-alt"/>Untouched
                </div>
                <div className="flex flex-wrap gap-[6px]">
                  {KEPT_TABLES.map(t => (
                    <span
                      key={t.label}
                      title={t.desc}
                      className="text-[9px] font-semibold px-[8px] py-[3px] rounded-full font-mono"
                      style={{ background: 'rgba(47,168,106,.1)', color: '#2FA86A' }}
                    >
                      {t.label}
                    </span>
                  ))}
                </div>
              </div>

              {error && (
                <div className="text-[10px] text-brand-bad bg-brand-bad/8 rounded-[10px] px-[12px] py-[8px]">
                  <i className="fa fa-times-circle mr-[6px]"/>{error}
                </div>
              )}

              <div className="flex gap-[10px]">
                <button
                  onClick={() => { setStep(1); setError(null); }}
                  disabled={loading}
                  className="flex-1 h-[40px] rounded-[12px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50"
                >
                  Back
                </button>
                <button
                  onClick={handleConfirmReset}
                  disabled={loading}
                  className="flex-1 h-[40px] rounded-[12px] text-[11px] font-bold text-white disabled:opacity-60 flex items-center justify-center gap-[6px] transition-opacity"
                  style={{ background: 'linear-gradient(135deg,#b91c1c,#dc2626)' }}
                >
                  {loading ? (
                    <><i className="fa fa-circle-notch fa-spin text-[9px]"/>Wiping…</>
                  ) : (
                    <><i className="fa fa-trash-alt text-[9px]"/>Wipe Data</>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Avatar + dropdown
// ---------------------------------------------------------------------------

export default function UserAvatarMenu() {
  const { user, isSuperAdmin, isAdmin, isAdminOrAbove } = useAuth();
  const navigate = useNavigate();
  const [open,       setOpen]       = useState(false);
  const [showReset,  setShowReset]  = useState(false);
  const menuRef = useRef(null);

  const role         = user?.role ?? '';
  const displayName  = user?.full_name || user?.username || '';
  const initials     = (displayName || 'U')
    .trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (!menuRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <>
      <div className="relative flex-shrink-0" ref={menuRef}>
        <button
          onClick={() => setOpen(o => !o)}
          className="w-[36px] h-[36px] rounded-full flex items-center justify-center text-[11px] font-extrabold text-white cursor-pointer flex-shrink-0 transition-[box-shadow,transform] duration-150 hover:shadow-[0_4px_12px_rgba(102,126,234,.4)]"
          style={{ background: GRADIENT, boxShadow: open ? '0 0 0 2px rgba(102,126,234,.35)' : undefined }}
          title="Account menu"
          aria-label="Account menu"
        >
          {initials}
        </button>

        {open && (
          <div className="absolute right-0 top-[calc(100%+8px)] w-[200px] bg-brand-card rounded-[14px] border border-brand-border shadow-[0_8px_32px_rgba(26,26,46,.16)] z-50 overflow-hidden">
            {/* User info header */}
            <div className="px-[14px] pt-[12px] pb-[10px] border-b border-brand-shell">
              <div className="text-[11px] font-bold text-brand-text truncate">{displayName || 'My Account'}</div>
              <div
                className="text-[9px] font-semibold mt-[2px]"
                style={{ color: role === 'SUPER_ADMIN' ? '#667eea' : role === 'ADMIN' ? '#D69A1F' : '#2FA86A' }}
              >
                {role.replace(/_/g, ' ')}
              </div>
            </div>

            {/* Admin tools — also available as their own tabs in the sidebar */}
            {isAdminOrAbove() && (
              <div className="px-[14px] pt-[9px] pb-[4px] text-[8px] font-bold text-brand-textFaint uppercase tracking-[0.7px]">
                Admin
              </div>
            )}

            {isAdminOrAbove() && (
              <button
                onClick={() => { setOpen(false); navigate('/users'); }}
                className="w-full flex items-center gap-[10px] px-[14px] py-[9px] text-[10px] font-semibold text-brand-textDim hover:bg-brand-shell hover:text-brand-text transition-colors text-left"
              >
                <i className="fa fa-users text-[10px] w-[14px] text-center flex-shrink-0"/>
                User Management
              </button>
            )}

            {/* Scraping Monitor — Super Admin + Admin */}
            {isAdminOrAbove() && (
              <button
                onClick={() => { setOpen(false); navigate('/scraping'); }}
                className="w-full flex items-center gap-[10px] px-[14px] py-[9px] text-[10px] font-semibold text-brand-textDim hover:bg-brand-shell hover:text-brand-text transition-colors text-left"
              >
                <i className="fa fa-robot text-[10px] w-[14px] text-center flex-shrink-0"/>
                Scraping Monitor
              </button>
            )}

            {/* Audit Logs — Super Admin only (matches the sidebar's gating) */}
            {isSuperAdmin() && (
              <button
                onClick={() => { setOpen(false); navigate('/audit-logs'); }}
                className="w-full flex items-center gap-[10px] px-[14px] py-[9px] text-[10px] font-semibold text-brand-textDim hover:bg-brand-shell hover:text-brand-text transition-colors text-left"
              >
                <i className="fa fa-history text-[10px] w-[14px] text-center flex-shrink-0"/>
                Audit Logs
              </button>
            )}

            {/* Super Admin only — Reset System Data */}
            {isSuperAdmin() && (
              <button
                onClick={() => { setOpen(false); setShowReset(true); }}
                className="w-full flex items-center gap-[10px] px-[14px] py-[10px] text-[10px] font-semibold text-brand-bad hover:bg-brand-bad/7 transition-colors text-left"
              >
                <i className="fa fa-exclamation-triangle text-[10px] w-[14px] text-center flex-shrink-0"/>
                Reset System Data
              </button>
            )}
          </div>
        )}
      </div>

      {showReset && <ResetModal onClose={() => setShowReset(false)}/>}
    </>
  );
}
