import type { Card, Suit } from '../src/types/shelem.ts';

export type HokmBaseSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type HokmKotType = 'none' | 'kot' | 'separeh_kot';

export const HOKM_BASE_SUITS: HokmBaseSuit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
export const HOKM_TARGET_TRICKS = 7;
export const HOKM_TARGET_ROUNDS = 7;

export interface HokmPlayedRecord {
  trickNumber: number;
  seat: number;
  card: Card;
}

export interface HokmBotContext {
  playedHistory?: HokmPlayedRecord[];
  hakemSeat?: number;
  tricksTeamA?: number;
  tricksTeamB?: number;
  trickIndex?: number;
}

const RANK_VALUES: Record<string, number> = {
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
};

const ALL_RANKS_NUM = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const SUIT_SORT_ORDER: Record<string, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

function rankVal(rank: string): number {
  return RANK_VALUES[rank] ?? 0;
}

function numToRank(n: number): string {
  if (n === 14) return 'A';
  if (n === 13) return 'K';
  if (n === 12) return 'Q';
  if (n === 11) return 'J';
  return String(n);
}

export function isHokmBaseSuit(s: unknown): s is HokmBaseSuit {
  return s === 'spades' || s === 'hearts' || s === 'diamonds' || s === 'clubs';
}

export function sortHokmHand(hand: Card[], trumpSuit?: Suit | null): Card[] {
  return [...hand].sort((a, b) => {
    const aTrump = trumpSuit && a.suit === trumpSuit ? 0 : 1;
    const bTrump = trumpSuit && b.suit === trumpSuit ? 0 : 1;
    if (aTrump !== bTrump) return aTrump - bTrump;
    const sDiff = (SUIT_SORT_ORDER[a.suit] ?? 9) - (SUIT_SORT_ORDER[b.suit] ?? 9);
    if (sDiff !== 0) return sDiff;
    return rankVal(b.rank) - rankVal(a.rank);
  });
}

