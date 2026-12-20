'use client';

export function CookieSettingsButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event('ijfma:open-cookie-settings'))}
      className="hover:text-navy-900 hover:underline"
    >
      Cookie Preferences
    </button>
  );
}
