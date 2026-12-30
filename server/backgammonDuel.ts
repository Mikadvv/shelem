import crypto from 'crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import { closeMiniGameRoom, publishMiniGame, registerMiniGameAccess } from './minigameWs.ts';

export interface BackgammonAuthAccount {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string;
  level?: number;
  isVip?: boolean;
}

export interface BackgammonAuthedRequest extends Request {
  authAccount?: BackgammonAuthAccount;
}

export interface BackgammonMoveStep {
  from: number | 'bar'; // 0..23 or 'bar'
  to: number | 'off';   // 0..23 or 'off'
  die: number;          // 1..6
  hit?: boolean;
}

export interface BackgammonBoardState {
  points: number[];           // length 24; >0 = seat 0 (green, moves 23->0), <0 = seat 1 (gold, moves 0->23)
  bar: [number, number];      // [seat0Bar, seat1Bar]
  borneOff: [number, number]; // [seat0Off, seat1Off]
}

export interface BackgammonPlayerState {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  seat: 0 | 1;
  score: number;
  micOn: boolean;
  lastSeen: number;
}

export type BackgammonWinType = 'normal' | 'mars' | 'black_mars' | 'double_drop' | 'forfeit' | null;

export interface BackgammonRoundResult {
  round: number;
  points: number;
  winType: Exclude<BackgammonWinType, null>;
  winnerId: string;
  winnerName: string;
  loserId: string;
  loserName: string;
  finishedAt: number;
}

export interface BackgammonRoomView {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  targetScore: number;
  points: number[];
  bar: [number, number];
  borneOff: [number, number];
  players: Array<Omit<BackgammonPlayerState, 'lastSeen'>>;
  turnSeat: 0 | 1;
  turnUserId: string | null;
  turnPhase: 'roll' | 'move' | 'blocked' | 'double_response';
  dice: number[];          // e.g. [5, 3] or [4, 4]
  remainingDice: number[]; // dice not yet used in this turn
  doubleValue: number;
  doubleOwnerSeat: 0 | 1 | null;
  doubleOfferPending: boolean;
  doubleOfferedBySeat: 0 | 1 | null;
  doubleCount: number;
  openingRoll: [number, number] | null;
  lastMoveSteps: BackgammonMoveStep[];
  lastMoveSeat: 0 | 1 | null;
  lastMoveId: number;
  turnStartedAt: number;
  turnDeadlineAt: number;
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  roundLoserId: string | null;
  roundWinType: BackgammonWinType;
  roundPoints: number;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: BackgammonRoundResult[];
  rematchVotes: string[];
  serverTime: number;
  version: number;
  updatedAt: number;
}

interface BackgammonWaiter {
  res: Response;
  timer: ReturnType<typeof setTimeout>;
}

interface BackgammonRoom {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  targetScore: number;
  points: number[];
  bar: [number, number];
  borneOff: [number, number];
  players: BackgammonPlayerState[];
  turnSeat: 0 | 1;
  turnPhase: 'roll' | 'move' | 'blocked' | 'double_response';
  dice: number[];
  remainingDice: number[];
  doubleValue: number;
  doubleOwnerSeat: 0 | 1 | null;
  doubleOfferPending: boolean;
  doubleOfferedBySeat: 0 | 1 | null;
  doubleCount: number;
  openingRoll: [number, number] | null;
  lastMoveSteps: BackgammonMoveStep[];
  lastMoveSeat: 0 | 1 | null;
  lastMoveId: number;
  turnStartedAt: number;
  turnDeadlineAt: number;
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  roundLoserId: string | null;
  roundWinType: BackgammonWinType;
  roundPoints: number;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: BackgammonRoundResult[];
  rematchVotes: string[];
  version: number;
  updatedAt: number;
  waiters: BackgammonWaiter[];
  phaseTimer: ReturnType<typeof setTimeout> | null;
  turnTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
}

export interface RegisterBackgammonDeps {
  requireAuth: RequestHandler;
  findAccountById: (userId: string) => BackgammonAuthAccount | null;
  findAccountByHandle: (handle: string) => BackgammonAuthAccount | null;
  canInvite: (targetUserId: string, fromUserId: string) => boolean;
  canNotify: (targetUserId: string, fromUserId: string) => boolean;
  pushNotification: (
    targetUserId: string,
    notif: {
      type: 'TABLE_INVITE';
      fromUserId: string;
      fromName: string;
      roomId: string;
      roomTitle: string;
      message: string;
    }
  ) => void;
  logEvent?: (event: string, data?: Record<string, unknown>) => void;
}

const TARGET_SCORE = 3;
const COUNTDOWN_MS = 2200;
const ROUND_OVER_REST_MS = 15_000;
const TURN_MS = 45_000;
const TURN_GRACE_MS = 6_000;
const BLOCKED_AUTO_PASS_MS = 2_000;
const ROOM_TTL_MS = 30 * 60_000;

const BG_BOT_USER_ID = 'bot_bg_practice';
const BG_BOT_HANDLE = '@tjoker_bg_bot';
const BG_BOT_NAME = 'بات تخته توکر';
const BG_BOT_AVATAR = '/assets/brand/tjoker-backgammon.webp';

function isBgBotId(uid: string | null | undefined): boolean {
  return Boolean(uid && uid.startsWith('bot_bg_'));
}

function makeInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[crypto.randomInt(chars.length)];
  return `BG-${out}`;
}

function rollDie(): number {
  return crypto.randomInt(1, 7);
}

/**
 * Standard Backgammon starting board:
 * - Seat 0 (green, >0): moves 23 -> 0 (home 0..5). Starts: 2 on 23, 5 on 12, 3 on 7, 5 on 5.
 * - Seat 1 (gold,  <0): moves 0 -> 23 (home 18..23). Starts: 2 on 0, 5 on 11, 3 on 16, 5 on 18.
 */
function createInitialBoard(): BackgammonBoardState {
  const points = new Array<number>(24).fill(0);
  points[23] = 2;
  points[12] = 5;
  points[7] = 3;
  points[5] = 5;

  points[0] = -2;
  points[11] = -5;
  points[16] = -3;
  points[18] = -5;

  return { points, bar: [0, 0], borneOff: [0, 0] };
}

function cloneBoard(b: BackgammonBoardState): BackgammonBoardState {
  return {
    points: b.points.slice(),
    bar: [b.bar[0], b.bar[1]],
    borneOff: [b.borneOff[0], b.borneOff[1]],
  };
}

function canBearOff(b: BackgammonBoardState, seat: 0 | 1): boolean {
  if (b.bar[seat] > 0) return false;
  if (seat === 0) {
    for (let i = 6; i < 24; i++) {
      if (b.points[i] > 0) return false;
    }
    return true;
  }
  for (let i = 0; i < 18; i++) {
    if (b.points[i] < 0) return false;
  }
  return true;
}

function furthestHomePoint(b: BackgammonBoardState, seat: 0 | 1): number {
  if (seat === 0) {
    for (let i = 5; i >= 0; i--) {
      if (b.points[i] > 0) return i;
    }
    return -1;
  }
  for (let i = 18; i <= 23; i++) {
    if (b.points[i] < 0) return i;
  }
  return -1;
}

function getSingleDieSteps(b: BackgammonBoardState, seat: 0 | 1, die: number): BackgammonMoveStep[] {
  const sign = seat === 0 ? 1 : -1;
  const oppSign = -sign;
  const steps: BackgammonMoveStep[] = [];

  if (b.bar[seat] > 0) {
    const dest = seat === 0 ? 24 - die : die - 1;
    const val = b.points[dest];
    if (val * oppSign >= 2) return [];
    steps.push({ from: 'bar', to: dest, die, hit: val === oppSign });
    return steps;
  }

  const bearAllowed = canBearOff(b, seat);
  const furthest = bearAllowed ? furthestHomePoint(b, seat) : -1;

  for (let i = 0; i < 24; i++) {
    if (b.points[i] * sign <= 0) continue;
    const dest = seat === 0 ? i - die : i + die;
    if (dest >= 0 && dest < 24) {
      const val = b.points[dest];
      if (val * oppSign >= 2) continue;
      steps.push({ from: i, to: dest, die, hit: val === oppSign });
    } else if (bearAllowed) {
      if (seat === 0) {
        if (dest === -1 || (dest < -1 && i === furthest)) {
          steps.push({ from: i, to: 'off', die, hit: false });
        }
      } else {
        if (dest === 24 || (dest > 24 && i === furthest)) {
          steps.push({ from: i, to: 'off', die, hit: false });
        }
      }
    }
  }
  return steps;
}

function applyStepMut(b: BackgammonBoardState, seat: 0 | 1, step: BackgammonMoveStep): boolean {
  const sign = seat === 0 ? 1 : -1;
  const oppSeat: 0 | 1 = seat === 0 ? 1 : 0;
  const oppSign = -sign;

  if (step.from === 'bar') {
    if (b.bar[seat] <= 0) return false;
    b.bar[seat] -= 1;
  } else {
    if (b.points[step.from] * sign <= 0) return false;
    b.points[step.from] -= sign;
  }

  if (step.to === 'off') {
    b.borneOff[seat] += 1;
    return true;
  }

  const destVal = b.points[step.to];
  if (destVal * oppSign >= 2) return false;
  if (destVal === oppSign) {
    b.points[step.to] = sign;
    b.bar[oppSeat] += 1;
  } else {
    b.points[step.to] += sign;
  }
  return true;
}

function stateSig(b: BackgammonBoardState): string {
  return `${b.bar[0]},${b.bar[1]}|${b.borneOff[0]},${b.borneOff[1]}|${b.points.join(',')}`;
}

/**
 * Generates all legal maximal turn move sequences respecting official Backgammon rules:
 *  - Must play as many dice as legally possible.
 *  - If only one of two distinct dice can be played, must play the higher die.
 */
