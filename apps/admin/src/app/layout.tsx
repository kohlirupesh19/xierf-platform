import type { Metadata } from 'next';
import { AuthProvider } from '@/components/AuthContext';
import { JournalProvider } from '@/components/JournalContext';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'XIERF Management Console',
    template: '%s | XIERF Admin',
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <AuthProvider>
          <JournalProvider>{children}</JournalProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
