import type { Metadata } from 'next';
import { Outfit, Space_Grotesk } from 'next/font/google';
import { getJournalSettings, listPublishedPages, SITE_URL } from '@/lib/api';
import { JournalHeader } from '@/components/JournalHeader';
import { JournalFooter } from '@/components/JournalFooter';
import { CookieConsent } from '@/components/CookieConsent';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-outfit',
  display: 'swap',
});

const displayFont = Space_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: 'XIERF — International Academic Publishing Platform',
      template: '%s | XIERF',
    },
    description:
      'XIERF (Excellence, Innovation, Education, Research and Future) — published by Xilvora Ink Pvt Ltd. Discover peer-reviewed academic journals, current issues, latest published articles, calls for papers, and scholarly research.',
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/icon.png', type: 'image/png', sizes: '512x512' },
      ],
      apple: [{ url: '/apple-icon.png', type: 'image/png', sizes: '180x180' }],
    },
    openGraph: {
      type: 'website',
      siteName: 'XIERF — Excellence, Innovation, Education, Research and Future',
      title: 'XIERF — International Academic Publishing Platform',
      description:
        'Published by Xilvora Ink Pvt Ltd. Advancing peer-reviewed scholarship across technology, engineering, sciences, and society.',
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [settings, pages] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
  ]);

  const orgJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'XIERF — Excellence, Innovation, Education, Research and Future',
    url: SITE_URL,
    logo: `${SITE_URL}/images/branding/xierf-logo.svg`,
  };

  return (
    <html
      lang="en"
      className={`${outfit.variable} ${displayFont.variable}`}
    >
      <body className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#050505] antialiased selection:bg-[#D8FD34] selection:text-[#050505]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[#D8FD34] focus:px-5 focus:py-2.5 focus:font-sans focus:text-sm focus:font-bold focus:text-[#050505]"
        >
          Skip to main content
        </a>
        <JournalHeader settings={settings} pages={pages} />
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <JournalFooter settings={settings} pages={pages} />
        <CookieConsent />
      </body>
    </html>
  );
}
