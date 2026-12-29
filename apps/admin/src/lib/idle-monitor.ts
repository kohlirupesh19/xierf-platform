export interface IdleMonitorOptions {
  idleMs: number;
  onIdle: () => void;
  /** Called at most once per half idle window while the user is active, to keep the server session in step. */
  onKeepAlive: () => void;
  /** Tells the other tabs about activity in this one. */
  announce: (at: number) => void;
  now?: () => number;
}

export interface IdleMonitor {
  /** Activity in this tab. */
  recordActivity: () => void;
  /** Activity another tab announced. */
  recordRemoteActivity: (at: number) => void;
  stop: () => void;
}

/** Events such as scrolling fire many times a second; one update per interval is enough. */
const ACTIVITY_THROTTLE_MS = 1_000;

/** Signs the user out after `idleMs` without activity in any tab. */
export function createIdleMonitor(options: IdleMonitorOptions): IdleMonitor {
  const { idleMs, onIdle, onKeepAlive, announce, now = Date.now } = options;
  let lastActivityAt = now();
  let lastKeepAliveAt = lastActivityAt;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = (): void => {
    stopped = true;
    clearTimeout(timer);
  };

  const expire = (): void => {
    stop();
    onIdle();
  };

  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // Another tab may have been active since this timer was set.
      if (now() - lastActivityAt >= idleMs) expire();
      else schedule();
    }, Math.max(0, lastActivityAt + idleMs - now()));
  };

  const recordActivity = (): void => {
    if (stopped) return;
    const at = now();
    // Timers pause while a laptop sleeps, so the first click afterwards can arrive before the timer does.
    if (at - lastActivityAt >= idleMs) {
      expire();
      return;
    }
    if (at - lastActivityAt < ACTIVITY_THROTTLE_MS) return;
    lastActivityAt = at;
    announce(at);
    if (at - lastKeepAliveAt >= idleMs / 2) {
      lastKeepAliveAt = at;
      onKeepAlive();
    }
  };

  const recordRemoteActivity = (at: number): void => {
    if (stopped || at <= lastActivityAt) return;
    lastActivityAt = Math.min(at, now());
  };

  schedule();
  return { recordActivity, recordRemoteActivity, stop };
}
