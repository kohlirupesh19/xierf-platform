/**
 * Shared baseline security headers for IJFMA Next.js applications.
 * Adjust connect-src / img-src origins via environment variables per deployment.
 */
function buildSecurityHeaders({ apiOrigin, isAdmin = false, allowSameOriginFrame = false }) {
  const origins = [apiOrigin].filter(Boolean).join(' ');
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${origins} https:`.trim(),
    "font-src 'self' data:",
    `connect-src 'self' ${origins}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    allowSameOriginFrame ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    isAdmin ? "frame-src 'self' " + origins : "frame-src 'self' " + origins,
  ].join('; ');

  const headers = [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: allowSameOriginFrame ? 'SAMEORIGIN' : 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    { key: 'X-DNS-Prefetch-Control', value: 'on' },
  ];

  if (process.env.NODE_ENV === 'production') {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}

module.exports = { buildSecurityHeaders };
