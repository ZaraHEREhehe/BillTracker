import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { login as apiLogin, getMe } from '../../../api/auth';
import { useAuth } from '../../../context/AuthContext';

const GRADIENT = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';

export default function SignInForm({ onToggle }) {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const canSubmit = username.trim().length > 0 && password.length > 0;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit || loading) return;
    setLoading(true);
    setError('');
    try {
      const { must_change_password } = await apiLogin(username, password);
      const profile = await getMe();
      login(profile);
      navigate(must_change_password ? '/change-password' : '/');
    } catch (err) {
      setError(err.message || 'Invalid username or password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col items-center px-10 py-10">
      <h2 className="text-[25px] font-bold text-gray-900 tracking-tight text-center">Login</h2>
      <p className="text-[12px] text-gray-400 mt-1 text-center">Bill Tracker Portal</p>

      {error && (
        <div className="mt-5 w-full rounded-xl bg-red-50 border border-red-200 text-red-600 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      <div className="mt-6 w-full flex flex-col gap-1.5">
        <label className="text-[12px] font-semibold text-gray-700">Username</label>
        <input
          type="text"
          value={username}
          onChange={e => { setUsername(e.target.value); setError(''); }}
          placeholder="Enter your username"
          autoComplete="username"
          disabled={loading}
          className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 placeholder:text-gray-400 disabled:opacity-60 outline-none transition-[border-color]"
          style={{ background: '#f0f2f5', border: '1.5px solid transparent' }}
          onFocus={e => (e.target.style.borderColor = '#667eea')}
          onBlur={e => (e.target.style.borderColor = 'transparent')}
        />
      </div>

      <div className="mt-4 w-full flex flex-col gap-1.5">
        <label className="text-[12px] font-semibold text-gray-700">Password</label>
        <input
          type="password"
          value={password}
          onChange={e => { setPassword(e.target.value); setError(''); }}
          placeholder="Enter your password"
          autoComplete="current-password"
          disabled={loading}
          className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 placeholder:text-gray-400 disabled:opacity-60 outline-none transition-[border-color]"
          style={{ background: '#f0f2f5', border: '1.5px solid transparent' }}
          onFocus={e => (e.target.style.borderColor = '#667eea')}
          onBlur={e => (e.target.style.borderColor = 'transparent')}
        />
      </div>

      <button
        type="submit"
        disabled={loading || !canSubmit}
        className="mt-7 w-full py-[13px] rounded-xl text-white text-[13px] font-bold tracking-wide disabled:opacity-50 transition-opacity hover:opacity-90 flex items-center justify-center gap-2"
        style={{ background: GRADIENT }}
      >
        {loading && <Spinner />}
        {loading ? 'Signing in…' : 'Sign In'}
      </button>

      <p className="mt-5 text-[12px] text-gray-400 text-center">
        Don&apos;t have an account?{' '}
        <button
          type="button"
          onClick={onToggle}
          className="font-semibold"
          style={{ color: '#667eea' }}
        >
          Request one
        </button>
      </p>

    </form>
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
