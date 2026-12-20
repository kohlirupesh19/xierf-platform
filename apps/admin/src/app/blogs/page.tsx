'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, formatDateOnly, WEBSITE_URL } from '@/lib/api';

interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  contentHtml: string;
  authorName: string | null;
  category: string | null;
  coverImageUrl: string | null;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
}

export default function BlogsAdminPage() {
  const [items, setItems] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BlogPost | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [category, setCategory] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [isPublished, setIsPublished] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ data: BlogPost[] }>('/admin/blogs');
      setItems(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load blog posts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setTitle('');
    setSlug('');
    setExcerpt('');
    setContentHtml('');
    setAuthorName('');
    setCategory('');
    setCoverImageUrl('');
    setIsPublished(true);
    setError(null);
    setSuccess(null);
    setFormOpen(true);
  }

  function openEdit(post: BlogPost) {
    setEditing(post);
    setTitle(post.title);
    setSlug(post.slug);
    setExcerpt(post.excerpt || '');
    setContentHtml(post.contentHtml);
    setAuthorName(post.authorName || '');
    setCategory(post.category || '');
    setCoverImageUrl(post.coverImageUrl || '');
    setIsPublished(post.isPublished);
    setError(null);
    setSuccess(null);
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    const payload = {
      title,
      slug: slug.trim() || null,
      excerpt: excerpt.trim() || null,
      contentHtml,
      authorName: authorName.trim() || null,
      category: category.trim() || null,
      coverImageUrl: coverImageUrl.trim() || null,
      isPublished,
    };
    try {
      if (editing) {
        await apiRequest(`/admin/blogs/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setSuccess('Blog post updated and synced to the website.');
      } else {
        await apiRequest('/admin/blogs', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setSuccess('Blog post created and synced to the website.');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save blog post.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/blogs/${deleteTarget.id}`, { method: 'DELETE' });
      setSuccess(`Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete blog post.');
      setDeleteTarget(null);
    }
  }

  return (
    <DashboardShell
      title="Blogs"
      breadcrumb="XIERF Publisher"
      actions={
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <Plus className="h-4 w-4" /> New Blog Post
        </button>
      }
    >
      <div className="space-y-5">
        {error && (
          <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {success && (
          <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {success}
          </div>
        )}

        {formOpen && (
          <form onSubmit={handleSave} className="space-y-4 rounded border border-border-hairline bg-white p-6">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <h2 className="text-base font-bold text-navy-900">
                {editing ? 'Edit Blog Post' : 'Create Blog Post'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-xs font-medium text-ink-muted hover:text-navy-900"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-900">Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Launching the XIERF Academic Publishing Platform"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900">
                  Slug (optional — auto-generated from title)
                </label>
                <input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="launching-xierf-platform"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900">Category</label>
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="e.g., Publishing, Research, Announcement"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900">Author Name</label>
                <input
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="e.g., XIERF Editorial Team"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-900">Cover Image URL (optional)</label>
                <input
                  type="url"
                  value={coverImageUrl}
                  onChange={(e) => setCoverImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-900">Short Excerpt</label>
                <textarea
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Brief summary displayed on the Blogs listing page…"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-900">
                  Content (HTML or plain paragraphs) *
                </label>
                <textarea
                  required
                  rows={10}
                  value={contentHtml}
                  onChange={(e) => setContentHtml(e.target.value)}
                  placeholder="<p>Write your blog article here…</p>"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-hairline pt-4">
              <label className="flex items-center gap-2 text-sm font-medium text-navy-900">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                />
                Publish immediately on public website (/blogs)
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-navy-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded bg-navy-900 px-5 py-2 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
                >
                  {saving ? 'Saving…' : editing ? 'Update Blog Post' : 'Create Blog Post'}
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="overflow-hidden rounded border border-border-hairline bg-white">
          {loading ? (
            <p className="p-8 text-center text-sm text-ink-muted">Loading blog posts…</p>
          ) : items.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-navy-900">No blog posts yet.</p>
              <p className="mt-1 text-xs text-ink-muted">
                Click &ldquo;New Blog Post&rdquo; to publish articles on the main website under /blogs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-border-hairline bg-surface text-xs uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Title</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Author</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {items.map((post) => (
                    <tr key={post.id} className="hover:bg-surface/50">
                      <td className="px-4 py-3 font-medium text-navy-900">
                        <div>{post.title}</div>
                        <div className="font-mono text-[11px] text-ink-muted">/blogs/{post.slug}</div>
                      </td>
                      <td className="px-4 py-3 text-ink-muted">{post.category || '—'}</td>
                      <td className="px-4 py-3 text-ink-muted">{post.authorName || '—'}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={post.isPublished ? 'PUBLISHED' : 'DRAFT'} />
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-muted">
                        {formatDateOnly(post.publishedAt || post.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {post.isPublished && (
                            <a
                              href={`${WEBSITE_URL}/blogs/${post.slug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="View on website"
                              className="rounded border border-border-hairline p-1.5 text-ink-muted hover:text-navy-900"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(post)}
                            title="Edit"
                            className="rounded border border-border-hairline p-1.5 text-navy-900 hover:bg-surface"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(post)}
                            title="Delete"
                            className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Blog Post"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title || ''}"?`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardShell>
  );
}
