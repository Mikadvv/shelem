// Server-only Pro Shelem AI Engine (Never bundled into client src/)

export type Suit = 'hearts' | 'spades' | 'diamonds' | 'clubs';
export type Rank =
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'A'
  | 'JOKER_RED'
  | 'JOKER_BLACK';

export interface Card {
  id: string;
  suit: Suit | 'joker';
  rank: Rank;
  points: number;
}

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
  'J': 11,
  'Q': 12,
  'K': 13,
  'A': 14,
  'JOKER_BLACK': 15,
  'JOKER_RED': 16,
};

const SUIT_SORT_IDX: Record<Suit | 'joker', number> = {
  joker: 0,
  spades: 1,
  hearts: 2,
  clubs: 3,
  diamonds: 4,
};

function getCardPoints(rank: Rank): number {
  if (rank === '5') return 5;
  if (rank === '10' || rank === 'A') return 10;
  if (rank === 'JOKER_BLACK') return 15;
  if (rank === 'JOKER_RED') return 20;
  return 0;
}

function getMaxDeckPoints(jokerMode: boolean): number {
  return jokerMode ? 200 : 165;
}

function getKittySize(jokerMode: boolean): number {
  return jokerMode ? 6 : 4;
}

function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => {
    if (SUIT_SORT_IDX[a.suit] !== SUIT_SORT_IDX[b.suit]) {
      return SUIT_SORT_IDX[a.suit] - SUIT_SORT_IDX[b.suit];
    }
    return RANK_ORDER[b.rank] - RANK_ORDER[a.rank];
  });
}

function getTrickLeadSuit(trick: { seat: number; card: Card }[], trumpSuit: Suit | null): Suit | null {
  if (trick.length === 0) return null;
  if (trick[0].card.suit === 'joker') return trumpSuit;
  return trick[0].card.suit;
}

function getLegalCards(hand: Card[], leadSuit: Suit | null, trumpSuit: Suit | null = null): Card[] {
  if (!leadSuit) {
    if (trumpSuit === null) {
      const nonJokers = hand.filter((c) => c.suit !== 'joker');
      return nonJokers.length > 0 ? nonJokers : hand;
    }
    return hand;
  }

  if (trumpSuit && leadSuit === trumpSuit) {
    const trumpsAndJokers = hand.filter((c) => c.suit === trumpSuit || c.suit === 'joker');
    if (trumpsAndJokers.length > 0) return trumpsAndJokers;
    return hand;
  }

  const sameSuit = hand.filter((c) => c.suit === leadSuit);
  if (sameSuit.length > 0) return sameSuit;

  return hand;
}

function getCardPower(card: Card, leadSuit: Suit, trumpSuit: Suit): number {
  if (card.rank === 'JOKER_RED') return 1000;
  if (card.rank === 'JOKER_BLACK') return 900;
  if (card.suit === trumpSuit) return 500 + RANK_ORDER[card.rank];
  if (card.suit === leadSuit) return 100 + RANK_ORDER[card.rank];
  return RANK_ORDER[card.rank];
}

function createReferenceDeck(jokerMode: boolean): Card[] {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  const ranks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const deck: Card[] = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ id: `${suit}_${rank}`, suit, rank, points: getCardPoints(rank) });
    }
  }
  if (jokerMode) {
    deck.push({ id: 'joker_black', suit: 'joker', rank: 'JOKER_BLACK', points: 15 });
    deck.push({ id: 'joker_red', suit: 'joker', rank: 'JOKER_RED', points: 20 });
  }
  return deck;
}

function sameTeam(seatA: number, seatB: number): boolean {
  return seatA % 2 === seatB % 2;
}

/**
 * Calibrated Pro Bidding Engine:
 * Own Hand Certainty * 0.94 + 17% Kitty Potential + 29% Partner Support (23% passed / 35% strong)
 */
