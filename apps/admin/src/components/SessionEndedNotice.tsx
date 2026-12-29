'use client';

import { useEffect, useState } from 'react';
import { getSessionEndMessage } from '@/lib/session-end';

/** Explains on a sign-in screen why the user is suddenly looking at it. */
export function SessionEndedNotice() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => setMessage(getSessionEndMessage(window.location.search)), []);
  if (!message) return null;
  return (
    <div role="status" className="mt-5 rounded border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
      {message}
    </div>
  );
}
