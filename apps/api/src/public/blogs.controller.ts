import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.module';

@Public()
@Controller('public/blogs')
export class PublicBlogsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query('limit') limitRaw?: string) {
    const limit = Math.max(1, Math.min(50, Number(limitRaw) || 24));
    const items = await this.prisma.blogPost.findMany({
      where: { isPublished: true },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    return {
      data: items.map((b) => ({
        id: b.id,
        slug: b.slug,
        title: b.title,
        excerpt: b.excerpt,
        authorName: b.authorName,
        category: b.category,
        coverImageUrl: b.coverImageUrl,
        publishedAt: b.publishedAt?.toISOString() ?? b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
    };
  }

  @Get(':slug')
  async getBySlug(@Param('slug') slug: string) {
    const item = await this.prisma.blogPost.findFirst({
      where: { slug, isPublished: true },
    });
    if (!item) throw new NotFoundException('Blog post not found');
    return {
      id: item.id,
      slug: item.slug,
      title: item.title,
      excerpt: item.excerpt,
      contentHtml: item.contentHtml,
      authorName: item.authorName,
      category: item.category,
      coverImageUrl: item.coverImageUrl,
      publishedAt: item.publishedAt?.toISOString() ?? item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }
}
