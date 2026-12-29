import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { parseEnumFilter, parseNumberFilter, parsePage } from './query';
import { rejectMalformedRequest } from './request-hygiene';

function passes(request: { path?: string; query?: object; body?: unknown }): boolean {
  let reached = false;
  const next: NextFunction = () => {
    reached = true;
  };
  rejectMalformedRequest({ path: '/', query: {}, ...request } as unknown as Request, {} as Response, next);
  return reached;
}

function nested(depth: number): unknown {
  return Array.from({ length: depth }).reduce<unknown>((inner) => [inner], 'x');
}

test('ordinary requests pass', () => {
  assert.equal(passes({ query: { q: 'agents', journalId: '' }, body: { title: 'Fine', tags: ['a', { b: 1 }] } }), true);
  assert.equal(passes({ body: undefined }), true);
});

test('malformed requests are refused before they reach the database', () => {
  const nul = `a${String.fromCharCode(0)}b`;
  for (const request of [
    { path: '/public/articles/a%00b' },
    { query: { q: ['a', 'b'] } },
    { query: { q: nul } },
    { query: { journalId: 'not-an-id' } },
    { body: { deep: [{ title: nul }] } },
    { body: { [nul]: 1 } },
    { body: nested(100_000) },
    { body: { tags: Array.from({ length: 1001 }, () => 'a') } },
    { body: Array.from({ length: 900 }, () => Array.from({ length: 900 }, () => 1)) },
  ]) {
    assert.throws(() => passes(request), { status: 400 });
  }
});

test('page numbers are always usable', () => {
  const sizes = { defaultLimit: 25, maxLimit: 100 };
  assert.deepEqual(parsePage(undefined, undefined, sizes), { page: 1, limit: 25, skip: 0 });
  assert.deepEqual(parsePage('3', '10', sizes), { page: 3, limit: 10, skip: 20 });
  assert.deepEqual(parsePage('-5', '1.5', sizes), { page: 1, limit: 1, skip: 0 });
  assert.deepEqual(parsePage('abc', '0', sizes), { page: 1, limit: 25, skip: 0 });
  assert.equal(Number.isSafeInteger(parsePage('99999999999999999999', '500', sizes).skip), true);
});

test('number and choice filters', () => {
  assert.equal(parseNumberFilter('2026'), 2026);
  for (const raw of [undefined, '', '1.5', 'abc', '99999999999']) assert.equal(parseNumberFilter(raw), undefined);
  const colours = { RED: 'RED', BLUE: 'BLUE' };
  assert.equal(parseEnumFilter(colours, 'RED', 'colour'), 'RED');
  assert.equal(parseEnumFilter(colours, 'ALL', 'colour'), undefined);
  for (const raw of ['green', 'toString']) assert.throws(() => parseEnumFilter(colours, raw, 'colour'), { status: 400 });
});
