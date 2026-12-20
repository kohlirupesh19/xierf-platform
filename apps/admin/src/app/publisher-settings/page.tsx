'use client';

import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError } from '@/lib/api';

export default function PublisherSettingsPage() {
  const [form, setForm] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<Record<string, any>>('/admin/publisher')
      .then(setForm)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const fields = [
        'name', 'shortName', 'tagline', 'description', 'address', 'generalEmail',
        'technicalEmail', 'phone', 'websiteUrl', 'footerDescription', 'defaultLanguage',
        'defaultTimezone', 'seoDefaultTitle', 'seoDefaultDescription',
      ];
      const payload: Record<string, unknown> = {};
      for (const f of fields) {
        if (f in form) payload[f] = form[f] === '' ? null : form[f];
      }
      await apiRequest('/admin/publisher', { method: 'PATCH', body: JSON.stringify(payload) });
      setSuccess('Publisher settings saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell title="Publisher Settings" breadcrumb="Platform Configuration">
      {loading ? (
        <p className="text-sm text-ink-muted">Loading publisher settings…</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {error && <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
          {success && <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}
          <section className="grid grid-cols-1 gap-4 rounded border border-border-hairline bg-white p-5 sm:grid-cols-2">
            <div><label className="block text-xs font-semibold">Publisher Name</label><input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-semibold">Short Name</label><input value={form.shortName || ''} onChange={(e) => setForm({ ...form, shortName: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div className="sm:col-span-2"><label className="block text-xs font-semibold">Tagline</label><input value={form.tagline || ''} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div className="sm:col-span-2"><label className="block text-xs font-semibold">Description</label><textarea rows={3} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-semibold">General Email</label><input type="email" value={form.generalEmail || ''} onChange={(e) => setForm({ ...form, generalEmail: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs font-semibold">Technical Email</label><input type="email" value={form.technicalEmail || ''} onChange={(e) => setForm({ ...form, technicalEmail: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div className="sm:col-span-2"><label className="block text-xs font-semibold">Address (optional)</label><textarea rows={2} value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" /></div>
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded bg-navy-900 px-5 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
                <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Publisher Settings'}
              </button>
            </div>
          </section>
        </form>
      )}
    </DashboardShell>
  );
}
