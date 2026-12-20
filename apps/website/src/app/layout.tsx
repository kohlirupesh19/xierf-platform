import type { Metadata } from 'next';
import { Outfit, Space_Grotesk } from 'next/font/google';
import { getJournalSettings, listPublishedPages, SITE_URL } from '@/lib/api';
import { JournalHeader } from '@/components/JournalHeader';
import { JournalFooter } from '@/components/JournalFooter';
import { MainFooterGate } from '@/components/MainFooterGate';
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
      'XIERF (Excellence, Innovation, Education, Research and Future) — an international multi-journal academic publishing platform for peer-reviewed journals, articles, calls for papers, and scholarly research.',
    keywords: [
      'XIERF',
      'academic publishing',
      'peer-reviewed journals',
      'open access journals',
      'scholarly articles',
      'calls for papers',
      'special issues',
      'research platform',
    ],
    alternates: {
      canonical: '/',
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/icon.png', type: 'image/png', sizes: '512x512' },
      ],
      apple: [{ url: '/apple-icon.png', type: 'image/png', sizes: '180x180' }],
    },
    openGraph: {
      type: 'website',
      url: SITE_URL,
      siteName: 'XIERF — Excellence, Innovation, Education, Research and Future',
      title: 'XIERF — International Academic Publishing Platform',
      description:
        'Discover peer-reviewed academic journals, published research articles, calls for papers, and institutional initiatives from XIERF.',
    },
    twitter: {
      card: 'summary_large_image',
      title: 'XIERF — International Academic Publishing Platform',
      description:
        'Discover peer-reviewed academic journals, published research articles, calls for papers, and institutional initiatives from XIERF.',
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
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'XIERF — Excellence, Innovation, Education, Research and Future',
        url: SITE_URL,
        logo: `${SITE_URL}/images/branding/xierf-logo.svg`,
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: 'XIERF Academic Publishing',
        publisher: { '@id': `${SITE_URL}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/search?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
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
        <MainFooterGate>
          <JournalFooter settings={settings} pages={pages} />
        </MainFooterGate>
        <CookieConsent />
      </body>
    </html>
  );
}
