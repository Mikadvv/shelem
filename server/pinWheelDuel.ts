import crypto from 'crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { publishMiniGame, closeMiniGameRoom, registerMiniGameAccess } from './minigameWs.ts';

export interface PinWheelAuthAccount {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string;
  level?: number;
  isVip?: boolean;
}

export interface PinWheelAuthedRequest extends Request {
  authAccount?: PinWheelAuthAccount;
}

export interface PinWheelBlade {
  angle: number; // local wheel radians [0, 2π)
  halfAngle: number; // radians on each side of angle
}

export interface PinWheelPin {
  id: string;
  angle: number; // local wheel radians [0, 2π)
  ownerId: string;
  seat: 0 | 1;
  createdAt: number;
}

export interface PinWheelPlayerState {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  seat: 0 | 1;
  score: number;
  pinsPlaced: number;
  micOn: boolean;
  lastSeen: number;
}

export type PinWheelEndReason = 'hit_blade' | 'hit_pin' | 'timeout' | 'forfeit' | null;

export interface PinWheelRoundResult {
  round: number;
  points: number;
  winnerId: string;
  winnerName: string;
  loserId: string;
  loserName: string;
  reason: Exclude<PinWheelEndReason, null>;
  totalPins: number;
  finishedAt: number;
}

export interface PinWheelRoomView {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  maxRounds: number;
  roundPoints: number;
  baseAngle: number;
  speedRadPerSec: number;
  rotationLimit: number;
  blades: PinWheelBlade[];
  pins: PinWheelPin[];
  players: Array<Omit<PinWheelPlayerState, 'lastSeen'>>;
  turnUserId: string | null;
  turnStartedAt: number;
  turnDeadlineAt: number;
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  roundLoserId: string | null;
  roundEndReason: PinWheelEndReason;
  lastCollisionAngle: number | null;
  lastCollisionSeat: 0 | 1 | null;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: PinWheelRoundResult[];
  rematchVotes: string[];
  minPinGapRad: number;
  pinBodyHalfRad: number;
  serverTime: number;
  version: number;
  updatedAt: number;
}

interface PinWheelWaiter {
  res: Response;
  timer: ReturnType<typeof setTimeout>;
}

interface PinWheelRoom {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  maxRounds: number;
  baseAngle: number;
  speedRadPerSec: number;
  minPinGapRad: number;
  pinBodyHalfRad: number;
  blades: PinWheelBlade[];
  pins: PinWheelPin[];
  players: PinWheelPlayerState[];
  turnUserId: string | null;
  turnStartedAt: number;
  turnDeadlineAt: number;
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  roundLoserId: string | null;
  roundEndReason: PinWheelEndReason;
  lastCollisionAngle: number | null;
  lastCollisionSeat: 0 | 1 | null;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: PinWheelRoundResult[];
  rematchVotes: string[];
  version: number;
  updatedAt: number;
  waiters: PinWheelWaiter[];
  timer?: ReturnType<typeof setTimeout>;
  turnTimer?: ReturnType<typeof setTimeout>;
  botTimer?: ReturnType<typeof setTimeout>;
}

export interface RegisterPinWheelDeps {
  requireAuth: RequestHandler;
  findAccountById: (userId: string) => PinWheelAuthAccount | null;
  findAccountByHandle: (handle: string) => PinWheelAuthAccount | null;
  canInvite: (targetUserId: string, fromUserId: string) => boolean;
  canNotify: (targetUserId: string, fromUserId: string) => boolean;
  pushNotification: (targetUserId: string, notif: {
    type: 'TABLE_INVITE';
    fromUserId: string;
    fromName: string;
    roomId: string;
    roomTitle: string;
    message: string;
  }) => void;
  logEvent: (event: string, data?: Record<string, unknown>) => void;
}

const PIN_BOT_PREFIX = 'bot_pin_';
const PIN_BOT_USER_ID = 'bot_pin_tjoker';
const PIN_BOT_HANDLE = '@tjoker_pinbot';
const PIN_BOT_NAME = 'بات تمرینی توکر';
const PIN_BOT_AVATAR = '/assets/brand/tjoker-player.webp';