export function evaluateProHandStrength(
  hand: Card[],
  jokerMode = false,
  context?: BidContext
): { bestSuit: Suit; maxBid: number; shouldBidOverPartner: boolean } {
  const maxPoints = getMaxDeckPoints(jokerMode);
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

  const bySuit: Record<Suit, Card[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };
  const jokers: Card[] = [];
  for (const c of hand) {
    if (c.suit === 'joker') jokers.push(c);
    else if (bySuit[c.suit]) bySuit[c.suit].push(c);
  }

  let bestSuit: Suit = 'spades';
  let bestSuitOwnPts = -Infinity;

  for (const s of suits) {
    const tCards = bySuit[s];
    const hasRedJoker = jokers.some((j) => j.rank === 'JOKER_RED');
    const hasBlackJoker = jokers.some((j) => j.rank === 'JOKER_BLACK');
    const effectiveTrumpLen = tCards.length + jokers.length;

    let trumpPower = 0;
    if (hasRedJoker) trumpPower += 28;
    if (hasBlackJoker) trumpPower += hasRedJoker ? 23 : 21;

    const hasA = tCards.some((c) => c.rank === 'A');
    const hasK = tCards.some((c) => c.rank === 'K');
    const hasQ = tCards.some((c) => c.rank === 'Q');
    const hasJ = tCards.some((c) => c.rank === 'J');
    const has10 = tCards.some((c) => c.rank === '10');
    const has5 = tCards.some((c) => c.rank === '5');

    if (hasA) trumpPower += 17;
    if (hasK) trumpPower += hasA || effectiveTrumpLen >= 4 ? 13 : 9;
    if (hasQ) trumpPower += hasA || hasK ? 8 : 5;
    if (hasJ) trumpPower += 4;
    if (has10) trumpPower += effectiveTrumpLen >= 3 || hasA || hasK ? 7 : 3;
    if (has5) trumpPower += 4;

    if (effectiveTrumpLen >= 6) trumpPower += 31 + (effectiveTrumpLen - 6) * 8;
    else if (effectiveTrumpLen === 5) trumpPower += 23;
    else if (effectiveTrumpLen === 4) trumpPower += 15;
    else if (effectiveTrumpLen === 3) trumpPower += 8;
    else trumpPower -= 2;

    let sidePower = 0;
    for (const other of suits) {
      if (other === s) continue;
      const oCards = bySuit[other];
      const oA = oCards.some((c) => c.rank === 'A');
      const oK = oCards.some((c) => c.rank === 'K');
      const oQ = oCards.some((c) => c.rank === 'Q');
      const o10 = oCards.some((c) => c.rank === '10');
      const o5 = oCards.some((c) => c.rank === '5');

      if (oA) sidePower += effectiveTrumpLen >= 4 ? 16 : 13;
      if (oK) sidePower += oCards.length >= 2 ? 9 : 4;
      if (oQ && (oA || oK)) sidePower += 4;
      if (o10) sidePower += oA || oK ? 7 : 3;
      if (o5) sidePower += oA ? 4 : 2;

      if (effectiveTrumpLen >= 4) {
        if (oCards.length === 0) sidePower += 13;
        else if (oCards.length === 1 && !oA && !oK) sidePower += 7;
      }
    }

    const totalSuitPts = trumpPower + sidePower;
    if (totalSuitPts > bestSuitOwnPts) {
      bestSuitOwnPts = totalSuitPts;
      bestSuit = s;
    }
  }

  const ownComponent = bestSuitOwnPts * 0.88;
  const kittyComponent = maxPoints * 0.16;

  let partnerFactor = 0.27;
  if (context && context.seat !== undefined) {
    const partnerSeat = (context.seat + 2) % 4;
    const passed = context.passedSeats || [];
    if (passed.includes(partnerSeat)) {
      partnerFactor = 0.22;
    } else if (context.bidderSeat === partnerSeat && (context.currentBid ?? 0) >= 120) {
      partnerFactor = 0.34;
    }
  }
  const partnerComponent = maxPoints * partnerFactor;
  const courageBoost = (jokerMode ? 7 : 5) + (bestSuitOwnPts >= 42 ? 5 : 0);

  const combined = ownComponent + kittyComponent + partnerComponent + courageBoost;
  const rounded = Math.round(combined / 5) * 5;
  const clamped = Math.min(maxPoints, Math.max(100, rounded));

  const partnerSeat = context?.seat !== undefined ? (context.seat + 2) % 4 : -1;
  const shouldBidOverPartner = context?.bidderSeat !== partnerSeat;

  return {
    bestSuit,
    maxBid: clamped,
    shouldBidOverPartner,
  };
}

