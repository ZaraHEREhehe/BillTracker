/**
 * User Management page — /users
 *
 * Accessible to: SUPER_ADMIN (full), ADMIN (Regional Users only).
 *
 * Two panels:
 *   1. Access Requests — pending sign-ups from the Login page
 *   2. All Users       — manage existing accounts
 */
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import Sidebar from '../Dashboard/components/Sidebar';
import {
  getAccessRequests,
  approveAccessRequest,
  rejectAccessRequest,
  listUsers,
  forceResetPassword,
  suspendUser,
  reactivateUser,
} from '../../api/users';

const GRADIENT = 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)';

const ROLE_COLORS = {
  SUPER_ADMIN:   { bg: 'rgba(102,126,234,.1)',  color: '#667eea', label: 'Super Admin'    },
  ADMIN:         { bg: 'rgba(245,158,11,.1)',   color: '#D69A1F', label: 'Admin'          },
  REGIONAL_USER: { bg: 'rgba(47,168,106,.1)',   color: '#2FA86A', label: 'Regional User'  },
};

const STATUS_COLORS = {
  PENDING:  { bg: 'rgba(245,158,11,.1)',  color: '#D69A1F' },
  APPROVED: { bg: 'rgba(47,168,106,.1)', color: '#2FA86A' },
  REJECTED: { bg: 'rgba(222,75,69,.1)',  color: '#DE4B45' },
};

function RolePill({ role }) {
  const cfg = ROLE_COLORS[role] ?? { bg: 'rgba(150,150,150,.1)', color: '#888', label: role };
  return (
    <span
      className="inline-flex items-center gap-1 text-[9px] font-bold px-[7px] py-[3px] rounded-full uppercase tracking-[0.5px]"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      {cfg.label}
    </span>
  );
}

function StatusPill({ status }) {
  const cfg = STATUS_COLORS[status] ?? { bg: 'rgba(150,150,150,.1)', color: '#888' };
  return (
    <span
      className="inline-flex items-center text-[9px] font-bold px-[7px] py-[3px] rounded-full uppercase tracking-[0.5px]"
      style={{ background: cfg.bg, color: cfg.color }}
    >
      {status}
    </span>
  );
}

// ─── Approve modal ─────────────────────────────────────────────────────────

