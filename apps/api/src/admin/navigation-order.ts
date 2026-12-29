import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

export const reorderNavigationSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().uuid(),
        displayOrder: z.number().int().min(0).max(100_000),
        parentId: z.string().uuid().nullable().optional(),
      }),
    )
    .min(1)
    .max(500),
});

export type NavOrderItem = z.infer<typeof reorderNavigationSchema>['items'][number];

interface NavNode {
  id: string;
  parentId: string | null;
}

/**
 * Validates a whole reorder request against the journal's own menu. Parents outside the journal are
 * rejected because `parentId` cascades on delete, which would let one journal delete another's menu.
 */
export function assertValidNavOrder(existing: NavNode[], items: NavOrderItem[]): void {
  const parentById = new Map(existing.map((node) => [node.id, node.parentId]));

  for (const item of items) {
    if (!parentById.has(item.id) || (item.parentId && !parentById.has(item.parentId))) {
      throw new BadRequestException('A navigation item in this request does not belong to this journal.');
    }
  }
  for (const item of items) {
    if (item.parentId !== undefined) parentById.set(item.id, item.parentId);
  }

  for (const item of items) {
    const visited = new Set<string>();
    let cursor: string | null | undefined = item.id;
    while (cursor) {
      if (visited.has(cursor)) {
        throw new BadRequestException('Cannot nest a navigation item inside itself or its descendant.');
      }
      visited.add(cursor);
      cursor = parentById.get(cursor);
    }
  }
}