export function createHokmDeck(): Card[] {
  const ranks: Card['rank'][] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const deck: Card[] = [];
  for (const suit of HOKM_BASE_SUITS) {
    for (const rank of ranks) {
      deck.push({
        id: `${suit}_${rank}`,
        suit,
        rank,
        points: 0,
      });
    }
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function dealHokmStages(hakemSeat = 0): {
  initial5: [Card[], Card[], Card[], Card[]];
  batch4A: [Card[], Card[], Card[], Card[]];
  batch4B: [Card[], Card[], Card[], Card[]];
  fullHands: [Card[], Card[], Card[], Card[]];
} {
  const deck = createHokmDeck();
  const dealOrder = [0, 1, 2, 3].map((i) => (hakemSeat + i) % 4);
  const initial5: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  const batch4A: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  const batch4B: [Card[], Card[], Card[], Card[]] = [[], [], [], []];

  let cursor = 0;
  for (const seat of dealOrder) {
    initial5[seat] = sortHokmHand(deck.slice(cursor, cursor + 5));
    cursor += 5;
  }
  for (const seat of dealOrder) {
    batch4A[seat] = deck.slice(cursor, cursor + 4);
    cursor += 4;
  }
  for (const seat of dealOrder) {
    batch4B[seat] = deck.slice(cursor, cursor + 4);
    cursor += 4;
  }

  const fullHands: [Card[], Card[], Card[], Card[]] = [0, 1, 2, 3].map((s) =>
    sortHokmHand([...initial5[s], ...batch4A[s], ...batch4B[s]])
  ) as [Card[], Card[], Card[], Card[]];

  return { initial5, batch4A, batch4B, fullHands };
}

export function getHokmLegalCards(hand: Card[], leadSuit: HokmBaseSuit | null): Card[] {
  if (!leadSuit) return hand;
  const same = hand.filter((c) => c.suit === leadSuit);
  return same.length > 0 ? same : hand;
}

export function isHokmCardPlayable(card: Card, hand: Card[], leadSuit: HokmBaseSuit | null): boolean {
  return getHokmLegalCards(hand, leadSuit).some((c) => c.id === card.id);
}

export function getHokmCardPower(card: Card, leadSuit: HokmBaseSuit, trumpSuit: HokmBaseSuit): number {
  const r = rankVal(card.rank);
  if (card.suit === trumpSuit) return 500 + r;
  if (card.suit === leadSuit) return 100 + r;
  return r;
}

export function resolveHokmTrickWinner(
  trick: Array<{ seat: number; card: Card }>,
  trumpSuit: HokmBaseSuit
): number {
  if (trick.length === 0) return 0;
  const leadSuit = (isHokmBaseSuit(trick[0].card.suit) ? trick[0].card.suit : trumpSuit) as HokmBaseSuit;
  let best = trick[0];
  let bestPow = getHokmCardPower(best.card, leadSuit, trumpSuit);
  for (let i = 1; i < trick.length; i += 1) {
    const p = getHokmCardPower(trick[i].card, leadSuit, trumpSuit);
    if (p > bestPow) {
      bestPow = p;
      best = trick[i];
    }
  }
  return best.seat;
}

export function evaluateHokmHandResult({
  hakemSeat,
  tricksTeamA,
  tricksTeamB,
}: {
  hakemSeat: number;
  tricksTeamA: number;
  tricksTeamB: number;
}): {
  winnerTeam: 'A' | 'B';
  roundsAwarded: number;
  kotType: HokmKotType;
  nextHakemSeat: number;
} {
  const hakemIsA = hakemSeat % 2 === 0;
  const winnerTeam: 'A' | 'B' = tricksTeamA >= HOKM_TARGET_TRICKS ? 'A' : 'B';
  const loserTricks = winnerTeam === 'A' ? tricksTeamB : tricksTeamA;
  const hakemWon = (winnerTeam === 'A') === hakemIsA;

  let kotType: HokmKotType = 'none';
  let roundsAwarded = 1;
  if (loserTricks === 0) {
    if (hakemWon) {
      kotType = 'kot';
      roundsAwarded = 2;
    } else {
      kotType = 'separeh_kot';
      roundsAwarded = 3;
    }
  }
  const nextHakemSeat = hakemWon ? hakemSeat : (hakemSeat + 1) % 4;
  return { winnerTeam, roundsAwarded, kotType, nextHakemSeat };
}

export function chooseHokmTrump(initial5: Card[]): HokmBaseSuit {
  let bestSuit: HokmBaseSuit = 'spades';
  let bestScore = -1e9;

  for (const suit of HOKM_BASE_SUITS) {
    const inSuit = initial5.filter((c) => c.suit === suit);
    if (inSuit.length === 0) continue;

    const ranks = inSuit.map((c) => rankVal(c.rank)).sort((a, b) => b - a);
    const has = (r: string) => inSuit.some((c) => c.rank === r);

    let score = inSuit.length * 26;
    if (inSuit.length >= 4) score += 28;
    else if (inSuit.length === 3) score += 12;

    for (const r of ranks) {
      if (r === 14) score += 19;
      else if (r === 13) score += 13;
      else if (r === 12) score += 8;
      else if (r === 11) score += 5;
      else if (r === 10) score += 2.5;
      else score += r * 0.15;
    }

    if (has('A') && has('K')) score += 12;
    if (has('A') && has('Q')) score += 7;
    if (has('K') && has('Q')) score += 7;
    if (has('Q') && has('J')) score += 4;

    for (const other of HOKM_BASE_SUITS) {
      if (other === suit) continue;
      const side = initial5.filter((c) => c.suit === other);
      if (side.length === 0) score += 5;
      if (side.some((c) => c.rank === 'A')) score += 4;
      if (side.length === 1 && !side.some((c) => c.rank === 'A')) score += 2.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSuit = suit;
    }
  }

  return bestSuit;
}

export function chooseHokmAiCard(
  hand: Card[],
  trick: Array<{ seat: number; card: Card }>,
  trumpSuit: HokmBaseSuit,
  seat: number,
  context?: HokmBotContext
): Card {
  const leadSuit = trick.length > 0 && isHokmBaseSuit(trick[0].card.suit) ? trick[0].card.suit : null;
  const legal = getHokmLegalCards(hand, leadSuit);
  if (legal.length <= 1) return legal[0];

  const partnerSeat = (seat + 2) % 4;
  const oppSeats = [(seat + 1) % 4, (seat + 3) % 4];
  const myTeamIsA = seat % 2 === 0;
  const myTricks = context ? (myTeamIsA ? context.tricksTeamA ?? 0 : context.tricksTeamB ?? 0) : 0;
  const oppTricks = context ? (myTeamIsA ? context.tricksTeamB ?? 0 : context.tricksTeamA ?? 0) : 0;
  const criticalDefense = oppTricks >= 5;
  const closingOut = myTricks >= 5;

  const seenIds = new Set<string>();
  const voidSeats: Record<HokmBaseSuit, Set<number>> = {
    spades: new Set(),
    hearts: new Set(),
    diamonds: new Set(),
    clubs: new Set(),
  };
  for (const c of hand) seenIds.add(c.id);
  for (const tc of trick) seenIds.add(tc.card.id);

  if (Array.isArray(context?.playedHistory)) {
    const byTrick = new Map<number, HokmPlayedRecord[]>();
    for (const rec of context.playedHistory) {
      if (!rec?.card?.id) continue;
      seenIds.add(rec.card.id);
      const list = byTrick.get(rec.trickNumber) || [];
      list.push(rec);
      byTrick.set(rec.trickNumber, list);
    }
    for (const recs of byTrick.values()) {
      if (recs.length === 0) continue;
      const tLead = recs[0].card.suit;
      if (!isHokmBaseSuit(tLead)) continue;
      for (let i = 1; i < recs.length; i += 1) {
        if (recs[i].card.suit !== tLead) {
          voidSeats[tLead].add(recs[i].seat);
        }
      }
    }
  }
  if (leadSuit) {
    for (let i = 1; i < trick.length; i += 1) {
      if (trick[i].card.suit !== leadSuit) {
        voidSeats[leadSuit].add(trick[i].seat);
      }
    }
  }

  const unseenHigherInSuit = (card: Card): number => {
    const r = rankVal(card.rank);
    let count = 0;
    for (const other of ALL_RANKS_NUM) {
      if (other <= r) continue;
      if (!seenIds.has(`${card.suit}_${numToRank(other)}`)) count += 1;
    }
    return count;
  };

  const unseenInSuit = (suit: HokmBaseSuit): number => {
    let count = 0;
    for (const other of ALL_RANKS_NUM) {
      if (!seenIds.has(`${suit}_${numToRank(other)}`)) count += 1;
    }
    return count;
  };

  const bySuit = (suit: HokmBaseSuit) =>
    hand.filter((c) => c.suit === suit).sort((a, b) => rankVal(a.rank) - rankVal(b.rank));

  const myTrumps = bySuit(trumpSuit);
  const oppMayHaveTrump = oppSeats.some((s) => !voidSeats[trumpSuit].has(s)) && unseenInSuit(trumpSuit) > 0;
  const bothOppOutOfTrump = !oppMayHaveTrump;
  const isMaster = (c: Card) => unseenHigherInSuit(c) === 0;
  const byRankAsc = (arr: Card[]) => [...arr].sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
  const byRankDesc = (arr: Card[]) => [...arr].sort((a, b) => rankVal(b.rank) - rankVal(a.rank));

  if (trick.length === 0) {
    const sideCards = legal.filter((c) => c.suit !== trumpSuit);

    const safeMasters = sideCards.filter((c) => {
      if (!isMaster(c)) return false;
      if (bothOppOutOfTrump) return true;
      const oppVoidInSuit = isHokmBaseSuit(c.suit) && oppSeats.some((s) => voidSeats[c.suit as HokmBaseSuit].has(s));
      return !oppVoidInSuit;
    });
    if (safeMasters.length > 0) {
      return [...safeMasters].sort((a, b) => {
        const lenA = isHokmBaseSuit(a.suit) ? bySuit(a.suit).length : 0;
        const lenB = isHokmBaseSuit(b.suit) ? bySuit(b.suit).length : 0;
        return lenA - lenB || rankVal(b.rank) - rankVal(a.rank);
      })[0];
    }

    if (myTrumps.length > 0 && oppMayHaveTrump) {
      const highTrump = byRankDesc(myTrumps)[0];
      const masterTrump = isMaster(highTrump);
      const shouldPull =
        (masterTrump && myTrumps.length >= 2) ||
        myTrumps.length >= 4 ||
        (closingOut && myTrumps.length >= 2 && masterTrump);
      if (shouldPull) {
        return masterTrump ? highTrump : byRankAsc(myTrumps)[0];
      }
    }

    const partnerLikelyHasTrump = !voidSeats[trumpSuit].has(partnerSeat) && unseenInSuit(trumpSuit) > 0;
    if (partnerLikelyHasTrump && sideCards.length > 0) {
      const partnerVoidLeads = sideCards.filter(
        (c) => isHokmBaseSuit(c.suit) && voidSeats[c.suit].has(partnerSeat) && !isMaster(c)
      );
      if (partnerVoidLeads.length > 0) {
        return byRankAsc(partnerVoidLeads)[0];
      }
    }

    if (myTrumps.length >= 2 && sideCards.length > 0) {
      const shortNonHonors = sideCards
        .filter((c) => isHokmBaseSuit(c.suit) && bySuit(c.suit).length === 1 && rankVal(c.rank) <= 11)
        .sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
      if (shortNonHonors.length > 0) return shortNonHonors[0];
    }

    if (sideCards.length > 0) {
      const sideSuits = HOKM_BASE_SUITS.filter((s) => s !== trumpSuit && bySuit(s).length > 0);
      const scored = sideSuits
        .map((s) => {
          const cards = bySuit(s);
          const oppVoid = oppSeats.some((os) => voidSeats[s].has(os));
          const hasKOnly = cards.some((c) => c.rank === 'K') && !cards.some((c) => c.rank === 'A');
          const hasQOnly = cards.some((c) => c.rank === 'Q') && !cards.some((c) => c.rank === 'A' || c.rank === 'K');
          const score =
            cards.length * 10 -
            (oppVoid && !bothOppOutOfTrump ? 24 : 0) -
            (hasKOnly && cards.length === 2 ? 10 : 0) -
            (hasQOnly && cards.length === 2 ? 6 : 0);
          return { cards, score };
        })
        .sort((a, b) => b.score - a.score);
      return scored[0].cards[0];
    }

    const topTrump = byRankDesc(myTrumps)[0];
    return isMaster(topTrump) ? topTrump : byRankAsc(myTrumps)[0];
  }

  const effectiveLead = leadSuit!;
  let curWinner = trick[0];
  let bestPower = getHokmCardPower(curWinner.card, effectiveLead, trumpSuit);
  for (let i = 1; i < trick.length; i += 1) {
    const p = getHokmCardPower(trick[i].card, effectiveLead, trumpSuit);
    if (p > bestPower) {
      bestPower = p;
      curWinner = trick[i];
    }
  }

  const partnerWinning = curWinner.seat === partnerSeat;
  const isLastSeat = trick.length === 3;
  const followingSuit = legal[0].suit === effectiveLead;

  const chooseDiscard = (): Card => {
    const nonTrumps = legal.filter((c) => c.suit !== trumpSuit);
    const pool = nonTrumps.length > 0 ? nonTrumps : legal;
    return [...pool].sort((a, b) => {
      const aMaster = isMaster(a) ? 1 : 0;
      const bMaster = isMaster(b) ? 1 : 0;
      if (aMaster !== bMaster) return aMaster - bMaster;
      const ra = rankVal(a.rank);
      const rb = rankVal(b.rank);
      const lenA = isHokmBaseSuit(a.suit) ? bySuit(a.suit).length : 0;
      const lenB = isHokmBaseSuit(b.suit) ? bySuit(b.suit).length : 0;
      const aGuardedK = ra === 13 && lenA === 2 ? 1 : 0;
      const bGuardedK = rb === 13 && lenB === 2 ? 1 : 0;
      if (aGuardedK !== bGuardedK) return aGuardedK - bGuardedK;
      const discardScore = (r: number, len: number) => r * 2 + (r >= 11 ? 18 : 0) + (len === 1 ? -4 : len * 1.2);
      return discardScore(ra, lenA) - discardScore(rb, lenB);
    })[0];
  };

  if (partnerWinning) {
    const partnerLocked =
      isLastSeat ||
      curWinner.card.suit === trumpSuit ||
      isMaster(curWinner.card) ||
      rankVal(curWinner.card.rank) >= 13;
    if (partnerLocked) {
      return followingSuit ? byRankAsc(legal)[0] : chooseDiscard();
    }
    if (followingSuit) {
      const higherMasters = byRankAsc(legal.filter((c) => isMaster(c)));
      if (higherMasters.length > 0 && (criticalDefense || closingOut)) {
        return higherMasters[0];
      }
      return byRankAsc(legal)[0];
    }
    return chooseDiscard();
  }

  const winners = legal
    .filter((c) => getHokmCardPower(c, effectiveLead, trumpSuit) > bestPower)
    .sort((a, b) => getHokmCardPower(a, effectiveLead, trumpSuit) - getHokmCardPower(b, effectiveLead, trumpSuit));

  if (winners.length > 0) {
    if (followingSuit) {
      if (isLastSeat) return winners[0];
      if (trick.length === 1) {
        const cheapWin = winners[0];
        if (criticalDefense || closingOut || isMaster(cheapWin) || rankVal(cheapWin.rank) <= 10) {
          return cheapWin;
        }
        return byRankAsc(legal)[0];
      }
      const masterWin = winners.find((c) => isMaster(c));
      return masterWin || winners[0];
    } else {
      const trumpWinners = winners.filter((c) => c.suit === trumpSuit);
      if (trumpWinners.length > 0) {
        return trumpWinners[0];
      }
    }
  }

  return followingSuit ? byRankAsc(legal)[0] : chooseDiscard();
}

export interface AceTieBreakerResult {
  winnerSeat: number;
  winnerName: string;
  aceCard: Card;
  chosenJokerMode: boolean;
}

/**
 * Draws cards round-robin to determine who pulls the first Ace (for 2v2 Shelem rule ties or first Hokm Hakem).
 */
export function runAceDrawSeat(startSeat = 0): { winnerSeat: number; aceCard: Card } {
  const deck = createHokmDeck();
  for (let i = 0; i < deck.length; i += 1) {
    const c = deck[i];
    if (c.rank === 'A') {
      return { winnerSeat: (startSeat + i) % 4, aceCard: c };
    }
  }
  return { winnerSeat: startSeat, aceCard: { id: 'spades_A', suit: 'spades', rank: 'A', points: 0 } };
}