function findAllMaxTurnSequences(
  initial: BackgammonBoardState,
  seat: 0 | 1,
  dice: number[]
): { maxLen: number; maxDie: number; sequences: BackgammonMoveStep[][] } {
  const uniqueDice = Array.from(new Set(dice)).sort((a, b) => b - a);
  const allSeqs: BackgammonMoveStep[][] = [];
  const seenAtDepth = new Set<string>();
  let bestLen = 0;

  // For doubles (4 moves), cap branching deduplication aggressively so DFS stays <3ms.
  const dfs = (b: BackgammonBoardState, rem: number[], path: BackgammonMoveStep[]) => {
    const remSorted = rem.slice().sort((a, b) => b - a);
    if (path.length > 0 && remSorted.length > 0) {
      const key = `${path.length}:${remSorted.join(',')}:${stateSig(b)}`;
      if (seenAtDepth.has(key)) return;
      seenAtDepth.add(key);
    }

    let moved = false;
    const triedDice = new Set<number>();
    for (let di = 0; di < rem.length; di++) {
      const die = rem[di];
      if (triedDice.has(die)) continue;
      triedDice.add(die);
      const steps = getSingleDieSteps(b, seat, die);
      if (steps.length === 0) continue;
      moved = true;
      const nextRem = rem.slice();
      nextRem.splice(di, 1);
      for (const st of steps) {
        const nb = cloneBoard(b);
        applyStepMut(nb, seat, st);
        path.push(st);
        dfs(nb, nextRem, path);
        path.pop();
        if (allSeqs.length > 600 && bestLen >= rem.length + path.length) {
          // Sufficient candidates for bot scoring while remaining fast.
          break;
        }
      }
    }

    if (!moved) {
      if (path.length > bestLen) bestLen = path.length;
      allSeqs.push(path.slice());
    }
  };

  if (dice.length === 0 || uniqueDice.length === 0) {
    return { maxLen: 0, maxDie: 0, sequences: [[]] };
  }

  dfs(initial, dice, []);

  let filtered = allSeqs.filter((s) => s.length === bestLen);
  let maxDie = 0;
  if (bestLen === 1 && uniqueDice.length > 1) {
    maxDie = Math.max(...filtered.map((s) => s[0].die));
    filtered = filtered.filter((s) => s[0].die === maxDie);
  }
  return { maxLen: bestLen, maxDie, sequences: filtered };
}

function validateTurnSequence(
  initial: BackgammonBoardState,
  seat: 0 | 1,
  dice: number[],
  steps: BackgammonMoveStep[]
): { ok: true; nextBoard: BackgammonBoardState; normalized: BackgammonMoveStep[] } | { ok: false; error: string } {
  const { maxLen, maxDie } = findAllMaxTurnSequences(initial, seat, dice);

  if (maxLen === 0) {
    if (steps.length === 0) {
      return { ok: true, nextBoard: cloneBoard(initial), normalized: [] };
    }
    return { ok: false, error: 'هیچ حرکت مجازی وجود ندارد.' };
  }

  if (steps.length !== maxLen) {
    return { ok: false, error: 'باید حداکثر تعداد تاس‌های قابل‌اجرا را بازی کنید.' };
  }
  if (maxLen === 1 && maxDie > 0 && steps[0].die !== maxDie) {
    return { ok: false, error: 'باید تاس بزرگ‌تر را بازی کنید.' };
  }

  const b = cloneBoard(initial);
  const rem = dice.slice();
  const normalized: BackgammonMoveStep[] = [];

  for (const st of steps) {
    const die = Number(st.die);
    const di = rem.indexOf(die);
    if (di === -1) return { ok: false, error: 'مقدار تاس نامعتبر است.' };
    const legal = getSingleDieSteps(b, seat, die);
    const match = legal.find((l) => l.from === st.from && l.to === st.to && l.die === die);
    if (!match) return { ok: false, error: 'حرکت انتخاب‌شده مجاز نیست.' };
    applyStepMut(b, seat, match);
    normalized.push(match);
    rem.splice(di, 1);
  }

  return { ok: true, nextBoard: b, normalized };
}

/**
 * Evaluates a candidate board state from `seat`'s perspective for the Practice Bot.
 */
function evaluateBoard(b: BackgammonBoardState, seat: 0 | 1): number {
  const sign = seat === 0 ? 1 : -1;
  const oppSeat: 0 | 1 = seat === 0 ? 1 : 0;
  const oppSign = -sign;

  if (b.borneOff[seat] >= 15) return 100000;

  let score = 0;
  score += b.borneOff[seat] * 26;
  score += b.bar[oppSeat] * 22;
  score -= b.bar[seat] * 30;

  let pip = b.bar[seat] * 25;
  let oppPip = b.bar[oppSeat] * 25;
  let homeAnchors = 0;

  for (let i = 0; i < 24; i++) {
    const v = b.points[i];
    if (v * sign > 0) {
      const cnt = Math.abs(v);
      const dist = seat === 0 ? i + 1 : 24 - i;
      pip += cnt * dist;
      const inHome = seat === 0 ? i <= 5 : i >= 18;
      if (cnt >= 2) {
        score += inHome ? 14 : 8.5;
        if (inHome) homeAnchors += 1;
        // Prefer stacking 2-3 checkers rather than over-stacking
        if (cnt > 4) score -= (cnt - 4) * 2.2;
      } else {
        // Blot exposure risk based on opponent position
        const danger = inHome ? 9.5 : 6.0;
        score -= danger;
      }
    } else if (v * oppSign > 0) {
      const cnt = Math.abs(v);
      const dist = oppSeat === 0 ? i + 1 : 24 - i;
      oppPip += cnt * dist;
    }
  }

  // Pip race advantage
  score += (oppPip - pip) * 0.48;
  score += homeAnchors * 3.0;
  // Tiny jitter so bot games stay lively and varied
  score += (crypto.randomInt(100) / 100) * 0.6;
  return score;
}