const MAX_ROUNDS = 4;
const ROTATION_LIMIT = 3;
const COUNTDOWN_MS = 3000;
const ROUND_OVER_MS = 15000;
// Allowance for shots that were fired before the turn deadline but arrive late on a
// jittery mobile link: we measured POSTs stalling 5-6s on Iranian connections, so a
// turn keeps accepting the in-flight shot for this long before it is forfeited.
const TURN_DEADLINE_GRACE_MS = 6000;
const ROOM_TTL_MS = 25 * 60 * 1000;
const TWO_PI = Math.PI * 2;
const LAUNCH_ANGLE = Math.PI / 2; // bottom arrow (6 o'clock)

const normalizeAngle = (rad: number): number => {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
};

const angularDist = (a: number, b: number): number => {
  const d = Math.abs(normalizeAngle(a - b));
  return d > Math.PI ? TWO_PI - d : d;
};

const degToRad = (deg: number): number => (deg * Math.PI) / 180;

const isPinBotId = (id: string | null | undefined): boolean =>
  typeof id === 'string' && id.startsWith(PIN_BOT_PREFIX);

interface RoundConfig {
  speedRadPerSec: number;
  bladeCount: number;
  bladeHalfDeg: number;
  minPinGapDeg: number;
  pinBodyHalfDeg: number;
}

