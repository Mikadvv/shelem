/**
 * Tiny WebSocket hub for the 2-player mini-games (Tjoker Archer / Card Speed Duel).
 *
 * Why: the games used long-polling (`/wait`), so a dropped network connection could
 * leave a client frozen for up to ~26s (18s server hold + 25s client timeout + retry).
 * With one persistent WebSocket per player the server pushes every room broadcast
 * immediately, and a dead link is detected in seconds (heartbeat), so reconnect is fast.
 *
 * Memory: 2 sockets per room, a few bytes per broadcast → negligible.
 * Auth: the socket connects to `/api/minigame-ws`, then sends
 *   { type:'sub', game:'pinwheel'|'duel', roomId, token, version }
 * The token is validated against the same sessions table as the REST API. The token is
 * NOT put in the URL (so it never lands in proxy access logs).
 *
 * The legacy long-poll endpoints stay in place as an automatic fallback.
 */
import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

export type MiniGameKind = 'pinwheel' | 'duel';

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

/** Push a room state to every socket subscribed to that room. Returns how many got it. */
export function publishMiniGame(
  kind: MiniGameKind,
  roomId: string,
  room: unknown,
  serverTime: number
): number {
  const set = subscribers.get(keyOf(kind, roomId));
  if (!set || set.size === 0) return 0;
  const msg = JSON.stringify({ type: 'room', room, serverTime });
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
    let unsub: (() => void) | null = null;
    let subKind: MiniGameKind | null = null;
    let subRoomId = '';
    let subUserId = '';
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
          kind: subKind,
          roomId: subRoomId,
          userId: subUserId,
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
      if (unsub) {
        unsub();
        unsub = null;
      }
    };
    ws.on('error', cleanup);
    ws.on('close', (code: number) => {
      cleanup();
      if (subKind) {
        opts.log?.('minigame_ws_close', {
          kind: subKind,
          roomId: subRoomId,
          userId: subUserId,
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

      if (msg.type === 'sub' && !unsub) {
        const kind: MiniGameKind = msg.game === 'duel' ? 'duel' : 'pinwheel';
        const roomId = String(msg.roomId || '');
        const token = String(msg.token || '');
        const userId = token ? opts.resolveUserId(token) : null;
        const access = accessByName.get(kind);
        if (!userId || !roomId || !access || !access.isMember(roomId, userId)) {
          send({ type: 'gone' });
          try {
            ws.close();
          } catch {
            // ignore
          }
          return;
        }
        subKind = kind;
        subRoomId = roomId;
        subUserId = userId;
        access.touch?.(roomId, userId);
        unsub = subscribeMiniGame(kind, roomId, ws as unknown as Subscriber);
        // Initial sync: answer immediately with the current state (so a reconnect
        // catches up in one round-trip instead of waiting for the next broadcast).
        const view = access.getView(roomId);
        if (view) send({ type: 'room', room: view.room, serverTime: view.serverTime });
        opts.log?.('minigame_ws_sub', { kind, roomId, userId });
        return;
      }

      if (msg.type === 'resync' && subKind) {
        const access = accessByName.get(subKind);
        const view = access?.getView(subRoomId);
        if (view) send({ type: 'room', room: view.room, serverTime: view.serverTime });
      }
    });
  });

  return wss;
}
