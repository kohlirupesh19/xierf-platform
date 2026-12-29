import { z } from 'zod';
import { optionalSafeUrlSchema } from '@ijfma/validation';

const MAX_HTML_LENGTH = 500_000;
const optionalId = z.union([z.string().uuid(), z.literal('')]).nullable().optional();
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const displayOrder = z.number().int().min(0).max(100_000).optional();

const pageFields = {
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(220),
  summary: optionalText(2000),
  category: z.string().trim().max(120).optional(),
  contentHtml: z.string().max(MAX_HTML_LENGTH),
  isPublished: z.boolean().optional(),
  displayOrder,
  seoTitle: optionalText(300),
  seoDescription: optionalText(600),
  canonicalUrl: optionalSafeUrlSchema.optional(),
};

export const updateJournalPageSchema = z.object({
  ...pageFields,
  isVisibleInNav: z.boolean().optional(),
  showInFooter: z.boolean().optional(),
  showInSitemap: z.boolean().optional(),
  navigationGroup: z.string().trim().max(60).optional(),
  headingId: optionalId,
});
export const createJournalPageSchema = updateJournalPageSchema.extend({ slug: z.string().trim().max(200).optional() });

export const reorderJournalPagesSchema = z.object({
  items: z
    .array(z.object({ baseSlug: z.string().trim().min(1).max(200), displayOrder: z.number().int().min(0).max(100_000) }))
    .min(1, 'Items array is required.')
    .max(200),
});

export const createMainPolicySchema = z.object({ ...pageFields, slug: z.string().trim().max(200).optional() });
export const updateMainPolicySchema = createMainPolicySchema.partial();

export const createNavItemSchema = z.object({
  label: z.string().trim().min(1, 'Navigation label is required.').max(160),
  itemType: z.string().trim().max(40).optional(),
  url: optionalText(1000),
  pageSlug: optionalText(200),
  parentId: optionalId,
  displayOrder,
  isVisible: z.boolean().optional(),
  openInNewTab: z.boolean().optional(),
});
export const updateNavItemSchema = createNavItemSchema.partial().extend({ label: z.string().trim().max(160).optional() });
export const deleteNavItemSchema = z
  .object({ reassignToHeadingId: optionalId, unassignToDraft: z.boolean().optional() })
  .optional();

export const footerConfigSchema = z.object({
  copyrightText: optionalText(500),
  customLinks: z
    .array(
      z.object({
        label: z.string().trim().max(160),
        url: z.string().trim().max(1000),
        openInNewTab: z.boolean().optional(),
      }),
    )
    .max(50)
    .optional(),
});
