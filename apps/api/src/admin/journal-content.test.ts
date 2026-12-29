import assert from 'node:assert/strict';
import test from 'node:test';
import type { Prisma } from '@prisma/client';
import { journalSlugRenameOperations } from './journal-slug-rename';
import { assertValidNavOrder } from './navigation-order';

const MENU = [
  { id: 'root', parentId: null },
  { id: 'child', parentId: 'root' },
  { id: 'leaf', parentId: 'child' },
];

test('menu reordering rejects items or parents from another journal', () => {
  assert.throws(() => assertValidNavOrder(MENU, [{ id: 'foreign', displayOrder: 0 }]));
  assert.throws(() => assertValidNavOrder(MENU, [{ id: 'child', displayOrder: 0, parentId: 'foreign' }]));
  assert.doesNotThrow(() => assertValidNavOrder(MENU, [{ id: 'leaf', displayOrder: 0, parentId: 'root' }]));
});

test('menu reordering rejects cycles, including ones built from several moves', () => {
  assert.throws(() => assertValidNavOrder(MENU, [{ id: 'root', displayOrder: 0, parentId: 'leaf' }]));
  assert.throws(() =>
    assertValidNavOrder(MENU, [
      { id: 'child', displayOrder: 0, parentId: 'leaf' },
      { id: 'leaf', displayOrder: 1, parentId: 'child' },
    ]),
  );
});

test('renaming a journal moves its pages and links but not a similarly named one', async () => {
  const updates: Array<{ slug?: string; url?: string }> = [];
  const update = async ({ data }: { data: { slug?: string; url?: string } }) => {
    updates.push(data);
  };
  const tx = {
    journalPage: { findMany: async () => [{ id: 'p', slug: 'old__ethics' }], update },
    journalNavItem: {
      findMany: async () => [
        { id: 'a', url: '/journals/old/about' },
        { id: 'b', url: '/journals/old' },
        { id: 'c', url: '/journals/older/about' },
      ],
      update,
    },
  } as unknown as Prisma.TransactionClient;

  await journalSlugRenameOperations(tx, 'journal', 'old', 'new');
  assert.deepEqual(updates, [
    { slug: 'new__ethics' },
    { url: '/journals/new/about' },
    { url: '/journals/new' },
  ]);
});