function pickBotMove(b: BackgammonBoardState, seat: 0 | 1, dice: number[]): BackgammonMoveStep[] {
  const { sequences } = findAllMaxTurnSequences(b, seat, dice);
  if (sequences.length === 0) return [];
  let best = sequences[0];
  let bestScore = -Infinity;
  for (const seq of sequences) {
    const nb = cloneBoard(b);
    for (const st of seq) applyStepMut(nb, seat, st);
    const sc = evaluateBoard(nb, seat);
    if (sc > bestScore) {
      bestScore = sc;
      best = seq;
    }
  }
  return best;
}

function computeWinTypeAndPoints(
  b: BackgammonBoardState,
  winnerSeat: 0 | 1
): { winType: 'normal' | 'mars' | 'black_mars'; points: number } {
  const loserSeat: 0 | 1 = winnerSeat === 0 ? 1 : 0;
  if (b.borneOff[loserSeat] > 0) {
    return { winType: 'normal', points: 1 };
  }
  const hasLoserInWinnerHome =
    b.bar[loserSeat] > 0 ||
    (winnerSeat === 0
      ? b.points.slice(0, 6).some((v) => v < 0)
      : b.points.slice(18, 24).some((v) => v > 0));
  if (hasLoserInWinnerHome) {
    return { winType: 'black_mars', points: 3 };
  }
  return { winType: 'mars', points: 2 };
}

function computeServerPipCount(b: BackgammonBoardState, seat: 0 | 1): number {
  let pips = b.bar[seat] * 25;
  for (let i = 0; i < 24; i++) {
    const v = b.points[i];
    if (seat === 0 && v > 0) pips += v * (i + 1);
    else if (seat === 1 && v < 0) pips += Math.abs(v) * (24 - i);
  }
  return pips;
}

