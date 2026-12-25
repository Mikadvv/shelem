import { t } from "../i18n";
import type { BaseSuit, Card, Rank, Suit } from '../types';
export const BASE_SUITS: BaseSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
export const SUIT_NAMES_FA: Record<Suit, string> = {
  hearts: t("k3ir2w"),
  spades: t("k388st4"),
  diamonds: t("k386tm9"),
  clubs: t("k10r05e4"),
  joker: t("kzh4583")
};
export const SUIT_SYMBOLS: Record<Suit, string> = {
  hearts: '♥',
  spades: '♠',
  diamonds: '♦',
  clubs: '♣',
  joker: '★'
};
/**
 * Same suit glyphs but with the Unicode text-presentation selector (U+FE0E).
 * Android otherwise renders ♥ ♦ ♠ ♣ with the colour-emoji font, which ignores
 * the text colour and blows the glyph up into a fat emoji heart on the
 * scoreboard. With VS15 the plain symbol font is used and the colour applies.
 */
export const SUIT_TEXT_SYMBOLS: Record<Suit, string> = {
  hearts: '♥\uFE0E',
  spades: '♠\uFE0E',
  diamonds: '♦\uFE0E',
  clubs: '♣\uFE0E',
  joker: '★\uFE0E'
};
const RANK_ORDER: Record<Rank, number> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
  JOKER_BLACK: 15,
  JOKER_RED: 16
};
const RANK_LABEL_FA: Record<Rank, string> = {
  '2': '۲',
  '3': '۳',
  '4': '۴',
  '5': '۵',
  '6': '۶',
  '7': '۷',
  '8': '۸',
  '9': '۹',
  '10': '۱۰',
  J: 'سرباز',
  Q: 'بی‌بی',
  K: 'شاه',
  A: 'آس',
  JOKER_BLACK: 'جوکر سیاه',
  JOKER_RED: 'جوکر قرمز'
};
export type CardImpactKind = 'normal' | 'trump' | 'cut' | 'joker';
export interface PlayedCardRecord {
  trickNumber: number;
  leadSeat: number;
  seat: number;
  card: Card;
}
export interface BidContext {
  seat?: number;
  bidderSeat?: number | null;
  passedSeats?: number[];
  currentBid?: number;
}
export interface BotPlayContext {
  playedHistory: PlayedCardRecord[];
  discardedCards?: Card[];
  bidderSeat: number | null;
  currentBid: number;
  scoreTeamA: number;
  scoreTeamB: number;
  trickIndex: number;
}
export function getCardPoints(rank: Rank): number {
  if (rank === '5') return 5;
  if (rank === '10' || rank === 'A') return 10;
  if (rank === 'JOKER_BLACK') return 15;
  if (rank === 'JOKER_RED') return 20;
  return 0;
}
export function getCardLabelFa(card: Card): string {
  if (card.suit === 'joker') return RANK_LABEL_FA[card.rank];
  return `${RANK_LABEL_FA[card.rank]} ${SUIT_NAMES_FA[card.suit]}`;
}
export function getRankOrder(rank: Rank): number {
  return RANK_ORDER[rank] || 0;
}
export function getMaxDeckPoints(jokerMode: boolean): number {
  return jokerMode ? 200 : 165;
}
export function getKittySize(jokerMode: boolean): number {
  return jokerMode ? 6 : 4;
}
export function createShelemDeck(jokerMode: boolean): Card[] {
  const ranks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const deck: Card[] = [];
  for (const suit of BASE_SUITS) {
    for (const rank of ranks) {
      deck.push({
        id: `${suit}_${rank}`,
        suit,
        rank,
        points: getCardPoints(rank)
      });
    }
  }
  if (jokerMode) {
    deck.push({
      id: 'joker_black',
      suit: 'joker',
      rank: 'JOKER_BLACK',
      points: 15
    });
    deck.push({
      id: 'joker_red',
      suit: 'joker',
      rank: 'JOKER_RED',
      points: 20
    });
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
const SUIT_SORT_IDX: Record<Suit, number> = {
  joker: 0,
  spades: 1,
  hearts: 2,
  clubs: 3,
  diamonds: 4
};
export function sortHand(hand: Card[], trumpSuit?: BaseSuit | null): Card[] {
  const bucketOf = (c: Card): Suit => c.suit === 'joker' && trumpSuit ? trumpSuit : c.suit;
  return [...hand].sort((a, b) => {
    const ba = bucketOf(a);
    const bb = bucketOf(b);
    if (SUIT_SORT_IDX[ba] !== SUIT_SORT_IDX[bb]) {
      return SUIT_SORT_IDX[ba] - SUIT_SORT_IDX[bb];
    }
    return RANK_ORDER[b.rank] - RANK_ORDER[a.rank];
  });
}
export function dealShelemHands(jokerMode: boolean): {
  hands: [Card[], Card[], Card[], Card[]];
  kitty: Card[];
} {
  const deck = createShelemDeck(jokerMode);
  const h0 = sortHand(deck.slice(0, 12));
  const h1 = sortHand(deck.slice(12, 24));
  const h2 = sortHand(deck.slice(24, 36));
  const h3 = sortHand(deck.slice(36, 48));
  const kitty = jokerMode ? deck.slice(48, 54) : deck.slice(48, 52);
  return {
    hands: [h0, h1, h2, h3],
    kitty
  };
}
export function generateAceDrawSequence(): {
  draws: Array<{
    seat: number;
    card: Card;
    isAce: boolean;
  }>;
  aceSeat: number;
} {
  const deck = createShelemDeck(false);
  const firstAceIdx = deck.findIndex(c => c.rank === 'A');
  if (firstAceIdx > 8) {
    const swapIdx = 1 + Math.floor(Math.random() * 8);
    [deck[firstAceIdx], deck[swapIdx]] = [deck[swapIdx], deck[firstAceIdx]];
  }
  const draws: Array<{
    seat: number;
    card: Card;
    isAce: boolean;
  }> = [];
  let aceSeat = 0;
  for (let i = 0; i < deck.length; i += 1) {
    const seat = i % 4;
    const card = deck[i];
    const isAce = card.rank === 'A';
    draws.push({
      seat,
      card,
      isAce
    });
    if (isAce) {
      aceSeat = seat;
      break;
    }
  }
  return {
    draws,
    aceSeat
  };
}
export function getTrickLeadSuit(trick: Array<{
  seat: number;
  card: Card;
}>, trumpSuit: BaseSuit | null): BaseSuit | null {
  if (trick.length === 0) return null;
  if (trick[0].card.suit === 'joker') return trumpSuit;
  return trick[0].card.suit;
}
export function getLegalCards(hand: Card[], leadSuit: BaseSuit | null, trumpSuit: BaseSuit | null = null): Card[] {
  if (!leadSuit) {
    // Before trump is determined, Hakem's very first card must be a regular suit card (not a Joker)
    if (trumpSuit === null) {
      const nonJokers = hand.filter(c => c.suit !== 'joker');
      return nonJokers.length > 0 ? nonJokers : hand;
    }
    return hand;
  }

  // Once trump is set, Jokers are part of the Trump suit
  if (trumpSuit && leadSuit === trumpSuit) {
    const trumpsAndJokers = hand.filter(c => c.suit === trumpSuit || c.suit === 'joker');
    if (trumpsAndJokers.length > 0) return trumpsAndJokers;
    return hand;
  }

  // Must follow non-trump lead suit strictly (cannot cut with Joker while holding leadSuit)
  const sameSuit = hand.filter(c => c.suit === leadSuit);
  if (sameSuit.length > 0) return sameSuit;
  return hand;
}
export function isCardPlayable(card: Card, hand: Card[], leadSuit: BaseSuit | null, trumpSuit: BaseSuit | null = null): boolean {
  return getLegalCards(hand, leadSuit, trumpSuit).some(c => c.id === card.id);
}
export function getCardImpactKind(card: Card, trickBefore: Array<{
  seat: number;
  card: Card;
}>, trumpSuit: BaseSuit | null): CardImpactKind {
  if (card.suit === 'joker') return 'joker';
  if (trumpSuit && card.suit === trumpSuit) {
    const leadSuit = getTrickLeadSuit(trickBefore, trumpSuit);
    if (leadSuit && leadSuit !== trumpSuit) return 'cut';
    return 'trump';
  }
  return 'normal';
}
export function getCardPower(card: Card, leadSuit: BaseSuit, trumpSuit: BaseSuit): number {
  if (card.rank === 'JOKER_RED') return 1000;
  if (card.rank === 'JOKER_BLACK') return 900;
  if (card.suit === trumpSuit) return 500 + RANK_ORDER[card.rank];
  if (card.suit === leadSuit) return 100 + RANK_ORDER[card.rank];
  return RANK_ORDER[card.rank];
}
export function resolveTrickWinner(trick: Array<{
  seat: number;
  card: Card;
}>, trumpSuit: BaseSuit): {
  winnerSeat: number;
  points: number;
} {
  const leadSuit: BaseSuit = getTrickLeadSuit(trick, trumpSuit) || trumpSuit;
  let best = trick[0];
  let bestPower = getCardPower(best.card, leadSuit, trumpSuit);
  for (let i = 1; i < trick.length; i += 1) {
    const p = getCardPower(trick[i].card, leadSuit, trumpSuit);
    if (p > bestPower) {
      bestPower = p;
      best = trick[i];
    }
  }
  const cardPoints = trick.reduce((acc, t) => acc + t.card.points, 0);
  return {
    winnerSeat: best.seat,
    points: cardPoints + 5 // Official Shelem +5 points per trick won
  };
}
export function evaluateHandStrength(hand: Card[], jokerMode = false, context?: BidContext): {
  bestSuit: BaseSuit;
  maxBid: number;
  shouldBidOverPartner: boolean;
} {
  const maxPoints = getMaxDeckPoints(jokerMode);
  let bestSuit: BaseSuit = 'spades';
  let bestScore = -1;
  for (const s of BASE_SUITS) {
    const same = hand.filter(c => c.suit === s);
    let score = same.length * 15;
    if (same.some(c => c.rank === 'A')) score += 18;
    if (same.some(c => c.rank === 'K')) score += 12;
    if (same.some(c => c.rank === 'Q')) score += 6;
    if (same.some(c => c.rank === 'J')) score += 3;
    if (same.some(c => c.rank === '10')) score += 6;
    if (score > bestScore) {
      bestScore = score;
      bestSuit = s;
    }
  }
  let bonusPts = 0;
  for (const c of hand) {
    if (c.rank === 'JOKER_RED') bonusPts += 26;else if (c.rank === 'JOKER_BLACK') bonusPts += 19;else if (c.suit !== bestSuit && c.rank === 'A') bonusPts += 15;else if (c.suit !== bestSuit && c.rank === 'K') bonusPts += 7;else if (c.suit !== bestSuit && c.rank === '10') bonusPts += 3;
  }
  const modeBonus = jokerMode ? 22 : 0;
  const rawEstimate = 84 + modeBonus + Math.round((bestScore + bonusPts) * 0.56);
  const floorBid = bestScore + bonusPts >= 45 ? 105 : 100;
  const maxBid = Math.min(maxPoints, Math.max(floorBid, Math.round(rawEstimate / 5) * 5));
  const partnerSeat = context?.seat !== undefined ? (context.seat + 2) % 4 : -1;
  const shouldBidOverPartner = context?.bidderSeat !== partnerSeat;
  return {
    bestSuit,
    maxBid,
    shouldBidOverPartner
  };
}
export function chooseBotKittyDiscards(mergedHand: Card[], jokerMode: boolean): {
  chosenTrump: BaseSuit;
  discards: Card[];
  kept: Card[];
} {
  const kittySize = getKittySize(jokerMode);
  const {
    bestSuit: chosenTrump
  } = evaluateHandStrength(mergedHand, jokerMode);
  const suitCounts: Record<BaseSuit, number> = {
    spades: 0,
    hearts: 0,
    clubs: 0,
    diamonds: 0
  };
  for (const c of mergedHand) {
    if (c.suit !== 'joker') suitCounts[c.suit] += 1;
  }
  const keepScore = (c: Card) => {
    if (c.suit === 'joker') return 9999;
    if (c.suit === chosenTrump) return 600 + RANK_ORDER[c.rank];
    if (c.rank === 'A') return 500;
    if (c.rank === 'K' && suitCounts[c.suit] >= 2) return 280;
    const lenPenalty = suitCounts[c.suit] <= 2 ? -35 : 0;
    return 100 + lenPenalty + RANK_ORDER[c.rank] - c.points * 2;
  };
  const sorted = [...mergedHand].sort((a, b) => keepScore(a) - keepScore(b));
  const discards = sorted.slice(0, kittySize);
  const discardIds = new Set(discards.map(d => d.id));
  const kept = sortHand(mergedHand.filter(c => !discardIds.has(c.id)));
  return {
    chosenTrump,
    discards,
    kept
  };
}
export function chooseAiCard(hand: Card[], trick: Array<{
  seat: number;
  card: Card;
}>, trumpSuit: BaseSuit | null, seat: number, jokerMode = false, _context?: BotPlayContext): Card {
  const leadSuit = getTrickLeadSuit(trick, trumpSuit);
  const legal = getLegalCards(hand, leadSuit, trumpSuit);
  if (legal.length === 1) return legal[0];
  if (trick.length === 0 && trumpSuit === null) {
    const {
      bestSuit
    } = evaluateHandStrength(hand, jokerMode);
    const pool = legal.filter(c => c.suit === bestSuit);
    const usePool = pool.length > 0 ? pool : legal;
    const ace = usePool.find(c => c.rank === 'A');
    if (ace) return ace;
    return [...usePool].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
  }
  const activeTrump: BaseSuit = trumpSuit ?? (trick[0]?.card.suit !== 'joker' ? trick[0].card.suit as BaseSuit : 'spades');
  if (trick.length === 0) {
    const nonTrumpAce = legal.find(c => c.suit !== activeTrump && c.suit !== 'joker' && c.rank === 'A');
    if (nonTrumpAce) return nonTrumpAce;
    const zeroSide = legal.filter(c => c.suit !== activeTrump && c.suit !== 'joker' && c.points === 0);
    if (zeroSide.length > 0) {
      return [...zeroSide].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
    }
    return [...legal].sort((a, b) => a.points - b.points || RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
  }
  const effectiveLead: BaseSuit = leadSuit || activeTrump;
  let currentWinner = trick[0];
  let bestPower = getCardPower(currentWinner.card, effectiveLead, activeTrump);
  for (let i = 1; i < trick.length; i += 1) {
    const p = getCardPower(trick[i].card, effectiveLead, activeTrump);
    if (p > bestPower) {
      bestPower = p;
      currentWinner = trick[i];
    }
  }
  const partnerSeat = (seat + 2) % 4;
  const partnerWinning = currentWinner.seat === partnerSeat;
  const tablePts = trick.reduce((acc, t) => acc + t.card.points, 0) + 5;
  if (partnerWinning) {
    const partnerLocked = trick.length === 3 || currentWinner.card.suit === 'joker' || currentWinner.card.rank === 'A';
    if (partnerLocked) {
      const safeFeed = legal.filter(c => (c.rank === '10' || c.rank === '5') && c.suit !== activeTrump && c.suit !== 'joker').sort((a, b) => b.points - a.points);
      if (safeFeed.length > 0) return safeFeed[0];
    }
    return [...legal].sort((a, b) => a.points - b.points || RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
  }
  const winners = legal.filter(c => getCardPower(c, effectiveLead, activeTrump) > bestPower).sort((a, b) => getCardPower(a, effectiveLead, activeTrump) - getCardPower(b, effectiveLead, activeTrump));
  if (winners.length > 0) {
    const nonJokerWin = winners.find(c => c.suit !== 'joker');
    if (trick.length === 3) {
      if (nonJokerWin) return nonJokerWin;
      if (tablePts >= 15) return winners[0];
    } else if (nonJokerWin && (nonJokerWin.suit === effectiveLead || tablePts >= 15)) {
      return nonJokerWin;
    }
  }
  return [...legal].sort((a, b) => {
    const aj = a.suit === 'joker' ? 1 : 0;
    const bj = b.suit === 'joker' ? 1 : 0;
    if (aj !== bj) return aj - bj;
    if (a.points !== b.points) return a.points - b.points;
    return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
  })[0];
}
export function calculateShelemHandScore({
  bidderIsA,
  bidderScore,
  oppScore,
  currentBid,
  jokerMode,
  wasShelem
}: {
  bidderIsA: boolean;
  bidderScore: number;
  oppScore: number;
  currentBid: number;
  jokerMode: boolean;
  wasShelem: boolean;
}): {
  deltaA: number;
  deltaB: number;
  made: boolean;
  actualBidderPts: number;
  actualOppPts: number;
} {
  const shelemBonus = jokerMode ? 250 : 200;
  const halfThreshold = jokerMode ? 100 : 80;
  const made = bidderScore >= currentBid && !wasShelem;
  let deltaA = 0;
  let deltaB = 0;
  if (wasShelem) {
    deltaA = bidderIsA ? shelemBonus : oppScore;
    deltaB = bidderIsA ? oppScore : shelemBonus;
  } else if (made) {
    deltaA = bidderIsA ? bidderScore : oppScore;
    deltaB = bidderIsA ? oppScore : bidderScore;
  } else {
    const isDoubleNegative = bidderScore <= halfThreshold;
    const penalty = isDoubleNegative ? currentBid * 2 : currentBid;
    deltaA = bidderIsA ? -penalty : oppScore;
    deltaB = bidderIsA ? oppScore : -penalty;
  }
  return {
    deltaA,
    deltaB,
    made,
    actualBidderPts: bidderScore,
    actualOppPts: oppScore
  };
}
