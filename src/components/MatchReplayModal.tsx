import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { Card, MatchHistoryItem, Rank, Suit, TableThemeId, UserProfile } from '../types/shelem';
import { playUiTone, toFa } from '../utils/formatters';
import { sortHand, SUIT_NAMES_FA, SUIT_SYMBOLS } from '../utils/shelemEngine';
import { CheatReportModal } from './Modals';
import { PlayingCardView } from './ShelemAssets';

interface MatchReplayModalProps {
  match: MatchHistoryItem | null;
  user: UserProfile;
  soundEnabled: boolean;
  tableTheme?: TableThemeId;
  onClose: () => void;
}

interface ReplayStep {
  trickNumber: number;
  cardIdxInTrick: number;
  seat: number;
  playerName: string;
  cardLabel: string;
  card?: Card;
  winnerName: string;
  winnerSeat: number;
  pointsEarned: number;
}

const SEAT_DEFS = [
  { seat: 0, label: 'شما', avatar: '/assets/av-me.jpg', level: 0 },
  { seat: 1, label: 'حریف ۱', avatar: '/assets/av-1.jpg', level: 0 },
  { seat: 2, label: 'یار شما', avatar: '/assets/av-2.jpg', level: 0 },
  { seat: 3, label: 'حریف ۲', avatar: '/assets/av-3.jpg', level: 0 },
];

const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: Rank[] = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];

function cardPoints(rank: Rank): number {
  if (rank === 'A' || rank === '10') return 10;
  if (rank === '5') return 5;
  return 0;
}

function makeFallbackCardFromLabel(label: string, seat: number, trickNumber: number): Card {
  const suit: Suit = label.includes('دل')
    ? 'hearts'
    : label.includes('خشت')
    ? 'diamonds'
    : label.includes('گشنیز')
    ? 'clubs'
    : 'spades';
  const rank: Rank = label.includes('آس')
    ? 'A'
    : label.includes('شاه')
    ? 'K'
    : label.includes('بی‌بی')
    ? 'Q'
    : label.includes('سرباز')
    ? 'J'
    : label.includes('۱۰')
    ? '10'
    : label.includes('۵')
    ? '5'
    : '9';
  return {
    id: `fallback_${suit}_${rank}_s${seat}_t${trickNumber}`,
    suit,
    rank,
    points: cardPoints(rank),
  };
}

/**
 * Builds realistic face-up starting hands for all 4 seats.
 * Uses every real card recorded in match.moves first, and if a saved/demo match
 * only captured a few tricks, pads each seat up to at least 6 distinct cards
 * so opponents & partner hands are genuinely visible on the real table.
 */
function buildInitialHandsForReplay(
  match: MatchHistoryItem,
  steps: ReplayStep[]
): [Card[], Card[], Card[], Card[]] {
  const seats: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  const usedIds = new Set<string>();

  for (const s of steps) {
    const resolved =
      s.card ?? makeFallbackCardFromLabel(s.cardLabel, s.seat, s.trickNumber);
    if (!usedIds.has(resolved.id)) {
      usedIds.add(resolved.id);
      seats[s.seat]?.push(resolved);
    }
  }

  const maxRecordedPerSeat = Math.max(...seats.map((h) => h.length), 0);
  const targetMinCards = Math.min(12, Math.max(maxRecordedPerSeat, 6));

  const spareDeck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      const id = `${suit}_${rank}`;
      if (!usedIds.has(id)) {
        spareDeck.push({ id, suit, rank, points: cardPoints(rank) });
      }
    }
  }

  // Deterministic pseudo-shuffle keyed by match.id so hands stay stable across renders
  let seed = 0;
  for (let i = 0; i < match.id.length; i++) {
    seed = (seed * 31 + match.id.charCodeAt(i)) >>> 0;
  }
  for (let i = spareDeck.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = spareDeck[i];
    spareDeck[i] = spareDeck[j];
    spareDeck[j] = tmp;
  }

  let cursor = 0;
  for (let seat = 0; seat < 4; seat++) {
    while (seats[seat].length < targetMinCards && cursor < spareDeck.length) {
      seats[seat].push(spareDeck[cursor++]);
    }
    seats[seat] = sortHand(seats[seat]);
  }

  return seats;
}

