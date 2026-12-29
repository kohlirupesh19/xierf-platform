const { PHASE_PRODUCTION_BUILD } = require('next/constants');
const { buildSecurityHeaders } = require('@ijfma/shared-config');
const { resolveApiOrigin } = require('./build-env');
const { legacyRedirects } = require('./legacy-redirects');

/**
 * @param {string} phase
 * @returns {import('next').NextConfig}
 */
module.exports = (phase) => {
  // `next start` reuses the headers saved by the build, so only the build needs a complete environment.
  const apiOrigin = resolveApiOrigin(process.env, phase === PHASE_PRODUCTION_BUILD);
  return {
    distDir: process.env.NEXT_DIST_DIR || '.next',
    reactStrictMode: true,
    poweredByHeader: false,
    images: {
      unoptimized: true,
    },
    async redirects() {
      return legacyRedirects;
    },
    async headers() {
      return [
        {
          source: '/:path*',
          headers: [
            ...buildSecurityHeaders({ apiOrigin, isAdmin: true }),
            { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          ],
        },
      ];
    },
  };
};
