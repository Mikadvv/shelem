import type { BaseSuit, Card, HokmKotType, Rank } from '../types';
import { BASE_SUITS, getRankOrder, sortHand, type PlayedCardRecord } from './shelemEngine';

export const HOKM_TARGET_TRICKS = 7;
export const HOKM_TARGET_ROUNDS = 7;

export interface HokmBotContext {
  playedHistory: PlayedCardRecord[];
  hakemSeat: number;
  tricksTeamA: number;
  tricksTeamB: number;
  trickIndex: number;
}

/** Creates a shuffled standard 52-card deck for Hokm (no jokers, 0 points). */
export function createHokmDeck(): Card[] {
  const ranks: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const deck: Card[] = [];
  for (const suit of BASE_SUITS) {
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

/**
 * Deals Hokm hands strictly following official rules:
 * - First 5 cards to each player (`initial5`) so Hakem picks the trump suit.
 * - Then two 4-card batches (`batch4A`, `batch4B`) to each player so everyone holds 13 cards.
 */
export function dealHokmStages(hakemSeat = 0): {
  initial5: [Card[], Card[], Card[], Card[]];
  batch4A: [Card[], Card[], Card[], Card[]];
  batch4B: [Card[], Card[], Card[], Card[]];
  fullHands: [Card[], Card[], Card[], Card[]];
  dealOrder: number[];
} {
  const deck = createHokmDeck();
  const dealOrder = [0, 1, 2, 3].map((i) => (hakemSeat + i) % 4);
  const initial5: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  const batch4A: [Card[], Card[], Card[], Card[]] = [[], [], [], []];
  const batch4B: [Card[], Card[], Card[], Card[]] = [[], [], [], []];

  let cursor = 0;
  for (const seat of dealOrder) {
    initial5[seat] = sortHand(deck.slice(cursor, cursor + 5));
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
    sortHand([...initial5[s], ...batch4A[s], ...batch4B[s]])
  ) as [Card[], Card[], Card[], Card[]];

  return { initial5, batch4A, batch4B, fullHands, dealOrder };
}

export function getHokmLegalCards(hand: Card[], leadSuit: BaseSuit | null): Card[] {
  if (!leadSuit) return hand;
  const same = hand.filter((c) => c.suit === leadSuit);
  return same.length > 0 ? same : hand;
}

export function isHokmCardPlayable(card: Card, hand: Card[], leadSuit: BaseSuit | null): boolean {
  return getHokmLegalCards(hand, leadSuit).some((c) => c.id === card.id);
}

export function getHokmCardPower(card: Card, leadSuit: BaseSuit, trumpSuit: BaseSuit): number {
  const r = getRankOrder(card.rank);
  if (card.suit === trumpSuit) return 500 + r;
  if (card.suit === leadSuit) return 100 + r;
  return r;
}

export function resolveHokmTrickWinner(
  trick: Array<{ seat: number; card: Card }>,
  trumpSuit: BaseSuit
): number {
  if (trick.length === 0) return 0;
  const leadSuit = trick[0].card.suit as BaseSuit;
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

/**
 * Computes official Hokm hand outcome:
 * - Normal win (7-1 .. 7-6): +1 round
 * - Kot (کوت): Hakem's team wins 7-0 -> +2 rounds
 * - Separeh Kot / Hakem Kot (سپر کوت / حاکم کوت): Defending team wins 7-0 -> +3 rounds
 */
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

/**
 * Pro Hokm trump selector (evaluates the initial 5 cards).
 * Considers suit length, honor strength, connected honors, side aces, and void potential.
 */
export function chooseHokmTrump(initial5: Card[]): BaseSuit {
  let bestSuit: BaseSuit = 'spades';
  let bestScore = -1e9;

  for (const suit of BASE_SUITS) {
    const inSuit = initial5.filter((c) => c.suit === suit);
    if (inSuit.length === 0) continue;

    const ranks = inSuit.map((c) => getRankOrder(c.rank)).sort((a, b) => b - a);
    const has = (r: Rank) => inSuit.some((c) => c.rank === r);

    // Length dominates 5-card Hokm trump calling
    let score = inSuit.length * 26;
    if (inSuit.length >= 4) score += 28;
    else if (inSuit.length === 3) score += 12;

    // Honor weights
    for (const r of ranks) {
      if (r === 14) score += 19; // A
      else if (r === 13) score += 13; // K
      else if (r === 12) score += 8; // Q
      else if (r === 11) score += 5; // J
      else if (r === 10) score += 2.5;
      else score += r * 0.15;
    }

    // Connected high-card combinations
    if (has('A') && has('K')) score += 12;
    if (has('A') && has('Q')) score += 7;
    if (has('K') && has('Q')) score += 7;
    if (has('Q') && has('J')) score += 4;

    // Reward side-suit Aces (guaranteed extra tricks!) and voids/singletons
    for (const other of BASE_SUITS) {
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

const ALL_RANKS_NUM = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

/**
 * Unified Pro Hokm AI (used for both offline/online practice and server-side timeout failover).
 * Uses card counting, void inference, partner-awareness, trump-drawing, and endgame urgency.
 */
export function chooseHokmAiCard(
  hand: Card[],
  trick: Array<{ seat: number; card: Card }>,
  trumpSuit: BaseSuit,
  seat: number,
  context?: HokmBotContext
): Card {
  const leadSuit = trick.length > 0 ? (trick[0].card.suit as BaseSuit) : null;
  const legal = getHokmLegalCards(hand, leadSuit);
  if (legal.length <= 1) return legal[0];

  const partnerSeat = (seat + 2) % 4;
  const oppSeats = [(seat + 1) % 4, (seat + 3) % 4];
  const myTeamIsA = seat % 2 === 0;
  const myTricks = context ? (myTeamIsA ? context.tricksTeamA : context.tricksTeamB) : 0;
  const oppTricks = context ? (myTeamIsA ? context.tricksTeamB : context.tricksTeamA) : 0;
  const criticalDefense = oppTricks >= 5;
  const closingOut = myTricks >= 5;

  // Build card memory & inferred voids
  const seenIds = new Set<string>();
  const voidSeats: Record<BaseSuit, Set<number>> = {
    spades: new Set(),
    hearts: new Set(),
    diamonds: new Set(),
    clubs: new Set(),
  };
  for (const c of hand) seenIds.add(c.id);
  for (const tc of trick) seenIds.add(tc.card.id);

  if (context?.playedHistory) {
    // Group history by trick to infer voids
    const byTrick = new Map<number, PlayedCardRecord[]>();
    for (const rec of context.playedHistory) {
      seenIds.add(rec.card.id);
      const list = byTrick.get(rec.trickNumber) || [];
      list.push(rec);
      byTrick.set(rec.trickNumber, list);
    }
    for (const recs of byTrick.values()) {
      if (recs.length === 0) continue;
      const tLead = recs[0].card.suit;
      if (tLead === 'joker') continue;
      for (let i = 1; i < recs.length; i += 1) {
        if (recs[i].card.suit !== tLead) {
          voidSeats[tLead].add(recs[i].seat);
        }
      }
    }
  }
  // Also infer voids from current trick
  if (leadSuit) {
    for (let i = 1; i < trick.length; i += 1) {
      if (trick[i].card.suit !== leadSuit) {
        voidSeats[leadSuit].add(trick[i].seat);
      }
    }
  }

  const unseenHigherInSuit = (card: Card): number => {
    const r = getRankOrder(card.rank);
    let count = 0;
    for (const other of ALL_RANKS_NUM) {
      if (other <= r) continue;
      const rankStr =
        other === 14 ? 'A' : other === 13 ? 'K' : other === 12 ? 'Q' : other === 11 ? 'J' : String(other);
      const id = `${card.suit}_${rankStr}`;
      if (!seenIds.has(id)) count += 1;
    }
    return count;
  };

  const unseenInSuit = (suit: BaseSuit): number => {
    let count = 0;
    for (const other of ALL_RANKS_NUM) {
      const rankStr =
        other === 14 ? 'A' : other === 13 ? 'K' : other === 12 ? 'Q' : other === 11 ? 'J' : String(other);
      if (!seenIds.has(`${suit}_${rankStr}`)) count += 1;
    }
    return count;
  };

  const bySuit = (suit: BaseSuit) =>
    hand.filter((c) => c.suit === suit).sort((a, b) => getRankOrder(a.rank) - getRankOrder(b.rank));

  const myTrumps = bySuit(trumpSuit);
  const oppMayHaveTrump = oppSeats.some((s) => !voidSeats[trumpSuit].has(s)) && unseenInSuit(trumpSuit) > 0;
  const bothOppOutOfTrump = !oppMayHaveTrump;
  const isMaster = (c: Card) => unseenHigherInSuit(c) === 0;
  const byRankAsc = (arr: Card[]) => [...arr].sort((a, b) => getRankOrder(a.rank) - getRankOrder(b.rank));
  const byRankDesc = (arr: Card[]) => [...arr].sort((a, b) => getRankOrder(b.rank) - getRankOrder(a.rank));

  // ---------------- LEADING THE TRICK ----------------
  if (trick.length === 0) {
    const sideCards = legal.filter((c) => c.suit !== trumpSuit);

    // 1. Cash sure side-suit masters when opponents aren't known void in that suit (or trumps are gone)
    const safeMasters = sideCards.filter((c) => {
      if (!isMaster(c)) return false;
      if (bothOppOutOfTrump) return true;
      const oppVoidInSuit = oppSeats.some((s) => voidSeats[c.suit as BaseSuit].has(s));
      return !oppVoidInSuit;
    });
    if (safeMasters.length > 0) {
      // Cash strongest side suit master first (prefer shorter side suit if trying to set up a ruff)
      return [...safeMasters].sort((a, b) => {
        const lenA = bySuit(a.suit as BaseSuit).length;
        const lenB = bySuit(b.suit as BaseSuit).length;
        return lenA - lenB || getRankOrder(b.rank) - getRankOrder(a.rank);
      })[0];
    }

    // 2. Pull trumps aggressively when holding strong trump length or masters
    if (myTrumps.length > 0 && oppMayHaveTrump) {
      const highTrump = byRankDesc(myTrumps)[0];
      const masterTrump = isMaster(highTrump);
      const shouldPull =
        (masterTrump && myTrumps.length >= 2) ||
        myTrumps.length >= 4 ||
        (closingOut && myTrumps.length >= 2 && masterTrump);
      if (shouldPull) {
        if (masterTrump) return highTrump;
        return byRankAsc(myTrumps)[0];
      }
    }

    // 3. Lead partner's ruff suit if partner is void in a non-trump suit and still likely has trump
    const partnerLikelyHasTrump = !voidSeats[trumpSuit].has(partnerSeat) && unseenInSuit(trumpSuit) > 0;
    if (partnerLikelyHasTrump && sideCards.length > 0) {
      const partnerVoidLeads = sideCards.filter(
        (c) => voidSeats[c.suit as BaseSuit].has(partnerSeat) && !isMaster(c)
      );
      if (partnerVoidLeads.length > 0) {
        return byRankAsc(partnerVoidLeads)[0];
      }
    }

    // 4. Create our own ruff void: lead a low singleton/doubleton side card if we hold >= 2 trumps
    if (myTrumps.length >= 2 && sideCards.length > 0) {
      const shortNonHonors = sideCards
        .filter((c) => bySuit(c.suit as BaseSuit).length === 1 && getRankOrder(c.rank) <= 11)
        .sort((a, b) => getRankOrder(a.rank) - getRankOrder(b.rank));
      if (shortNonHonors.length > 0) return shortNonHonors[0];
    }

    // 5. Lead safely from longest non-trump suit without breaking guarded K/Q
    if (sideCards.length > 0) {
      const sideSuits = BASE_SUITS.filter((s) => s !== trumpSuit && bySuit(s).length > 0);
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
          return { suit: s, cards, score };
        })
        .sort((a, b) => b.score - a.score);

      const best = scored[0].cards;
      // Play lowest safe card (keep honors protected)
      return best[0];
    }

    // 6. Only trumps left: play master if we have one, else lowest
    const topTrump = byRankDesc(myTrumps)[0];
    return isMaster(topTrump) ? topTrump : byRankAsc(myTrumps)[0];
  }

  // ---------------- FOLLOWING / RUFFING ----------------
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
    // Prefer discarding low cards from short/weak suits to create voids for ruffing
    return [...pool].sort((a, b) => {
      const aMaster = isMaster(a) ? 1 : 0;
      const bMaster = isMaster(b) ? 1 : 0;
      if (aMaster !== bMaster) return aMaster - bMaster;
      const ra = getRankOrder(a.rank);
      const rb = getRankOrder(b.rank);
      const aGuardedK = ra === 13 && bySuit(a.suit as BaseSuit).length === 2 ? 1 : 0;
      const bGuardedK = rb === 13 && bySuit(b.suit as BaseSuit).length === 2 ? 1 : 0;
      if (aGuardedK !== bGuardedK) return aGuardedK - bGuardedK;
      const lenA = bySuit(a.suit as BaseSuit).length;
      const lenB = bySuit(b.suit as BaseSuit).length;
      // Score lower = better to discard
      const discardScore = (r: number, len: number) => r * 2 + (r >= 11 ? 18 : 0) + (len === 1 ? -4 : len * 1.2);
      return discardScore(ra, lenA) - discardScore(rb, lenB);
    })[0];
  };

  if (partnerWinning) {
    const partnerLocked =
      isLastSeat ||
      curWinner.card.suit === trumpSuit ||
      isMaster(curWinner.card) ||
      getRankOrder(curWinner.card.rank) >= 13;

    if (partnerLocked) {
      return followingSuit ? byRankAsc(legal)[0] : chooseDiscard();
    }

    // 3rd seat and partner might get beaten by 4th seat:
    // If following suit and we hold a cheap master (or much higher non-wasteful card), secure it only in critical spots
    if (followingSuit) {
      const higherMasters = byRankAsc(legal.filter((c) => isMaster(c)));
      if (higherMasters.length > 0 && (criticalDefense || closingOut)) {
        return higherMasters[0];
      }
      return byRankAsc(legal)[0];
    }

    // Void: don't trump partner! Sluff a loser / create a void
    return chooseDiscard();
  }

  // Opponent is currently winning
  const winners = legal
    .filter((c) => getHokmCardPower(c, effectiveLead, trumpSuit) > bestPower)
    .sort((a, b) => getHokmCardPower(a, effectiveLead, trumpSuit) - getHokmCardPower(b, effectiveLead, trumpSuit));

  if (winners.length > 0) {
    if (followingSuit) {
      // 4th seat: always win as cheaply as possible!
      if (isLastSeat) return winners[0];
      // 2nd seat: generally second-hand low unless winning cheaply with a master or critical defense
      if (trick.length === 1) {
        const cheapWin = winners[0];
        if (criticalDefense || closingOut || isMaster(cheapWin) || getRankOrder(cheapWin.rank) <= 10) {
          return cheapWin;
        }
        return byRankAsc(legal)[0];
      }
      // 3rd seat: win high / cheapest master if available, else cheapest winner
      const masterWin = winners.find((c) => isMaster(c));
      return masterWin || winners[0];
    } else {
      // Void in lead suit -> winning with trump (cut / over-trump)
      const trumpWinners = winners.filter((c) => c.suit === trumpSuit);
      if (trumpWinners.length > 0) {
        // Cut cheaply with lowest winning trump!
        return trumpWinners[0];
      }
    }
  }

  // Cannot win cleanly: play lowest card in suit, or best discard if void
  return followingSuit ? byRankAsc(legal)[0] : chooseDiscard();
}
