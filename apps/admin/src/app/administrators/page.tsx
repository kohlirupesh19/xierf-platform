'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ROLE_NAMES, type RoleName } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

interface AdminUserItem {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  roles: string[];
}

export default function AdministratorsPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState<RoleName>('EDITOR');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ data: AdminUserItem[] }>('/admin/users');
      setUsers(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load administrators');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/admin/users', {
        method: 'POST',
        body: JSON.stringify({ email, fullName, password, roles: [selectedRole] }),
      });
      setSuccess(`Administrator account created for ${email}.`);
      setEmail('');
      setFullName('');
      setPassword('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Creation failed');
    }
  }

  async function toggleActive(u: AdminUserItem) {
    setError(null);
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      setSuccess(`Updated account status for ${u.email}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Update failed');
    }
  }

  return (
    <DashboardShell
      title="Administrator Accounts"
      breadcrumb="Security & RBAC"
      actions={
        <button type="button" onClick={() => setFormOpen((v) => !v)} className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
          <Plus className="h-4 w-4" /> New Administrator
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {formOpen && (
        <form onSubmit={handleCreate} className="mb-6 rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">Create Administrator Account</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Full Name *</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Email *</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Initial Password (min 12 chars, mixed + symbol) *</label>
              <input required type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Role *</label>
              <select value={selectedRole} onChange={(e) => setSelectedRole(e.target.value as RoleName)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm">
                {Object.values(ROLE_NAMES).map((r) => (
                  <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">Cancel</button>
            <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Create Account</button>
          </div>
        </form>
      )}

      <div className="table-wrapper rounded border border-border-hairline bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border-hairline bg-surface text-xs uppercase text-ink-muted">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Roles</th>
              <th className="px-4 py-3 font-semibold">2FA</th>
              <th className="px-4 py-3 font-semibold">Last Login</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3 font-semibold text-navy-900">{u.fullName}</td>
                <td className="px-4 py-3 text-xs">{u.email}</td>
                <td className="px-4 py-3 text-xs font-mono">{u.roles.join(', ')}</td>
                <td className="px-4 py-3 text-xs">{u.twoFactorEnabled ? 'Enabled' : 'Off'}</td>
                <td className="px-4 py-3 text-xs text-ink-muted">{formatDateTime(u.lastLoginAt)}</td>
                <td className="px-4 py-3"><StatusBadge status={u.isActive ? 'ACTIVE' : 'ARCHIVED'} /></td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void toggleActive(u)}
                    className="rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                  >
                    {u.isActive ? 'Deactivate' : 'Reactivate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
