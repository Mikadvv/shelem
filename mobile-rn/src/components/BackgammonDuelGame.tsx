import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  type BackgammonMoveStep,
  type BackgammonPlayerState,
  type BackgammonRoomView,
  backgammonCreateRoom,
  backgammonInviteFriend,
  backgammonJoinRoom,
  backgammonLeaveRoom,
  backgammonMatchmake,
  backgammonMove,
  backgammonReadyNextRound,
  backgammonRequestRematch,
  backgammonRoll,
  backgammonSetMic,
  backgammonStartPracticeBot,
  backgammonWaitRoom,
} from '../api/client';
import { useMiniGameRoomSync } from '../api/minigameSocket';
import { APP_CONFIG } from '../config/env';
import { uiAsset } from '../data/tables';
import { useI18n } from '../i18n';
import { stopSharedRawStream, useLiveSeatMedia } from '../media/LiveMediaBridge';
import type { FriendItem, UserAccount } from '../types';
import type { PublicPlayerInspectPayload } from './ExtraModals';

export interface BackgammonDuelGameProps {
  user: UserAccount;
  friends?: FriendItem[];
  initialInviteCode?: string | null;
  initialRoomId?: string | null;
  onInspectPlayer?: (player: PublicPlayerInspectPayload) => void;
  onRequestAuth?: () => void;
  onClose: () => void;
}

interface BoardState {
  points: number[];
  bar: [number, number];
  borneOff: [number, number];
}

// Calibrated directly against public/assets/brand/bg-board.webp (724 x 834)
const BOARD_ASPECT = 834 / 724;
const LEFT_COL_PCT = [9.12, 15.75, 22.38, 29.01, 35.64, 42.27];
const RIGHT_COL_PCT = [57.11, 63.60, 70.30, 77.00, 83.85, 90.61];
const BAR_CENTER_PCT = 49.7;
const TOP_BASE_PCT = 6.2;
const BOT_BASE_PCT = 90.0;
const CHECKER_DIAM_PCT = 6.15;

// Die pip positions in a 40x40 viewBox
const PIP_MAP: Record<number, Array<[number, number]>> = {
  1: [[20, 20]],
  2: [[11, 11], [29, 29]],
  3: [[11, 11], [20, 20], [29, 29]],
  4: [[11, 11], [29, 11], [11, 29], [29, 29]],
  5: [[11, 11], [29, 11], [20, 20], [11, 29], [29, 29]],
  6: [[11, 9.5], [29, 9.5], [11, 20], [29, 20], [11, 30.5], [29, 30.5]],
};

/* ---------------- Local Mirror of Official Backgammon Rules for Instant Staging ---------------- */
function cloneBoard(b: BoardState): BoardState {
  return {
    points: b.points.slice(),
    bar: [b.bar[0], b.bar[1]],
    borneOff: [b.borneOff[0], b.borneOff[1]],
  };
}

function canBearOff(b: BoardState, seat: 0 | 1): boolean {
  if (b.bar[seat] > 0) return false;
  if (seat === 0) {
    for (let i = 6; i < 24; i++) if (b.points[i] > 0) return false;
    return true;
  }
  for (let i = 0; i < 18; i++) if (b.points[i] < 0) return false;
  return true;
}

function furthestHomePoint(b: BoardState, seat: 0 | 1): number {
  if (seat === 0) {
    for (let i = 5; i >= 0; i--) if (b.points[i] > 0) return i;
    return -1;
  }
  for (let i = 18; i <= 23; i++) if (b.points[i] < 0) return i;
  return -1;
}

function getSingleDieSteps(b: BoardState, seat: 0 | 1, die: number): BackgammonMoveStep[] {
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

function applyStepMut(b: BoardState, seat: 0 | 1, step: BackgammonMoveStep): void {
  const sign = seat === 0 ? 1 : -1;
  const oppSeat: 0 | 1 = seat === 0 ? 1 : 0;
  const oppSign = -sign;

  if (step.from === 'bar') {
    b.bar[seat] = Math.max(0, b.bar[seat] - 1);
  } else {
    b.points[step.from] -= sign;
  }
  if (step.to === 'off') {
    b.borneOff[seat] += 1;
    return;
  }
  if (b.points[step.to] === oppSign) {
    b.points[step.to] = sign;
    b.bar[oppSeat] += 1;
  } else {
    b.points[step.to] += sign;
  }
}

function boardSig(b: BoardState): string {
  return `${b.bar[0]},${b.bar[1]}|${b.borneOff[0]},${b.borneOff[1]}|${b.points.join(',')}`;
}

function computeMaxLenAndRequiredDie(
  initial: BoardState,
  seat: 0 | 1,
  dice: number[]
): { maxLen: number; requiredSingleDie: number } {
  let maxLen = 0;
  const seen = new Set<string>();
  const singleDicePlayed = new Set<number>();

  const dfs = (b: BoardState, rem: number[], depth: number, firstDie: number) => {
    if (depth > maxLen) maxLen = depth;
    const key = `${depth}:${rem.slice().sort((a, c) => c - a).join(',')}:${boardSig(b)}`;
    if (seen.has(key)) return;
    seen.add(key);

    let moved = false;
    const tried = new Set<number>();
    for (let i = 0; i < rem.length; i++) {
      const die = rem[i];
      if (tried.has(die)) continue;
      tried.add(die);
      const steps = getSingleDieSteps(b, seat, die);
      if (steps.length === 0) continue;
      moved = true;
      const nextRem = rem.slice();
      nextRem.splice(i, 1);
      for (const st of steps) {
        const nb = cloneBoard(b);
        applyStepMut(nb, seat, st);
        dfs(nb, nextRem, depth + 1, depth === 0 ? die : firstDie);
      }
    }
    if (!moved && depth === 1) {
      singleDicePlayed.add(firstDie);
    }
  };

  dfs(initial, dice, 0, 0);
  let requiredSingleDie = 0;
  if (maxLen === 1 && singleDicePlayed.size > 1) {
    requiredSingleDie = Math.max(...Array.from(singleDicePlayed));
  }
  return { maxLen, requiredSingleDie };
}

function computePipCount(b: BoardState, seat: 0 | 1): number {
  const sign = seat === 0 ? 1 : -1;
  let total = b.bar[seat] * 25;
  for (let i = 0; i < 24; i++) {
    if (b.points[i] * sign > 0) {
      const dist = seat === 0 ? i + 1 : 24 - i;
      total += Math.abs(b.points[i]) * dist;
    }
  }
  return total;
}

/**
 * Returns the visual column index (0..11 left-to-right) and row ('top' | 'bot')
 * for a server point index (0..23) from the perspective of `mySeat`:
 *   Every player sees their own home board at the BOTTOM-RIGHT.
 */
function pointToVisual(serverIdx: number, mySeat: 0 | 1): { row: 'top' | 'bot'; col: number } {
  // Normalized point index `p` where 0..5 is MY home board, 18..23 is OPP home board.
  const p = mySeat === 0 ? serverIdx : 23 - serverIdx;
  if (p >= 0 && p <= 5) return { row: 'bot', col: 11 - p };
  if (p >= 6 && p <= 11) return { row: 'bot', col: 11 - p };
  // p 12..17 -> top row left-to-right (0..5); p 18..23 -> top row right half (6..11)
  return { row: 'top', col: p - 12 };
}

function getColXPct(col: number): number {
  return col < 6 ? LEFT_COL_PCT[col] : RIGHT_COL_PCT[col - 6];
}

function checkerPosPct(
  serverIdx: number,
  stackIndex: number,
  totalCount: number,
  mySeat: 0 | 1
): { xPct: number; yPct: number } {
  const { row, col } = pointToVisual(serverIdx, mySeat);
  const xPct = getColXPct(col);
  // Up to 5 checkers neatly stacked; if >5 compress step smoothly so they never cross mid-line
  const maxSpanPct = 28.5;
  const naturalStep = 5.45;
  const step = totalCount > 5 ? maxSpanPct / Math.max(1, totalCount - 1) : naturalStep;
  const yPct =
    row === 'top'
      ? TOP_BASE_PCT + 2.85 + stackIndex * step
      : BOT_BASE_PCT - 2.85 - stackIndex * step;
  return { xPct, yPct };
}

function GoldDie({
  value,
  size,
  used,
  tiltDeg = 0,
  idPrefix,
}: {
  value: number;
  size: number;
  used?: boolean;
  tiltDeg?: number;
  idPrefix: string;
}) {
  const pips = PIP_MAP[value] || PIP_MAP[1];
  const gradId = `bgDie_${idPrefix}`;
  if (Platform.OS !== 'web') {
    return (
      <View
        style={[
          styles.nativeDie,
          {
            width: size,
            height: size,
            borderRadius: size * 0.22,
            opacity: used ? 0.36 : 1,
            transform: [{ rotate: `${tiltDeg}deg` }],
          },
        ]}
      >
        <Text style={[styles.nativeDieTxt, { fontSize: size * 0.48 }]}>{value}</Text>
      </View>
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        opacity: used ? 0.36 : 1,
        transform: [{ rotate: `${tiltDeg}deg` }],
      }}
    >
      <svg width={size} height={size} viewBox="0 0 40 40" style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fff1b8" />
            <stop offset="32%" stopColor="#e5be5c" />
            <stop offset="78%" stopColor="#b88424" />
            <stop offset="100%" stopColor="#7a4e0b" />
          </linearGradient>
        </defs>
        <rect x="2.5" y="4.5" width="36" height="35" rx="7.5" fill="rgba(0,0,0,0.42)" />
        <rect
          x="1.5"
          y="1.5"
          width="36"
          height="36"
          rx="7.5"
          fill={`url(#${gradId})`}
          stroke="#fff6cc"
          strokeWidth="1.2"
        />
        <rect
          x="4"
          y="4"
          width="31"
          height="31"
          rx="5.5"
          fill="none"
          stroke="rgba(110,68,6,0.45)"
          strokeWidth="0.9"
        />
        {pips.map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy + 0.5} r={3.15} fill="rgba(255,235,160,0.42)" />
            <circle cx={cx} cy={cy} r={2.95} fill="#2b1604" />
          </g>
        ))}
      </svg>
    </View>
  );
}

