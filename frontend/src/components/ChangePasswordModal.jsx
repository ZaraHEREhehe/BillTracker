/**
 * Change Password — small anchored popover opened from the Header's key icon,
 * matching the same trigger-button + dropdown-panel pattern as NotesPanel,
 * AlertsPanel, and UserAvatarMenu (click outside or Escape to close).
 *
 * The forced first-login password reset still uses the full-page
 * /change-password route (pages/ChangePassword) — this popover is only for a
 * logged-in user voluntarily changing their password.
 */
import { useState, useRef, useEffect } from 'react';
import { changePassword } from '../api/auth';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

export default function ChangePasswordModal() {
  const [open,    setOpen]    = useState(false);
  const [current, setCurrent] = useState('');
  const [next,    setNext]    = useState('');
  const [confirm, setConfirm] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState('');
  const [done,    setDone]    = useState(false);
  const panelRef = useRef(null);

  function reset() {
    setCurrent(''); setNext(''); setConfirm('');
    setShowCur(false); setShowNew(false);
    setBusy(false); setError(''); setDone(false);
  }

  function close() {
    setOpen(false);
    setTimeout(reset, 200);
  }

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handler = (e) => { if (!panelRef.current?.contains(e.target)) close(); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function handler(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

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

  return (
    <div className="relative flex-shrink-0" ref={panelRef}>

      {/* Trigger button — same size/style as Notes, Alerts, Settings */}
      <button
        onClick={() => setOpen(o => !o)}
        title="Change password"
        className={[
          'w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-[13px]',
          'transition-[background,color] duration-150',
          open
            ? 'text-brand-blueDeep bg-[rgba(102,126,234,.1)]'
            : 'text-brand-textDim hover:text-brand-blueDeep hover:bg-[rgba(102,126,234,.07)]',
        ].join(' ')}
      >
        <i className="fa fa-key"/>
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] w-[290px] bg-brand-card rounded-[16px] border border-brand-border shadow-[0_8px_32px_rgba(26,26,46,.14)] z-50 overflow-hidden flex flex-col">

          {/* Header */}
          <div className="flex items-center gap-[8px] px-[14px] pt-[13px] pb-[9px] border-b border-brand-shell">
            <i className="fa fa-lock text-[10px]" style={{ color: '#667eea' }}/>
            <span className="text-[11px] font-bold text-brand-text">Change Password</span>
          </div>

          <div className="px-[14px] py-[13px]">
            {done ? (
              <div className="flex flex-col items-center gap-2 py-3 text-center">
                <div className="w-[38px] h-[38px] rounded-full bg-[rgba(47,168,106,.1)] flex items-center justify-center">
                  <i className="fa fa-check text-[14px] text-[#2FA86A]"/>
                </div>
                <div className="text-[11px] font-bold text-brand-text">Password updated!</div>
                <div className="text-[9px] text-brand-textFaint">Closing…</div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-[10px]">
                {error && (
                  <div className="bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[9px] px-[9px] py-[7px] text-[9px] flex items-start gap-[6px]">
                    <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
                    <span>{error}</span>
                  </div>
                )}

                {/* Current password */}
                <div className="relative">
                  <input
                    type={showCur ? 'text' : 'password'}
                    value={current}
                    onChange={e => setCurrent(e.target.value)}
                    placeholder="Current password"
                    disabled={busy}
                    className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[9px] px-[10px] py-[7px] pr-8 text-[10px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  />
                  <button type="button" onClick={() => setShowCur(v => !v)}
                    className="absolute right-[8px] top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text">
                    <i className={`fa ${showCur ? 'fa-eye-slash' : 'fa-eye'} text-[9px]`}/>
                  </button>
                </div>

                {/* New password */}
                <div>
                  <div className="relative">
                    <input
                      type={showNew ? 'text' : 'password'}
                      value={next}
                      onChange={e => setNext(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      disabled={busy}
                      className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[9px] px-[10px] py-[7px] pr-8 text-[10px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                    />
                    <button type="button" onClick={() => setShowNew(v => !v)}
                      className="absolute right-[8px] top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text">
                      <i className={`fa ${showNew ? 'fa-eye-slash' : 'fa-eye'} text-[9px]`}/>
                    </button>
                  </div>
                  {/* Strength bar */}
                  {next.length > 0 && (
                    <div className="mt-[5px] flex gap-1">
                      {[4, 7, 10, 13].map((threshold, i) => (
                        <div key={i} className="h-[3px] flex-1 rounded-full transition-colors"
                          style={{ background: next.length >= threshold ? ['#DE4B45','#D69A1F','#2FA86A','#667eea'][i] : 'var(--color-brand-border,#e2e8f0)' }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Confirm */}
                <input
                  type="password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  placeholder="Repeat new password"
                  disabled={busy}
                  className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[9px] px-[10px] py-[7px] text-[10px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  style={confirm && next !== confirm ? { borderColor: 'var(--color-brand-bad)' } : {}}
                />

                <button
                  type="submit"
                  disabled={busy || !current || !next || !confirm}
                  className="w-full h-[34px] rounded-[10px] text-[10px] font-bold text-white mt-[2px] disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                  style={{ background: GRADIENT }}
                >
                  {busy && <i className="fa fa-spinner fa-spin text-[9px]"/>}
                  {busy ? 'Updating…' : 'Update Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
