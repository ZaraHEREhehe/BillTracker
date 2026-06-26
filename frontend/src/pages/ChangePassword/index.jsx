import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { changePassword } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

export default function ChangePasswordPage() {
  const { user, login, token } = useAuth();
  const navigate = useNavigate();

  const [current, setCurrent]   = useState('');
  const [next,    setNext]      = useState('');
  const [confirm, setConfirm]   = useState('');
  const [showCur, setShowCur]   = useState(false);
  const [showNew, setShowNew]   = useState(false);
  const [busy,    setBusy]      = useState(false);
  const [error,   setError]     = useState('');
  const [done,    setDone]      = useState(false);

  const isForced = !!user?.must_change_password;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (next.length < 8) { setError('New password must be at least 8 characters.'); return; }
    if (next !== confirm) { setError('Passwords do not match.'); return; }
    setBusy(true);
    try {
      await changePassword(current, next);
      // Update local user profile — clear must_change_password flag
      const updatedUser = { ...user, must_change_password: false };
      login(token, updatedUser);
      setDone(true);
      setTimeout(() => navigate('/'), 1400);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-brand-bg flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] bg-brand-card rounded-[26px] border border-brand-border shadow-[0_12px_48px_rgba(0,31,80,.12)] overflow-hidden">

        {/* Header */}
        <div className="px-7 pt-7 pb-5 border-b border-brand-shell">
          <div className="flex items-center gap-3 mb-1">
            <div
              className="w-[40px] h-[40px] rounded-[13px] flex items-center justify-center text-white flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 4px 14px rgba(102,126,234,.35)' }}
            >
              <i className="fa fa-lock text-[15px]"/>
            </div>
            <div>
              <div className="text-[15px] font-extrabold text-brand-text leading-tight">
                {isForced ? 'Set Your Password' : 'Change Password'}
              </div>
              <div className="text-[10px] text-brand-textFaint mt-[2px]">
                {isForced
                  ? 'You must set a new password before continuing'
                  : 'Update your account password'}
              </div>
            </div>
          </div>
        </div>

        <div className="px-7 py-6">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <div className="w-[52px] h-[52px] rounded-full bg-[rgba(47,168,106,.1)] flex items-center justify-center">
                <i className="fa fa-check text-[20px] text-[#2FA86A]"/>
              </div>
              <div className="text-[14px] font-bold text-brand-text">Password updated!</div>
              <div className="text-[11px] text-brand-textFaint">Redirecting…</div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              {isForced && (
                <div className="bg-[rgba(102,126,234,.07)] border border-[rgba(102,126,234,.15)] rounded-[12px] px-3 py-[10px] text-[11px] text-brand-blueDeep flex items-start gap-2">
                  <i className="fa fa-info-circle mt-[1px] flex-shrink-0"/>
                  <span>Your account requires a password reset. This was initiated by your administrator.</span>
                </div>
              )}

              {error && (
                <div className="bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[9px] text-[11px] flex items-start gap-2">
                  <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}

              {/* Current password */}
              <div>
                <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showCur ? 'text' : 'password'}
                    value={current}
                    onChange={e => setCurrent(e.target.value)}
                    placeholder="Enter current password"
                    disabled={busy}
                    className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[9px] pr-10 text-[12px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  />
                  <button type="button" onClick={() => setShowCur(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text">
                    <i className={`fa ${showCur ? 'fa-eye-slash' : 'fa-eye'} text-[11px]`}/>
                  </button>
                </div>
              </div>

              {/* New password */}
              <div>
                <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={next}
                    onChange={e => setNext(e.target.value)}
                    placeholder="Minimum 8 characters"
                    disabled={busy}
                    className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[9px] pr-10 text-[12px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  />
                  <button type="button" onClick={() => setShowNew(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-text">
                    <i className={`fa ${showNew ? 'fa-eye-slash' : 'fa-eye'} text-[11px]`}/>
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
                <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  placeholder="Repeat new password"
                  disabled={busy}
                  className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[9px] text-[12px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint disabled:opacity-50"
                  style={confirm && next !== confirm ? { borderColor: 'var(--color-brand-bad)' } : {}}
                />
              </div>

              <button
                type="submit"
                disabled={busy || !current || !next || !confirm}
                className="w-full h-[42px] rounded-[12px] text-[12px] font-bold text-white mt-1 disabled:opacity-50 flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                style={{ background: GRADIENT }}
              >
                {busy && <i className="fa fa-spinner fa-spin text-[11px]"/>}
                {busy ? 'Updating…' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
