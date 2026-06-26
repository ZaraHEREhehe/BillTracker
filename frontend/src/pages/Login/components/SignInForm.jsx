import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { login as apiLogin, getMe } from '../../../api/auth';
import { useAuth } from '../../../context/AuthContext';

export default function SignInForm({ headingKey }) {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [username,       setUsername]       = useState('');
  const [password,       setPassword]       = useState('');
  const [showPw,         setShowPw]         = useState(false);
  const [rememberMe,     setRememberMe]     = useState(false);
  const [loading,        setLoading]        = useState(false);
  const [error,          setError]          = useState('');
  const [showForgotHint, setShowForgotHint] = useState(false);

  const canSubmit = username.trim().length > 0 && password.length > 0;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit || loading) return;
    setLoading(true);
    setError('');
    setShowForgotHint(false);
    try {
      const { access_token, must_change_password } = await apiLogin(username, password);
      const profile = await getMe(access_token);
      login(access_token, profile);
      navigate(must_change_password ? '/change-password' : '/');
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="w-full max-w-xs flex flex-col gap-5">
      <div key={headingKey} className={headingKey != null ? 'animate-text-enter-right' : undefined}>
        <h2 className="text-[22px] font-bold text-brand-text tracking-tight">Sign In</h2>
        <p className="text-xs text-brand-textDim mt-1">Utility Bill Tracking · Askari Bank</p>
      </div>

      {error && (
        <div role="alert" className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-3 text-sm leading-snug">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-username" className="text-[10px] font-semibold text-brand-textDim uppercase tracking-widest">
          Username
        </label>
        <input
          id="login-username"
          type="text"
          value={username}
          onChange={e => { setUsername(e.target.value); setError(''); }}
          placeholder="Enter your username"
          autoComplete="username"
          disabled={loading}
          className="w-full px-4 py-[11px] rounded-xl border border-brand-border bg-brand-shell text-brand-text text-sm placeholder:text-brand-textFaint disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:border-transparent transition-colors"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-password" className="text-[10px] font-semibold text-brand-textDim uppercase tracking-widest">
          Password
        </label>
        <div className="relative">
          <input
            id="login-password"
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={e => { setPassword(e.target.value); setError(''); }}
            placeholder="Enter your password"
            autoComplete="current-password"
            disabled={loading}
            className="w-full px-4 py-[11px] pr-11 rounded-xl border border-brand-border bg-brand-shell text-brand-text text-sm placeholder:text-brand-textFaint disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:border-transparent transition-colors"
          />
          <button
            type="button"
            onClick={() => setShowPw(v => !v)}
            aria-label={showPw ? 'Hide password' : 'Show password'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint hover:text-brand-textDim transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue rounded p-0.5"
          >
            {showPw ? <EyeOff /> : <Eye />}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 cursor-pointer select-none group">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={e => setRememberMe(e.target.checked)}
            className="w-[15px] h-[15px] rounded border-brand-border accent-[#667eea] cursor-pointer"
          />
          <span className="text-sm text-brand-textDim group-hover:text-brand-text transition-colors">Remember me</span>
        </label>
        <button
          type="button"
          onClick={() => setShowForgotHint(v => !v)}
          className="text-xs text-brand-blue hover:text-brand-blueDark transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue rounded"
        >
          Forgot password?
        </button>
      </div>

      {showForgotHint && (
        <div className="flex items-start gap-2.5 bg-brand-shell border border-brand-border rounded-xl px-4 py-3 text-xs text-brand-textDim leading-relaxed">
          <svg className="flex-shrink-0 mt-[1px]" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          Contact your administrator to reset your password. They will provide you with a temporary password to sign in.
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !canSubmit}
        className="w-full py-[11px] rounded-xl bg-gradient-to-r from-brand-blueDeep to-brand-blue text-white font-semibold text-sm tracking-wide shadow-[0_4px_14px_rgba(102,126,234,0.35)] hover:shadow-[0_6px_20px_rgba(102,126,234,0.45)] hover:opacity-90 disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 flex items-center justify-center gap-2"
      >
        {loading ? <><Spinner />Signing in…</> : 'Sign In'}
      </button>
    </form>
  );
}

function Eye() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  );
}

function EyeOff() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
      <line x1="1" y1="1" x2="23" y2="23"/>
    </svg>
  );
}

function Spinner() {
  return (
    <svg className="animate-spin" width="15" height="15" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
    </svg>
  );
}
