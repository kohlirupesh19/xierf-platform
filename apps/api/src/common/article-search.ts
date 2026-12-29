import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.module';

/** Beyond this many matches the term is so common that listing the ids costs more than the join it avoids. */
const MAX_AUTHOR_MATCHES = 1000;

const containing = (term: string) => ({ contains: term, mode: 'insensitive' as const });

/**
 * Articles by an author whose name contains `term`. The authors are looked up first and passed on as
 * ids: a join inside the article query's OR would stop PostgreSQL from using any index for the search.
 */
export async function articlesByAuthor(prisma: PrismaService, term: string): Promise<Prisma.ArticleWhereInput> {
  const links = await prisma.articleAuthor.findMany({
    where: { author: { fullName: containing(term) } },
    select: { articleId: true },
    take: MAX_AUTHOR_MATCHES + 1,
  });
  if (links.length > MAX_AUTHOR_MATCHES) {
    return { articleAuthors: { some: { author: { fullName: containing(term) } } } };
  }
  return { id: { in: Array.from(new Set(links.map((link) => link.articleId))) } };
}
