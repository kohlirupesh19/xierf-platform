'use client';

import { useCallback, useEffect, useRef } from 'react';
import { createIdleMonitor } from '@/lib/idle-monitor';

const CHANNEL_NAME = 'xierf-session';
const ACTIVITY_EVENTS: ReadonlyArray<keyof WindowEventMap> = ['mousedown', 'keydown', 'scroll', 'touchstart'];

type SessionMessage = { type: 'activity'; at: number } | { type: 'ended' };

interface IdleSessionOptions {
  /** `null` while nobody is signed in. */
  idleMinutes: number | null;
  onIdle: () => void;
  onKeepAlive: () => void;
  onEndedElsewhere: () => void;
}

/**
 * Signs out after `idleMinutes` without activity in any open tab.
 * Returns a function that tells the other tabs this session was ended.
 */
export function useIdleSession({ idleMinutes, ...handlers }: IdleSessionOptions): () => void {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!idleMinutes) return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;
    const send = (message: SessionMessage): void => channel.postMessage(message);

    const monitor = createIdleMonitor({
      idleMs: idleMinutes * 60_000,
      onIdle: () => handlersRef.current.onIdle(),
      onKeepAlive: () => handlersRef.current.onKeepAlive(),
      announce: (at) => send({ type: 'activity', at }),
    });
    channel.onmessage = ({ data }: MessageEvent<SessionMessage>) => {
      if (data.type === 'activity') monitor.recordRemoteActivity(data.at);
      else handlersRef.current.onEndedElsewhere();
    };
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, monitor.recordActivity, { passive: true }));

    return () => {
      monitor.stop();
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, monitor.recordActivity));
      channel.close();
      channelRef.current = null;
    };
  }, [idleMinutes]);

  return useCallback(() => channelRef.current?.postMessage({ type: 'ended' } satisfies SessionMessage), []);
}