function ApproveModal({ request, onClose, onApproved }) {
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);  // { username, temp_password }

  async function handleApprove() {
    if (!username.trim()) { setError('Username is required.'); return; }
    setBusy(true);
    setError('');
    try {
      const data = await approveAccessRequest(request.request_id, { username: username.trim() });
      setResult(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 60, background: 'rgba(10,10,30,.45)', backdropFilter: 'blur(2px)' }}
      onClick={result ? () => { onApproved(); onClose(); } : onClose}
    >
      <div
        className="w-full max-w-[440px] bg-brand-card rounded-[22px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 pt-5 pb-4 border-b border-brand-shell">
          <div className="w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-white flex-shrink-0"
            style={{ background: 'linear-gradient(135deg,#2FA86A,#16a34a)', boxShadow: '0 4px 12px rgba(47,168,106,.3)' }}>
            <i className="fa fa-user-check text-[14px]"/>
          </div>
          <div>
            <div className="text-[13px] font-extrabold text-brand-text">Approve Request</div>
            <div className="text-[10px] text-brand-textFaint">{request.full_name} · <RolePill role={request.requested_role}/></div>
          </div>
          <button onClick={onClose} className="ml-auto w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors">
            <i className="fa fa-times text-[11px]"/>
          </button>
        </div>

        <div className="px-5 py-5">
          {result ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <div className="w-[36px] h-[36px] rounded-full bg-[rgba(47,168,106,.1)] flex items-center justify-center flex-shrink-0">
                  <i className="fa fa-check text-[14px] text-[#2FA86A]"/>
                </div>
                <div>
                  <div className="text-[12px] font-bold text-brand-text">Account created!</div>
                  <div className="text-[10px] text-brand-textFaint">Share the temp password securely with the user.</div>
                </div>
              </div>

              <div className="bg-brand-shell rounded-[12px] p-4 space-y-2">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-brand-textFaint">Username</span>
                  <span className="font-mono font-bold text-brand-text">{result.username}</span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-brand-textFaint">Temp Password</span>
                  <span className="font-mono font-bold text-[#DE4B45] tracking-wider select-all">{result.temp_password}</span>
                </div>
              </div>

              <div className="flex items-start gap-2 bg-[rgba(245,158,11,.08)] border border-[rgba(245,158,11,.2)] rounded-[10px] px-3 py-[9px] text-[10px] text-[#D69A1F]">
                <i className="fa fa-exclamation-triangle mt-[1px] flex-shrink-0"/>
                <span>This password is shown <strong>once only</strong>. The user must change it on first login.</span>
              </div>

              <button onClick={() => { onApproved(); onClose(); }}
                className="w-full h-[38px] rounded-[11px] text-[11px] font-bold text-white"
                style={{ background: GRADIENT }}>
                Done
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {error && (
                <div className="bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[8px] text-[11px] flex items-start gap-2">
                  <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}

              <div className="bg-brand-shell rounded-[12px] p-3 text-[11px] space-y-1">
                <div className="flex gap-2"><span className="text-brand-textFaint w-[80px]">Name</span><span className="text-brand-text font-medium">{request.full_name}</span></div>
                <div className="flex gap-2"><span className="text-brand-textFaint w-[80px]">Email</span><span className="text-brand-text">{request.email}</span></div>
                <div className="flex gap-2"><span className="text-brand-textFaint w-[80px]">Role</span><RolePill role={request.requested_role}/></div>
                {request.requested_region_name && (
                  <div className="flex gap-2"><span className="text-brand-textFaint w-[80px]">Region</span><span className="text-brand-text">{request.requested_region_name}</span></div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Assign Username <span className="text-brand-bad">*</span>
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={e => { setUsername(e.target.value); setError(''); }}
                  placeholder="e.g. ahmed.khan"
                  className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[12px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button onClick={onClose} disabled={busy}
                  className="flex-1 h-[38px] rounded-[11px] border-[1.5px] border-brand-border text-[11px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50">
                  Cancel
                </button>
                <button onClick={handleApprove} disabled={busy || !username.trim()}
                  className="flex-1 h-[38px] rounded-[11px] text-[11px] font-bold text-white disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: 'linear-gradient(135deg,#2FA86A,#16a34a)' }}>
                  {busy && <i className="fa fa-spinner fa-spin text-[10px]"/>}
                  {busy ? 'Creating…' : 'Approve & Create'}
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

// ─── Reset password result modal ───────────────────────────────────────────

function ResetResultModal({ result, onClose }) {
  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 60, background: 'rgba(10,10,30,.45)', backdropFilter: 'blur(2px)' }}
      onClick={onClose}>
      <div className="w-full max-w-[400px] bg-brand-card rounded-[22px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)]"
        onClick={e => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-4 border-b border-brand-shell flex items-center justify-between">
          <div className="text-[13px] font-extrabold text-brand-text">Temporary Password Issued</div>
          <button onClick={onClose} className="w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors">
            <i className="fa fa-times text-[11px]"/>
          </button>
        </div>
        <div className="px-5 py-5 flex flex-col gap-4">
          <div className="bg-brand-shell rounded-[12px] p-4 text-center">
            <div className="text-[10px] text-brand-textFaint mb-2">Temporary Password</div>
            <div className="font-mono text-[18px] font-extrabold text-[#DE4B45] tracking-widest select-all">{result.temp_password}</div>
          </div>
          <div className="flex items-start gap-2 bg-[rgba(245,158,11,.08)] border border-[rgba(245,158,11,.2)] rounded-[10px] px-3 py-[9px] text-[10px] text-[#D69A1F]">
            <i className="fa fa-exclamation-triangle mt-[1px] flex-shrink-0"/>
            <span>Share this securely with the user. It will be shown <strong>once only</strong>. They must set a new password on next login.</span>
          </div>
          <button onClick={onClose}
            className="w-full h-[38px] rounded-[11px] text-[11px] font-bold text-white"
            style={{ background: GRADIENT }}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ─── Main page ──────────────────────────────────────────────────────────────

export default function UsersPage() {
  const { user: me, isSuperAdmin } = useAuth();

  const [tab, setTab]               = useState('requests'); // 'requests' | 'users'
  const [requests, setRequests]     = useState([]);
  const [users,    setUsers]        = useState([]);
  const [reqFilter, setReqFilter]   = useState('PENDING');
  const [loading,  setLoading]      = useState(false);
  const [error,    setError]        = useState('');

  const [approving,   setApproving]   = useState(null);   // AccessRequest to approve
  const [resetResult, setResetResult] = useState(null);   // { temp_password }
  const [actionBusy,  setActionBusy]  = useState({});     // { [id]: true }

  const initials = me?.full_name
    ? me.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (me?.username?.slice(0, 2).toUpperCase() ?? 'U');

  const loadRequests = useCallback(async () => {
    setLoading(true); setError('');
    try { setRequests(await getAccessRequests(reqFilter)); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [reqFilter]);

  const loadUsers = useCallback(async () => {
    setLoading(true); setError('');
    try { setUsers(await listUsers()); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (tab === 'requests') loadRequests(); }, [tab, loadRequests]);
  useEffect(() => { if (tab === 'users')    loadUsers();    }, [tab, loadUsers]);

  async function handleReject(req) {
    setActionBusy(b => ({ ...b, [req.request_id]: true }));
    try {
      await rejectAccessRequest(req.request_id);
      loadRequests();
    } catch (e) { setError(e.message); }
    finally { setActionBusy(b => ({ ...b, [req.request_id]: false })); }
  }

  async function handleForceReset(u) {
    setActionBusy(b => ({ ...b, [`r${u.user_id}`]: true }));
    try {
      const data = await forceResetPassword(u.user_id);
      setResetResult(data);
    } catch (e) { setError(e.message); }
    finally { setActionBusy(b => ({ ...b, [`r${u.user_id}`]: false })); }
  }

  async function handleToggleSuspend(u) {
    setActionBusy(b => ({ ...b, [`s${u.user_id}`]: true }));
    try {
      if (u.is_active) await suspendUser(u.user_id);
      else             await reactivateUser(u.user_id);
      loadUsers();
    } catch (e) { setError(e.message); }
    finally { setActionBusy(b => ({ ...b, [`s${u.user_id}`]: false })); }
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  return (
    <div className="flex h-screen bg-brand-shell overflow-hidden font-sans">
      <Sidebar/>

      <main className="flex flex-col flex-1 min-w-0 overflow-hidden" style={{ padding: '26px 22px 18px' }}>

        {/* Error banner */}
        {error && (
          <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[11px] mb-3 flex-shrink-0 flex items-center gap-2">
            <i className="fa fa-exclamation-circle"/>
            <span>{error}</span>
            <button className="underline ml-1" onClick={() => setError('')}>Dismiss</button>
          </div>
        )}

        {/* Page header */}
        <div className="flex items-start justify-between mb-[18px] flex-shrink-0">
          <div>
            <div className="text-[11px] text-brand-textDim uppercase tracking-[1px]">Askari Bank · Utility Tracker</div>
            <div className="text-[21px] font-extrabold text-brand-text tracking-[-0.4px] mt-[2px]">User Management</div>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[12px] font-bold text-white cursor-pointer flex-shrink-0"
              style={{ background: GRADIENT, boxShadow: '0 4px 12px rgba(102,126,234,.3)' }}>
              {initials}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-4 flex-shrink-0">
          {[
            { key: 'requests', icon: 'fa-inbox',   label: 'Access Requests' },
            { key: 'users',    icon: 'fa-users',   label: 'All Users'       },
          ].map(({ key, icon, label }) => (
            <button key={key} onClick={() => setTab(key)}
              className="flex items-center gap-[6px] h-[34px] px-[14px] rounded-[10px] text-[11px] font-semibold transition-all"
              style={tab === key
                ? { background: GRADIENT, color: '#fff', boxShadow: '0 3px 10px rgba(102,126,234,.25)' }
                : { background: 'var(--color-brand-card)', color: 'var(--color-brand-textDim)', border: '1.5px solid var(--color-brand-border)' }}>
              <i className={`fa ${icon} text-[10px]`}/>
              {label}
            </button>
          ))}
        </div>

        {/* ── Access Requests tab ─────────────────────────────────────────── */}
        {tab === 'requests' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Sub-filter */}
            <div className="flex gap-1 mb-3 flex-shrink-0">
              {['PENDING','APPROVED','REJECTED'].map(s => (
                <button key={s} onClick={() => setReqFilter(s)}
                  className="h-[28px] px-[10px] rounded-[8px] text-[10px] font-semibold transition-all border-[1.5px]"
                  style={reqFilter === s
                    ? { background: GRADIENT, color: '#fff', borderColor: 'transparent' }
                    : { color: 'var(--color-brand-textDim)', borderColor: 'var(--color-brand-border)' }}>
                  {s[0] + s.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)]" style={{ scrollbarWidth: 'thin' }}>
              {loading ? (
                <div className="flex items-center justify-center h-full text-[11px] text-brand-textFaint">Loading…</div>
              ) : requests.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 py-16">
                  <div className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center" style={{ background: 'rgba(102,126,234,.08)' }}>
                    <i className="fa fa-inbox text-[20px] text-brand-blueDeep"/>
                  </div>
                  <div className="text-[13px] font-semibold text-brand-text">No {reqFilter.toLowerCase()} requests</div>
                </div>
              ) : (
                <div className="divide-y divide-brand-shell">
                  {requests.map(req => (
                    <div key={req.request_id} className="flex items-center gap-4 px-5 py-4 hover:bg-[rgba(102,126,234,.015)] transition-colors">
                      {/* Avatar */}
                      <div className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[13px] font-extrabold text-white flex-shrink-0"
                        style={{ background: GRADIENT }}>
                        {req.full_name.slice(0,2).toUpperCase()}
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[12px] font-semibold text-brand-text">{req.full_name}</span>
                          <RolePill role={req.requested_role}/>
                          {req.status !== 'PENDING' && <StatusPill status={req.status}/>}
                        </div>
                        <div className="text-[10px] text-brand-textFaint mt-[2px] flex items-center gap-3">
                          <span><i className="fa fa-envelope mr-1"/>{req.email}</span>
                          {req.requested_region_name && <span><i className="fa fa-map-marker-alt mr-1"/>{req.requested_region_name}</span>}
                          <span><i className="fa fa-clock mr-1"/>{fmtDate(req.created_at)}</span>
                        </div>
                        {req.notes && <div className="text-[10px] text-brand-textFaint mt-1 italic">"{req.notes}"</div>}
                      </div>

                      {/* Actions */}
                      {req.status === 'PENDING' && (
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            onClick={() => setApproving(req)}
                            disabled={actionBusy[req.request_id]}
                            className="h-[30px] px-[10px] rounded-[8px] text-[10px] font-bold text-white disabled:opacity-50 flex items-center gap-1"
                            style={{ background: 'linear-gradient(135deg,#2FA86A,#16a34a)', boxShadow: '0 2px 8px rgba(47,168,106,.25)' }}
                          >
                            <i className="fa fa-check text-[9px]"/>
                            Approve
                          </button>
                          <button
                            onClick={() => handleReject(req)}
                            disabled={actionBusy[req.request_id]}
                            className="h-[30px] px-[10px] rounded-[8px] text-[10px] font-semibold border-[1.5px] border-brand-border text-brand-textDim hover:border-brand-bad hover:text-brand-bad transition-colors disabled:opacity-50"
                          >
                            <i className="fa fa-times text-[9px] mr-1"/>
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Users tab ───────────────────────────────────────────────────── */}
        {tab === 'users' && (
          <div className="flex-1 overflow-auto bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] min-h-0" style={{ scrollbarWidth: 'thin' }}>
            {loading ? (
              <div className="flex items-center justify-center h-full text-[11px] text-brand-textFaint">Loading…</div>
            ) : users.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full gap-3 py-16">
                <div className="w-[48px] h-[48px] rounded-[15px] flex items-center justify-center" style={{ background: 'rgba(102,126,234,.08)' }}>
                  <i className="fa fa-users text-[20px] text-brand-blueDeep"/>
                </div>
                <div className="text-[13px] font-semibold text-brand-text">No users found</div>
              </div>
            ) : (
              <table className="w-full border-collapse" style={{ minWidth: 700 }}>
                <thead>
                  <tr className="sticky top-0 z-10 bg-brand-shell border-b border-[rgba(102,126,234,.08)]">
                    {['User','Role','Region','Status','Last Login','Actions'].map(h => (
                      <th key={h} className="px-4 py-[10px] text-[10px] font-semibold text-brand-textFaint uppercase tracking-[0.8px] text-left whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => {
                    const isMe = u.user_id === me?.user_id;
                    const canReset = !isMe && (isSuperAdmin()
                      ? true
                      : u.role === 'REGIONAL_USER');
                    const canSuspend = !isMe && (isSuperAdmin()
                      ? true
                      : u.role === 'REGIONAL_USER');

                    return (
                      <tr key={u.user_id}
                        className="border-b border-brand-shell hover:bg-[rgba(102,126,234,.02)] transition-colors"
                        style={{ opacity: u.is_active ? 1 : 0.55 }}>

                        {/* User */}
                        <td className="px-4 py-[10px]">
                          <div className="flex items-center gap-[10px]">
                            <div className="w-[32px] h-[32px] rounded-[10px] flex items-center justify-center text-[11px] font-extrabold text-white flex-shrink-0"
                              style={{ background: GRADIENT }}>
                              {(u.full_name ?? u.username).slice(0,2).toUpperCase()}
                            </div>
                            <div>
                              <div className="text-[11px] font-semibold text-brand-text flex items-center gap-1">
                                {u.full_name ?? u.username}
                                {isMe && <span className="text-[9px] font-normal text-brand-textFaint">(you)</span>}
                                {u.must_change_password && (
                                  <span className="text-[9px] text-[#D69A1F] font-bold"><i className="fa fa-exclamation-triangle"/> pwd reset pending</span>
                                )}
                              </div>
                              <div className="text-[10px] text-brand-textFaint">@{u.username}</div>
                            </div>
                          </div>
                        </td>

                        {/* Role */}
                        <td className="px-4 py-[10px]"><RolePill role={u.role}/></td>

                        {/* Region */}
                        <td className="px-4 py-[10px]">
                          <span className="text-[11px] text-brand-textDim">{u.region_desc ?? '—'}</span>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-[10px]">
                          <span className={`text-[10px] font-semibold ${u.is_active ? 'text-[#2FA86A]' : 'text-brand-textFaint'}`}>
                            <i className={`fa fa-circle text-[7px] mr-1`}/>
                            {u.is_active ? 'Active' : 'Suspended'}
                          </span>
                        </td>

                        {/* Last login */}
                        <td className="px-4 py-[10px]">
                          <span className="text-[11px] text-brand-textDim">{fmtDate(u.last_login_at)}</span>
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-[10px]">
                          <div className="flex items-center gap-[6px]">
                            {canReset && (
                              <button
                                onClick={() => handleForceReset(u)}
                                disabled={actionBusy[`r${u.user_id}`]}
                                title="Force password reset"
                                className="h-[28px] px-[8px] rounded-[8px] text-[10px] font-semibold border border-brand-border text-brand-textDim hover:border-[#D69A1F] hover:text-[#D69A1F] transition-colors flex items-center gap-[5px] disabled:opacity-40"
                              >
                                {actionBusy[`r${u.user_id}`]
                                  ? <i className="fa fa-spinner fa-spin text-[9px]"/>
                                  : <i className="fa fa-key text-[9px]"/>}
                                Reset
                              </button>
                            )}
                            {canSuspend && (
                              <button
                                onClick={() => handleToggleSuspend(u)}
                                disabled={actionBusy[`s${u.user_id}`]}
                                title={u.is_active ? 'Suspend user' : 'Reactivate user'}
                                className={`h-[28px] px-[8px] rounded-[8px] text-[10px] font-semibold border transition-colors flex items-center gap-[5px] disabled:opacity-40 ${
                                  u.is_active
                                    ? 'border-brand-border text-brand-textDim hover:border-brand-bad hover:text-brand-bad'
                                    : 'border-[rgba(47,168,106,.3)] text-[#2FA86A] hover:border-[#2FA86A]'
                                }`}
                              >
                                {actionBusy[`s${u.user_id}`]
                                  ? <i className="fa fa-spinner fa-spin text-[9px]"/>
                                  : <i className={`fa ${u.is_active ? 'fa-ban' : 'fa-check-circle'} text-[9px]`}/>}
                                {u.is_active ? 'Suspend' : 'Reactivate'}
                              </button>
                            )}
                            {!canReset && !canSuspend && (
                              <span className="text-[10px] text-brand-textFaint">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      {approving && (
        <ApproveModal
          request={approving}
          onClose={() => setApproving(null)}
          onApproved={loadRequests}
        />
      )}
      {resetResult && (
        <ResetResultModal
          result={resetResult}
          onClose={() => setResetResult(null)}
        />
      )}
    </div>
  );
}
