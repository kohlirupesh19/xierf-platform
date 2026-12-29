const { buildSecurityHeaders } = require('@ijfma/shared-config');

// Only the public address may appear in browser headers; API_INTERNAL_URL would reveal the private network
// and would also stop browsers from loading article PDFs.
const publicApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const apiOrigin = URL.canParse(publicApiUrl) ? new URL(publicApiUrl).origin : '';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The sanitizer runs on jsdom, which reads its own files at runtime and breaks when bundled.
  serverExternalPackages: ['isomorphic-dompurify'],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: buildSecurityHeaders({ apiOrigin, isAdmin: false }),
      },
      {
        // Preview addresses carry an access token, so they must not leak through referrers, caches or search engines.
        source: '/preview/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
