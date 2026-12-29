import assert from 'node:assert/strict';
import { describe, it, mock, type TestContext } from 'node:test';
import { createIdleMonitor } from './idle-monitor';

const IDLE_MS = 60_000;

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const onIdle = mock.fn();
  const onKeepAlive = mock.fn();
  const announce = mock.fn();
  const monitor = createIdleMonitor({ idleMs: IDLE_MS, onIdle, onKeepAlive, announce });
  return { monitor, onIdle, onKeepAlive, announce, tick: (ms: number) => t.mock.timers.tick(ms) };
}

describe('idle monitor', () => {
  it('signs out once after the full idle window and not before', (t) => {
    const { onIdle, tick } = setup(t);
    tick(IDLE_MS - 1);
    assert.equal(onIdle.mock.callCount(), 0);
    tick(1);
    tick(IDLE_MS * 3);
    assert.equal(onIdle.mock.callCount(), 1);
  });

  it('stays signed in while another tab is active', (t) => {
    const { monitor, onIdle, tick } = setup(t);
    tick(50_000);
    monitor.recordRemoteActivity(Date.now());
    tick(50_000);
    assert.equal(onIdle.mock.callCount(), 0);
    tick(10_000);
    assert.equal(onIdle.mock.callCount(), 1);
  });

  it('announces activity without flooding and keeps the server session alive', (t) => {
    const { monitor, onKeepAlive, announce, tick } = setup(t);
    tick(2_000);
    for (let i = 0; i < 100; i += 1) monitor.recordActivity();
    assert.equal(announce.mock.callCount(), 1);
    assert.equal(onKeepAlive.mock.callCount(), 0);
    tick(30_000);
    monitor.recordActivity();
    assert.equal(onKeepAlive.mock.callCount(), 1);
  });

  it('treats the first click after a long sleep as idle, not as activity', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let clock = 0;
    const onIdle = mock.fn();
    const monitor = createIdleMonitor({ idleMs: IDLE_MS, onIdle, onKeepAlive: mock.fn(), announce: mock.fn(), now: () => clock });
    clock = IDLE_MS * 10;
    monitor.recordActivity();
    assert.equal(onIdle.mock.callCount(), 1);
  });

  it('does nothing after it is stopped', (t) => {
    const { monitor, onIdle, tick } = setup(t);
    monitor.stop();
    tick(IDLE_MS * 2);
    monitor.recordActivity();
    assert.equal(onIdle.mock.callCount(), 0);
  });
});
