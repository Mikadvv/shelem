/**
 * Tiny WebSocket hub for realtime game sync.
 *
 * Kinds:
 *   - 'pinwheel' / 'duel' : 2-player mini-games → the server pushes the full room
 *     snapshot on every broadcast (no long-poll wait, no 18s hold).
 *   - 'table' / 'match'   : card tables (waiting room) and live Shelem/Hokm matches →
 *     the server pushes a light `{type:'update'}` notification whenever the state
 *     changed; the client then refreshes with its normal REST call. This removes the
 *     1.2s–1.5s polling lag and, with hundreds/thousands of rooms, replaces
 *     "poll every client every second" with one push per state change.
 *
 * Memory: a few sockets per room, a few bytes per update → negligible.
 * Auth: the socket connects to `/api/minigame-ws`, then sends
 *   { type:'sub', game:'pinwheel'|'duel'|'table'|'match', roomId, token, version }
 * The token is validated against the same sessions table as the REST API. The token is
 * NOT put in the URL (so it never lands in proxy access logs). One socket can hold
 * several subscriptions (e.g. table + match + mini-game at the same time).
 *
 * The legacy long-poll / polling endpoints stay in place as an automatic fallback.
 */
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

export type MiniGameKind = 'pinwheel' | 'duel' | 'backgammon' | 'table' | 'match';

export interface MiniGameAccess {
  /** Room membership check (same rule the REST endpoints use). */
  isMember(roomId: string, userId: string): boolean;
  /** Current serialized room view, or null when the room no longer exists. */
  getView(roomId: string): { room: unknown; serverTime: number } | null;
  /** Optional: refresh the player's lastSeen timestamp. */
  touch?(roomId: string, userId: string): void;
}

const accessByName = new Map<MiniGameKind, MiniGameAccess>();
export function registerMiniGameAccess(kind: MiniGameKind, access: MiniGameAccess): void {
  accessByName.set(kind, access);
}

interface Subscriber {
  readyState?: number;
  send(data: string): void;
}

const subscribers = new Map<string, Set<Subscriber>>();
const keyOf = (kind: MiniGameKind, roomId: string) => `${kind}:${roomId}`;

export function subscribeMiniGame(kind: MiniGameKind, roomId: string, sock: Subscriber): () => void {
  const key = keyOf(kind, roomId);
  let set = subscribers.get(key);
  if (!set) {
    set = new Set();
    subscribers.set(key, set);
  }
  set.add(sock);
  return () => {
    const cur = subscribers.get(key);
    if (!cur) return;
    cur.delete(sock);
    if (cur.size === 0) subscribers.delete(key);
  };
}

function broadcastToRoom(kind: MiniGameKind, roomId: string, msg: string): number {
  const set = subscribers.get(keyOf(kind, roomId));
  if (!set || set.size === 0) return 0;
  let sent = 0;
  for (const s of set) {
    try {
      if (s.readyState === undefined || s.readyState === 1) {
        s.send(msg);
        sent += 1;
      }
    } catch {
      // socket is gone; its close handler will unsubscribe it
    }
  }
  return sent;
}

/** Push a room state to every socket subscribed to that room. Returns how many got it. */
export function publishMiniGame(
  kind: MiniGameKind,
  roomId: string,
  room: unknown,
  serverTime: number
): number {
  return broadcastToRoom(kind, roomId, JSON.stringify({ type: 'room', room, serverTime }));
}

/**
 * Push a light "state changed" notification for table/match rooms. The client uses it
 * as a trigger to run its normal state fetch immediately.
 */
export function publishRealtimeUpdate(kind: MiniGameKind, roomId: string): number {
  return broadcastToRoom(kind, roomId, JSON.stringify({ type: 'update', kind, id: roomId }));
}

/** Tell subscribers the room is gone and drop them. */
export function closeMiniGameRoom(kind: MiniGameKind, roomId: string): void {
  const key = keyOf(kind, roomId);
  const set = subscribers.get(key);
  if (!set) return;
  const msg = JSON.stringify({ type: 'gone' });
  for (const s of set) {
    try {
      s.send(msg);
    } catch {
      // ignore
    }
  }
  subscribers.delete(key);
}

export function miniGameSubscriberStats(): { sockets: number; rooms: number } {
  let sockets = 0;
  for (const set of subscribers.values()) sockets += set.size;
  return { sockets, rooms: subscribers.size };
}