export function chooseProBotKittyDiscards(
  mergedHand: Card[],
  jokerMode: boolean
): { chosenTrump: Suit; discards: Card[]; kept: Card[] } {
  const kittySize = getKittySize(jokerMode);
  const { bestSuit: chosenTrump } = evaluateProHandStrength(mergedHand, jokerMode);

  const suitCounts: Record<Suit, Card[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
  };
  for (const c of mergedHand) {
    if (c.suit !== 'joker' && suitCounts[c.suit]) suitCounts[c.suit].push(c);
  }

  const keepScore = (c: Card): number => {
    if (c.suit === 'joker') return 10000 + RANK_ORDER[c.rank];
    if (c.suit === chosenTrump) {
      const base = suitCounts[chosenTrump].length >= 7 ? 320 : 800;
      return base + RANK_ORDER[c.rank] * 10;
    }

    const sCards = suitCounts[c.suit];
    const hasA = sCards.some((x) => x.rank === 'A');
    const hasK = sCards.some((x) => x.rank === 'K');

    if (c.rank === 'A') return 700;
    if (c.rank === 'K') return sCards.length >= 2 ? 420 : 120;
    if (c.rank === 'Q') return hasA || hasK ? 260 : 80;

    let score = 140 + RANK_ORDER[c.rank];
    if (!hasA && !hasK) {
      if (sCards.length === 1) score -= 110;
      else if (sCards.length === 2) score -= 70;
      else if (sCards.length === 3) score -= 25;
      if (c.points > 0) score -= c.points * 3;
    } else {
      if (c.rank === '10') score += 90;
      if (c.rank === '5') score += 35;
    }
    return score;
  };

  const sortedForDiscard = [...mergedHand].sort((a, b) => keepScore(a) - keepScore(b));
  const discards = sortedForDiscard.slice(0, kittySize);
  const discardIds = new Set(discards.map((d) => d.id));
  const kept = sortHand(mergedHand.filter((c) => !discardIds.has(c.id)));
  return { chosenTrump, discards, kept };
}

interface TableMemory {
  playedIds: Set<string>;
  unseenBySuit: Record<Suit | 'joker', Card[]>;
  voidMap: Record<number, Record<Suit | 'joker', boolean>>;
  remainingTotalTrumpsOutside: number;
  enemiesHaveTrump: boolean;
}

function buildTableMemory(
  hand: Card[],
  seat: number,
  activeTrump: Suit,
  jokerMode: boolean,
  trick: { seat: number; card: Card }[],
  context?: BotPlayContext
): TableMemory {
  const voidMap: Record<number, Record<Suit | 'joker', boolean>> = {
    0: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
    1: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
    2: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
    3: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
  };

  const playedIds = new Set<string>();
  for (const c of hand) playedIds.add(c.id);

  const history = context?.playedHistory || [];
  if (context?.discardedCards && context.bidderSeat === seat) {
    for (const d of context.discardedCards) playedIds.add(d.id);
  }

  const tricksByNo = new Map<number, PlayedCardRecord[]>();
  for (const rec of history) {
    playedIds.add(rec.card.id);
    const list = tricksByNo.get(rec.trickNumber) || [];
    list.push(rec);
    tricksByNo.set(rec.trickNumber, list);
  }

  const recordVoidFromTrick = (entries: { seat: number; card: Card }[]) => {
    if (entries.length < 2) return;
    const leadCard = entries[0].card;
    const leadSuit = leadCard.suit === 'joker' ? activeTrump : leadCard.suit;
    for (let i = 1; i < entries.length; i++) {
      const e = entries[i];
      if (!voidMap[e.seat]) continue;
      if (leadSuit === activeTrump) {
        if (e.card.suit !== activeTrump && e.card.suit !== 'joker') {
          voidMap[e.seat][activeTrump] = true;
          voidMap[e.seat].joker = true;
        }
      } else if (e.card.suit !== leadSuit) {
        voidMap[e.seat][leadSuit] = true;
      }
    }
  };

  tricksByNo.forEach((entries) => recordVoidFromTrick(entries));
  for (const t of trick) playedIds.add(t.card.id);
  recordVoidFromTrick(trick);

  const fullDeck = createReferenceDeck(jokerMode);
  const unseenBySuit: Record<Suit | 'joker', Card[]> = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
    joker: [],
  };

  for (const c of fullDeck) {
    if (!playedIds.has(c.id)) {
      unseenBySuit[c.suit].push(c);
    }
  }

  const remainingTotalTrumpsOutside =
    unseenBySuit[activeTrump].length + unseenBySuit.joker.length;

  const enemy1 = (seat + 1) % 4;
  const enemy2 = (seat + 3) % 4;
  const enemiesHaveTrump =
    remainingTotalTrumpsOutside > 0 &&
    (!voidMap[enemy1][activeTrump] || !voidMap[enemy2][activeTrump]);

  return {
    playedIds,
    unseenBySuit,
    voidMap,
    remainingTotalTrumpsOutside,
    enemiesHaveTrump,
  };
}

