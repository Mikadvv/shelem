import { APP_CONFIG } from '../config/env';
import { getAuthToken } from './client';

export type RealtimeKind = 'table' | 'match';

type Listener = () => void;

/**
 * Shared WebSocket channel for card-table rooms and live Shelem/Hokm matches.
 *
 * The server pushes a tiny `{type:'update', kind, id}` notification whenever the room /
 * match state changed. Screens call their normal REST fetch immediately when it arrives,
 * instead of waiting for the next poll tick (was 1.2s–1.5s). A single socket is shared
 * by all subscribers; it reconnects automatically and falls back to periodic polling
 * (kept as a slow safety net in the screens) if the socket cannot be established.
 */
const WS_ENDPOINT = `${APP_CONFIG.API_BASE_URL.replace(/^http/i, 'ws').replace(/\/+$/, '')}/api/minigame-ws`;

const listeners = new Map<string, Set<Listener>>();
let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let failures = 0;
let lastMsgAt = 0;

const keyOf = (kind: RealtimeKind, id: string) => `${kind}:${id}`;

function sendSub(kind: RealtimeKind, id: string): boolean {
  const token = getAuthToken();
  if (!token || !socket || socket.readyState !== 1) return false;
  try {
    socket.send(JSON.stringify({ type: 'sub', game: kind, roomId: id, token }));
    return true;
  } catch {
    return false;
  }
}

function scheduleReconnect(): void {
  if (reconnectTimer || listeners.size === 0) return;
  const delay = Math.min(3000, 300 + failures * 300);
  failures += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    openSocket();
  }, delay);
}

function openSocket(): void {
  if (socket || listeners.size === 0) return;
  if (typeof WebSocket === 'undefined') return;
  if (!getAuthToken()) {
    scheduleReconnect();
    return;
  }
  let ws: WebSocket;
  try {
    ws = new WebSocket(WS_ENDPOINT);
  } catch {
    scheduleReconnect();
    return;
  }
  socket = ws;
  ws.onopen = () => {
    failures = 0;
    lastMsgAt = Date.now();
    for (const key of Array.from(listeners.keys())) {
      const idx = key.indexOf(':');
      sendSub(key.slice(0, idx) as RealtimeKind, key.slice(idx + 1));
    }
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (socket !== ws) return;
      if (ws.readyState !== 1 || Date.now() - lastMsgAt > 7000) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        ws.send('{"type":"ping"}');
      } catch {
        // ignore
      }
    }, 2500);
  };
  ws.onmessage = (ev) => {
    if (socket !== ws) return;
    lastMsgAt = Date.now();
    let msg: any;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (msg && msg.type === 'update' && msg.kind && msg.id) {
      const set = listeners.get(`${msg.kind}:${msg.id}`);
      if (set) {
        for (const cb of Array.from(set)) {
          try {
            cb();
          } catch {
            // ignore a screen's refresh error
          }
        }
      }
    }
  };
  ws.onclose = () => {
    if (socket === ws) socket = null;
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    failures += 1;
    scheduleReconnect();
  };
  ws.onerror = () => {
    try {
      ws.close();
    } catch {
      // ignore
    }
  };
}

/** Subscribe to state-change notifications for one table room or live match. */
export function subscribeRealtimeUpdate(kind: RealtimeKind, roomId: string, cb: Listener): () => void {
  const key = keyOf(kind, roomId);
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(cb);
  if (socket && socket.readyState === 1) {
    sendSub(kind, roomId);
  } else {
    openSocket();
  }
  return () => {
    const cur = listeners.get(key);
    if (!cur) return;
    cur.delete(cb);
    if (cur.size === 0) {
      listeners.delete(key);
      if (socket && socket.readyState === 1) {
        try {
          socket.send(JSON.stringify({ type: 'unsub', game: kind, roomId }));
        } catch {
          // ignore
        }
      }
      if (listeners.size === 0 && socket) {
        try {
          socket.close();
        } catch {
          // ignore
        }
      }
    }
  };
}
