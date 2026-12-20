export function buildPublicMediaUrl(apiBaseUrl: string, mediaFileId: string | null | undefined): string | null {
  if (!mediaFileId) return null;
  const base = apiBaseUrl.replace(/\/$/, '');
  return `${base}/api/public/media/${mediaFileId}`;
}

export function buildAdminMediaUrl(apiBaseUrl: string, mediaFileId: string | null | undefined): string | null {
  if (!mediaFileId) return null;
  const base = apiBaseUrl.replace(/\/$/, '');
  return `${base}/api/admin/media/${mediaFileId}/download`;
}