function isCardBoss(card: Card, activeTrump: Suit, memory: TableMemory): boolean {
  if (card.rank === 'JOKER_RED') return true;
  if (card.rank === 'JOKER_BLACK') {
    return !memory.unseenBySuit.joker.some((c) => c.rank === 'JOKER_RED');
  }
  const higherInSuit = memory.unseenBySuit[card.suit].some(
    (c) => RANK_ORDER[c.rank] > RANK_ORDER[card.rank]
  );
  if (card.suit === activeTrump) {
    return !higherInSuit && memory.unseenBySuit.joker.length === 0;
  }
  return !higherInSuit;
}

function isAceAtRiskOfRuff(
  card: Card,
  hand: Card[],
  activeTrump: Suit,
  seat: number,
  memory: TableMemory
): boolean {
  if (card.rank !== 'A' || card.suit === activeTrump || card.suit === 'joker') return false;
  if (!memory.enemiesHaveTrump) return false;

  const enemy1 = (seat + 1) % 4;
  const enemy2 = (seat + 3) % 4;
  if (memory.voidMap[enemy1][card.suit] || memory.voidMap[enemy2][card.suit]) {
    return true;
  }

  const unseenInSuit = memory.unseenBySuit[card.suit].length;
  const mySuitLen = hand.filter((c) => c.suit === card.suit).length;
  if (unseenInSuit <= 2 || (mySuitLen >= 4 && unseenInSuit <= 4)) {
    return true;
  }
  return false;
}

function estimatePartnerWinConfidence(
  winningCard: Card,
  effectiveLead: Suit,
  activeTrump: Suit,
  trick: { seat: number; card: Card }[],
  seat: number,
  memory: TableMemory
): number {
  if (trick.length === 3) return 1.0;

  const nextEnemy = (seat + 1) % 4;
  if (winningCard.rank === 'JOKER_RED') return 1.0;
  if (winningCard.rank === 'JOKER_BLACK') {
    const redStillOut = memory.unseenBySuit.joker.some((c) => c.rank === 'JOKER_RED');
    return redStillOut ? 0.35 : 1.0;
  }

  if (winningCard.suit === activeTrump) {
    if (isCardBoss(winningCard, activeTrump, memory)) return 1.0;
    if (memory.voidMap[nextEnemy][activeTrump]) return 1.0;
    const higherTrumpsOut =
      memory.unseenBySuit[activeTrump].filter((c) => RANK_ORDER[c.rank] > RANK_ORDER[winningCard.rank])
        .length + memory.unseenBySuit.joker.length;
    return higherTrumpsOut === 0 ? 1.0 : higherTrumpsOut <= 1 ? 0.55 : 0.25;
  }

  const isBoss = isCardBoss(winningCard, activeTrump, memory);
  if (!isBoss) return 0.25;

  if (!memory.enemiesHaveTrump || memory.voidMap[nextEnemy][activeTrump]) return 1.0;
  if (memory.voidMap[nextEnemy][effectiveLead]) return 0.1;
  const unseenLead = memory.unseenBySuit[effectiveLead].length;
  if (unseenLead >= 4) return 0.88;
  if (unseenLead >= 2) return 0.68;
  return 0.3;
}

