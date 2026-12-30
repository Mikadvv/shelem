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
  backgammonOfferDouble,
  backgammonReadyNextRound,
  backgammonRequestRematch,
  backgammonRespondDouble,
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

interface ChainedTarget {
  dest: number | 'off';
  steps: BackgammonMoveStep[];
  totalPips: number;
  hasHit: boolean;
  pathCoords: Array<number | 'bar' | 'off'>;
}

interface ActiveCheckerAnim {
  from: number | 'bar';
  to: number | 'off';
  fromPct: { xPct: number; yPct: number };
  toPct: { xPct: number; yPct: number };
  seat: 0 | 1;
  isMine: boolean;
  hit?: boolean;
}

// Calibrated directly against public/assets/brand/bg-board.webp (724 x 834)
const BOARD_ASPECT = 834 / 724;
const HEADER_ASPECT = 182 / 826;
const FOOTER_ASPECT = 194 / 826;
const LEFT_COL_PCT = [9.12, 15.75, 22.38, 29.01, 35.64, 42.27];
const RIGHT_COL_PCT = [57.11, 63.60, 70.30, 77.00, 83.85, 90.61];
const BAR_CENTER_PCT = 49.7;
// Exact inner wooden frame lip of bg-board.webp (724 x 834)
const TOP_BASE_PCT = 3.8;
const BOT_BASE_PCT = 91.4;
// Slightly larger, fuller checkers filling each triangle pitch (~6.63%) edge-to-edge
const CHECKER_DIAM_PCT = 6.72;

// Web Audio synthesizer for realistic wooden-board dice rattle (no external asset needed)
let bgAudioCtx: AudioContext | null = null;
function getBgAudioCtx(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  try {
    const winAny = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = winAny.AudioContext || winAny.webkitAudioContext;
    if (!Ctor) return null;
    if (!bgAudioCtx) bgAudioCtx = new Ctor();
    if (bgAudioCtx.state === 'suspended') {
      bgAudioCtx.resume().catch(() => {});
    }
    return bgAudioCtx;
  } catch {
    return null;
  }
}

function playDiceRollSound(): void {
  const ctx = getBgAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const hits = [
      { t: 0.0, g: 0.24, f: 920 },
      { t: 0.055, g: 0.30, f: 1180 },
      { t: 0.115, g: 0.22, f: 840 },
      { t: 0.185, g: 0.26, f: 1320 },
      { t: 0.275, g: 0.19, f: 990 },
      { t: 0.38, g: 0.14, f: 1120 },
    ];
    for (const h of hits) {
      const start = now + h.t;
      const bufSize = Math.max(1, Math.floor(ctx.sampleRate * 0.028));
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.26));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(h.f + (Math.random() * 220 - 110), start);
      filter.Q.setValueAtTime(2.6, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(h.g, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
      src.stop(start + 0.036);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210 + Math.random() * 90, start);
      osc.frequency.exponentialRampToValueAtTime(110, start + 0.028);
      const oGain = ctx.createGain();
      oGain.gain.setValueAtTime(0.0001, start);
      oGain.gain.linearRampToValueAtTime(h.g * 0.45, start + 0.002);
      oGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.03);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.032);
    }
  } catch {
    // Ignore audio errors in restricted webviews
  }
}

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
 * Computes ALL legally reachable chained targets (1, 2, 3, or 4 steps) for a selected checker
 * strictly honoring the official max-die rule so e.g. double 3 highlights +3, +6, +9, +12.
 */
function computeChainedTargets(
  previewBoard: BoardState,
  seat: 0 | 1,
  selectedFrom: number | 'bar',
  unusedDice: number[],
  neededTotalRemaining: number,
  requiredSingleDie: number
): Map<number | 'off', ChainedTarget> {
  const result = new Map<number | 'off', ChainedTarget>();
  if (unusedDice.length === 0 || neededTotalRemaining <= 0) return result;

  // Verify a candidate prefix chain can still complete the full required move count
  const canStillComplete = (bAfter: BoardState, remAfter: number[], stepsUsed: number): boolean => {
    const stillNeeded = neededTotalRemaining - stepsUsed;
    if (stillNeeded <= 0) return true;
    const sub = computeMaxLenAndRequiredDie(bAfter, seat, remAfter);
    return sub.maxLen >= stillNeeded;
  };

  const dfs = (
    curPos: number | 'bar',
    curBoard: BoardState,
    rem: number[],
    stepsSoFar: BackgammonMoveStep[],
    pathCoords: Array<number | 'bar' | 'off'>
  ) => {
    const triedDice = new Set<number>();
    for (let i = 0; i < rem.length; i++) {
      const die = rem[i];
      if (triedDice.has(die)) continue;
      triedDice.add(die);

      if (stepsSoFar.length === 0 && neededTotalRemaining === 1 && requiredSingleDie > 0 && die !== requiredSingleDie) {
        continue;
      }

      const legal = getSingleDieSteps(curBoard, seat, die).filter((st) => st.from === curPos);
      for (const st of legal) {
        const nb = cloneBoard(curBoard);
        applyStepMut(nb, seat, st);
        const nextRem = rem.slice();
        nextRem.splice(i, 1);
        const nextSteps = [...stepsSoFar, st];
        const nextPath = [...pathCoords, st.to];

        if (!canStillComplete(nb, nextRem, nextSteps.length)) continue;

        const existing = result.get(st.to);
        const totalPips = nextSteps.reduce((sum, x) => sum + x.die, 0);
        const hasHit = nextSteps.some((x) => Boolean(x.hit));
        // Keep shortest chain to each destination (or prefer one that hits if same length)
        if (
          !existing ||
          nextSteps.length < existing.steps.length ||
          (nextSteps.length === existing.steps.length && hasHit && !existing.hasHit)
        ) {
          result.set(st.to, {
            dest: st.to,
            steps: nextSteps,
            totalPips,
            hasHit,
            pathCoords: nextPath,
          });
        }

        if (st.to !== 'off' && nextRem.length > 0 && nextSteps.length < 4) {
          dfs(st.to, nb, nextRem, nextSteps, nextPath);
        }
      }
    }
  };

  dfs(selectedFrom, previewBoard, unusedDice, [], [selectedFrom]);
  return result;
}

/**
 * Every player sees their own home board at the BOTTOM-RIGHT.
 */
function pointToVisual(serverIdx: number, mySeat: 0 | 1): { row: 'top' | 'bot'; col: number } {
  const p = mySeat === 0 ? serverIdx : 23 - serverIdx;
  if (p >= 0 && p <= 5) return { row: 'bot', col: 11 - p };
  if (p >= 6 && p <= 11) return { row: 'bot', col: 11 - p };
  return { row: 'top', col: p - 12 };
}

function getColXPct(col: number): number {
  return col < 6 ? LEFT_COL_PCT[col] : RIGHT_COL_PCT[col - 6];
}

const MAX_VISIBLE_STACK = 5;

function checkerPosPct(
  serverIdx: number,
  stackIndex: number,
  _totalCount: number,
  mySeat: 0 | 1,
  boardAspect = BOARD_ASPECT
): { xPct: number; yPct: number } {
  const { row, col } = pointToVisual(serverIdx, mySeat);
  const xPct = getColXPct(col);
  const radYPct = (CHECKER_DIAM_PCT / 2) / boardAspect;
  // Constant tight touching step — never spreads checkers apart when count exceeds 5
  const naturalStep = (CHECKER_DIAM_PCT * 0.94) / boardAspect;
  const clampedIdx = Math.min(Math.max(0, stackIndex), MAX_VISIBLE_STACK - 1);
  const yPct =
    row === 'top'
      ? TOP_BASE_PCT + radYPct + clampedIdx * naturalStep
      : BOT_BASE_PCT - radYPct - clampedIdx * naturalStep;
  return { xPct, yPct };
}

