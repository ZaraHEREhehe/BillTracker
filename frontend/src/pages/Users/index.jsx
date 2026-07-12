/**
 * User Management page — /users
 *
 * Single-page layout:
 *   Top section  — All Users table
 *   Bottom section — Access Requests (PENDING / APPROVED / REJECTED)
 *
 * Accessible to: SUPER_ADMIN (full), ADMIN (Regional Users only).
 */
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import {
  getAccessRequests,
  approveAccessRequest,
  rejectAccessRequest,
  listUsers,
  forceResetPassword,
  suspendUser,
  reactivateUser,
} from '../../api/users';
import useColumnOrder from '../../components/table/useColumnOrder';
import DraggableTableHead, { orderColumns } from '../../components/table/DraggableTableHead';
import Pagination, { DEFAULT_PAGE_SIZE } from '../../components/table/Pagination';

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
    <span className="inline-flex items-center gap-1 text-[9px] font-bold px-[7px] py-[3px] rounded-full uppercase tracking-[0.5px]"
      style={{ background: cfg.bg, color: cfg.color }}>
      {cfg.label}
    </span>
  );
}

function StatusPill({ status }) {
  const cfg = STATUS_COLORS[status] ?? { bg: 'rgba(150,150,150,.1)', color: '#888' };
  return (
    <span className="inline-flex items-center text-[9px] font-bold px-[7px] py-[3px] rounded-full uppercase tracking-[0.5px]"
      style={{ background: cfg.bg, color: cfg.color }}>
      {status}
    </span>
  );
}

// ─── Approve modal ─────────────────────────────────────────────────────────

