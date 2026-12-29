'use client';

import { useState } from 'react';
import { FileUp } from 'lucide-react';
import { ApiError, uploadManuscriptPdf } from '@/lib/api';

const MAX_PDF_BYTES = 25 * 1024 * 1024;

export interface UploadedManuscript {
  id: string;
  originalName: string;
}

interface ManuscriptPdfFieldProps {
  value: UploadedManuscript | null;
  onChange: (file: UploadedManuscript | null) => void;
  label: string;
}

/** Uploads a manuscript PDF to private storage and hands back its id for the submission. */
export function ManuscriptPdfField({ value, onChange, label }: ManuscriptPdfFieldProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    if (file.size > MAX_PDF_BYTES) {
      setError('This file is larger than 25 MB.');
      return;
    }
    setUploading(true);
    try {
      onChange(await uploadManuscriptPdf(file));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The PDF could not be uploaded. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div>
      <span className="block text-xs font-semibold">{label}</span>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-900 focus-within:ring-2 focus-within:ring-navy-900 hover:bg-slate-50">
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{uploading ? 'Uploading…' : value ? 'Replace PDF' : 'Choose PDF'}</span>
          <input type="file" accept="application/pdf" disabled={uploading} className="sr-only" onChange={(e) => void handleFile(e)} />
        </label>
        <span className="text-xs text-ink-muted">{value ? value.originalName : 'PDF, up to 25 MB. Only the editorial team can open it.'}</span>
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