function getRoundConfig(round: number): RoundConfig {
  // Matches rendered SVG wheel geometry: RIM_R=136, BALL_R=6.5 => halfRad=2.74°, full gap=5.48°
  switch (round) {
    case 1:
      return { speedRadPerSec: 1.15, bladeCount: 3, bladeHalfDeg: 10.0, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
    case 2:
      return { speedRadPerSec: -1.48, bladeCount: 4, bladeHalfDeg: 11.0, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
    case 3:
      return { speedRadPerSec: 1.82, bladeCount: 5, bladeHalfDeg: 12.0, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
    default:
      return { speedRadPerSec: -2.18, bladeCount: 6, bladeHalfDeg: 13.0, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
  }
}

function generateRoundBlades(round: number): PinWheelBlade[] {
  const cfg = getRoundConfig(round);
  const step = TWO_PI / cfg.bladeCount;
  const offset = Math.random() * TWO_PI;
  const blades: PinWheelBlade[] = [];
  for (let i = 0; i < cfg.bladeCount; i += 1) {
    // Keep organic slight variation in rounds 3-4 while preserving playable gaps
    const jitter = round >= 3 ? (Math.random() - 0.5) * degToRad(6) : 0;
    blades.push({
      angle: normalizeAngle(offset + i * step + jitter),
      halfAngle: degToRad(cfg.bladeHalfDeg),
    });
  }
  return blades;
}

function getWheelAngleAt(room: PinWheelRoom, nowMs: number): number {
  const elapsedSec = Math.max(0, (nowMs - room.roundStartsAt) / 1000);
  return normalizeAngle(room.baseAngle + room.speedRadPerSec * elapsedSec);
}

function getTurnDurationMs(speedRadPerSec: number): number {
  const oneTurnMs = (TWO_PI / Math.max(0.4, Math.abs(speedRadPerSec))) * 1000;
  return Math.round(oneTurnMs * ROTATION_LIMIT);
}

function checkCollision(
  room: PinWheelRoom,
  localAngle: number
): 'hit_blade' | 'hit_pin' | null {
  for (const blade of room.blades) {
    if (angularDist(localAngle, blade.angle) <= blade.halfAngle + room.pinBodyHalfRad) {
      return 'hit_blade';
    }
  }
  for (const pin of room.pins) {
    if (angularDist(localAngle, pin.angle) <= room.minPinGapRad) {
      return 'hit_pin';
    }
  }
  return null;
}

function makeInviteCode(existing: Map<string, string>): string {
  for (let i = 0; i < 30; i += 1) {
    const code = `PIN-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    if (!existing.has(code)) return code;
  }
  return `PIN-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export function registerPinWheelRoutes(app: Express, deps: RegisterPinWheelDeps): void {
  const { requireAuth, findAccountById, findAccountByHandle, canInvite, canNotify, pushNotification, logEvent } = deps;

  const rooms = new Map<string, PinWheelRoom>();
  const codeIndex = new Map<string, string>();

  // WebSocket sync (real-time push). REST long-poll stays as a fallback.
  registerMiniGameAccess('pinwheel', {
    isMember: (roomId, userId) => {
      const room = rooms.get(roomId);
      return Boolean(room && room.players.some((p) => p.userId === userId));
    },
    getView: (roomId) => {
      const room = rooms.get(roomId);
      return room ? { room: serialize(room), serverTime: Date.now() } : null;
    },
    touch: (roomId, userId) => {
      const room = rooms.get(roomId);
      const p = room?.players.find((x) => x.userId === userId);
      if (p) p.lastSeen = Date.now();
    },
  });

  const clearPhaseTimer = (room: PinWheelRoom) => {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = undefined;
    }
  };

  const clearTurnTimer = (room: PinWheelRoom) => {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = undefined;
    }
  };

  const clearBotTimer = (room: PinWheelRoom) => {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = undefined;
    }
  };

  const clearAllTimers = (room: PinWheelRoom) => {
    clearPhaseTimer(room);
    clearTurnTimer(room);
    clearBotTimer(room);
  };

  const serialize = (room: PinWheelRoom): PinWheelRoomView => ({
    id: room.id,
    inviteCode: room.inviteCode,
    isPublic: room.isPublic,
    hostUserId: room.hostUserId,
    phase: room.phase,
    round: room.round,
    maxRounds: room.maxRounds,
    roundPoints: room.round,
    baseAngle: room.baseAngle,
    speedRadPerSec: room.speedRadPerSec,
    rotationLimit: ROTATION_LIMIT,
    blades: room.blades,
    pins: room.pins,
    players: room.players.map((p) => ({
      userId: p.userId,
      handle: p.handle,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      level: p.level,
      isVip: p.isVip,
      seat: p.seat,
      score: p.score,
      pinsPlaced: p.pinsPlaced,
      micOn: p.micOn,
    })),
    turnUserId: room.turnUserId,
    turnStartedAt: room.turnStartedAt,
    turnDeadlineAt: room.turnDeadlineAt,
    roundStartsAt: room.roundStartsAt,
    roundOverEndsAt: room.roundOverEndsAt,
    nextRoundVotes: room.nextRoundVotes,
    roundWinnerId: room.roundWinnerId,
    roundLoserId: room.roundLoserId,
    roundEndReason: room.roundEndReason,
    lastCollisionAngle: room.lastCollisionAngle,
    lastCollisionSeat: room.lastCollisionSeat,
    winnerId: room.winnerId,
    forfeitById: room.forfeitById,
    roundHistory: room.roundHistory,
    rematchVotes: room.rematchVotes,
    minPinGapRad: room.minPinGapRad,
    pinBodyHalfRad: room.pinBodyHalfRad,
    serverTime: Date.now(),
    version: room.version,
    updatedAt: room.updatedAt,
  });

  const broadcast = (room: PinWheelRoom) => {
    room.version += 1;
    room.updatedAt = Date.now();
    const payload = { room: serialize(room), serverTime: room.updatedAt };
    const waiters = room.waiters.splice(0, room.waiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      try {
        w.res.json(payload);
      } catch {
        // client disconnected
      }
    }
    // Instant push to WebSocket subscribers (no extra request needed).
    publishMiniGame('pinwheel', room.id, payload.room, payload.serverTime);
  };

  const pruneRooms = () => {
    const now = Date.now();
    for (const [id, r] of rooms.entries()) {
      const idleMs = now - r.updatedAt;
      const expired =
        (r.phase === 'waiting' && idleMs > 10 * 60 * 1000) ||
        idleMs > ROOM_TTL_MS;
      if (expired) {
        clearAllTimers(r);
        for (const w of r.waiters.splice(0, r.waiters.length)) {
          clearTimeout(w.timer);
          try {
            w.res.json({ gone: true });
          } catch {
            // ignore
          }
        }
        closeMiniGameRoom('pinwheel', id);
        codeIndex.delete(r.inviteCode);
        rooms.delete(id);
      }
    }
  };

  const createRoom = (acc: PinWheelAuthAccount, isPublic: boolean): PinWheelRoom => {
    const id = `pw_${crypto.randomBytes(6).toString('hex')}`;
    const inviteCode = makeInviteCode(codeIndex);
    const now = Date.now();
    const cfg = getRoundConfig(1);
    const room: PinWheelRoom = {
      id,
      inviteCode,
      isPublic,
      hostUserId: acc.userId,
      phase: 'waiting',
      round: 1,
      maxRounds: MAX_ROUNDS,
      baseAngle: 0,
      speedRadPerSec: cfg.speedRadPerSec,
      minPinGapRad: degToRad(cfg.minPinGapDeg),
      pinBodyHalfRad: degToRad(cfg.pinBodyHalfDeg),
      blades: generateRoundBlades(1),
      pins: [],
      players: [
        {
          userId: acc.userId,
          handle: acc.handle,
          displayName: acc.displayName || acc.handle,
          avatarUrl: acc.avatarUrl || '',
          level: acc.level || 1,
          isVip: Boolean(acc.isVip),
          seat: 0,
          score: 0,
          pinsPlaced: 0,
          micOn: false,
          lastSeen: now,
        },
      ],
      turnUserId: null,
      turnStartedAt: 0,
      turnDeadlineAt: 0,
      roundStartsAt: 0,
      roundOverEndsAt: 0,
      nextRoundVotes: [],
      roundWinnerId: null,
      roundLoserId: null,
      roundEndReason: null,
      lastCollisionAngle: null,
      lastCollisionSeat: null,
      winnerId: null,
      forfeitById: null,
      roundHistory: [],
      rematchVotes: [],
      version: 1,
      updatedAt: now,
      waiters: [],
    };
    rooms.set(id, room);
    codeIndex.set(inviteCode, id);
    return room;
  };

  const finishRound = (
    room: PinWheelRoom,
    loser: PinWheelPlayerState,
    reason: Exclude<PinWheelEndReason, null>,
    collisionAngle: number | null
  ) => {
    if (room.phase !== 'playing') return;
    clearTurnTimer(room);
    clearBotTimer(room);
    clearPhaseTimer(room);

    const winner = room.players.find((p) => p.userId !== loser.userId);
    const now = Date.now();
    const pts = room.round;

    if (winner) {
      winner.score += pts;
    }

    room.roundWinnerId = winner?.userId ?? null;
    room.roundLoserId = loser.userId;
    room.roundEndReason = reason;
    room.lastCollisionAngle = collisionAngle;
    room.lastCollisionSeat = collisionAngle !== null ? loser.seat : null;
    room.turnUserId = null;

    room.roundHistory.push({
      round: room.round,
      points: pts,
      winnerId: winner?.userId ?? '',
      winnerName: winner?.displayName ?? '',
      loserId: loser.userId,
      loserName: loser.displayName,
      reason,
      totalPins: room.pins.length,
      finishedAt: now,
    });
    logEvent('pinwheel_round_end', {
      roomId: room.id,
      round: room.round,
      reason,
      loserId: loser.userId,
      winnerId: winner?.userId ?? null,
      pins: room.pins.length,
      playingMs: now - (room.roundStartsAt || now),
      turnMs: getTurnDurationMs(room.speedRadPerSec),
    });

    if (room.round >= room.maxRounds) {
      room.phase = 'finished';
      const [p0, p1] = room.players;
      if (p0 && p1) {
        if (p0.score > p1.score) room.winnerId = p0.userId;
        else if (p1.score > p0.score) room.winnerId = p1.userId;
        else room.winnerId = null; // tie
      }
      broadcast(room);
      return;
    }

    room.phase = 'round_over';
    room.nextRoundVotes = [];
    room.roundOverEndsAt = Date.now() + ROUND_OVER_MS;
    broadcast(room);
    const roomId = room.id;
    const nextRound = room.round + 1;
    room.timer = setTimeout(() => {
      const active = rooms.get(roomId);
      if (!active || active.phase !== 'round_over' || active.players.length < 2) return;
      startRoundCountdown(active, nextRound);
    }, ROUND_OVER_MS);
    if (typeof room.timer.unref === 'function') room.timer.unref();
  };

  const armTurnTimer = (room: PinWheelRoom) => {
    clearTurnTimer(room);
    const turnMs = getTurnDurationMs(room.speedRadPerSec);
    const now = Date.now();
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + turnMs;
    const roomId = room.id;
    const expectedRound = room.round;
    const expectedTurnUserId = room.turnUserId;

    room.turnTimer = setTimeout(() => {
      const active = rooms.get(roomId);
      if (
        !active ||
        active.phase !== 'playing' ||
        active.round !== expectedRound ||
        active.turnUserId !== expectedTurnUserId
      ) {
        return;
      }
      const loser = active.players.find((p) => p.userId === expectedTurnUserId);
      if (loser) {
        finishRound(active, loser, 'timeout', null);
      }
    }, turnMs + TURN_DEADLINE_GRACE_MS);
    if (typeof room.turnTimer.unref === 'function') room.turnTimer.unref();
  };

  const applyShot = (
    room: PinWheelRoom,
    player: PinWheelPlayerState,
    roundNum: number,
    clientShotAngle?: number | null
  ): {
    accepted: boolean;
    outcome: 'stuck' | 'hit_blade' | 'hit_pin' | 'ignored';
    angle: number | null;
    angleSource?: 'client' | 'server';
    driftRad?: number;
  } => {
    if (
      room.phase !== 'playing' ||
      roundNum !== room.round ||
      room.turnUserId !== player.userId
    ) {
      return { accepted: false, outcome: 'ignored', angle: null };
    }

    const now = Date.now();
    if (now > room.turnDeadlineAt + TURN_DEADLINE_GRACE_MS) {
      finishRound(room, player, 'timeout', null);
      return { accepted: false, outcome: 'ignored', angle: null };
    }

    // Use the exact angle under the archer's arrow tip when the player tapped — but
    // a stalled mobile request (we measured 2-10s on Iranian links) delivers an angle
    // that is already behind the spinning wheel. Never swallow that shot: if it drifted
    // past the tolerance, land it at the server's current wheel angle instead (the
    // player's own screen shows the same wheel), rather than returning 'ignored'.
    const serverWheelAngle = getWheelAngleAt(room, now);
    const serverLocalAngle = normalizeAngle(LAUNCH_ANGLE - serverWheelAngle);
    let localAngle = serverLocalAngle;
    let angleSource: 'client' | 'server' = 'server';
    let driftRad = 0;
    if (typeof clientShotAngle === 'number' && Number.isFinite(clientShotAngle)) {
      const normalizedClient = normalizeAngle(clientShotAngle);
      const maxDriftRad = Math.min(Math.PI * 0.95, Math.abs(room.speedRadPerSec) * 1.6 + 0.25);
      driftRad = angularDist(normalizedClient, serverLocalAngle);
      if (driftRad <= maxDriftRad) {
        localAngle = normalizedClient;
        angleSource = 'client';
      }
    }

    const collision = checkCollision(room, localAngle);

    if (collision) {
      finishRound(room, player, collision, localAngle);
      return { accepted: true, outcome: collision, angle: localAngle, angleSource, driftRad };
    }

    const pin: PinWheelPin = {
      id: `p_${now}_${room.pins.length}`,
      angle: localAngle,
      ownerId: player.userId,
      seat: player.seat,
      createdAt: now,
    };
    room.pins.push(pin);
    player.pinsPlaced += 1;
    player.lastSeen = now;

    const nextPlayer = room.players.find((p) => p.userId !== player.userId);
    room.turnUserId = nextPlayer ? nextPlayer.userId : player.userId;
    armTurnTimer(room);
    broadcast(room);
    scheduleBotTurnIfNeeded(room);

    return { accepted: true, outcome: 'stuck', angle: localAngle, angleSource, driftRad };
  };

  const scheduleBotTurnIfNeeded = (room: PinWheelRoom) => {
    clearBotTimer(room);
    if (room.phase !== 'playing' || !isPinBotId(room.turnUserId)) return;

    const bot = room.players.find((p) => p.userId === room.turnUserId);
    if (!bot) return;

    const now = Date.now();
    const speed = room.speedRadPerSec;
    const absSpeed = Math.abs(speed);

    // Sample candidate local angles to find safe wide slots
    const safeAngles: number[] = [];
    const SAMPLES = 72;
    for (let i = 0; i < SAMPLES; i += 1) {
      const candidate = (i / SAMPLES) * TWO_PI;
      if (!checkCollision(room, candidate)) {
        // Measure clearance margin to prefer safer centers
        let minMargin = Math.PI;
        for (const b of room.blades) {
          minMargin = Math.min(minMargin, angularDist(candidate, b.angle) - b.halfAngle - room.pinBodyHalfRad);
        }
        for (const p of room.pins) {
          minMargin = Math.min(minMargin, angularDist(candidate, p.angle) - room.minPinGapRad);
        }
        if (minMargin > degToRad(1.8)) {
          safeAngles.push(candidate);
        }
      }
    }

    const willMissIntentionally =
      safeAngles.length === 0 ||
      Math.random() < (room.pins.length >= 10 ? 0.34 : room.round >= 3 ? 0.14 : 0.06);

    const minDelayMs = 420;
    const maxDelayMs = Math.max(minDelayMs + 250, room.turnDeadlineAt - now - 350);
    let delayMs = minDelayMs + Math.random() * Math.min(1800, maxDelayMs - minDelayMs);

    if (!willMissIntentionally && safeAngles.length > 0) {
      const targetLocal = safeAngles[Math.floor(Math.random() * safeAngles.length)];
      const curWheel = getWheelAngleAt(room, now);
      const targetWheel = normalizeAngle(LAUNCH_ANGLE - targetLocal);
      const diff =
        speed > 0
          ? normalizeAngle(targetWheel - curWheel)
          : normalizeAngle(curWheel - targetWheel);
      let timeToAlignMs = (diff / absSpeed) * 1000;
      const oneTurnMs = (TWO_PI / absSpeed) * 1000;
      if (timeToAlignMs < minDelayMs) {
        timeToAlignMs += oneTurnMs;
      }
      if (timeToAlignMs <= maxDelayMs) {
        delayMs = timeToAlignMs;
      }
    }

    const roomId = room.id;
    const expectedRound = room.round;
    const expectedTurnUserId = room.turnUserId;

    room.botTimer = setTimeout(() => {
      const active = rooms.get(roomId);
      if (
        !active ||
        active.phase !== 'playing' ||
        active.round !== expectedRound ||
        active.turnUserId !== expectedTurnUserId
      ) {
        return;
      }
      const activeBot = active.players.find((p) => p.userId === expectedTurnUserId);
      if (!activeBot) return;
      applyShot(active, activeBot, expectedRound);
    }, Math.max(180, Math.round(delayMs)));
    if (typeof room.botTimer.unref === 'function') room.botTimer.unref();
  };

  const startRoundCountdown = (room: PinWheelRoom, roundNum: number) => {
    clearAllTimers(room);
    const cfg = getRoundConfig(roundNum);
    room.round = roundNum;
    room.baseAngle = Math.random() * TWO_PI;
    room.speedRadPerSec = cfg.speedRadPerSec;
    room.minPinGapRad = degToRad(cfg.minPinGapDeg);
    room.pinBodyHalfRad = degToRad(cfg.pinBodyHalfDeg);
    room.blades = generateRoundBlades(roundNum);
    room.pins = [];
    room.roundWinnerId = null;
    room.roundOverEndsAt = 0;
    room.nextRoundVotes = [];
    room.roundLoserId = null;
    room.roundEndReason = null;
    room.lastCollisionAngle = null;
    room.lastCollisionSeat = null;
    room.phase = 'countdown';
    room.roundStartsAt = Date.now() + COUNTDOWN_MS;
    // Alternate who shoots first each round for fairness
    const starterIdx = (roundNum - 1) % Math.max(1, room.players.length);
    room.turnUserId = room.players[starterIdx]?.userId ?? null;
    room.turnStartedAt = 0;
    room.turnDeadlineAt = 0;
    for (const p of room.players) {
      p.pinsPlaced = 0;
    }
    broadcast(room);

    const roomId = room.id;
    room.timer = setTimeout(() => {
      const active = rooms.get(roomId);
      if (!active || active.phase !== 'countdown') return;
      active.phase = 'playing';
      active.roundStartsAt = Date.now();
      active.timer = undefined;
      armTurnTimer(active);
      broadcast(active);
      scheduleBotTurnIfNeeded(active);
    }, COUNTDOWN_MS);
    if (typeof room.timer.unref === 'function') room.timer.unref();
  };

  /* ---------------- HTTP Endpoints ---------------- */

  // 1) Random matchmaking queue
  app.post('/api/pinwheel/matchmake', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const now = Date.now();

    // Check if already waiting in a public room
    for (const r of rooms.values()) {
      if (r.phase === 'waiting' && r.isPublic && r.players.some((p) => p.userId === acc.userId)) {
        res.json({ room: serialize(r), matched: false });
        return;
      }
    }

    // Match with an existing waiting public room
    for (const r of rooms.values()) {
      if (
        r.phase === 'waiting' &&
        r.isPublic &&
        r.players.length === 1 &&
        r.players[0].userId !== acc.userId
      ) {
        r.players.push({
          userId: acc.userId,
          handle: acc.handle,
          displayName: acc.displayName || acc.handle,
          avatarUrl: acc.avatarUrl || '',
          level: acc.level || 1,
          isVip: Boolean(acc.isVip),
          seat: 1,
          score: 0,
          pinsPlaced: 0,
          micOn: false,
          lastSeen: now,
        });
        startRoundCountdown(r, 1);
        logEvent('pinwheel_matched', { roomId: r.id, uid: acc.userId });
        res.json({ room: serialize(r), matched: true });
        return;
      }
    }

    const room = createRoom(acc, true);
    logEvent('pinwheel_queue_created', { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room), matched: false });
  });

  // 2) Create private challenge room
  app.post('/api/pinwheel/create', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const room = createRoom(acc, false);
    res.json({ room: serialize(room) });
  });

  // 3) Join room by inviteCode or roomId
  app.post('/api/pinwheel/join', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const body = (req.body || {}) as { inviteCode?: string; roomId?: string };
    const targetId =
      (body.roomId ? String(body.roomId).trim() : '') ||
      (body.inviteCode ? codeIndex.get(String(body.inviteCode).trim().toUpperCase()) || '' : '');
    const room = targetId ? rooms.get(targetId) : undefined;
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    if (room.players.some((p) => p.userId === acc.userId)) {
      res.json({ room: serialize(room) });
      return;
    }
    if (room.phase !== 'waiting' || room.players.length >= 2) {
      res.status(409).json({ error: 'این اتاق تکمیل شده است.' });
      return;
    }
    room.players.push({
      userId: acc.userId,
      handle: acc.handle,
      displayName: acc.displayName || acc.handle,
      avatarUrl: acc.avatarUrl || '',
      level: acc.level || 1,
      isVip: Boolean(acc.isVip),
      seat: 1,
      score: 0,
      pinsPlaced: 0,
      micOn: false,
      lastSeen: Date.now(),
    });
    startRoundCountdown(room, 1);
    res.json({ room: serialize(room) });
  });

  // 4) Start solo practice duel against the permanent Practice Bot
  app.post('/api/pinwheel/bot', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const room = createRoom(acc, false);
    room.players.push({
      userId: PIN_BOT_USER_ID,
      handle: PIN_BOT_HANDLE,
      displayName: PIN_BOT_NAME,
      avatarUrl: PIN_BOT_AVATAR,
      level: 8,
      isVip: true,
      seat: 1,
      score: 0,
      pinsPlaced: 0,
      micOn: false,
      lastSeen: Date.now(),
    });
    startRoundCountdown(room, 1);
    logEvent('pinwheel_practice_bot', { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room) });
  });

  // 5) Fetch room snapshot
  app.get('/api/pinwheel/rooms/:roomId', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    res.json({ room: serialize(room) });
  });

  // 6) Long-poll for instant updates
  app.get('/api/pinwheel/rooms/:roomId/wait', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.json({ gone: true });
      return;
    }
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    const clientVersion = Number(req.query.version || 0);
    if (room.version > clientVersion) {
      res.json({ room: serialize(room), serverTime: Date.now() });
      return;
    }
    const timer = setTimeout(() => {
      const idx = room.waiters.findIndex((w) => w.res === res);
      if (idx !== -1) room.waiters.splice(idx, 1);
      try {
        res.json({ unchanged: true, serverTime: Date.now() });
      } catch {
        // ignore
      }
    }, 18000);
    if (typeof timer.unref === 'function') timer.unref();
    room.waiters.push({ res, timer });
    req.on('close', () => {
      clearTimeout(timer);
      const idx = room.waiters.findIndex((w) => w.res === res);
      if (idx !== -1) room.waiters.splice(idx, 1);
    });
  });

  // 7) Shoot a pin on the player's turn
  app.post('/api/pinwheel/rooms/:roomId/shoot', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    const { round, shotAngle } = (req.body || {}) as { round?: number; shotAngle?: number };
    const deadlineBefore = room.turnDeadlineAt;
    const phaseBefore = room.phase;
    const roundBefore = room.round;
    const result = applyShot(
      room,
      player,
      Number(round || 0),
      typeof shotAngle === 'number' && Number.isFinite(shotAngle) ? shotAngle : null
    );
    // Timing diagnostics: lateMs = how far past the turn deadline the request reached us.
    logEvent('pinwheel_shoot', {
      roomId: room.id,
      uid: acc.userId,
      round: Number(round || 0),
      accepted: result.accepted,
      outcome: result.outcome,
      angleSource: result.angleSource,
      drift: result.driftRad === undefined ? undefined : Math.round(result.driftRad * 1000) / 1000,
      lateMs: Date.now() - deadlineBefore,
      stayMs: Date.now() - room.turnDeadlineAt,
      phaseBefore,
      roundBefore,
      phaseAfter: room.phase,
    });
    res.json({
      accepted: result.accepted,
      outcome: result.outcome,
      angle: result.angle,
      room: serialize(room),
    });
  });

  // 8) Toggle mic status indicator (real audio flows over /api/rtc/*)
  app.post('/api/pinwheel/rooms/:roomId/mic', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    player.micOn = Boolean((req.body || {}).micOn);
    player.lastSeen = Date.now();
    broadcast(room);
    res.json({ ok: true, room: serialize(room) });
  });

  // 9) Rematch voting (practice bot auto-accepts)
  app.post('/api/pinwheel/rooms/:roomId/rematch', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    if (room.phase !== 'finished' || room.players.length < 2) {
      res.status(409).json({ error: 'بازی مجدد ممکن نیست.' });
      return;
    }
    if (!room.rematchVotes.includes(acc.userId)) {
      room.rematchVotes.push(acc.userId);
    }
    const bot = room.players.find((p) => isPinBotId(p.userId));
    if (bot && !room.rematchVotes.includes(bot.userId)) {
      room.rematchVotes.push(bot.userId);
    }
    if (room.rematchVotes.length >= 2) {
      room.rematchVotes = [];
      room.roundHistory = [];
      room.winnerId = null;
      room.forfeitById = null;
      for (const p of room.players) {
        p.score = 0;
        p.pinsPlaced = 0;
      }
      startRoundCountdown(room, 1);
    } else {
      broadcast(room);
    }
    res.json({ room: serialize(room) });
  });

  // 9b) Vote to skip the 15s round rest and advance immediately when both players agree
  app.post('/api/pinwheel/rooms/:roomId/next-round', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== 'round_over' || room.round >= room.maxRounds || room.players.length < 2) {
      res.json({ room: serialize(room) });
      return;
    }
    if (!room.nextRoundVotes.includes(acc.userId)) {
      room.nextRoundVotes.push(acc.userId);
    }
    const bot = room.players.find((p) => isPinBotId(p.userId));
    if (bot && !room.nextRoundVotes.includes(bot.userId)) {
      room.nextRoundVotes.push(bot.userId);
    }
    if (room.nextRoundVotes.length >= 2) {
      clearPhaseTimer(room);
      startRoundCountdown(room, room.round + 1);
    } else {
      broadcast(room);
    }
    res.json({ room: serialize(room) });
  });

  // 10) Invite a friend via in-app notification
  app.post('/api/pinwheel/rooms/:roomId/invite', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق بازی پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    const body = (req.body || {}) as { userId?: string; handle?: string };
    const target =
      (body.userId ? findAccountById(String(body.userId)) : null) ||
      (body.handle ? findAccountByHandle(String(body.handle)) : null);
    if (!target) {
      res.status(404).json({ error: 'کاربر پیدا نشد.' });
      return;
    }
    if (target.userId === acc.userId) {
      res.status(400).json({ error: 'نمی‌توانید خودتان را دعوت کنید.' });
      return;
    }
    if (!canInvite(target.userId, acc.userId)) {
      res.status(403).json({ error: 'این کاربر اجازه دعوت را باز نگذاشته است.' });
      return;
    }
    const notified = canNotify(target.userId, acc.userId);
    if (notified) {
      pushNotification(target.userId, {
        type: 'TABLE_INVITE',
        fromUserId: acc.userId,
        fromName: acc.displayName || acc.handle,
        roomId: `pinwheel:${room.id}`,
        roomTitle: 'توکر کماندار',
        message: `${acc.displayName || acc.handle} شما را به توکر کماندار دعوت کرد! (کد: ${room.inviteCode})`,
      });
    }
    res.json({ ok: true, notified, target: { userId: target.userId, handle: target.handle } });
  });

  // 11) Leave room (forfeits active match)
  app.post('/api/pinwheel/rooms/:roomId/leave', requireAuth, (req: PinWheelAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    clearAllTimers(room);
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.json({ ok: true });
      return;
    }
    if (room.phase === 'waiting' || room.players.length <= 1) {
      for (const w of room.waiters.splice(0, room.waiters.length)) {
        clearTimeout(w.timer);
        try {
          w.res.json({ gone: true });
        } catch {
          // ignore
        }
      }
      closeMiniGameRoom('pinwheel', room.id);
      codeIndex.delete(room.inviteCode);
      rooms.delete(room.id);
      res.json({ ok: true });
      return;
    }
    const remaining = room.players.find((p) => p.userId !== acc.userId);
    if (room.phase !== 'finished' && remaining) {
      room.phase = 'finished';
      room.winnerId = remaining.userId;
      room.forfeitById = acc.userId;
    }
    broadcast(room);
    res.json({ ok: true });
  });
}