function ApproveModal({ request, onClose, onApproved }) {
  const [username,  setUsername]  = useState(request.requested_username || '');
  const [regionId,  setRegionId]  = useState(String(request.requested_region_id || ''));
  const [regions,   setRegions]   = useState([]);
  const [busy,      setBusy]      = useState(false);
  const [error,     setError]     = useState('');
  const [approved,  setApproved]  = useState(false);

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_BASE_URL}/areas/regions`)
      .then(r => r.ok ? r.json() : [])
      .then(setRegions)
      .catch(() => {});
  }, []);

  async function handleApprove() {
    if (!username.trim()) { setError('Username is required.'); return; }
    if (!regionId) { setError('Region is required.'); return; }
    setBusy(true);
    setError('');
    try {
      await approveAccessRequest(request.request_id, {
        username: username.trim(),
        region_id: Number(regionId),
      });
      setApproved(true);
    } catch (e) {
      const msg = e.message === 'Failed to fetch'
        ? 'Could not reach the server. Check your connection and try again.'
        : e.message;
      setError(msg);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 60, background: 'rgba(10,10,30,.45)', backdropFilter: 'blur(2px)' }}
      onClick={approved ? () => { onApproved(); onClose(); } : onClose}>
      <div className="w-full max-w-[440px] bg-brand-card rounded-[22px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)]"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-5 pt-5 pb-4 border-b border-brand-shell">
          <div className="w-[36px] h-[36px] rounded-[11px] flex items-center justify-center text-white flex-shrink-0"
            style={{ background: 'linear-gradient(135deg,#2FA86A,#16a34a)', boxShadow: '0 4px 12px rgba(47,168,106,.3)' }}>
            <i className="fa fa-user-check text-[13px]"/>
          </div>
          <div>
            <div className="text-[12px] font-extrabold text-brand-text">Approve Request</div>
            <div className="text-[9px] text-brand-textFaint">{request.full_name} · <RolePill role={request.requested_role}/></div>
          </div>
          <button onClick={onClose} className="ml-auto w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors">
            <i className="fa fa-times text-[10px]"/>
          </button>
        </div>

        <div className="px-5 py-5">
          {approved ? (
            <div className="flex flex-col gap-4 items-center text-center py-2">
              <div className="w-[52px] h-[52px] rounded-full bg-[rgba(47,168,106,.1)] flex items-center justify-center">
                <i className="fa fa-check text-[19px] text-[#2FA86A]"/>
              </div>
              <div>
                <div className="text-[12px] font-bold text-brand-text">Account Created!</div>
                <div className="text-[10px] text-brand-textFaint mt-1">
                  The user can now log in with the password they set during sign-up.
                </div>
              </div>
              <div className="w-full bg-brand-shell rounded-[12px] px-4 py-3 text-[10px] flex justify-between">
                <span className="text-brand-textFaint">Username</span>
                <span className="font-mono font-bold text-brand-text">{username}</span>
              </div>
              <button onClick={() => { onApproved(); onClose(); }}
                className="w-full h-[38px] rounded-[11px] text-[10px] font-bold text-white"
                style={{ background: GRADIENT }}>Done</button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {error && (
                <div className="bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[8px] text-[10px] flex items-start gap-2">
                  <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}
              <div className="bg-brand-shell rounded-[12px] p-3 text-[10px] space-y-1">
                <div className="flex gap-2"><span className="text-brand-textFaint w-[60px]">Name</span><span className="text-brand-text font-medium">{request.full_name}</span></div>
                <div className="flex gap-2"><span className="text-brand-textFaint w-[60px]">Email</span><span className="text-brand-text">{request.email}</span></div>
              </div>
              <div>
                <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Username <span className="text-brand-bad">*</span>
                </label>
                <input type="text" value={username}
                  onChange={e => { setUsername(e.target.value); setError(''); }}
                  placeholder="e.g. ahmed.khan"
                  className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[11px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint"/>
              </div>
              <div>
                <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  Region <span className="text-brand-bad">*</span>
                </label>
                <div className="relative">
                  <select value={regionId} onChange={e => { setRegionId(e.target.value); setError(''); }} disabled={busy}
                    className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[11px] text-brand-text outline-none appearance-none pr-8 cursor-pointer transition-[border-color] focus:border-brand-blueDeep disabled:opacity-50">
                    <option value="" disabled>Select region…</option>
                    {regions.map(r => <option key={r.region_id} value={r.region_id}>{r.region_desc}</option>)}
                  </select>
                  <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-brand-textFaint">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <button onClick={onClose} disabled={busy}
                  className="flex-1 h-[38px] rounded-[11px] border-[1.5px] border-brand-border text-[10px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50">
                  Cancel
                </button>
                <button onClick={handleApprove} disabled={busy || !username.trim() || !regionId}
                  className="flex-1 h-[38px] rounded-[11px] text-[10px] font-bold text-white disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: 'linear-gradient(135deg,#2FA86A,#16a34a)' }}>
                  {busy && <i className="fa fa-spinner fa-spin text-[9px]"/>}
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

// ─── Force reset modal ─────────────────────────────────────────────────────

function ForceResetModal({ user, onClose, onDone }) {
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function handleSubmit() {
    if (!newPassword.trim()) { setError('Password cannot be empty.'); return; }
    setBusy(true);
    setError('');
    try {
      await forceResetPassword(user.user_id, newPassword);
      setDone(true);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 60, background: 'rgba(10,10,30,.45)', backdropFilter: 'blur(2px)' }}
      onClick={done ? onClose : undefined}>
      <div className="w-full max-w-[400px] bg-brand-card rounded-[22px] overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,.22)]"
        onClick={e => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-4 border-b border-brand-shell flex items-center justify-between">
          <div className="text-[12px] font-extrabold text-brand-text">{done ? 'Password Reset' : 'Reset Password'}</div>
          <button onClick={onClose} className="w-[26px] h-[26px] rounded-[7px] flex items-center justify-center text-brand-textFaint hover:bg-brand-shell hover:text-brand-text transition-colors">
            <i className="fa fa-times text-[10px]"/>
          </button>
        </div>
        <div className="px-5 py-5 flex flex-col gap-4">
          {done ? (
            <>
              <div className="flex flex-col items-center gap-3 py-2 text-center">
                <div className="w-[48px] h-[48px] rounded-full bg-[rgba(47,168,106,.1)] flex items-center justify-center">
                  <i className="fa fa-check text-[19px] text-[#2FA86A]"/>
                </div>
                <div>
                  <div className="text-[12px] font-bold text-brand-text">Password Updated</div>
                  <div className="text-[10px] text-brand-textFaint mt-1">
                    Share the password with <strong>{user.username}</strong> securely. They must change it on next login.
                  </div>
                </div>
              </div>
              <button onClick={onClose} className="w-full h-[38px] rounded-[11px] text-[10px] font-bold text-white" style={{ background: GRADIENT }}>Done</button>
            </>
          ) : (
            <>
              <div className="text-[10px] text-brand-textFaint">
                Set a one-time password for <strong className="text-brand-text">{user.username}</strong>. Share it with the user — they must change it on next login.
              </div>
              {error && (
                <div className="bg-brand-bad/10 border border-brand-bad/20 text-brand-bad rounded-[10px] px-3 py-[8px] text-[10px] flex items-start gap-2">
                  <i className="fa fa-exclamation-circle mt-[1px] flex-shrink-0"/>
                  <span>{error}</span>
                </div>
              )}
              <div>
                <label className="block text-[9px] font-semibold text-brand-textFaint uppercase tracking-[0.7px] mb-[6px]">
                  New Password <span className="text-brand-bad">*</span>
                </label>
                <input type="text" value={newPassword}
                  onChange={e => { setNewPassword(e.target.value); setError(''); }}
                  placeholder="Enter password to set"
                  disabled={busy}
                  className="w-full bg-brand-shell border-[1.5px] border-brand-border rounded-[10px] px-3 py-[8px] text-[11px] text-brand-text outline-none transition-[border-color] focus:border-brand-blueDeep placeholder:text-brand-textFaint font-mono disabled:opacity-50"/>
              </div>
              <div className="flex gap-2 pt-1">
                <button onClick={onClose} disabled={busy}
                  className="flex-1 h-[38px] rounded-[11px] border-[1.5px] border-brand-border text-[10px] font-semibold text-brand-textDim hover:border-brand-blueDeep hover:text-brand-blueDeep transition-colors disabled:opacity-50">
                  Cancel
                </button>
                <button onClick={handleSubmit} disabled={busy || !newPassword.trim()}
                  className="flex-1 h-[38px] rounded-[11px] text-[10px] font-bold text-white disabled:opacity-50 flex items-center justify-center gap-2"
                  style={{ background: GRADIENT }}>
                  {busy && <i className="fa fa-spinner fa-spin text-[9px]"/>}
                  {busy ? 'Saving…' : 'Set Password'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ─── Main page ──────────────────────────────────────────────────────────────

export default function UsersPage() {
  const { user: me, isSuperAdmin } = useAuth();

  const [users,        setUsers]        = useState([]);
  const [requests,     setRequests]     = useState([]);
  const [reqFilter,    setReqFilter]    = useState('PENDING');
  const [loading,      setLoading]      = useState(false);
  const [reqLoading,   setReqLoading]   = useState(false);
  const [error,        setError]        = useState('');

  const [approving,     setApproving]     = useState(null);
  const [resettingUser, setResettingUser] = useState(null);
  const [actionBusy,    setActionBusy]    = useState({});

  // ── Client-side pagination (listUsers/getAccessRequests return full lists) ──
  const [usersOffset,    setUsersOffset]    = useState(0);
  const [requestsOffset, setRequestsOffset] = useState(0);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try { setUsers(await listUsers()); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  const loadRequests = useCallback(async () => {
    setReqLoading(true);
    try { setRequests(await getAccessRequests(reqFilter)); }
    catch (e) { setError(e.message); }
    finally { setReqLoading(false); }
  }, [reqFilter]);

  useEffect(() => { loadUsers(); }, [loadUsers]);
  useEffect(() => { setRequestsOffset(0); loadRequests(); }, [loadRequests]);

  async function handleReject(req) {
    setActionBusy(b => ({ ...b, [req.request_id]: true }));
    try { await rejectAccessRequest(req.request_id); loadRequests(); }
    catch (e) { setError(e.message); }
    finally { setActionBusy(b => ({ ...b, [req.request_id]: false })); }
  }

  function handleForceReset(u) { setResettingUser(u); }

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

  // ── Column definitions (drag-reorderable; header + body both driven by this) ──
  const USER_COLUMNS = [
    {
      id: 'user', label: 'User', sortable: false,
      render: u => (
        <div className="flex items-center gap-[10px]">
          <div className="w-[32px] h-[32px] rounded-[10px] flex items-center justify-center text-[10px] font-extrabold text-white flex-shrink-0"
            style={{ background: GRADIENT }}>
            {(u.full_name ?? u.username).slice(0,2).toUpperCase()}
          </div>
          <div>
            <div className="text-[10px] font-semibold text-brand-text flex items-center gap-1">
              {u.full_name ?? u.username}
              {u.user_id === me?.user_id && <span className="text-[9px] font-normal text-brand-textFaint">(you)</span>}
              {u.must_change_password && (
                <span className="text-[9px] text-[#D69A1F] font-bold"><i className="fa fa-exclamation-triangle"/> pwd reset pending</span>
              )}
            </div>
            <div className="text-[9px] text-brand-textFaint">@{u.username}</div>
          </div>
        </div>
      ),
    },
    { id: 'role', label: 'Role', sortable: false, render: u => <RolePill role={u.role}/> },
    { id: 'region', label: 'Region', sortable: false, render: u => <span className="text-[10px] text-brand-textDim">{u.region_desc ?? '—'}</span> },
    {
      id: 'status', label: 'Status', sortable: false,
      render: u => (
        <span className={`text-[9px] font-semibold ${u.is_active ? 'text-[#2FA86A]' : 'text-brand-textFaint'}`}>
          <i className="fa fa-circle text-[7px] mr-1"/>
          {u.is_active ? 'Active' : 'Suspended'}
        </span>
      ),
    },
    { id: 'last_login', label: 'Last Login', sortable: false, render: u => <span className="text-[10px] text-brand-textDim">{fmtDate(u.last_login_at)}</span> },
    {
      id: 'actions', label: 'Actions', sortable: false,
      render: u => {
        const isMe = u.user_id === me?.user_id;
        const canReset   = !isMe && (isSuperAdmin() ? true : u.role === 'REGIONAL_USER');
        const canSuspend = !isMe && (isSuperAdmin() ? true : u.role === 'REGIONAL_USER');
        return (
          <div className="flex items-center gap-[6px]">
            {canReset && (
              <button onClick={() => handleForceReset(u)} disabled={actionBusy[`r${u.user_id}`]}
                className="h-[28px] px-[8px] rounded-[8px] text-[9px] font-semibold border border-brand-border text-brand-textDim hover:border-[#D69A1F] hover:text-[#D69A1F] transition-colors flex items-center gap-[5px] disabled:opacity-40">
                {actionBusy[`r${u.user_id}`] ? <i className="fa fa-spinner fa-spin text-[9px]"/> : <i className="fa fa-key text-[9px]"/>}
                Reset
              </button>
            )}
            {canSuspend && (
              <button onClick={() => handleToggleSuspend(u)} disabled={actionBusy[`s${u.user_id}`]}
                className={`h-[28px] px-[8px] rounded-[8px] text-[9px] font-semibold border transition-colors flex items-center gap-[5px] disabled:opacity-40 ${
                  u.is_active
                    ? 'border-brand-border text-brand-textDim hover:border-brand-bad hover:text-brand-bad'
                    : 'border-[rgba(47,168,106,.3)] text-[#2FA86A] hover:border-[#2FA86A]'
                }`}>
                {actionBusy[`s${u.user_id}`] ? <i className="fa fa-spinner fa-spin text-[9px]"/> : <i className={`fa ${u.is_active ? 'fa-ban' : 'fa-check-circle'} text-[9px]`}/>}
                {u.is_active ? 'Suspend' : 'Reactivate'}
              </button>
            )}
            {!canReset && !canSuspend && <span className="text-[9px] text-brand-textFaint">—</span>}
          </div>
        );
      },
    },
  ];
  const [usersColumnOrder, moveUsersColumn, resetUsersColumnOrder] = useColumnOrder('users-table-columns', USER_COLUMNS.map(c => c.id));
  const orderedUserColumns = orderColumns(usersColumnOrder, USER_COLUMNS);
  const pagedUsers = users.slice(usersOffset, usersOffset + DEFAULT_PAGE_SIZE);
  const pagedRequests = requests.slice(requestsOffset, requestsOffset + DEFAULT_PAGE_SIZE);

  return (
    <main className="flex flex-col" style={{ padding: '20px 22px 18px' }}>

        {error && (
          <div className="bg-brand-bad/10 border border-brand-bad/25 text-brand-bad rounded-xl px-4 py-2 text-[10px] mb-3 flex items-center gap-2">
            <i className="fa fa-exclamation-circle"/>
            <span>{error}</span>
            <button className="underline ml-1" onClick={() => setError('')}>Dismiss</button>
          </div>
        )}

        {/* Page header (page-specific — lives in content, not the global header) */}
        <div className="mb-[16px]">
          <div className="text-[20px] font-extrabold text-brand-text tracking-[-0.4px]">User Management</div>
        </div>

        <div className="flex flex-col gap-6">

          {/* ── All Users section ─────────────────────────────────────────── */}
          <section>
            <div className="flex items-center gap-3 mb-3">
              <div className="text-[12px] font-extrabold text-brand-text">All Users</div>
              {!loading && (
                <span className="text-[9px] font-bold text-white px-[8px] py-[2px] rounded-full" style={{ background: GRADIENT }}>
                  {users.length}
                </span>
              )}
              <div className="flex-1 h-px bg-brand-border"/>
              <button
                onClick={resetUsersColumnOrder}
                className="flex items-center gap-[5px] text-[9px] text-brand-textFaint hover:text-brand-blueDeep transition-colors flex-shrink-0"
                title="Restore default column order"
              >
                <i className="fa fa-undo text-[8px]"/>Reset columns
              </button>
            </div>

            <div className="bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] overflow-hidden">
              {loading ? (
                <div className="flex items-center justify-center py-12 text-[10px] text-brand-textFaint">
                  <i className="fa fa-circle-notch fa-spin mr-2"/>Loading…
                </div>
              ) : users.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3">
                  <i className="fa fa-users text-[23px] text-brand-textFaint"/>
                  <div className="text-[12px] font-semibold text-brand-text">No users found</div>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse" style={{ minWidth: 700 }}>
                      <DraggableTableHead
                        columns={USER_COLUMNS}
                        order={usersColumnOrder}
                        onReorder={moveUsersColumn}
                      />
                      <tbody>
                        {pagedUsers.map(u => (
                          <tr key={u.user_id}
                            className="border-b border-brand-shell hover:bg-[rgba(102,126,234,.02)] transition-colors"
                            style={{ opacity: u.is_active ? 1 : 0.55 }}>
                            {orderedUserColumns.map(col => (
                              <td key={col.id} className="px-4 py-[10px]">{col.render(u)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    total={users.length}
                    limit={DEFAULT_PAGE_SIZE}
                    offset={usersOffset}
                    onChange={setUsersOffset}
                  />
                </>
              )}
            </div>
          </section>

          {/* ── Access Requests section ────────────────────────────────────── */}
          <section className="pb-4">
            <div className="flex items-center gap-3 mb-3">
              <div className="text-[12px] font-extrabold text-brand-text">Access Requests</div>
              <div className="flex gap-1">
                {['PENDING','APPROVED','REJECTED'].map(s => (
                  <button key={s} onClick={() => setReqFilter(s)}
                    className="h-[26px] px-[10px] rounded-[8px] text-[9px] font-semibold transition-all border-[1.5px]"
                    style={reqFilter === s
                      ? { background: GRADIENT, color: '#fff', borderColor: 'transparent' }
                      : { color: 'var(--color-brand-textDim)', borderColor: 'var(--color-brand-border)', background: 'var(--color-brand-card)' }}>
                    {s[0] + s.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
              <div className="flex-1 h-px bg-brand-border"/>
            </div>

            <div className="bg-brand-card rounded-[18px] border border-[rgba(102,126,234,.07)] shadow-[0_2px_8px_rgba(26,26,46,.05)] overflow-hidden">
              {reqLoading ? (
                <div className="flex items-center justify-center py-12 text-[10px] text-brand-textFaint">
                  <i className="fa fa-circle-notch fa-spin mr-2"/>Loading…
                </div>
              ) : requests.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3">
                  <i className="fa fa-inbox text-[23px] text-brand-textFaint"/>
                  <div className="text-[12px] font-semibold text-brand-text">No {reqFilter.toLowerCase()} requests</div>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-brand-shell">
                    {pagedRequests.map(req => (
                      <div key={req.request_id} className="flex items-center gap-4 px-5 py-4 hover:bg-[rgba(102,126,234,.015)] transition-colors">
                        <div className="w-[38px] h-[38px] rounded-[12px] flex items-center justify-center text-[12px] font-extrabold text-white flex-shrink-0"
                          style={{ background: GRADIENT }}>
                          {req.full_name.slice(0,2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-semibold text-brand-text">{req.full_name}</span>
                            <RolePill role={req.requested_role}/>
                            {req.status !== 'PENDING' && <StatusPill status={req.status}/>}
                          </div>
                          <div className="text-[9px] text-brand-textFaint mt-[2px] flex items-center gap-3 flex-wrap">
                            <span><i className="fa fa-envelope mr-1"/>{req.email}</span>
                            {req.requested_region_name && <span><i className="fa fa-map-marker-alt mr-1"/>{req.requested_region_name}</span>}
                            <span><i className="fa fa-clock mr-1"/>{fmtDate(req.created_at)}</span>
                            {req.requested_username && <span><i className="fa fa-user mr-1"/>@{req.requested_username}</span>}
                          </div>
                          {req.notes && <div className="text-[9px] text-brand-textFaint mt-1 italic">"{req.notes}"</div>}
                        </div>
                        {req.status === 'PENDING' && (
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <button onClick={() => setApproving(req)} disabled={actionBusy[req.request_id]}
                              className="h-[30px] px-[10px] rounded-[8px] text-[9px] font-bold text-white disabled:opacity-50 flex items-center gap-1"
                              style={{ background: 'linear-gradient(135deg,#2FA86A,#16a34a)', boxShadow: '0 2px 8px rgba(47,168,106,.25)' }}>
                              <i className="fa fa-check text-[9px]"/>Approve
                            </button>
                            <button onClick={() => handleReject(req)} disabled={actionBusy[req.request_id]}
                              className="h-[30px] px-[10px] rounded-[8px] text-[9px] font-semibold border-[1.5px] border-brand-border text-brand-textDim hover:border-brand-bad hover:text-brand-bad transition-colors disabled:opacity-50">
                              <i className="fa fa-times text-[9px] mr-1"/>Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <Pagination
                    total={requests.length}
                    limit={DEFAULT_PAGE_SIZE}
                    offset={requestsOffset}
                    onChange={setRequestsOffset}
                  />
                </>
              )}
            </div>
          </section>
        </div>

      {approving && (
        <ApproveModal request={approving} onClose={() => setApproving(null)} onApproved={loadRequests}/>
      )}
      {resettingUser && (
        <ForceResetModal user={resettingUser} onClose={() => setResettingUser(null)} onDone={loadUsers}/>
      )}
    </main>
  );
}