export function MatchReplayModal({
  match,
  user,
  soundEnabled,
  tableTheme = 'emerald',
  onClose,
}: MatchReplayModalProps) {
  const [stepIndex, setStepIndex] = useState(0); // 0..totalSteps
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [cheatOpen, setCheatOpen] = useState(false);

  const steps = useMemo<ReplayStep[]>(() => {
    if (!match) return [];
    const list: ReplayStep[] = [];
    match.moves.forEach((move) => {
      const winnerSeat = move.winnerSeat ?? 0;
      move.cards.forEach((c, idx) => {
        const seat = c.seat ?? idx % 4;
        list.push({
          trickNumber: move.trickNumber,
          cardIdxInTrick: idx,
          seat,
          playerName: c.playerName,
          cardLabel: c.cardLabel,
          card: c.card ?? makeFallbackCardFromLabel(c.cardLabel, seat, move.trickNumber),
          winnerName: move.winnerName,
          winnerSeat,
          pointsEarned: move.pointsEarned,
        });
      });
    });
    return list;
  }, [match]);

  const initialHands = useMemo<[Card[], Card[], Card[], Card[]]>(() => {
    if (!match) return [[], [], [], []];
    return buildInitialHandsForReplay(match, steps);
  }, [match, steps]);

  useEffect(() => {
    setStepIndex(steps.length > 0 ? 1 : 0);
    setPlaying(false);
  }, [match?.id, steps.length]);

  useEffect(() => {
    if (!playing || steps.length === 0) return;
    const delayMs = speed === 4 ? 260 : speed === 2 ? 520 : 950;
    const timer = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= steps.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, delayMs);
    return () => window.clearInterval(timer);
  }, [playing, speed, steps.length]);

  if (!match) return null;

  const activeSteps = steps.slice(0, stepIndex);
  const currentStep = stepIndex > 0 ? steps[stepIndex - 1] : null;
  const activeTrickNum = currentStep?.trickNumber ?? (steps[0]?.trickNumber || 1);
  const playedIds = new Set(activeSteps.map((s) => s.card?.id).filter(Boolean));

  const remainingHands: [Card[], Card[], Card[], Card[]] = [
    initialHands[0].filter((c) => !playedIds.has(c.id)),
    initialHands[1].filter((c) => !playedIds.has(c.id)),
    initialHands[2].filter((c) => !playedIds.has(c.id)),
    initialHands[3].filter((c) => !playedIds.has(c.id)),
  ];

  const currentTrickPlays = activeSteps.filter((s) => s.trickNumber === activeTrickNum);
  const totalTricks = Math.max(1, match.moves.length);
  const isTrickComplete =
    currentTrickPlays.length === 4 ||
    (match.moves.find((m) => m.trickNumber === activeTrickNum)?.cards.length ===
      currentTrickPlays.length &&
      currentTrickPlays.length > 0);

  let runningA = 0;
  let runningB = 0;
  match.moves.forEach((move) => {
    const moveStepsCount = activeSteps.filter((s) => s.trickNumber === move.trickNumber).length;
    if (moveStepsCount === move.cards.length && move.cards.length > 0) {
      const wSeat = move.winnerSeat ?? 0;
      if (wSeat === 0 || wSeat === 2) runningA += move.pointsEarned;
      else runningB += move.pointsEarned;
    }
  });

  const handleNextCard = () => {
    playUiTone('card', soundEnabled);
    setPlaying(false);
    setStepIndex((p) => Math.min(steps.length, p + 1));
  };

  const handlePrevCard = () => {
    playUiTone('click', soundEnabled);
    setPlaying(false);
    setStepIndex((p) => Math.max(0, p - 1));
  };

  const handleNextTrick = () => {
    playUiTone('tick', soundEnabled);
    setPlaying(false);
    if (stepIndex >= steps.length) return;
    const curTrick = steps[Math.max(0, stepIndex - 1)]?.trickNumber ?? 1;
    const nextTrickIdx = steps.findIndex((s, i) => i >= stepIndex && s.trickNumber > curTrick);
    if (nextTrickIdx === -1) {
      setStepIndex(steps.length);
      return;
    }
    const targetTrick = steps[nextTrickIdx].trickNumber;
    let lastOfTarget = nextTrickIdx;
    while (lastOfTarget + 1 < steps.length && steps[lastOfTarget + 1].trickNumber === targetTrick) {
      lastOfTarget++;
    }
    setStepIndex(lastOfTarget + 1);
  };

  const handlePrevTrick = () => {
    playUiTone('tick', soundEnabled);
    setPlaying(false);
    if (stepIndex <= 0) return;
    const curTrick = steps[Math.max(0, stepIndex - 1)]?.trickNumber ?? 1;
    const firstOfCurIdx = steps.findIndex((s) => s.trickNumber === curTrick);
    if (firstOfCurIdx <= 0) {
      setStepIndex(0);
      return;
    }
    const prevTrickNum = steps[firstOfCurIdx - 1].trickNumber;
    let lastOfPrev = firstOfCurIdx - 1;
    while (lastOfPrev + 1 < steps.length && steps[lastOfPrev + 1].trickNumber === prevTrickNum) {
      lastOfPrev++;
    }
    setStepIndex(lastOfPrev + 1);
  };

  const cycleSpeed = () => {
    playUiTone('click', soundEnabled);
    setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1));
  };

  const trumpSuit = match.trumpSuit ?? null;
  const trumpIsRed = trumpSuit === 'hearts' || trumpSuit === 'diamonds';
  const bidderSeat = match.bidderSeat ?? 0;

  const content = (
    <div className="fixed inset-0 z-[220] sl-viewport sl-modal-viewport sl-viewport--table" dir="ltr">
      <div className="app" dir="ltr" data-theme={tableTheme}>
        <div className="board">
          {/* Top controls matching real table */}
          <div className="topbar">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                onClose();
              }}
              className="tb-btn a"
              aria-label="بازگشت"
            />
            <button
              type="button"
              onClick={cycleSpeed}
              className="tb-btn tbl"
              aria-label="سرعت پخش"
            >
              <span className="font-mono text-[#f5d87d]">{speed}x</span>
            </button>
            <button
              type="button"
              onClick={() => setCheatOpen(true)}
              className="tb-btn tbl"
              aria-label="گزارش تقلب"
              dir="rtl"
            >
              <Flag className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            </button>
          </div>

          {/* Center Scoreboard HUD */}
          <div className="hud" dir="rtl">
            <div className="sboard">
              <div className="sb-title">{match.tableName}</div>
              <div className="sb-hokm">
                بازبینی · دست <b>{toFa(activeTrickNum)}</b> از <b>{toFa(totalTricks)}</b>
                {match.contractBid ? (
                  <>
                    {' '}
                    · تعهد <b>{toFa(match.contractBid)}</b>
                  </>
                ) : null}
              </div>

              <div className="sb-row">
                <div className="sb-cell">
                  <span className="sb-cap">تیم شما</span>
                  <span className="sb-num text-[#7ef3cf]">
                    {toFa(runningA)}
                  </span>
                </div>
                <div className="sb-cell" aria-hidden="true" />
                <div className="sb-cell">
                  <span className="sb-cap">تیم حریف</span>
                  <span className="sb-num text-rose-200">
                    {toFa(runningB)}
                  </span>
                </div>
              </div>

              <div className={`sb-trump ${!trumpSuit ? 'dim' : trumpIsRed ? 'red' : ''}`}>
                {trumpSuit ? SUIT_SYMBOLS[trumpSuit] : '؟'}
              </div>
            </div>
          </div>

          {/* Partner & Opponent Seats */}
          {[2, 1, 3].map((seatIdx) => {
            const seat = SEAT_DEFS[seatIdx];
            const seatCls = seatIdx === 2 ? 's2' : seatIdx === 1 ? 's1' : 's3';
            const isTurn = currentStep?.seat === seatIdx;
            return (
              <div
                key={seatIdx}
                className={`seat ${seatCls} ${isTurn ? 'turn' : ''}`}
              >
                <div className="avwrap">
                  <div className="av">
                    <img src={seat.avatar} alt={seat.label} referrerPolicy="no-referrer" />
                  </div>
                  {bidderSeat === seatIdx && <div className="crown" aria-label="حاکم" />}
                  <div className="level">{toFa(seat.level)}</div>
                  <div className="nameribbon" dir="rtl">
                    {seat.label}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Face-Up Partner Hand (Top - Seat 2) */}
          {remainingHands[2].length > 0 && (
            <div className="opp-fan top replay-open" aria-label="برگ‌های یار">
              {remainingHands[2].map((card, idx) => {
                const total = remainingHands[2].length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(34, 280 / (total - 1)) : 0;
                return (
                  <div
                    key={card.id}
                    className="opp-card"
                    style={
                      {
                        '--x': Number((offset * spread).toFixed(1)),
                        '--y': Number((Math.abs(offset) * Math.abs(offset) * 0.36).toFixed(1)),
                        '--a': Number((-offset * 2.2).toFixed(2)),
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <PlayingCardView card={card} size="fill" playable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Face-Up Left Opponent Hand (Seat 3) */}
          {remainingHands[3].length > 0 && (
            <div className="opp-fan left replay-open" aria-label="برگ‌های حریف چپ">
              {remainingHands[3].map((card, idx) => {
                const total = remainingHands[3].length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(28, 224 / (total - 1)) : 0;
                return (
                  <div
                    key={card.id}
                    className="opp-card"
                    style={
                      {
                        '--x': Number((10 - Math.abs(offset) * Math.abs(offset) * 0.36).toFixed(1)),
                        '--y': Number((offset * spread).toFixed(1)),
                        '--a': Number((offset * 2.1).toFixed(2)),
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <PlayingCardView card={card} size="fill" playable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Face-Up Right Opponent Hand (Seat 1) */}
          {remainingHands[1].length > 0 && (
            <div className="opp-fan right replay-open" aria-label="برگ‌های حریف راست">
              {remainingHands[1].map((card, idx) => {
                const total = remainingHands[1].length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(28, 224 / (total - 1)) : 0;
                return (
                  <div
                    key={card.id}
                    className="opp-card"
                    style={
                      {
                        '--x': Number((-10 + Math.abs(offset) * Math.abs(offset) * 0.36).toFixed(1)),
                        '--y': Number((offset * spread).toFixed(1)),
                        '--a': Number((-offset * 2.1).toFixed(2)),
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <PlayingCardView card={card} size="fill" playable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Center Trick Pile */}
          {currentTrickPlays.length > 0 && (
            <div className="trick">
              {currentTrickPlays.map((play) => {
                const slotCls =
                  play.seat === 0
                    ? 'tslot s0'
                    : play.seat === 1
                    ? 'tslot s1'
                    : play.seat === 2
                    ? 'tslot s2'
                    : 'tslot s3';
                return (
                  <div key={`${play.trickNumber}_${play.seat}_${play.card?.id}`} className={slotCls}>
                    {play.card && (
                      <PlayingCardView card={play.card} size="fill" playable={false} />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Felt Status Plaque */}
          <div className="feltsay" dir="rtl">
            <span>
              {isTrickComplete && currentTrickPlays[0]
                ? `برنده دست ${toFa(activeTrickNum)}: ${currentTrickPlays[0].winnerName} (+${toFa(currentTrickPlays[0].pointsEarned)})`
                : `حرکت ${toFa(stepIndex)} از ${toFa(steps.length)}${
                    trumpSuit ? ` · حکم ${SUIT_NAMES_FA[trumpSuit]}` : ''
                  }`}
            </span>
          </div>

          {/* Bottom Player Seat */}
          <div
            className={`myavatar ${currentStep?.seat === 0 ? 'turn' : ''} ${
              bidderSeat === 0 ? 'hakem' : ''
            }`}
          >
            <div className="av">
              <img
                src={user.avatarUrl || SEAT_DEFS[0].avatar}
                alt={user.displayName}
                referrerPolicy="no-referrer"
              />
            </div>
            {bidderSeat === 0 && <div className="crown" aria-label="حاکم" />}
            <div className="level">{toFa(user.level)}</div>
            <div className="myrib" dir="rtl">
              {user.displayName} (شما)
            </div>
          </div>

          {/* Face-Up Player Hand (Seat 0) */}
          <div className="hand" aria-label="برگ‌های شما">
            {(() => {
              const handCards = remainingHands[0];
              const total = handCards.length;
              if (total === 0) return null;

              const cardW = 0.180;
              const cardH = 0.261;
              const maxSpan = total > 14 ? 122 : 110;
              const step = total > 1 ? Math.min(13, maxSpan / (total - 1)) : 0;
              const span = step * (total - 1);
              const centerBias = total > 1 ? -Math.min(3, span * 0.03) : 0;
              const minAngle = -span / 2 + centerBias;

              const bottomSpreadMax = total > 14 ? 0.26 : 0.24;
              const bottomStep = total > 1 ? Math.min(0.022, bottomSpreadMax / (total - 1)) : 0;

              let leftMost = Infinity;
              let rightMost = -Infinity;
              const layout = handCards.map((_, i) => {
                const angle = minAngle + i * step;
                const rad = (angle * Math.PI) / 180;
                const offsetX = total > 1 ? (i - (total - 1) / 2) * bottomStep : 0;
                const normT = total > 1 ? i / (total - 1) - 0.5 : 0;
                const offsetY = total > 1 ? (0.25 - normT * normT) * 0.08 : 0.014;

                const xTl = offsetX + cardH * Math.sin(rad);
                const xBr = offsetX + cardW * Math.cos(rad);
                const xTr = xBr + cardH * Math.sin(rad);
                leftMost = Math.min(leftMost, offsetX, xTl, xBr, xTr);
                rightMost = Math.max(rightMost, offsetX, xTl, xBr, xTr);

                return { angle, offsetX, offsetY };
              });

              const centerPivotX = 0.5 - (leftMost + rightMost) / 2;
              const basePivotY = 0.104;

              return handCards.map((card, idx) => {
                const item = layout[idx];
                return (
                  <div
                    key={card.id}
                    className="slot playable"
                    style={
                      {
                        '--card-x': Number((centerPivotX + item.offsetX).toFixed(4)),
                        '--card-y': Number((basePivotY + item.offsetY).toFixed(4)),
                        '--a': Number(item.angle.toFixed(2)),
                        zIndex: idx + 1,
                        pointerEvents: 'none',
                      } as React.CSSProperties
                    }
                  >
                    <PlayingCardView card={card} size="fill" playable />
                  </div>
                );
              });
            })()}
          </div>

          {/* Replay Control Bar replacing the in-game chat bar */}
          <div className="replay-tray" dir="rtl" aria-label="کنترل بازبینی بازی">
            <button
              type="button"
              disabled={stepIndex <= 0}
              onClick={handlePrevTrick}
              className="replay-btn trick"
            >
              <SkipForward className="w-4 h-4" />
              <span>دست قبل</span>
            </button>

            <button
              type="button"
              disabled={stepIndex <= 0}
              onClick={handlePrevCard}
              className="replay-btn"
            >
              <ChevronRight className="w-4 h-4" />
              <span>برگ قبل</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                if (stepIndex >= steps.length) setStepIndex(steps.length > 0 ? 1 : 0);
                setPlaying((p) => !p);
              }}
              className="replay-btn primary"
            >
              {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{playing ? 'توقف' : 'پخش'}</span>
            </button>

            <button
              type="button"
              disabled={stepIndex >= steps.length}
              onClick={handleNextCard}
              className="replay-btn"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>برگ بعد</span>
            </button>

            <button
              type="button"
              disabled={stepIndex >= steps.length}
              onClick={handleNextTrick}
              className="replay-btn trick"
            >
              <SkipBack className="w-4 h-4" />
              <span>دست بعد</span>
            </button>
          </div>
        </div>
      </div>

      <CheatReportModal
        open={cheatOpen}
        matchId={match.id}
        videoAuditId={match.videoAuditId}
        tableName={match.tableName}
        antiCheatMatch={Boolean(match.antiCheat)}
        suspectOptions={['حریف ۱', 'حریف ۲', 'یار شما']}
        soundEnabled={soundEnabled}
        onClose={() => setCheatOpen(false)}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
