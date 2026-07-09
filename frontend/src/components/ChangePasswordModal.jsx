/**
 * Change Password — opened as a slide-over drawer from the Header's key icon
 * (same interaction pattern as BillDetailDrawer): backdrop click, Escape, or
 * the X button all close it and return the user to exactly where they were.
 *
 * The forced first-login password reset still uses the full-page
 * /change-password route (pages/ChangePassword) — this modal is only for a
 * logged-in user voluntarily changing their password.
 */
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { changePassword } from '../api/auth';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

export default function ChangePasswordModal({ onClose }) {
  const [visible, setVisible] = useState(false);
  const [current, setCurrent] = useState('');
  const [next,    setNext]    = useState('');
  const [confirm, setConfirm] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState('');
  const [done,    setDone]    = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const close = useCallback(() => {
    setVisible(false);
    setTimeout(onClose, 330);
  }, [onClose]);

  useEffect(() => {
    function handler(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [close]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (next.length < 8) { setError('New password must be at least 8 characters.'); return; }
    if (next !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      await changePassword(current, next);
      setDone(true);
      setTimeout(close, 1400);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <>
      {/* Dimmed backdrop — clicking it closes the drawer */}
      <div
        className="fixed inset-0 transition-opacity duration-300"
        style={{ zIndex: 40, background: 'rgba(10,10,30,.42)', backdropFilter: 'blur(1px)', opacity: visible ? 1 : 0 }}
        onClick={close}
      />

      {/* Slide-over panel */}
      <div
        className="fixed top-0 right-0 h-full bg-brand-card flex flex-col overflow-hidden"
        style={{
          zIndex: 50,
          width: 420,
          boxShadow: '-8px 0 48px rgba(26,26,46,.18)',
          transform: visible ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform 320ms cubic-bezier(0.65,0,0.35,1)',
          willChange: 'transform',
        }}
      >
        {/* Gradient header */}
        <div className="flex-shrink-0 px-5 pt-5 pb-6 relative" style={{ background: GRADIENT }}>
          <button
            onClick={close}
            className="absolute top-4 right-4 w-[28px] h-[28px] rounded-[8px] bg-white/15 flex items-center justify-center text-white/70 hover:bg-white/25 hover:text-white transition-colors"
            aria-label="Close"
          >
            <i className="fa fa-times text-[11px]"/>
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="w-[40px] h-[40px] rounded-[13px] flex items-center justify-center text-white bg-white/15 flex-shrink-0">
              <i className="fa fa-lock text-[14px]"/>
            </div>
            <div>
              <div className="text-[14px] font-extrabold text-white leading-tight">Change Password</div>
              <div className="text-[9px] text-white/70 mt-[2px]">Update your account password</div>
            </div>
          </div>
        </div>

        <div className="px-6 py-6 overflow-y-auto flex-1">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <div className="w-[52px] h-[52px] rounded-full bg-[rgba(47,168,106,.1)] flex items-center justify-center">
                <i className="fa fa-check text-[19px] text-[#2FA86A]"/>
              </div>
              <div className="text-[13px] font-bold text-brand-text">Password updated!</div>
              <div className="text-[10px] text-brand-textFaint">Closing…</div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              {error && (
                <div className="bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[10px] flex items-start gap-2">
                  <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}

              {/* Current password */}
              <div>
                <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showCur ? 'text' : 'password'}
                    value={current}
                    onChange={e => setCurrent(e.target.value)}
                    placeholder="Enter current password"
                    disabled={busy}
                    className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[9px] pr-10 text-[11px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  />
                  <button type="button" onClick={() => setShowCur(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text">
                    <i className={`fa ${showCur ? 'fa-eye-slash' : 'fa-eye'} text-[10px]`}/>
                  </button>
                </div>
              </div>

              {/* New password */}
              <div>
                <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={next}
                    onChange={e => setNext(e.target.value)}
                    placeholder="Minimum 8 characters"
                    disabled={busy}
                    className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[9px] pr-10 text-[11px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  />
                  <button type="button" onClick={() => setShowNew(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text">
                    <i className={`fa ${showNew ? 'fa-eye-slash' : 'fa-eye'} text-[10px]`}/>
                  </button>
                </div>
                {/* Strength bar */}
                {next.length > 0 && (
                  <div className="mt-[6px] flex gap-1">
                    {[4, 7, 10, 13].map((threshold, i) => (
                      <div key={i} className="h-[3px] flex-1 rounded-full transition-colors"
                        style={{ background: next.length >= threshold ? ['#DE4B45','#D69A1F','#2FA86A','#667eea'][i] : 'var(--color-brand-border,#e2e8f0)' }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Confirm */}
              <div>
                <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  placeholder="Repeat new password"
                  disabled={busy}
                  className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[9px] text-[11px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  style={confirm && next !== confirm ? { borderColor: 'var(--color-brand-bad)' } : {}}
                />
              </div>

              <button
                type="submit"
                disabled={busy || !current || !next || !confirm}
                className="w-full h-[42px] rounded-[12px] text-[11px] font-bold text-white mt-1 disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                style={{ background: GRADIENT }}
              >
                {busy && <i className="fa fa-spinner fa-spin text-[10px]"/>}
                {busy ? 'Updating…' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
