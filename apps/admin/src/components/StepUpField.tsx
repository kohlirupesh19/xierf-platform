'use client';

import { useId } from 'react';

export type StepUpMethod = 'password' | 'totp';

/** Accounts without a password prove themselves with their authenticator app instead. */
export function stepUpPayload(method: StepUpMethod, value: string): { currentPassword: string } | { totpCode: string } {
  return method === 'totp' ? { totpCode: value.trim() } : { currentPassword: value };
}

interface StepUpFieldProps {
  method: StepUpMethod;
  value: string;
  onChange: (value: string) => void;
}

export function StepUpField({ method, value, onChange }: StepUpFieldProps) {
  const id = useId();
  const isTotp = method === 'totp';
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold">
        {isTotp ? 'Current 6-digit code from your authenticator app' : 'Current password'}
      </label>
      <input
        id={id}
        required
        type={isTotp ? 'text' : 'password'}
        inputMode={isTotp ? 'numeric' : undefined}
        pattern={isTotp ? '[0-9]{6}' : undefined}
        maxLength={isTotp ? 6 : 128}
        autoComplete={isTotp ? 'one-time-code' : 'current-password'}
        value={value}
        onChange={(e) => onChange(isTotp ? e.target.value.replace(/\D/g, '') : e.target.value)}
        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
      />
    </div>
  );
}
