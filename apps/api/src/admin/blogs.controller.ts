import { Controller, Delete, Get, NotFoundException, Param, Patch, Post, Req, UseGuards, BadRequestException, Body, ConflictException, ParseUUIDPipe } from '@nestjs/common';
import { SuperAdminGuard } from '../auth/guards';
import type { Request } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@ijfma/shared-types';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { sanitizeCmsHtml } from '../common/security';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { RevalidationService } from '../revalidation/revalidation.module';

const createBlogSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(220),
  slug: z.string().trim().max(180).optional().nullable(),
  excerpt: z.string().trim().max(600).optional().nullable(),
  contentHtml: z.string().trim().min(10, 'Content is required'),
  authorName: z.string().trim().max(140).optional().nullable(),
  category: z.string().trim().max(80).optional().nullable(),
  coverImageUrl: z
    .union([
      z
        .string()
        .trim()
        .url('Cover image must be a valid http(s) URL')
        .refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'Only http(s) URLs allowed'),
      z.literal(''),
      z.null(),
      z.undefined(),
    ])
    .transform((v) => (v && v.trim().length > 0 ? v.trim() : null)),
  isPublished: z.boolean().optional().default(false),
});

const updateBlogSchema = createBlogSchema.partial();

@Controller('admin/blogs')
@UseGuards(SuperAdminGuard)
@RequirePermissions(PERMISSIONS.ANNOUNCEMENTS_MANAGE)
export class BlogsAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
  ) {}

  @Get()
  async list() {
    const items = await this.prisma.blogPost.findMany({
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
    });
    return {
      data: items.map((b) => ({
        ...b,
        publishedAt: b.publishedAt?.toISOString() ?? null,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
    };
  }

  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string) {
    const item = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Blog post not found');
    return {
      ...item,
      publishedAt: item.publishedAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createBlogSchema))
    body: z.infer<typeof createBlogSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const rawSlug = body.slug?.trim() ? slugify(body.slug) : slugify(body.title);
    if (!rawSlug) throw new BadRequestException('Could not generate a valid slug from the title');

    const existing = await this.prisma.blogPost.findUnique({ where: { slug: rawSlug } });
    if (existing) throw new ConflictException(`A blog post with slug "${rawSlug}" already exists`);

    const isPublished = Boolean(body.isPublished);
    const created = await this.prisma.blogPost.create({
      data: {
        title: body.title,
        slug: rawSlug,
        excerpt: body.excerpt?.trim() || null,
        contentHtml: sanitizeCmsHtml(body.contentHtml),
        authorName: body.authorName?.trim() || null,
        category: body.category?.trim() || null,
        coverImageUrl: body.coverImageUrl ?? null,
        isPublished,
        publishedAt: isPublished ? new Date() : null,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'blog.created',
      resourceType: 'blog_post',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { title: created.title, slug: created.slug, isPublished: created.isPublished },
    });

    await this.revalidation.revalidatePaths(['/', '/blogs', `/blogs/${created.slug}`], ['blogs'], 'blog.created');
    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateBlogSchema))
    body: z.infer<typeof updateBlogSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const current = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Blog post not found');

    let nextSlug = current.slug;
    if (body.slug !== undefined && body.slug !== null && body.slug.trim()) {
      nextSlug = slugify(body.slug);
      if (nextSlug !== current.slug) {
        const clash = await this.prisma.blogPost.findUnique({ where: { slug: nextSlug } });
        if (clash) throw new ConflictException(`A blog post with slug "${nextSlug}" already exists`);
      }
    }

    const nextPublished = body.isPublished !== undefined ? body.isPublished : current.isPublished;
    const nextPublishedAt =
      nextPublished && !current.publishedAt ? new Date() : nextPublished ? current.publishedAt : null;

    const updated = await this.prisma.blogPost.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        slug: nextSlug,
        ...(body.excerpt !== undefined ? { excerpt: body.excerpt?.trim() || null } : {}),
        ...(body.contentHtml !== undefined ? { contentHtml: sanitizeCmsHtml(body.contentHtml) } : {}),
        ...(body.authorName !== undefined ? { authorName: body.authorName?.trim() || null } : {}),
        ...(body.category !== undefined ? { category: body.category?.trim() || null } : {}),
        ...(body.coverImageUrl !== undefined ? { coverImageUrl: body.coverImageUrl ?? null } : {}),
        isPublished: nextPublished,
        publishedAt: nextPublishedAt,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'blog.updated',
      resourceType: 'blog_post',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { slug: updated.slug, isPublished: updated.isPublished },
    });

    await this.revalidation.revalidatePaths(
      ['/', '/blogs', `/blogs/${current.slug}`, `/blogs/${updated.slug}`],
      ['blogs'],
      'blog.updated',
    );
    return updated;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Blog post not found');

    await this.prisma.blogPost.delete({ where: { id } });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'blog.deleted',
      resourceType: 'blog_post',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { title: existing.title, slug: existing.slug },
    });

    await this.revalidation.revalidatePaths(['/', '/blogs', `/blogs/${existing.slug}`], ['blogs'], 'blog.deleted');
    return { deleted: true };
  }
}
