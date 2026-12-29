import type { Prisma } from '@prisma/client';

/** Escapes LIKE wildcards; Prisma's `startsWith` treats `_` as "any character". */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Journal pages are stored as `<journalSlug>__<pageSlug>` and navigation links embed `/journals/<journalSlug>`.
 * Both must follow a journal rename, otherwise the journal silently loses its pages and its menu 404s.
 */
export async function journalSlugRenameOperations(
  tx: Prisma.TransactionClient,
  journalId: string,
  oldSlug: string,
  newSlug: string,
): Promise<void> {
  const oldPrefix = `${oldSlug}__`;
  const pages = await tx.journalPage.findMany({
    where: { journalId, slug: { startsWith: escapeLike(oldPrefix) } },
    select: { id: true, slug: true },
  });
  for (const page of pages) {
    await tx.journalPage.update({
      where: { id: page.id },
      data: { slug: `${newSlug}__${page.slug.slice(oldPrefix.length)}` },
    });
  }

  const oldPath = `/journals/${oldSlug}`;
  const navItems = await tx.journalNavItem.findMany({
    where: { journalId, url: { startsWith: escapeLike(oldPath) } },
    select: { id: true, url: true },
  });
  for (const item of navItems) {
    const remainder = item.url?.slice(oldPath.length) ?? '';
    // `/journals/abc` must not match `/journals/abcd`.
    if (remainder && !/^[/?#]/.test(remainder)) continue;
    await tx.journalNavItem.update({
      where: { id: item.id },
      data: { url: `/journals/${newSlug}${remainder}` },
    });
  }
}