function coordToPct(
  coord: number | 'bar' | 'off',
  board: BoardState,
  seat: 0 | 1,
  mySeat: 0 | 1,
  boardAspect = BOARD_ASPECT
): { xPct: number; yPct: number } {
  if (coord === 'bar') {
    return { xPct: BAR_CENTER_PCT, yPct: seat === mySeat ? 56 : 36 };
  }
  if (coord === 'off') {
    return { xPct: 95.5, yPct: seat === mySeat ? 78 : 20 };
  }
  const val = board.points[coord];
  const cnt = Math.max(1, Math.abs(val));
  return checkerPosPct(coord, cnt - 1, cnt, mySeat, boardAspect);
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

const TURN_DURATION_SEC = 45;

function ScoreStars({
  score,
  total,
  goldTheme,
}: {
  score: number;
  total: number;
  goldTheme?: boolean;
}) {
  const count = Math.max(1, Math.min(5, total || 3));
  const fillLit = goldTheme ? '#fbbf24' : '#fde047';
  const strokeLit = '#fef9c3';
  const strokeEmpty = 'rgba(245, 216, 125, 0.55)';
  return (
    <View style={styles.starsRow}>
      {Array.from({ length: count }).map((_, idx) => {
        const lit = idx < score;
        if (Platform.OS === 'web') {
          return (
            <svg
              key={`st-${idx}`}
              width={15}
              height={15}
              viewBox="0 0 24 24"
              style={{
                filter: lit ? 'drop-shadow(0 0 4px rgba(253, 224, 71, 0.85))' : undefined,
              }}
            >
              <path
                d="M12 2.4l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.29 6.16 20.36l1.11-6.5-4.72-4.6 6.53-.95L12 2.4z"
                fill={lit ? fillLit : 'rgba(2, 22, 17, 0.65)'}
                stroke={lit ? strokeLit : strokeEmpty}
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
          );
        }
        return (
          <Text
            key={`st-${idx}`}
            style={[
              styles.starGlyph,
              lit ? styles.starGlyphLit : styles.starGlyphEmpty,
            ]}
          >
            {lit ? '★' : '☆'}
          </Text>
        );
      })}
    </View>
  );
}

function CircularTurnTimer({
  seconds,
  active,
  goldTheme,
  formatNum,
}: {
  seconds: number;
  active: boolean;
  goldTheme?: boolean;
  formatNum: (n: number | string) => string;
}) {
  const size = 38;
  const clamped = Math.max(0, Math.min(TURN_DURATION_SEC, seconds));
  const ratio = active ? clamped / TURN_DURATION_SEC : 0;
  const urgent = active && clamped <= 10;
  const ringColor = urgent ? '#f87171' : goldTheme ? '#fbbf24' : '#4ade80';
  const r = 16;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - ratio);

  return (
    <View
      style={[
        styles.timerCircleWrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
        active
          ? {
              borderColor: urgent ? '#f87171' : goldTheme ? 'rgba(251,191,36,0.45)' : 'rgba(74,222,128,0.45)',
              backgroundColor: urgent ? 'rgba(127, 29, 29, 0.72)' : 'rgba(3, 28, 22, 0.96)',
            }
          : styles.timerCircleIdle,
      ]}
    >
      {Platform.OS === 'web' && active ? (
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          style={{ position: 'absolute', left: 0, top: 0, transform: 'rotate(-90deg)' }}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={2.8}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={ringColor}
            strokeWidth={2.8}
            strokeDasharray={circ}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
      ) : null}
      <Text
        style={[
          styles.timerCircleTxt,
          active
            ? { color: urgent ? '#fecaca' : goldTheme ? '#fef08a' : '#dcfce7' }
            : styles.timerCircleTxtIdle,
        ]}
      >
        {active ? formatNum(clamped) : '—'}
      </Text>
    </View>
  );
}

function StripIconUndo({ enabled }: { enabled: boolean }) {
  const stroke = enabled ? '#fff7ed' : 'rgba(232, 213, 168, 0.45)';
  if (Platform.OS !== 'web') {
    return <Text style={{ color: stroke, fontSize: 22, fontWeight: '900', marginTop: -2 }}>↩</Text>;
  }
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <path
        d="M9 14L4 9l5-5"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4 9h10.5a5.5 5.5 0 0 1 0 11H12"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StripIconDice({ enabled }: { enabled: boolean }) {
  const bg = enabled ? '#fff6cc' : '#8b7b56';
  const pip = enabled ? '#2b1604' : '#3d3320';
  if (Platform.OS !== 'web') {
    return <Text style={{ fontSize: 22, opacity: enabled ? 1 : 0.45 }}>🎲</Text>;
  }
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <rect x="2.5" y="2.5" width="19" height="19" rx="4.5" fill={bg} stroke={pip} strokeWidth="1.4" />
      <circle cx="8" cy="8" r="1.7" fill={pip} />
      <circle cx="16" cy="8" r="1.7" fill={pip} />
      <circle cx="12" cy="12" r="1.7" fill={pip} />
      <circle cx="8" cy="16" r="1.7" fill={pip} />
      <circle cx="16" cy="16" r="1.7" fill={pip} />
    </svg>
  );
}

