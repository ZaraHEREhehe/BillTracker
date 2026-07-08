import { useState, useEffect } from 'react';
import { submitAccessRequest } from '../../../api/users';

const GRADIENT = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
const ALLOWED_DOMAIN = '@askaribank.com.pk';

function InputField({ label, type = 'text', value, onChange, placeholder, disabled, autoComplete }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[12px] font-semibold text-gray-700">{label}</label>
      <input
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={disabled}
        className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 placeholder:text-gray-400 disabled:opacity-60 outline-none transition-[border-color]"
        style={{ background: '#f0f2f5', border: '1.5px solid transparent' }}
        onFocus={e => (e.target.style.borderColor = '#667eea')}
        onBlur={e => (e.target.style.borderColor = 'transparent')}
      />
    </div>
  );
}

export default function RequestAccessForm({ onToggle }) {
  const [name,     setName]     = useState('');
  const [email,    setEmail]    = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm,  setConfirm]  = useState('');
  const [regionId, setRegionId] = useState('');
  const [regions,  setRegions]  = useState([]);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_BASE_URL}/areas/regions`)
      .then(r => r.ok ? r.json() : [])
      .then(setRegions)
      .catch(() => {});
  }, []);

  function validateEmail(val) {
    return val.trim().toLowerCase().endsWith(ALLOWED_DOMAIN);
  }

  const emailError = email && !validateEmail(email)
    ? `Only ${ALLOWED_DOMAIN} addresses are allowed`
    : '';
  const confirmError = confirm && password !== confirm ? 'Passwords do not match' : '';

  const canSubmit =
    name.trim() &&
    email.trim() && validateEmail(email) &&
    username.trim() &&
    password &&
    confirm && password === confirm &&
    regionId;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit || loading) return;
    setLoading(true);
    setError('');
    try {
      await submitAccessRequest({
        full_name: name.trim(),
        email: email.trim(),
        username: username.trim(),
        password,
        confirm_password: confirm,
        requested_region_id: Number(regionId),
      });
      setSubmitted(true);
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="flex flex-col items-center px-10 py-12 text-center gap-5">
        <div
          className="w-[60px] h-[60px] rounded-full flex items-center justify-center"
          style={{ background: 'rgba(102,126,234,0.1)' }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#667eea" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </div>
        <div>
          <h3 className="text-[17px] font-bold text-gray-900">Request Sent!</h3>
          <p className="text-[12px] text-gray-400 mt-2 leading-relaxed max-w-[260px] mx-auto">
            Your request has been submitted. You&apos;ll receive access once an admin approves it.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSubmitted(false);
            setName(''); setEmail(''); setUsername('');
            setPassword(''); setConfirm(''); setRegionId(''); setError('');
          }}
          className="text-[12px] font-semibold"
          style={{ color: '#667eea' }}
        >
          Submit another request
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col items-center px-10 py-10">
      <h2 className="text-[25px] font-bold text-gray-900 tracking-tight text-center">Request Account</h2>
      <p className="text-[12px] text-gray-400 mt-1 text-center">Bill Tracker Portal</p>

      {error && (
        <div className="mt-5 w-full rounded-xl bg-red-50 border border-red-200 text-red-600 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      <div className="mt-6 w-full flex flex-col gap-4">
        <InputField
          label="Full Name"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Enter your full name"
          autoComplete="name"
          disabled={loading}
        />

        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-semibold text-gray-700">Email</label>
          <input
            type="email"
            value={email}
            onChange={e => { setEmail(e.target.value); setError(''); }}
            placeholder={`Enter your email`}
            autoComplete="email"
            disabled={loading}
            className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 placeholder:text-gray-400 disabled:opacity-60 outline-none transition-[border-color]"
            style={{
              background: '#f0f2f5',
              border: `1.5px solid ${emailError ? '#ef4444' : 'transparent'}`,
            }}
            onFocus={e => { if (!emailError) e.target.style.borderColor = '#667eea'; }}
            onBlur={e => { e.target.style.borderColor = emailError ? '#ef4444' : 'transparent'; }}
          />
          {emailError && (
            <p className="text-[10px] text-red-500">{emailError}</p>
          )}
        </div>

        <InputField
          label="Username"
          value={username}
          onChange={e => setUsername(e.target.value)}
          placeholder="Choose a username"
          autoComplete="username"
          disabled={loading}
        />

        {/* Region */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-semibold text-gray-700">Region</label>
          <div className="relative">
            <select
              value={regionId}
              onChange={e => setRegionId(e.target.value)}
              disabled={loading}
              className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 disabled:opacity-60 outline-none appearance-none pr-10 cursor-pointer"
              style={{ background: '#f0f2f5', border: '1.5px solid transparent' }}
              onFocus={e => (e.target.style.borderColor = '#667eea')}
              onBlur={e => (e.target.style.borderColor = 'transparent')}
            >
              <option value="" disabled>Select your region</option>
              {regions.map(r => (
                <option key={r.region_id} value={r.region_id}>{r.region_desc}</option>
              ))}
            </select>
            <div className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-semibold text-gray-700">Password</label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Create a password"
            autoComplete="new-password"
            disabled={loading}
            className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 placeholder:text-gray-400 disabled:opacity-60 outline-none transition-[border-color]"
            style={{ background: '#f0f2f5', border: '1.5px solid transparent' }}
            onFocus={e => (e.target.style.borderColor = '#667eea')}
            onBlur={e => (e.target.style.borderColor = 'transparent')}
          />
          <PasswordHints password={password} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-semibold text-gray-700">Confirm Password</label>
          <input
            type="password"
            value={confirm}
            onChange={e => { setConfirm(e.target.value); setError(''); }}
            placeholder="Confirm your password"
            autoComplete="new-password"
            disabled={loading}
            className="w-full px-4 py-[13px] rounded-xl text-[13px] text-gray-800 placeholder:text-gray-400 disabled:opacity-60 outline-none transition-[border-color]"
            style={{
              background: '#f0f2f5',
              border: `1.5px solid ${confirmError ? '#ef4444' : 'transparent'}`,
            }}
            onFocus={e => { if (!confirmError) e.target.style.borderColor = '#667eea'; }}
            onBlur={e => { e.target.style.borderColor = confirmError ? '#ef4444' : 'transparent'; }}
          />
          {confirmError && (
            <p className="text-[10px] text-red-500">{confirmError}</p>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={loading || !canSubmit}
        className="mt-7 w-full py-[13px] rounded-xl text-white text-[13px] font-bold tracking-wide disabled:opacity-50 transition-opacity hover:opacity-90 flex items-center justify-center gap-2"
        style={{ background: GRADIENT }}
      >
        {loading && <Spinner />}
        {loading ? 'Submitting…' : 'Submit Request'}
      </button>

      <p className="mt-5 text-[12px] text-gray-400 text-center">
        Already have an account?{' '}
        <button
          type="button"
          onClick={onToggle}
          className="font-semibold"
          style={{ color: '#667eea' }}
        >
          Log in
        </button>
      </p>
    </form>
  );
}

function PasswordHints({ password }) {
  const rules = [
    { label: 'At least 10 characters', ok: password.length >= 10 },
    { label: 'At least 1 uppercase letter', ok: /[A-Z]/.test(password) },
    { label: 'At least 1 number', ok: /[0-9]/.test(password) },
  ];
  if (!password) return null;
  return (
    <ul className="flex flex-col gap-[3px] mt-[2px]">
      {rules.map(r => (
        <li key={r.label} className="flex items-center gap-[6px] text-[10px]" style={{ color: r.ok ? '#2FA86A' : '#9ca3af' }}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            {r.ok ? <polyline points="20 6 9 17 4 12"/> : <circle cx="12" cy="12" r="10"/>}
          </svg>
          {r.label}
        </li>
      ))}
    </ul>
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