export function registerBackgammonRoutes(app: Express, deps: RegisterBackgammonDeps): void {
  const { requireAuth, findAccountById, findAccountByHandle, canInvite, canNotify, pushNotification, logEvent } = deps;

  const rooms = new Map<string, BackgammonRoom>();
  const codeIndex = new Map<string, string>();

  const serialize = (room: BackgammonRoom): BackgammonRoomView => ({
    id: room.id,
    inviteCode: room.inviteCode,
    isPublic: room.isPublic,
    hostUserId: room.hostUserId,
    phase: room.phase,
    round: room.round,
    targetScore: room.targetScore,
    points: room.points.slice(),
    bar: [room.bar[0], room.bar[1]],
    borneOff: [room.borneOff[0], room.borneOff[1]],
    players: room.players.map((p) => ({
      userId: p.userId,
      handle: p.handle,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      level: p.level,
      isVip: p.isVip,
      seat: p.seat,
      score: p.score,
      micOn: p.micOn,
    })),
    turnSeat: room.turnSeat,
    turnUserId: room.players.find((p) => p.seat === room.turnSeat)?.userId || null,
    turnPhase: room.turnPhase,
    dice: room.dice.slice(),
    remainingDice: room.remainingDice.slice(),
    doubleValue: room.doubleValue,
    doubleOwnerSeat: room.doubleOwnerSeat,
    doubleOfferPending: room.doubleOfferPending,
    doubleOfferedBySeat: room.doubleOfferedBySeat,
    doubleCount: room.doubleCount,
    openingRoll: room.openingRoll ? [room.openingRoll[0], room.openingRoll[1]] : null,
    lastMoveSteps: room.lastMoveSteps.slice(),
    lastMoveSeat: room.lastMoveSeat,
    lastMoveId: room.lastMoveId,
    turnStartedAt: room.turnStartedAt,
    turnDeadlineAt: room.turnDeadlineAt,
    roundStartsAt: room.roundStartsAt,
    roundOverEndsAt: room.roundOverEndsAt,
    nextRoundVotes: room.nextRoundVotes.slice(),
    roundWinnerId: room.roundWinnerId,
    roundLoserId: room.roundLoserId,
    roundWinType: room.roundWinType,
    roundPoints: room.roundPoints,
    winnerId: room.winnerId,
    forfeitById: room.forfeitById,
    roundHistory: room.roundHistory.slice(),
    rematchVotes: room.rematchVotes.slice(),
    serverTime: Date.now(),
    version: room.version,
    updatedAt: room.updatedAt,
  });

  // Wire into the shared WebSocket hub (`/api/minigame-ws`)
  registerMiniGameAccess('backgammon', {
    isMember: (roomId, userId) => {
      const r = rooms.get(roomId);
      return Boolean(r && r.players.some((p) => p.userId === userId));
    },
    getView: (roomId) => {
      const r = rooms.get(roomId);
      if (!r) return null;
      return { room: serialize(r), serverTime: Date.now() };
    },
    touch: (roomId, userId) => {
      const p = rooms.get(roomId)?.players.find((x) => x.userId === userId);
      if (p) p.lastSeen = Date.now();
    },
  });

  const clearPhaseTimer = (room: BackgammonRoom) => {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
  };
  const clearTurnTimer = (room: BackgammonRoom) => {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
  };
  const clearBotTimer = (room: BackgammonRoom) => {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  };
  const clearAllTimers = (room: BackgammonRoom) => {
    clearPhaseTimer(room);
    clearTurnTimer(room);
    clearBotTimer(room);
  };

  const broadcast = (room: BackgammonRoom) => {
    room.version += 1;
    room.updatedAt = Date.now();
    const payload = { room: serialize(room), serverTime: Date.now() };
    const waiters = room.waiters.splice(0, room.waiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      try {
        w.res.json(payload);
      } catch {
        // client disconnected
      }
    }
    publishMiniGame('backgammon', room.id, payload.room, payload.serverTime);
  };

  const pruneRooms = () => {
    const now = Date.now();
    for (const [id, r] of rooms.entries()) {
      if (now - r.updatedAt > ROOM_TTL_MS) {
        clearAllTimers(r);
        for (const w of r.waiters.splice(0, r.waiters.length)) {
          clearTimeout(w.timer);
          try {
            w.res.json({ gone: true });
          } catch {
            // ignore
          }
        }
        codeIndex.delete(r.inviteCode);
        rooms.delete(id);
        closeMiniGameRoom('backgammon', id);
      }
    }
  };

  const createRoom = (acc: BackgammonAuthAccount, isPublic: boolean): BackgammonRoom => {
    const id = `bg_${crypto.randomBytes(6).toString('hex')}`;
    let inviteCode = makeInviteCode();
    while (codeIndex.has(inviteCode)) inviteCode = makeInviteCode();
    const board = createInitialBoard();
    const now = Date.now();
    const room: BackgammonRoom = {
      id,
      inviteCode,
      isPublic,
      hostUserId: acc.userId,
      phase: 'waiting',
      round: 1,
      targetScore: TARGET_SCORE,
      points: board.points,
      bar: board.bar,
      borneOff: board.borneOff,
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
          micOn: false,
          lastSeen: now,
        },
      ],
      turnSeat: 0,
      turnPhase: 'roll',
      dice: [],
      remainingDice: [],
      doubleValue: 1,
      doubleOwnerSeat: null,
      doubleOfferPending: false,
      doubleOfferedBySeat: null,
      doubleCount: 0,
      openingRoll: null,
      lastMoveSteps: [],
      lastMoveSeat: null,
      lastMoveId: 0,
      turnStartedAt: 0,
      turnDeadlineAt: 0,
      roundStartsAt: 0,
      roundOverEndsAt: 0,
      nextRoundVotes: [],
      roundWinnerId: null,
      roundLoserId: null,
      roundWinType: null,
      roundPoints: 0,
      winnerId: null,
      forfeitById: null,
      roundHistory: [],
      rematchVotes: [],
      version: 1,
      updatedAt: now,
      waiters: [],
      phaseTimer: null,
      turnTimer: null,
      botTimer: null,
    };
    rooms.set(id, room);
    codeIndex.set(inviteCode, id);
    return room;
  };

  const finishRound = (
    room: BackgammonRoom,
    winner: BackgammonPlayerState,
    winType: Exclude<BackgammonWinType, null>,
    points: number
  ) => {
    clearTurnTimer(room);
    clearBotTimer(room);
    clearPhaseTimer(room);
    const loser = room.players.find((p) => p.userId !== winner.userId);
    winner.score += points;
    room.roundWinnerId = winner.userId;
    room.roundLoserId = loser?.userId || null;
    room.roundWinType = winType;
    room.roundPoints = points;
    room.roundHistory.push({
      round: room.round,
      points,
      winType,
      winnerId: winner.userId,
      winnerName: winner.displayName,
      loserId: loser?.userId || '',
      loserName: loser?.displayName || '',
      finishedAt: Date.now(),
    });
    room.nextRoundVotes = [];

    logEvent?.('backgammon_round_end', {
      roomId: room.id,
      round: room.round,
      winType,
      points,
      winnerId: winner.userId,
    });

    if (winner.score >= room.targetScore || winType === 'forfeit') {
      room.phase = 'finished';
      room.winnerId = winner.userId;
      room.roundOverEndsAt = 0;
      broadcast(room);
      return;
    }

    room.phase = 'round_over';
    room.roundOverEndsAt = Date.now() + ROUND_OVER_REST_MS;
    broadcast(room);
    room.phaseTimer = setTimeout(() => {
      if (room.phase !== 'round_over') return;
      startRoundCountdown(room, room.round + 1);
    }, ROUND_OVER_REST_MS);
    if (typeof room.phaseTimer.unref === 'function') room.phaseTimer.unref();
  };

  const switchTurnTo = (room: BackgammonRoom, nextSeat: 0 | 1) => {
    clearTurnTimer(room);
    clearBotTimer(room);
    const now = Date.now();
    room.turnSeat = nextSeat;
    room.turnPhase = 'roll';
    room.dice = [];
    room.remainingDice = [];
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + TURN_MS;
    armTurnTimer(room);
    broadcast(room);
    scheduleBotIfNeeded(room);
  };

  const performRollForCurrentTurn = (room: BackgammonRoom) => {
    const d1 = rollDie();
    const d2 = rollDie();
    const dice = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
    const now = Date.now();
    room.dice = [d1, d2];
    room.remainingDice = dice;
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + TURN_MS;

    const { maxLen } = findAllMaxTurnSequences(
      { points: room.points, bar: room.bar, borneOff: room.borneOff },
      room.turnSeat,
      dice
    );

    if (maxLen === 0) {
      room.turnPhase = 'blocked';
      clearTurnTimer(room);
      clearBotTimer(room);
      broadcast(room);
      room.phaseTimer = setTimeout(() => {
        if (room.phase !== 'playing' || room.turnPhase !== 'blocked') return;
        switchTurnTo(room, room.turnSeat === 0 ? 1 : 0);
      }, BLOCKED_AUTO_PASS_MS);
      if (typeof room.phaseTimer.unref === 'function') room.phaseTimer.unref();
      return;
    }

    room.turnPhase = 'move';
    armTurnTimer(room);
    broadcast(room);
    scheduleBotIfNeeded(room);
  };

  const commitTurnMove = (room: BackgammonRoom, seat: 0 | 1, steps: BackgammonMoveStep[]) => {
    const res = validateTurnSequence(
      { points: room.points, bar: room.bar, borneOff: room.borneOff },
      seat,
      room.remainingDice,
      steps
    );
    if (!res.ok) return res;

    room.points = res.nextBoard.points;
    room.bar = res.nextBoard.bar;
    room.borneOff = res.nextBoard.borneOff;
    room.lastMoveSteps = res.normalized;
    room.lastMoveSeat = seat;
    room.lastMoveId += 1;

    if (room.borneOff[seat] >= 15) {
      const winner = room.players.find((p) => p.seat === seat);
      if (winner) {
        const { winType, points } = computeWinTypeAndPoints(
          { points: room.points, bar: room.bar, borneOff: room.borneOff },
          seat
        );
        finishRound(room, winner, winType, points * room.doubleValue);
        return { ok: true as const };
      }
    }

    switchTurnTo(room, seat === 0 ? 1 : 0);
    return { ok: true as const };
  };

  const resolveDoubleResponse = (room: BackgammonRoom, responderSeat: 0 | 1, accept: boolean) => {
    const offererSeat = room.doubleOfferedBySeat;
    if (offererSeat === null || responderSeat === offererSeat) return;
    clearTurnTimer(room);
    clearBotTimer(room);
    if (!accept) {
      const winner = room.players.find((p) => p.seat === offererSeat);
      const stake = room.doubleValue;
      room.doubleOfferPending = false;
      room.doubleOfferedBySeat = null;
      if (winner) {
        finishRound(room, winner, 'double_drop', stake);
      }
      return;
    }
    room.doubleValue = Math.min(64, room.doubleValue * 2);
    room.doubleCount += 1;
    room.doubleOwnerSeat = responderSeat;
    room.doubleOfferPending = false;
    room.doubleOfferedBySeat = null;
    room.turnSeat = offererSeat;
    room.turnPhase = 'roll';
    const now = Date.now();
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + TURN_MS;
    armTurnTimer(room);
    broadcast(room);
    scheduleBotIfNeeded(room);
  };

  const armTurnTimer = (room: BackgammonRoom) => {
    clearTurnTimer(room);
    const delay = Math.max(1000, room.turnDeadlineAt - Date.now() + TURN_GRACE_MS);
    const expectedTurnStart = room.turnStartedAt;
    room.turnTimer = setTimeout(() => {
      if (room.phase !== 'playing' || room.turnStartedAt !== expectedTurnStart) return;
      if (room.turnPhase === 'double_response' && room.doubleOfferPending && room.doubleOfferedBySeat !== null) {
        const responderSeat: 0 | 1 = room.doubleOfferedBySeat === 0 ? 1 : 0;
        resolveDoubleResponse(room, responderSeat, false);
      } else if (room.turnPhase === 'roll') {
        performRollForCurrentTurn(room);
      } else if (room.turnPhase === 'move') {
        const autoSteps = pickBotMove(
          { points: room.points, bar: room.bar, borneOff: room.borneOff },
          room.turnSeat,
          room.remainingDice
        );
        commitTurnMove(room, room.turnSeat, autoSteps);
      }
    }, delay);
    if (typeof room.turnTimer.unref === 'function') room.turnTimer.unref();
  };

  const scheduleBotIfNeeded = (room: BackgammonRoom) => {
    clearBotTimer(room);
    if (room.phase !== 'playing') return;
    const cur = room.players.find((p) => p.seat === room.turnSeat);
    if (!cur || !isBgBotId(cur.userId)) return;

    if (room.turnPhase === 'roll') {
      room.botTimer = setTimeout(() => {
        if (room.phase !== 'playing' || room.turnSeat !== cur.seat || room.turnPhase !== 'roll') return;
        performRollForCurrentTurn(room);
      }, 950);
      if (typeof room.botTimer.unref === 'function') room.botTimer.unref();
    } else if (room.turnPhase === 'move') {
      room.botTimer = setTimeout(() => {
        if (room.phase !== 'playing' || room.turnSeat !== cur.seat || room.turnPhase !== 'move') return;
        const botSteps = pickBotMove(
          { points: room.points, bar: room.bar, borneOff: room.borneOff },
          cur.seat,
          room.remainingDice
        );
        commitTurnMove(room, cur.seat, botSteps);
      }, 1350);
      if (typeof room.botTimer.unref === 'function') room.botTimer.unref();
    }
  };

  const startRoundCountdown = (room: BackgammonRoom, roundNum: number) => {
    clearAllTimers(room);
    const board = createInitialBoard();
    let d0 = rollDie();
    let d1 = rollDie();
    while (d0 === d1) {
      d0 = rollDie();
      d1 = rollDie();
    }
    const starter: 0 | 1 = d0 > d1 ? 0 : 1;

    room.phase = 'countdown';
    room.round = roundNum;
    room.points = board.points;
    room.bar = board.bar;
    room.borneOff = board.borneOff;
    room.openingRoll = [d0, d1];
    room.turnSeat = starter;
    room.dice = [d0, d1];
    room.remainingDice = [d0, d1];
    room.turnPhase = 'move';
    room.doubleValue = 1;
    room.doubleOwnerSeat = null;
    room.doubleOfferPending = false;
    room.doubleOfferedBySeat = null;
    room.doubleCount = 0;
    room.lastMoveSteps = [];
    room.lastMoveSeat = null;
    room.roundWinnerId = null;
    room.roundLoserId = null;
    room.roundWinType = null;
    room.roundPoints = 0;
    room.nextRoundVotes = [];
    room.roundOverEndsAt = 0;
    room.roundStartsAt = Date.now() + COUNTDOWN_MS;
    broadcast(room);

    room.phaseTimer = setTimeout(() => {
      if (room.phase !== 'countdown' || room.round !== roundNum) return;
      room.phase = 'playing';
      const now = Date.now();
      room.turnStartedAt = now;
      room.turnDeadlineAt = now + TURN_MS;
      const { maxLen } = findAllMaxTurnSequences(
        { points: room.points, bar: room.bar, borneOff: room.borneOff },
        room.turnSeat,
        room.remainingDice
      );
      if (maxLen === 0) {
        room.turnPhase = 'blocked';
        broadcast(room);
        room.phaseTimer = setTimeout(() => {
          if (room.phase === 'playing' && room.turnPhase === 'blocked') {
            switchTurnTo(room, room.turnSeat === 0 ? 1 : 0);
          }
        }, BLOCKED_AUTO_PASS_MS);
        return;
      }
      armTurnTimer(room);
      broadcast(room);
      scheduleBotIfNeeded(room);
    }, COUNTDOWN_MS);
    if (typeof room.phaseTimer.unref === 'function') room.phaseTimer.unref();
  };

  /* ---------------- HTTP Endpoints ---------------- */

  // 1) Random matchmaking
  app.post('/api/backgammon/matchmake', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const now = Date.now();

    for (const r of rooms.values()) {
      if (r.phase === 'waiting' && r.isPublic && r.players.some((p) => p.userId === acc.userId)) {
        res.json({ room: serialize(r), matched: false });
        return;
      }
    }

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
          micOn: false,
          lastSeen: now,
        });
        startRoundCountdown(r, 1);
        logEvent?.('backgammon_matched', { roomId: r.id, uid: acc.userId });
        res.json({ room: serialize(r), matched: true });
        return;
      }
    }

    const room = createRoom(acc, true);
    logEvent?.('backgammon_queue_created', { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room), matched: false });
  });

  // 2) Create private challenge room
  app.post('/api/backgammon/create', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const room = createRoom(acc, false);
    res.json({ room: serialize(room) });
  });

  // 3) Join by inviteCode or roomId
  app.post('/api/backgammon/join', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
      micOn: false,
      lastSeen: Date.now(),
    });
    startRoundCountdown(room, 1);
    res.json({ room: serialize(room) });
  });

  // 4) Start Practice Bot duel (PERMANENT — do not remove)
  app.post('/api/backgammon/bot', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
    pruneRooms();
    const acc = req.authAccount!;
    const room = createRoom(acc, false);
    room.players.push({
      userId: BG_BOT_USER_ID,
      handle: BG_BOT_HANDLE,
      displayName: BG_BOT_NAME,
      avatarUrl: BG_BOT_AVATAR,
      level: 10,
      isVip: true,
      seat: 1,
      score: 0,
      micOn: false,
      lastSeen: Date.now(),
    });
    startRoundCountdown(room, 1);
    logEvent?.('backgammon_practice_bot', { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room) });
  });

  // 5) Room snapshot
  app.get('/api/backgammon/rooms/:roomId', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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

  // 6) Long-poll fallback
  app.get('/api/backgammon/rooms/:roomId/wait', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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

  // 7) Roll dice on player's turn
  app.post('/api/backgammon/rooms/:roomId/roll', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
    if (room.phase !== 'playing' || room.turnSeat !== player.seat || room.turnPhase !== 'roll') {
      res.status(409).json({ error: 'الان نوبت تاس انداختن نیست.', room: serialize(room) });
      return;
    }
    performRollForCurrentTurn(room);
    res.json({ ok: true, room: serialize(room) });
  });

  // 7b) Offer doubling cube before rolling dice
  app.post('/api/backgammon/rooms/:roomId/double', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
    if (
      room.phase !== 'playing' ||
      room.turnSeat !== player.seat ||
      room.turnPhase !== 'roll' ||
      room.doubleOfferPending ||
      room.doubleValue >= 64 ||
      (room.doubleOwnerSeat !== null && room.doubleOwnerSeat !== player.seat)
    ) {
      res.status(409).json({ error: 'الان امکان پیشنهاد دوبل وجود ندارد.', room: serialize(room) });
      return;
    }
    clearTurnTimer(room);
    clearBotTimer(room);
    room.doubleOfferPending = true;
    room.doubleOfferedBySeat = player.seat;
    room.turnPhase = 'double_response';
    const now = Date.now();
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + 25_000;
    armTurnTimer(room);
    broadcast(room);

    // If rival is Practice Bot, answer intelligently after a brief pause
    const bot = room.players.find((p) => isBgBotId(p.userId) && p.seat !== player.seat);
    if (bot) {
      room.botTimer = setTimeout(() => {
        if (room.phase !== 'playing' || !room.doubleOfferPending || room.doubleOfferedBySeat !== player.seat) return;
        const boardState: BackgammonBoardState = {
          points: room.points,
          bar: room.bar,
          borneOff: room.borneOff,
        };
        const botPip = computeServerPipCount(boardState, bot.seat);
        const oppPip = computeServerPipCount(boardState, player.seat);
        const shouldAccept = botPip <= oppPip + 28;
        resolveDoubleResponse(room, bot.seat, shouldAccept);
      }, 1150);
      if (typeof room.botTimer.unref === 'function') room.botTimer.unref();
    }

    res.json({ ok: true, room: serialize(room) });
  });

  // 7c) Accept or decline opponent's double offer
  app.post('/api/backgammon/rooms/:roomId/double-respond', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
    if (
      room.phase !== 'playing' ||
      !room.doubleOfferPending ||
      room.doubleOfferedBySeat === null ||
      room.doubleOfferedBySeat === player.seat
    ) {
      res.status(409).json({ error: 'پیشنهاد دوبلی برای پاسخ وجود ندارد.', room: serialize(room) });
      return;
    }
    const accept = Boolean((req.body || {}).accept);
    resolveDoubleResponse(room, player.seat, accept);
    res.json({ ok: true, room: serialize(room) });
  });

  // 8) Confirm complete move sequence for current turn
  app.post('/api/backgammon/rooms/:roomId/move', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
    if (room.phase !== 'playing' || room.turnSeat !== player.seat || room.turnPhase !== 'move') {
      res.status(409).json({ error: 'الان نوبت حرکت نیست.', room: serialize(room) });
      return;
    }
    const rawSteps = Array.isArray((req.body || {}).steps) ? ((req.body || {}).steps as BackgammonMoveStep[]) : [];
    const result = commitTurnMove(room, player.seat, rawSteps);
    if (!result.ok) {
      res.status(400).json({ error: result.error, room: serialize(room) });
      return;
    }
    res.json({ ok: true, room: serialize(room) });
  });

  // 9) Mic status indicator
  app.post('/api/backgammon/rooms/:roomId/mic', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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

  // 10) Vote to skip 15s round rest
  app.post('/api/backgammon/rooms/:roomId/next-round', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
    if (room.phase !== 'round_over' || room.players.length < 2) {
      res.json({ room: serialize(room) });
      return;
    }
    if (!room.nextRoundVotes.includes(acc.userId)) {
      room.nextRoundVotes.push(acc.userId);
    }
    const bot = room.players.find((p) => isBgBotId(p.userId));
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

  // 11) Rematch
  app.post('/api/backgammon/rooms/:roomId/rematch', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
    const bot = room.players.find((p) => isBgBotId(p.userId));
    if (bot && !room.rematchVotes.includes(bot.userId)) {
      room.rematchVotes.push(bot.userId);
    }
    if (room.rematchVotes.length >= 2) {
      room.rematchVotes = [];
      room.roundHistory = [];
      room.winnerId = null;
      room.forfeitById = null;
      for (const p of room.players) p.score = 0;
      startRoundCountdown(room, 1);
    } else {
      broadcast(room);
    }
    res.json({ room: serialize(room) });
  });

  // 12) Invite friend
  app.post('/api/backgammon/rooms/:roomId/invite', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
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
      res.status(403).json({ error: 'تنظیمات حریم خصوصی این کاربر اجازه دعوت نمی‌دهد.' });
      return;
    }
    const notified = canNotify(target.userId, acc.userId);
    if (notified) {
      pushNotification(target.userId, {
        type: 'TABLE_INVITE',
        fromUserId: acc.userId,
        fromName: acc.displayName || acc.handle,
        roomId: `backgammon:${room.id}`,
        roomTitle: 'تخته نرد آنلاین',
        message: `${acc.displayName || acc.handle} شما را به یک مسابقه تخته نرد دعوت کرد! (کد: ${room.inviteCode})`,
      });
    }
    res.json({ ok: true, notified, target: { userId: target.userId, handle: target.handle } });
  });

  // 13) Leave / forfeit
  app.post('/api/backgammon/rooms/:roomId/leave', requireAuth, (req: BackgammonAuthedRequest, res: Response) => {
    const room = rooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    const acc = req.authAccount!;
    const idx = room.players.findIndex((p) => p.userId === acc.userId);
    if (idx === -1) {
      res.json({ ok: true });
      return;
    }
    if (room.phase === 'waiting' || room.players.length < 2) {
      clearAllTimers(room);
      codeIndex.delete(room.inviteCode);
      rooms.delete(room.id);
      closeMiniGameRoom('backgammon', room.id);
      res.json({ ok: true });
      return;
    }
    if (room.phase === 'countdown' || room.phase === 'playing' || room.phase === 'round_over') {
      const winner = room.players.find((p) => p.userId !== acc.userId);
      if (winner) {
        room.forfeitById = acc.userId;
        finishRound(room, winner, 'forfeit', 1);
      }
    }
    res.json({ ok: true });
  });
}