export function chooseProAiCard(
  hand: Card[],
  trick: { seat: number; card: Card }[],
  trumpSuit: Suit | null,
  seat: number,
  jokerMode = false,
  context?: BotPlayContext
): Card {
  const leadSuit = getTrickLeadSuit(trick, trumpSuit);
  const legal = getLegalCards(hand, leadSuit, trumpSuit);
  if (legal.length === 1) return legal[0];

  if (trick.length === 0 && trumpSuit === null) {
    const { bestSuit } = evaluateProHandStrength(hand, jokerMode);
    const bestSuitCards = legal.filter((c) => c.suit === bestSuit);
    const pool = bestSuitCards.length > 0 ? bestSuitCards : legal;
    const ace = pool.find((c) => c.rank === 'A');
    if (ace) return ace;
    const king = pool.find((c) => c.rank === 'K');
    if (king) return king;
    const zeroPt = pool.filter((c) => c.points === 0);
    if (zeroPt.length > 0) {
      return [...zeroPt].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
    }
    return [...pool].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
  }

  const activeTrump: Suit =
    trumpSuit ?? (trick[0]?.card.suit !== 'joker' ? (trick[0].card.suit as Suit) : 'spades');
  const memory = buildTableMemory(hand, seat, activeTrump, jokerMode, trick, context);
  const isHakemTeam =
    context?.bidderSeat !== null && context?.bidderSeat !== undefined
      ? sameTeam(seat, context.bidderSeat)
      : false;
  const partnerSeat = (seat + 2) % 4;
  const enemy1 = (seat + 1) % 4;
  const enemy2 = (seat + 3) % 4;

  if (trick.length === 0) {
    const myTrumps = legal.filter((c) => c.suit === activeTrump);
    const myJokers = legal.filter((c) => c.suit === 'joker');
    const nonTrumpNonJoker = legal.filter((c) => c.suit !== activeTrump && c.suit !== 'joker');

    if (isHakemTeam && memory.enemiesHaveTrump && myTrumps.length + myJokers.length >= 3) {
      const bossTrump = [...myTrumps, ...myJokers].find((c) => isCardBoss(c, activeTrump, memory));
      if (bossTrump) return bossTrump;
      const safeLowTrump = myTrumps.filter((c) => c.points === 0);
      if (safeLowTrump.length > 0 && myTrumps.length >= 4) {
        return [...safeLowTrump].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
      }
    }

    const bossSideCards = nonTrumpNonJoker.filter((c) => {
      if (!isCardBoss(c, activeTrump, memory)) return false;
      const enemyVoidWithTrump =
        memory.enemiesHaveTrump &&
        (memory.voidMap[enemy1][c.suit] || memory.voidMap[enemy2][c.suit]);
      return !enemyVoidWithTrump;
    });
    if (bossSideCards.length > 0) {
      return [...bossSideCards].sort((a, b) => b.points - a.points)[0];
    }

    if (!memory.voidMap[partnerSeat][activeTrump]) {
      const partnerVoidZeroCards = nonTrumpNonJoker.filter(
        (c) => memory.voidMap[partnerSeat][c.suit] && c.points === 0
      );
      if (partnerVoidZeroCards.length > 0) {
        return [...partnerVoidZeroCards].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
      }
    }

    const zeroPointSide = nonTrumpNonJoker.filter((c) => c.points === 0);
    if (zeroPointSide.length > 0) {
      return [...zeroPointSide].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
    }

    if (myTrumps.length > 0) {
      return [...myTrumps].sort((a, b) => {
        if (a.points !== b.points) return a.points - b.points;
        return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
      })[0];
    }

    return [...legal].sort((a, b) => {
      if (a.points !== b.points) return a.points - b.points;
      return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
    })[0];
  }

  const effectiveLead: Suit = leadSuit || activeTrump;
  let currentWinner = trick[0];
  let bestPower = getCardPower(currentWinner.card, effectiveLead, activeTrump);
  for (let i = 1; i < trick.length; i++) {
    const p = getCardPower(trick[i].card, effectiveLead, activeTrump);
    if (p > bestPower) {
      bestPower = p;
      currentWinner = trick[i];
    }
  }

  const partnerIsWinning = currentWinner.seat === partnerSeat;
  const trickPointsOnTable = trick.reduce((s, t) => s + t.card.points, 0) + 5;
  const trickIdx = context?.trickIndex ?? 13 - hand.length;

  if (partnerIsWinning) {
    const winConfidence = estimatePartnerWinConfidence(
      currentWinner.card,
      effectiveLead,
      activeTrump,
      trick,
      seat,
      memory
    );

    if (winConfidence >= 0.82) {
      const atRiskAces = legal.filter((c) => isAceAtRiskOfRuff(c, hand, activeTrump, seat, memory));
      if (atRiskAces.length > 0) {
        return atRiskAces[0];
      }

      const feedCandidates = legal
        .filter((c) => c.points > 0 && c.suit !== 'joker' && c.suit !== activeTrump)
        .sort((a, b) => {
          const aIsAce = a.rank === 'A';
          const bIsAce = b.rank === 'A';
          const aHoldBack = aIsAce && isCardBoss(a, activeTrump, memory) && trickIdx < 11 ? 1 : 0;
          const bHoldBack = bIsAce && isCardBoss(b, activeTrump, memory) && trickIdx < 11 ? 1 : 0;
          if (aHoldBack !== bHoldBack) return aHoldBack - bHoldBack;

          const aUnprot10 =
            a.rank === '10' && !hand.some((h) => h.suit === a.suit && h.rank === 'A') ? 1 : 0;
          const bUnprot10 =
            b.rank === '10' && !hand.some((h) => h.suit === b.suit && h.rank === 'A') ? 1 : 0;
          if (aUnprot10 !== bUnprot10) return bUnprot10 - aUnprot10;

          if (a.points !== b.points) return b.points - a.points;
          return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
        });

      const bestFeed = feedCandidates.find(
        (c) => !(c.rank === 'A' && isCardBoss(c, activeTrump, memory) && trickIdx < 11)
      );
      if (bestFeed) return bestFeed;

      if (trick.length === 3) {
        const trumpFeed = legal
          .filter((c) => c.suit === activeTrump && c.points > 0)
          .sort((a, b) => b.points - a.points);
        if (trumpFeed.length > 0 && (trickIdx >= 11 || legal.every((c) => c.suit === activeTrump))) {
          return trumpFeed[0];
        }
      }
    }

    const lowNonTrump = legal.filter((c) => c.suit !== 'joker' && c.suit !== activeTrump);
    if (lowNonTrump.length > 0) {
      return [...lowNonTrump].sort((a, b) => {
        if (a.points !== b.points) return a.points - b.points;
        return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
      })[0];
    }
    return [...legal].sort((a, b) => {
      if (a.points !== b.points) return a.points - b.points;
      return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
    })[0];
  }

  const winningCards = legal
    .filter((c) => getCardPower(c, effectiveLead, activeTrump) > bestPower)
    .sort(
      (a, b) =>
        getCardPower(a, effectiveLead, activeTrump) - getCardPower(b, effectiveLead, activeTrump)
    );

  const enemyBlackJokerOnTable = trick.some(
    (t) => t.card.rank === 'JOKER_BLACK' && !sameTeam(t.seat, seat)
  );

  if (winningCards.length > 0) {
    const nonJokerWins = winningCards.filter((c) => c.suit !== 'joker');
    const jokerWins = winningCards.filter((c) => c.suit === 'joker');

    if (enemyBlackJokerOnTable) {
      const redJoker = jokerWins.find((c) => c.rank === 'JOKER_RED');
      if (redJoker) return redJoker;
    }

    if (trick.length === 3) {
      if (nonJokerWins.length > 0) return nonJokerWins[0];
      if (trickPointsOnTable >= 15 || trickIdx >= 9 || !isHakemTeam) {
        return jokerWins[0];
      }
    } else {
      const followWins = nonJokerWins.filter((c) => c.suit === effectiveLead);
      if (followWins.length > 0) {
        const bossFollow = followWins.find((c) => isCardBoss(c, activeTrump, memory));
        if (bossFollow) return bossFollow;
        if (trickPointsOnTable >= 10 || trick.length === 2) {
          return followWins[0];
        }
      }

      const trumpWins = nonJokerWins.filter((c) => c.suit === activeTrump);
      if (trumpWins.length > 0) {
        if (trickPointsOnTable >= 15 || trick.length === 2) {
          return trumpWins[0];
        }
        const safeSmallCut = trumpWins.filter((c) => c.points === 0 && RANK_ORDER[c.rank] <= 10);
        if (safeSmallCut.length > 0 && hand.filter((c) => c.suit === activeTrump).length >= 3) {
          return safeSmallCut[0];
        }
      } else if (jokerWins.length > 0 && trickPointsOnTable >= 20) {
        return jokerWins[0];
      }
    }
  }

  return [...legal].sort((a, b) => {
    const aJoker = a.suit === 'joker' ? 1 : 0;
    const bJoker = b.suit === 'joker' ? 1 : 0;
    if (aJoker !== bJoker) return aJoker - bJoker;
    if (a.points !== b.points) return a.points - b.points;
    const aTrump = a.suit === activeTrump ? 1 : 0;
    const bTrump = b.suit === activeTrump ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    const aBoss = isCardBoss(a, activeTrump, memory) ? 1 : 0;
    const bBoss = isCardBoss(b, activeTrump, memory) ? 1 : 0;
    if (aBoss !== bBoss) return aBoss - bBoss;
    return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
  })[0];
}
