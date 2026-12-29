import assert from 'node:assert/strict';
import test from 'node:test';
import { timedCache } from './timed-cache';

test('loads once until the time is up', async () => {
  let loads = 0;
  let time = 0;
  const get = timedCache(async () => ++loads, 1000, () => time);
  assert.deepEqual(await Promise.all([get(), get()]), [1, 1]);
  time = 999;
  assert.equal(await get(), 1);
  time = 1000;
  assert.equal(await get(), 2);
});

test('a failure is not remembered', async () => {
  let loads = 0;
  const get = timedCache(async () => {
    loads += 1;
    if (loads === 1) throw new Error('database unavailable');
    return loads;
  }, 1000);
  await assert.rejects(get(), /database unavailable/);
  assert.equal(await get(), 2);
});
