/**
 * Shared baseline security headers for IJFMA Next.js applications.
 * Adjust connect-src / img-src origins via environment variables per deployment.
 */
function buildSecurityHeaders({ apiOrigin, isAdmin = false, allowSameOriginFrame = false }) {
  const origins = [apiOrigin].filter(Boolean).join(' ');
  const isProd = process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";
  const imgSrc = isAdmin
    ? `img-src 'self' data: blob: ${origins}`.trim()
    : `img-src 'self' data: blob: ${origins} https:`.trim();
  const frameSrc = `frame-src 'self' ${origins}`.trim();

  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    imgSrc,
    "font-src 'self' data:",
    `connect-src 'self' ${origins}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    allowSameOriginFrame ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    frameSrc,
  ].join('; ');

  const headers = [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: allowSameOriginFrame ? 'SAMEORIGIN' : 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'X-DNS-Prefetch-Control', value: 'on' },
  ];

  if (isProd) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains',
    });
  }

  return headers;
}

module.exports = { buildSecurityHeaders };