export interface AttachMiniGameWsOptions {
  /** Resolve a session token to a user id (null when invalid/expired). */
  resolveUserId: (token: string) => string | null;
  log?: (event: string, data?: Record<string, unknown>) => void;
}

/**
 * Attach the `/api/minigame-ws` upgrade handler to an existing HTTP server.
 * Returns the WebSocketServer (also exported mainly for tests/diagnostics).
 */
export function attachMiniGameWebSocket(httpServer: HttpServer, opts: AttachMiniGameWsOptions): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  httpServer.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/api/minigame-ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    // key ("kind:roomId") → unsubscribe fn; one socket may hold many subscriptions.
    const subs = new Map<string, () => void>();
    let lastMsgAt = Date.now();
    let msgCount = 0;

    const send = (obj: unknown) => {
      try {
        ws.send(JSON.stringify(obj));
      } catch {
        // socket closed
      }
    };

    // Native ping frames: detect a dead peer (blackholed link) and free its slot.
    let alive = true;
    ws.on('pong', () => {
      alive = true;
    });
    const hb = setInterval(() => {
      if (!alive) {
        opts.log?.('minigame_ws_dead', {
          subs: Array.from(subs.keys()),
          silentMs: Date.now() - lastMsgAt,
          msgCount,
        });
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        return;
      }
      alive = false;
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }, 15000);
    if (typeof hb.unref === 'function') hb.unref();

    const cleanup = () => {
      clearInterval(hb);
      for (const unsub of subs.values()) {
        try {
          unsub();
        } catch {
          // ignore
        }
      }
      subs.clear();
    };
    ws.on('error', cleanup);
    ws.on('close', (code: number) => {
      const keys = Array.from(subs.keys());
      cleanup();
      if (keys.length > 0) {
        opts.log?.('minigame_ws_close', {
          subs: keys,
          code,
          silentMs: Date.now() - lastMsgAt,
          msgCount,
        });
      }
    });

    ws.on('message', (raw) => {
      lastMsgAt = Date.now();
      msgCount += 1;
      let msg: any;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ping') {
        send({ type: 'pong', serverTime: Date.now() });
        return;
      }

      const kindOf = (rawKind: unknown): MiniGameKind => {
        const k = String(rawKind || '');
        if (k === 'duel' || k === 'backgammon' || k === 'table' || k === 'match') return k;
        return 'pinwheel';
      };

      if (msg.type === 'sub') {
        const kind = kindOf(msg.game);
        const roomId = String(msg.roomId || '');
        const token = String(msg.token || '');
        const userId = token ? opts.resolveUserId(token) : null;
        const access = accessByName.get(kind);
        if (!userId || !roomId || !access || !access.isMember(roomId, userId)) {
          // Do not kill the whole socket: it may carry other valid subscriptions.
          send({ type: 'gone', kind, id: roomId });
          return;
        }
        const key = keyOf(kind, roomId);
        if (!subs.has(key)) {
          access.touch?.(roomId, userId);
          subs.set(key, subscribeMiniGame(kind, roomId, ws as unknown as Subscriber));
          opts.log?.('minigame_ws_sub', { kind, roomId, userId });
        }
        // Initial sync for state-pushing kinds (mini-games). Table/match clients fetch
        // the state themselves right after subscribing.
        const view = access.getView(roomId);
        if (view) send({ type: 'room', room: view.room, serverTime: view.serverTime });
        return;
      }

      if (msg.type === 'unsub') {
        const kind = kindOf(msg.game);
        const roomId = String(msg.roomId || '');
        const key = keyOf(kind, roomId);
        const unsub = subs.get(key);
        if (unsub) {
          unsub();
          subs.delete(key);
        }
        return;
      }

      if (msg.type === 'resync') {
        if (msg.game && msg.roomId) {
          const kind = kindOf(msg.game);
          const view = accessByName.get(kind)?.getView(String(msg.roomId));
          if (view) send({ type: 'room', room: view.room, serverTime: view.serverTime });
          return;
        }
        for (const key of subs.keys()) {
          const idx = key.indexOf(':');
          const kind = key.slice(0, idx) as MiniGameKind;
          const roomId = key.slice(idx + 1);
          const view = accessByName.get(kind)?.getView(roomId);
          if (view) send({ type: 'room', room: view.room, serverTime: view.serverTime });
        }
      }
    });
  });

  return wss;
}