function PlayerAvatar({
  uri,
  name,
  size,
  gold,
}: {
  uri?: string;
  name: string;
  size: number;
  gold?: boolean;
}) {
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  const resolved = uri
    ? uri.startsWith('http') || uri.startsWith('data:')
      ? uri
      : `${APP_CONFIG.API_BASE_URL}${uri.startsWith('/') ? '' : '/'}${uri}`
    : '';
  return (
    <View
      style={[
        styles.avatarFrame,
        { width: size, height: size, borderRadius: size * 0.24 },
        gold ? styles.avatarFrameGold : styles.avatarFrameGreen,
      ]}
    >
      {resolved ? (
        <Image
          source={{ uri: resolved, cache: 'force-cache' }}
          style={{ width: size - 4, height: size - 4, borderRadius: size * 0.18 }}
          resizeMode="cover"
        />
      ) : (
        <Text style={[styles.avatarFallbackTxt, { fontSize: size * 0.42 }]}>{initial}</Text>
      )}
    </View>
  );
}

export function BackgammonDuelGame({
  user,
  friends = [],
  initialInviteCode = null,
  initialRoomId = null,
  onInspectPlayer,
  onRequestAuth,
  onClose,
}: BackgammonDuelGameProps) {
  const { t, formatDigits } = useI18n();
  const win = useWindowDimensions();
  const screenW = Math.min(Math.max(win.width || 390, 320), 436);

  const [room, setRoom] = useState<BackgammonRoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [showJoinBox, setShowJoinBox] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [micOn, setMicOn] = useState(false);

  // Local staging state during player's move turn
  const [stagedSteps, setStagedSteps] = useState<BackgammonMoveStep[]>([]);
  const [selectedFrom, setSelectedFrom] = useState<number | 'bar' | null>(null);

  // Timers
  const [countdownNum, setCountdownNum] = useState(0);
  const [restLeftSec, setRestLeftSec] = useState(0);
  const [turnLeftSec, setTurnLeftSec] = useState(45);

  const mountedRef = useRef(true);
  const roomRef = useRef<BackgammonRoomView | null>(null);
  const versionRef = useRef(0);
  const serverOffsetRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTurnKeyRef = useRef<string>('');
  const lastDiceAnimKeyRef = useRef<string>('');
  const diceAnim = useRef(new Animated.Value(1)).current;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setToast(null);
    }, 2400);
  }, []);

  const applyRoom = useCallback((next: BackgammonRoomView) => {
    if (!next || !next.id) return;
    const prev = roomRef.current;
    const isNewRoom = !prev || prev.id !== next.id;
    if (!isNewRoom && typeof next.version === 'number' && next.version < versionRef.current) {
      return;
    }
    if (typeof next.serverTime === 'number' && next.serverTime > 0) {
      serverOffsetRef.current = next.serverTime - Date.now();
    }
    versionRef.current = isNewRoom ? next.version || 0 : Math.max(versionRef.current, next.version || 0);
    roomRef.current = next;
    setRoom(next);

    // Clear staged moves whenever the server turn/round/dice changes
    const turnKey = `${next.id}:${next.round}:${next.turnSeat}:${next.turnPhase}:${next.turnStartedAt}:${next.dice.join(',')}`;
    if (turnKey !== lastTurnKeyRef.current) {
      lastTurnKeyRef.current = turnKey;
      setStagedSteps([]);
      setSelectedFrom(null);
    }

    // Trigger tumble dice animation when a new roll arrives
    const diceKey = `${next.round}:${next.turnStartedAt}:${next.dice.join('-')}`;
    if (next.dice.length === 2 && diceKey !== lastDiceAnimKeyRef.current) {
      lastDiceAnimKeyRef.current = diceKey;
      diceAnim.setValue(0);
      Animated.timing(diceAnim, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    }
  }, [diceAnim]);

  // Voice chat WebRTC room
  const voiceRoomId = room && room.players.length >= 2 ? `backgammon_${room.id}` : null;
  const liveMedia = useLiveSeatMedia({
    userId: user.userId,
    roomId: voiceRoomId,
    rtcEnabled: Boolean(voiceRoomId),
    camOn: false,
    micOn,
    displayName: user.displayName || user.handle,
    autoRequest: false,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      stopSharedRawStream(user.userId);
    };
  }, [user.userId]);

  // Auto-join from deep link / invite notification
  useEffect(() => {
    if (user.isGuest) return;
    if (initialRoomId) {
      setBusy(true);
      void backgammonJoinRoom({ roomId: initialRoomId })
        .then((res) => {
          if (mountedRef.current) applyRoom(res.room);
        })
        .catch((err) => {
          if (mountedRef.current) setErrorMsg(err instanceof Error ? err.message : t('kbg_err_generic'));
        })
        .finally(() => {
          if (mountedRef.current) setBusy(false);
        });
    } else if (initialInviteCode) {
      setBusy(true);
      void backgammonJoinRoom({ inviteCode: initialInviteCode.trim().toUpperCase() })
        .then((res) => {
          if (mountedRef.current) applyRoom(res.room);
        })
        .catch((err) => {
          if (mountedRef.current) setErrorMsg(err instanceof Error ? err.message : t('kbg_err_generic'));
        })
        .finally(() => {
          if (mountedRef.current) setBusy(false);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomId, initialInviteCode, user.isGuest]);

  // Real-time WebSocket sync + long-poll fallback
  useMiniGameRoomSync({
    game: 'backgammon',
    roomId: room?.id,
    versionRef,
    applyRoom,
    onGone: useCallback(() => {
      setRoom(null);
      roomRef.current = null;
      setErrorMsg(t('kbg_err_generic'));
    }, [t]),
    waitFallback: backgammonWaitRoom,
  });

  // Countdown, round rest, and turn timer ticks
  useEffect(() => {
    if (!room) return;
    const tick = () => {
      const sNow = Date.now() + serverOffsetRef.current;
      if (room.phase === 'countdown') {
        setCountdownNum(Math.max(0, Math.ceil((room.roundStartsAt - sNow) / 1000)));
      }
      if (room.phase === 'round_over' && room.roundOverEndsAt > 0) {
        setRestLeftSec(Math.max(0, Math.ceil((room.roundOverEndsAt - sNow) / 1000)));
      }
      if (room.phase === 'playing' && room.turnDeadlineAt > 0) {
        setTurnLeftSec(Math.max(0, Math.ceil((room.turnDeadlineAt - sNow) / 1000)));
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [room]);

  const me = useMemo<BackgammonPlayerState | null>(
    () => room?.players.find((p) => p.userId === user.userId) || null,
    [room, user.userId]
  );
  const opponent = useMemo<BackgammonPlayerState | null>(
    () => room?.players.find((p) => p.userId !== user.userId) || null,
    [room, user.userId]
  );
  const mySeat: 0 | 1 = me?.seat ?? 0;
  const oppSeat: 0 | 1 = mySeat === 0 ? 1 : 0;
  const isMyTurn = Boolean(room && room.phase === 'playing' && room.turnSeat === mySeat);

  // Build preview board after applying locally staged moves
  const { previewBoard, unusedDice, usedDieFlags, turnMeta } = useMemo(() => {
    const base: BoardState = room
      ? { points: room.points.slice(), bar: [room.bar[0], room.bar[1]], borneOff: [room.borneOff[0], room.borneOff[1]] }
      : { points: new Array(24).fill(0), bar: [0, 0], borneOff: [0, 0] };
    if (!room) {
      return {
        previewBoard: base,
        unusedDice: [] as number[],
        usedDieFlags: [] as boolean[],
        turnMeta: { maxLen: 0, requiredSingleDie: 0 },
      };
    }

    const meta =
      room.phase === 'playing' && room.turnSeat === mySeat && room.turnPhase === 'move'
        ? computeMaxLenAndRequiredDie(base, mySeat, room.remainingDice)
        : { maxLen: 0, requiredSingleDie: 0 };

    const rem = room.remainingDice.slice();
    const b = cloneBoard(base);
    for (const st of stagedSteps) {
      applyStepMut(b, mySeat, st);
      const di = rem.indexOf(st.die);
      if (di !== -1) rem.splice(di, 1);
    }

    // Track which displayed dice (2 items in room.dice, or 4 if double) are consumed
    const flags = new Array<boolean>(room.dice.length).fill(false);
    if (room.dice.length === 2 && room.dice[0] !== room.dice[1]) {
      const remCopy = rem.slice();
      room.dice.forEach((d, idx) => {
        const i = remCopy.indexOf(d);
        if (i !== -1) {
          remCopy.splice(i, 1);
          flags[idx] = false;
        } else {
          flags[idx] = true;
        }
      });
    } else if (room.dice.length === 2 && room.dice[0] === room.dice[1]) {
      const usedCount = 4 - rem.length;
      if (usedCount >= 2) flags[0] = true;
      if (usedCount >= 4) flags[1] = true;
    }

    return { previewBoard: b, unusedDice: rem, usedDieFlags: flags, turnMeta: meta };
  }, [room, mySeat, stagedSteps]);

  // All legal single-step moves available from previewBoard given unusedDice + official max-die rule
  const availableSingleSteps = useMemo<BackgammonMoveStep[]>(() => {
    if (!room || !isMyTurn || room.turnPhase !== 'move' || unusedDice.length === 0) return [];
    const seen = new Set<string>();
    const out: BackgammonMoveStep[] = [];

    const checkCanReachMax = (st: BackgammonMoveStep): boolean => {
      if (turnMeta.maxLen === 1 && turnMeta.requiredSingleDie > 0) {
        return st.die === turnMeta.requiredSingleDie;
      }
      const neededAfter = turnMeta.maxLen - stagedSteps.length - 1;
      if (neededAfter <= 0) return true;
      const nb = cloneBoard(previewBoard);
      applyStepMut(nb, mySeat, st);
      const nextRem = unusedDice.slice();
      const di = nextRem.indexOf(st.die);
      if (di !== -1) nextRem.splice(di, 1);
      const sub = computeMaxLenAndRequiredDie(nb, mySeat, nextRem);
      return sub.maxLen >= neededAfter;
    };

    const triedDice = new Set<number>();
    for (const die of unusedDice) {
      if (triedDice.has(die)) continue;
      triedDice.add(die);
      for (const st of getSingleDieSteps(previewBoard, mySeat, die)) {
        const key = `${st.from}->${st.to}:${st.die}`;
        if (seen.has(key)) continue;
        if (!checkCanReachMax(st)) continue;
        seen.add(key);
        out.push(st);
      }
    }
    return out;
  }, [room, isMyTurn, unusedDice, previewBoard, mySeat, stagedSteps.length, turnMeta]);

  const selectableSources = useMemo(() => {
    const s = new Set<number | 'bar'>();
    for (const st of availableSingleSteps) s.add(st.from);
    return s;
  }, [availableSingleSteps]);

  // Auto-select bar if player MUST enter from bar
  useEffect(() => {
    if (!isMyTurn || room?.turnPhase !== 'move') return;
    if (previewBoard.bar[mySeat] > 0 && selectableSources.has('bar') && selectedFrom !== 'bar') {
      setSelectedFrom('bar');
    }
  }, [isMyTurn, room?.turnPhase, previewBoard.bar, mySeat, selectableSources, selectedFrom]);

  // Targets for the currently selected source (pick shortest die if multiple ways? keep smallest die per dest)
  const targetsForSelected = useMemo(() => {
    const map = new Map<number | 'off', BackgammonMoveStep>();
    if (selectedFrom === null) return map;
    for (const st of availableSingleSteps) {
      if (st.from !== selectedFrom) continue;
      const existing = map.get(st.to);
      if (!existing || st.die < existing.die) map.set(st.to, st);
    }
    return map;
  }, [availableSingleSteps, selectedFrom]);

  const canConfirmMove =
    isMyTurn && room?.turnPhase === 'move' && stagedSteps.length === turnMeta.maxLen && turnMeta.maxLen > 0;
  const canRoll = isMyTurn && room?.turnPhase === 'roll' && !busy;

  // Opponent's last move destination highlights
  const oppLastDestSet = useMemo(() => {
    const s = new Set<number>();
    if (room && room.lastMoveSeat === oppSeat) {
      for (const st of room.lastMoveSteps) {
        if (typeof st.to === 'number') s.add(st.to);
      }
    }
    return s;
  }, [room, oppSeat]);

  const myPip = useMemo(() => computePipCount(previewBoard, mySeat), [previewBoard, mySeat]);
  const oppPip = useMemo(() => computePipCount(previewBoard, oppSeat), [previewBoard, oppSeat]);

  /* ---------------- Actions ---------------- */
  const handleStartRandom = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await backgammonMatchmake();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePrivate = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await backgammonCreateRoom();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handlePracticeBot = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await backgammonStartPracticeBot();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    const clean = joinCode.trim().toUpperCase();
    if (!clean) {
      setErrorMsg(t('kbg_err_code'));
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await backgammonJoinRoom({ inviteCode: clean });
      applyRoom(res.room);
      setShowJoinBox(false);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleRoll = async () => {
    if (!room || !canRoll) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await backgammonRoll(room.id);
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMove = async () => {
    if (!room) return;
    if (!canConfirmMove) {
      showToast(t('kbg_must_max'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await backgammonMove(room.id, stagedSteps);
      setStagedSteps([]);
      setSelectedFrom(null);
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = () => {
    if (stagedSteps.length === 0) return;
    setStagedSteps((prev) => prev.slice(0, -1));
    setSelectedFrom(null);
  };

  const handleStageStep = (step: BackgammonMoveStep) => {
    setStagedSteps((prev) => [...prev, step]);
    setSelectedFrom(null);
  };

  const handlePointPress = (serverIdx: number) => {
    if (!isMyTurn || room?.turnPhase !== 'move' || busy) return;
    const destStep = targetsForSelected.get(serverIdx);
    if (destStep) {
      handleStageStep(destStep);
      return;
    }
    if (selectedFrom === serverIdx) {
      setSelectedFrom(null);
      return;
    }
    if (selectableSources.has(serverIdx)) {
      setSelectedFrom(serverIdx);
    }
  };

  const handleBarPress = () => {
    if (!isMyTurn || room?.turnPhase !== 'move' || busy) return;
    if (selectableSources.has('bar')) {
      setSelectedFrom('bar');
    }
  };

  const handleBearOffPress = () => {
    if (!isMyTurn || room?.turnPhase !== 'move' || busy) return;
    const destStep = targetsForSelected.get('off');
    if (destStep) handleStageStep(destStep);
  };

  const handleToggleMic = async () => {
    if (!room) return;
    if (!micOn) {
      const granted = await liveMedia.requestMedia({ wantAudio: true, wantVideo: false });
      if (!granted) {
        showToast(t('kbg_mic_denied'));
        return;
      }
    }
    const next = !micOn;
    setMicOn(next);
    void backgammonSetMic(room.id, next).then((r) => applyRoom(r.room)).catch(() => {});
  };

  const handleNextRound = async () => {
    if (!room || busy) return;
    setBusy(true);
    try {
      const res = await backgammonReadyNextRound(room.id);
      applyRoom(res.room);
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  const handleRematch = async () => {
    if (!room || busy) return;
    setBusy(true);
    try {
      const res = await backgammonRequestRematch(room.id);
      applyRoom(res.room);
    } catch {
      // ignore
    } finally {
      setBusy(false);
    }
  };

  const handleExit = async () => {
    const r = roomRef.current;
    if (r) {
      void backgammonLeaveRoom(r.id).catch(() => {});
    }
    stopSharedRawStream(user.userId);
    onClose();
  };

  const shareUrl = room ? `${APP_CONFIG.WEB_APP_URL}/?backgammon=${encodeURIComponent(room.inviteCode)}` : '';

  const copyShareLink = async () => {
    if (!shareUrl) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast(t('kbg_copied'));
        return;
      }
    } catch {
      // fallback
    }
    showToast(shareUrl);
  };

  const openNativeShare = async () => {
    if (!room) return;
    const msg = t('kbg_share_msg', { a0: room.inviteCode, a1: shareUrl });
    if (Platform.OS === 'web') {
      try {
        if (typeof navigator !== 'undefined' && typeof (navigator as any).share === 'function') {
          await (navigator as any).share({ title: t('kbg_title'), text: msg, url: shareUrl });
          return;
        }
      } catch {
        // open in-app share modal
      }
      setShareOpen(true);
      return;
    }
    setShareOpen(true);
  };

  const handleInviteFriend = async (f: FriendItem) => {
    if (!room) return;
    try {
      await backgammonInviteFriend(room.id, { handle: f.handle });
      setInvitedIds((prev) => ({ ...prev, [f.handle]: true }));
      showToast(t('kbg_invited'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kbg_err_generic'));
    }
  };

  const openOpponentProfile = () => {
    if (!opponent || !onInspectPlayer) return;
    onInspectPlayer({
      id: opponent.userId,
      displayName: opponent.displayName,
      handle: opponent.handle,
      avatarUrl: opponent.avatarUrl,
      level: opponent.level,
      isVip: opponent.isVip,
      bio: opponent.userId.startsWith('bot_bg_') ? t('kbg_bot_bio') : undefined,
    });
  };

  /* ---------------- 1. Lobby / Entry View ---------------- */
  if (!room) {
    return (
      <View style={styles.root}>
        <View style={styles.headerChromeWrap}>
          <Image
            source={{ uri: uiAsset('/brand/bg-header.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <TouchableOpacity onPress={onClose} style={styles.hdrCloseBtn} activeOpacity={0.85}>
            <Text style={styles.hdrCloseTxt}>✕</Text>
          </TouchableOpacity>
          <View style={styles.hdrTitleCenter} pointerEvents="none">
            <Text style={styles.hdrTitle}>{t('kbg_title')}</Text>
            <Text style={styles.hdrSubtitle}>{t('kbg_subtitle')}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.lobbyScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.lobbyHero}>
            <Image
              source={{ uri: uiAsset('/brand/tjoker-backgammon.webp'), cache: 'force-cache' }}
              style={styles.lobbyIcon}
              resizeMode="contain"
            />
            <Text style={styles.lobbyBadge}>{t('kbg_badge_live')}</Text>
          </View>

          <View style={styles.rulesCard}>
            <Text style={styles.rulesTitle}>{t('kbg_rules_title')}</Text>
            <Text style={styles.rulesLine}>• {t('kbg_rules_r1')}</Text>
            <Text style={styles.rulesLine}>• {t('kbg_rules_r2')}</Text>
            <Text style={styles.rulesLine}>• {t('kbg_rules_r3')}</Text>
            <Text style={styles.rulesLine}>• {t('kbg_rules_r4')}</Text>
          </View>

          {user.isGuest ? (
            <View style={styles.warnBox}>
              <Text style={styles.warnTxt}>{t('kbg_login_required')}</Text>
            </View>
          ) : null}

          {errorMsg ? (
            <View style={styles.errBox}>
              <Text style={styles.errTxt}>{errorMsg}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            activeOpacity={0.88}
            disabled={busy}
            onPress={() => void handleStartRandom()}
            style={styles.goldPlateBtn}
          >
            <Image
              source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
              style={styles.fullAbs}
              resizeMode="stretch"
            />
            {busy ? <ActivityIndicator color="#2a1604" /> : <Text style={styles.goldPlateTxt}>{t('kbg_btn_random')}</Text>}
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            disabled={busy}
            onPress={() => void handleCreatePrivate()}
            style={styles.emeraldBtn}
          >
            <Image
              source={{ uri: uiAsset('/ui-miz/mz-ic-share-on.webp'), cache: 'force-cache' }}
              style={{ width: 18, height: 18 }}
              resizeMode="contain"
            />
            <Text style={styles.emeraldBtnTxt}>{t('kbg_btn_friend')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.88}
            disabled={busy}
            onPress={() => void handlePracticeBot()}
            style={styles.botBtn}
          >
            <Text style={styles.botBtnTxt}>🤖 {t('kbg_btn_practice_bot')}</Text>
            <Text style={styles.botBtnSub}>{t('kbg_practice_bot_note')}</Text>
          </TouchableOpacity>

          {showJoinBox ? (
            <View style={styles.joinRow} testID="kb-lift">
              <TextInput
                value={joinCode}
                onChangeText={setJoinCode}
                placeholder={t('kbg_join_placeholder')}
                placeholderTextColor="#8ab2a4"
                autoCapitalize="characters"
                style={styles.joinInput}
              />
              <TouchableOpacity onPress={() => void handleJoinByCode()} style={styles.joinGoBtn} disabled={busy}>
                <Text style={styles.joinGoTxt}>{t('kbg_btn_join')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setShowJoinBox(true)} style={styles.joinToggleBtn}>
              <Text style={styles.joinToggleTxt}>{t('kbg_join_placeholder')}</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>
    );
  }

  /* ---------------- 2. Waiting Room View ---------------- */
  if (room.phase === 'waiting') {
    return (
      <View style={styles.root}>
        <View style={styles.headerChromeWrap}>
          <Image
            source={{ uri: uiAsset('/brand/bg-header.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <TouchableOpacity onPress={() => void handleExit()} style={styles.hdrCloseBtn} activeOpacity={0.85}>
            <Text style={styles.hdrCloseTxt}>✕</Text>
          </TouchableOpacity>
          <View style={styles.hdrTitleCenter} pointerEvents="none">
            <Text style={styles.hdrTitle}>{t('kbg_title')}</Text>
            <Text style={styles.hdrSubtitle}>{t('kbg_subtitle')}</Text>
          </View>
          <TouchableOpacity onPress={() => void openNativeShare()} style={styles.hdrRightBtn} activeOpacity={0.85}>
            <Image
              source={{ uri: uiAsset('/ui-miz/mz-ic-share-on.webp'), cache: 'force-cache' }}
              style={{ width: 18, height: 18 }}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.waitScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.waitCard}>
            <ActivityIndicator size="large" color="#f5d87d" />
            <Text style={styles.waitTitle}>
              {room.isPublic ? t('kbg_waiting_random') : t('kbg_waiting_friend')}
            </Text>
            <Text style={styles.waitSub}>{t('kbg_waiting_hint')}</Text>

            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('kbg_code_label')}</Text>
              <Text style={styles.codeValue}>{room.inviteCode}</Text>
            </View>

            <View style={styles.waitBtnRow}>
              <TouchableOpacity onPress={() => void openNativeShare()} style={[styles.goldPlateBtnSmall, { flex: 1 }]}>
                <Image
                  source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
                  style={styles.fullAbs}
                  resizeMode="stretch"
                />
                <Text style={styles.goldPlateSmallTxt}>{t('kbg_share_btn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void copyShareLink()} style={styles.copyBtn}>
                <Text style={styles.copyBtnTxt}>{t('kbg_copy_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.friendsCard}>
            <Text style={styles.friendsTitle}>{t('kbg_invite_friends')}</Text>
            {friends.length === 0 ? (
              <Text style={styles.noFriendsTxt}>{t('kbg_no_friends')}</Text>
            ) : (
              friends.slice(0, 6).map((f) => (
                <View key={f.handle} style={styles.friendRow}>
                  <Text style={styles.friendName} numberOfLines={1}>
                    {f.name || f.handle}
                  </Text>
                  <TouchableOpacity
                    disabled={Boolean(invitedIds[f.handle])}
                    onPress={() => void handleInviteFriend(f)}
                    style={[styles.invBtn, invitedIds[f.handle] && styles.invBtnDone]}
                  >
                    <Text style={styles.invBtnTxt}>
                      {invitedIds[f.handle] ? t('kbg_invited') : t('kbg_invite_btn')}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        </ScrollView>

        {toast ? (
          <View style={styles.toastBox}>
            <Text style={styles.toastTxt}>{toast}</Text>
          </View>
        ) : null}
      </View>
    );
  }

  /* ---------------- 3. Active Board Layout ---------------- */
  const maxBoardH = Math.max(260, Math.min(win.height || 740, 740) - 270);
  const boardW = Math.round(Math.min(screenW - 8, 420, maxBoardH / BOARD_ASPECT));
  const boardH = Math.round(boardW * BOARD_ASPECT);
  const checkerSize = Math.round(boardW * (CHECKER_DIAM_PCT / 100));
  const dieSize = Math.round(boardW * 0.112);

  // Turn banner message
  let bannerText = '';
  if (room.phase === 'countdown') {
    bannerText =
      countdownNum > 0
        ? t('kbg_opening_roll', {
            a0: formatDigits(room.openingRoll?.[mySeat] ?? 0),
            a1: formatDigits(room.openingRoll?.[oppSeat] ?? 0),
          })
        : t('kbg_countdown_go');
  } else if (room.phase === 'playing') {
    if (isMyTurn) {
      if (room.turnPhase === 'blocked') bannerText = t('kbg_turn_blocked_you');
      else if (room.turnPhase === 'roll') bannerText = t('kbg_turn_roll_you');
      else if (previewBoard.bar[mySeat] > 0) bannerText = t('kbg_bar_hint');
      else if (canConfirmMove) bannerText = t('kbg_turn_confirm_you');
      else bannerText = t('kbg_turn_move_you');
    } else {
      const oppName = opponent?.displayName || t('kbg_opponent');
      if (room.turnPhase === 'blocked') bannerText = t('kbg_turn_blocked_opp', { a0: oppName });
      else if (room.turnPhase === 'roll') bannerText = t('kbg_turn_opp_roll', { a0: oppName });
      else bannerText = t('kbg_turn_opp_move', { a0: oppName });
    }
  } else if (room.phase === 'round_over') {
    bannerText = t('kbg_next_round_timer', { a0: formatDigits(restLeftSec) });
  }

  // Compute source coordinate for dashed arrow trajectory overlay
  const selectedOriginPct = (() => {
    if (selectedFrom === null) return null;
    if (selectedFrom === 'bar') {
      return { xPct: BAR_CENTER_PCT, yPct: 48.0 };
    }
    const val = previewBoard.points[selectedFrom];
    const cnt = Math.max(1, Math.abs(val));
    return checkerPosPct(selectedFrom, cnt - 1, cnt, mySeat);
  })();

  const diceTranslateY = diceAnim.interpolate({ inputRange: [0, 1], outputRange: [-34, 0] });
  const diceScale = diceAnim.interpolate({ inputRange: [0, 0.65, 1], outputRange: [0.55, 1.12, 1] });
  const diceRotate = diceAnim.interpolate({ inputRange: [0, 1], outputRange: ['-160deg', '0deg'] });

  const myVotedNext = room.nextRoundVotes.includes(user.userId);
  const myVotedRematch = room.rematchVotes.includes(user.userId);
  const winTypeLabel =
    room.roundWinType === 'black_mars'
      ? t('kbg_win_black_mars')
      : room.roundWinType === 'mars'
      ? t('kbg_win_mars')
      : t('kbg_win_normal');

  return (
    <View style={styles.root}>
      {/* Top Ornate Emerald Header */}
      <View style={styles.headerChromeWrap}>
        <Image
          source={{ uri: uiAsset('/brand/bg-header.webp'), cache: 'force-cache' }}
          style={styles.fullAbs}
          resizeMode="stretch"
        />
        <TouchableOpacity onPress={() => void handleExit()} style={styles.hdrCloseBtn} activeOpacity={0.85}>
          <Text style={styles.hdrCloseTxt}>✕</Text>
        </TouchableOpacity>
        <View style={styles.hdrTitleCenter} pointerEvents="none">
          <Text style={styles.hdrTitle}>{t('kbg_title')}</Text>
          <Text style={styles.hdrSubtitle}>{t('kbg_subtitle')}</Text>
        </View>
        <View style={styles.hdrRightGroup}>
          <TouchableOpacity
            onPress={() => void handleToggleMic()}
            style={[styles.hdrIconChip, micOn && styles.hdrIconChipOn]}
            activeOpacity={0.85}
            accessibilityLabel={micOn ? t('kbg_mic_on') : t('kbg_mic_off')}
          >
            <Text style={styles.hdrIconChipTxt}>{micOn ? '🎙️' : '🔇'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Opponent Bar + Score Badge */}
      <View style={[styles.playerTopRow, { width: boardW }]}>
        <TouchableOpacity activeOpacity={0.86} onPress={openOpponentProfile} style={styles.playerCard}>
          <PlayerAvatar
            uri={opponent?.avatarUrl}
            name={opponent?.displayName || t('kbg_opponent')}
            size={38}
            gold
          />
          <View style={styles.playerMeta}>
            <Text style={styles.playerName} numberOfLines={1}>
              {opponent?.displayName || t('kbg_opponent')}
            </Text>
            <View style={styles.playerStatsRow}>
              <Image
                source={{ uri: uiAsset('/brand/bg-checker-gold.webp'), cache: 'force-cache' }}
                style={{ width: 13, height: 13 }}
              />
              <Text style={styles.playerStatTxt}>
                {t('kbg_pip')} {formatDigits(oppPip)} · {t('kbg_off_count', { a0: formatDigits(previewBoard.borneOff[oppSeat]) })}
              </Text>
            </View>
          </View>
          <View style={[styles.turnDot, !isMyTurn && room.phase === 'playing' && styles.turnDotGold]} />
        </TouchableOpacity>

        <View style={styles.scoreBadge}>
          <View style={styles.scoreDot} />
          <Text style={styles.scoreBadgeTxt}>
            {t('kbg_score_badge', { a0: formatDigits(me?.score ?? 0), a1: formatDigits(room.targetScore) })}
          </Text>
        </View>
      </View>

      {/* Backgammon Board Stage */}
      <View style={{ width: boardW, height: boardH, alignSelf: 'center', position: 'relative' }}>
        <Image
          source={{ uri: uiAsset('/brand/bg-board.webp'), cache: 'force-cache' }}
          style={styles.fullAbs}
          resizeMode="stretch"
        />

        {/* SVG Trajectory Arcs (when a checker is selected) */}
        {Platform.OS === 'web' && selectedOriginPct && targetsForSelected.size > 0 ? (
          <View pointerEvents="none" style={styles.fullAbs}>
            <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
              {Array.from(targetsForSelected.entries()).map(([dest, step]) => {
                if (dest === 'off') return null;
                const dVal = previewBoard.points[dest];
                const dCount = dVal !== 0 ? Math.abs(dVal) : 0;
                const end = checkerPosPct(dest, dCount, Math.max(1, dCount + 1), mySeat);
                const midX = (selectedOriginPct.xPct + end.xPct) / 2;
                const midY = Math.min(selectedOriginPct.yPct, end.yPct) - 10;
                const color = step.hit ? '#fde047' : '#4ade80';
                return (
                  <g key={`arc-${dest}`}>
                    <path
                      d={`M ${selectedOriginPct.xPct} ${selectedOriginPct.yPct} Q ${midX} ${midY} ${end.xPct} ${end.yPct}`}
                      fill="none"
                      stroke={color}
                      strokeWidth="0.65"
                      strokeDasharray="1.8 1.2"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </svg>
          </View>
        ) : null}

        {/* Touch Hit Zones for All 24 Points */}
        {Array.from({ length: 24 }).map((_, serverIdx) => {
          const { row, col } = pointToVisual(serverIdx, mySeat);
          const xPct = getColXPct(col);
          const isSrc = selectableSources.has(serverIdx);
          const destStep = targetsForSelected.get(serverIdx);
          const isOppLast = oppLastDestSet.has(serverIdx);
          const val = previewBoard.points[serverIdx];
          const absCnt = Math.abs(val);
          const targetPos = checkerPosPct(serverIdx, Math.max(0, absCnt), Math.max(1, absCnt + 1), mySeat);
          return (
            <React.Fragment key={`pt-${serverIdx}`}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => handlePointPress(serverIdx)}
                style={[
                  styles.pointHit,
                  {
                    left: `${xPct - 3.35}%`,
                    width: '6.7%',
                    top: row === 'top' ? '5.5%' : '54%',
                    height: row === 'top' ? '40.5%' : '37%',
                  },
                ]}
              >
                {isOppLast ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.oppLastGlow,
                      row === 'top' ? { top: 2 } : { bottom: 2 },
                    ]}
                  />
                ) : null}
                {isSrc && selectedFrom === null ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.srcHintDot,
                      row === 'top' ? { top: 2 } : { bottom: 2 },
                    ]}
                  />
                ) : null}
              </TouchableOpacity>

              {destStep ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleStageStep(destStep)}
                  style={[
                    styles.destMarker,
                    {
                      left: `${targetPos.xPct}%`,
                      top: `${targetPos.yPct}%`,
                      width: checkerSize * 1.06,
                      height: checkerSize * 1.06,
                      borderRadius: checkerSize,
                      marginLeft: -checkerSize * 0.53,
                      marginTop: -checkerSize * 0.53,
                    },
                    destStep.hit && styles.destMarkerHit,
                  ]}
                >
                  <Text style={styles.destDieTxt}>+{formatDigits(destStep.die)}</Text>
                </TouchableOpacity>
              ) : null}
            </React.Fragment>
          );
        })}

        {/* Render Checkers on All 24 Points */}
        {previewBoard.points.map((val, serverIdx) => {
          if (val === 0) return null;
          const ownerSeat: 0 | 1 = val > 0 ? 0 : 1;
          const isMine = ownerSeat === mySeat;
          const count = Math.abs(val);
          const isPointSelected = selectedFrom === serverIdx;

          return Array.from({ length: count }).map((__, stackIdx) => {
            const isTop = stackIdx === count - 1;
            const pos = checkerPosPct(serverIdx, stackIdx, count, mySeat);
            const imgUri = isMine
              ? isTop && isPointSelected
                ? '/brand/bg-checker-green.webp'
                : '/brand/bg-checker-green-matte.webp'
              : '/brand/bg-checker-gold.webp';
            return (
              <View
                key={`ck-${serverIdx}-${stackIdx}`}
                pointerEvents="none"
                style={[
                  styles.checkerWrap,
                  {
                    left: `${pos.xPct}%`,
                    top: `${pos.yPct}%`,
                    width: checkerSize,
                    height: checkerSize,
                    marginLeft: -checkerSize / 2,
                    marginTop: -checkerSize / 2,
                    zIndex: 10 + stackIdx,
                  },
                  isTop && isPointSelected && styles.checkerSelectedGlow,
                ]}
              >
                <Image source={{ uri: uiAsset(imgUri), cache: 'force-cache' }} style={styles.fullAbs} />
              </View>
            );
          });
        })}

        {/* Center Bar Checkers */}
        {previewBoard.bar[mySeat] > 0 ? (
          <TouchableOpacity
            onPress={handleBarPress}
            activeOpacity={0.85}
            style={[
              styles.barStack,
              {
                left: `${BAR_CENTER_PCT}%`,
                top: '55%',
                width: checkerSize * 1.12,
                height: checkerSize * 1.12,
                marginLeft: -checkerSize * 0.56,
              },
              selectedFrom === 'bar' && styles.checkerSelectedGlow,
            ]}
          >
            <Image
              source={{ uri: uiAsset('/brand/bg-checker-green.webp'), cache: 'force-cache' }}
              style={styles.fullAbs}
            />
            <View style={styles.barCountBadge}>
              <Text style={styles.barCountTxt}>{formatDigits(previewBoard.bar[mySeat])}</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {previewBoard.bar[oppSeat] > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.barStack,
              {
                left: `${BAR_CENTER_PCT}%`,
                top: '34%',
                width: checkerSize * 1.05,
                height: checkerSize * 1.05,
                marginLeft: -checkerSize * 0.525,
              },
            ]}
          >
            <Image
              source={{ uri: uiAsset('/brand/bg-checker-gold.webp'), cache: 'force-cache' }}
              style={styles.fullAbs}
            />
            <View style={styles.barCountBadge}>
              <Text style={styles.barCountTxt}>{formatDigits(previewBoard.bar[oppSeat])}</Text>
            </View>
          </View>
        ) : null}

        {/* Bear-Off Action Pill (appears when selected checker can bear off) */}
        {targetsForSelected.has('off') ? (
          <TouchableOpacity onPress={handleBearOffPress} activeOpacity={0.86} style={styles.bearOffPill}>
            <Text style={styles.bearOffTxt}>
              {t('kbg_btn_bear_off')} (+{formatDigits(targetsForSelected.get('off')?.die ?? 0)})
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* 3D Brushed-Gold Dice Floating Over Center */}
        {room.dice.length === 2 && room.phase !== 'round_over' ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.diceLayer,
              isMyTurn ? { right: '14%', top: '43%' } : { left: '14%', top: '43%' },
              {
                transform: [{ translateY: diceTranslateY }, { scale: diceScale }, { rotate: diceRotate }],
              },
            ]}
          >
            <GoldDie
              value={room.dice[0]}
              size={dieSize}
              used={isMyTurn && usedDieFlags[0]}
              tiltDeg={-10}
              idPrefix="d0"
            />
            <GoldDie
              value={room.dice[1]}
              size={dieSize}
              used={isMyTurn && usedDieFlags[1]}
              tiltDeg={8}
              idPrefix="d1"
            />
            {room.dice[0] === room.dice[1] && isMyTurn ? (
              <View style={styles.doubleBadge}>
                <Text style={styles.doubleBadgeTxt}>×{formatDigits(unusedDice.length)}</Text>
              </View>
            ) : null}
          </Animated.View>
        ) : null}

        {/* Countdown Overlay */}
        {room.phase === 'countdown' ? (
          <View pointerEvents="none" style={styles.countdownOverlay}>
            <Text style={styles.countdownNum}>
              {countdownNum > 0 ? formatDigits(countdownNum) : t('kbg_countdown_go')}
            </Text>
          </View>
        ) : null}

        {/* Round-Over Rest Overlay (15s mutual rest + early skip) */}
        {room.phase === 'round_over' ? (
          <View style={styles.roundOverOverlay}>
            <View style={styles.roundOverCard}>
              <Text style={styles.roundOverBadge}>{winTypeLabel}</Text>
              <Text style={styles.roundOverTitle}>
                {room.roundWinnerId === user.userId
                  ? t('kbg_round_won_you', {
                      a0: formatDigits(room.round),
                      a1: winTypeLabel,
                      a2: formatDigits(room.roundPoints),
                    })
                  : t('kbg_round_won_opp', {
                      a0: opponent?.displayName || t('kbg_opponent'),
                      a1: formatDigits(room.round),
                      a2: winTypeLabel,
                      a3: formatDigits(room.roundPoints),
                    })}
              </Text>
              <Text style={styles.roundOverSub}>
                {t('kbg_next_round_timer', { a0: formatDigits(restLeftSec) })}
              </Text>
              <TouchableOpacity
                disabled={myVotedNext || busy}
                onPress={() => void handleNextRound()}
                style={[styles.goldPlateBtnSmall, { width: '100%' }, myVotedNext && { opacity: 0.7 }]}
              >
                <Image
                  source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
                  style={styles.fullAbs}
                  resizeMode="stretch"
                />
                <Text style={styles.goldPlateSmallTxt}>
                  {myVotedNext
                    ? t('kbg_next_round_waiting', { a0: formatDigits(room.nextRoundVotes.length) })
                    : t('kbg_next_round_btn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Finished Match Overlay */}
        {room.phase === 'finished' ? (
          <View style={styles.roundOverOverlay}>
            <View style={styles.roundOverCard}>
              <Text style={styles.finishEmoji}>{room.winnerId === user.userId ? '👑' : '🎲'}</Text>
              <Text style={styles.roundOverTitle}>
                {room.forfeitById && room.forfeitById !== user.userId
                  ? t('kbg_forfeit_win')
                  : room.winnerId === user.userId
                  ? t('kbg_match_win')
                  : t('kbg_match_lose')}
              </Text>
              <Text style={styles.finishScoreTxt}>
                {formatDigits(me?.score ?? 0)} — {formatDigits(opponent?.score ?? 0)}
              </Text>
              <TouchableOpacity
                disabled={myVotedRematch || busy}
                onPress={() => void handleRematch()}
                style={[styles.goldPlateBtnSmall, { width: '100%' }]}
              >
                <Image
                  source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
                  style={styles.fullAbs}
                  resizeMode="stretch"
                />
                <Text style={styles.goldPlateSmallTxt}>
                  {myVotedRematch ? t('kbg_rematch_waiting') : t('kbg_rematch_btn')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleExit()} style={styles.finishExitBtn}>
                <Text style={styles.finishExitTxt}>{t('kbg_exit_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>

      {/* Bottom Player Bar + Golden Status Ribbon + 2 Gold Action Buttons */}
      <View style={[styles.playerBotRow, { width: boardW }]}>
        <View style={styles.playerCard}>
          <PlayerAvatar
            uri={user.avatarUrl}
            name={user.displayName || t('kbg_you')}
            size={38}
          />
          <View style={styles.playerMeta}>
            <Text style={styles.playerName} numberOfLines={1}>
              {t('kbg_you')}
            </Text>
            <View style={styles.playerStatsRow}>
              <Image
                source={{ uri: uiAsset('/brand/bg-checker-green.webp'), cache: 'force-cache' }}
                style={{ width: 13, height: 13 }}
              />
              <Text style={styles.playerStatTxt}>
                {t('kbg_pip')} {formatDigits(myPip)} · {t('kbg_off_count', { a0: formatDigits(previewBoard.borneOff[mySeat]) })}
              </Text>
            </View>
          </View>
          <View style={[styles.turnDot, isMyTurn && room.phase === 'playing' && styles.turnDotGreen]} />
        </View>

        <View style={styles.botRightActions}>
          {stagedSteps.length > 0 && isMyTurn ? (
            <TouchableOpacity onPress={handleUndo} activeOpacity={0.85} style={styles.undoChip}>
              <Text style={styles.undoChipTxt}>↩ {t('kbg_btn_undo')}</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.timerChip}>
              <Text style={styles.timerChipTxt}>⏱ {formatDigits(turnLeftSec)}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Golden Turn Banner */}
      <View style={[styles.turnBannerWrap, { width: boardW }]}>
        <Text style={styles.turnBannerTxt} numberOfLines={1}>
          {bannerText}
        </Text>
      </View>

      {/* Bottom Brushed-Gold Action Buttons (Exact Mockup Match) */}
      <View style={[styles.actionRow, { width: boardW }]}>
        <TouchableOpacity
          activeOpacity={0.86}
          disabled={!canConfirmMove || busy}
          onPress={() => void handleConfirmMove()}
          style={[styles.goldActionBtn, (!canConfirmMove || busy) && styles.goldActionDisabled]}
        >
          <Image
            source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <Text style={styles.goldActionTxt}>{t('kbg_btn_confirm')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.86}
          disabled={!canRoll}
          onPress={() => void handleRoll()}
          style={[styles.goldActionBtn, !canRoll && styles.goldActionDisabled]}
        >
          <Image
            source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <Text style={styles.goldActionTxt}>{t('kbg_btn_roll')}</Text>
        </TouchableOpacity>
      </View>

      {toast ? (
        <View style={styles.toastBox}>
          <Text style={styles.toastTxt}>{toast}</Text>
        </View>
      ) : null}

      {/* Share Sheet Fallback Modal */}
      <Modal visible={shareOpen} transparent animationType="fade" onRequestClose={() => setShareOpen(false)}>
        <View style={styles.shareBackdrop}>
          <View style={styles.shareCard}>
            <Text style={styles.shareTitle}>{t('kbg_share_btn')}</Text>
            <Text style={styles.shareUrlTxt}>{shareUrl}</Text>
            <TouchableOpacity
              onPress={() => {
                void copyShareLink();
                setShareOpen(false);
              }}
              style={[styles.goldPlateBtnSmall, { width: '100%' }]}
            >
              <Image
                source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
                style={styles.fullAbs}
                resizeMode="stretch"
              />
              <Text style={styles.goldPlateSmallTxt}>{t('kbg_copy_btn')}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShareOpen(false)} style={styles.finishExitBtn}>
              <Text style={styles.finishExitTxt}>{t('kbg_exit_btn')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05271f',
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#c9a24c',
  },
  fullAbs: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  headerChromeWrap: {
    width: '100%',
    height: 62,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  hdrCloseBtn: {
    position: 'absolute',
    left: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(3, 28, 22, 0.78)',
    borderWidth: 1.2,
    borderColor: 'rgba(232, 198, 114, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  hdrCloseTxt: {
    color: '#fae3a2',
    fontSize: 15,
    fontWeight: '900',
  },
  hdrRightBtn: {
    position: 'absolute',
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(3, 28, 22, 0.78)',
    borderWidth: 1.2,
    borderColor: 'rgba(232, 198, 114, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  hdrRightGroup: {
    position: 'absolute',
    right: 14,
    flexDirection: 'row',
    gap: 6,
    zIndex: 5,
  },
  hdrIconChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(3, 28, 22, 0.82)',
    borderWidth: 1.2,
    borderColor: 'rgba(232, 198, 114, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrIconChipOn: {
    backgroundColor: 'rgba(22, 163, 74, 0.45)',
    borderColor: '#86efac',
  },
  hdrIconChipTxt: {
    fontSize: 15,
  },
  hdrTitleCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrTitle: {
    color: '#fae4a4',
    fontSize: 16.5,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  hdrSubtitle: {
    color: '#c8e4d9',
    fontSize: 10.5,
    fontWeight: '700',
  },
  lobbyScroll: {
    width: '100%',
    padding: 16,
    gap: 12,
    alignItems: 'center',
    paddingBottom: 28,
  },
  lobbyHero: {
    alignItems: 'center',
    gap: 8,
  },
  lobbyIcon: {
    width: 170,
    height: 132,
  },
  lobbyBadge: {
    color: '#221202',
    backgroundColor: '#f3d16c',
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 999,
    fontSize: 11.5,
    fontWeight: '900',
  },
  rulesCard: {
    width: '100%',
    borderRadius: 14,
    padding: 12,
    backgroundColor: 'rgba(3, 24, 19, 0.82)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    gap: 5,
  },
  rulesTitle: {
    color: '#fde68a',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'right',
  },
  rulesLine: {
    color: '#d4e8df',
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 17,
    textAlign: 'right',
  },
  warnBox: {
    width: '100%',
    padding: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(217, 119, 6, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.5)',
  },
  warnTxt: {
    color: '#fde68a',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  errBox: {
    width: '100%',
    padding: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(185, 28, 28, 0.24)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.6)',
  },
  errTxt: {
    color: '#fecaca',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  goldPlateBtn: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldPlateTxt: {
    color: '#2b1603',
    fontSize: 15,
    fontWeight: '900',
  },
  goldPlateBtnSmall: {
    height: 42,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldPlateSmallTxt: {
    color: '#2b1603',
    fontSize: 13.5,
    fontWeight: '900',
  },
  emeraldBtn: {
    width: '100%',
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(12, 86, 66, 0.92)',
    borderWidth: 1.4,
    borderColor: '#5eead4',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emeraldBtnTxt: {
    color: '#e6fff7',
    fontSize: 13.5,
    fontWeight: '800',
  },
  botBtn: {
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(7, 36, 29, 0.9)',
    borderWidth: 1.4,
    borderColor: 'rgba(245, 216, 125, 0.55)',
    alignItems: 'center',
    gap: 2,
  },
  botBtnTxt: {
    color: '#fde68a',
    fontSize: 13.5,
    fontWeight: '900',
  },
  botBtnSub: {
    color: '#b8d7cb',
    fontSize: 10.5,
    fontWeight: '600',
  },
  joinToggleBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  joinToggleTxt: {
    color: '#9fd3c1',
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  joinRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  joinInput: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(2, 20, 16, 0.9)',
    borderWidth: 1.2,
    borderColor: '#c9a24c',
    color: '#fef3c7',
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  joinGoBtn: {
    paddingHorizontal: 16,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#d9a441',
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinGoTxt: {
    color: '#221202',
    fontSize: 13,
    fontWeight: '900',
  },
  waitScroll: {
    width: '100%',
    padding: 16,
    gap: 14,
  },
  waitCard: {
    borderRadius: 16,
    padding: 18,
    backgroundColor: 'rgba(4, 28, 22, 0.92)',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.55)',
    alignItems: 'center',
    gap: 10,
  },
  waitTitle: {
    color: '#fae3a2',
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  waitSub: {
    color: '#c6dfd5',
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  codeBox: {
    paddingVertical: 8,
    paddingHorizontal: 22,
    borderRadius: 12,
    backgroundColor: 'rgba(2, 18, 14, 0.9)',
    borderWidth: 1.4,
    borderColor: '#d4af37',
    alignItems: 'center',
  },
  codeLabel: {
    color: '#a8cbbd',
    fontSize: 10.5,
    fontWeight: '700',
  },
  codeValue: {
    color: '#fef08a',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 2,
  },
  waitBtnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  copyBtn: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(13, 88, 69, 0.92)',
    borderWidth: 1.2,
    borderColor: '#5eead4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnTxt: {
    color: '#ecfdf5',
    fontSize: 12.5,
    fontWeight: '800',
  },
  friendsCard: {
    borderRadius: 16,
    padding: 14,
    backgroundColor: 'rgba(4, 28, 22, 0.9)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.4)',
    gap: 8,
  },
  friendsTitle: {
    color: '#fde68a',
    fontSize: 13.5,
    fontWeight: '900',
    textAlign: 'right',
  },
  noFriendsTxt: {
    color: '#a9cbbd',
    fontSize: 11.5,
    textAlign: 'center',
    paddingVertical: 6,
  },
  friendRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  friendName: {
    color: '#e6f4ee',
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
    paddingLeft: 10,
  },
  invBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#d9a441',
  },
  invBtnDone: {
    backgroundColor: '#0f766e',
  },
  invBtnTxt: {
    color: '#1f1202',
    fontSize: 11.5,
    fontWeight: '900',
  },
  playerTopRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
    marginBottom: 4,
  },
  playerBotRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  playerCard: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 42, 33, 0.94)',
    borderWidth: 1.4,
    borderColor: '#c9a24c',
  },
  avatarFrame: {
    borderWidth: 1.6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#083228',
  },
  avatarFrameGreen: {
    borderColor: '#4ade80',
  },
  avatarFrameGold: {
    borderColor: '#f5d87d',
  },
  avatarFallbackTxt: {
    color: '#fef08a',
    fontWeight: '900',
  },
  playerMeta: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 1,
  },
  playerName: {
    color: '#fef3c7',
    fontSize: 12.5,
    fontWeight: '900',
  },
  playerStatsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
  },
  playerStatTxt: {
    color: '#cce3da',
    fontSize: 10,
    fontWeight: '700',
  },
  turnDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  turnDotGreen: {
    backgroundColor: '#4ade80',
    shadowColor: '#4ade80',
    shadowOpacity: 0.95,
    shadowRadius: 6,
  },
  turnDotGold: {
    backgroundColor: '#fbbf24',
    shadowColor: '#fbbf24',
    shadowOpacity: 0.95,
    shadowRadius: 6,
  },
  scoreBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(5, 36, 29, 0.94)',
    borderWidth: 1.2,
    borderColor: '#c9a24c',
  },
  scoreDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#fde047',
  },
  scoreBadgeTxt: {
    color: '#fae4a4',
    fontSize: 11.5,
    fontWeight: '900',
  },
  botRightActions: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoChip: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: 'rgba(180, 83, 9, 0.9)',
    borderWidth: 1.2,
    borderColor: '#fde68a',
  },
  undoChipTxt: {
    color: '#fef9c3',
    fontSize: 11.5,
    fontWeight: '900',
  },
  timerChip: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: 'rgba(4, 30, 24, 0.92)',
    borderWidth: 1.2,
    borderColor: 'rgba(201, 162, 76, 0.6)',
  },
  timerChipTxt: {
    color: '#fde68a',
    fontSize: 11.5,
    fontWeight: '800',
  },
  pointHit: {
    position: 'absolute',
    zIndex: 30,
    alignItems: 'center',
  },
  oppLastGlow: {
    position: 'absolute',
    width: '68%',
    height: 4,
    borderRadius: 3,
    backgroundColor: 'rgba(251, 191, 36, 0.85)',
  },
  srcHintDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4ade80',
    shadowColor: '#4ade80',
    shadowOpacity: 1,
    shadowRadius: 6,
  },
  destMarker: {
    position: 'absolute',
    zIndex: 45,
    backgroundColor: 'rgba(16, 185, 129, 0.34)',
    borderWidth: 2,
    borderColor: '#fde047',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#fde047',
    shadowOpacity: 0.95,
    shadowRadius: 7,
  },
  destMarkerHit: {
    backgroundColor: 'rgba(234, 179, 8, 0.44)',
    borderColor: '#fef08a',
  },
  destDieTxt: {
    color: '#fef9c3',
    fontSize: 9.5,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  checkerWrap: {
    position: 'absolute',
    pointerEvents: 'none',
  },
  checkerSelectedGlow: {
    borderRadius: 999,
    shadowColor: '#4ade80',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 10,
    borderWidth: 2,
    borderColor: '#86efac',
  },
  barStack: {
    position: 'absolute',
    zIndex: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barCountBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#b91c1c',
    borderWidth: 1,
    borderColor: '#fef08a',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  barCountTxt: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '900',
  },
  bearOffPill: {
    position: 'absolute',
    right: 6,
    bottom: '44%',
    zIndex: 60,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#16a34a',
    borderWidth: 2,
    borderColor: '#fef08a',
    shadowColor: '#4ade80',
    shadowOpacity: 0.9,
    shadowRadius: 10,
  },
  bearOffTxt: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '900',
  },
  diceLayer: {
    position: 'absolute',
    zIndex: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nativeDie: {
    backgroundColor: '#e5be5c',
    borderWidth: 2,
    borderColor: '#fff6cc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeDieTxt: {
    color: '#2b1604',
    fontWeight: '900',
  },
  doubleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#14532d',
    borderWidth: 1,
    borderColor: '#fde047',
  },
  doubleBadgeTxt: {
    color: '#fef08a',
    fontSize: 11,
    fontWeight: '900',
  },
  countdownOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 70,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(3, 20, 16, 0.45)',
  },
  countdownNum: {
    color: '#fef08a',
    fontSize: 64,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 12,
  },
  roundOverOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 80,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(3, 20, 16, 0.72)',
    padding: 18,
  },
  roundOverCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 18,
    padding: 18,
    backgroundColor: '#063026',
    borderWidth: 2,
    borderColor: '#e6c267',
    alignItems: 'center',
    gap: 10,
  },
  roundOverBadge: {
    color: '#261403',
    backgroundColor: '#fde047',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    fontSize: 11,
    fontWeight: '900',
  },
  roundOverTitle: {
    color: '#fef3c7',
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  roundOverSub: {
    color: '#b9dbd0',
    fontSize: 12,
    fontWeight: '700',
  },
  finishEmoji: {
    fontSize: 40,
  },
  finishScoreTxt: {
    color: '#fde68a',
    fontSize: 22,
    fontWeight: '900',
  },
  finishExitBtn: {
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  finishExitTxt: {
    color: '#a8cbbd',
    fontSize: 12.5,
    fontWeight: '800',
  },
  turnBannerWrap: {
    marginTop: 5,
    paddingVertical: 5,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#c9a452',
    borderWidth: 1,
    borderColor: '#fef08a',
    alignItems: 'center',
  },
  turnBannerTxt: {
    color: '#241403',
    fontSize: 12,
    fontWeight: '900',
    textAlign: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
    marginBottom: 8,
  },
  goldActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 11,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldActionDisabled: {
    opacity: 0.45,
  },
  goldActionTxt: {
    color: '#281503',
    fontSize: 14.5,
    fontWeight: '900',
  },
  toastBox: {
    position: 'absolute',
    bottom: 68,
    alignSelf: 'center',
    zIndex: 90,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(2, 22, 17, 0.94)',
    borderWidth: 1.2,
    borderColor: '#fde047',
  },
  toastTxt: {
    color: '#fef3c7',
    fontSize: 12,
    fontWeight: '800',
  },
  shareBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  shareCard: {
    width: '100%',
    maxWidth: 330,
    borderRadius: 18,
    padding: 18,
    backgroundColor: '#062c23',
    borderWidth: 1.6,
    borderColor: '#e5be5c',
    alignItems: 'center',
    gap: 10,
  },
  shareTitle: {
    color: '#fae3a2',
    fontSize: 15,
    fontWeight: '900',
  },
  shareUrlTxt: {
    color: '#bfe0d4',
    fontSize: 11,
    textAlign: 'center',
  },
});

export default BackgammonDuelGame;
