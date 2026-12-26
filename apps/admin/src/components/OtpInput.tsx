'use client';

import { useRef } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  disabled = false,
  autoFocus = true,
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] || '');

  function updateAt(index: number, char: string) {
    const clean = char.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, length);
      onChange(pasted);
      const focusIdx = Math.min(length - 1, pasted.length - 1);
      inputsRef.current[focusIdx]?.focus();
      if (pasted.length === length && onComplete) onComplete(pasted);
      return;
    }

    const next = [...digits];
    next[index] = clean[0];
    const joined = next.join('');
    onChange(joined);

    if (index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
    if (joined.length === length && /^\d+$/.test(joined) && onComplete) {
      onComplete(joined);
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      e.preventDefault();
      const next = [...digits];
      next[index - 1] = '';
      onChange(next.join(''));
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    inputsRef.current[Math.min(length - 1, pasted.length - 1)]?.focus();
    if (pasted.length === length && onComplete) onComplete(pasted);
  }

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-2.5" role="group" aria-label="One-time verification code">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="\d*"
          maxLength={idx === 0 ? length : 1}
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && idx === 0}
          disabled={disabled}
          value={digit}
          aria-label={`Verification digit ${idx + 1} of ${length}`}
          onChange={(e) => updateAt(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className="h-12 w-10 rounded-md border border-slate-300 bg-white text-center font-mono text-xl font-bold text-navy-900 shadow-sm transition focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-500/40 disabled:bg-slate-100 disabled:text-slate-400 sm:h-14 sm:w-12 sm:text-2xl"
        />
      ))}
    </div>
  );
}
