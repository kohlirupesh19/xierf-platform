/**
 * Addresses that no longer have a page of their own. They are in emails that were already sent, in saved
 * notifications and in bookmarks, so they must keep working.
 */

/** Old sign-in pages and the workspace each of them opened. */
const SIGN_IN_PAGES = {
  '/editorial/login': '/editorial',
  '/board/login': '/board',
  '/editor/login': '/board',
  '/reviewer/login': '/reviewer',
  '/author/login': '/author',
};

/**
 * Next.js passes the original query on, so a return address that is already in the link is kept as it is.
 *
 * @type {Array<import('next/dist/lib/load-custom-routes').Redirect & { permanent: false }>}
 */
const legacyRedirects = Object.entries(SIGN_IN_PAGES).flatMap(([source, workspace]) => [
  {
    source,
    missing: [{ type: 'query', key: 'next' }],
    destination: `/login?next=${workspace}`,
    permanent: false,
  },
  { source, destination: '/login', permanent: false },
]);

module.exports = { legacyRedirects };
