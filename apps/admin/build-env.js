/**
 * Stops a production build that would ship a sign-in bypass or point at a developer's machine.
 * NEXT_PUBLIC_* values are baked into the bundle, so a mistake here cannot be fixed by restarting the server.
 *
 * @param {Record<string, string | undefined>} env
 * @param {boolean} isProductionBuild
 * @returns {string} the browser-facing API origin
 */
function resolveApiOrigin(env, isProductionBuild) {
  if (isProductionBuild && env.NEXT_PUBLIC_DEV_DISABLE_AUTH === 'true') {
    throw new Error('NEXT_PUBLIC_DEV_DISABLE_AUTH=true is not allowed in a production build of the dashboard.');
  }
  if (isProductionBuild && !env.NEXT_PUBLIC_API_URL) {
    throw new Error('NEXT_PUBLIC_API_URL must be set to build the dashboard for production.');
  }
  const apiUrl = env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  if (!URL.canParse(apiUrl) || !/^https?:$/.test(new URL(apiUrl).protocol)) {
    throw new Error('NEXT_PUBLIC_API_URL must be a full http(s) address.');
  }
  return new URL(apiUrl).origin;
}

module.exports = { resolveApiOrigin };
