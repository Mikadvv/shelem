import { useEffect, useRef, type MutableRefObject } from 'react';
import { APP_CONFIG } from '../config/env';
import { getAuthToken } from './client';

export type MiniGameSyncKind = 'pinwheel' | 'duel' | 'backgammon';

export interface MiniGameSyncOptions {
  game: MiniGameSyncKind;
  roomId: string | null | undefined;
  /** Latest room version already applied by the component (ref). */
  versionRef: MutableRefObject<number>;
  /** Apply a serialized room snapshot (already version-guarded by the component). */
  applyRoom: (room: any) => void;
  /** Called when the server reports the room is gone / access is revoked. */
  onGone: () => void;
  /** Legacy long-poll request, used automatically when the WebSocket is unavailable. */
  waitFallback: (
    roomId: string,
    version: number,
    signal?: AbortSignal
  ) => Promise<{ room?: any; serverTime?: number; unchanged?: boolean; gone?: boolean }>;
}

const WS_BASE = APP_CONFIG.API_BASE_URL.replace(/^http/i, 'ws').replace(/\/+$/, '');
const WS_ENDPOINT = `${WS_BASE}/api/minigame-ws`;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Real-time room sync for the 2-player mini-games.
 *
 * Primary path: one persistent WebSocket to `/api/minigame-ws`; the server pushes every
 * room broadcast (and an immediate snapshot right after `sub`), so there is no 18s
 * long-poll to wait out when the network blips — a stalled socket is detected by the
 * heartbeat and re-dialed in ~0.3–2.5s, and the fresh snapshot arrives on the first
 * message after reconnect.
 *
 * Fallback: if the WebSocket cannot be established (blocked proxy, browser without
 * WebSocket, missing session token), the old REST long-poll loop runs in parallel and
 * the game keeps working exactly as before.
 */
export function useMiniGameRoomSync(options: MiniGameSyncOptions): void {
  const { game, roomId, versionRef } = options;
  const applyRef = useRef(options.applyRoom);
  applyRef.current = options.applyRoom;
  const goneRef = useRef(options.onGone);
  goneRef.current = options.onGone;
  const waitRef = useRef(options.waitFallback);
  waitRef.current = options.waitFallback;

  useEffect(() => {
    if (!roomId) return;
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let pollAbort: AbortController | null = null;
    let polling = false;
    let failures = 0;
    let goneReported = false;

    const stopPolling = () => {
      polling = false;
      if (pollAbort) {
        try {
          pollAbort.abort();
        } catch {
          // ignore
        }
        pollAbort = null;
      }
    };

    const reportGone = () => {
      if (goneReported) return;
      goneReported = true;
      stopPolling();
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      goneRef.current();
    };

    const startPolling = () => {
      if (polling || !active || goneReported) return;
      polling = true;
      const loop = async () => {
        while (active && polling) {
          const controller = new AbortController();
          pollAbort = controller;
          try {
            const res = await waitRef.current(roomId, versionRef.current, controller.signal);
            if (!active || !polling) break;
            if (res?.gone) {
              reportGone();
              return;
            }
            if (res?.room && !res.unchanged) applyRef.current(res.room);
          } catch {
            if (!active || controller.signal.aborted) break;
            await sleep(320);
          }
        }
      };
      void loop();
    };

    const clearTimers = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (!active || goneReported || reconnectTimer) return;
      const delay = Math.min(2500, 250 + failures * 250);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (!active || goneReported) return;
      if (typeof WebSocket === 'undefined') {
        startPolling();
        return;
      }
      const token = getAuthToken();
      if (!token) {
        // Session token not restored yet — retry shortly, and keep the long-poll fallback.
        failures += 1;
        startPolling();
        scheduleReconnect();
        return;
      }
      let socket: WebSocket;
      try {
        socket = new WebSocket(WS_ENDPOINT);
      } catch {
        failures += 1;
        startPolling();
        scheduleReconnect();
        return;
      }
      ws = socket;
      let lastMsgAt = Date.now();

      socket.onopen = () => {
        if (!active || ws !== socket) {
          try {
            socket.close();
          } catch {
            // ignore
          }
          return;
        }
        failures = 0;
        lastMsgAt = Date.now();
        stopPolling();
        try {
          socket.send(
            JSON.stringify({
              type: 'sub',
              game,
              roomId,
              token: getAuthToken() || token,
              version: versionRef.current,
            })
          );
        } catch {
          // ignore
        }
        // App-level heartbeat: if a silent blackhole swallows the link, the socket
        // never fires `close`; after ~7s with no traffic we re-dial ourselves.
        // (The turn timer is only 8.6s in the last round, so detection must be fast.)
        pingTimer = setInterval(() => {
          if (!active || ws !== socket) return;
          if (socket.readyState !== 1) {
            try {
              socket.close();
            } catch {
              // ignore
            }
            return;
          }
          if (Date.now() - lastMsgAt > 7000) {
            try {
              socket.close();
            } catch {
              // ignore
            }
            return;
          }
          try {
            socket.send('{"type":"ping"}');
          } catch {
            // ignore
          }
        }, 2500);
      };

      socket.onmessage = (ev) => {
        if (!active || ws !== socket) return;
        lastMsgAt = Date.now();
        let msg: any;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'pong') return;
        if (msg.type === 'gone') {
          reportGone();
          return;
        }
        if (msg.room) applyRef.current(msg.room);
      };

      socket.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (ws === socket) ws = null;
        if (!active || goneReported) return;
        failures += 1;
        // After a failed dial, run the legacy long-poll so nobody is left frozen.
        if (failures >= 2) startPolling();
        scheduleReconnect();
      };

      socket.onerror = () => {
        try {
          socket.close();
        } catch {
          // ignore
        }
      };
    };

    // When the phone/tab wakes up from background, ask for a fresh snapshot right away
    // (and re-dial if the socket died while frozen).
    const onVisible = () => {
      if (!active || goneReported) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (ws && ws.readyState === 1) {
        try {
          ws.send('{"type":"resync"}');
        } catch {
          // ignore
        }
      } else {
        failures = 0;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connect();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisible);
    }

    connect();

    return () => {
      active = false;
      clearTimers();
      stopPolling();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
      }
      if (ws) {
        const s = ws;
        ws = null;
        try {
          s.onclose = null;
          s.onmessage = null;
          s.onerror = null;
          s.onopen = null;
          s.close();
        } catch {
          // ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, roomId]);
}
