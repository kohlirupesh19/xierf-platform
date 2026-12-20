import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { Public } from '../common/decorators';

@Public()
@Controller('public/main-website')
export class MainWebsitePublicController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('policies')
  async listPolicies() {
    const rows = await this.prisma.journalPage.findMany({
      where: { journalId: null, scope: 'MAIN_WEBSITE', isPublished: true },
      orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      select: {
        id: true,
        slug: true,
        title: true,
        category: true,
        summary: true,
        displayOrder: true,
        seoTitle: true,
        seoDescription: true,
        updatedAt: true,
      },
    });
    return { data: rows };
  }

  @Get('policies/:slug')
  async getPolicy(@Param('slug') slug: string) {
    const row = await this.prisma.journalPage.findFirst({
      where: { journalId: null, scope: 'MAIN_WEBSITE', slug, isPublished: true },
    });
    if (!row) throw new NotFoundException('Main website policy not found');
    return row;
  }
}