function StripIconConfirm({ enabled }: { enabled: boolean }) {
  const stroke = enabled ? '#ecfdf5' : 'rgba(232, 213, 168, 0.42)';
  if (Platform.OS !== 'web') {
    return <Text style={{ color: stroke, fontSize: 22, fontWeight: '900' }}>✓</Text>;
  }
  return (
    <svg width={23} height={23} viewBox="0 0 24 24" fill="none">
      <path
        d="M5 12.5l4.8 4.8L19 7.8"
        stroke={stroke}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BearOffTray({
  count,
  gold,
  canBearOff,
  bearOffPips = 0,
  doublesLeft = 0,
  onPress,
  formatNum,
}: {
  count: number;
  gold?: boolean;
  canBearOff?: boolean;
  bearOffPips?: number;
  doublesLeft?: number;
  onPress?: () => void;
  formatNum: (n: number | string) => string;
}) {
  const safeCount = Math.max(0, Math.min(15, count));
  const inner = (
    <View
      style={[
        styles.bearOffTray,
        gold ? styles.bearOffTrayGold : styles.bearOffTrayGreen,
        canBearOff && styles.bearOffTrayActive,
      ]}
    >
      <View style={styles.bearOffDiscsRow}>
        {Array.from({ length: 15 }).map((_, idx) => {
          const filled = idx < safeCount;
          return (
            <View
              key={`bo-${idx}`}
              style={[
                styles.bearOffSliver,
                filled
                  ? gold
                    ? styles.bearOffSliverGold
                    : styles.bearOffSliverGreen
                  : styles.bearOffSliverEmpty,
              ]}
            />
          );
        })}
      </View>

      <View style={styles.bearOffMetaCol}>
        {doublesLeft > 0 ? (
          <View style={styles.doublesChip}>
            <Text style={styles.doublesChipTxt}>×{formatNum(doublesLeft)}</Text>
          </View>
        ) : null}
        {canBearOff && bearOffPips > 0 ? (
          <View style={styles.bearOffActionBadge}>
            <Text style={styles.bearOffActionBadgeTxt}>+{formatNum(bearOffPips)}</Text>
          </View>
        ) : (
          <View style={[styles.bearOffCountBadge, gold ? styles.bearOffCountGold : styles.bearOffCountGreen]}>
            <Text style={[styles.bearOffCountTxt, gold && styles.bearOffCountTxtGold]}>
              {formatNum(safeCount)}/{formatNum(15)}
            </Text>
          </View>
        )}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        activeOpacity={canBearOff ? 0.8 : 1}
        disabled={!canBearOff}
        onPress={onPress}
        style={styles.bearOffTrayTouch}
      >
        {inner}
      </TouchableOpacity>
    );
  }
  return <View style={styles.bearOffTrayTouch}>{inner}</View>;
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
  // Match MiniGamesScreen flappyBackdrop (padding: 10 each side, maxWidth: 436) minus root borderWidth (1.5 each side)
  const screenW = Math.min(Math.max((win.width || 390) - 20, 300), 436) - 3;

  const [room, setRoom] = useState<BackgammonRoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [showJoinBox, setShowJoinBox] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [micOn, setMicOn] = useState(false);

  // Local staging state during player's move turn
  const [stagedSteps, setStagedSteps] = useState<BackgammonMoveStep[]>([]);
  const [selectedFrom, setSelectedFrom] = useState<number | 'bar' | null>(null);

  // Smooth checker animation state (used for BOTH player AND opponent moves!)
  const [activeAnim, setActiveAnim] = useState<ActiveCheckerAnim | null>(null);
  const [animBoardOverride, setAnimBoardOverride] = useState<BoardState | null>(null);
  const animProgress = useRef(new Animated.Value(0)).current;
  const animQueueRef = useRef<Array<{ anim: ActiveCheckerAnim; before: BoardState; after: BoardState }>>([]);
  const animRunningRef = useRef(false);
  const lastAnimatedOppMoveIdRef = useRef<number>(0);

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
  const boardAspectRef = useRef<number>(BOARD_ASPECT);
  const diceAnim = useRef(new Animated.Value(1)).current;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setToast(null);
    }, 2400);
  }, []);

  const pumpAnimQueue = useCallback(() => {
    if (animRunningRef.current) return;
    const item = animQueueRef.current.shift();
    if (!item) {
      if (mountedRef.current) {
        setActiveAnim(null);
        setAnimBoardOverride(null);
      }
      return;
    }
    animRunningRef.current = true;
    // Reset progress to 0 BEFORE swapping activeAnim so the first frame never flashes at destination
    animProgress.setValue(0);
    setAnimBoardOverride(item.before);
    setActiveAnim(item.anim);
    Animated.timing(animProgress, {
      toValue: 1,
      duration: 520,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start(() => {
      animRunningRef.current = false;
      if (!mountedRef.current) return;
      if (animQueueRef.current.length === 0) {
        setActiveAnim(null);
        setAnimBoardOverride(null);
      } else {
        pumpAnimQueue();
      }
    });
  }, [animProgress]);

  const enqueueMoveAnims = useCallback(
    (startBoard: BoardState, steps: BackgammonMoveStep[], seat: 0 | 1, viewerSeat: 0 | 1, isMine: boolean) => {
      let cur = cloneBoard(startBoard);
      for (const st of steps) {
        // Compute exact top-checker origin BEFORE removing it from the stack
        const curAspect = boardAspectRef.current || BOARD_ASPECT;
        const fromPct = coordToPct(st.from, cur, seat, viewerSeat, curAspect);
        const before = cloneBoard(cur);
        // Hide the moving piece at origin while it glides (by decrementing origin count temporarily)
        const sign = seat === 0 ? 1 : -1;
        if (st.from === 'bar') {
          before.bar[seat] = Math.max(0, before.bar[seat] - 1);
        } else if (before.points[st.from] * sign > 0) {
          before.points[st.from] -= sign;
        }
        const after = cloneBoard(cur);
        applyStepMut(after, seat, st);
        // Compute exact landing slot AFTER placing the checker
        const toPct = coordToPct(st.to, after, seat, viewerSeat, curAspect);
        animQueueRef.current.push({
          anim: { from: st.from, to: st.to, fromPct, toPct, seat, isMine, hit: st.hit },
          before,
          after,
        });
        cur = after;
      }
      pumpAnimQueue();
    },
    [pumpAnimQueue]
  );

  const applyRoom = useCallback(
    (next: BackgammonRoomView) => {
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

      // Animate opponent's newly committed moves sequentially!
      const mySeatNow = next.players.find((p) => p.userId === user.userId)?.seat ?? 0;
      if (
        prev &&
        prev.id === next.id &&
        prev.round === next.round &&
        next.lastMoveId > lastAnimatedOppMoveIdRef.current &&
        next.lastMoveSeat !== null &&
        next.lastMoveSeat !== mySeatNow &&
        next.lastMoveSteps.length > 0
      ) {
        lastAnimatedOppMoveIdRef.current = next.lastMoveId;
        const prevBoard: BoardState = {
          points: prev.points.slice(),
          bar: [prev.bar[0], prev.bar[1]],
          borneOff: [prev.borneOff[0], prev.borneOff[1]],
        };
        enqueueMoveAnims(prevBoard, next.lastMoveSteps, next.lastMoveSeat, mySeatNow, false);
      } else if (isNewRoom || (prev && prev.round !== next.round)) {
        lastAnimatedOppMoveIdRef.current = next.lastMoveId || 0;
        animQueueRef.current = [];
        animRunningRef.current = false;
        setActiveAnim(null);
        setAnimBoardOverride(null);
      } else {
        lastAnimatedOppMoveIdRef.current = Math.max(lastAnimatedOppMoveIdRef.current, next.lastMoveId || 0);
      }

      roomRef.current = next;
      setRoom(next);

      const turnKey = `${next.id}:${next.round}:${next.turnSeat}:${next.turnPhase}:${next.turnStartedAt}:${next.dice.join(',')}`;
      if (turnKey !== lastTurnKeyRef.current) {
        lastTurnKeyRef.current = turnKey;
        setStagedSteps([]);
        setSelectedFrom(null);
      }

      const diceKey = `${next.round}:${next.turnStartedAt}:${next.dice.join('-')}`;
      if (next.dice.length === 2 && diceKey !== lastDiceAnimKeyRef.current) {
        lastDiceAnimKeyRef.current = diceKey;
        if (!isNewRoom) {
          playDiceRollSound();
        }
        diceAnim.setValue(0);
        Animated.timing(diceAnim, {
          toValue: 1,
          duration: 500,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }).start();
      }
    },
    [diceAnim, enqueueMoveAnims, user.userId]
  );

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
      animQueueRef.current = [];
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

  // Displayed board uses the animation mid-step snapshot when a checker is actively gliding
  const displayBoard = animBoardOverride ?? previewBoard;

  // All legal single-step moves available from previewBoard (used to show selectable dots)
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

  // Multi-step chained move guides (shows +3, +6, +9, +12 for double 3, or +3, +5, +8 for 5-3!)
  const chainedTargets = useMemo<Map<number | 'off', ChainedTarget>>(() => {
    if (!room || !isMyTurn || room.turnPhase !== 'move' || selectedFrom === null) {
      return new Map();
    }
    const neededTotalRemaining = Math.max(0, turnMeta.maxLen - stagedSteps.length);
    return computeChainedTargets(
      previewBoard,
      mySeat,
      selectedFrom,
      unusedDice,
      neededTotalRemaining,
      turnMeta.requiredSingleDie
    );
  }, [room, isMyTurn, selectedFrom, turnMeta, stagedSteps.length, previewBoard, mySeat, unusedDice]);

  const canConfirmMove =
    isMyTurn && room?.turnPhase === 'move' && stagedSteps.length === turnMeta.maxLen && turnMeta.maxLen > 0;
  const canRoll = isMyTurn && room?.turnPhase === 'roll' && !busy;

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
    getBgAudioCtx();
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

  const handleOfferDouble = async () => {
    if (!room || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await backgammonOfferDouble(room.id);
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kbg_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleRespondDouble = async (accept: boolean) => {
    if (!room || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await backgammonRespondDouble(room.id, accept);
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

  const handleStageChain = (chain: ChainedTarget) => {
    const boardBefore = cloneBoard(previewBoard);
    enqueueMoveAnims(boardBefore, chain.steps, mySeat, mySeat, true);
    setStagedSteps((prev) => [...prev, ...chain.steps]);
    setSelectedFrom(null);
  };

  const handlePointPress = (serverIdx: number) => {
    if (!isMyTurn || room?.turnPhase !== 'move' || busy) return;
    const chain = chainedTargets.get(serverIdx);
    if (chain) {
      handleStageChain(chain);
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
    const chain = chainedTargets.get('off');
    if (chain) handleStageChain(chain);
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

  const confirmAndExit = () => {
    setExitConfirmOpen(false);
    const r = roomRef.current;
    if (r) {
      void backgammonLeaveRoom(r.id).catch(() => {});
    }
    stopSharedRawStream(user.userId);
    onClose();
  };

  const requestExit = () => {
    const r = roomRef.current;
    if (r && (r.phase === 'countdown' || r.phase === 'playing' || r.phase === 'round_over')) {
      setExitConfirmOpen(true);
      return;
    }
    confirmAndExit();
  };

  const shareUrl = room ? `${APP_CONFIG.WEB_APP_URL}/?backgammon=${encodeURIComponent(room.inviteCode)}` : '';

  const copyText = async (val: string) => {
    if (!val) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(val);
        showToast(t('kbg_copied'));
        return;
      }
    } catch {
      // fallback
    }
    showToast(val);
  };

  const copyShareLink = () => copyText(shareUrl);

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

  const hdrH = Math.round(screenW * HEADER_ASPECT);
  const ftrH = Math.round(screenW * FOOTER_ASPECT);

  /* ---------------- 1. Lobby / Entry View ---------------- */
  if (!room) {
    return (
      <View style={styles.root}>
        <View style={[styles.headerChromeWrap, { height: hdrH }]}>
          <Image
            source={{ uri: uiAsset('/brand/bg-header.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <View style={styles.headerInnerStrip}>
            <TouchableOpacity
              onPress={onClose}
              style={styles.backCircle}
              activeOpacity={0.85}
              accessibilityLabel={t('kbg_exit_btn')}
            >
              <Text style={styles.backCircleTxt}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.hdrTitle} numberOfLines={1}>
              {t('kbg_title')}
            </Text>
            <View style={{ width: 34 }} />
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
        <View style={[styles.headerChromeWrap, { height: hdrH }]}>
          <Image
            source={{ uri: uiAsset('/brand/bg-header.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <View style={styles.headerInnerStrip}>
            <TouchableOpacity
              onPress={requestExit}
              style={styles.backCircle}
              activeOpacity={0.85}
              accessibilityLabel={t('kbg_exit_btn')}
            >
              <Text style={styles.backCircleTxt}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.hdrTitle} numberOfLines={1}>
              {t('kbg_title')}
            </Text>
            <TouchableOpacity onPress={() => void openNativeShare()} style={styles.hdrIconChip} activeOpacity={0.85}>
              <Image
                source={{ uri: uiAsset('/ui-miz/mz-ic-share-on.webp'), cache: 'force-cache' }}
                style={{ width: 17, height: 17 }}
                resizeMode="contain"
              />
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.waitScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.waitCard}>
            <ActivityIndicator size="large" color="#f5d87d" />
            <Text style={styles.waitTitle}>
              {room.isPublic ? t('kbg_waiting_random') : t('kbg_waiting_friend')}
            </Text>
            <Text style={styles.waitSub}>{t('kbg_waiting_hint')}</Text>

            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => void copyText(room.inviteCode)}
              style={styles.codeBox}
            >
              <Text style={styles.codeLabel}>{t('kbg_code_label')}</Text>
              <Text style={styles.codeValue}>{room.inviteCode}</Text>
            </TouchableOpacity>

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
  // Exact inner-width geometry so vertical flat gap === curved horizontal gap inside header/footer arches
  const archGapPx = Math.max(5, Math.round(screenW * 0.016));
  const headerArchOverlap = Math.round(hdrH * 0.341 - archGapPx);
  const footerArchOverlap = Math.round(ftrH * 0.273 - archGapPx);
  const archR = Math.round(Math.min(26, screenW * 0.062));
  const oppBarH = 54;
  const myBarH = 54;
  const stripH = 46;
  const stripGap = 6;
  const usedVertical =
    (hdrH - headerArchOverlap) +
    oppBarH +
    stripGap +
    stripH +
    stripGap +
    stripGap +
    stripH +
    stripGap +
    myBarH +
    (ftrH - footerArchOverlap) +
    4;
  const effectiveWinH = Math.max(600, Math.min(win.height || 800, 920) - 20);
  const availBoardH = Math.max(290, effectiveWinH - usedVertical);
  const boardW = Math.round(screenW);
  const boardH = Math.round(Math.min(availBoardH, Math.max(boardW * BOARD_ASPECT, boardW * 1.48)));
  const boardAspect = boardH / boardW;
  boardAspectRef.current = boardAspect;
  const checkerSize = Math.round(boardW * (CHECKER_DIAM_PCT / 100));
  const boardDieSize = Math.round(boardW * 0.115);
  const doubleValue = Math.max(1, room.doubleValue || 1);
  const nextDoubleValue = Math.min(64, doubleValue * 2);
  const doubleOwnerSeat = room.doubleOwnerSeat ?? null;
  const doubleOfferPending = Boolean(room.doubleOfferPending);
  const isWaitingMyDouble = Boolean(
    room.phase === 'playing' && doubleOfferPending && room.doubleOfferedBySeat === mySeat
  );
  const isOppOfferingDouble = Boolean(
    room.phase === 'playing' && doubleOfferPending && room.doubleOfferedBySeat !== null && room.doubleOfferedBySeat !== mySeat
  );
  const canOfferDouble = Boolean(
    isMyTurn &&
      room.phase === 'playing' &&
      room.turnPhase === 'roll' &&
      !doubleOfferPending &&
      doubleValue < 64 &&
      (doubleOwnerSeat === null || doubleOwnerSeat === mySeat) &&
      !busy
  );
  const inMovePhase = Boolean(isMyTurn && room.phase === 'playing' && room.turnPhase === 'move');
  const canUndo = Boolean(isMyTurn && room.phase === 'playing' && stagedSteps.length > 0 && !busy);
  const hasRolledDice = room.dice.length === 2 && room.phase !== 'round_over';
  const topDie0 = hasRolledDice ? room.dice[0] : 6;
  const topDie1 = hasRolledDice ? room.dice[1] : 6;
  const doublesLeft =
    hasRolledDice && room.dice[0] === room.dice[1] && room.phase === 'playing'
      ? isMyTurn
        ? unusedDice.length
        : 4
      : 0;
  const canBearOff = Boolean(inMovePhase && chainedTargets.has('off'));
  const bearOffPips = chainedTargets.get('off')?.totalPips ?? 0;
  const stripDieSize = stripH - 4;
  const ltrWebStyle = Platform.OS === 'web' ? ({ direction: 'ltr' } as any) : undefined;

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
    const oppName = opponent?.displayName || t('kbg_opponent');
    if (isWaitingMyDouble) {
      bannerText = t('kbg_double_waiting', { a0: oppName });
    } else if (isOppOfferingDouble) {
      bannerText = t('kbg_double_offer_title', { a0: formatDigits(nextDoubleValue) });
    } else if (isMyTurn) {
      if (room.turnPhase === 'blocked') bannerText = t('kbg_turn_blocked_you');
      else if (room.turnPhase === 'roll') bannerText = t('kbg_turn_roll_you');
      else if (previewBoard.bar[mySeat] > 0) bannerText = t('kbg_bar_hint');
      else if (canConfirmMove) bannerText = t('kbg_turn_confirm_you');
      else bannerText = t('kbg_turn_move_you');
    } else {
      if (room.turnPhase === 'blocked') bannerText = t('kbg_turn_blocked_opp', { a0: oppName });
      else if (room.turnPhase === 'roll') bannerText = t('kbg_turn_opp_roll', { a0: oppName });
      else bannerText = t('kbg_turn_opp_move', { a0: oppName });
    }
  } else if (room.phase === 'round_over') {
    bannerText = t('kbg_next_round_timer', { a0: formatDigits(restLeftSec) });
  }

  // Animated flying checker coordinate interpolation (exact origin/destination, smooth upward lift arc)
  const animFromPct = activeAnim ? activeAnim.fromPct : null;
  const animToPct = activeAnim ? activeAnim.toPct : null;
  const animXPx =
    animFromPct && animToPct
      ? animProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [(animFromPct.xPct / 100) * boardW, (animToPct.xPct / 100) * boardW],
        })
      : 0;
  const animYPx =
    animFromPct && animToPct
      ? (() => {
          const y0 = (animFromPct.yPct / 100) * boardH;
          const y1 = (animToPct.yPct / 100) * boardH;
          return animProgress.interpolate({
            inputRange: [0, 0.25, 0.5, 0.75, 1],
            outputRange: [
              y0,
              y0 + (y1 - y0) * 0.25 - 12,
              y0 + (y1 - y0) * 0.5 - 17,
              y0 + (y1 - y0) * 0.75 - 12,
              y1,
            ],
          });
        })()
      : 0;
  const animScale = animProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 1.12, 1],
  });

  const diceTranslateY = diceAnim.interpolate({ inputRange: [0, 0.55, 1], outputRange: [-38, 6, 0] });
  const diceScale = diceAnim.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.62, 1.12, 1] });
  const diceRotate = diceAnim.interpolate({ inputRange: [0, 1], outputRange: ['-200deg', '0deg'] });

  const myVotedNext = room.nextRoundVotes.includes(user.userId);
  const myVotedRematch = room.rematchVotes.includes(user.userId);
  const winTypeLabel =
    room.roundWinType === 'black_mars'
      ? t('kbg_win_black_mars')
      : room.roundWinType === 'mars'
      ? t('kbg_win_mars')
      : room.roundWinType === 'double_drop'
      ? t('kbg_win_double_drop')
      : t('kbg_win_normal');

  return (
    <View style={styles.root}>
      {/* TOP GROUP: Header + Opponent Bar locked together so arch gap stays exact */}
      <View style={styles.edgeGroup}>
        <View style={[styles.headerChromeWrap, { height: hdrH, zIndex: 12 }]}>
          <Image
            source={{ uri: uiAsset('/brand/bg-header.webp'), cache: 'force-cache' }}
            style={styles.fullAbs}
            resizeMode="stretch"
          />
          <View style={styles.headerInnerStrip}>
            <TouchableOpacity
              onPress={requestExit}
              style={styles.backCircle}
              activeOpacity={0.85}
              accessibilityLabel={t('kbg_exit_btn')}
            >
              <Text style={styles.backCircleTxt}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.hdrTitle} numberOfLines={1}>
              {t('kbg_title')}
            </Text>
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

        <TouchableOpacity
          activeOpacity={0.88}
          onPress={openOpponentProfile}
          style={[
            styles.archPlayerBar,
            styles.archPlayerBarTop,
            {
              marginTop: -headerArchOverlap,
              width: '87.5%',
              minHeight: oppBarH,
              borderTopLeftRadius: archR,
              borderTopRightRadius: archR,
              borderBottomLeftRadius: 14,
              borderBottomRightRadius: 14,
              zIndex: 14,
            },
            !isMyTurn && room.phase === 'playing' && styles.archPlayerBarGoldActive,
          ]}
        >
          <PlayerAvatar
            uri={opponent?.avatarUrl}
            name={opponent?.displayName || t('kbg_opponent')}
            size={40}
            gold
          />
          <View style={styles.playerMeta}>
            <View style={styles.playerNameStarsRow}>
              <ScoreStars score={opponent?.score ?? 0} total={room.targetScore} goldTheme />
              <Text style={styles.playerName} numberOfLines={1}>
                {opponent?.displayName || t('kbg_opponent')}
              </Text>
            </View>
            <View style={styles.playerStatsRow}>
              <Image
                source={{ uri: uiAsset('/brand/bg-checker-gold.webp'), cache: 'force-cache' }}
                style={{ width: 14, height: 14 }}
              />
              <Text style={styles.playerStatTxt}>
                {t('kbg_pip')} {formatDigits(oppPip)} · {t('kbg_off_count', { a0: formatDigits(displayBoard.borneOff[oppSeat]) })}
              </Text>
            </View>
          </View>
          <CircularTurnTimer
            seconds={turnLeftSec}
            active={!isMyTurn && room.phase === 'playing'}
            goldTheme
            formatNum={formatDigits}
          />
        </TouchableOpacity>
      </View>

      {/* TOP SYMMETRIC STRIP (Non-interactive): Die 1 (left) | Opponent Bear-Off Tray (center) | Die 2 (right) */}
      <View
        style={[
          styles.stripRow,
          ltrWebStyle,
          { height: stripH, marginTop: stripGap },
        ]}
      >
        <View style={[styles.squareSlot, { width: stripH, height: stripH }]}>
          <Animated.View
            style={{
              transform: hasRolledDice ? [{ scale: diceScale }, { rotate: diceRotate }] : undefined,
            }}
          >
            <GoldDie
              value={topDie0}
              size={stripDieSize}
              used={hasRolledDice && isMyTurn && usedDieFlags[0]}
              idPrefix="top0"
            />
          </Animated.View>
        </View>

        <BearOffTray
          count={displayBoard.borneOff[oppSeat]}
          gold
          doublesLeft={doublesLeft}
          formatNum={formatDigits}
        />

        <View style={[styles.squareSlot, { width: stripH, height: stripH }]}>
          <Animated.View
            style={{
              transform: hasRolledDice ? [{ scale: diceScale }, { rotate: diceRotate }] : undefined,
            }}
          >
            <GoldDie
              value={topDie1}
              size={stripDieSize}
              used={hasRolledDice && isMyTurn && usedDieFlags[1]}
              idPrefix="top1"
            />
          </Animated.View>
        </View>
      </View>

      {/* Centered Board Container: equal vertical spacing relative to both player bars */}
      <View style={styles.boardCenterWrap}>
        <View style={{ width: boardW, height: boardH, alignSelf: 'center', position: 'relative' }}>
        <Image
          source={{ uri: uiAsset('/brand/bg-board.webp'), cache: 'force-cache' }}
          style={styles.fullAbs}
          resizeMode="stretch"
        />

        {/* SVG Chained Trajectory Arcs (+3 -> +6 -> +9 -> +12) */}
        {Platform.OS === 'web' && selectedFrom !== null && chainedTargets.size > 0 ? (
          <View pointerEvents="none" style={[styles.fullAbs, { zIndex: 35 }]}>
            <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
              {Array.from(chainedTargets.values()).map((chain) => {
                if (chain.dest === 'off' || chain.pathCoords.length < 2) return null;
                const color = chain.hasHit ? '#fde047' : chain.steps.length > 1 ? '#67e8f9' : '#4ade80';
                return chain.pathCoords.slice(0, -1).map((fromC, idx) => {
                  const toC = chain.pathCoords[idx + 1];
                  if (toC === 'off') return null;
                  const p1 = coordToPct(fromC, previewBoard, mySeat, mySeat, boardAspect);
                  const p2 = coordToPct(toC, previewBoard, mySeat, mySeat, boardAspect);
                  const midX = (p1.xPct + p2.xPct) / 2;
                  const midY = (p1.yPct + p2.yPct) / 2 - 7;
                  return (
                    <path
                      key={`arc-${chain.dest}-${idx}`}
                      d={`M ${p1.xPct} ${p1.yPct} Q ${midX} ${midY} ${p2.xPct} ${p2.yPct}`}
                      fill="none"
                      stroke={color}
                      strokeWidth={chain.steps.length > 1 ? '0.52' : '0.68'}
                      strokeDasharray="1.8 1.2"
                      strokeLinecap="round"
                      strokeOpacity="0.88"
                    />
                  );
                });
              })}
            </svg>
          </View>
        ) : null}

        {/* Touch Hit Zones for All 24 Points */}
        {Array.from({ length: 24 }).map((_, serverIdx) => {
          const { row, col } = pointToVisual(serverIdx, mySeat);
          const xPct = getColXPct(col);
          const isSrc = selectableSources.has(serverIdx);
          const chain = chainedTargets.get(serverIdx);
          const isOppLast = oppLastDestSet.has(serverIdx);
          const val = previewBoard.points[serverIdx];
          const absCnt = Math.abs(val);
          const targetPos = checkerPosPct(serverIdx, Math.max(0, absCnt), Math.max(1, absCnt + 1), mySeat, boardAspect);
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
                    top: row === 'top' ? '3.5%' : '54%',
                    height: row === 'top' ? '42.5%' : '38%',
                  },
                ]}
              />

              {/* Guide Dot & Opponent Last-Move Line centered on the wooden rim strip under the checkers */}
              {isOppLast ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.oppLastGlow,
                    {
                      left: `${xPct - 2.3}%`,
                      width: '4.6%',
                      top: row === 'top' ? '1.9%' : '93.5%',
                      marginTop: -2,
                    },
                  ]}
                />
              ) : null}
              {isSrc && selectedFrom === null ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.srcHintDot,
                    {
                      left: `${xPct}%`,
                      top: row === 'top' ? '1.9%' : '93.5%',
                      marginLeft: -4,
                      marginTop: -4,
                    },
                  ]}
                />
              ) : null}

              {chain ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleStageChain(chain)}
                  style={[
                    styles.destMarker,
                    {
                      left: `${targetPos.xPct}%`,
                      top: `${targetPos.yPct}%`,
                      width: checkerSize * 1.02,
                      height: checkerSize * 1.02,
                      borderRadius: checkerSize,
                      marginLeft: -checkerSize * 0.51,
                      marginTop: -checkerSize * 0.51,
                    },
                    chain.steps.length > 1 && styles.destMarkerMulti,
                    chain.hasHit && styles.destMarkerHit,
                  ]}
                >
                  <Text style={styles.destDieTxt}>+{formatDigits(chain.totalPips)}</Text>
                </TouchableOpacity>
              ) : null}
            </React.Fragment>
          );
        })}

        {/* Render Checkers on All 24 Points (capped at 5 tightly-stacked discs + count badge when >5) */}
        {displayBoard.points.map((val, serverIdx) => {
          if (val === 0) return null;
          const ownerSeat: 0 | 1 = val > 0 ? 0 : 1;
          const isMine = ownerSeat === mySeat;
          const count = Math.abs(val);
          const visibleCount = Math.min(count, MAX_VISIBLE_STACK);
          const isPointSelected = selectedFrom === serverIdx;

          return Array.from({ length: visibleCount }).map((__, stackIdx) => {
            const isTop = stackIdx === visibleCount - 1;
            const pos = checkerPosPct(serverIdx, stackIdx, count, mySeat, boardAspect);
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
                {isTop && count > MAX_VISIBLE_STACK ? (
                  <View
                    style={[
                      styles.stackCountBadge,
                      isMine ? styles.stackCountBadgeGreen : styles.stackCountBadgeGold,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stackCountTxt,
                        !isMine && styles.stackCountTxtGold,
                      ]}
                    >
                      {formatDigits(count)}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          });
        })}

        {/* Center Bar Checkers */}
        {displayBoard.bar[mySeat] > 0 ? (
          <TouchableOpacity
            onPress={handleBarPress}
            activeOpacity={0.85}
            style={[
              styles.barStack,
              {
                left: `${BAR_CENTER_PCT}%`,
                top: '55%',
                width: checkerSize * 1.08,
                height: checkerSize * 1.08,
                marginLeft: -checkerSize * 0.54,
              },
              selectedFrom === 'bar' && styles.checkerSelectedGlow,
            ]}
          >
            <Image
              source={{ uri: uiAsset('/brand/bg-checker-green.webp'), cache: 'force-cache' }}
              style={styles.fullAbs}
            />
            <View style={styles.barCountBadge}>
              <Text style={styles.barCountTxt}>{formatDigits(displayBoard.bar[mySeat])}</Text>
            </View>
          </TouchableOpacity>
        ) : null}

        {displayBoard.bar[oppSeat] > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.barStack,
              {
                left: `${BAR_CENTER_PCT}%`,
                top: '34%',
                width: checkerSize * 1.04,
                height: checkerSize * 1.04,
                marginLeft: -checkerSize * 0.52,
              },
            ]}
          >
            <Image
              source={{ uri: uiAsset('/brand/bg-checker-gold.webp'), cache: 'force-cache' }}
              style={styles.fullAbs}
            />
            <View style={styles.barCountBadge}>
              <Text style={styles.barCountTxt}>{formatDigits(displayBoard.bar[oppSeat])}</Text>
            </View>
          </View>
        ) : null}

        {/* Doubling Cube Count Badges on Center Wooden Spine (just below top hinge & just above bottom hinge) */}
        <View
          pointerEvents="none"
          style={[
            styles.spineCubeBadge,
            { left: `${BAR_CENTER_PCT}%`, top: '25.5%' },
            doubleOwnerSeat === oppSeat && doubleValue > 1 && styles.spineCubeBadgeGoldActive,
          ]}
        >
          <Text
            style={[
              styles.spineCubeTxt,
              doubleOwnerSeat === oppSeat && doubleValue > 1 && styles.spineCubeTxtActive,
            ]}
          >
            ×{formatDigits(doubleValue)}
          </Text>
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.spineCubeBadge,
            { left: `${BAR_CENTER_PCT}%`, top: '69.8%' },
            doubleOwnerSeat === mySeat && doubleValue > 1 && styles.spineCubeBadgeGreenActive,
          ]}
        >
          <Text
            style={[
              styles.spineCubeTxt,
              doubleOwnerSeat === mySeat && doubleValue > 1 && styles.spineCubeTxtActive,
            ]}
          >
            ×{formatDigits(doubleValue)}
          </Text>
        </View>

        {/* Gliding Animated Checker (for BOTH player & opponent moves!) */}
        {activeAnim ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.flyingChecker,
              {
                width: checkerSize,
                height: checkerSize,
                marginLeft: -checkerSize / 2,
                marginTop: -checkerSize / 2,
                transform: [{ translateX: animXPx }, { translateY: animYPx }, { scale: animScale }],
              },
            ]}
          >
            <Image
              source={{
                uri: uiAsset(activeAnim.isMine ? '/brand/bg-checker-green-matte.webp' : '/brand/bg-checker-gold.webp'),
                cache: 'force-cache',
              }}
              style={styles.fullAbs}
            />
            <View pointerEvents="none" style={styles.flyingCheckerTint} />
          </Animated.View>
        ) : null}

        {/* On-Board Tumbling Dice — ALWAYS physical LEFT side of board (for both player & opponent rolls) */}
        {hasRolledDice ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.boardDiceLeftWrap,
              ltrWebStyle,
              {
                transform: [{ translateY: diceTranslateY }, { scale: diceScale }, { rotate: diceRotate }],
              },
            ]}
          >
            <GoldDie
              value={room.dice[0]}
              size={boardDieSize}
              used={isMyTurn && usedDieFlags[0]}
              tiltDeg={-10}
              idPrefix="brd0"
            />
            <GoldDie
              value={room.dice[1]}
              size={boardDieSize}
              used={isMyTurn && usedDieFlags[1]}
              tiltDeg={9}
              idPrefix="brd1"
            />
            {doublesLeft > 0 ? (
              <View style={styles.boardDoublesChip}>
                <Text style={styles.doublesChipTxt}>×{formatDigits(doublesLeft)}</Text>
              </View>
            ) : null}
          </Animated.View>
        ) : null}

        {/* On-Board Floating Action Button — ONLY shown when ACTIVE, physical RIGHT side */}
        {room.phase === 'playing' && isMyTurn && canRoll ? (
          <View style={[styles.boardRightActionWrap, ltrWebStyle]}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => void handleRoll()}
              style={[styles.boardCenterActionBtn, styles.boardCenterRollBtn]}
            >
              <Image
                source={{ uri: uiAsset('/brand/bg-btn-gold.webp'), cache: 'force-cache' }}
                style={[styles.fullAbs, { zIndex: 0 }]}
                resizeMode="stretch"
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, zIndex: 2 }}>
                <StripIconDice enabled />
                <Text style={styles.boardCenterRollTxt} numberOfLines={1}>
                  {t('kbg_btn_roll')}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        ) : room.phase === 'playing' && isMyTurn && canConfirmMove && !busy ? (
          <View style={[styles.boardRightActionWrap, ltrWebStyle]}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => void handleConfirmMove()}
              style={[styles.boardCenterActionBtn, styles.boardCenterConfirmReady]}
            >
              <StripIconConfirm enabled />
              <Text style={[styles.boardCenterActionTxt, styles.boardCenterActionTxtReady]} numberOfLines={1}>
                {t('kbg_btn_confirm')}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Opponent Double Offer Modal Overlay */}
        {isOppOfferingDouble ? (
          <View style={styles.roundOverOverlay}>
            <View style={styles.roundOverCard}>
              <Text style={styles.doubleOfferBadge}>×{formatDigits(nextDoubleValue)}</Text>
              <Text style={styles.roundOverTitle}>
                {t('kbg_double_offer_title', { a0: formatDigits(nextDoubleValue) })}
              </Text>
              <Text style={styles.confirmBody}>
                {t('kbg_double_offer_body', {
                  a0: opponent?.displayName || t('kbg_opponent'),
                  a1: formatDigits(nextDoubleValue),
                  a2: formatDigits(doubleValue),
                })}
              </Text>
              <View style={styles.confirmBtnRow}>
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void handleRespondDouble(true)}
                  activeOpacity={0.86}
                  style={styles.confirmCancelBtn}
                >
                  <Text style={styles.confirmCancelTxt}>
                    {t('kbg_double_accept', { a0: formatDigits(nextDoubleValue) })}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void handleRespondDouble(false)}
                  activeOpacity={0.86}
                  style={styles.confirmLeaveBtn}
                >
                  <Text style={styles.confirmLeaveTxt}>{t('kbg_double_decline')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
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
              <TouchableOpacity onPress={confirmAndExit} style={styles.finishExitBtn}>
                <Text style={styles.finishExitTxt}>{t('kbg_exit_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        </View>
      </View>

      {/* BOTTOM SYMMETRIC STRIP: Undo Square (left) | User Bear-Off Tray (center) | Dice / Confirm Square (right) */}
      <View
        style={[
          styles.stripRow,
          ltrWebStyle,
          { height: stripH, marginBottom: stripGap },
        ]}
      >
        {canOfferDouble ? (
          <TouchableOpacity
            activeOpacity={0.82}
            disabled={busy}
            onPress={() => void handleOfferDouble()}
            accessibilityLabel={t('kbg_double_btn', { a0: formatDigits(nextDoubleValue) })}
            style={[
              styles.squareBtn,
              styles.squareBtnDouble,
              { width: stripH, height: stripH },
            ]}
          >
            <Text style={styles.squareBtnDoubleTxt}>×{formatDigits(nextDoubleValue)}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.82}
            disabled={!canUndo}
            onPress={handleUndo}
            accessibilityLabel={t('kbg_btn_undo')}
            style={[
              styles.squareBtn,
              styles.squareBtnUndo,
              { width: stripH, height: stripH },
              !canUndo && styles.squareBtnDisabled,
            ]}
          >
            <StripIconUndo enabled={canUndo} />
          </TouchableOpacity>
        )}

        <BearOffTray
          count={displayBoard.borneOff[mySeat]}
          canBearOff={canBearOff}
          bearOffPips={bearOffPips}
          onPress={handleBearOffPress}
          formatNum={formatDigits}
        />

        {inMovePhase ? (
          <TouchableOpacity
            activeOpacity={0.82}
            disabled={!canConfirmMove || busy}
            onPress={() => void handleConfirmMove()}
            accessibilityLabel={t('kbg_btn_confirm')}
            style={[
              styles.squareBtn,
              canConfirmMove && !busy ? styles.squareBtnConfirmReady : styles.squareBtnConfirmIdle,
              { width: stripH, height: stripH },
              (!canConfirmMove || busy) && styles.squareBtnDisabled,
            ]}
          >
            <StripIconConfirm enabled={Boolean(canConfirmMove && !busy)} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.82}
            disabled={!canRoll}
            onPress={() => void handleRoll()}
            accessibilityLabel={t('kbg_btn_roll')}
            style={[
              styles.squareBtn,
              styles.squareBtnRoll,
              { width: stripH, height: stripH },
              !canRoll && styles.squareBtnDisabled,
            ]}
          >
            <StripIconDice enabled={canRoll} />
          </TouchableOpacity>
        )}
      </View>

      {/* BOTTOM GROUP: User Bar + Footer locked together so arch gap stays exact */}
      <View style={styles.edgeGroup}>
        <View
          style={[
            styles.archPlayerBar,
            styles.archPlayerBarBot,
            {
              marginBottom: -footerArchOverlap,
              width: '87.5%',
              minHeight: myBarH,
              borderTopLeftRadius: 14,
              borderTopRightRadius: 14,
              borderBottomLeftRadius: archR,
              borderBottomRightRadius: archR,
              zIndex: 14,
            },
            isMyTurn && room.phase === 'playing' && styles.archPlayerBarGreenActive,
          ]}
        >
          <PlayerAvatar
            uri={user.avatarUrl}
            name={user.displayName || t('kbg_you')}
            size={40}
          />
          <View style={styles.playerMeta}>
            <View style={styles.playerNameStarsRow}>
              <ScoreStars score={me?.score ?? 0} total={room.targetScore} />
              <Text style={styles.playerName} numberOfLines={1}>
                {t('kbg_you')}
              </Text>
            </View>
            <View style={styles.playerStatsRow}>
              <Image
                source={{ uri: uiAsset('/brand/bg-checker-green.webp'), cache: 'force-cache' }}
                style={{ width: 14, height: 14 }}
              />
              <Text style={styles.playerStatTxt}>
                {t('kbg_pip')} {formatDigits(myPip)} · {t('kbg_off_count', { a0: formatDigits(displayBoard.borneOff[mySeat]) })}
              </Text>
            </View>
          </View>
          <CircularTurnTimer
            seconds={turnLeftSec}
            active={isMyTurn && room.phase === 'playing'}
            formatNum={formatDigits}
          />
        </View>

        <View style={[styles.footerOuterWrap, { height: ftrH, width: '100%', zIndex: 10 }]}>
          <Image
            source={{ uri: uiAsset('/brand/bg-footer.webp'), cache: 'force-cache' }}
            style={[styles.fullAbs, { zIndex: 3 }]}
            resizeMode="stretch"
          />

          {/* Plain text-only system status message centered strictly inside filigree-free emerald zone */}
          <View pointerEvents="none" style={styles.footerTextSafe}>
            <Text style={styles.footerStatusPlainTxt} numberOfLines={2}>
              {bannerText}
            </Text>
          </View>
        </View>
      </View>

      {toast ? (
        <View style={styles.toastBox}>
          <Text style={styles.toastTxt}>{toast}</Text>
        </View>
      ) : null}

      {/* Exit Warning Confirmation Modal */}
      <Modal
        visible={exitConfirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExitConfirmOpen(false)}
      >
        <View style={styles.shareBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>{t('kbg_exit_confirm_title')}</Text>
            <Text style={styles.confirmBody}>{t('kbg_exit_confirm_body')}</Text>
            <View style={styles.confirmBtnRow}>
              <TouchableOpacity
                onPress={() => setExitConfirmOpen(false)}
                activeOpacity={0.86}
                style={styles.confirmCancelBtn}
              >
                <Text style={styles.confirmCancelTxt}>{t('kbg_exit_confirm_cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={confirmAndExit}
                activeOpacity={0.86}
                style={styles.confirmLeaveBtn}
              >
                <Text style={styles.confirmLeaveTxt}>{t('kbg_exit_confirm_yes')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: '#c9a24c',
  },
  edgeGroup: {
    width: '100%',
    alignItems: 'center',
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
    position: 'relative',
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  // Strictly inside bg-header.webp flat emerald strip (13.5%..86.5% horiz, 8%..62% vert)
  headerInnerStrip: {
    position: 'absolute',
    left: '13.5%',
    right: '13.5%',
    top: '8%',
    height: '54%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 5,
  },
  // Matching exit button from CardSpeedDuelGame / PinWheelDuelGame
  backCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.4,
    borderColor: 'rgba(245, 216, 125, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backCircleTxt: {
    color: '#fae3a2',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 24,
    marginTop: -2,
  },
  hdrIconChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.4,
    borderColor: 'rgba(245, 216, 125, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrIconChipOn: {
    backgroundColor: 'rgba(22, 163, 74, 0.5)',
    borderColor: '#86efac',
  },
  hdrIconChipTxt: {
    fontSize: 15,
  },
  hdrTitle: {
    flex: 1,
    color: '#fae4a4',
    fontSize: 16.5,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    paddingHorizontal: 6,
  },
  archPlayerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 5,
    alignSelf: 'center',
    backgroundColor: 'rgba(4, 34, 27, 0.96)',
    borderWidth: 1.5,
    borderColor: '#c9a24c',
  },
  archPlayerBarTop: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 5,
  },
  archPlayerBarBot: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.45,
    shadowRadius: 5,
  },
  archPlayerBarGoldActive: {
    borderColor: '#fbbf24',
    shadowColor: '#fbbf24',
    shadowOpacity: 0.35,
    shadowRadius: 7,
  },
  archPlayerBarGreenActive: {
    borderColor: '#4ade80',
    shadowColor: '#4ade80',
    shadowOpacity: 0.35,
    shadowRadius: 7,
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
  playerNameStarsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  starGlyph: {
    fontSize: 14,
    lineHeight: 16,
  },
  starGlyphLit: {
    color: '#fde047',
  },
  starGlyphEmpty: {
    color: 'rgba(245, 216, 125, 0.42)',
  },
  timerCircleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 1.4,
  },
  timerCircleIdle: {
    borderColor: 'rgba(201, 162, 76, 0.35)',
    backgroundColor: 'rgba(3, 22, 18, 0.72)',
  },
  timerCircleTxt: {
    fontSize: 12.5,
    fontWeight: '900',
  },
  timerCircleTxtIdle: {
    color: 'rgba(204, 227, 218, 0.45)',
    fontSize: 13,
  },
  avatarFrame: {
    borderWidth: 1.8,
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
    justifyContent: 'center',
    gap: 2,
  },
  playerName: {
    flex: 1,
    color: '#fef3c7',
    fontSize: 12.5,
    fontWeight: '900',
    textAlign: 'right',
  },
  playerStatsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
  },
  playerStatTxt: {
    color: '#cce3da',
    fontSize: 10.5,
    fontWeight: '700',
  },
  pointHit: {
    position: 'absolute',
    zIndex: 30,
    alignItems: 'center',
  },
  oppLastGlow: {
    position: 'absolute',
    height: 4,
    borderRadius: 3,
    zIndex: 44,
    backgroundColor: 'rgba(251, 191, 36, 0.92)',
    shadowColor: '#fbbf24',
    shadowOpacity: 0.9,
    shadowRadius: 5,
  },
  srcHintDot: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    zIndex: 44,
    backgroundColor: '#4ade80',
    shadowColor: '#4ade80',
    shadowOpacity: 1,
    shadowRadius: 6,
  },
  destMarker: {
    position: 'absolute',
    zIndex: 45,
    backgroundColor: 'rgba(16, 185, 129, 0.36)',
    borderWidth: 2,
    borderColor: '#fde047',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#fde047',
    shadowOpacity: 0.95,
    shadowRadius: 7,
  },
  destMarkerMulti: {
    backgroundColor: 'rgba(6, 182, 212, 0.34)',
    borderColor: '#67e8f9',
    shadowColor: '#22d3ee',
  },
  destMarkerHit: {
    backgroundColor: 'rgba(234, 179, 8, 0.46)',
    borderColor: '#fef08a',
    shadowColor: '#fde047',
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
  flyingChecker: {
    position: 'absolute',
    left: 0,
    top: 0,
    zIndex: 68,
    borderRadius: 999,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.55,
    shadowRadius: 8,
  },
  flyingCheckerTint: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.16)',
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
  countdownOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 70,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  stackCountBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -9,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
  },
  stackCountBadgeGreen: {
    backgroundColor: 'rgba(2, 44, 34, 0.94)',
    borderColor: '#fef08a',
  },
  stackCountBadgeGold: {
    backgroundColor: 'rgba(69, 26, 3, 0.94)',
    borderColor: '#fff6cc',
  },
  stackCountTxt: {
    color: '#fef08a',
    fontSize: 10.5,
    fontWeight: '900',
  },
  stackCountTxtGold: {
    color: '#fff6cc',
  },
  spineCubeBadge: {
    position: 'absolute',
    zIndex: 42,
    width: 24,
    height: 22,
    marginLeft: -12,
    marginTop: -11,
    borderRadius: 6,
    backgroundColor: 'rgba(22, 14, 7, 0.92)',
    borderWidth: 1.2,
    borderColor: 'rgba(217, 178, 86, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spineCubeBadgeGoldActive: {
    backgroundColor: '#b45309',
    borderColor: '#fef08a',
  },
  spineCubeBadgeGreenActive: {
    backgroundColor: '#15803d',
    borderColor: '#fef08a',
  },
  spineCubeTxt: {
    color: '#e5be5c',
    fontSize: 10,
    fontWeight: '900',
  },
  spineCubeTxtActive: {
    color: '#ffffff',
  },
  squareBtnDouble: {
    backgroundColor: '#7c2d12',
    borderColor: '#fde047',
    shadowColor: '#fbbf24',
    shadowOpacity: 0.5,
    shadowRadius: 6,
  },
  squareBtnDoubleTxt: {
    color: '#fef08a',
    fontSize: 14,
    fontWeight: '900',
  },
  doubleOfferBadge: {
    color: '#fef08a',
    backgroundColor: '#7c2d12',
    borderWidth: 1.4,
    borderColor: '#fde047',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    fontSize: 18,
    fontWeight: '900',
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
  footerOuterWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardCenterWrap: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Symmetric top dice & bottom control strips matched identically to player box width (87.5%)
  stripRow: {
    width: '87.5%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  squareSlot: {
    borderRadius: 11,
    backgroundColor: 'rgba(3, 28, 22, 0.92)',
    borderWidth: 1.4,
    borderColor: 'rgba(201, 162, 76, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareBtn: {
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
  },
  squareBtnUndo: {
    backgroundColor: 'rgba(154, 52, 18, 0.92)',
    borderColor: '#fdba74',
  },
  squareBtnRoll: {
    backgroundColor: '#b88424',
    borderColor: '#fef08a',
  },
  squareBtnConfirmIdle: {
    backgroundColor: 'rgba(6, 56, 44, 0.9)',
    borderColor: 'rgba(201, 162, 76, 0.5)',
  },
  squareBtnConfirmReady: {
    backgroundColor: '#15803d',
    borderColor: '#fef08a',
    shadowColor: '#4ade80',
    shadowOpacity: 0.65,
    shadowRadius: 8,
  },
  squareBtnDisabled: {
    opacity: 0.36,
  },
  bearOffTrayTouch: {
    flex: 1,
    height: '100%',
  },
  bearOffTray: {
    flex: 1,
    height: '100%',
    borderRadius: 11,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(3, 24, 19, 0.94)',
    borderWidth: 1.4,
  },
  bearOffTrayGold: {
    borderColor: 'rgba(217, 178, 86, 0.62)',
  },
  bearOffTrayGreen: {
    borderColor: 'rgba(134, 189, 164, 0.5)',
  },
  bearOffTrayActive: {
    backgroundColor: 'rgba(13, 88, 52, 0.96)',
    borderColor: '#fef08a',
    borderWidth: 1.8,
    shadowColor: '#4ade80',
    shadowOpacity: 0.6,
    shadowRadius: 8,
  },
  bearOffDiscsRow: {
    flex: 1,
    height: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
  },
  bearOffSliver: {
    flex: 1,
    height: 20,
    borderRadius: 3,
  },
  bearOffSliverEmpty: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 0.6,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  bearOffSliverGold: {
    backgroundColor: '#e5be5c',
    borderWidth: 0.8,
    borderColor: '#fff4c2',
  },
  bearOffSliverGreen: {
    backgroundColor: '#22c55e',
    borderWidth: 0.8,
    borderColor: '#bbf7d0',
  },
  bearOffMetaCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  bearOffCountBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 7,
    borderWidth: 1,
  },
  bearOffCountGold: {
    backgroundColor: 'rgba(120, 74, 10, 0.55)',
    borderColor: 'rgba(251, 191, 36, 0.6)',
  },
  bearOffCountGreen: {
    backgroundColor: 'rgba(6, 78, 59, 0.65)',
    borderColor: 'rgba(74, 222, 128, 0.45)',
  },
  bearOffCountTxt: {
    color: '#dcfce7',
    fontSize: 10.5,
    fontWeight: '900',
  },
  bearOffCountTxtGold: {
    color: '#fef08a',
  },
  bearOffActionBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: '#16a34a',
    borderWidth: 1.1,
    borderColor: '#fef08a',
  },
  bearOffActionBadgeTxt: {
    color: '#ffffff',
    fontSize: 10.5,
    fontWeight: '900',
  },
  doublesChip: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(20, 83, 45, 0.9)',
    borderWidth: 1,
    borderColor: '#fde047',
  },
  doublesChipTxt: {
    color: '#fef08a',
    fontSize: 10,
    fontWeight: '900',
  },
  boardDiceLeftWrap: {
    position: 'absolute',
    left: '6%',
    right: '53%',
    top: '42%',
    zIndex: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  boardDoublesChip: {
    position: 'absolute',
    top: -16,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: 'rgba(20, 83, 45, 0.94)',
    borderWidth: 1,
    borderColor: '#fde047',
  },
  boardRightActionWrap: {
    position: 'absolute',
    left: '53%',
    right: '6%',
    top: '42%',
    zIndex: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boardCenterActionBtn: {
    minWidth: 112,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.55,
    shadowRadius: 8,
  },
  boardCenterRollBtn: {
    borderColor: '#fef08a',
    backgroundColor: '#b88424',
  },
  boardCenterConfirmIdle: {
    backgroundColor: 'rgba(4, 34, 27, 0.9)',
    borderColor: 'rgba(201, 162, 76, 0.55)',
  },
  boardCenterConfirmReady: {
    backgroundColor: '#15803d',
    borderColor: '#fef08a',
    shadowColor: '#4ade80',
    shadowOpacity: 0.72,
    shadowRadius: 10,
  },
  boardCenterActionDisabled: {
    opacity: 0.45,
  },
  boardCenterActionTxt: {
    fontSize: 12.5,
    fontWeight: '900',
  },
  boardCenterActionTxtReady: {
    color: '#ecfdf5',
  },
  boardCenterActionTxtIdle: {
    color: 'rgba(232, 213, 168, 0.65)',
  },
  boardCenterRollTxt: {
    color: '#281503',
    fontSize: 12.5,
    fontWeight: '900',
  },
  // Pure transparent text-only zone strictly clear of bg-footer.webp gold filigree (x:17..83%, y:37..75%)
  footerTextSafe: {
    position: 'absolute',
    left: '17%',
    right: '17%',
    top: '37%',
    bottom: '25%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  footerStatusPlainTxt: {
    color: '#f5ead0',
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 16,
    textShadowColor: 'rgba(0, 0, 0, 0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  toastBox: {
    position: 'absolute',
    bottom: 98,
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
  confirmCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 18,
    padding: 18,
    backgroundColor: '#062c23',
    borderWidth: 1.8,
    borderColor: '#e5be5c',
    alignItems: 'center',
    gap: 10,
  },
  confirmTitle: {
    color: '#fae3a2',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  confirmBody: {
    color: '#d4e8df',
    fontSize: 12.5,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'center',
  },
  confirmBtnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  confirmCancelBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(13, 88, 69, 0.92)',
    borderWidth: 1.2,
    borderColor: '#5eead4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelTxt: {
    color: '#ecfdf5',
    fontSize: 12.5,
    fontWeight: '800',
  },
  confirmLeaveBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(185, 28, 28, 0.88)',
    borderWidth: 1.2,
    borderColor: '#fca5a5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmLeaveTxt: {
    color: '#fff1f2',
    fontSize: 12.5,
    fontWeight: '900',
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
