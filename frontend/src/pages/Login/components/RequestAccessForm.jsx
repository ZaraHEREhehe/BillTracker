import { useState, useEffect } from 'react';
import { submitAccessRequest } from '../../../api/users';

export default function RequestAccessForm({ headingKey }) {
  const [name,     setName]     = useState('');
  const [email,    setEmail]    = useState('');
  const [role,     setRole]     = useState('');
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

  const needsRegion = role === 'REGIONAL_USER';
  const canSubmit = name.trim() && email.trim() && role &&
    (!needsRegion || regionId);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit || loading) return;
    setLoading(true);
    setError('');
    try {
      await submitAccessRequest({
        full_name: name.trim(),
        email: email.trim(),
        requested_role: role,
        requested_region_id: needsRegion ? Number(regionId) : null,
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
      <div className="w-full max-w-xs flex flex-col items-center gap-5 text-center py-4">
        <div className="w-[60px] h-[60px] rounded-full bg-brand-good/10 border border-brand-good/25 flex items-center justify-center">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#4caf50" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12"/>
          </svg>
        </div>
        <div>
          <h3 className="text-lg font-bold text-brand-text">Request Sent!</h3>
          <p className="text-sm text-brand-textDim mt-2 leading-relaxed">
            Your request has been submitted for review. You'll receive access once an admin approves it.
          </p>
        </div>
        <button
          onClick={() => { setSubmitted(false); setName(''); setEmail(''); setRole(''); setRegionId(''); setError(''); }}
          className="text-sm text-brand-blue hover:text-brand-blueDark transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue rounded"
        >
          Submit another request
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="w-full max-w-xs flex flex-col gap-5">
      <div key={headingKey} className={headingKey != null ? 'animate-text-enter-left' : undefined}>
        <h2 className="text-[22px] font-bold text-brand-text tracking-tight">Request Access</h2>
        <p className="text-xs text-brand-textDim mt-1">Your admin will review and approve your request.</p>
      </div>

      {error && (
        <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-3 text-sm leading-snug">
          {error}
        </div>
      )}

      {/* Full name */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="req-name" className="text-[10px] font-semibold text-brand-textDim uppercase tracking-widest">Full Name</label>
        <input
          id="req-name"
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Your full name"
          autoComplete="name"
          disabled={loading}
          className="w-full px-4 py-[11px] rounded-xl border border-brand-border bg-brand-shell text-brand-text text-sm placeholder:text-brand-textFaint disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:border-transparent transition-colors"
        />
      </div>

      {/* Email */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="req-email" className="text-[10px] font-semibold text-brand-textDim uppercase tracking-widest">Email</label>
        <input
          id="req-email"
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="your@email.com"
          autoComplete="email"
          disabled={loading}
          className="w-full px-4 py-[11px] rounded-xl border border-brand-border bg-brand-shell text-brand-text text-sm placeholder:text-brand-textFaint disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:border-transparent transition-colors"
        />
      </div>

      {/* Role */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="req-role" className="text-[10px] font-semibold text-brand-textDim uppercase tracking-widest">Role Requested</label>
        <div className="relative">
          <select
            id="req-role"
            value={role}
            onChange={e => { setRole(e.target.value); setRegionId(''); }}
            disabled={loading}
            className="w-full px-4 py-[11px] rounded-xl border border-brand-border bg-brand-shell text-brand-text text-sm disabled:opacity-60 appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:border-transparent transition-colors pr-10"
          >
            <option value="" disabled>Select a role…</option>
            <option value="ADMIN">Admin</option>
            <option value="REGIONAL_USER">Regional User</option>
          </select>
          <div className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-brand-textFaint">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </div>
        </div>
      </div>

      {/* Region — only shown for Regional User */}
      {needsRegion && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="req-region" className="text-[10px] font-semibold text-brand-textDim uppercase tracking-widest">Region</label>
          <div className="relative">
            <select
              id="req-region"
              value={regionId}
              onChange={e => setRegionId(e.target.value)}
              disabled={loading}
              className="w-full px-4 py-[11px] rounded-xl border border-brand-border bg-brand-shell text-brand-text text-sm disabled:opacity-60 appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:border-transparent transition-colors pr-10"
            >
              <option value="" disabled>Select your region…</option>
              {regions.map(r => (
                <option key={r.region_id} value={r.region_id}>{r.region_desc}</option>
              ))}
            </select>
            <div className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-brand-textFaint">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </div>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !canSubmit}
        className="w-full py-[11px] rounded-xl bg-gradient-to-r from-brand-blueDeep to-brand-blue text-white font-semibold text-sm tracking-wide shadow-[0_4px_14px_rgba(102,126,234,0.35)] hover:shadow-[0_6px_20px_rgba(102,126,234,0.45)] hover:opacity-90 disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 flex items-center justify-center gap-2"
      >
        {loading ? <><Spinner />Sending…</> : 'Send Request'}
      </button>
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
