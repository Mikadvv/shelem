// server.ts
import crypto3 from "node:crypto";
import fs2 from "node:fs";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";

// server/proBotEngine.ts
var RANK_ORDER = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  "J": 11,
  "Q": 12,
  "K": 13,
  "A": 14,
  "JOKER_BLACK": 15,
  "JOKER_RED": 16
};
var SUIT_SORT_IDX = {
  joker: 0,
  spades: 1,
  hearts: 2,
  clubs: 3,
  diamonds: 4
};
function getCardPoints(rank) {
  if (rank === "5") return 5;
  if (rank === "10" || rank === "A") return 10;
  if (rank === "JOKER_BLACK") return 15;
  if (rank === "JOKER_RED") return 20;
  return 0;
}
function getMaxDeckPoints(jokerMode) {
  return jokerMode ? 200 : 165;
}
function getKittySize(jokerMode) {
  return jokerMode ? 6 : 4;
}
function sortHand(hand) {
  return [...hand].sort((a, b) => {
    if (SUIT_SORT_IDX[a.suit] !== SUIT_SORT_IDX[b.suit]) {
      return SUIT_SORT_IDX[a.suit] - SUIT_SORT_IDX[b.suit];
    }
    return RANK_ORDER[b.rank] - RANK_ORDER[a.rank];
  });
}
function getTrickLeadSuit(trick, trumpSuit) {
  if (trick.length === 0) return null;
  if (trick[0].card.suit === "joker") return trumpSuit;
  return trick[0].card.suit;
}
function getLegalCards(hand, leadSuit, trumpSuit = null) {
  if (!leadSuit) {
    if (trumpSuit === null) {
      const nonJokers = hand.filter((c) => c.suit !== "joker");
      return nonJokers.length > 0 ? nonJokers : hand;
    }
    return hand;
  }
  if (trumpSuit && leadSuit === trumpSuit) {
    const trumpsAndJokers = hand.filter((c) => c.suit === trumpSuit || c.suit === "joker");
    if (trumpsAndJokers.length > 0) return trumpsAndJokers;
    return hand;
  }
  const sameSuit = hand.filter((c) => c.suit === leadSuit);
  if (sameSuit.length > 0) return sameSuit;
  return hand;
}
function getCardPower(card, leadSuit, trumpSuit) {
  if (card.rank === "JOKER_RED") return 1e3;
  if (card.rank === "JOKER_BLACK") return 900;
  if (card.suit === trumpSuit) return 500 + RANK_ORDER[card.rank];
  if (card.suit === leadSuit) return 100 + RANK_ORDER[card.rank];
  return RANK_ORDER[card.rank];
}
function createReferenceDeck(jokerMode) {
  const suits = ["spades", "hearts", "clubs", "diamonds"];
  const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const deck = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ id: `${suit}_${rank}`, suit, rank, points: getCardPoints(rank) });
    }
  }
  if (jokerMode) {
    deck.push({ id: "joker_black", suit: "joker", rank: "JOKER_BLACK", points: 15 });
    deck.push({ id: "joker_red", suit: "joker", rank: "JOKER_RED", points: 20 });
  }
  return deck;
}
function sameTeam(seatA, seatB) {
  return seatA % 2 === seatB % 2;
}
function evaluateProHandStrength(hand, jokerMode = false, context) {
  const maxPoints = getMaxDeckPoints(jokerMode);
  const suits = ["spades", "hearts", "clubs", "diamonds"];
  const bySuit = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: []
  };
  const jokers = [];
  for (const c of hand) {
    if (c.suit === "joker") jokers.push(c);
    else if (bySuit[c.suit]) bySuit[c.suit].push(c);
  }
  let bestSuit = "spades";
  let bestSuitOwnPts = -Infinity;
  for (const s of suits) {
    const tCards = bySuit[s];
    const hasRedJoker = jokers.some((j) => j.rank === "JOKER_RED");
    const hasBlackJoker = jokers.some((j) => j.rank === "JOKER_BLACK");
    const effectiveTrumpLen = tCards.length + jokers.length;
    let trumpPower = 0;
    if (hasRedJoker) trumpPower += 28;
    if (hasBlackJoker) trumpPower += hasRedJoker ? 23 : 21;
    const hasA = tCards.some((c) => c.rank === "A");
    const hasK = tCards.some((c) => c.rank === "K");
    const hasQ = tCards.some((c) => c.rank === "Q");
    const hasJ = tCards.some((c) => c.rank === "J");
    const has10 = tCards.some((c) => c.rank === "10");
    const has5 = tCards.some((c) => c.rank === "5");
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
      const oA = oCards.some((c) => c.rank === "A");
      const oK = oCards.some((c) => c.rank === "K");
      const oQ = oCards.some((c) => c.rank === "Q");
      const o10 = oCards.some((c) => c.rank === "10");
      const o5 = oCards.some((c) => c.rank === "5");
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
  if (context && context.seat !== void 0) {
    const partnerSeat2 = (context.seat + 2) % 4;
    const passed = context.passedSeats || [];
    if (passed.includes(partnerSeat2)) {
      partnerFactor = 0.22;
    } else if (context.bidderSeat === partnerSeat2 && (context.currentBid ?? 0) >= 120) {
      partnerFactor = 0.34;
    }
  }
  const partnerComponent = maxPoints * partnerFactor;
  const courageBoost = (jokerMode ? 7 : 5) + (bestSuitOwnPts >= 42 ? 5 : 0);
  const combined = ownComponent + kittyComponent + partnerComponent + courageBoost;
  const rounded = Math.round(combined / 5) * 5;
  const clamped = Math.min(maxPoints, Math.max(100, rounded));
  const partnerSeat = context?.seat !== void 0 ? (context.seat + 2) % 4 : -1;
  const shouldBidOverPartner = context?.bidderSeat !== partnerSeat;
  return {
    bestSuit,
    maxBid: clamped,
    shouldBidOverPartner
  };
}
function chooseProBotKittyDiscards(mergedHand, jokerMode) {
  const kittySize = getKittySize(jokerMode);
  const { bestSuit: chosenTrump } = evaluateProHandStrength(mergedHand, jokerMode);
  const suitCounts = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: []
  };
  for (const c of mergedHand) {
    if (c.suit !== "joker" && suitCounts[c.suit]) suitCounts[c.suit].push(c);
  }
  const keepScore = (c) => {
    if (c.suit === "joker") return 1e4 + RANK_ORDER[c.rank];
    if (c.suit === chosenTrump) {
      const base = suitCounts[chosenTrump].length >= 7 ? 320 : 800;
      return base + RANK_ORDER[c.rank] * 10;
    }
    const sCards = suitCounts[c.suit];
    const hasA = sCards.some((x) => x.rank === "A");
    const hasK = sCards.some((x) => x.rank === "K");
    if (c.rank === "A") return 700;
    if (c.rank === "K") return sCards.length >= 2 ? 420 : 120;
    if (c.rank === "Q") return hasA || hasK ? 260 : 80;
    let score = 140 + RANK_ORDER[c.rank];
    if (!hasA && !hasK) {
      if (sCards.length === 1) score -= 110;
      else if (sCards.length === 2) score -= 70;
      else if (sCards.length === 3) score -= 25;
      if (c.points > 0) score -= c.points * 3;
    } else {
      if (c.rank === "10") score += 90;
      if (c.rank === "5") score += 35;
    }
    return score;
  };
  const sortedForDiscard = [...mergedHand].sort((a, b) => keepScore(a) - keepScore(b));
  const discards = sortedForDiscard.slice(0, kittySize);
  const discardIds = new Set(discards.map((d) => d.id));
  const kept = sortHand(mergedHand.filter((c) => !discardIds.has(c.id)));
  return { chosenTrump, discards, kept };
}
function buildTableMemory(hand, seat, activeTrump, jokerMode, trick, context) {
  const voidMap = {
    0: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
    1: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
    2: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false },
    3: { spades: false, hearts: false, clubs: false, diamonds: false, joker: false }
  };
  const playedIds = /* @__PURE__ */ new Set();
  for (const c of hand) playedIds.add(c.id);
  const history = context?.playedHistory || [];
  if (context?.discardedCards && context.bidderSeat === seat) {
    for (const d of context.discardedCards) playedIds.add(d.id);
  }
  const tricksByNo = /* @__PURE__ */ new Map();
  for (const rec of history) {
    playedIds.add(rec.card.id);
    const list = tricksByNo.get(rec.trickNumber) || [];
    list.push(rec);
    tricksByNo.set(rec.trickNumber, list);
  }
  const recordVoidFromTrick = (entries) => {
    if (entries.length < 2) return;
    const leadCard = entries[0].card;
    const leadSuit = leadCard.suit === "joker" ? activeTrump : leadCard.suit;
    for (let i = 1; i < entries.length; i++) {
      const e = entries[i];
      if (!voidMap[e.seat]) continue;
      if (leadSuit === activeTrump) {
        if (e.card.suit !== activeTrump && e.card.suit !== "joker") {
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
  const unseenBySuit = {
    spades: [],
    hearts: [],
    clubs: [],
    diamonds: [],
    joker: []
  };
  for (const c of fullDeck) {
    if (!playedIds.has(c.id)) {
      unseenBySuit[c.suit].push(c);
    }
  }
  const remainingTotalTrumpsOutside = unseenBySuit[activeTrump].length + unseenBySuit.joker.length;
  const enemy1 = (seat + 1) % 4;
  const enemy2 = (seat + 3) % 4;
  const enemiesHaveTrump = remainingTotalTrumpsOutside > 0 && (!voidMap[enemy1][activeTrump] || !voidMap[enemy2][activeTrump]);
  return {
    playedIds,
    unseenBySuit,
    voidMap,
    remainingTotalTrumpsOutside,
    enemiesHaveTrump
  };
}
function isCardBoss(card, activeTrump, memory) {
  if (card.rank === "JOKER_RED") return true;
  if (card.rank === "JOKER_BLACK") {
    return !memory.unseenBySuit.joker.some((c) => c.rank === "JOKER_RED");
  }
  const higherInSuit = memory.unseenBySuit[card.suit].some(
    (c) => RANK_ORDER[c.rank] > RANK_ORDER[card.rank]
  );
  if (card.suit === activeTrump) {
    return !higherInSuit && memory.unseenBySuit.joker.length === 0;
  }
  return !higherInSuit;
}
function isAceAtRiskOfRuff(card, hand, activeTrump, seat, memory) {
  if (card.rank !== "A" || card.suit === activeTrump || card.suit === "joker") return false;
  if (!memory.enemiesHaveTrump) return false;
  const enemy1 = (seat + 1) % 4;
  const enemy2 = (seat + 3) % 4;
  if (memory.voidMap[enemy1][card.suit] || memory.voidMap[enemy2][card.suit]) {
    return true;
  }
  const unseenInSuit = memory.unseenBySuit[card.suit].length;
  const mySuitLen = hand.filter((c) => c.suit === card.suit).length;
  if (unseenInSuit <= 2 || mySuitLen >= 4 && unseenInSuit <= 4) {
    return true;
  }
  return false;
}
function estimatePartnerWinConfidence(winningCard, effectiveLead, activeTrump, trick, seat, memory) {
  if (trick.length === 3) return 1;
  const nextEnemy = (seat + 1) % 4;
  if (winningCard.rank === "JOKER_RED") return 1;
  if (winningCard.rank === "JOKER_BLACK") {
    const redStillOut = memory.unseenBySuit.joker.some((c) => c.rank === "JOKER_RED");
    return redStillOut ? 0.35 : 1;
  }
  if (winningCard.suit === activeTrump) {
    if (isCardBoss(winningCard, activeTrump, memory)) return 1;
    if (memory.voidMap[nextEnemy][activeTrump]) return 1;
    const higherTrumpsOut = memory.unseenBySuit[activeTrump].filter((c) => RANK_ORDER[c.rank] > RANK_ORDER[winningCard.rank]).length + memory.unseenBySuit.joker.length;
    return higherTrumpsOut === 0 ? 1 : higherTrumpsOut <= 1 ? 0.55 : 0.25;
  }
  const isBoss = isCardBoss(winningCard, activeTrump, memory);
  if (!isBoss) return 0.25;
  if (!memory.enemiesHaveTrump || memory.voidMap[nextEnemy][activeTrump]) return 1;
  if (memory.voidMap[nextEnemy][effectiveLead]) return 0.1;
  const unseenLead = memory.unseenBySuit[effectiveLead].length;
  if (unseenLead >= 4) return 0.88;
  if (unseenLead >= 2) return 0.68;
  return 0.3;
}
function chooseProAiCard(hand, trick, trumpSuit, seat, jokerMode = false, context) {
  const leadSuit = getTrickLeadSuit(trick, trumpSuit);
  const legal = getLegalCards(hand, leadSuit, trumpSuit);
  if (legal.length === 1) return legal[0];
  if (trick.length === 0 && trumpSuit === null) {
    const { bestSuit } = evaluateProHandStrength(hand, jokerMode);
    const bestSuitCards = legal.filter((c) => c.suit === bestSuit);
    const pool = bestSuitCards.length > 0 ? bestSuitCards : legal;
    const ace = pool.find((c) => c.rank === "A");
    if (ace) return ace;
    const king = pool.find((c) => c.rank === "K");
    if (king) return king;
    const zeroPt = pool.filter((c) => c.points === 0);
    if (zeroPt.length > 0) {
      return [...zeroPt].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
    }
    return [...pool].sort((a, b) => RANK_ORDER[a.rank] - RANK_ORDER[b.rank])[0];
  }
  const activeTrump = trumpSuit ?? (trick[0]?.card.suit !== "joker" ? trick[0].card.suit : "spades");
  const memory = buildTableMemory(hand, seat, activeTrump, jokerMode, trick, context);
  const isHakemTeam = context?.bidderSeat !== null && context?.bidderSeat !== void 0 ? sameTeam(seat, context.bidderSeat) : false;
  const partnerSeat = (seat + 2) % 4;
  const enemy1 = (seat + 1) % 4;
  const enemy2 = (seat + 3) % 4;
  if (trick.length === 0) {
    const myTrumps = legal.filter((c) => c.suit === activeTrump);
    const myJokers = legal.filter((c) => c.suit === "joker");
    const nonTrumpNonJoker = legal.filter((c) => c.suit !== activeTrump && c.suit !== "joker");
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
      const enemyVoidWithTrump = memory.enemiesHaveTrump && (memory.voidMap[enemy1][c.suit] || memory.voidMap[enemy2][c.suit]);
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
  const effectiveLead = leadSuit || activeTrump;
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
      const feedCandidates = legal.filter((c) => c.points > 0 && c.suit !== "joker" && c.suit !== activeTrump).sort((a, b) => {
        const aIsAce = a.rank === "A";
        const bIsAce = b.rank === "A";
        const aHoldBack = aIsAce && isCardBoss(a, activeTrump, memory) && trickIdx < 11 ? 1 : 0;
        const bHoldBack = bIsAce && isCardBoss(b, activeTrump, memory) && trickIdx < 11 ? 1 : 0;
        if (aHoldBack !== bHoldBack) return aHoldBack - bHoldBack;
        const aUnprot10 = a.rank === "10" && !hand.some((h) => h.suit === a.suit && h.rank === "A") ? 1 : 0;
        const bUnprot10 = b.rank === "10" && !hand.some((h) => h.suit === b.suit && h.rank === "A") ? 1 : 0;
        if (aUnprot10 !== bUnprot10) return bUnprot10 - aUnprot10;
        if (a.points !== b.points) return b.points - a.points;
        return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
      });
      const bestFeed = feedCandidates.find(
        (c) => !(c.rank === "A" && isCardBoss(c, activeTrump, memory) && trickIdx < 11)
      );
      if (bestFeed) return bestFeed;
      if (trick.length === 3) {
        const trumpFeed = legal.filter((c) => c.suit === activeTrump && c.points > 0).sort((a, b) => b.points - a.points);
        if (trumpFeed.length > 0 && (trickIdx >= 11 || legal.every((c) => c.suit === activeTrump))) {
          return trumpFeed[0];
        }
      }
    }
    const lowNonTrump = legal.filter((c) => c.suit !== "joker" && c.suit !== activeTrump);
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
  const winningCards = legal.filter((c) => getCardPower(c, effectiveLead, activeTrump) > bestPower).sort(
    (a, b) => getCardPower(a, effectiveLead, activeTrump) - getCardPower(b, effectiveLead, activeTrump)
  );
  const enemyBlackJokerOnTable = trick.some(
    (t) => t.card.rank === "JOKER_BLACK" && !sameTeam(t.seat, seat)
  );
  if (winningCards.length > 0) {
    const nonJokerWins = winningCards.filter((c) => c.suit !== "joker");
    const jokerWins = winningCards.filter((c) => c.suit === "joker");
    if (enemyBlackJokerOnTable) {
      const redJoker = jokerWins.find((c) => c.rank === "JOKER_RED");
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
    const aJoker = a.suit === "joker" ? 1 : 0;
    const bJoker = b.suit === "joker" ? 1 : 0;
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

// server/duelTestBot.ts
var DUEL_BOT_ID_PREFIX = "bot_duel_";
var DUEL_BOT_USER_ID = "bot_duel_tjoker";
var DUEL_BOT_HANDLE = "@tjoker_testbot";
var DUEL_BOT_NAME = "\u0628\u0627\u062A \u062A\u0645\u0631\u06CC\u0646\u06CC \u062A\u0648\u06A9\u0631";
var DUEL_BOT_AVATAR = "/assets/brand/tjoker-player.webp";
function isDuelTestBotEnabled() {
  const flag = String(process.env.DUEL_TEST_BOT_ENABLED || "").trim().toLowerCase();
  if (flag === "false" || flag === "0" || flag === "off") return false;
  return true;
}
function isDuelBotUserId(userId) {
  return typeof userId === "string" && userId.startsWith(DUEL_BOT_ID_PREFIX);
}
function nextDuelBotDelayMs(totalCards) {
  const base = totalCards <= 13 ? 1150 : totalCards <= 26 ? 980 : totalCards <= 39 ? 880 : 820;
  const jitter = Math.floor(Math.random() * 580);
  const hesitate = Math.random() < 0.14 ? 550 : 0;
  return base + jitter + hesitate;
}
var botTimers = /* @__PURE__ */ new Map();
function clearDuelBotTimer(roomId) {
  const existing = botTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    botTimers.delete(roomId);
  }
}
function scheduleDuelBotStep(opts) {
  clearDuelBotTimer(opts.roomId);
  if (!isDuelTestBotEnabled()) return;
  const room = opts.getRoom();
  if (!room || room.phase !== "playing") return;
  const bot = room.players.find((p) => isDuelBotUserId(p.userId));
  if (!bot) return;
  if (bot.progress >= room.sequence.length) return;
  const delay = nextDuelBotDelayMs(room.sequence.length);
  const expectedRound = room.round;
  const timer = setTimeout(() => {
    botTimers.delete(opts.roomId);
    const active = opts.getRoom();
    if (!active || active.phase !== "playing" || active.round !== expectedRound) return;
    const activeBot = active.players.find((p) => isDuelBotUserId(p.userId));
    if (!activeBot) return;
    const nextCardId = active.sequence[activeBot.progress];
    if (!nextCardId) return;
    opts.onBotTap(nextCardId, expectedRound);
  }, delay);
  if (typeof timer.unref === "function") timer.unref();
  botTimers.set(opts.roomId, timer);
}

// server/pinWheelDuel.ts
import crypto from "crypto";

// server/minigameWs.ts
import { WebSocketServer } from "ws";
var accessByName = /* @__PURE__ */ new Map();
function registerMiniGameAccess(kind, access) {
  accessByName.set(kind, access);
}
var subscribers = /* @__PURE__ */ new Map();
var keyOf = (kind, roomId) => `${kind}:${roomId}`;
function subscribeMiniGame(kind, roomId, sock) {
  const key = keyOf(kind, roomId);
  let set = subscribers.get(key);
  if (!set) {
    set = /* @__PURE__ */ new Set();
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
function broadcastToRoom(kind, roomId, msg) {
  const set = subscribers.get(keyOf(kind, roomId));
  if (!set || set.size === 0) return 0;
  let sent = 0;
  for (const s of set) {
    try {
      if (s.readyState === void 0 || s.readyState === 1) {
        s.send(msg);
        sent += 1;
      }
    } catch {
    }
  }
  return sent;
}
function publishMiniGame(kind, roomId, room, serverTime) {
  return broadcastToRoom(kind, roomId, JSON.stringify({ type: "room", room, serverTime }));
}
function publishRealtimeUpdate(kind, roomId) {
  return broadcastToRoom(kind, roomId, JSON.stringify({ type: "update", kind, id: roomId }));
}
function closeMiniGameRoom(kind, roomId) {
  const key = keyOf(kind, roomId);
  const set = subscribers.get(key);
  if (!set) return;
  const msg = JSON.stringify({ type: "gone" });
  for (const s of set) {
    try {
      s.send(msg);
    } catch {
    }
  }
  subscribers.delete(key);
}
function attachMiniGameWebSocket(httpServer, opts) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  httpServer.on("upgrade", (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url || "/", "http://localhost");
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== "/api/minigame-ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });
  wss.on("connection", (ws) => {
    const subs = /* @__PURE__ */ new Map();
    let lastMsgAt = Date.now();
    let msgCount = 0;
    const send = (obj) => {
      try {
        ws.send(JSON.stringify(obj));
      } catch {
      }
    };
    let alive = true;
    ws.on("pong", () => {
      alive = true;
    });
    const hb = setInterval(() => {
      if (!alive) {
        opts.log?.("minigame_ws_dead", {
          subs: Array.from(subs.keys()),
          silentMs: Date.now() - lastMsgAt,
          msgCount
        });
        try {
          ws.terminate();
        } catch {
        }
        return;
      }
      alive = false;
      try {
        ws.ping();
      } catch {
      }
    }, 15e3);
    if (typeof hb.unref === "function") hb.unref();
    const cleanup = () => {
      clearInterval(hb);
      for (const unsub of subs.values()) {
        try {
          unsub();
        } catch {
        }
      }
      subs.clear();
    };
    ws.on("error", cleanup);
    ws.on("close", (code) => {
      const keys = Array.from(subs.keys());
      cleanup();
      if (keys.length > 0) {
        opts.log?.("minigame_ws_close", {
          subs: keys,
          code,
          silentMs: Date.now() - lastMsgAt,
          msgCount
        });
      }
    });
    ws.on("message", (raw) => {
      lastMsgAt = Date.now();
      msgCount += 1;
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "ping") {
        send({ type: "pong", serverTime: Date.now() });
        return;
      }
      const kindOf = (rawKind) => {
        const k = String(rawKind || "");
        if (k === "duel" || k === "backgammon" || k === "table" || k === "match") return k;
        return "pinwheel";
      };
      if (msg.type === "sub") {
        const kind = kindOf(msg.game);
        const roomId = String(msg.roomId || "");
        const token = String(msg.token || "");
        const userId = token ? opts.resolveUserId(token) : null;
        const access = accessByName.get(kind);
        if (!userId || !roomId || !access || !access.isMember(roomId, userId)) {
          send({ type: "gone", kind, id: roomId });
          return;
        }
        const key = keyOf(kind, roomId);
        if (!subs.has(key)) {
          access.touch?.(roomId, userId);
          subs.set(key, subscribeMiniGame(kind, roomId, ws));
          opts.log?.("minigame_ws_sub", { kind, roomId, userId });
        }
        const view = access.getView(roomId);
        if (view) send({ type: "room", room: view.room, serverTime: view.serverTime });
        return;
      }
      if (msg.type === "unsub") {
        const kind = kindOf(msg.game);
        const roomId = String(msg.roomId || "");
        const key = keyOf(kind, roomId);
        const unsub = subs.get(key);
        if (unsub) {
          unsub();
          subs.delete(key);
        }
        return;
      }
      if (msg.type === "resync") {
        if (msg.game && msg.roomId) {
          const kind = kindOf(msg.game);
          const view = accessByName.get(kind)?.getView(String(msg.roomId));
          if (view) send({ type: "room", room: view.room, serverTime: view.serverTime });
          return;
        }
        for (const key of subs.keys()) {
          const idx = key.indexOf(":");
          const kind = key.slice(0, idx);
          const roomId = key.slice(idx + 1);
          const view = accessByName.get(kind)?.getView(roomId);
          if (view) send({ type: "room", room: view.room, serverTime: view.serverTime });
        }
      }
    });
  });
  return wss;
}

// server/pinWheelDuel.ts
var PIN_BOT_PREFIX = "bot_pin_";
var PIN_BOT_USER_ID = "bot_pin_tjoker";
var PIN_BOT_HANDLE = "@tjoker_pinbot";
var PIN_BOT_NAME = "\u0628\u0627\u062A \u062A\u0645\u0631\u06CC\u0646\u06CC \u062A\u0648\u06A9\u0631";
var PIN_BOT_AVATAR = "/assets/brand/tjoker-player.webp";
var MAX_ROUNDS = 4;
var ROTATION_LIMIT = 3;
var COUNTDOWN_MS = 3e3;
var ROUND_OVER_MS = 15e3;
var TURN_DEADLINE_GRACE_MS = 6e3;
var ROOM_TTL_MS = 25 * 60 * 1e3;
var TWO_PI = Math.PI * 2;
var LAUNCH_ANGLE = Math.PI / 2;
var normalizeAngle = (rad) => {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
};
var angularDist = (a, b) => {
  const d = Math.abs(normalizeAngle(a - b));
  return d > Math.PI ? TWO_PI - d : d;
};
var degToRad = (deg) => deg * Math.PI / 180;
var isPinBotId = (id) => typeof id === "string" && id.startsWith(PIN_BOT_PREFIX);
function getRoundConfig(round) {
  switch (round) {
    case 1:
      return { speedRadPerSec: 1.15, bladeCount: 3, bladeHalfDeg: 10, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
    case 2:
      return { speedRadPerSec: -1.48, bladeCount: 4, bladeHalfDeg: 11, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
    case 3:
      return { speedRadPerSec: 1.82, bladeCount: 5, bladeHalfDeg: 12, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
    default:
      return { speedRadPerSec: -2.18, bladeCount: 6, bladeHalfDeg: 13, minPinGapDeg: 5.8, pinBodyHalfDeg: 2.85 };
  }
}
function generateRoundBlades(round) {
  const cfg = getRoundConfig(round);
  const step = TWO_PI / cfg.bladeCount;
  const offset = Math.random() * TWO_PI;
  const blades = [];
  for (let i = 0; i < cfg.bladeCount; i += 1) {
    const jitter = round >= 3 ? (Math.random() - 0.5) * degToRad(6) : 0;
    blades.push({
      angle: normalizeAngle(offset + i * step + jitter),
      halfAngle: degToRad(cfg.bladeHalfDeg)
    });
  }
  return blades;
}
function getWheelAngleAt(room, nowMs) {
  const elapsedSec = Math.max(0, (nowMs - room.roundStartsAt) / 1e3);
  return normalizeAngle(room.baseAngle + room.speedRadPerSec * elapsedSec);
}
function getTurnDurationMs(speedRadPerSec) {
  const oneTurnMs = TWO_PI / Math.max(0.4, Math.abs(speedRadPerSec)) * 1e3;
  return Math.round(oneTurnMs * ROTATION_LIMIT);
}
function checkCollision(room, localAngle) {
  for (const blade of room.blades) {
    if (angularDist(localAngle, blade.angle) <= blade.halfAngle + room.pinBodyHalfRad) {
      return "hit_blade";
    }
  }
  for (const pin of room.pins) {
    if (angularDist(localAngle, pin.angle) <= room.minPinGapRad) {
      return "hit_pin";
    }
  }
  return null;
}
function makeInviteCode(existing) {
  for (let i = 0; i < 30; i += 1) {
    const code = `PIN-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    if (!existing.has(code)) return code;
  }
  return `PIN-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}
function registerPinWheelRoutes(app, deps) {
  const { requireAuth: requireAuth2, findAccountById, findAccountByHandle, canInvite, canNotify, pushNotification, logEvent } = deps;
  const rooms = /* @__PURE__ */ new Map();
  const codeIndex = /* @__PURE__ */ new Map();
  registerMiniGameAccess("pinwheel", {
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
    }
  });
  const clearPhaseTimer = (room) => {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = void 0;
    }
  };
  const clearTurnTimer = (room) => {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = void 0;
    }
  };
  const clearBotTimer = (room) => {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = void 0;
    }
  };
  const clearAllTimers = (room) => {
    clearPhaseTimer(room);
    clearTurnTimer(room);
    clearBotTimer(room);
  };
  const serialize = (room) => ({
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
      micOn: p.micOn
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
    updatedAt: room.updatedAt
  });
  const broadcast = (room) => {
    room.version += 1;
    room.updatedAt = Date.now();
    const payload = { room: serialize(room), serverTime: room.updatedAt };
    const waiters = room.waiters.splice(0, room.waiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      try {
        w.res.json(payload);
      } catch {
      }
    }
    publishMiniGame("pinwheel", room.id, payload.room, payload.serverTime);
  };
  const pruneRooms = () => {
    const now = Date.now();
    for (const [id, r] of rooms.entries()) {
      const idleMs = now - r.updatedAt;
      const expired = r.phase === "waiting" && idleMs > 10 * 60 * 1e3 || idleMs > ROOM_TTL_MS;
      if (expired) {
        clearAllTimers(r);
        for (const w of r.waiters.splice(0, r.waiters.length)) {
          clearTimeout(w.timer);
          try {
            w.res.json({ gone: true });
          } catch {
          }
        }
        closeMiniGameRoom("pinwheel", id);
        codeIndex.delete(r.inviteCode);
        rooms.delete(id);
      }
    }
  };
  const createRoom = (acc, isPublic) => {
    const id = `pw_${crypto.randomBytes(6).toString("hex")}`;
    const inviteCode = makeInviteCode(codeIndex);
    const now = Date.now();
    const cfg = getRoundConfig(1);
    const room = {
      id,
      inviteCode,
      isPublic,
      hostUserId: acc.userId,
      phase: "waiting",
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
          avatarUrl: acc.avatarUrl || "",
          level: acc.level || 1,
          isVip: Boolean(acc.isVip),
          seat: 0,
          score: 0,
          pinsPlaced: 0,
          micOn: false,
          lastSeen: now
        }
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
      waiters: []
    };
    rooms.set(id, room);
    codeIndex.set(inviteCode, id);
    return room;
  };
  const finishRound = (room, loser, reason, collisionAngle) => {
    if (room.phase !== "playing") return;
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
      winnerId: winner?.userId ?? "",
      winnerName: winner?.displayName ?? "",
      loserId: loser.userId,
      loserName: loser.displayName,
      reason,
      totalPins: room.pins.length,
      finishedAt: now
    });
    logEvent("pinwheel_round_end", {
      roomId: room.id,
      round: room.round,
      reason,
      loserId: loser.userId,
      winnerId: winner?.userId ?? null,
      pins: room.pins.length,
      playingMs: now - (room.roundStartsAt || now),
      turnMs: getTurnDurationMs(room.speedRadPerSec)
    });
    if (room.round >= room.maxRounds) {
      room.phase = "finished";
      const [p0, p1] = room.players;
      if (p0 && p1) {
        if (p0.score > p1.score) room.winnerId = p0.userId;
        else if (p1.score > p0.score) room.winnerId = p1.userId;
        else room.winnerId = null;
      }
      broadcast(room);
      return;
    }
    room.phase = "round_over";
    room.nextRoundVotes = [];
    room.roundOverEndsAt = Date.now() + ROUND_OVER_MS;
    broadcast(room);
    const roomId = room.id;
    const nextRound = room.round + 1;
    room.timer = setTimeout(() => {
      const active = rooms.get(roomId);
      if (!active || active.phase !== "round_over" || active.players.length < 2) return;
      startRoundCountdown(active, nextRound);
    }, ROUND_OVER_MS);
    if (typeof room.timer.unref === "function") room.timer.unref();
  };
  const armTurnTimer = (room) => {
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
      if (!active || active.phase !== "playing" || active.round !== expectedRound || active.turnUserId !== expectedTurnUserId) {
        return;
      }
      const loser = active.players.find((p) => p.userId === expectedTurnUserId);
      if (loser) {
        finishRound(active, loser, "timeout", null);
      }
    }, turnMs + TURN_DEADLINE_GRACE_MS);
    if (typeof room.turnTimer.unref === "function") room.turnTimer.unref();
  };
  const applyShot = (room, player, roundNum, clientShotAngle) => {
    if (room.phase !== "playing" || roundNum !== room.round || room.turnUserId !== player.userId) {
      return { accepted: false, outcome: "ignored", angle: null };
    }
    const now = Date.now();
    if (now > room.turnDeadlineAt + TURN_DEADLINE_GRACE_MS) {
      finishRound(room, player, "timeout", null);
      return { accepted: false, outcome: "ignored", angle: null };
    }
    const serverWheelAngle = getWheelAngleAt(room, now);
    const serverLocalAngle = normalizeAngle(LAUNCH_ANGLE - serverWheelAngle);
    let localAngle = serverLocalAngle;
    let angleSource = "server";
    let driftRad = 0;
    if (typeof clientShotAngle === "number" && Number.isFinite(clientShotAngle)) {
      const normalizedClient = normalizeAngle(clientShotAngle);
      const maxDriftRad = Math.min(Math.PI * 0.95, Math.abs(room.speedRadPerSec) * 1.6 + 0.25);
      driftRad = angularDist(normalizedClient, serverLocalAngle);
      if (driftRad <= maxDriftRad) {
        localAngle = normalizedClient;
        angleSource = "client";
      }
    }
    const collision = checkCollision(room, localAngle);
    if (collision) {
      finishRound(room, player, collision, localAngle);
      return { accepted: true, outcome: collision, angle: localAngle, angleSource, driftRad };
    }
    const pin = {
      id: `p_${now}_${room.pins.length}`,
      angle: localAngle,
      ownerId: player.userId,
      seat: player.seat,
      createdAt: now
    };
    room.pins.push(pin);
    player.pinsPlaced += 1;
    player.lastSeen = now;
    const nextPlayer = room.players.find((p) => p.userId !== player.userId);
    room.turnUserId = nextPlayer ? nextPlayer.userId : player.userId;
    armTurnTimer(room);
    broadcast(room);
    scheduleBotTurnIfNeeded(room);
    return { accepted: true, outcome: "stuck", angle: localAngle, angleSource, driftRad };
  };
  const scheduleBotTurnIfNeeded = (room) => {
    clearBotTimer(room);
    if (room.phase !== "playing" || !isPinBotId(room.turnUserId)) return;
    const bot = room.players.find((p) => p.userId === room.turnUserId);
    if (!bot) return;
    const now = Date.now();
    const speed = room.speedRadPerSec;
    const absSpeed = Math.abs(speed);
    const safeAngles = [];
    const SAMPLES = 72;
    for (let i = 0; i < SAMPLES; i += 1) {
      const candidate = i / SAMPLES * TWO_PI;
      if (!checkCollision(room, candidate)) {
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
    const willMissIntentionally = safeAngles.length === 0 || Math.random() < (room.pins.length >= 10 ? 0.34 : room.round >= 3 ? 0.14 : 0.06);
    const minDelayMs = 420;
    const maxDelayMs = Math.max(minDelayMs + 250, room.turnDeadlineAt - now - 350);
    let delayMs = minDelayMs + Math.random() * Math.min(1800, maxDelayMs - minDelayMs);
    if (!willMissIntentionally && safeAngles.length > 0) {
      const targetLocal = safeAngles[Math.floor(Math.random() * safeAngles.length)];
      const curWheel = getWheelAngleAt(room, now);
      const targetWheel = normalizeAngle(LAUNCH_ANGLE - targetLocal);
      const diff = speed > 0 ? normalizeAngle(targetWheel - curWheel) : normalizeAngle(curWheel - targetWheel);
      let timeToAlignMs = diff / absSpeed * 1e3;
      const oneTurnMs = TWO_PI / absSpeed * 1e3;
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
      if (!active || active.phase !== "playing" || active.round !== expectedRound || active.turnUserId !== expectedTurnUserId) {
        return;
      }
      const activeBot = active.players.find((p) => p.userId === expectedTurnUserId);
      if (!activeBot) return;
      applyShot(active, activeBot, expectedRound);
    }, Math.max(180, Math.round(delayMs)));
    if (typeof room.botTimer.unref === "function") room.botTimer.unref();
  };
  const startRoundCountdown = (room, roundNum) => {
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
    room.phase = "countdown";
    room.roundStartsAt = Date.now() + COUNTDOWN_MS;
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
      if (!active || active.phase !== "countdown") return;
      active.phase = "playing";
      active.roundStartsAt = Date.now();
      active.timer = void 0;
      armTurnTimer(active);
      broadcast(active);
      scheduleBotTurnIfNeeded(active);
    }, COUNTDOWN_MS);
    if (typeof room.timer.unref === "function") room.timer.unref();
  };
  app.post("/api/pinwheel/matchmake", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
    const now = Date.now();
    for (const r of rooms.values()) {
      if (r.phase === "waiting" && r.isPublic && r.players.some((p) => p.userId === acc.userId)) {
        res.json({ room: serialize(r), matched: false });
        return;
      }
    }
    for (const r of rooms.values()) {
      if (r.phase === "waiting" && r.isPublic && r.players.length === 1 && r.players[0].userId !== acc.userId) {
        r.players.push({
          userId: acc.userId,
          handle: acc.handle,
          displayName: acc.displayName || acc.handle,
          avatarUrl: acc.avatarUrl || "",
          level: acc.level || 1,
          isVip: Boolean(acc.isVip),
          seat: 1,
          score: 0,
          pinsPlaced: 0,
          micOn: false,
          lastSeen: now
        });
        startRoundCountdown(r, 1);
        logEvent("pinwheel_matched", { roomId: r.id, uid: acc.userId });
        res.json({ room: serialize(r), matched: true });
        return;
      }
    }
    const room = createRoom(acc, true);
    logEvent("pinwheel_queue_created", { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room), matched: false });
  });
  app.post("/api/pinwheel/create", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
    const room = createRoom(acc, false);
    res.json({ room: serialize(room) });
  });
  app.post("/api/pinwheel/join", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
    const body = req.body || {};
    const targetId = (body.roomId ? String(body.roomId).trim() : "") || (body.inviteCode ? codeIndex.get(String(body.inviteCode).trim().toUpperCase()) || "" : "");
    const room = targetId ? rooms.get(targetId) : void 0;
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    if (room.players.some((p) => p.userId === acc.userId)) {
      res.json({ room: serialize(room) });
      return;
    }
    if (room.phase !== "waiting" || room.players.length >= 2) {
      res.status(409).json({ error: "\u0627\u06CC\u0646 \u0627\u062A\u0627\u0642 \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    room.players.push({
      userId: acc.userId,
      handle: acc.handle,
      displayName: acc.displayName || acc.handle,
      avatarUrl: acc.avatarUrl || "",
      level: acc.level || 1,
      isVip: Boolean(acc.isVip),
      seat: 1,
      score: 0,
      pinsPlaced: 0,
      micOn: false,
      lastSeen: Date.now()
    });
    startRoundCountdown(room, 1);
    res.json({ room: serialize(room) });
  });
  app.post("/api/pinwheel/bot", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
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
      lastSeen: Date.now()
    });
    startRoundCountdown(room, 1);
    logEvent("pinwheel_practice_bot", { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room) });
  });
  app.get("/api/pinwheel/rooms/:roomId", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    res.json({ room: serialize(room) });
  });
  app.get("/api/pinwheel/rooms/:roomId/wait", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.json({ gone: true });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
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
      }
    }, 18e3);
    if (typeof timer.unref === "function") timer.unref();
    room.waiters.push({ res, timer });
    req.on("close", () => {
      clearTimeout(timer);
      const idx = room.waiters.findIndex((w) => w.res === res);
      if (idx !== -1) room.waiters.splice(idx, 1);
    });
  });
  app.post("/api/pinwheel/rooms/:roomId/shoot", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const { round, shotAngle } = req.body || {};
    const deadlineBefore = room.turnDeadlineAt;
    const phaseBefore = room.phase;
    const roundBefore = room.round;
    const result = applyShot(
      room,
      player,
      Number(round || 0),
      typeof shotAngle === "number" && Number.isFinite(shotAngle) ? shotAngle : null
    );
    logEvent("pinwheel_shoot", {
      roomId: room.id,
      uid: acc.userId,
      round: Number(round || 0),
      accepted: result.accepted,
      outcome: result.outcome,
      angleSource: result.angleSource,
      drift: result.driftRad === void 0 ? void 0 : Math.round(result.driftRad * 1e3) / 1e3,
      lateMs: Date.now() - deadlineBefore,
      stayMs: Date.now() - room.turnDeadlineAt,
      phaseBefore,
      roundBefore,
      phaseAfter: room.phase
    });
    res.json({
      accepted: result.accepted,
      outcome: result.outcome,
      angle: result.angle,
      room: serialize(room)
    });
  });
  app.post("/api/pinwheel/rooms/:roomId/mic", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.micOn = Boolean((req.body || {}).micOn);
    player.lastSeen = Date.now();
    broadcast(room);
    res.json({ ok: true, room: serialize(room) });
  });
  app.post("/api/pinwheel/rooms/:roomId/rematch", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (room.phase !== "finished" || room.players.length < 2) {
      res.status(409).json({ error: "\u0628\u0627\u0632\u06CC \u0645\u062C\u062F\u062F \u0645\u0645\u06A9\u0646 \u0646\u06CC\u0633\u062A." });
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
  app.post("/api/pinwheel/rooms/:roomId/next-round", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "round_over" || room.round >= room.maxRounds || room.players.length < 2) {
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
  app.post("/api/pinwheel/rooms/:roomId/invite", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const body = req.body || {};
    const target = (body.userId ? findAccountById(String(body.userId)) : null) || (body.handle ? findAccountByHandle(String(body.handle)) : null);
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    if (target.userId === acc.userId) {
      res.status(400).json({ error: "\u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u062F\u0639\u0648\u062A \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (!canInvite(target.userId, acc.userId)) {
      res.status(403).json({ error: "\u0627\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631 \u0627\u062C\u0627\u0632\u0647 \u062F\u0639\u0648\u062A \u0631\u0627 \u0628\u0627\u0632 \u0646\u06AF\u0630\u0627\u0634\u062A\u0647 \u0627\u0633\u062A." });
      return;
    }
    const notified = canNotify(target.userId, acc.userId);
    if (notified) {
      pushNotification(target.userId, {
        type: "TABLE_INVITE",
        fromUserId: acc.userId,
        fromName: acc.displayName || acc.handle,
        roomId: `pinwheel:${room.id}`,
        roomTitle: "\u062A\u0648\u06A9\u0631 \u06A9\u0645\u0627\u0646\u062F\u0627\u0631",
        message: `${acc.displayName || acc.handle} \u0634\u0645\u0627 \u0631\u0627 \u0628\u0647 \u062A\u0648\u06A9\u0631 \u06A9\u0645\u0627\u0646\u062F\u0627\u0631 \u062F\u0639\u0648\u062A \u06A9\u0631\u062F! (\u06A9\u062F: ${room.inviteCode})`
      });
    }
    res.json({ ok: true, notified, target: { userId: target.userId, handle: target.handle } });
  });
  app.post("/api/pinwheel/rooms/:roomId/leave", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    clearAllTimers(room);
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.json({ ok: true });
      return;
    }
    if (room.phase === "waiting" || room.players.length <= 1) {
      for (const w of room.waiters.splice(0, room.waiters.length)) {
        clearTimeout(w.timer);
        try {
          w.res.json({ gone: true });
        } catch {
        }
      }
      closeMiniGameRoom("pinwheel", room.id);
      codeIndex.delete(room.inviteCode);
      rooms.delete(room.id);
      res.json({ ok: true });
      return;
    }
    const remaining = room.players.find((p) => p.userId !== acc.userId);
    if (room.phase !== "finished" && remaining) {
      room.phase = "finished";
      room.winnerId = remaining.userId;
      room.forfeitById = acc.userId;
    }
    broadcast(room);
    res.json({ ok: true });
  });
}

// server/backgammonDuel.ts
import crypto2 from "crypto";
var TARGET_SCORE = 3;
var COUNTDOWN_MS2 = 2200;
var ROUND_OVER_REST_MS = 15e3;
var TURN_MS = 45e3;
var TURN_GRACE_MS = 6e3;
var BLOCKED_AUTO_PASS_MS = 2e3;
var ROOM_TTL_MS2 = 30 * 6e4;
var BG_BOT_USER_ID = "bot_bg_practice";
var BG_BOT_HANDLE = "@tjoker_bg_bot";
var BG_BOT_NAME = "\u0628\u0627\u062A \u062A\u062E\u062A\u0647 \u062A\u0648\u06A9\u0631";
var BG_BOT_AVATAR = "/assets/brand/tjoker-backgammon.webp";
function isBgBotId(uid) {
  return Boolean(uid && uid.startsWith("bot_bg_"));
}
function makeInviteCode2() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[crypto2.randomInt(chars.length)];
  return `BG-${out}`;
}
function rollDie() {
  return crypto2.randomInt(1, 7);
}
function createInitialBoard() {
  const points = new Array(24).fill(0);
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
function cloneBoard(b) {
  return {
    points: b.points.slice(),
    bar: [b.bar[0], b.bar[1]],
    borneOff: [b.borneOff[0], b.borneOff[1]]
  };
}
function canBearOff(b, seat) {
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
function furthestHomePoint(b, seat) {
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
function getSingleDieSteps(b, seat, die) {
  const sign = seat === 0 ? 1 : -1;
  const oppSign = -sign;
  const steps = [];
  if (b.bar[seat] > 0) {
    const dest = seat === 0 ? 24 - die : die - 1;
    const val = b.points[dest];
    if (val * oppSign >= 2) return [];
    steps.push({ from: "bar", to: dest, die, hit: val === oppSign });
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
        if (dest === -1 || dest < -1 && i === furthest) {
          steps.push({ from: i, to: "off", die, hit: false });
        }
      } else {
        if (dest === 24 || dest > 24 && i === furthest) {
          steps.push({ from: i, to: "off", die, hit: false });
        }
      }
    }
  }
  return steps;
}
function applyStepMut(b, seat, step) {
  const sign = seat === 0 ? 1 : -1;
  const oppSeat = seat === 0 ? 1 : 0;
  const oppSign = -sign;
  if (step.from === "bar") {
    if (b.bar[seat] <= 0) return false;
    b.bar[seat] -= 1;
  } else {
    if (b.points[step.from] * sign <= 0) return false;
    b.points[step.from] -= sign;
  }
  if (step.to === "off") {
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
function stateSig(b) {
  return `${b.bar[0]},${b.bar[1]}|${b.borneOff[0]},${b.borneOff[1]}|${b.points.join(",")}`;
}
function findAllMaxTurnSequences(initial, seat, dice) {
  const uniqueDice = Array.from(new Set(dice)).sort((a, b) => b - a);
  const allSeqs = [];
  const seenAtDepth = /* @__PURE__ */ new Set();
  let bestLen = 0;
  const dfs = (b, rem, path3) => {
    const remSorted = rem.slice().sort((a, b2) => b2 - a);
    if (path3.length > 0 && remSorted.length > 0) {
      const key = `${path3.length}:${remSorted.join(",")}:${stateSig(b)}`;
      if (seenAtDepth.has(key)) return;
      seenAtDepth.add(key);
    }
    let moved = false;
    const triedDice = /* @__PURE__ */ new Set();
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
        path3.push(st);
        dfs(nb, nextRem, path3);
        path3.pop();
        if (allSeqs.length > 600 && bestLen >= rem.length + path3.length) {
          break;
        }
      }
    }
    if (!moved) {
      if (path3.length > bestLen) bestLen = path3.length;
      allSeqs.push(path3.slice());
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
function validateTurnSequence(initial, seat, dice, steps) {
  const { maxLen, maxDie } = findAllMaxTurnSequences(initial, seat, dice);
  if (maxLen === 0) {
    if (steps.length === 0) {
      return { ok: true, nextBoard: cloneBoard(initial), normalized: [] };
    }
    return { ok: false, error: "\u0647\u06CC\u0686 \u062D\u0631\u06A9\u062A \u0645\u062C\u0627\u0632\u06CC \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." };
  }
  if (steps.length !== maxLen) {
    return { ok: false, error: "\u0628\u0627\u06CC\u062F \u062D\u062F\u0627\u06A9\u062B\u0631 \u062A\u0639\u062F\u0627\u062F \u062A\u0627\u0633\u200C\u0647\u0627\u06CC \u0642\u0627\u0628\u0644\u200C\u0627\u062C\u0631\u0627 \u0631\u0627 \u0628\u0627\u0632\u06CC \u06A9\u0646\u06CC\u062F." };
  }
  if (maxLen === 1 && maxDie > 0 && steps[0].die !== maxDie) {
    return { ok: false, error: "\u0628\u0627\u06CC\u062F \u062A\u0627\u0633 \u0628\u0632\u0631\u06AF\u200C\u062A\u0631 \u0631\u0627 \u0628\u0627\u0632\u06CC \u06A9\u0646\u06CC\u062F." };
  }
  const b = cloneBoard(initial);
  const rem = dice.slice();
  const normalized = [];
  for (const st of steps) {
    const die = Number(st.die);
    const di = rem.indexOf(die);
    if (di === -1) return { ok: false, error: "\u0645\u0642\u062F\u0627\u0631 \u062A\u0627\u0633 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." };
    const legal = getSingleDieSteps(b, seat, die);
    const match = legal.find((l) => l.from === st.from && l.to === st.to && l.die === die);
    if (!match) return { ok: false, error: "\u062D\u0631\u06A9\u062A \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." };
    applyStepMut(b, seat, match);
    normalized.push(match);
    rem.splice(di, 1);
  }
  return { ok: true, nextBoard: b, normalized };
}
function evaluateBoard(b, seat) {
  const sign = seat === 0 ? 1 : -1;
  const oppSeat = seat === 0 ? 1 : 0;
  const oppSign = -sign;
  if (b.borneOff[seat] >= 15) return 1e5;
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
        if (cnt > 4) score -= (cnt - 4) * 2.2;
      } else {
        const danger = inHome ? 9.5 : 6;
        score -= danger;
      }
    } else if (v * oppSign > 0) {
      const cnt = Math.abs(v);
      const dist = oppSeat === 0 ? i + 1 : 24 - i;
      oppPip += cnt * dist;
    }
  }
  score += (oppPip - pip) * 0.48;
  score += homeAnchors * 3;
  score += crypto2.randomInt(100) / 100 * 0.6;
  return score;
}
function pickBotMove(b, seat, dice) {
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
function computeWinTypeAndPoints(b, winnerSeat) {
  const loserSeat = winnerSeat === 0 ? 1 : 0;
  if (b.borneOff[loserSeat] > 0) {
    return { winType: "normal", points: 1 };
  }
  const hasLoserInWinnerHome = b.bar[loserSeat] > 0 || (winnerSeat === 0 ? b.points.slice(0, 6).some((v) => v < 0) : b.points.slice(18, 24).some((v) => v > 0));
  if (hasLoserInWinnerHome) {
    return { winType: "black_mars", points: 3 };
  }
  return { winType: "mars", points: 2 };
}
function computeServerPipCount(b, seat) {
  let pips = b.bar[seat] * 25;
  for (let i = 0; i < 24; i++) {
    const v = b.points[i];
    if (seat === 0 && v > 0) pips += v * (i + 1);
    else if (seat === 1 && v < 0) pips += Math.abs(v) * (24 - i);
  }
  return pips;
}
function registerBackgammonRoutes(app, deps) {
  const { requireAuth: requireAuth2, findAccountById, findAccountByHandle, canInvite, canNotify, pushNotification, logEvent } = deps;
  const rooms = /* @__PURE__ */ new Map();
  const codeIndex = /* @__PURE__ */ new Map();
  const serialize = (room) => ({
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
      micOn: p.micOn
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
    updatedAt: room.updatedAt
  });
  registerMiniGameAccess("backgammon", {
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
    }
  });
  const clearPhaseTimer = (room) => {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
  };
  const clearTurnTimer = (room) => {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
  };
  const clearBotTimer = (room) => {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  };
  const clearAllTimers = (room) => {
    clearPhaseTimer(room);
    clearTurnTimer(room);
    clearBotTimer(room);
  };
  const broadcast = (room) => {
    room.version += 1;
    room.updatedAt = Date.now();
    const payload = { room: serialize(room), serverTime: Date.now() };
    const waiters = room.waiters.splice(0, room.waiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      try {
        w.res.json(payload);
      } catch {
      }
    }
    publishMiniGame("backgammon", room.id, payload.room, payload.serverTime);
  };
  const pruneRooms = () => {
    const now = Date.now();
    for (const [id, r] of rooms.entries()) {
      if (now - r.updatedAt > ROOM_TTL_MS2) {
        clearAllTimers(r);
        for (const w of r.waiters.splice(0, r.waiters.length)) {
          clearTimeout(w.timer);
          try {
            w.res.json({ gone: true });
          } catch {
          }
        }
        codeIndex.delete(r.inviteCode);
        rooms.delete(id);
        closeMiniGameRoom("backgammon", id);
      }
    }
  };
  const createRoom = (acc, isPublic) => {
    const id = `bg_${crypto2.randomBytes(6).toString("hex")}`;
    let inviteCode = makeInviteCode2();
    while (codeIndex.has(inviteCode)) inviteCode = makeInviteCode2();
    const board = createInitialBoard();
    const now = Date.now();
    const room = {
      id,
      inviteCode,
      isPublic,
      hostUserId: acc.userId,
      phase: "waiting",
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
          avatarUrl: acc.avatarUrl || "",
          level: acc.level || 1,
          isVip: Boolean(acc.isVip),
          seat: 0,
          score: 0,
          micOn: false,
          lastSeen: now
        }
      ],
      turnSeat: 0,
      turnPhase: "roll",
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
      botTimer: null
    };
    rooms.set(id, room);
    codeIndex.set(inviteCode, id);
    return room;
  };
  const finishRound = (room, winner, winType, points) => {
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
      loserId: loser?.userId || "",
      loserName: loser?.displayName || "",
      finishedAt: Date.now()
    });
    room.nextRoundVotes = [];
    logEvent?.("backgammon_round_end", {
      roomId: room.id,
      round: room.round,
      winType,
      points,
      winnerId: winner.userId
    });
    if (winner.score >= room.targetScore || winType === "forfeit") {
      room.phase = "finished";
      room.winnerId = winner.userId;
      room.roundOverEndsAt = 0;
      broadcast(room);
      return;
    }
    room.phase = "round_over";
    room.roundOverEndsAt = Date.now() + ROUND_OVER_REST_MS;
    broadcast(room);
    room.phaseTimer = setTimeout(() => {
      if (room.phase !== "round_over") return;
      startRoundCountdown(room, room.round + 1);
    }, ROUND_OVER_REST_MS);
    if (typeof room.phaseTimer.unref === "function") room.phaseTimer.unref();
  };
  const switchTurnTo = (room, nextSeat) => {
    clearTurnTimer(room);
    clearBotTimer(room);
    const now = Date.now();
    room.turnSeat = nextSeat;
    room.turnPhase = "roll";
    room.dice = [];
    room.remainingDice = [];
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + TURN_MS;
    armTurnTimer(room);
    broadcast(room);
    scheduleBotIfNeeded(room);
  };
  const performRollForCurrentTurn = (room) => {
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
      room.turnPhase = "blocked";
      clearTurnTimer(room);
      clearBotTimer(room);
      broadcast(room);
      room.phaseTimer = setTimeout(() => {
        if (room.phase !== "playing" || room.turnPhase !== "blocked") return;
        switchTurnTo(room, room.turnSeat === 0 ? 1 : 0);
      }, BLOCKED_AUTO_PASS_MS);
      if (typeof room.phaseTimer.unref === "function") room.phaseTimer.unref();
      return;
    }
    room.turnPhase = "move";
    armTurnTimer(room);
    broadcast(room);
    scheduleBotIfNeeded(room);
  };
  const commitTurnMove = (room, seat, steps) => {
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
        return { ok: true };
      }
    }
    switchTurnTo(room, seat === 0 ? 1 : 0);
    return { ok: true };
  };
  const resolveDoubleResponse = (room, responderSeat, accept) => {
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
        finishRound(room, winner, "double_drop", stake);
      }
      return;
    }
    room.doubleValue = Math.min(64, room.doubleValue * 2);
    room.doubleCount += 1;
    room.doubleOwnerSeat = responderSeat;
    room.doubleOfferPending = false;
    room.doubleOfferedBySeat = null;
    room.turnSeat = offererSeat;
    room.turnPhase = "roll";
    const now = Date.now();
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + TURN_MS;
    armTurnTimer(room);
    broadcast(room);
    scheduleBotIfNeeded(room);
  };
  const armTurnTimer = (room) => {
    clearTurnTimer(room);
    const delay = Math.max(1e3, room.turnDeadlineAt - Date.now() + TURN_GRACE_MS);
    const expectedTurnStart = room.turnStartedAt;
    room.turnTimer = setTimeout(() => {
      if (room.phase !== "playing" || room.turnStartedAt !== expectedTurnStart) return;
      if (room.turnPhase === "double_response" && room.doubleOfferPending && room.doubleOfferedBySeat !== null) {
        const responderSeat = room.doubleOfferedBySeat === 0 ? 1 : 0;
        resolveDoubleResponse(room, responderSeat, false);
      } else if (room.turnPhase === "roll") {
        performRollForCurrentTurn(room);
      } else if (room.turnPhase === "move") {
        const autoSteps = pickBotMove(
          { points: room.points, bar: room.bar, borneOff: room.borneOff },
          room.turnSeat,
          room.remainingDice
        );
        commitTurnMove(room, room.turnSeat, autoSteps);
      }
    }, delay);
    if (typeof room.turnTimer.unref === "function") room.turnTimer.unref();
  };
  const scheduleBotIfNeeded = (room) => {
    clearBotTimer(room);
    if (room.phase !== "playing") return;
    const cur = room.players.find((p) => p.seat === room.turnSeat);
    if (!cur || !isBgBotId(cur.userId)) return;
    if (room.turnPhase === "roll") {
      room.botTimer = setTimeout(() => {
        if (room.phase !== "playing" || room.turnSeat !== cur.seat || room.turnPhase !== "roll") return;
        performRollForCurrentTurn(room);
      }, 950);
      if (typeof room.botTimer.unref === "function") room.botTimer.unref();
    } else if (room.turnPhase === "move") {
      room.botTimer = setTimeout(() => {
        if (room.phase !== "playing" || room.turnSeat !== cur.seat || room.turnPhase !== "move") return;
        const botSteps = pickBotMove(
          { points: room.points, bar: room.bar, borneOff: room.borneOff },
          cur.seat,
          room.remainingDice
        );
        commitTurnMove(room, cur.seat, botSteps);
      }, 1350);
      if (typeof room.botTimer.unref === "function") room.botTimer.unref();
    }
  };
  const startRoundCountdown = (room, roundNum) => {
    clearAllTimers(room);
    const board = createInitialBoard();
    let d0 = rollDie();
    let d1 = rollDie();
    while (d0 === d1) {
      d0 = rollDie();
      d1 = rollDie();
    }
    const starter = d0 > d1 ? 0 : 1;
    room.phase = "countdown";
    room.round = roundNum;
    room.points = board.points;
    room.bar = board.bar;
    room.borneOff = board.borneOff;
    room.openingRoll = [d0, d1];
    room.turnSeat = starter;
    room.dice = [d0, d1];
    room.remainingDice = [d0, d1];
    room.turnPhase = "move";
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
    room.roundStartsAt = Date.now() + COUNTDOWN_MS2;
    broadcast(room);
    room.phaseTimer = setTimeout(() => {
      if (room.phase !== "countdown" || room.round !== roundNum) return;
      room.phase = "playing";
      const now = Date.now();
      room.turnStartedAt = now;
      room.turnDeadlineAt = now + TURN_MS;
      const { maxLen } = findAllMaxTurnSequences(
        { points: room.points, bar: room.bar, borneOff: room.borneOff },
        room.turnSeat,
        room.remainingDice
      );
      if (maxLen === 0) {
        room.turnPhase = "blocked";
        broadcast(room);
        room.phaseTimer = setTimeout(() => {
          if (room.phase === "playing" && room.turnPhase === "blocked") {
            switchTurnTo(room, room.turnSeat === 0 ? 1 : 0);
          }
        }, BLOCKED_AUTO_PASS_MS);
        return;
      }
      armTurnTimer(room);
      broadcast(room);
      scheduleBotIfNeeded(room);
    }, COUNTDOWN_MS2);
    if (typeof room.phaseTimer.unref === "function") room.phaseTimer.unref();
  };
  app.post("/api/backgammon/matchmake", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
    const now = Date.now();
    for (const r of rooms.values()) {
      if (r.phase === "waiting" && r.isPublic && r.players.some((p) => p.userId === acc.userId)) {
        res.json({ room: serialize(r), matched: false });
        return;
      }
    }
    for (const r of rooms.values()) {
      if (r.phase === "waiting" && r.isPublic && r.players.length === 1 && r.players[0].userId !== acc.userId) {
        r.players.push({
          userId: acc.userId,
          handle: acc.handle,
          displayName: acc.displayName || acc.handle,
          avatarUrl: acc.avatarUrl || "",
          level: acc.level || 1,
          isVip: Boolean(acc.isVip),
          seat: 1,
          score: 0,
          micOn: false,
          lastSeen: now
        });
        startRoundCountdown(r, 1);
        logEvent?.("backgammon_matched", { roomId: r.id, uid: acc.userId });
        res.json({ room: serialize(r), matched: true });
        return;
      }
    }
    const room = createRoom(acc, true);
    logEvent?.("backgammon_queue_created", { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room), matched: false });
  });
  app.post("/api/backgammon/create", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
    const room = createRoom(acc, false);
    res.json({ room: serialize(room) });
  });
  app.post("/api/backgammon/join", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
    const body = req.body || {};
    const targetId = (body.roomId ? String(body.roomId).trim() : "") || (body.inviteCode ? codeIndex.get(String(body.inviteCode).trim().toUpperCase()) || "" : "");
    const room = targetId ? rooms.get(targetId) : void 0;
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    if (room.players.some((p) => p.userId === acc.userId)) {
      res.json({ room: serialize(room) });
      return;
    }
    if (room.phase !== "waiting" || room.players.length >= 2) {
      res.status(409).json({ error: "\u0627\u06CC\u0646 \u0627\u062A\u0627\u0642 \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    room.players.push({
      userId: acc.userId,
      handle: acc.handle,
      displayName: acc.displayName || acc.handle,
      avatarUrl: acc.avatarUrl || "",
      level: acc.level || 1,
      isVip: Boolean(acc.isVip),
      seat: 1,
      score: 0,
      micOn: false,
      lastSeen: Date.now()
    });
    startRoundCountdown(room, 1);
    res.json({ room: serialize(room) });
  });
  app.post("/api/backgammon/bot", requireAuth2, (req, res) => {
    pruneRooms();
    const acc = req.authAccount;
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
      lastSeen: Date.now()
    });
    startRoundCountdown(room, 1);
    logEvent?.("backgammon_practice_bot", { roomId: room.id, uid: acc.userId });
    res.json({ room: serialize(room) });
  });
  app.get("/api/backgammon/rooms/:roomId", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    res.json({ room: serialize(room) });
  });
  app.get("/api/backgammon/rooms/:roomId/wait", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.json({ gone: true });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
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
      }
    }, 18e3);
    if (typeof timer.unref === "function") timer.unref();
    room.waiters.push({ res, timer });
    req.on("close", () => {
      clearTimeout(timer);
      const idx = room.waiters.findIndex((w) => w.res === res);
      if (idx !== -1) room.waiters.splice(idx, 1);
    });
  });
  app.post("/api/backgammon/rooms/:roomId/roll", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "playing" || room.turnSeat !== player.seat || room.turnPhase !== "roll") {
      res.status(409).json({ error: "\u0627\u0644\u0627\u0646 \u0646\u0648\u0628\u062A \u062A\u0627\u0633 \u0627\u0646\u062F\u0627\u062E\u062A\u0646 \u0646\u06CC\u0633\u062A.", room: serialize(room) });
      return;
    }
    performRollForCurrentTurn(room);
    res.json({ ok: true, room: serialize(room) });
  });
  app.post("/api/backgammon/rooms/:roomId/double", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "playing" || room.turnSeat !== player.seat || room.turnPhase !== "roll" || room.doubleOfferPending || room.doubleValue >= 64 || room.doubleOwnerSeat !== null && room.doubleOwnerSeat !== player.seat) {
      res.status(409).json({ error: "\u0627\u0644\u0627\u0646 \u0627\u0645\u06A9\u0627\u0646 \u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u062F\u0648\u0628\u0644 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F.", room: serialize(room) });
      return;
    }
    clearTurnTimer(room);
    clearBotTimer(room);
    room.doubleOfferPending = true;
    room.doubleOfferedBySeat = player.seat;
    room.turnPhase = "double_response";
    const now = Date.now();
    room.turnStartedAt = now;
    room.turnDeadlineAt = now + 25e3;
    armTurnTimer(room);
    broadcast(room);
    const bot = room.players.find((p) => isBgBotId(p.userId) && p.seat !== player.seat);
    if (bot) {
      room.botTimer = setTimeout(() => {
        if (room.phase !== "playing" || !room.doubleOfferPending || room.doubleOfferedBySeat !== player.seat) return;
        const boardState = {
          points: room.points,
          bar: room.bar,
          borneOff: room.borneOff
        };
        const botPip = computeServerPipCount(boardState, bot.seat);
        const oppPip = computeServerPipCount(boardState, player.seat);
        const shouldAccept = botPip <= oppPip + 28;
        resolveDoubleResponse(room, bot.seat, shouldAccept);
      }, 1150);
      if (typeof room.botTimer.unref === "function") room.botTimer.unref();
    }
    res.json({ ok: true, room: serialize(room) });
  });
  app.post("/api/backgammon/rooms/:roomId/double-respond", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "playing" || !room.doubleOfferPending || room.doubleOfferedBySeat === null || room.doubleOfferedBySeat === player.seat) {
      res.status(409).json({ error: "\u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u062F\u0648\u0628\u0644\u06CC \u0628\u0631\u0627\u06CC \u067E\u0627\u0633\u062E \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F.", room: serialize(room) });
      return;
    }
    const accept = Boolean((req.body || {}).accept);
    resolveDoubleResponse(room, player.seat, accept);
    res.json({ ok: true, room: serialize(room) });
  });
  app.post("/api/backgammon/rooms/:roomId/move", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "playing" || room.turnSeat !== player.seat || room.turnPhase !== "move") {
      res.status(409).json({ error: "\u0627\u0644\u0627\u0646 \u0646\u0648\u0628\u062A \u062D\u0631\u06A9\u062A \u0646\u06CC\u0633\u062A.", room: serialize(room) });
      return;
    }
    const rawSteps = Array.isArray((req.body || {}).steps) ? (req.body || {}).steps : [];
    const result = commitTurnMove(room, player.seat, rawSteps);
    if (!result.ok) {
      res.status(400).json({ error: result.error, room: serialize(room) });
      return;
    }
    res.json({ ok: true, room: serialize(room) });
  });
  app.post("/api/backgammon/rooms/:roomId/mic", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.micOn = Boolean((req.body || {}).micOn);
    player.lastSeen = Date.now();
    broadcast(room);
    res.json({ ok: true, room: serialize(room) });
  });
  app.post("/api/backgammon/rooms/:roomId/next-round", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "round_over" || room.players.length < 2) {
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
  app.post("/api/backgammon/rooms/:roomId/rematch", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (room.phase !== "finished" || room.players.length < 2) {
      res.status(409).json({ error: "\u0628\u0627\u0632\u06CC \u0645\u062C\u062F\u062F \u0645\u0645\u06A9\u0646 \u0646\u06CC\u0633\u062A." });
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
  app.post("/api/backgammon/rooms/:roomId/invite", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u0628\u0627\u0632\u06CC \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const body = req.body || {};
    const target = (body.userId ? findAccountById(String(body.userId)) : null) || (body.handle ? findAccountByHandle(String(body.handle)) : null);
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    if (target.userId === acc.userId) {
      res.status(400).json({ error: "\u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u062F\u0639\u0648\u062A \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (!canInvite(target.userId, acc.userId)) {
      res.status(403).json({ error: "\u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0627\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631 \u0627\u062C\u0627\u0632\u0647 \u062F\u0639\u0648\u062A \u0646\u0645\u06CC\u200C\u062F\u0647\u062F." });
      return;
    }
    const notified = canNotify(target.userId, acc.userId);
    if (notified) {
      pushNotification(target.userId, {
        type: "TABLE_INVITE",
        fromUserId: acc.userId,
        fromName: acc.displayName || acc.handle,
        roomId: `backgammon:${room.id}`,
        roomTitle: "\u062A\u062E\u062A\u0647 \u0646\u0631\u062F \u0622\u0646\u0644\u0627\u06CC\u0646",
        message: `${acc.displayName || acc.handle} \u0634\u0645\u0627 \u0631\u0627 \u0628\u0647 \u06CC\u06A9 \u0645\u0633\u0627\u0628\u0642\u0647 \u062A\u062E\u062A\u0647 \u0646\u0631\u062F \u062F\u0639\u0648\u062A \u06A9\u0631\u062F! (\u06A9\u062F: ${room.inviteCode})`
      });
    }
    res.json({ ok: true, notified, target: { userId: target.userId, handle: target.handle } });
  });
  app.post("/api/backgammon/rooms/:roomId/leave", requireAuth2, (req, res) => {
    const room = rooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    const acc = req.authAccount;
    const idx = room.players.findIndex((p) => p.userId === acc.userId);
    if (idx === -1) {
      res.json({ ok: true });
      return;
    }
    if (room.phase === "waiting" || room.players.length < 2) {
      clearAllTimers(room);
      codeIndex.delete(room.inviteCode);
      rooms.delete(room.id);
      closeMiniGameRoom("backgammon", room.id);
      res.json({ ok: true });
      return;
    }
    if (room.phase === "countdown" || room.phase === "playing" || room.phase === "round_over") {
      const winner = room.players.find((p) => p.userId !== acc.userId);
      if (winner) {
        room.forfeitById = acc.userId;
        finishRound(room, winner, "forfeit", 1);
      }
    }
    res.json({ ok: true });
  });
}

// server/khayyamRubaiyat.ts
var KHAYYAM_RUBAIYAT = [
  {
    id: 1,
    fitzNumber: 1,
    fa: [
      "\u062E\u0648\u0631\u0634\u06CC\u062F \u06A9\u0645\u0646\u062F\u0650 \u0635\u0628\u062D \u0628\u0631 \u0628\u0627\u0645 \u0627\u0641\u06A9\u0646\u062F",
      "\u06A9\u06CC\u062E\u0633\u0631\u0648\u0650 \u0631\u0648\u0632\u060C \u0628\u0627\u062F\u0647 \u062F\u0631 \u062C\u0627\u0645 \u0627\u0641\u06A9\u0646\u062F",
      "\u0645\u06CC \u062E\u0648\u0631 \u06A9\u0647 \u0645\u0646\u0627\u062F\u06CC\u0650 \u0633\u062D\u0631\u06AF\u0647 \u062E\u06CC\u0632\u0627\u0646",
      "\u0622\u0648\u0627\u0632\u0647\u0654 \u0627\u0634\u0631\u0628\u0648\u0627 \u062F\u0631 \u0627\u06CC\u0627\u0645 \u0627\u0641\u06A9\u0646\u062F"
    ],
    en: [
      "Awake! for Morning in the Bowl of Night",
      "Has flung the Stone that puts the Stars to Flight:",
      "And Lo! the Hunter of the East has caught",
      "The Sult\xE1n's Turret in a Noose of Light."
    ],
    ar: [
      "\u0644\u0627\u062D\u064E \u0627\u0644\u0635\u0651\u064E\u0628\u0627\u062D\u064F \u0641\u064E\u062D\u064F\u0644\u0651\u064E \u0642\u064E\u064A\u062F\u064E \u0646\u064F\u062C\u0648\u0645\u0650\u0646\u0627",
      "\u0648\u064E\u0631\u064E\u0645\u0649\u0670 \u0628\u0650\u062D\u064E\u062C\u0631\u0650 \u0627\u0644\u0646\u0651\u0648\u0631\u0650 \u0643\u064E\u0623\u0633\u064E \u0647\u064F\u0645\u0648\u0645\u0650\u0646\u0627",
      "\u0635\u064E\u064A\u0651\u0627\u062F\u064F \u0634\u064E\u0631\u0642\u064D \u0635\u0627\u062F\u064E \u0628\u0650\u0627\u0644\u0634\u0651\u064E\u0645\u0633\u0650 \u0627\u0644\u0630\u0651\u064F\u0631\u0649\u0670",
      "\u0641\u064E\u0627\u0646\u0647\u064E\u0636\u0652 \u0648\u064E\u062F\u064E\u0639\u0652 \u0637\u064E\u064A\u0641\u064E \u0627\u0644\u0643\u064E\u0631\u0649\u0670 \u0644\u0650\u062E\u064F\u0635\u0648\u0645\u0650\u0646\u0627"
    ]
  },
  {
    id: 2,
    fitzNumber: 2,
    fa: [
      "\u0622\u0645\u062F \u0633\u062D\u0631 \u0646\u062F\u0627 \u0632 \u0645\u06CC\u062E\u0627\u0646\u0647\u0654 \u0645\u0627",
      "\u06A9\u0627\u06CC \u0631\u0646\u062F\u0650 \u062E\u0631\u0627\u0628\u0627\u062A\u06CC\u0650 \u062F\u06CC\u0648\u0627\u0646\u0647\u0654 \u0645\u0627",
      "\u0628\u0631\u062E\u06CC\u0632 \u06A9\u0647 \u067E\u064F\u0631 \u06A9\u0646\u06CC\u0645 \u067E\u06CC\u0645\u0627\u0646\u0647 \u0632 \u0645\u06CC",
      "\u0632\u0627\u0646 \u067E\u06CC\u0634 \u06A9\u0647 \u067E\u064F\u0631 \u06A9\u0646\u0646\u062F \u067E\u06CC\u0645\u0627\u0646\u0647\u0654 \u0645\u0627"
    ],
    en: [
      "Dreaming when Dawn's Left Hand was in the Sky",
      "I heard a Voice within the Tavern cry,",
      '"Awake, my Little ones, and fill the Cup',
      `Before Life's Liquor in its Cup be dry."`
    ],
    ar: [
      "\u0646\u0627\u062F\u0649\u0670 \u0628\u0650\u0646\u0627 \u0635\u064E\u0648\u062A\u064C \u0642\u064F\u0628\u064E\u064A\u0644\u064E \u0627\u0644\u0635\u0651\u064F\u0628\u062D\u0650 \u0644\u0627\u062D\u0652",
      "\u0641\u064A \u062D\u0627\u0646\u064E\u0629\u0650 \u0627\u0644\u0639\u064F\u0634\u0651\u0627\u0642\u0650 \u0641\u064A \u0648\u064E\u0642\u062A\u0650 \u0627\u0644\u0631\u0651\u064E\u0648\u0627\u062D\u0652",
      "\u0642\u064F\u0645\u0652 \u0646\u064E\u0645\u0644\u064E\u0623\u064F \u0627\u0644\u0623\u064E\u0642\u062F\u0627\u062D\u064E \u0645\u0650\u0646 \u062E\u064E\u0645\u0631\u0650 \u0627\u0644\u0645\u064F\u0646\u0649\u0670",
      "\u0642\u064E\u0628\u0644\u064E \u062C\u064E\u0641\u0627\u0641\u0650 \u0627\u0644\u0639\u064F\u0645\u0631\u0650 \u0641\u064A \u0643\u064E\u0623\u0633\u0650 \u0627\u0644\u0631\u0651\u0650\u064A\u0627\u062D\u0652"
    ]
  },
  {
    id: 3,
    fitzNumber: 7,
    fa: [
      "\u0627\u06CC\u0646 \u0642\u0627\u0641\u0644\u0647\u0654 \u0639\u064F\u0645\u0631 \u0639\u062C\u0628 \u0645\u06CC\u200C\u06AF\u0630\u0631\u062F",
      "\u062F\u0631\u06CC\u0627\u0628 \u062F\u0645\u06CC \u06A9\u0647 \u0628\u0627 \u0637\u0631\u0628 \u0645\u06CC\u200C\u06AF\u0630\u0631\u062F",
      "\u0633\u0627\u0642\u06CC \u063A\u0645\u0650 \u0641\u0631\u062F\u0627\u06CC \u062D\u0631\u06CC\u0641\u0627\u0646 \u0686\u0647 \u062E\u0648\u0631\u06CC",
      "\u067E\u06CC\u0634 \u0622\u0631 \u067E\u06CC\u0627\u0644\u0647 \u0631\u0627 \u06A9\u0647 \u0634\u0628 \u0645\u06CC\u200C\u06AF\u0630\u0631\u062F"
    ],
    en: [
      "Come, fill the Cup, and in the fire of Spring",
      "The Winter Garment of Repentance fling:",
      "The Bird of Time has but a little way",
      "To fly\u2014and Lo! the Bird is on the Wing."
    ],
    ar: [
      "\u0645\u064E\u0631\u0651\u064E\u062A\u0652 \u0642\u064E\u0648\u0627\u0641\u0650\u0644\u064F \u0639\u064F\u0645\u0631\u0650\u0646\u0627 \u0645\u064E\u0631\u0651\u064E \u0627\u0644\u0633\u0651\u064E\u062D\u0627\u0628\u0652",
      "\u0641\u064E\u0627\u063A\u0646\u064E\u0645\u0652 \u0633\u064F\u0648\u064E\u064A\u0652\u0639\u0627\u062A\u0650 \u0627\u0644\u0647\u064E\u0646\u0627 \u0642\u064E\u0628\u0644\u064E \u0627\u0644\u0630\u0651\u064E\u0647\u0627\u0628\u0652",
      "\u0644\u0627 \u062A\u064E\u062D\u0632\u064E\u0646\u064E\u0646\u0652 \u0644\u0650\u063A\u064E\u062F\u064D \u0648\u064E\u0647\u0627\u062A\u0650 \u0627\u0644\u0643\u064E\u0623\u0633\u064E \u0644\u0650\u064A",
      "\u0641\u064E\u0627\u0644\u0644\u0651\u064E\u064A\u0644\u064F \u064A\u064E\u0645\u0636\u064A \u0648\u064E\u0627\u0644\u0634\u0651\u064E\u0628\u0627\u0628\u064F \u0625\u0650\u0644\u0649\u0670 \u063A\u0650\u064A\u0627\u0628\u0652"
    ]
  },
  {
    id: 4,
    fitzNumber: 12,
    fa: [
      "\u062A\u064F\u0646\u06AF\u0650 \u0645\u06CC\u0650 \u0644\u0639\u0644 \u0648 \u0646\u0627\u0646\u0650 \u06AF\u0646\u062F\u0645 \u062A\u0627 \u0647\u0633\u062A",
      "\u0634\u0639\u0631\u0650 \u062E\u0648\u0634 \u0648 \u062F\u0644\u0628\u0631\u0650 \u0633\u0645\u0646\u200C\u0628\u0631 \u062A\u0627 \u0647\u0633\u062A",
      "\u0628\u0627 \u06CC\u0627\u0631 \u0646\u0634\u0633\u062A\u0647 \u062F\u0631 \u0645\u06CC\u0627\u0646\u0650 \u0633\u0628\u0632\u0647",
      "\u062E\u0648\u0634\u200C\u062A\u0631 \u0632 \u0628\u0647\u0634\u062A \u0648 \u0645\u064F\u0644\u06A9\u0650 \u0634\u0627\u0647\u0627\u0646 \u062A\u0627 \u0647\u0633\u062A"
    ],
    en: [
      "Here with a Loaf of Bread beneath the Bough,",
      "A Flask of Wine, a Book of Verse\u2014and Thou",
      "Beside me singing in the Wilderness\u2014",
      "And Wilderness is Paradise enow."
    ],
    ar: [
      "\u0631\u064E\u063A\u064A\u0641\u064F \u062E\u064F\u0628\u0632\u064D \u0648\u064E\u0627\u0644\u0643\u0650\u062A\u0627\u0628\u064F \u0648\u064E\u0635\u064E\u0627\u062D\u0650\u0628\u064A",
      "\u0641\u064A \u0631\u064E\u0648\u0636\u064E\u0629\u064D \u062E\u064E\u0636\u0631\u0627\u0621\u064E \u062A\u064E\u062D\u062A\u064E \u0643\u064E\u0648\u0627\u0643\u0650\u0628\u064A",
      "\u062A\u064E\u0634\u062F\u0648 \u0628\u0650\u0642\u064F\u0631\u0628\u064A \u0648\u064E\u0627\u0644\u0637\u0651\u064E\u0628\u064A\u0639\u0629\u064F \u062C\u064E\u0646\u0651\u064E\u0629\u064C",
      "\u062A\u064F\u063A\u0646\u064A \u0639\u064E\u0646\u0650 \u0627\u0644\u062F\u0651\u064F\u0646\u064A\u0627 \u0648\u064E\u0645\u064F\u0644\u0643\u0650 \u0627\u0644\u0645\u064E\u0648\u0627\u0643\u0650\u0628\u0650"
    ]
  },
  {
    id: 5,
    fitzNumber: 13,
    fa: [
      "\u06AF\u0648\u06CC\u0646\u062F \u06A9\u0633\u0627\u0646 \u0628\u0647\u0634\u062A \u0628\u0627 \u062D\u0648\u0631 \u062E\u0648\u0634 \u0627\u0633\u062A",
      "\u0645\u0646 \u0645\u06CC\u200C\u06AF\u0648\u06CC\u0645 \u06A9\u0647 \u0622\u0628\u0650 \u0627\u0646\u06AF\u0648\u0631 \u062E\u0648\u0634 \u0627\u0633\u062A",
      "\u0627\u06CC\u0646 \u0646\u0642\u062F \u0628\u06AF\u06CC\u0631 \u0648 \u062F\u0633\u062A \u0627\u0632 \u0622\u0646 \u0646\u0633\u06CC\u0647 \u0628\u062F\u0627\u0631",
      "\u06A9\u0622\u0648\u0627\u0632\u0650 \u062F\u064F\u0647\u064F\u0644 \u0634\u0646\u06CC\u062F\u0646 \u0627\u0632 \u062F\u0648\u0631 \u062E\u0648\u0634 \u0627\u0633\u062A"
    ],
    en: [
      "Some for the Glories of This World; and some",
      "Sigh for the Prophet's Paradise to come;",
      "Ah, take the Cash, and let the Credit go,",
      "Nor heed the rumble of a distant Drum!"
    ],
    ar: [
      "\u0642\u0627\u0644\u0648\u0627 \u0627\u0644\u0646\u0651\u064E\u0639\u064A\u0645\u064F \u063A\u064E\u062F\u0627\u064B \u0648\u064E\u062C\u064E\u0646\u0651\u0627\u062A\u064F \u0627\u0644\u0639\u064F\u0644\u0649\u0670",
      "\u0648\u064E\u0644\u064E\u0646\u0627 \u0628\u0650\u0630\u0627\u0643\u064E \u0627\u0644\u0648\u064E\u0639\u062F\u0650 \u0645\u0627 \u0646\u064E\u0631\u062C\u0648 \u0628\u0650\u0644\u0627",
      "\u062E\u064F\u0630\u0652 \u062D\u0627\u0636\u0650\u0631\u064E \u0627\u0644\u0644\u0651\u0630\u0651\u0627\u062A\u0650 \u0648\u064E\u0627\u062A\u0631\u064F\u0643\u0652 \u063A\u0627\u0626\u0650\u0628\u0627\u064B",
      "\u0641\u064E\u0627\u0644\u0637\u0651\u064E\u0628\u0644\u064F \u064A\u064E\u062D\u0644\u0648 \u0635\u064E\u0648\u062A\u064F\u0647\u064F \u0645\u064F\u062A\u064E\u0628\u0627\u0639\u0650\u062F\u0627"
    ]
  },
  {
    id: 6,
    fitzNumber: 18,
    fa: [
      "\u0622\u0646 \u0642\u0635\u0631 \u06A9\u0647 \u0628\u0647\u0631\u0627\u0645 \u062F\u0631 \u0627\u0648 \u062C\u0627\u0645 \u06AF\u0631\u0641\u062A",
      "\u0622\u0647\u0648 \u0628\u0686\u0647 \u06A9\u0631\u062F \u0648 \u0631\u0648\u0628\u064E\u0647 \u0622\u0631\u0627\u0645 \u06AF\u0631\u0641\u062A",
      "\u0628\u0647\u0631\u0627\u0645 \u06A9\u0647 \u06AF\u0648\u0631 \u0645\u06CC\u200C\u06AF\u0631\u0641\u062A\u06CC \u0647\u0645\u0647 \u0639\u064F\u0645\u0631",
      "\u062F\u06CC\u062F\u06CC \u06A9\u0647 \u0686\u06AF\u0648\u0646\u0647 \u06AF\u0648\u0631 \u0628\u0647\u0631\u0627\u0645 \u06AF\u0631\u0641\u062A"
    ],
    en: [
      "They say the Lion and the Lizard keep",
      "The Courts where Jamshyd gloried and drank deep:",
      "And Bahr\xE1m, that great Hunter\u2014the Wild Ass",
      "Stamps o'er his Head, and he lies fast asleep."
    ],
    ar: [
      "\u0630\u0627\u0643\u064E \u0627\u0644\u0642\u064F\u0635\u0648\u0631\u064F \u0645\u064E\u0631\u0627\u062A\u0650\u0639\u064F \u0627\u0644\u063A\u0650\u0632\u0644\u0627\u0646\u0650",
      "\u0648\u064E\u0627\u0644\u0644\u0651\u064E\u064A\u062B\u064F \u064A\u064E\u0623\u0648\u064A \u0645\u064E\u062C\u0644\u0650\u0633\u064E \u0627\u0644\u0633\u0651\u064F\u0644\u0637\u0627\u0646\u0650",
      "\u0628\u064E\u0647\u0631\u0627\u0645\u064F \u064A\u064E\u0635\u0637\u0627\u062F\u064F \u0627\u0644\u0648\u064F\u062D\u0648\u0634\u064E \u0648\u064E\u064A\u064E\u0648\u0645\u064E\u0647\u0627",
      "\u0635\u0627\u062F\u064E\u062A\u0652\u0647\u064F \u0643\u064E\u0641\u0651\u064F \u0627\u0644\u0645\u064E\u0648\u062A\u0650 \u0641\u064A \u0627\u0644\u0646\u0651\u0650\u0633\u064A\u0627\u0646\u0650"
    ]
  },
  {
    id: 7,
    fitzNumber: 19,
    fa: [
      "\u067E\u06CC\u0634 \u0627\u0632 \u0645\u0646 \u0648 \u062A\u0648 \u0644\u06CC\u0644 \u0648 \u0646\u0647\u0627\u0631\u06CC \u0628\u0648\u062F\u0647 \u0627\u0633\u062A",
      "\u06AF\u0631\u062F\u0646\u062F\u0647 \u0641\u0644\u06A9 \u0646\u06CC\u0632 \u0628\u0647 \u06A9\u0627\u0631\u06CC \u0628\u0648\u062F\u0647 \u0627\u0633\u062A",
      "\u0632\u0646\u0647\u0627\u0631 \u0642\u062F\u0645 \u0628\u0647 \u062E\u0627\u06A9 \u0622\u0647\u0633\u062A\u0647 \u0646\u0647\u06CC",
      "\u06A9\u0627\u0646 \u0645\u0631\u062F\u0645\u06A9\u0650 \u0686\u0634\u0645\u0650 \u0646\u06AF\u0627\u0631\u06CC \u0628\u0648\u062F\u0647 \u0627\u0633\u062A"
    ],
    en: [
      "I sometimes think that never blows so red",
      "The Rose as where some buried Caesar bled;",
      "That every Hyacinth the Garden wears",
      "Dropt in its Lap from some once lovely Head."
    ],
    ar: [
      "\u0643\u064E\u0645\u0652 \u0634\u064E\u0631\u0642\u064E\u062A\u0650 \u0627\u0644\u0634\u0651\u064E\u0645\u0633\u064F \u0642\u064E\u0628\u0644\u064E \u0648\u064F\u062C\u0648\u062F\u0650\u0646\u0627",
      "\u0648\u064E\u0627\u0644\u0641\u064F\u0644\u0643\u064F \u062F\u0627\u0631\u064E\u062A\u0652 \u0641\u064A \u0627\u0644\u0633\u0651\u064E\u0645\u0627 \u0644\u0650\u062C\u064F\u062F\u0648\u062F\u0650\u0646\u0627",
      "\u0641\u064E\u0627\u0645\u0634\u0650 \u0627\u0644\u0647\u064F\u0648\u064E\u064A\u0646\u0649\u0670 \u0641\u064E\u0648\u0642\u064E \u0647\u0630\u0627 \u0627\u0644\u062B\u0651\u064E\u0631\u0649\u0670",
      "\u0642\u064E\u062F\u0652 \u0643\u0627\u0646\u064E \u0637\u064E\u0631\u0641\u064E \u0645\u064E\u0644\u064A\u062D\u064E\u0629\u064D \u0628\u0650\u0639\u064F\u0647\u0648\u062F\u0650\u0646\u0627"
    ]
  },
  {
    id: 8,
    fitzNumber: 20,
    fa: [
      "\u0647\u0631 \u0633\u0628\u0632\u0647 \u06A9\u0647 \u0628\u0631 \u06A9\u0646\u0627\u0631\u0650 \u062C\u0648\u06CC\u06CC \u0631\u0633\u062A\u0647 \u0627\u0633\u062A",
      "\u06AF\u0648\u06CC\u06CC \u0632 \u0644\u0628\u0650 \u0641\u0631\u0634\u062A\u0647\u200C\u062E\u0648\u06CC\u06CC \u0631\u0633\u062A\u0647 \u0627\u0633\u062A",
      "\u067E\u0627 \u0628\u0631 \u0633\u0631\u0650 \u0633\u0628\u0632\u0647 \u062A\u0627 \u0628\u0647 \u062E\u0648\u0627\u0631\u06CC \u0646\u0646\u0647\u06CC",
      "\u06A9\u0627\u0646 \u0633\u0628\u0632\u0647 \u0632 \u062E\u0627\u06A9\u0650 \u0644\u0627\u0644\u0647\u200C\u0631\u0648\u06CC\u06CC \u0631\u0633\u062A\u0647 \u0627\u0633\u062A"
    ],
    en: [
      "And this delightful Herb whose tender Green",
      "Fledges the River's Lip on which we lean\u2014",
      "Ah, lean upon it lightly! for who knows",
      "From what once lovely Lip it springs unseen!"
    ],
    ar: [
      "\u0647\u0630\u0627 \u0627\u0644\u0646\u0651\u064E\u0628\u0627\u062A\u064F \u0639\u064E\u0644\u0649\u0670 \u0636\u0650\u0641\u0627\u0641\u0650 \u0627\u0644\u062C\u064E\u062F\u0648\u064E\u0644\u0650",
      "\u064A\u064E\u0632\u0647\u0648 \u0643\u064E\u062B\u064E\u063A\u0631\u0650 \u0627\u0644\u062D\u064F\u0633\u0646\u0650 \u0644\u064E\u0645 \u064A\u064E\u062A\u064E\u0628\u064E\u062F\u0651\u064E\u0644\u0650",
      "\u0641\u064E\u0627\u0631\u0652\u0641\u064F\u0642\u0652 \u0628\u0650\u0648\u064E\u0637\u0626\u0650\u0643\u064E \u0641\u064E\u0648\u0642\u064E\u0647\u064F \u0641\u064E\u0644\u064E\u0631\u064F\u0628\u0651\u064E\u0645\u0627",
      "\u0646\u064E\u0628\u064E\u062A\u064E \u0627\u0644\u0631\u0651\u064E\u0628\u064A\u0639\u064F \u0639\u064E\u0644\u0649\u0670 \u062E\u064F\u062F\u0648\u062F\u0650 \u0627\u0644\u0623\u064E\u062C\u0645\u064E\u0644\u0650"
    ]
  },
  {
    id: 9,
    fitzNumber: 23,
    fa: [
      "\u0622\u0646\u0647\u0627 \u06A9\u0647 \u06A9\u0647\u0646 \u0634\u062F\u0646\u062F \u0648 \u0627\u06CC\u0646\u0647\u0627 \u06A9\u0647 \u0646\u0648\u0646\u062F",
      "\u0647\u0631 \u06A9\u0633 \u0628\u0647 \u0645\u0631\u0627\u062F\u0650 \u062E\u0648\u06CC\u0634 \u06CC\u06A9 \u062A\u06A9 \u0628\u062F\u0648\u0646\u062F",
      "\u0627\u06CC\u0646 \u06A9\u0647\u0646\u0647 \u062C\u0647\u0627\u0646 \u0628\u0647 \u06A9\u0633 \u0646\u0645\u0627\u0646\u062F \u0628\u0627\u0642\u06CC",
      "\u0631\u0641\u062A\u0646\u062F \u0648 \u0631\u0648\u06CC\u0645\u060C \u062F\u06CC\u06AF\u0631 \u0622\u06CC\u0646\u062F \u0648 \u0631\u0648\u0646\u062F"
    ],
    en: [
      "And we, that now make merry in the Room",
      "They left, and Summer dresses in new bloom,",
      "Ourselves must we beneath the Couch of Earth",
      "Descend\u2014ourselves to make a Couch\u2014for whom?"
    ],
    ar: [
      "\u0627\u0644\u0623\u064E\u0648\u0651\u064E\u0644\u0648\u0646\u064E \u0645\u064E\u0636\u064E\u0648\u0627 \u0648\u064E\u0646\u064E\u062D\u0646\u064F \u062E\u0650\u0644\u0627\u0644\u064F\u0647\u064F\u0645\u0652",
      "\u0633\u064E\u0639\u064A\u0627\u064B \u0646\u064E\u0633\u064A\u0631\u064F \u0648\u064E\u0645\u0627 \u064A\u064E\u062F\u0648\u0645\u064F \u0645\u064E\u0642\u0627\u0645\u064F\u0647\u064F\u0645\u0652",
      "\u0647\u0630\u064A \u0627\u0644\u062F\u0651\u064F\u0646\u0627 \u0644\u0627 \u062A\u064E\u0633\u062A\u064E\u0642\u0650\u0631\u0651\u064F \u0644\u0650\u0648\u0627\u062D\u0650\u062F\u064D",
      "\u0646\u064E\u0645\u0636\u064A \u0648\u064E\u064A\u064E\u0623\u062A\u064A \u0628\u064E\u0639\u062F\u064E\u0646\u0627 \u0623\u064E\u062C\u064A\u0627\u0644\u064F\u0647\u064F\u0645\u0652"
    ]
  },
  {
    id: 10,
    fitzNumber: 24,
    fa: [
      "\u06CC\u06A9 \u0644\u062D\u0638\u0647 \u0648 \u06CC\u06A9 \u0646\u0641\u0633 \u063A\u0646\u06CC\u0645\u062A \u0628\u0634\u0645\u0627\u0631",
      "\u06A9\u06CC\u0646 \u0641\u0631\u0635\u062A\u0650 \u0639\u0645\u0631 \u0631\u0627 \u0646\u0628\u0627\u0634\u062F \u062A\u06A9\u0631\u0627\u0631",
      "\u0627\u0645\u0631\u0648\u0632 \u06A9\u0647 \u0646\u0648\u0628\u062A\u0650 \u062C\u0648\u0627\u0646\u06CC \u0627\u0633\u062A \u0628\u062E\u0648\u0634",
      "\u0686\u0648\u0646 \u0639\u0645\u0631 \u06AF\u0630\u0634\u062A\u060C \u06A9\u0633 \u0646\u06AF\u0631\u062F\u062F \u0628\u06CC\u062F\u0627\u0631"
    ],
    en: [
      "Ah, make the most of what we yet may spend,",
      "Before we too into the Dust descend;",
      "Dust into Dust, and under Dust, to lie,",
      "Sans Wine, sans Song, sans Singer, and\u2014sans End!"
    ],
    ar: [
      "\u0641\u064E\u0627\u063A\u0646\u064E\u0645\u0652 \u0645\u0650\u0646\u064E \u0627\u0644\u0623\u064E\u064A\u0651\u0627\u0645\u0650 \u0643\u064F\u0644\u0651\u064E \u062F\u064E\u0642\u064A\u0642\u064E\u0629\u064D",
      "\u0641\u064E\u0627\u0644\u0639\u064F\u0645\u0631\u064F \u064A\u064E\u0645\u0636\u064A \u0644\u0627 \u064A\u064E\u0639\u0648\u062F\u064F \u062D\u064E\u0642\u064A\u0642\u064E\u0629\u064B",
      "\u0639\u0650\u0634\u0652 \u0641\u064A \u0631\u064E\u0628\u064A\u0639\u0650 \u0627\u0644\u0635\u0651\u0650\u0628\u0627 \u0648\u064E\u0627\u0634\u0631\u064E\u0628\u0652 \u0647\u064E\u0646\u0627",
      "\u0642\u064E\u0628\u0644\u064E \u0627\u0644\u0631\u0651\u064E\u062D\u064A\u0644\u0650 \u0625\u0650\u0644\u0649\u0670 \u0627\u0644\u062A\u0651\u064F\u0631\u0627\u0628\u0650 \u0637\u064E\u0631\u064A\u0642\u064E\u0629\u064B"
    ]
  },
  {
    id: 11,
    fitzNumber: 26,
    fa: [
      "\u0622\u0646\u0627\u0646 \u06A9\u0647 \u0645\u062D\u06CC\u0637\u0650 \u0641\u0636\u0644 \u0648 \u0622\u062F\u0627\u0628 \u0634\u062F\u0646\u062F",
      "\u062F\u0631 \u062C\u0645\u0639\u0650 \u06A9\u0645\u0627\u0644\u060C \u0634\u0645\u0639\u0650 \u0627\u0635\u062D\u0627\u0628 \u0634\u062F\u0646\u062F",
      "\u0631\u0647 \u0632\u06CC\u0646 \u0634\u0628\u0650 \u062A\u0627\u0631\u06CC\u06A9 \u0646\u0628\u0631\u062F\u0646\u062F \u0628\u0631\u0648\u0646",
      "\u06AF\u0641\u062A\u0646\u062F \u0641\u0633\u0627\u0646\u0647\u200C\u0627\u06CC \u0648 \u062F\u0631 \u062E\u0648\u0627\u0628 \u0634\u062F\u0646\u062F"
    ],
    en: [
      "Why, all the Saints and Sages who discuss'd",
      "Of the Two Worlds so learnedly are thrust",
      "Like foolish Prophets forth; their Words to Scorn",
      "Are scatter'd, and their Mouths are stopt with Dust."
    ],
    ar: [
      "\u0623\u064E\u0647\u0644\u064F \u0627\u0644\u0646\u0651\u064F\u0647\u0649\u0670 \u0648\u064E\u0627\u0644\u0639\u0650\u0644\u0645\u0650 \u0641\u064A \u0623\u064E\u0633\u0645\u0649\u0670 \u0631\u064F\u062A\u064E\u0628\u0652",
      "\u0643\u0627\u0646\u0648\u0627 \u0634\u064F\u0645\u0648\u0639\u064E \u0627\u0644\u0631\u0651\u064E\u0643\u0628\u0650 \u0641\u064A \u062F\u064E\u064A\u062C\u0649 \u0627\u0644\u0643\u064F\u0631\u064E\u0628\u0652",
      "\u0645\u0627 \u0623\u064E\u062F\u0631\u064E\u0643\u0648\u0627 \u0633\u0650\u0631\u0651\u064E \u0627\u0644\u0638\u0651\u064E\u0644\u0627\u0645\u0650 \u0648\u064E\u0625\u0650\u0646\u0651\u064E\u0645\u0627",
      "\u0642\u064E\u0635\u0651\u0648\u0627 \u062D\u0650\u0643\u0627\u064A\u0627\u062A\u064D \u0648\u064E\u0646\u0627\u0645\u0648\u0627 \u0641\u064A \u0627\u0644\u062A\u0651\u064F\u0631\u064E\u0628\u0652"
    ]
  },
  {
    id: 12,
    fitzNumber: 27,
    fa: [
      "\u0647\u0631 \u0686\u0646\u062F \u0628\u0647 \u0639\u0644\u0645\u0650 \u062E\u0648\u062F \u0634\u062F\u0645 \u063A\u0648\u0637\u0647\u200C\u0648\u0631\u0627\u0646",
      "\u062F\u0631 \u0645\u062F\u0631\u0633\u0647 \u0648 \u0635\u0648\u0645\u0639\u0647 \u0648 \u067E\u06CC\u0634\u0650 \u0633\u0631\u0627\u0646",
      "\u0627\u0632 \u0647\u0631 \u062F\u0631\u0650 \u0628\u062D\u062B \u0648 \u0639\u0644\u0645 \u0622\u0645\u062F \u0628\u06CC\u0631\u0648\u0646",
      "\u0646\u0627\u062F\u0627\u0646 \u062A\u0631 \u0627\u0632 \u0627\u0648\u0644 \u0634\u062F\u0645 \u0627\u0632 \u0633\u0631\u06AF\u0634\u062A\u0627\u0646"
    ],
    en: [
      "Myself when young did eagerly frequent",
      "Doctor and Saint, and heard great argument",
      "About it and about: but evermore",
      "Came out by the same Door as in I went."
    ],
    ar: [
      "\u062C\u0627\u0644\u064E\u0633\u062A\u064F \u0641\u064A \u0635\u0650\u063A\u064E\u0631\u064A \u0630\u064E\u0648\u064A \u0627\u0644\u0639\u0650\u0631\u0641\u0627\u0646\u0650",
      "\u0648\u064E\u0633\u064E\u0645\u0650\u0639\u062A\u064F \u0623\u064E\u0628\u062D\u0627\u062B\u0627\u064B \u0639\u064E\u0646\u0650 \u0627\u0644\u0623\u064E\u0643\u0648\u0627\u0646\u0650",
      "\u0644\u064E\u0643\u0650\u0646\u0651\u064E\u0646\u064A \u0628\u0650\u0627\u0644\u062D\u064E\u064A\u0631\u064E\u0629\u0650 \u0627\u0644\u0623\u064F\u0648\u0644\u0649\u0670 \u0631\u064E\u062C\u064E\u0639\u062A\u064F",
      "\u0643\u064E\u0623\u064E\u0646\u0651\u064E\u0646\u064A \u0645\u0627 \u0632\u064F\u0631\u062A\u064F \u063A\u064E\u064A\u0631\u064E \u0645\u064E\u0643\u0627\u0646\u064A"
    ]
  },
  {
    id: 13,
    fitzNumber: 29,
    fa: [
      "\u0627\u0632 \u0622\u0645\u062F\u0646\u0645 \u0646\u0628\u0648\u062F \u06AF\u0631\u062F\u0648\u0646 \u0631\u0627 \u0633\u0648\u062F",
      "\u0648\u0632 \u0631\u0641\u062A\u0646\u0650 \u0645\u0646 \u062C\u0644\u0627\u0644 \u0648 \u062C\u0627\u0647\u0634 \u0646\u0641\u0632\u0648\u062F",
      "\u0648\u0632 \u0647\u06CC\u0686 \u06A9\u0633\u06CC \u0646\u06CC\u0632 \u062F\u0648 \u06AF\u0648\u0634\u0645 \u0646\u0634\u0646\u0648\u062F",
      "\u06A9\u0627\u06CC\u0646 \u0622\u0645\u062F\u0646 \u0648 \u0631\u0641\u062A\u0646\u0645 \u0627\u0632 \u0628\u0647\u0631 \u0686\u0647 \u0628\u0648\u062F"
    ],
    en: [
      "Into this Universe, and Why not knowing",
      "Nor Whence, like Water willy-nilly flowing;",
      "And out of it, as Wind along the Waste,",
      "I know not Whither, willy-nilly blowing."
    ],
    ar: [
      "\u0644\u064E\u0645 \u064A\u064E\u062C\u0646\u0650 \u0647\u064E\u0630\u0627 \u0627\u0644\u0643\u064E\u0648\u0646\u064F \u0645\u0650\u0646 \u0625\u0650\u0642\u0628\u0627\u0644\u064A",
      "\u0646\u064E\u0641\u0639\u0627\u064B \u0648\u064E\u0644\u0627 \u0632\u0627\u062F\u064E \u0627\u0644\u0631\u0651\u064E\u062D\u064A\u0644\u064F \u062C\u064E\u0644\u0627\u0644\u064A",
      "\u0644\u0627 \u0623\u064E\u062D\u062F\u064E \u064A\u064E\u062F\u0631\u064A \u0645\u0627 \u0645\u064E\u062C\u0650\u064A\u0626\u064A \u0648\u064E\u0627\u0644\u0646\u0651\u064E\u0648\u0649\u0670",
      "\u0643\u064E\u0627\u0644\u0645\u0627\u0621\u0650 \u0623\u064E\u062C\u0631\u064A \u0623\u0648 \u0643\u064E\u0631\u064A\u062D\u0650 \u0631\u0650\u0645\u0627\u0644\u0650"
    ]
  },
  {
    id: 14,
    fitzNumber: 32,
    fa: [
      "\u062F\u0631 \u067E\u0631\u062F\u0647\u0654 \u0627\u0633\u0631\u0627\u0631 \u06A9\u0633\u06CC \u0631\u0627 \u0631\u0647 \u0646\u06CC\u0633\u062A",
      "\u0632\u06CC\u0646 \u062A\u0639\u0628\u06CC\u0647 \u062C\u0627\u0646 \u0647\u06CC\u0686 \u06A9\u0633 \u0622\u06AF\u0647 \u0646\u06CC\u0633\u062A",
      "\u062C\u0632 \u062F\u0631 \u062F\u0644\u0650 \u062E\u0627\u06A9\u0650 \u062A\u06CC\u0631\u0647 \u0645\u0646\u0632\u0644\u06AF\u0647 \u0646\u06CC\u0633\u062A",
      "\u0645\u06CC \u062E\u0648\u0631 \u06A9\u0647 \u0686\u0646\u06CC\u0646 \u0641\u0633\u0627\u0646\u0647\u200C\u0647\u0627 \u06A9\u0648\u062A\u0647 \u0646\u06CC\u0633\u062A"
    ],
    en: [
      "There was a Door to which I found no Key:",
      "There was a Veil past which I could not see:",
      "Some little talk awhile of Me and Thee",
      "There seem'd\u2014and then no more of Thee and Me."
    ],
    ar: [
      "\u0628\u0627\u0628\u064C \u0644\u0650\u0633\u0650\u0631\u0651\u0650 \u0627\u0644\u063A\u064E\u064A\u0628\u0650 \u0644\u064E\u064A\u0633\u064E \u0644\u064E\u0647\u064F \u0631\u0650\u062A\u0627\u062C\u0652",
      "\u0648\u064E\u0627\u0644\u062D\u064F\u062C\u0628\u064F \u062A\u064F\u062E\u0641\u064A\u0647\u0650 \u0639\u064E\u0646\u0650 \u0627\u0644\u0646\u0651\u064E\u0638\u064E\u0631\u0650 \u0627\u0644\u0648\u064E\u0647\u0651\u0627\u062C\u0652",
      "\u062A\u064E\u062F\u0648\u0631\u064F \u0623\u064E\u0644\u0641\u0627\u0638\u064F \u0627\u0644\u0623\u064E\u0646\u0627\u0645\u0650 \u062D\u0650\u064A\u0627\u0644\u064E\u0647\u064F",
      "\u062B\u064F\u0645\u0651\u064E \u0627\u0644\u0633\u0651\u064F\u0643\u0648\u062A\u064F \u064A\u064E\u0639\u064F\u0645\u0651\u064F \u0628\u064E\u0639\u062F\u064E \u0627\u0644\u0627\u0650\u0645\u062A\u0650\u0632\u0627\u062C\u0652"
    ]
  },
  {
    id: 15,
    fitzNumber: 36,
    fa: [
      "\u0628\u0631 \u0633\u0646\u06AF \u0632\u062F\u0645 \u062F\u0648\u0634 \u0633\u0628\u0648\u06CC \u06A9\u0627\u0634\u06CC",
      "\u0633\u0631\u0645\u0633\u062A \u0628\u064F\u062F\u0645 \u06A9\u0647 \u06A9\u0631\u062F\u0645 \u0627\u06CC\u0646 \u0627\u0648\u0628\u0627\u0634\u06CC",
      "\u0628\u0627 \u0645\u0646 \u0628\u0647 \u0632\u0628\u0627\u0646\u0650 \u062D\u0627\u0644 \u0645\u06CC\u200C\u06AF\u0641\u062A \u0633\u0628\u0648",
      "\u0645\u0646 \u0686\u0648\u0646 \u062A\u0648 \u0628\u064F\u062F\u0645 \u062A\u0648 \u0646\u06CC\u0632 \u0686\u0648\u0646 \u0645\u0646 \u0628\u0627\u0634\u06CC"
    ],
    en: [
      "For I remember stopping by the way",
      "To watch a Potter thumping his wet Clay:",
      "And with its all-obliterated Tongue",
      `It murmur'd\u2014"Gently, Brother, gently, pray!"`
    ],
    ar: [
      "\u0623\u064E\u0628\u0635\u064E\u0631\u062A\u064F \u062E\u064E\u0632\u0651\u0627\u0641\u0627\u064B \u064A\u064E\u062F\u064F\u0642\u0651\u064F \u0637\u0650\u064A\u0646\u0627",
      "\u0628\u0650\u0627\u0644\u0642\u064E\u0633\u0648\u0650 \u064A\u064E\u0635\u0646\u064E\u0639\u064F \u0643\u0648\u0632\u064E\u0647\u064F \u0627\u0644\u0645\u064E\u0648\u0632\u0648\u0646\u0627",
      "\u0641\u064E\u0623\u064E\u0646\u0651\u064E\u062A\u0650 \u0627\u0644\u0635\u0651\u064E\u0644\u0635\u0627\u0644\u064F \u062A\u064E\u0647\u0645\u0650\u0633\u064F \u0644\u0650\u0644\u0641\u064E\u062A\u0649\u0670",
      "\u0631\u0650\u0641\u0642\u0627\u064B \u0623\u064E\u062E\u064A \u0643\u064F\u0646\u0651\u0627 \u0643\u064E\u0645\u0627 \u062A\u064E\u0645\u0633\u0648\u0646\u0627"
    ]
  },
  {
    id: 16,
    fitzNumber: 47,
    fa: [
      "\u0627\u06CC \u0628\u0633 \u06A9\u0647 \u0646\u0628\u0627\u0634\u06CC\u0645 \u0648 \u062C\u0647\u0627\u0646 \u062E\u0648\u0627\u0647\u062F \u0628\u0648\u062F",
      "\u0646\u06CC \u0646\u0627\u0645 \u0632 \u0645\u0627 \u0648 \u0646\u06CC \u0646\u0634\u0627\u0646 \u062E\u0648\u0627\u0647\u062F \u0628\u0648\u062F",
      "\u0632\u06CC\u0646 \u067E\u06CC\u0634 \u0646\u0628\u0648\u062F\u06CC\u0645 \u0648 \u0646\u0628\u062F \u0647\u06CC\u0686 \u062E\u0644\u0644",
      "\u0632\u06CC\u0646 \u067E\u0633 \u0686\u0648 \u0646\u0628\u0627\u0634\u06CC\u0645 \u0647\u0645\u0627\u0646 \u062E\u0648\u0627\u0647\u062F \u0628\u0648\u062F"
    ],
    en: [
      "When You and I behind the Veil are past,",
      "Oh, but the long, long while the World shall last,",
      "Which of our Coming and Departure heeds",
      "As the Sea's self should heed a pebble-cast."
    ],
    ar: [
      "\u0633\u064E\u0646\u064E\u063A\u064A\u0628\u064F \u0646\u064E\u062D\u0646\u064F \u0648\u064E\u064A\u064E\u0644\u0628\u064E\u062B\u064F \u0627\u0644\u062F\u0651\u064E\u0647\u0631\u064F \u0627\u0644\u0637\u0651\u064E\u0648\u064A\u0644\u0652",
      "\u0644\u0627 \u0630\u0650\u0643\u0631\u064E \u064A\u064F\u0631\u0648\u0649\u0670 \u0623\u064E\u0648 \u0635\u064E\u062F\u0649\u0670 \u0645\u0650\u062B\u0644\u064E \u0627\u0644\u062F\u0651\u064E\u0644\u064A\u0644\u0652",
      "\u0643\u0627\u0644\u0628\u064E\u062D\u0631\u0650 \u064A\u064E\u062C\u0631\u064A \u0645\u0627 \u062A\u064E\u063A\u064E\u064A\u0651\u064E\u0631\u064E \u0645\u064E\u0648\u062C\u064F\u0647\u064F",
      "\u0625\u0650\u0646\u0652 \u0633\u064E\u0642\u064E\u0637\u064E\u062A\u0652 \u062D\u064E\u0635\u0627\u0629\u064F \u0639\u064F\u0645\u0631\u064D \u0641\u064A \u0627\u0644\u0645\u064E\u0633\u064A\u0644\u0652"
    ]
  },
  {
    id: 17,
    fitzNumber: 57,
    fa: [
      "\u0627\u0632 \u062F\u06CC \u06A9\u0647 \u06AF\u0630\u0634\u062A \u0647\u06CC\u0686 \u0627\u0632 \u0627\u0648 \u06CC\u0627\u062F \u0645\u06A9\u0646",
      "\u0641\u0631\u062F\u0627 \u06A9\u0647 \u0646\u06CC\u0627\u0645\u062F\u0647\u200C\u0633\u062A \u0641\u0631\u06CC\u0627\u062F \u0645\u06A9\u0646",
      "\u0628\u0631 \u0646\u0627\u0645\u062F\u0647 \u0648 \u06AF\u0630\u0634\u062A\u0647 \u0628\u0646\u06CC\u0627\u062F \u0645\u06A9\u0646",
      "\u062D\u0627\u0644\u06CC \u062E\u0648\u0634 \u0628\u0627\u0634 \u0648 \u0639\u0645\u0631 \u0628\u0631 \u0628\u0627\u062F \u0645\u06A9\u0646"
    ],
    en: [
      "Ah, fill the Cup:\u2014what boots it to repeat",
      "How Time is slipping underneath our Feet:",
      "Unborn Tomorrow, and dead Yesterday,",
      "Why fret about them if Today be sweet!"
    ],
    ar: [
      "\u0644\u0627 \u062A\u064E\u0630\u0643\u064F\u0631\u0650 \u0627\u0644\u0623\u064E\u0645\u0633\u064E \u0627\u0644\u0651\u064E\u0630\u064A \u0642\u064E\u062F\u0652 \u0648\u064E\u0644\u0651\u0649\u0670",
      "\u0648\u064E\u063A\u064E\u062F\u0627\u064B \u0628\u0650\u063A\u064E\u064A\u0628\u0650 \u0627\u0644\u0645\u064E\u062C\u0647\u0648\u0644\u0650 \u0644\u0627 \u062A\u064E\u062A\u064E\u0639\u064E\u0646\u0651\u0649\u0670",
      "\u062F\u064E\u0639\u0652 \u0645\u0627 \u0645\u064E\u0636\u0649\u0670 \u0648\u064E\u0627\u0644\u0642\u0627\u062F\u0650\u0645\u064E \u0627\u0644\u0645\u064E\u0643\u062A\u0648\u0628\u0627",
      "\u0648\u064E\u0627\u063A\u0646\u064E\u0645\u0652 \u062D\u064E\u0644\u0627\u0648\u064E\u0629\u064E \u064A\u064E\u0648\u0645\u0650\u0646\u0627 \u062A\u064E\u062A\u0647\u064E\u0646\u0651\u0649\u0670"
    ]
  },
  {
    id: 18,
    fitzNumber: 64,
    fa: [
      "\u0627\u0641\u0633\u0648\u0633 \u06A9\u0647 \u0633\u0631\u0645\u0627\u06CC\u0647 \u0632 \u06A9\u0641 \u0628\u06CC\u0631\u0648\u0646 \u0634\u062F",
      "\u0648\u0632 \u062F\u0633\u062A\u0650 \u0627\u062C\u0644 \u0628\u0633\u06CC \u062C\u06AF\u0631\u0647\u0627 \u062E\u0648\u0646 \u0634\u062F",
      "\u06A9\u0633 \u0646\u0627\u0645\u062F \u0627\u0632 \u0622\u0646 \u062C\u0647\u0627\u0646 \u06A9\u0647 \u062A\u0627 \u067E\u0631\u0633\u0645 \u0627\u0632 \u0627\u0648",
      "\u06A9\u0627\u062D\u0648\u0627\u0644\u0650 \u0645\u0633\u0627\u0641\u0631\u0627\u0646\u0650 \u062F\u0646\u06CC\u0627 \u0686\u0648\u0646 \u0634\u062F"
    ],
    en: [
      "Strange, is it not? that of the myriads who",
      "Before us pass'd the door of Darkness through,",
      "Not one returns to tell us of the Road,",
      "Which to discover we must travel too."
    ],
    ar: [
      "\u0639\u064E\u062C\u064E\u0628\u0627\u064B \u0644\u0650\u0642\u064E\u0648\u0645\u064D \u062C\u0627\u0648\u064E\u0632\u0648\u0627 \u0628\u0627\u0628\u064E \u0627\u0644\u0641\u064E\u0646\u0627\u0621\u0652",
      "\u0645\u0650\u0646 \u0642\u064E\u0628\u0644\u0650\u0646\u0627 \u0623\u064E\u0644\u0652\u0641\u0627\u064B \u0648\u064E\u0633\u0627\u0631\u0648\u0627 \u0641\u064A \u0627\u0644\u062E\u064E\u0641\u0627\u0621\u0652",
      "\u0644\u064E\u0645 \u064A\u064E\u0631\u062C\u0650\u0639\u0650 \u0627\u0644\u0631\u0651\u0648\u0651\u0627\u062F\u064F \u064A\u064F\u0646\u0628\u0650\u0626\u064F\u0646\u0627 \u0627\u0644\u0635\u0651\u064E\u062F\u0649\u0670",
      "\u062D\u064E\u062A\u0651\u0649\u0670 \u0646\u064E\u0633\u064A\u0631\u064E \u0628\u0650\u062F\u064E\u0631\u0628\u0650\u0647\u0650\u0645\u0652 \u0646\u064E\u062D\u0648\u064E \u0627\u0644\u0628\u064E\u0642\u0627\u0621\u0652"
    ]
  },
  {
    id: 19,
    fitzNumber: 68,
    fa: [
      "\u0627\u06CC\u0646 \u0686\u0631\u062E\u0650 \u0641\u0644\u06A9 \u06A9\u0647 \u0645\u0627 \u062F\u0631 \u0627\u0648 \u062D\u06CC\u0631\u0627\u0646\u06CC\u0645",
      "\u0641\u0627\u0646\u0648\u0633\u0650 \u062E\u06CC\u0627\u0644 \u0627\u0632 \u0627\u0648 \u0645\u062B\u0627\u0644\u06CC \u062F\u0627\u0646\u06CC\u0645",
      "\u062E\u0648\u0631\u0634\u06CC\u062F \u0686\u0631\u0627\u063A \u062F\u0627\u0646 \u0648 \u0639\u0627\u0644\u0645 \u0641\u0627\u0646\u0648\u0633",
      "\u0645\u0627 \u0686\u0648\u0646 \u0635\u064F\u0648\u064E\u0631\u06CC\u0645 \u06A9\u0627\u0646\u062F\u0631 \u0627\u0648 \u06AF\u0631\u062F\u0627\u0646\u06CC\u0645"
    ],
    en: [
      "We are no other than a moving row",
      "Of Magic Shadow-shapes that come and go",
      "Round with the Sun-illumined Lantern held",
      "In Midnight by the Master of the Show."
    ],
    ar: [
      "\u0641\u0627\u0646\u0648\u0633\u064F \u062E\u064E\u064A\u0627\u0644\u064D \u0630\u0627\u0643\u064E \u0627\u0644\u0641\u064E\u0644\u064E\u0643\u064F \u0627\u0644\u062F\u0651\u0627\u0626\u0650\u0631\u0652",
      "\u0646\u064E\u062D\u0646\u064F \u0627\u0644\u0635\u0651\u064F\u0648\u064E\u0631\u064F \u062A\u064E\u0637\u0648\u0641\u064F \u0641\u064A\u0647\u0650 \u0648\u064E\u062A\u064F\u063A\u0627\u062F\u0650\u0631\u0652",
      "\u0648\u064E\u0627\u0644\u0634\u0651\u064E\u0645\u0633\u064F \u0633\u0650\u0631\u0627\u062C\u064F\u0647\u064F \u0648\u064E\u0631\u064E\u0628\u0651\u064F \u0627\u0644\u062F\u0651\u064E\u0647\u0631\u0650",
      "\u064A\u064F\u062F\u064A\u0631\u064F \u0645\u064E\u0634\u0627\u0647\u0650\u062F\u064E \u0627\u0644\u062F\u0651\u064F\u0646\u0627 \u0648\u064E\u064A\u064F\u0646\u0627\u0638\u0650\u0631\u0652"
    ]
  },
  {
    id: 20,
    fitzNumber: 69,
    fa: [
      "\u0645\u0627 \u0644\u064F\u0639\u0628\u062A\u06A9\u0627\u0646\u06CC\u0645 \u0648 \u0641\u0644\u06A9 \u0644\u064F\u0639\u0628\u062A\u200C\u0628\u0627\u0632",
      "\u0627\u0632 \u0631\u0648\u06CC \u062D\u0642\u06CC\u0642\u062A\u06CC \u0646\u0647 \u0627\u0632 \u0631\u0648\u06CC \u0645\u062C\u0627\u0632",
      "\u06CC\u06A9 \u0686\u0646\u062F \u062F\u0631 \u0627\u06CC\u0646 \u0628\u0633\u0627\u0637 \u0628\u0627\u0632\u06CC \u06A9\u0631\u062F\u06CC\u0645",
      "\u0631\u0641\u062A\u06CC\u0645 \u0628\u0647 \u0635\u0646\u062F\u0648\u0642\u0650 \u0639\u062F\u0645 \u06CC\u06A9\u200C\u06CC\u06A9 \u0628\u0627\u0632"
    ],
    en: [
      "But helpless Pieces of the Game He plays",
      "Upon this Chequer-board of Nights and Days;",
      "Hither and thither moves, and checks, and slays,",
      "And one by one back in the Closet lays."
    ],
    ar: [
      "\u0646\u064E\u062D\u0646\u064F \u0627\u0644\u062F\u0651\u064F\u0645\u0649\u0670 \u0648\u064E\u0627\u0644\u062F\u0651\u064E\u0647\u0631\u064F \u064A\u064E\u0644\u0639\u064E\u0628\u064F \u0628\u0627\u0644\u0631\u0651\u0650\u0642\u0627\u0639\u0652",
      "\u0641\u064A \u0631\u064F\u0642\u0639\u064E\u0629\u0650 \u0627\u0644\u0623\u064E\u064A\u0651\u0627\u0645\u0650 \u0648\u064E\u0627\u0644\u0644\u0651\u064E\u064A\u0644\u0650 \u0627\u0644\u0645\u064F\u0637\u0627\u0639\u0652",
      "\u0646\u064F\u0646\u0642\u064E\u0644\u064F \u0628\u064E\u064A\u0646\u064E \u0627\u0644\u0641\u064E\u0648\u0632\u0650 \u0648\u064E\u0627\u0644\u0643\u064E\u0633\u0631\u0650 \u0627\u0644\u0651\u064E\u0630\u064A",
      "\u064A\u064F\u0639\u064A\u062F\u064F\u0646\u0627 \u0641\u064A \u0627\u0644\u0635\u0651\u064F\u0646\u062F\u0648\u0642\u0650 \u0635\u064E\u0645\u062A\u0627\u064B \u0644\u0650\u0644\u0648\u064E\u062F\u0627\u0639\u0652"
    ]
  },
  {
    id: 21,
    fitzNumber: 71,
    fa: [
      "\u0632\u06CC\u0646 \u067E\u06CC\u0634 \u0646\u0634\u0627\u0646 \u0628\u0648\u062F\u0646\u06CC\u200C\u0647\u0627 \u0628\u0648\u062F\u0647 \u0627\u0633\u062A",
      "\u067E\u06CC\u0648\u0633\u062A\u0647 \u0642\u0644\u0645 \u0632 \u0646\u06CC\u06A9 \u0648 \u0628\u062F \u0622\u0633\u0648\u062F\u0647 \u0627\u0633\u062A",
      "\u062F\u0631 \u0631\u0648\u0632\u0650 \u0627\u0632\u0644 \u0647\u0631 \u0622\u0646\u0686\u0647 \u0628\u0627\u06CC\u0633\u062A \u0628\u062F\u0627\u062F",
      "\u063A\u0645 \u062E\u0648\u0631\u062F\u0646 \u0648 \u06A9\u0648\u0634\u06CC\u062F\u0646\u0650 \u0645\u0627 \u0628\u06CC\u0647\u0648\u062F\u0647 \u0627\u0633\u062A"
    ],
    en: [
      "The Moving Finger writes; and, having writ,",
      "Moves on: nor all your Piety nor Wit",
      "Shall lure it back to cancel half a Line,",
      "Nor all your Tears wash out a Word of it."
    ],
    ar: [
      "\u062E\u064E\u0637\u0651\u064E \u0627\u0644\u0642\u064E\u0636\u0627\u0621\u064F \u0633\u064F\u0637\u0648\u0631\u064E\u0647\u064F \u062B\u064F\u0645\u0651\u064E \u0627\u0646\u0637\u064E\u0648\u0649\u0670",
      "\u0644\u0627 \u064A\u064E\u0646\u062B\u064E\u0646\u064A \u0639\u064E\u0646 \u062D\u064F\u0643\u0645\u0650\u0647\u0650 \u0645\u064E\u0647\u0645\u0627 \u062C\u064E\u0631\u0649\u0670",
      "\u0644\u0627 \u062A\u064E\u0642\u0648\u0649\u0670 \u0646\u064E\u0641\u0633\u064D \u0623\u0648 \u062F\u064F\u0645\u0648\u0639\u064F \u0646\u064E\u062F\u0627\u0645\u064E\u0629\u064D",
      "\u062A\u064E\u0645\u062D\u0648 \u0645\u0650\u0646\u064E \u0627\u0644\u0645\u064E\u0643\u062A\u0648\u0628\u0650 \u062D\u064E\u0631\u0641\u0627\u064B \u0642\u064E\u062F \u0645\u064E\u0636\u0649\u0670"
    ]
  },
  {
    id: 22,
    fitzNumber: 87,
    fa: [
      "\u062F\u0631 \u06A9\u0627\u0631\u06AF\u0647\u0650 \u06A9\u0648\u0632\u0647\u200C\u06AF\u0631\u06CC \u0631\u0641\u062A\u0645 \u062F\u0648\u0634",
      "\u062F\u06CC\u062F\u0645 \u062F\u0648 \u0647\u0632\u0627\u0631 \u06A9\u0648\u0632\u0647 \u06AF\u0648\u06CC\u0627 \u0648 \u062E\u0645\u0648\u0634",
      "\u0647\u0631 \u06CC\u06A9 \u0628\u0647 \u0632\u0628\u0627\u0646\u0650 \u062D\u0627\u0644 \u0628\u0627 \u0645\u0646 \u06AF\u0641\u062A\u0646\u062F",
      "\u06A9\u0648 \u06A9\u0648\u0632\u0647\u200C\u06AF\u0631 \u0648 \u06A9\u0648\u0632\u0647\u200C\u062E\u0631 \u0648 \u06A9\u0648\u0632\u0647\u200C\u0641\u0631\u0648\u0634"
    ],
    en: [
      "Shapes of all Sorts and Sizes, great and small,",
      "That stood along the floor and by the wall;",
      "And some loquacious Vessels were; and some",
      "Listen'd perhaps, but never talk'd at all."
    ],
    ar: [
      "\u0632\u0627\u0631\u064E \u0627\u0644\u062E\u064E\u0637\u0627 \u0645\u064E\u0635\u0646\u064E\u0639\u064E \u062E\u064E\u0632\u0651\u0627\u0641\u064D \u062F\u064F\u062C\u0649\u0670",
      "\u0641\u064E\u0623\u064E\u0628\u0635\u064E\u0631\u064E \u0627\u0644\u0622\u0644\u0627\u0641\u064E \u0635\u064E\u0645\u062A\u0627\u064B \u0648\u064E\u0635\u064E\u062F\u0649\u0670",
      "\u0646\u064E\u0637\u064E\u0642\u064E \u0627\u0644\u062C\u0650\u0631\u0627\u0631\u064F \u0628\u0650\u0623\u064E\u064A\u0646\u064E \u0645\u064E\u0646 \u0642\u064E\u062F \u0635\u0627\u063A\u064E\u0646\u0627",
      "\u0648\u064E\u0627\u0644\u0634\u0651\u0627\u0631\u064A \u0648\u064E\u0627\u0644\u0628\u0627\u0626\u0650\u0639\u064F \u0623\u064E\u064A\u0646\u064E \u0645\u064F\u0628\u062A\u064E\u062F\u0649\u0670"
    ]
  },
  {
    id: 23,
    fitzNumber: 99,
    fa: [
      "\u06AF\u0631 \u0628\u0631 \u0641\u0644\u06A9\u0645 \u062F\u0633\u062A \u0628\u064F\u062F\u06CC \u0686\u0648\u0646 \u06CC\u0632\u062F\u0627\u0646",
      "\u0628\u0631\u062F\u0627\u0634\u062A\u0645\u06CC \u0645\u0646 \u0627\u06CC\u0646 \u0641\u0644\u06A9 \u0631\u0627 \u0632 \u0645\u06CC\u0627\u0646",
      "\u0627\u0632 \u0646\u0648 \u0641\u0644\u06A9\u06CC \u062F\u06AF\u0631 \u0686\u0646\u0627\u0646 \u0633\u0627\u062E\u062A\u0645\u06CC",
      "\u06A9\u0622\u0632\u0627\u062F\u0647 \u0628\u0647 \u06A9\u0627\u0645\u0650 \u062F\u0644 \u0631\u0633\u06CC\u062F\u06CC \u0622\u0633\u0627\u0646"
    ],
    en: [
      "Ah Love! could thou and I with Fate conspire",
      "To grasp this sorry Scheme of Things entire,",
      "Would not we shatter it to bits\u2014and then",
      "Re-mould it nearer to the Heart's Desire!"
    ],
    ar: [
      "\u0644\u0648 \u0643\u064F\u0646\u062A\u064F \u0623\u064E\u0645\u0644\u0650\u0643\u064F \u0645\u0650\u062B\u0644\u064E \u0642\u064F\u062F\u0631\u064E\u0629\u0650 \u062E\u0627\u0644\u0650\u0642\u0650",
      "\u0644\u064E\u0645\u064E\u062D\u064E\u0648\u062A\u064F \u0647\u064E\u0630\u0627 \u0627\u0644\u0643\u064E\u0648\u0646\u064E \u063A\u064E\u064A\u0631\u064E \u0645\u064F\u0648\u0627\u0641\u0650\u0642\u0650",
      "\u0648\u064E\u0628\u064E\u0646\u064E\u064A\u062A\u064F \u0639\u0627\u0644\u064E\u0645\u064E\u0646\u0627 \u062C\u064E\u062F\u064A\u062F\u0627\u064B \u0631\u0627\u0626\u0650\u0639\u0627\u064B",
      "\u064A\u064E\u0633\u0645\u0648 \u0644\u0650\u0623\u064E\u062D\u0644\u0627\u0645\u0650 \u0627\u0644\u0645\u064F\u062D\u0650\u0628\u0651\u0650 \u0627\u0644\u0635\u0651\u0627\u062F\u0650\u0642\u0650"
    ]
  },
  {
    id: 24,
    fitzNumber: 100,
    fa: [
      "\u0686\u0648\u0646 \u0639\u064F\u0647\u062F\u0647 \u0646\u0645\u06CC\u200C\u0634\u0648\u062F \u06A9\u0633\u06CC \u0641\u0631\u062F\u0627 \u0631\u0627",
      "\u062D\u0627\u0644\u06CC \u062E\u0648\u0634 \u062F\u0627\u0631 \u0627\u06CC\u0646 \u062F\u0644\u0650 \u067E\u064F\u0631\u0633\u0648\u062F\u0627 \u0631\u0627",
      "\u0645\u06CC \u0646\u0648\u0634 \u0628\u0647 \u0645\u0627\u0647\u062A\u0627\u0628 \u0627\u06CC \u0645\u0627\u0647 \u06A9\u0647 \u0645\u0627\u0647",
      "\u0628\u0633\u06CC\u0627\u0631 \u0628\u062A\u0627\u0628\u062F \u0648 \u0646\u06CC\u0627\u0628\u062F \u0645\u0627 \u0631\u0627"
    ],
    en: [
      "Ah, Moon of my Delight who know'st no wane,",
      "The Moon of Heav'n is rising once again:",
      "How oft hereafter rising shall she look",
      "Through this same Garden after me\u2014in vain!"
    ],
    ar: [
      "\u064A\u0627 \u0642\u064E\u0645\u064E\u0631\u064E \u0627\u0644\u0628\u064E\u0647\u062C\u064E\u0629\u0650 \u0644\u0627 \u064A\u064E\u0639\u062A\u064E\u0631\u064A\u0647\u0650 \u0623\u064F\u0641\u0648\u0644\u0652",
      "\u0628\u064E\u062F\u0631\u064F \u0627\u0644\u0633\u0651\u064E\u0645\u0627\u0621\u0650 \u064A\u064F\u0637\u0650\u0644\u0651\u064F \u0641\u064A \u0627\u0644\u0644\u0651\u064E\u064A\u0644\u0650 \u0627\u0644\u062C\u064E\u0645\u064A\u0644\u0652",
      "\u0643\u064E\u0645\u0652 \u0645\u064E\u0631\u0651\u064E\u0629\u064D \u064A\u064E\u0631\u0646\u0648 \u0625\u0650\u0644\u0649\u0670 \u0628\u064F\u0633\u062A\u0627\u0646\u0650\u0646\u0627",
      "\u0645\u0650\u0646 \u0628\u064E\u0639\u062F\u0650\u0646\u0627 \u064A\u064E\u0628\u0643\u064A \u0627\u0644\u0641\u0650\u0631\u0627\u0642\u064E \u0648\u064E\u0644\u0627 \u064A\u064E\u0646\u0648\u0644\u0652"
    ]
  }
];
function pickRandomKhayyam(excludeId) {
  const pool = typeof excludeId === "number" && KHAYYAM_RUBAIYAT.length > 1 ? KHAYYAM_RUBAIYAT.filter((r) => r.id !== excludeId) : KHAYYAM_RUBAIYAT;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || KHAYYAM_RUBAIYAT[0];
}

// src/utils/shelemEngine.ts
var SUIT_NAMES_FA = {
  hearts: "\u062F\u0644",
  spades: "\u067E\u06CC\u06A9",
  diamonds: "\u062E\u0634\u062A",
  clubs: "\u06AF\u0634\u0646\u06CC\u0632"
};
var RANK_ORDER2 = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  "J": 11,
  "Q": 12,
  "K": 13,
  "A": 14,
  "JOKER_BLACK": 15,
  "JOKER_RED": 16
};
var RANK_LABEL_FA = {
  "2": "\u06F2",
  "3": "\u06F3",
  "4": "\u06F4",
  "5": "\u06F5",
  "6": "\u06F6",
  "7": "\u06F7",
  "8": "\u06F8",
  "9": "\u06F9",
  "10": "\u06F1\u06F0",
  "J": "\u0633\u0631\u0628\u0627\u0632",
  "Q": "\u0628\u06CC\u200C\u0628\u06CC",
  "K": "\u0634\u0627\u0647",
  "A": "\u0622\u0633",
  "JOKER_BLACK": "\u062C\u0648\u06A9\u0631 \u0633\u06CC\u0627\u0647",
  "JOKER_RED": "\u062C\u0648\u06A9\u0631 \u0642\u0631\u0645\u0632"
};
function getCardPoints2(rank) {
  if (rank === "5") return 5;
  if (rank === "10" || rank === "A") return 10;
  if (rank === "JOKER_BLACK") return 15;
  if (rank === "JOKER_RED") return 20;
  return 0;
}
function getCardLabelFa(card) {
  if (card.suit === "joker") return RANK_LABEL_FA[card.rank];
  return `${RANK_LABEL_FA[card.rank]} ${SUIT_NAMES_FA[card.suit]}`;
}
function getMaxDeckPoints2(jokerMode) {
  return jokerMode ? 200 : 165;
}
function getKittySize2(jokerMode) {
  return jokerMode ? 6 : 4;
}
function createShelemDeck(jokerMode) {
  const suits = ["spades", "hearts", "clubs", "diamonds"];
  const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const deck = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({
        id: `${suit}_${rank}`,
        suit,
        rank,
        points: getCardPoints2(rank)
      });
    }
  }
  if (jokerMode) {
    deck.push({
      id: "joker_black",
      suit: "joker",
      rank: "JOKER_BLACK",
      points: 15
    });
    deck.push({
      id: "joker_red",
      suit: "joker",
      rank: "JOKER_RED",
      points: 20
    });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
var SUIT_SORT_IDX2 = {
  joker: 0,
  spades: 1,
  hearts: 2,
  clubs: 3,
  diamonds: 4
};
function sortHand2(hand, trumpSuit) {
  const bucketOf = (c) => c.suit === "joker" && trumpSuit ? trumpSuit : c.suit;
  return [...hand].sort((a, b) => {
    const ba = bucketOf(a);
    const bb = bucketOf(b);
    if (SUIT_SORT_IDX2[ba] !== SUIT_SORT_IDX2[bb]) {
      return SUIT_SORT_IDX2[ba] - SUIT_SORT_IDX2[bb];
    }
    return RANK_ORDER2[b.rank] - RANK_ORDER2[a.rank];
  });
}
function dealShelemHands(jokerMode) {
  const deck = createShelemDeck(jokerMode);
  const h0 = sortHand2(deck.slice(0, 12));
  const h1 = sortHand2(deck.slice(12, 24));
  const h2 = sortHand2(deck.slice(24, 36));
  const h3 = sortHand2(deck.slice(36, 48));
  const kitty = jokerMode ? deck.slice(48, 54) : deck.slice(48, 52);
  return { hands: [h0, h1, h2, h3], kitty };
}
function getTrickLeadSuit2(trick, trumpSuit) {
  if (trick.length === 0) return null;
  if (trick[0].card.suit === "joker") return trumpSuit;
  return trick[0].card.suit;
}
function getLegalCards2(hand, leadSuit, trumpSuit = null) {
  if (!leadSuit) {
    if (trumpSuit === null) {
      const nonJokers = hand.filter((c) => c.suit !== "joker");
      return nonJokers.length > 0 ? nonJokers : hand;
    }
    return hand;
  }
  if (trumpSuit && leadSuit === trumpSuit) {
    const trumpsAndJokers = hand.filter((c) => c.suit === trumpSuit || c.suit === "joker");
    if (trumpsAndJokers.length > 0) {
      return trumpsAndJokers;
    }
    return hand;
  }
  const sameSuit = hand.filter((c) => c.suit === leadSuit);
  if (sameSuit.length > 0) {
    return sameSuit;
  }
  return hand;
}
function isCardPlayable(card, hand, leadSuit, trumpSuit = null) {
  return getLegalCards2(hand, leadSuit, trumpSuit).some((c) => c.id === card.id);
}
function getCardPower2(card, leadSuit, trumpSuit) {
  if (card.rank === "JOKER_RED") return 1e3;
  if (card.rank === "JOKER_BLACK") return 900;
  if (card.suit === trumpSuit) return 500 + RANK_ORDER2[card.rank];
  if (card.suit === leadSuit) return 100 + RANK_ORDER2[card.rank];
  return RANK_ORDER2[card.rank];
}
function resolveTrickWinner(trick, trumpSuit) {
  const leadSuit = getTrickLeadSuit2(trick, trumpSuit) || trumpSuit;
  let best = trick[0];
  let bestPower = getCardPower2(best.card, leadSuit, trumpSuit);
  for (let i = 1; i < trick.length; i++) {
    const p = getCardPower2(trick[i].card, leadSuit, trumpSuit);
    if (p > bestPower) {
      bestPower = p;
      best = trick[i];
    }
  }
  const cardPoints = trick.reduce((acc, t) => acc + t.card.points, 0);
  return {
    winnerSeat: best.seat,
    points: cardPoints + 5
    // +5 points per trick won
  };
}
function calculateShelemHandScore({
  bidderIsA,
  bidderScore,
  oppScore,
  currentBid,
  jokerMode,
  wasShelem
}) {
  const shelemBonus = jokerMode ? 250 : 200;
  const halfThreshold = jokerMode ? 100 : 80;
  const made = bidderScore >= currentBid && !wasShelem;
  let deltaA = 0;
  let deltaB = 0;
  if (wasShelem) {
    const pts = shelemBonus;
    deltaA = bidderIsA ? pts : oppScore;
    deltaB = bidderIsA ? oppScore : pts;
  } else if (made) {
    deltaA = bidderIsA ? bidderScore : oppScore;
    deltaB = bidderIsA ? oppScore : bidderScore;
  } else {
    const isDoubleNegative = bidderScore <= halfThreshold;
    const penalty = isDoubleNegative ? currentBid * 2 : currentBid;
    deltaA = bidderIsA ? -penalty : oppScore;
    deltaB = bidderIsA ? oppScore : -penalty;
  }
  return { deltaA, deltaB, made, actualBidderPts: bidderScore, actualOppPts: oppScore };
}

// server/hokmBotEngine.ts
var HOKM_BASE_SUITS = ["spades", "hearts", "diamonds", "clubs"];
var HOKM_TARGET_TRICKS = 7;
var HOKM_TARGET_ROUNDS = 7;
var RANK_VALUES = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14
};
var ALL_RANKS_NUM = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
var SUIT_SORT_ORDER = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3
};
function rankVal(rank) {
  return RANK_VALUES[rank] ?? 0;
}
function numToRank(n) {
  if (n === 14) return "A";
  if (n === 13) return "K";
  if (n === 12) return "Q";
  if (n === 11) return "J";
  return String(n);
}
function isHokmBaseSuit(s) {
  return s === "spades" || s === "hearts" || s === "diamonds" || s === "clubs";
}
function sortHokmHand(hand, trumpSuit) {
  return [...hand].sort((a, b) => {
    const aTrump = trumpSuit && a.suit === trumpSuit ? 0 : 1;
    const bTrump = trumpSuit && b.suit === trumpSuit ? 0 : 1;
    if (aTrump !== bTrump) return aTrump - bTrump;
    const sDiff = (SUIT_SORT_ORDER[a.suit] ?? 9) - (SUIT_SORT_ORDER[b.suit] ?? 9);
    if (sDiff !== 0) return sDiff;
    return rankVal(b.rank) - rankVal(a.rank);
  });
}
function createHokmDeck() {
  const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const deck = [];
  for (const suit of HOKM_BASE_SUITS) {
    for (const rank of ranks) {
      deck.push({
        id: `${suit}_${rank}`,
        suit,
        rank,
        points: 0
      });
    }
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
function dealHokmStages(hakemSeat = 0) {
  const deck = createHokmDeck();
  const dealOrder = [0, 1, 2, 3].map((i) => (hakemSeat + i) % 4);
  const initial5 = [[], [], [], []];
  const batch4A = [[], [], [], []];
  const batch4B = [[], [], [], []];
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
  const fullHands = [0, 1, 2, 3].map(
    (s) => sortHokmHand([...initial5[s], ...batch4A[s], ...batch4B[s]])
  );
  return { initial5, batch4A, batch4B, fullHands };
}
function getHokmLegalCards(hand, leadSuit) {
  if (!leadSuit) return hand;
  const same = hand.filter((c) => c.suit === leadSuit);
  return same.length > 0 ? same : hand;
}
function isHokmCardPlayable(card, hand, leadSuit) {
  return getHokmLegalCards(hand, leadSuit).some((c) => c.id === card.id);
}
function getHokmCardPower(card, leadSuit, trumpSuit) {
  const r = rankVal(card.rank);
  if (card.suit === trumpSuit) return 500 + r;
  if (card.suit === leadSuit) return 100 + r;
  return r;
}
function resolveHokmTrickWinner(trick, trumpSuit) {
  if (trick.length === 0) return 0;
  const leadSuit = isHokmBaseSuit(trick[0].card.suit) ? trick[0].card.suit : trumpSuit;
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
function evaluateHokmHandResult({
  hakemSeat,
  tricksTeamA,
  tricksTeamB
}) {
  const hakemIsA = hakemSeat % 2 === 0;
  const winnerTeam = tricksTeamA >= HOKM_TARGET_TRICKS ? "A" : "B";
  const loserTricks = winnerTeam === "A" ? tricksTeamB : tricksTeamA;
  const hakemWon = winnerTeam === "A" === hakemIsA;
  let kotType = "none";
  let roundsAwarded = 1;
  if (loserTricks === 0) {
    if (hakemWon) {
      kotType = "kot";
      roundsAwarded = 2;
    } else {
      kotType = "separeh_kot";
      roundsAwarded = 3;
    }
  }
  const nextHakemSeat = hakemWon ? hakemSeat : (hakemSeat + 1) % 4;
  return { winnerTeam, roundsAwarded, kotType, nextHakemSeat };
}
function chooseHokmTrump(initial5) {
  let bestSuit = "spades";
  let bestScore = -1e9;
  for (const suit of HOKM_BASE_SUITS) {
    const inSuit = initial5.filter((c) => c.suit === suit);
    if (inSuit.length === 0) continue;
    const ranks = inSuit.map((c) => rankVal(c.rank)).sort((a, b) => b - a);
    const has = (r) => inSuit.some((c) => c.rank === r);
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
    if (has("A") && has("K")) score += 12;
    if (has("A") && has("Q")) score += 7;
    if (has("K") && has("Q")) score += 7;
    if (has("Q") && has("J")) score += 4;
    for (const other of HOKM_BASE_SUITS) {
      if (other === suit) continue;
      const side = initial5.filter((c) => c.suit === other);
      if (side.length === 0) score += 5;
      if (side.some((c) => c.rank === "A")) score += 4;
      if (side.length === 1 && !side.some((c) => c.rank === "A")) score += 2.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSuit = suit;
    }
  }
  return bestSuit;
}
function chooseHokmAiCard(hand, trick, trumpSuit, seat, context) {
  const leadSuit = trick.length > 0 && isHokmBaseSuit(trick[0].card.suit) ? trick[0].card.suit : null;
  const legal = getHokmLegalCards(hand, leadSuit);
  if (legal.length <= 1) return legal[0];
  const partnerSeat = (seat + 2) % 4;
  const oppSeats = [(seat + 1) % 4, (seat + 3) % 4];
  const myTeamIsA = seat % 2 === 0;
  const myTricks = context ? myTeamIsA ? context.tricksTeamA ?? 0 : context.tricksTeamB ?? 0 : 0;
  const oppTricks = context ? myTeamIsA ? context.tricksTeamB ?? 0 : context.tricksTeamA ?? 0 : 0;
  const criticalDefense = oppTricks >= 5;
  const closingOut = myTricks >= 5;
  const seenIds = /* @__PURE__ */ new Set();
  const voidSeats = {
    spades: /* @__PURE__ */ new Set(),
    hearts: /* @__PURE__ */ new Set(),
    diamonds: /* @__PURE__ */ new Set(),
    clubs: /* @__PURE__ */ new Set()
  };
  for (const c of hand) seenIds.add(c.id);
  for (const tc of trick) seenIds.add(tc.card.id);
  if (Array.isArray(context?.playedHistory)) {
    const byTrick = /* @__PURE__ */ new Map();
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
  const unseenHigherInSuit = (card) => {
    const r = rankVal(card.rank);
    let count = 0;
    for (const other of ALL_RANKS_NUM) {
      if (other <= r) continue;
      if (!seenIds.has(`${card.suit}_${numToRank(other)}`)) count += 1;
    }
    return count;
  };
  const unseenInSuit = (suit) => {
    let count = 0;
    for (const other of ALL_RANKS_NUM) {
      if (!seenIds.has(`${suit}_${numToRank(other)}`)) count += 1;
    }
    return count;
  };
  const bySuit = (suit) => hand.filter((c) => c.suit === suit).sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
  const myTrumps = bySuit(trumpSuit);
  const oppMayHaveTrump = oppSeats.some((s) => !voidSeats[trumpSuit].has(s)) && unseenInSuit(trumpSuit) > 0;
  const bothOppOutOfTrump = !oppMayHaveTrump;
  const isMaster = (c) => unseenHigherInSuit(c) === 0;
  const byRankAsc = (arr) => [...arr].sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
  const byRankDesc = (arr) => [...arr].sort((a, b) => rankVal(b.rank) - rankVal(a.rank));
  if (trick.length === 0) {
    const sideCards = legal.filter((c) => c.suit !== trumpSuit);
    const safeMasters = sideCards.filter((c) => {
      if (!isMaster(c)) return false;
      if (bothOppOutOfTrump) return true;
      const oppVoidInSuit = isHokmBaseSuit(c.suit) && oppSeats.some((s) => voidSeats[c.suit].has(s));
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
      const shouldPull = masterTrump && myTrumps.length >= 2 || myTrumps.length >= 4 || closingOut && myTrumps.length >= 2 && masterTrump;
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
      const shortNonHonors = sideCards.filter((c) => isHokmBaseSuit(c.suit) && bySuit(c.suit).length === 1 && rankVal(c.rank) <= 11).sort((a, b) => rankVal(a.rank) - rankVal(b.rank));
      if (shortNonHonors.length > 0) return shortNonHonors[0];
    }
    if (sideCards.length > 0) {
      const sideSuits = HOKM_BASE_SUITS.filter((s) => s !== trumpSuit && bySuit(s).length > 0);
      const scored = sideSuits.map((s) => {
        const cards = bySuit(s);
        const oppVoid = oppSeats.some((os) => voidSeats[s].has(os));
        const hasKOnly = cards.some((c) => c.rank === "K") && !cards.some((c) => c.rank === "A");
        const hasQOnly = cards.some((c) => c.rank === "Q") && !cards.some((c) => c.rank === "A" || c.rank === "K");
        const score = cards.length * 10 - (oppVoid && !bothOppOutOfTrump ? 24 : 0) - (hasKOnly && cards.length === 2 ? 10 : 0) - (hasQOnly && cards.length === 2 ? 6 : 0);
        return { cards, score };
      }).sort((a, b) => b.score - a.score);
      return scored[0].cards[0];
    }
    const topTrump = byRankDesc(myTrumps)[0];
    return isMaster(topTrump) ? topTrump : byRankAsc(myTrumps)[0];
  }
  const effectiveLead = leadSuit;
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
  const chooseDiscard = () => {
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
      const discardScore = (r, len) => r * 2 + (r >= 11 ? 18 : 0) + (len === 1 ? -4 : len * 1.2);
      return discardScore(ra, lenA) - discardScore(rb, lenB);
    })[0];
  };
  if (partnerWinning) {
    const partnerLocked = isLastSeat || curWinner.card.suit === trumpSuit || isMaster(curWinner.card) || rankVal(curWinner.card.rank) >= 13;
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
  const winners = legal.filter((c) => getHokmCardPower(c, effectiveLead, trumpSuit) > bestPower).sort((a, b) => getHokmCardPower(a, effectiveLead, trumpSuit) - getHokmCardPower(b, effectiveLead, trumpSuit));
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
function runAceDrawSeat(startSeat = 0) {
  const deck = createHokmDeck();
  for (let i = 0; i < deck.length; i += 1) {
    const c = deck[i];
    if (c.rank === "A") {
      return { winnerSeat: (startSeat + i) % 4, aceCard: c };
    }
  }
  return { winnerSeat: startSeat, aceCard: { id: "spades_A", suit: "spades", rank: "A", points: 0 } };
}

// server/log.ts
import fs from "node:fs";
import path from "node:path";
var ALL_LOG_CHANNELS = ["session", "room", "security", "media", "support", "dev"];
function defaultChannels() {
  return { session: true, room: true, security: true, media: true, support: true, dev: true };
}
function resolveConfig(dataDir) {
  const cfg = {
    channels: defaultChannels(),
    maxBytes: 2 * 1024 * 1024,
    maxFiles: 3
  };
  try {
    const cfgPath = path.join(dataDir, "log-config.json");
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      if (raw && typeof raw === "object") {
        for (const ch of ALL_LOG_CHANNELS) {
          if (raw.channels && typeof raw.channels[ch] === "boolean") cfg.channels[ch] = raw.channels[ch];
        }
        if (typeof raw.maxBytes === "number" && raw.maxBytes >= 64 * 1024) cfg.maxBytes = Math.round(raw.maxBytes);
        if (typeof raw.maxFiles === "number" && raw.maxFiles >= 1 && raw.maxFiles <= 20) {
          cfg.maxFiles = Math.round(raw.maxFiles);
        }
      }
    }
  } catch {
  }
  const white = String(process.env.SHELEM_LOG_CHANNELS || "").trim();
  if (white) {
    const set = new Set(white.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
    for (const ch of ALL_LOG_CHANNELS) cfg.channels[ch] = set.has(ch);
  }
  const black = String(process.env.SHELEM_LOG_DISABLED || "").trim();
  if (black) {
    const set = new Set(black.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
    for (const ch of ALL_LOG_CHANNELS) {
      if (set.has(ch)) cfg.channels[ch] = false;
    }
  }
  return cfg;
}
function rotate(file, maxFiles) {
  try {
    for (let i = maxFiles - 1; i >= 1; i--) {
      const from = `${file}.${i}`;
      const to = `${file}.${i + 1}`;
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
    if (fs.existsSync(file)) fs.renameSync(file, `${file}.1`);
  } catch {
  }
}
function createLogger(opts) {
  const dir = path.join(opts.dataDir, "logs");
  const config = resolveConfig(opts.dataDir);
  const throttle = /* @__PURE__ */ new Map();
  let dirReady = false;
  const ensureDir = () => {
    if (dirReady) return;
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 488 });
      dirReady = true;
    } catch {
    }
  };
  const log2 = (channel, event, fields, logOpts) => {
    try {
      if (!config.channels[channel]) return;
      const throttleMs = logOpts && logOpts.throttleMs ? logOpts.throttleMs : 0;
      const now = Date.now();
      if (throttleMs > 0) {
        const key = `${channel}:${event}`;
        const last = throttle.get(key) || 0;
        if (now - last < throttleMs) return;
        throttle.set(key, now);
        if (throttle.size > 500) throttle.clear();
      }
      ensureDir();
      const file = path.join(dir, `${channel}.log`);
      const entry = { t: new Date(now).toISOString(), ch: channel, ev: event };
      if (fields) {
        for (const [k, v] of Object.entries(fields)) {
          if (v !== void 0) entry[k] = v;
        }
      }
      const line = JSON.stringify(entry) + "\n";
      try {
        const st = fs.statSync(file);
        if (st.size + line.length > config.maxBytes) rotate(file, config.maxFiles);
      } catch {
      }
      fs.appendFileSync(file, line, { encoding: "utf8", mode: 416 });
    } catch {
    }
  };
  return {
    dir,
    log: log2,
    isEnabled: (channel) => Boolean(config.channels[channel]),
    config
  };
}
function reqMeta(req) {
  const h = req.headers || {};
  const xf = typeof h["x-forwarded-for"] === "string" ? String(h["x-forwarded-for"]) : "";
  const ip = (xf.split(",")[0] || "").trim() || req.ip || req.socket?.remoteAddress || "";
  const ua = typeof h["user-agent"] === "string" ? String(h["user-agent"]) : "";
  return {
    ip: ip.replace(/^::ffff:/, ""),
    ua: ua.slice(0, 140),
    method: req.method,
    path: String(req.originalUrl || "").split("?")[0]
  };
}

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var APP_ROOT = path2.basename(__dirname) === "dist-server" ? path2.resolve(__dirname, "..") : __dirname;
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
var DATA_DIR = path2.resolve(APP_ROOT, ".data");
var DB_PATH = path2.resolve(DATA_DIR, "shelem-ledger.json");
var log = createLogger({ dataDir: DATA_DIR });
var AVATAR_UPLOAD_DIR = path2.resolve(APP_ROOT, "public/assets/uploads/avatars");
var AVATAR_MAX_BYTES = 9e5;
var COINS_PER_USDT = 1e3;
var TOMAN_PER_USDT = Number(process.env.TOMAN_PER_USDT) || 3e5;
var AD_DAILY_LIMIT = 5;
var AD_REWARD_COINS = 15;
var REFERRAL_INSTALL_COINS = 50;
var REFERRAL_VERIFIED_REMAINING_COINS = 100;
var REFERRAL_BONUS_COINS = REFERRAL_INSTALL_COINS + REFERRAL_VERIFIED_REMAINING_COINS;
var REFERRAL_LOYAL_FRIEND_TARGET = 25;
var REFERRAL_LOYAL_FRIEND_BONUS_COINS = 1e3;
var REFERRAL_DAILY_LIMIT = 5;
var MAX_LEAGUE_USDT = 200;
var MAX_LEAGUE_COINS = 1e3;
var GENESIS_NEW_USER_COINS = 50;
var LEAGUE_INSTALL_TARGET = 1e4;
var LEAGUE_CURRENT_INSTALLS = Number(process.env.LEAGUE_CURRENT_INSTALLS) || 0;
var DEFAULT_TABLE_XP_RULES = {
  starter_joker: { loss: 1, win: 3 },
  classic_no_joker: { loss: 2, win: 6 },
  pro_joker: { loss: 3, win: 9 },
  shah_heavy: { loss: 4, win: 12 },
  vip_usdt: { loss: 5, win: 15 },
  hokm_starter: { loss: 1, win: 3 },
  hokm_classic: { loss: 2, win: 6 },
  hokm_pro: { loss: 3, win: 9 },
  hokm_shah: { loss: 4, win: 12 },
  hokm_vip_usdt: { loss: 5, win: 15 }
};
function getXpRequiredForLevel(level) {
  const safeLv = Math.max(0, Math.floor(level));
  let req = 100;
  for (let i = 0; i < safeLv; i++) {
    req = Math.floor(req * 1.1);
  }
  return req;
}
var HANDLE_REGEX = /^@[A-Za-z0-9_]{5,24}$/;
var HEX_TX_REGEX = /^[a-fA-F0-9]{12,66}$/;
var SEASON_ID_REGEX = /^[A-Za-z0-9_-]{3,40}$/;
var FIAT_COIN_PACKAGES = {
  fiat_1: { coins: 500, priceToman: 15e4, label: "\u0628\u0633\u062A\u0647 \u0628\u0631\u0646\u0632\u06CC" },
  fiat_2: { coins: 1e3, priceToman: 3e5, label: "\u0628\u0633\u062A\u0647 \u0646\u0642\u0631\u0647\u200C\u0627\u06CC (\u06F1 \u062F\u0644\u0627\u0631)" },
  fiat_3: { coins: 2500, priceToman: 72e4, label: "\u0628\u0633\u062A\u0647 \u0637\u0644\u0627\u06CC\u06CC" },
  fiat_4: { coins: 5e3, priceToman: 138e4, label: "\u0628\u0633\u062A\u0647 \u0634\u0627\u0647\u0627\u0646\u0647 VIP" }
};
var SKIN_PRICE_CATALOG = {
  none: { name: "\u0628\u062F\u0648\u0646 \u0639\u06CC\u0646\u06A9", priceCoins: 0 },
  gold_shades: { name: "\u0639\u06CC\u0646\u06A9 \u0637\u0644\u0627\u06CC\u06CC \u0634\u0627\u0647", priceCoins: 0 },
  thug_glasses: { name: "\u0639\u06CC\u0646\u06A9 \u067E\u06CC\u06A9\u0633\u0644\u06CC \u0645\u0634\u06A9\u06CC", priceCoins: 0 },
  heart_glasses: { name: "\u0639\u06CC\u0646\u06A9 \u0642\u0644\u0628\u06CC \u0642\u0631\u0645\u0632", priceCoins: 0 },
  cyber_visor: { name: "\u0648\u06CC\u0632\u0648\u0631 \u0646\u0626\u0648\u0646\u06CC \u0622\u06CC\u0646\u062F\u0647", priceCoins: 250 }
};
var VIP_PACK_CATALOG = {
  vip_7d: {
    id: "vip_7d",
    title: "\u0628\u0633\u062A\u0647 VIP \u0647\u0641\u062A\u06AF\u06CC (\u06F7 \u0631\u0648\u0632\u0647)",
    days: 7,
    priceCoins: 500,
    priceUsdt: 0.5,
    perks: "\u06A9\u0627\u0631\u0645\u0632\u062F \u0645\u06CC\u0632\u0647\u0627 \u06F1\u066A \u0628\u0647\u200C\u062C\u0627\u06CC \u06F1\u06F0\u066A + \u0646\u0634\u0627\u0646 \u0637\u0644\u0627\u06CC\u06CC VIP"
  },
  vip_30d: {
    id: "vip_30d",
    title: "\u0628\u0633\u062A\u0647 VIP \u0645\u0627\u0647\u0627\u0646\u0647 (\u06F3\u06F0 \u0631\u0648\u0632\u0647)",
    days: 30,
    priceCoins: 1500,
    priceUsdt: 1.5,
    badge: "\u0645\u062D\u0628\u0648\u0628",
    highlight: true,
    perks: "\u06A9\u0627\u0631\u0645\u0632\u062F \u06F1\u066A \u062A\u0645\u0627\u0645 \u0645\u06CC\u0632\u0647\u0627 + \u0627\u0648\u0644\u0648\u06CC\u062A \u0627\u062A\u0627\u0642 \u0648 \u0639\u06CC\u0646\u06A9 \u0648\u06CC\u0698\u0647"
  },
  vip_90d: {
    id: "vip_90d",
    title: "\u0628\u0633\u062A\u0647 VIP \u0641\u0635\u0644\u06CC (\u06F9\u06F0 \u0631\u0648\u0632\u0647)",
    days: 90,
    priceCoins: 3500,
    priceUsdt: 3.5,
    badge: "\u0628\u0647\u200C\u0635\u0631\u0641\u0647",
    perks: "\u06F3 \u0645\u0627\u0647 \u06A9\u0627\u0631\u0645\u0632\u062F \u06F1\u066A + \u062A\u0627\u062C VIP \u0648 \u062F\u0633\u062A\u0631\u0633\u06CC \u06A9\u0627\u0645\u0644 \u0627\u0645\u06A9\u0627\u0646\u0627\u062A"
  }
};
var SERVER_WHEEL_PRIZES = [
  { id: "p1", label: "\u06F5 \u0633\u06A9\u0647", type: "COINS", value: 5, color: "#0d4f40" },
  { id: "p2", label: "\u0627\u0633\u06A9\u06CC\u0646 \u06F7 \u0631\u0648\u0632\u0647", type: "SKIN_7D", value: 7, color: "#3e276b" },
  { id: "p3", label: "\u06F1\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 10, color: "#145340" },
  { id: "p4", label: "\u06F3 \u0631\u0648\u0632 VIP", type: "VIP_3D", value: 3, color: "#785113" },
  { id: "p5", label: "\u06F2\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 20, color: "#0b4437" },
  { id: "p6", label: "\u06F1 \u062A\u0648\u06A9\u0631", type: "USDT", value: 1, color: "#10625b" },
  { id: "p7", label: "\u06F3\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 30, color: "#5f3b0c" },
  { id: "p8", label: "\u06F5\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 50, color: "#845916" }
];
var I18N_DIR = path2.resolve(DATA_DIR, "i18n");
var APP_CONFIG_PATH = path2.resolve(DATA_DIR, "app-config.json");
var DEFAULT_APP_CONFIG = {
  app: {
    latestVersionCode: 7,
    latestVersionName: "1.0.3",
    apkUrl: "https://shelem.ccmaker.ir/download/app-release.apk",
    playStoreUrl: "",
    forceUpdate: false,
    notes: "\u0646\u0633\u062E\u0647 1.0.3: \u062F\u0627\u0646\u0644\u0648\u062F\u0631 \u062A\u0635\u0627\u0648\u06CC\u0631 \u067E\u06CC\u0634 \u0627\u0632 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC (\u0644\u0648\u062F \u0633\u0631\u06CC\u0639 \u0648 \u0622\u0641\u0644\u0627\u06CC\u0646)\u060C \u062A\u0627\u06CC\u0645\u0631 \u062A\u0639\u0648\u06CC\u0636 \u0632\u0645\u06CC\u0646 \u06F3\u06F5 \u062B\u0627\u0646\u06CC\u0647\u060C \u0631\u0641\u0639 \u06A9\u0631\u0634 \u0646\u0633\u062E\u0647 React\u060C \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0648\u0627\u0642\u0639\u06CC\u060C \u062A\u0645\u0627\u0633 \u062A\u0635\u0648\u06CC\u0631\u06CC WebRTC\u060C \u062A\u0631\u062C\u0645\u0647 \u06A9\u0627\u0645\u0644 \u0627\u0646\u06AF\u0644\u06CC\u0633\u06CC"
  },
  wheelPrizes: [
    { id: "p1", label: "\u06F5 \u0633\u06A9\u0647", type: "COINS", value: 5, color: "#0d4f40" },
    { id: "p2", label: "\u0627\u0633\u06A9\u06CC\u0646 \u06F7 \u0631\u0648\u0632\u0647", type: "SKIN_7D", value: 7, color: "#3e276b" },
    { id: "p3", label: "\u06F1\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 10, color: "#145340" },
    { id: "p4", label: "\u06F3 \u0631\u0648\u0632 VIP", type: "VIP_3D", value: 3, color: "#785113" },
    { id: "p5", label: "\u06F2\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 20, color: "#0b4437" },
    { id: "p6", label: "\u06F1 \u062A\u0648\u06A9\u0631", type: "USDT", value: 1, color: "#10625b" },
    { id: "p7", label: "\u06F3\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 30, color: "#5f3b0c" },
    { id: "p8", label: "\u06F5\u06F0 \u0633\u06A9\u0647", type: "COINS", value: 50, color: "#845916" }
  ],
  dailyStreakCoins: [5, 5, 5, 5, 5, 15, 15, 15, 15, 15, 50, 50, 50, 50, 100]
};
function loadOwnerAppConfig() {
  let parsed = null;
  try {
    if (fs2.existsSync(APP_CONFIG_PATH)) {
      parsed = JSON.parse(fs2.readFileSync(APP_CONFIG_PATH, "utf8"));
    }
  } catch {
    parsed = null;
  }
  const merged = {
    ...DEFAULT_APP_CONFIG,
    ...parsed && typeof parsed === "object" ? parsed : {},
    app: { ...DEFAULT_APP_CONFIG.app, ...parsed && parsed.app || {} }
  };
  if (!Array.isArray(merged.wheelPrizes) || merged.wheelPrizes.length === 0) {
    merged.wheelPrizes = DEFAULT_APP_CONFIG.wheelPrizes;
  }
  if (!Array.isArray(merged.dailyStreakCoins) || merged.dailyStreakCoins.length === 0) {
    merged.dailyStreakCoins = DEFAULT_APP_CONFIG.dailyStreakCoins;
  }
  return merged;
}
var OWNER_CONFIG = loadOwnerAppConfig();
SERVER_WHEEL_PRIZES = OWNER_CONFIG.wheelPrizes;
function refreshOwnerConfig() {
  OWNER_CONFIG = loadOwnerAppConfig();
  SERVER_WHEEL_PRIZES = OWNER_CONFIG.wheelPrizes;
}
var DEFAULT_AVATAR_POOL = ["/assets/av-1.webp", "/assets/av-2.webp", "/assets/av-3.webp"];
var defaultAvatarFor = (userId) => {
  let h = 2166136261;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return DEFAULT_AVATAR_POOL[(h >>> 0) % DEFAULT_AVATAR_POOL.length];
};
var avatarOf = (acc) => {
  if (!acc) return "";
  return acc.avatarUrl || (acc.userId ? defaultAvatarFor(acc.userId) : "");
};
var SYSTEM_ACCOUNTS = /* @__PURE__ */ new Set([
  "TREASURY",
  "TRON_BRIDGE",
  "LIQUIDITY_POOL",
  "MATCH_ESCROW",
  "P2P_ESCROW",
  "LEAGUE_POOL",
  "FIAT_GATEWAY",
  "MARKET_VAULT",
  "SUPPORT_VAULT"
]);
var SYSTEM_LABELS = {
  TREASURY: "\u062E\u0632\u0627\u0646\u0647 \u0645\u0631\u06A9\u0632\u06CC \u062A\u0648\u06A9\u0631",
  TRON_BRIDGE: "\u067E\u0644 \u0634\u0628\u06A9\u0647 \u062A\u0631\u0648\u0646 (TRC-20)",
  LIQUIDITY_POOL: "\u0627\u0633\u062A\u062E\u0631 \u0646\u0642\u062F\u06CC\u0646\u06AF\u06CC \u062A\u0628\u062F\u06CC\u0644",
  MATCH_ESCROW: "\u0635\u0646\u062F\u0648\u0642 \u0627\u0645\u0627\u0646\u062A \u0645\u06CC\u0632 \u0628\u0627\u0632\u06CC",
  P2P_ESCROW: "\u0635\u0646\u062F\u0648\u0642 \u0627\u0645\u0627\u0646\u062A \u0645\u0639\u0627\u0645\u0644\u0627\u062A P2P",
  LEAGUE_POOL: "\u0635\u0646\u062F\u0648\u0642 \u062C\u0648\u0627\u06CC\u0632 \u0644\u06CC\u06AF",
  FIAT_GATEWAY: "\u062F\u0631\u06AF\u0627\u0647 \u0628\u0627\u0646\u06A9\u06CC \u0634\u0627\u067E\u0631\u06A9",
  MARKET_VAULT: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u062A\u0648\u06A9\u0631",
  SUPPORT_VAULT: "\u0648\u0627\u062D\u062F \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0648 \u0622\u0646\u062A\u06CC\u200C\u0686\u06CC\u062A"
};
function makeWalletAddress(seed) {
  const digest = crypto3.createHash("sha256").update(seed).digest("hex").toUpperCase();
  return `SHLM${digest.slice(0, 26)}`;
}
function getFaDateString(ts) {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
}
function computeTxHash(prevHash, blockHeight, fromAccount, toAccount, asset, amount, timestamp) {
  return crypto3.createHash("sha256").update(`${prevHash}|${blockHeight}|${fromAccount}|${toAccount}|${asset}|${amount}|${timestamp}`).digest("hex");
}
function hashSecret(secret) {
  const salt = crypto3.randomBytes(16).toString("hex");
  const derived = crypto3.scryptSync(secret, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifySecret(secret, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = crypto3.scryptSync(secret, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto3.timingSafeEqual(expected, actual);
}
function createInitialDb() {
  const db2 = {
    accounts: {},
    handleIndex: {},
    walletIndex: {},
    sessions: {},
    transactions: [],
    usedCryptoTxIds: [],
    claimedDailyByUser: {},
    dailyStreakByUser: {},
    adWatchesByUser: {},
    adRespinCredits: {},
    dailyReferralByUser: {},
    activeEscrowsByUser: {},
    claimedWheelByUser: {},
    claimedLeagueByUser: {},
    tables: {},
    cheatReports: [],
    p2pOrders: [],
    rooms: {},
    roomBans: {},
    notifications: [],
    directMessages: [],
    supportTickets: []
  };
  return db2;
}
function loadDb() {
  try {
    if (fs2.existsSync(DB_PATH)) {
      const raw = fs2.readFileSync(DB_PATH, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && parsed.accounts && Array.isArray(parsed.transactions)) {
        return {
          accounts: parsed.accounts,
          handleIndex: parsed.handleIndex || {},
          walletIndex: parsed.walletIndex || {},
          sessions: parsed.sessions || {},
          transactions: parsed.transactions,
          usedCryptoTxIds: parsed.usedCryptoTxIds || [],
          claimedDailyByUser: parsed.claimedDailyByUser || {},
          dailyStreakByUser: parsed.dailyStreakByUser || {},
          adWatchesByUser: parsed.adWatchesByUser || {},
          adRespinCredits: parsed.adRespinCredits || {},
          dailyReferralByUser: parsed.dailyReferralByUser || {},
          activeEscrowsByUser: parsed.activeEscrowsByUser || {},
          claimedWheelByUser: parsed.claimedWheelByUser || {},
          claimedLeagueByUser: parsed.claimedLeagueByUser || {},
          tables: parsed.tables || {},
          cheatReports: parsed.cheatReports || [],
          p2pOrders: Array.isArray(parsed.p2pOrders) ? parsed.p2pOrders : [],
          rooms: parsed.rooms || {},
          roomBans: parsed.roomBans || {},
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          directMessages: Array.isArray(parsed.directMessages) ? parsed.directMessages : [],
          supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : []
        };
      }
    }
  } catch {
  }
  const initial = createInitialDb();
  saveDb(initial);
  return initial;
}
function saveDb(db2) {
  if (!fs2.existsSync(DATA_DIR)) {
    fs2.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs2.writeFileSync(tmpPath, JSON.stringify(db2, null, 2), "utf8");
  fs2.renameSync(tmpPath, DB_PATH);
}
var db = loadDb();
function getAccountLabel(accountId) {
  if (SYSTEM_LABELS[accountId]) return SYSTEM_LABELS[accountId];
  const acc = db.accounts[accountId];
  return acc ? acc.handle : accountId;
}
function appendDoubleEntryTx(params) {
  const { type, titleFa, asset, amount, fee = 0, fromAccount, toAccount, note, externalTxId } = params;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("\u0645\u0628\u0644\u063A \u062A\u0631\u0627\u06A9\u0646\u0634 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.");
  }
  if (!Number.isFinite(fee) || fee < 0) {
    throw new Error("\u06A9\u0627\u0631\u0645\u0632\u062F \u062A\u0631\u0627\u06A9\u0646\u0634 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.");
  }
  if (fromAccount === toAccount) {
    throw new Error("\u062D\u0633\u0627\u0628 \u0645\u0628\u062F\u0623 \u0648 \u0645\u0642\u0635\u062F \u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u06CC\u06A9\u0633\u0627\u0646 \u0628\u0627\u0634\u0646\u062F.");
  }
  if (!SYSTEM_ACCOUNTS.has(fromAccount)) {
    const sender = db.accounts[fromAccount];
    if (!sender) throw new Error("\u062D\u0633\u0627\u0628 \u0645\u0628\u062F\u0623 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F.");
    const totalDebit = amount + fee;
    if (asset === "COINS") {
      if (sender.coins < totalDebit) throw new Error("\u0645\u0648\u062C\u0648\u062F\u06CC \u0633\u06A9\u0647 \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A.");
      sender.coins = Math.round((sender.coins - totalDebit) * 100) / 100;
    } else {
      if (sender.usdt < totalDebit) throw new Error("\u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0648\u06A9\u0631 \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A.");
      sender.usdt = Math.round((sender.usdt - totalDebit) * 1e3) / 1e3;
    }
  }
  if (!SYSTEM_ACCOUNTS.has(toAccount)) {
    const receiver = db.accounts[toAccount];
    if (!receiver) throw new Error("\u062D\u0633\u0627\u0628 \u0645\u0642\u0635\u062F \u06CC\u0627\u0641\u062A \u0646\u0634\u062F.");
    if (asset === "COINS") {
      receiver.coins = Math.round((receiver.coins + amount) * 100) / 100;
    } else {
      receiver.usdt = Math.round((receiver.usdt + amount) * 1e3) / 1e3;
    }
  }
  const lastTx = db.transactions[db.transactions.length - 1];
  const prevHash = lastTx ? lastTx.txHash : "0".repeat(64);
  const blockHeight = (lastTx?.blockHeight ?? 0) + 1;
  const timestamp = Date.now();
  const txHash = computeTxHash(prevHash, blockHeight, fromAccount, toAccount, asset, amount, timestamp);
  const tx = {
    id: `tx_${timestamp}_${crypto3.randomBytes(3).toString("hex")}`,
    blockHeight,
    txHash,
    prevHash,
    timestamp,
    dateFa: getFaDateString(timestamp),
    type,
    titleFa,
    asset,
    amount,
    fee,
    fromAccount,
    toAccount,
    fromLabel: getAccountLabel(fromAccount),
    toLabel: getAccountLabel(toAccount),
    note,
    externalTxId,
    status: "CONFIRMED"
  };
  db.transactions.push(tx);
  if (db.transactions.length > 2e3) {
    db.transactions = db.transactions.slice(-2e3);
  }
  saveDb(db);
  return tx;
}
function getUserTransactionsView(userId) {
  return db.transactions.filter((tx) => tx.fromAccount === userId || tx.toAccount === userId).slice().reverse().map((tx) => {
    const isCredit = tx.toAccount === userId;
    return {
      id: tx.id,
      blockHeight: tx.blockHeight,
      txHash: tx.txHash,
      timestamp: tx.timestamp,
      dateFa: tx.dateFa,
      type: tx.type,
      titleFa: tx.titleFa,
      currency: tx.asset,
      amountDelta: isCredit ? tx.amount : -tx.amount,
      fee: tx.fee,
      counterparty: isCredit ? tx.fromLabel : tx.toLabel,
      direction: isCredit ? "IN" : "OUT",
      note: tx.note,
      status: tx.status
    };
  });
}
function normalizePhone(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("98") && digits.length >= 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    log.log("security", "auth_missing_token", reqMeta(req), { throttleMs: 5e3 });
    res.status(401).json({ error: "\u0646\u0634\u0633\u062A \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F." });
    return;
  }
  const session = db.sessions[token];
  if (!session || session.expiresAt <= Date.now()) {
    if (session) {
      delete db.sessions[token];
      saveDb(db);
    }
    log.log("security", "auth_invalid_token", { ...reqMeta(req), expired: Boolean(session) }, { throttleMs: 5e3 });
    res.status(401).json({ error: "\u0646\u0634\u0633\u062A \u0634\u0645\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A." });
    return;
  }
  const account = db.accounts[session.userId];
  if (!account) {
    log.log("security", "auth_account_missing", reqMeta(req), { throttleMs: 5e3 });
    res.status(401).json({ error: "\u062D\u0633\u0627\u0628 \u06A9\u0627\u0631\u0628\u0631\u06CC \u062F\u0631 \u0633\u0631\u0648\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
    return;
  }
  account.lastActiveAt = Date.now();
  const rawPing = Number(req.headers["x-client-ping"]);
  if (Number.isFinite(rawPing) && rawPing > 0 && rawPing <= 2e3) {
    account.pingMs = Math.round(rawPing);
    account.pingUpdatedAt = Date.now();
  }
  req.authAccount = account;
  req.authToken = token;
  next();
}
function pruneExpiredSessions() {
  const now = Date.now();
  for (const [tok, sess] of Object.entries(db.sessions)) {
    if (!sess || sess.expiresAt <= now || !db.accounts[sess.userId]) {
      delete db.sessions[tok];
    }
  }
}
var ROOM_SEAT_STALE_MS = 18e4;
var ROOM_INVITE_STALE_MS = 9e4;
var ROOM_READY_TIMEOUT_MS = 6e4;
function roomLogTimeLabel(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function addRoomBan(roomId, userId) {
  if (!db.roomBans) db.roomBans = {};
  if (!db.roomBans[roomId]) db.roomBans[roomId] = {};
  db.roomBans[roomId][userId] = Date.now();
}
function clearRoomBans(roomId) {
  if (db.roomBans && db.roomBans[roomId]) delete db.roomBans[roomId];
}
function pruneStaleRoomsAndSeats(activeMatchRoomIds) {
  const now = Date.now();
  let changed = false;
  for (const [roomId, room] of Object.entries(db.rooms)) {
    if (!room || room.status === "closed") {
      delete db.rooms[roomId];
      clearRoomBans(roomId);
      log.log("room", "room_deleted", { roomId, reason: "closed" });
      changed = true;
      continue;
    }
    if (room.status === "playing") {
      const hasLiveMatch = activeMatchRoomIds ? activeMatchRoomIds.has(roomId) : false;
      if (!hasLiveMatch && now - (room.updatedAt || room.createdAt) > 45e3) {
        delete db.rooms[roomId];
        clearRoomBans(roomId);
        log.log("room", "room_deleted", { roomId, reason: "playing_no_live_match", tierId: room.tierId });
        changed = true;
      }
      continue;
    }
    for (const seat of room.seats) {
      if (seat.userId) {
        const lastSeen = seat.lastSeenAt || room.updatedAt || room.createdAt || 0;
        const accExists = Boolean(db.accounts[seat.userId]);
        if (!accExists || now - lastSeen > ROOM_SEAT_STALE_MS) {
          const staleUid = seat.userId;
          if (room.seatInviters && seat.userId) {
            delete room.seatInviters[seat.userId];
          }
          seat.userId = null;
          seat.ready = false;
          seat.lastSeenAt = void 0;
          seat.joinedAt = void 0;
          log.log("room", "room_seat_stale", {
            roomId,
            uid: staleUid,
            seat: seat.seat,
            ageMs: now - lastSeen,
            accountMissing: !accExists
          });
          changed = true;
        }
      } else if (seat.invitedUserId) {
        const invAt = seat.invitedAt || room.updatedAt || room.createdAt || 0;
        if (!db.accounts[seat.invitedUserId] || now - invAt > ROOM_INVITE_STALE_MS) {
          seat.invitedUserId = null;
          seat.invitedBy = null;
          seat.invitedAt = void 0;
          changed = true;
        }
      }
    }
    const filledSeats = room.seats.filter((s) => Boolean(s.userId));
    if (filledSeats.length === 4) {
      if (!room.readyDeadline) {
        room.readyDeadline = now + ROOM_READY_TIMEOUT_MS;
        log.log("room", "room_ready_deadline_armed", {
          roomId,
          deadline: new Date(room.readyDeadline).toISOString()
        });
        changed = true;
      } else if (now >= room.readyDeadline) {
        for (const seat of room.seats) {
          if (!seat.userId || seat.ready) continue;
          const uid = seat.userId;
          const acc = db.accounts[uid];
          addRoomBan(roomId, uid);
          log.log("room", "room_ready_timeout_kick", { roomId, uid, seat: seat.seat });
          if (room.seatInviters && uid) delete room.seatInviters[uid];
          if (room.mediaVotes && room.mediaVotes[uid] !== void 0) delete room.mediaVotes[uid];
          seat.userId = null;
          seat.ready = false;
          seat.lastSeenAt = void 0;
          seat.joinedAt = void 0;
          seat.mediaVote = void 0;
          seat.invitedUserId = null;
          seat.invitedBy = null;
          seat.invitedAt = void 0;
          if (!room.messages) room.messages = [];
          room.messages.push({
            id: `rm_${now}_${crypto3.randomBytes(2).toString("hex")}`,
            userId: "system",
            sender: "\u0633\u06CC\u0633\u062A\u0645",
            text: `\xAB${acc?.displayName || "\u0628\u0627\u0632\u06CC\u06A9\u0646"}\xBB \u062A\u06CC\u06A9 \u0622\u0645\u0627\u062F\u06AF\u06CC \u0646\u0632\u062F \u0648 \u0627\u0632 \u0645\u06CC\u0632 \u062E\u0627\u0631\u062C \u0634\u062F.`,
            kind: "kick",
            time: roomLogTimeLabel(now)
          });
          if (room.messages.length > 60) room.messages.splice(0, room.messages.length - 60);
        }
        room.readyDeadline = void 0;
        changed = true;
      }
    } else if (room.readyDeadline) {
      room.readyDeadline = void 0;
      changed = true;
    }
    const occupiedSeats = room.seats.filter((s) => Boolean(s.userId));
    if (occupiedSeats.length === 0) {
      delete db.rooms[roomId];
      clearRoomBans(roomId);
      log.log("room", "room_deleted", { roomId, reason: "all_seats_empty", tierId: room.tierId });
      changed = true;
      continue;
    }
    if (!occupiedSeats.some((s) => s.userId === room.hostUserId)) {
      room.hostUserId = occupiedSeats[0].userId;
      changed = true;
    }
  }
  if (changed) {
    saveDb(db);
  }
  return changed;
}
function createRateLimiter(windowMs, maxRequests) {
  const hits = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      log.log("security", "rate_limited", { ...reqMeta(req), count: entry.count, windowMs }, { throttleMs: 3e3 });
      res.status(429).json({ error: "\u062A\u0639\u062F\u0627\u062F \u062F\u0631\u062E\u0648\u0627\u0633\u062A\u200C\u0647\u0627 \u0628\u06CC\u0634 \u0627\u0632 \u062D\u062F \u0645\u062C\u0627\u0632 \u0627\u0633\u062A. \u0644\u0637\u0641\u0627\u064B \u06A9\u0645\u06CC \u0628\u0639\u062F \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
      return;
    }
    next();
  };
}
function isAccountVipActive(account) {
  if (!account.isVip) return false;
  if (typeof account.vipExpiresAt === "number" && account.vipExpiresAt > 0 && account.vipExpiresAt <= Date.now()) {
    account.isVip = false;
    return false;
  }
  return true;
}
function ensureAccountProgressDefaults(account) {
  if (typeof account.level !== "number" || !Number.isFinite(account.level) || account.level < 0) {
    account.level = 0;
  }
  if (typeof account.xp !== "number" || !Number.isFinite(account.xp) || account.xp < 0) {
    account.xp = 0;
  }
  if (typeof account.defaultWins !== "number") account.defaultWins = 0;
  if (typeof account.defaultLosses !== "number") account.defaultLosses = 0;
  if (!account.leaguePoints) {
    account.leaguePoints = { weekly: 0, monthly: 0, seasonal: 0 };
  }
  if (typeof account.verifiedReferrals !== "number") account.verifiedReferrals = 0;
  if (typeof account.pendingReferrals !== "number") account.pendingReferrals = 0;
  if (!Array.isArray(account.unlockedHonors)) account.unlockedHonors = [];
  if (!Array.isArray(account.claimedHonorRewards)) account.claimedHonorRewards = [];
  if (!Array.isArray(account.ownedSkins) || account.ownedSkins.length === 0) {
    account.ownedSkins = ["none", "gold_shades", "thug_glasses", "heart_glasses"];
  }
  if (!account.activeSkin || !SKIN_PRICE_CATALOG[account.activeSkin]) {
    account.activeSkin = "none";
  }
}
function serializeAccountProgress(account) {
  ensureAccountProgressDefaults(account);
  const level = account.level;
  const xpNext = getXpRequiredForLevel(level);
  const xp = Math.min(xpNext - 1, Math.max(0, Math.floor(account.xp)));
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const streak = db.dailyStreakByUser[account.userId];
  const trialActive = typeof account.trialSkinExpiresAt === "number" && account.trialSkinExpiresAt > Date.now();
  const activeSkin = account.activeSkin && (account.ownedSkins.includes(account.activeSkin) || isAccountVipActive(account) || trialActive && (!account.trialSkinId || account.trialSkinId === account.activeSkin)) ? account.activeSkin : "none";
  const verifiedRefs = account.verifiedReferrals;
  const pendingRefs = account.pendingReferrals;
  return {
    level,
    xp,
    xpNext,
    defaultWins: account.defaultWins,
    defaultLosses: account.defaultLosses,
    leaguePoints: { ...account.leaguePoints },
    verifiedReferrals: verifiedRefs,
    pendingReferrals: pendingRefs,
    referralCode: account.handle.replace(/^@/, "").toUpperCase().slice(0, 8) || "SHAH1405",
    referralEarnings: verifiedRefs * 150 + pendingRefs * 50,
    unlockedHonors: [...account.unlockedHonors],
    claimedHonorRewards: [...account.claimedHonorRewards],
    ownedSkins: [...account.ownedSkins],
    activeSkin,
    trialSkinId: trialActive ? account.trialSkinId || null : null,
    trialSkinExpiresAt: trialActive ? account.trialSkinExpiresAt || null : null,
    dailyStreakDay: streak?.day ?? 1,
    dailyClaimedDays: streak?.claimedDays ?? [],
    lastDailyClaimDate: streak?.lastClaimDate ?? null,
    lastPlayedDate: streak?.lastPlayedDate ?? null,
    dailyClaimedToday: streak?.lastClaimDate === today,
    canSpinToday: db.claimedWheelByUser[account.userId] !== today,
    adRespinCredits: db.adRespinCredits[account.userId] || 0
  };
}
function unlockHonorIfEligible(account, honorId, rewardCoins = 0) {
  ensureAccountProgressDefaults(account);
  if (account.unlockedHonors.includes(honorId)) return false;
  account.unlockedHonors.push(honorId);
  if (rewardCoins > 0 && !account.claimedHonorRewards.includes(honorId)) {
    account.claimedHonorRewards.push(honorId);
    appendDoubleEntryTx({
      type: "REFERRAL_BONUS",
      titleFa: "\u067E\u0627\u062F\u0627\u0634 \u0645\u062F\u0627\u0644 \u0631\u0641\u06CC\u0642 \u0628\u0627\u0648\u0641\u0627 (\u06F2\u06F5 \u062F\u0639\u0648\u062A \u0645\u0648\u0641\u0642)",
      asset: "COINS",
      amount: rewardCoins,
      fromAccount: "TREASURY",
      toAccount: account.userId
    });
  }
  return true;
}
function applyServerMatchProgress(account, tableId, won) {
  ensureAccountProgressDefaults(account);
  const rule = tableId ? DEFAULT_TABLE_XP_RULES[tableId] : void 0;
  if (!rule) {
    return { xpGained: 0, leveledUp: false, ...serializeAccountProgress(account) };
  }
  const xpGained = won ? rule.win : rule.loss;
  const prevLevel = account.level;
  let level = prevLevel;
  let xp = account.xp + xpGained;
  while (xp >= getXpRequiredForLevel(level)) {
    xp -= getXpRequiredForLevel(level);
    level += 1;
  }
  account.level = level;
  account.xp = xp;
  if (won) account.defaultWins += 1;
  else account.defaultLosses += 1;
  account.leaguePoints.weekly += xpGained;
  account.leaguePoints.monthly += xpGained;
  account.leaguePoints.seasonal += xpGained;
  if (account.defaultWins >= 100) unlockHonorIfEligible(account, "wins_100");
  if (account.defaultWins >= 500) unlockHonorIfEligible(account, "wins_500");
  if (account.defaultWins >= 1e3) unlockHonorIfEligible(account, "wins_1000");
  if (level >= 1 && account.referredByUserId && !account.referralVerifiedPaid) {
    const referrer = db.accounts[account.referredByUserId];
    if (referrer) {
      ensureAccountProgressDefaults(referrer);
      account.referralVerifiedPaid = true;
      referrer.pendingReferrals = Math.max(0, referrer.pendingReferrals - 1);
      referrer.verifiedReferrals = referrer.verifiedReferrals + 1;
      appendDoubleEntryTx({
        type: "REFERRAL_BONUS",
        titleFa: `\u062A\u0627\u06CC\u06CC\u062F \u062F\u0639\u0648\u062A \u062F\u0648\u0633\u062A (${account.handle}) \u067E\u0633 \u0627\u0632 \u0633\u0637\u062D \u06F1`,
        asset: "COINS",
        amount: REFERRAL_VERIFIED_REMAINING_COINS,
        fromAccount: "TREASURY",
        toAccount: referrer.userId
      });
      if (referrer.verifiedReferrals >= REFERRAL_LOYAL_FRIEND_TARGET) {
        unlockHonorIfEligible(referrer, "loyal_friend", REFERRAL_LOYAL_FRIEND_BONUS_COINS);
      }
    }
  }
  return {
    xpGained,
    leveledUp: level > prevLevel,
    ...serializeAccountProgress(account)
  };
}
function sanitizeTableForClient(table) {
  const { passwordHash, password, ...safe } = table;
  let playersOnline = 0;
  for (const room of Object.values(db.rooms)) {
    if (room.tierId === table.id && room.status !== "closed") {
      playersOnline += room.seats.filter((s) => Boolean(s.userId)).length;
    }
  }
  return {
    ...safe,
    isPublic: Boolean(table.isPublic),
    hasPassword: Boolean(passwordHash || password),
    playersOnline,
    maxPlayers: 4
  };
}
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self)");
    next();
  });
  app.use(express.json({ limit: "2mb" }));
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      try {
        const status = res.statusCode;
        const meta = reqMeta(req);
        if (status >= 500) {
          log.log("support", "http_5xx", { ...meta, status, ms: Date.now() - startedAt }, { throttleMs: 1e3 });
        } else if (status === 401 || status === 403 || status === 429) {
          log.log("security", "http_denied", { ...meta, status }, { throttleMs: 2e3 });
        } else if (status >= 400) {
          log.log("dev", "http_4xx", { ...meta, status }, { throttleMs: 2e3 });
        }
      } catch {
      }
    });
    next();
  });
  const authRateLimit = createRateLimiter(6e4, 30);
  const financeRateLimit = createRateLimiter(6e4, 45);
  app.get("/healthz", (_req, res) => {
    res.json({ ok: true, users: Object.keys(db.accounts).length, timestamp: Date.now() });
  });
  app.post("/api/support/tickets", requireAuth, (req, res) => {
    const account = req.authAccount;
    const { subject, message } = req.body || {};
    const cleanSubject = String(subject || "").trim().slice(0, 120);
    const cleanMessage = String(message || "").trim().slice(0, 2e3);
    if (cleanSubject.length < 2 || cleanMessage.length < 3) {
      res.status(400).json({ error: "\u0645\u0648\u0636\u0648\u0639 \u0648 \u0645\u062A\u0646 \u067E\u06CC\u0627\u0645 \u0631\u0627 \u06A9\u0627\u0645\u0644 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
      return;
    }
    const ticket = {
      id: `tkt_${Date.now()}_${crypto3.randomBytes(3).toString("hex")}`,
      userId: account.userId,
      handle: account.handle,
      subject: cleanSubject,
      message: cleanMessage,
      status: "OPEN",
      createdAt: Date.now(),
      replies: []
    };
    db.supportTickets.push(ticket);
    if (db.supportTickets.length > 1e3) {
      db.supportTickets.splice(0, db.supportTickets.length - 1e3);
    }
    pushNotification(account.userId, {
      type: "INFO",
      message: `\u062A\u06CC\u06A9\u062A \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0634\u0645\u0627 \u0628\u0627 \u0634\u0645\u0627\u0631\u0647 ${ticket.id} \u062B\u0628\u062A \u0634\u062F \u0648 \u062A\u0648\u0633\u0637 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0628\u0631\u0631\u0633\u06CC \u0645\u06CC\u200C\u0634\u0648\u062F.`
    });
    saveDb(db);
    log.log("support", "ticket_created", {
      ticketId: ticket.id,
      uid: account.userId,
      subject: cleanSubject,
      messageLen: cleanMessage.length
    });
    res.json({
      ticket: { id: ticket.id, status: ticket.status, createdAt: ticket.createdAt },
      message: "\u062A\u06CC\u06A9\u062A \u0634\u0645\u0627 \u062B\u0628\u062A \u0634\u062F \u0648 \u062A\u0648\u0633\u0637 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0628\u0631\u0631\u0633\u06CC \u0645\u06CC\u200C\u0634\u0648\u062F."
    });
  });
  app.get("/api/support/tickets", requireAuth, (req, res) => {
    const account = req.authAccount;
    const tickets = db.supportTickets.filter((t) => t.userId === account.userId).slice(-50).reverse();
    res.json({ tickets });
  });
  app.get("/api/app/config", (_req, res) => {
    refreshOwnerConfig();
    res.setHeader("Cache-Control", "no-cache");
    res.json({
      schemaVersion: "1.0.0",
      updatedAt: Date.now(),
      app: OWNER_CONFIG.app,
      wheelPrizes: OWNER_CONFIG.wheelPrizes,
      dailyStreakCoins: OWNER_CONFIG.dailyStreakCoins
    });
  });
  app.get("/api/khayyam/random", (req, res) => {
    const rawExclude = Number(req.query.exclude);
    const excludeId = Number.isFinite(rawExclude) && rawExclude > 0 ? Math.floor(rawExclude) : void 0;
    const rubai = pickRandomKhayyam(excludeId);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      rubai,
      count: KHAYYAM_RUBAIYAT.length
    });
  });
  app.get("/api/khayyam/list", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.json({
      count: KHAYYAM_RUBAIYAT.length,
      items: KHAYYAM_RUBAIYAT
    });
  });
  app.get("/api/i18n/:appKey?", (req, res) => {
    const appKey = String(req.params.appKey || "rn").toLowerCase().replace(/[^a-z0-9_-]/g, "") || "rn";
    const packs = {};
    let languages = [];
    try {
      if (fs2.existsSync(I18N_DIR)) {
        for (const f of fs2.readdirSync(I18N_DIR)) {
          const m = /^([a-z0-9_-]+)\.([a-z0-9_-]+)\.json$/i.exec(f);
          if (!m || m[1].toLowerCase() !== appKey) continue;
          const lang = m[2].toLowerCase();
          try {
            packs[lang] = JSON.parse(fs2.readFileSync(path2.join(I18N_DIR, f), "utf8"));
            languages.push(lang);
          } catch {
          }
        }
      }
    } catch {
    }
    languages = Array.from(new Set(languages)).sort(
      (a, b) => a === "fa" ? -1 : b === "fa" ? 1 : a.localeCompare(b)
    );
    const defaultLanguage = languages.includes("fa") ? "fa" : languages[0] || "fa";
    res.setHeader("Cache-Control", "no-cache");
    res.json({
      schemaVersion: "1.0.0",
      updatedAt: Date.now(),
      app: appKey,
      defaultLanguage,
      languages,
      packs
    });
  });
  app.get("/api/i18n/:appKey/:lang", (req, res) => {
    const appKey = String(req.params.appKey || "rn").toLowerCase().replace(/[^a-z0-9_-]/g, "") || "rn";
    const lang = String(req.params.lang || "fa").toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!lang) {
      res.status(400).json({ error: "Invalid language code" });
      return;
    }
    const filePath = path2.join(I18N_DIR, `${appKey}.${lang}.json`);
    if (!fs2.existsSync(filePath)) {
      res.status(404).json({ error: "Language pack not found", app: appKey, lang });
      return;
    }
    try {
      const pack = JSON.parse(fs2.readFileSync(filePath, "utf8"));
      const stat = fs2.statSync(filePath);
      res.setHeader("Cache-Control", "no-cache");
      res.json({
        schemaVersion: "1.0.0",
        app: appKey,
        lang,
        updatedAt: stat.mtimeMs,
        pack
      });
    } catch {
      res.status(500).json({ error: "Failed to read language pack" });
    }
  });
  const allowedOrigins = new Set(
    String(process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)
  );
  if (allowedOrigins.size > 0) {
    app.use((req, res, next) => {
      const origin = String(req.headers.origin || "");
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Client-Ping");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      }
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      next();
    });
  }
  app.post("/api/auth/session", authRateLimit, (req, res) => {
    try {
      const { userId, handle, displayName, phone, avatarUrl } = req.body;
      const sanitizeAvatarUrl = (raw) => {
        if (typeof raw !== "string") return void 0;
        const trimmed = raw.trim().slice(0, 300);
        if (!trimmed) return void 0;
        if (trimmed.startsWith("/")) return trimmed;
        try {
          const u = new URL(trimmed);
          if (u.protocol === "https:" || u.protocol === "http:") return trimmed;
        } catch {
          return void 0;
        }
        return void 0;
      };
      const safeAvatar = sanitizeAvatarUrl(avatarUrl);
      const cleanHandle = (handle || "").trim();
      if (!cleanHandle) {
        res.status(400).json({ error: "\u0648\u0627\u0631\u062F \u06A9\u0631\u062F\u0646 \u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0631\u0628\u0631\u06CC (@handle) \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." });
        return;
      }
      const rawNormalized = cleanHandle.startsWith("@") ? cleanHandle : `@${cleanHandle}`;
      if (!HANDLE_REGEX.test(rawNormalized)) {
        res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0628\u0627\u06CC\u062F \u06F5 \u062A\u0627 \u06F2\u06F4 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0627\u0646\u06AF\u0644\u06CC\u0633\u06CC\u060C \u0639\u062F\u062F \u06CC\u0627 _ \u0628\u0627\u0634\u062F." });
        return;
      }
      const normalizedHandle = rawNormalized;
      const lookupByHandle = db.handleIndex[normalizedHandle.toLowerCase()];
      const safeUserId = typeof userId === "string" && /^[A-Za-z0-9_-]{3,40}$/.test(userId.trim()) ? userId.trim() : void 0;
      const resolvedId = (safeUserId && db.accounts[safeUserId] ? safeUserId : void 0) || lookupByHandle || safeUserId || `usr_${crypto3.randomBytes(6).toString("hex")}`;
      const authHeader = req.headers.authorization || "";
      const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      const callerSession = bearerToken && db.sessions[bearerToken] && db.sessions[bearerToken].expiresAt > Date.now() ? db.sessions[bearerToken] : null;
      let account = db.accounts[resolvedId];
      let isNewAccount = false;
      if (!account) {
        isNewAccount = true;
        const walletAddress = makeWalletAddress(resolvedId);
        account = {
          userId: resolvedId,
          handle: normalizedHandle,
          displayName: (displayName || "\u0628\u0627\u0632\u06CC\u06A9\u0646 \u0634\u0644\u0645").trim().slice(0, 40),
          avatarUrl: safeAvatar,
          walletAddress,
          phone: phone ? normalizePhone(phone) : void 0,
          phoneVerified: false,
          isVip: false,
          coins: 0,
          usdt: 0,
          level: 0,
          xp: 0,
          defaultWins: 0,
          defaultLosses: 0,
          leaguePoints: { weekly: 0, monthly: 0, seasonal: 0 },
          verifiedReferrals: 0,
          pendingReferrals: 0,
          unlockedHonors: [],
          claimedHonorRewards: [],
          allowFriendSpectate: true,
          createdAt: Date.now()
        };
        db.accounts[resolvedId] = account;
        db.handleIndex[normalizedHandle.toLowerCase()] = resolvedId;
        db.walletIndex[walletAddress] = resolvedId;
        appendDoubleEntryTx({
          type: "GENESIS_ALLOCATION",
          titleFa: "\u0647\u062F\u06CC\u0647 \u062E\u0648\u0634\u200C\u0622\u0645\u062F\u06AF\u0648\u06CC\u06CC \u0639\u0636\u0648\u06CC\u062A \u062C\u062F\u06CC\u062F",
          asset: "COINS",
          amount: GENESIS_NEW_USER_COINS,
          fromAccount: "TREASURY",
          toAccount: resolvedId,
          note: "\u062B\u0628\u062A \u062E\u0648\u062F\u06A9\u0627\u0631 \u062F\u0631 \u062F\u0641\u062A\u0631 \u06A9\u0644 \u0633\u0631\u0648\u0631 (\u06F5\u06F0 \u0633\u06A9\u0647 \u062E\u0648\u0634\u200C\u0622\u0645\u062F\u06AF\u0648\u06CC\u06CC)"
        });
      } else if (callerSession && callerSession.userId === account.userId) {
        if (displayName && displayName.trim()) {
          account.displayName = displayName.trim().slice(0, 40);
        }
        if (safeAvatar) {
          account.avatarUrl = safeAvatar;
        }
        if (phone && phone.trim()) {
          account.phone = normalizePhone(phone);
        }
        if (account.allowFriendSpectate === void 0) {
          account.allowFriendSpectate = true;
        }
      }
      const accProg = serializeAccountProgress(account);
      account.lastActiveAt = Date.now();
      const vipActive = isAccountVipActive(account);
      pruneExpiredSessions();
      const token = crypto3.randomBytes(32).toString("hex");
      const now = Date.now();
      db.sessions[token] = {
        token,
        userId: account.userId,
        createdAt: now,
        expiresAt: now + 30 * 24 * 60 * 60 * 1e3
      };
      saveDb(db);
      log.log("session", isNewAccount ? "account_created" : "session_created", {
        ...reqMeta(req),
        uid: account.userId,
        handle: account.handle
      });
      res.json({
        token,
        account: {
          userId: account.userId,
          handle: account.handle,
          displayName: account.displayName,
          bio: account.bio || "",
          avatarUrl: avatarOf(account),
          phone: account.phone || "",
          phoneVerified: Boolean(account.phoneVerified),
          walletAddress: account.walletAddress,
          coins: account.coins,
          usdt: account.usdt,
          isVip: vipActive,
          vipExpiresAt: account.vipExpiresAt ?? null,
          gamesPlayed: (account.defaultWins || 0) + (account.defaultLosses || 0),
          wins: account.defaultWins || 0,
          losses: account.defaultLosses || 0,
          shelemCount: account.shelemCount || 0,
          allowFriendSpectate: account.allowFriendSpectate ?? true,
          invitePolicy: account.invitePolicy || "EVERYONE",
          inviteNotifyPolicy: account.inviteNotifyPolicy || "EVERYONE",
          ...accProg
        },
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u06CC\u062C\u0627\u062F \u0646\u0634\u0633\u062A" });
    }
  });
  app.get("/api/auth/session", requireAuth, (req, res) => {
    const account = req.authAccount;
    const vipActive = isAccountVipActive(account);
    res.json({
      account: {
        userId: account.userId,
        handle: account.handle,
        displayName: account.displayName,
        bio: account.bio || "",
        avatarUrl: avatarOf(account),
        phone: account.phone || "",
        phoneVerified: Boolean(account.phoneVerified),
        walletAddress: account.walletAddress,
        coins: account.coins,
        usdt: account.usdt,
        isVip: vipActive,
        vipExpiresAt: account.vipExpiresAt ?? null,
        gamesPlayed: (account.defaultWins || 0) + (account.defaultLosses || 0),
        wins: account.defaultWins || 0,
        losses: account.defaultLosses || 0,
        shelemCount: account.shelemCount || 0,
        allowFriendSpectate: account.allowFriendSpectate ?? true,
        invitePolicy: account.invitePolicy || "EVERYONE",
        inviteNotifyPolicy: account.inviteNotifyPolicy || "EVERYONE",
        ...serializeAccountProgress(account)
      }
    });
  });
  app.post("/api/auth/logout", requireAuth, (req, res) => {
    if (req.authToken && db.sessions[req.authToken]) {
      delete db.sessions[req.authToken];
      saveDb(db);
    }
    log.log("session", "logout", { ...reqMeta(req), uid: req.authAccount?.userId });
    res.json({ ok: true });
  });
  app.get("/api/wallet/summary", requireAuth, (req, res) => {
    const account = req.authAccount;
    res.json({
      walletAddress: account.walletAddress,
      coins: account.coins,
      usdt: account.usdt,
      transactions: getUserTransactionsView(account.userId)
    });
  });
  app.get("/api/wallet/transactions", requireAuth, (req, res) => {
    const account = req.authAccount;
    res.json({
      walletAddress: account.walletAddress,
      transactions: getUserTransactionsView(account.userId)
    });
  });
  app.post("/api/wallet/transfer", requireAuth, financeRateLimit, (req, res) => {
    try {
      const sender = req.authAccount;
      const { target, amount, asset = "COINS" } = req.body;
      const cleanTarget = (target || "").trim();
      const numAmount = Number(amount);
      if (!cleanTarget || !Number.isFinite(numAmount) || numAmount <= 0) {
        res.status(400).json({ error: "\u0645\u0642\u0635\u062F \u0648 \u0645\u0628\u0644\u063A \u0645\u0639\u062A\u0628\u0631 \u0648\u0627\u0631\u062F \u06A9\u0646\u06CC\u062F." });
        return;
      }
      if (asset !== "COINS" && asset !== "USDT") {
        res.status(400).json({ error: "\u0646\u0648\u0639 \u062F\u0627\u0631\u0627\u06CC\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      const maxTransfer = asset === "COINS" ? 1e6 : 1e5;
      if (numAmount > maxTransfer) {
        res.status(400).json({ error: "\u0645\u0628\u0644\u063A \u0627\u0646\u062A\u0642\u0627\u0644 \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0633\u0642\u0641 \u0645\u062C\u0627\u0632 \u0647\u0631 \u062A\u0631\u0627\u06A9\u0646\u0634 \u0627\u0633\u062A." });
        return;
      }
      const normalizedHandle = cleanTarget.startsWith("SHLM") ? cleanTarget : cleanTarget.startsWith("@") ? cleanTarget : `@${cleanTarget}`;
      let recipientId = db.walletIndex[cleanTarget] || db.handleIndex[normalizedHandle.toLowerCase()];
      if (recipientId === sender.userId) {
        res.status(400).json({ error: "\u0627\u0645\u06A9\u0627\u0646 \u0627\u0646\u062A\u0642\u0627\u0644 \u0628\u0647 \u06A9\u06CC\u0641 \u067E\u0648\u0644 \u062E\u0648\u062F\u062A\u0627\u0646 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
        return;
      }
      if (!recipientId) {
        if (cleanTarget.startsWith("SHLM")) {
          res.status(404).json({ error: "\u0622\u062F\u0631\u0633 \u06A9\u06CC\u0641 \u067E\u0648\u0644 \u0645\u0642\u0635\u062F \u062F\u0631 \u0634\u0628\u06A9\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
          return;
        }
        if (!HANDLE_REGEX.test(normalizedHandle)) {
          res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0631\u0628\u0631\u06CC \u06CC\u0627 \u0622\u062F\u0631\u0633 \u06A9\u06CC\u0641 \u067E\u0648\u0644 \u0645\u0642\u0635\u062F \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
          return;
        }
        recipientId = `usr_${crypto3.createHash("sha256").update(normalizedHandle.toLowerCase()).digest("hex").slice(0, 10)}`;
        const walletAddress = makeWalletAddress(recipientId);
        db.accounts[recipientId] = {
          userId: recipientId,
          handle: normalizedHandle,
          displayName: normalizedHandle.replace("@", ""),
          walletAddress,
          phoneVerified: false,
          isVip: false,
          coins: 0,
          usdt: 0,
          createdAt: Date.now()
        };
        db.handleIndex[normalizedHandle.toLowerCase()] = recipientId;
        db.walletIndex[walletAddress] = recipientId;
      }
      const tx = appendDoubleEntryTx({
        type: "TRANSFER",
        titleFa: `\u0627\u0646\u062A\u0642\u0627\u0644 \u062F\u0627\u0631\u0627\u06CC\u06CC \u0628\u0647 ${getAccountLabel(recipientId)}`,
        asset,
        amount: asset === "USDT" ? Math.round(numAmount * 1e3) / 1e3 : Math.round(numAmount * 100) / 100,
        fee: 0,
        fromAccount: sender.userId,
        toAccount: recipientId,
        note: `\u062B\u0628\u062A \u062F\u0631 \u0628\u0644\u0627\u06A9 #${(db.transactions[db.transactions.length - 1]?.blockHeight ?? 0) + 1}`
      });
      res.json({
        tx,
        coins: sender.coins,
        usdt: sender.usdt,
        transactions: getUserTransactionsView(sender.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u0642\u0627\u0644" });
    }
  });
  app.post("/api/wallet/exchange", requireAuth, (req, res) => {
    try {
      const account = req.authAccount;
      const { direction, amount } = req.body;
      const numAmount = Number(amount);
      const RATE = COINS_PER_USDT;
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        res.status(400).json({ error: "\u0645\u0628\u0644\u063A \u062A\u0628\u062F\u06CC\u0644 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      if (direction === "USDT_TO_COINS") {
        const coinsOut = Math.round(numAmount * RATE);
        appendDoubleEntryTx({
          type: "EXCHANGE_SWAP",
          titleFa: `\u067E\u0631\u062F\u0627\u062E\u062A ${numAmount} \u062A\u0648\u06A9\u0631 \u0628\u0631\u0627\u06CC \u062A\u0628\u062F\u06CC\u0644 \u0633\u06A9\u0647`,
          asset: "USDT",
          amount: numAmount,
          fromAccount: account.userId,
          toAccount: "LIQUIDITY_POOL",
          note: `\u0646\u0631\u062E \u06F1 \u062A\u0648\u06A9\u0631 = ${RATE.toLocaleString("en-US")} \u0633\u06A9\u0647`
        });
        appendDoubleEntryTx({
          type: "EXCHANGE_SWAP",
          titleFa: `\u062F\u0631\u06CC\u0627\u0641\u062A ${coinsOut.toLocaleString("en-US")} \u0633\u06A9\u0647 \u0627\u0632 \u0627\u0633\u062A\u062E\u0631 \u0646\u0642\u062F\u06CC\u0646\u06AF\u06CC`,
          asset: "COINS",
          amount: coinsOut,
          fromAccount: "LIQUIDITY_POOL",
          toAccount: account.userId,
          note: `\u062A\u0628\u062F\u06CC\u0644 \u0622\u0646\u06CC \u0631\u0648\u06CC \u062F\u0641\u062A\u0631 \u06A9\u0644 \u0633\u0631\u0648\u0631`
        });
      } else if (direction === "COINS_TO_USDT") {
        const usdtOut = Math.round(numAmount / RATE * 1e3) / 1e3;
        appendDoubleEntryTx({
          type: "EXCHANGE_SWAP",
          titleFa: `\u0641\u0631\u0648\u0634 ${numAmount.toLocaleString("en-US")} \u0633\u06A9\u0647 \u0628\u0647 \u0627\u0633\u062A\u062E\u0631`,
          asset: "COINS",
          amount: numAmount,
          fromAccount: account.userId,
          toAccount: "LIQUIDITY_POOL",
          note: `\u0646\u0631\u062E \u062A\u0633\u0648\u06CC\u0647 \u06F1 \u062A\u0648\u06A9\u0631 = ${RATE.toLocaleString("en-US")} \u0633\u06A9\u0647`
        });
        appendDoubleEntryTx({
          type: "EXCHANGE_SWAP",
          titleFa: `\u062F\u0631\u06CC\u0627\u0641\u062A ${usdtOut} \u062A\u0648\u06A9\u0631 \u0627\u0632 \u0627\u0633\u062A\u062E\u0631 \u0646\u0642\u062F\u06CC\u0646\u06AF\u06CC`,
          asset: "USDT",
          amount: usdtOut,
          fromAccount: "LIQUIDITY_POOL",
          toAccount: account.userId,
          note: `\u062A\u0633\u0648\u06CC\u0647 \u0641\u0648\u0631\u06CC \u0631\u0648\u06CC \u062F\u0641\u062A\u0631 \u06A9\u0644 \u0633\u0631\u0648\u0631`
        });
      } else {
        res.status(400).json({ error: "\u062C\u0647\u062A \u062A\u0628\u062F\u06CC\u0644 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      res.json({
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0628\u062F\u06CC\u0644" });
    }
  });
  app.post("/api/wallet/fiat-checkout", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const { packageId } = req.body;
      const pkg = packageId ? FIAT_COIN_PACKAGES[packageId] : void 0;
      if (!pkg) {
        res.status(400).json({ error: "\u0628\u0633\u062A\u0647 \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u062F\u0631 \u06A9\u0627\u062A\u0627\u0644\u0648\u06AF \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
        return;
      }
      const refId = `SHP-${Date.now().toString().slice(-6)}`;
      appendDoubleEntryTx({
        type: "BUY_COIN_PACK",
        titleFa: `\u062E\u0631\u06CC\u062F ${pkg.label} \u0628\u0627 \u062F\u0631\u06AF\u0627\u0647 \u0634\u0627\u067E\u0631\u06A9`,
        asset: "COINS",
        amount: pkg.coins,
        fromAccount: "FIAT_GATEWAY",
        toAccount: account.userId,
        note: `\u0631\u0633\u06CC\u062F \u0634\u0627\u067E\u0631\u06A9: ${refId} \xB7 ${pkg.priceToman.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646`
      });
      res.json({
        refId,
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u067E\u0631\u062F\u0627\u062E\u062A" });
    }
  });
  app.post("/api/wallet/crypto-deposit", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      if (IS_PROD) {
        res.status(503).json({
          error: "\u062F\u0631 \u0645\u062D\u06CC\u0637 \u0639\u0645\u0644\u06CC\u0627\u062A\u06CC\u060C \u062A\u0627\u06CC\u06CC\u062F \u0648\u0627\u0631\u06CC\u0632 \u0641\u0642\u0637 \u067E\u0633 \u0627\u0632 \u0628\u0631\u0631\u0633\u06CC \u062E\u0648\u062F\u06A9\u0627\u0631 \u0631\u0648\u06CC \u0628\u0644\u0627\u06A9\u200C\u0686\u06CC\u0646 \u062A\u0648\u0633\u0637 \u0633\u0631\u0648\u06CC\u0633 \u0648\u0644\u062A \u0627\u0646\u062C\u0627\u0645 \u0645\u06CC\u200C\u0634\u0648\u062F."
        });
        return;
      }
      const { txHash, amountUsdt } = req.body;
      const cleanTx = (txHash || "").trim();
      const numUsdt = Math.round(Number(amountUsdt) * 100) / 100;
      if (!HEX_TX_REGEX.test(cleanTx)) {
        res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u062A\u0631\u0627\u06A9\u0646\u0634 (TXID) \u0628\u0627\u06CC\u062F \u06F1\u06F2 \u062A\u0627 \u06F6\u06F6 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0647\u06AF\u0632\u0627\u062F\u0633\u06CC\u0645\u0627\u0644 \u0645\u0639\u062A\u0628\u0631 \u0628\u0627\u0634\u062F." });
        return;
      }
      if (!Number.isFinite(numUsdt) || numUsdt <= 0 || numUsdt > 100) {
        res.status(400).json({ error: "\u0645\u0628\u0644\u063A \u0648\u0627\u0631\u06CC\u0632 \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC \u0628\u0627\u06CC\u062F \u0628\u06CC\u0646 \u06F0.\u06F0\u06F1 \u062A\u0627 \u06F1\u06F0\u06F0 \u062A\u0648\u06A9\u0631 \u0628\u0627\u0634\u062F." });
        return;
      }
      if (db.usedCryptoTxIds.includes(cleanTx.toLowerCase())) {
        res.status(409).json({ error: "\u0627\u06CC\u0646 \u0647\u0634 \u062A\u0631\u0627\u06A9\u0646\u0634 \u0642\u0628\u0644\u0627\u064B \u062F\u0631 \u062F\u0641\u062A\u0631 \u06A9\u0644 \u0633\u0631\u0648\u0631 \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A." });
        return;
      }
      db.usedCryptoTxIds.push(cleanTx.toLowerCase());
      appendDoubleEntryTx({
        type: "DEPOSIT_USDT",
        titleFa: "\u0648\u0627\u0631\u06CC\u0632 \u062A\u0648\u06A9\u0631 \u0622\u0632\u0645\u0627\u06CC\u0634\u06CC (\u062A\u0627\u06CC\u06CC\u062F \u067E\u06CC\u0634\u200C\u0646\u0645\u0627\u06CC\u0634)",
        asset: "USDT",
        amount: numUsdt,
        fromAccount: "TRON_BRIDGE",
        toAccount: account.userId,
        note: `TXID: ${cleanTx.slice(0, 14)}...`,
        externalTxId: cleanTx
      });
      res.json({
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0627\u06CC\u06CC\u062F \u0648\u0627\u0631\u06CC\u0632" });
    }
  });
  app.post("/api/market/buy-skin", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      ensureAccountProgressDefaults(account);
      const { skinId, skinName } = req.body;
      const matchedKey = (skinId && SKIN_PRICE_CATALOG[skinId] ? skinId : void 0) || Object.keys(SKIN_PRICE_CATALOG).find(
        (key) => SKIN_PRICE_CATALOG[key].name === (skinName || "").trim()
      );
      const entry = matchedKey ? SKIN_PRICE_CATALOG[matchedKey] : void 0;
      if (!entry || !matchedKey) {
        res.status(400).json({ error: "\u0627\u06CC\u0646 \u0627\u0641\u06A9\u062A \u06CC\u0627 \u0627\u0633\u06A9\u06CC\u0646 \u062F\u0631 \u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
        return;
      }
      if (!account.ownedSkins.includes(matchedKey) && entry.priceCoins > 0) {
        appendDoubleEntryTx({
          type: "VIP_SKIN_PURCHASE",
          titleFa: `\u062E\u0631\u06CC\u062F \u0627\u0641\u06A9\u062A VIP: ${entry.name}`,
          asset: "COINS",
          amount: entry.priceCoins,
          fromAccount: account.userId,
          toAccount: "MARKET_VAULT"
        });
      }
      if (!account.ownedSkins.includes(matchedKey)) {
        account.ownedSkins.push(matchedKey);
      }
      account.activeSkin = matchedKey;
      saveDb(db);
      res.json({
        coins: account.coins,
        usdt: account.usdt,
        ownedSkins: [...account.ownedSkins],
        activeSkin: account.activeSkin,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u0645\u0648\u062C\u0648\u062F\u06CC \u0633\u06A9\u0647 \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A." });
    }
  });
  app.post("/api/user/skin", requireAuth, (req, res) => {
    const account = req.authAccount;
    ensureAccountProgressDefaults(account);
    const { activeSkin, setAsTrial } = req.body || {};
    const nextSkin = (activeSkin || "none").trim();
    if (!SKIN_PRICE_CATALOG[nextSkin]) {
      res.status(400).json({ error: "\u0627\u0633\u06A9\u06CC\u0646 \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const trialActive = typeof account.trialSkinExpiresAt === "number" && account.trialSkinExpiresAt > Date.now();
    const vipActive = isAccountVipActive(account);
    const isOwned = account.ownedSkins.includes(nextSkin) || SKIN_PRICE_CATALOG[nextSkin].priceCoins === 0;
    if (!isOwned && !vipActive && !trialActive) {
      res.status(403).json({ error: "\u0627\u0628\u062A\u062F\u0627 \u0627\u06CC\u0646 \u0639\u06CC\u0646\u06A9 \u0631\u0627 \u062E\u0631\u06CC\u062F\u0627\u0631\u06CC \u06CC\u0627 \u0628\u0627 \u0627\u06A9\u0627\u0646\u062A VIP \u0641\u0639\u0627\u0644 \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (setAsTrial && trialActive) {
      account.trialSkinId = nextSkin;
    }
    account.activeSkin = nextSkin;
    saveDb(db);
    res.json({
      activeSkin: account.activeSkin,
      ownedSkins: [...account.ownedSkins],
      trialSkinId: account.trialSkinId || null,
      trialSkinExpiresAt: account.trialSkinExpiresAt ?? null
    });
  });
  app.post("/api/market/buy-vip", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const { packageId, currency = "COINS" } = req.body || {};
      const pkg = packageId ? VIP_PACK_CATALOG[packageId] : void 0;
      if (!pkg) {
        res.status(400).json({ error: "\u0628\u0633\u062A\u0647 VIP \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
        return;
      }
      const payAsset = currency === "USDT" ? "USDT" : "COINS";
      const cost = payAsset === "USDT" ? pkg.priceUsdt : pkg.priceCoins;
      if (payAsset === "USDT" && account.usdt < cost) {
        res.status(400).json({ error: "\u0645\u0648\u062C\u0648\u062F\u06CC \u062A\u0648\u06A9\u0631 \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F \u0628\u0633\u062A\u0647 VIP \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A." });
        return;
      }
      if (payAsset === "COINS" && account.coins < cost) {
        res.status(400).json({ error: "\u0645\u0648\u062C\u0648\u062F\u06CC \u0633\u06A9\u0647 \u0628\u0631\u0627\u06CC \u062E\u0631\u06CC\u062F \u0628\u0633\u062A\u0647 VIP \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A." });
        return;
      }
      appendDoubleEntryTx({
        type: "VIP_PURCHASE",
        titleFa: `\u062E\u0631\u06CC\u062F ${pkg.title}`,
        asset: payAsset,
        amount: cost,
        fromAccount: account.userId,
        toAccount: "MARKET_VAULT",
        note: "\u06A9\u0627\u0631\u0645\u0632\u062F \u0645\u06CC\u0632\u0647\u0627 \u06F1\u066A + \u0646\u0634\u0627\u0646 VIP"
      });
      const baseStart = Math.max(Date.now(), account.vipExpiresAt || 0);
      account.isVip = true;
      account.vipExpiresAt = baseStart + pkg.days * 864e5;
      saveDb(db);
      res.json({
        isVip: true,
        vipExpiresAt: account.vipExpiresAt,
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0631\u06CC\u062F \u0628\u0633\u062A\u0647 VIP \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F." });
    }
  });
  app.post("/api/rewards/claim", requireAuth, financeRateLimit, (req, res) => {
    try {
      refreshOwnerConfig();
      const account = req.authAccount;
      const { rewardType, amount, asset = "COINS", viaAd = false } = req.body;
      if (!rewardType || rewardType === "AD_REWARD") {
        res.status(400).json({ error: "\u067E\u0627\u062F\u0627\u0634 \u062A\u0628\u0644\u06CC\u063A \u0641\u0642\u0637 \u0627\u0632 \u0645\u0633\u06CC\u0631 \u0627\u062E\u062A\u0635\u0627\u0635\u06CC /api/ads/reward \u0645\u062C\u0627\u0632 \u0627\u0633\u062A." });
        return;
      }
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      if (rewardType === "DAILY_GIFT") {
        const current = db.dailyStreakByUser[account.userId] || {
          day: 1,
          claimedDays: [],
          lastClaimDate: null,
          lastPlayedDate: null
        };
        if (current.lastClaimDate === today) {
          res.status(409).json({ error: "\u0647\u062F\u06CC\u0647 \u0627\u0645\u0631\u0648\u0632 \u0642\u0628\u0644\u0627\u064B \u062F\u0631\u06CC\u0627\u0641\u062A \u0634\u062F\u0647 \u0627\u0633\u062A." });
          return;
        }
        const keptStreak = current.lastClaimDate === yesterday && current.lastPlayedDate === yesterday;
        const nextDay = keptStreak ? current.day >= 15 ? 1 : current.day + 1 : 1;
        const streakTable = OWNER_CONFIG.dailyStreakCoins;
        const rewardCoins = Number(streakTable[Math.min(nextDay, streakTable.length) - 1] ?? 5);
        const nextClaimed = nextDay === 1 ? [1] : Array.from(/* @__PURE__ */ new Set([...current.claimedDays, nextDay]));
        db.dailyStreakByUser[account.userId] = {
          day: nextDay,
          claimedDays: nextClaimed,
          lastClaimDate: today,
          lastPlayedDate: current.lastPlayedDate
        };
        db.claimedDailyByUser[account.userId] = today;
        appendDoubleEntryTx({
          type: "DAILY_GIFT",
          titleFa: `\u0647\u062F\u06CC\u0647 \u0631\u0648\u0632 ${nextDay} \u0648\u0631\u0648\u062F \u0631\u0648\u0632\u0627\u0646\u0647`,
          asset: "COINS",
          amount: rewardCoins,
          fromAccount: "TREASURY",
          toAccount: account.userId
        });
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins: rewardCoins,
          streakDay: nextDay,
          claimedDays: nextClaimed,
          lastClaimDate: today,
          lastPlayedDate: current.lastPlayedDate,
          dailyClaimedToday: true,
          transactions: getUserTransactionsView(account.userId)
        });
        return;
      }
      if (rewardType === "REFERRAL_BONUS") {
        const refRec = db.dailyReferralByUser[account.userId];
        const usedToday = refRec && refRec.date === today ? refRec.count : 0;
        if (usedToday >= REFERRAL_DAILY_LIMIT) {
          res.status(429).json({ error: "\u0633\u0642\u0641 \u0631\u0648\u0632\u0627\u0646\u0647 \u067E\u0627\u062F\u0627\u0634 \u062F\u0639\u0648\u062A \u062F\u0648\u0633\u062A \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A." });
          return;
        }
        db.dailyReferralByUser[account.userId] = { date: today, count: usedToday + 1 };
        appendDoubleEntryTx({
          type: "REFERRAL_BONUS",
          titleFa: "\u067E\u0627\u062F\u0627\u0634 \u0645\u0639\u0631\u0641\u06CC \u0648 \u062F\u0639\u0648\u062A \u062F\u0648\u0633\u062A",
          asset: "COINS",
          amount: REFERRAL_BONUS_COINS,
          fromAccount: "TREASURY",
          toAccount: account.userId
        });
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins: REFERRAL_BONUS_COINS,
          transactions: getUserTransactionsView(account.userId)
        });
        return;
      }
      if (rewardType === "WHEEL_SPIN") {
        if (viaAd) {
          const credits = db.adRespinCredits[account.userId] || 0;
          if (credits <= 0) {
            res.status(403).json({ error: "\u0628\u0631\u0627\u06CC \u0686\u0631\u062E\u0634 \u0645\u062C\u062F\u062F \u0627\u0628\u062A\u062F\u0627 \u0628\u0627\u06CC\u062F \u06CC\u06A9 \u062A\u0628\u0644\u06CC\u063A \u062A\u0627\u06CC\u06CC\u062F\u0634\u062F\u0647 \u0628\u0628\u06CC\u0646\u06CC\u062F." });
            return;
          }
          db.adRespinCredits[account.userId] = credits - 1;
        } else {
          if (db.claimedWheelByUser[account.userId] === today) {
            res.status(409).json({ error: "\u0634\u0627\u0646\u0633 \u0631\u0627\u06CC\u06AF\u0627\u0646 \u06AF\u0631\u062F\u0648\u0646\u0647 \u0627\u0645\u0631\u0648\u0632 \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A." });
            return;
          }
          db.claimedWheelByUser[account.userId] = today;
        }
        const reqPrizeId = typeof req.body.prizeId === "string" ? req.body.prizeId : void 0;
        const reqLabel = typeof req.body.label === "string" ? req.body.label.trim() : "";
        const matchedPrize = reqPrizeId && SERVER_WHEEL_PRIZES.find((p) => p.id === reqPrizeId) || reqLabel && SERVER_WHEEL_PRIZES.find((p) => p.label === reqLabel) || SERVER_WHEEL_PRIZES.find((p) => p.type === asset && p.value === Number(amount));
        const prize = matchedPrize || SERVER_WHEEL_PRIZES[crypto3.randomInt(0, SERVER_WHEEL_PRIZES.length)];
        if (prize.type === "COINS" || prize.type === "USDT") {
          appendDoubleEntryTx({
            type: "WHEEL_SPIN",
            titleFa: `\u062C\u0627\u06CC\u0632\u0647 \u06AF\u0631\u062F\u0648\u0646\u0647 \u0634\u0627\u0646\u0633: ${prize.label}`,
            asset: prize.type,
            amount: prize.value,
            fromAccount: "TREASURY",
            toAccount: account.userId
          });
        } else if (prize.type === "VIP_3D") {
          const baseStart = Math.max(Date.now(), account.vipExpiresAt || 0);
          account.isVip = true;
          account.vipExpiresAt = baseStart + prize.value * 864e5;
          saveDb(db);
        } else if (prize.type === "SKIN_7D") {
          const baseStart = Math.max(Date.now(), account.trialSkinExpiresAt || 0);
          account.trialSkinExpiresAt = baseStart + prize.value * 864e5;
          saveDb(db);
        } else {
          saveDb(db);
        }
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          prize,
          isVip: isAccountVipActive(account),
          vipExpiresAt: account.vipExpiresAt ?? null,
          trialSkinExpiresAt: account.trialSkinExpiresAt ?? null,
          canSpinToday: db.claimedWheelByUser[account.userId] !== today,
          adRespinCredits: db.adRespinCredits[account.userId] || 0,
          transactions: getUserTransactionsView(account.userId)
        });
        return;
      }
      res.status(400).json({ error: "\u0646\u0648\u0639 \u067E\u0627\u062F\u0627\u0634 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u067E\u0627\u062F\u0627\u0634" });
    }
  });
  app.get("/api/pricing/rate", (_req, res) => {
    res.json({
      coinsPerUsdt: COINS_PER_USDT,
      tomanPerUsdt: TOMAN_PER_USDT,
      tomanPerCoin: TOMAN_PER_USDT / COINS_PER_USDT,
      updatedAt: Date.now(),
      source: process.env.PRICE_API_URL ? "LIVE_API" : "FIXED_CONFIG"
    });
  });
  app.post("/api/ads/reward", requireAuth, (req, res) => {
    const account = req.authAccount;
    const { purpose = "COINS" } = req.body;
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const rec = db.adWatchesByUser[account.userId];
    const usedToday = rec && rec.date === today ? rec.count : 0;
    if (usedToday >= AD_DAILY_LIMIT) {
      res.json({
        available: false,
        remainingToday: 0,
        message: "\u062A\u0628\u0644\u06CC\u063A\u06CC \u0641\u0639\u0644\u0627\u064B \u0628\u0631\u0627\u06CC \u062F\u06CC\u062F\u0646 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F. \u0644\u0637\u0641\u0627\u064B \u0628\u0639\u062F\u0627\u064B \u0627\u0645\u062A\u062D\u0627\u0646 \u06A9\u0646\u06CC\u062F \u06CC\u0627 \u0627\u0632 \u0645\u0627\u0631\u06A9\u062A \u0633\u06A9\u0647 \u0628\u062E\u0631\u06CC\u062F.",
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
      return;
    }
    db.adWatchesByUser[account.userId] = { date: today, count: usedToday + 1 };
    if (purpose === "WHEEL_RESPIN") {
      db.adRespinCredits[account.userId] = (db.adRespinCredits[account.userId] || 0) + 1;
      saveDb(db);
    } else if (purpose === "COINS") {
      appendDoubleEntryTx({
        type: "AD_REWARD",
        titleFa: `\u067E\u0627\u062F\u0627\u0634 \u062A\u0645\u0627\u0634\u0627\u06CC \u062A\u0628\u0644\u06CC\u063A (${AD_REWARD_COINS} \u0633\u06A9\u0647)`,
        asset: "COINS",
        amount: AD_REWARD_COINS,
        fromAccount: "TREASURY",
        toAccount: account.userId
      });
    } else {
      saveDb(db);
    }
    res.json({
      available: true,
      remainingToday: Math.max(0, AD_DAILY_LIMIT - (usedToday + 1)),
      awardedCoins: purpose === "COINS" ? AD_REWARD_COINS : 0,
      coins: account.coins,
      usdt: account.usdt,
      transactions: getUserTransactionsView(account.userId)
    });
  });
  app.get("/api/p2p/orders", (_req, res) => {
    const openOrders = db.p2pOrders.filter((o) => o.status === "OPEN").sort((a, b) => a.pricePerUnitToman - b.pricePerUnitToman);
    res.json({
      orders: openOrders,
      referenceRate: {
        coinsPerUsdt: COINS_PER_USDT,
        tomanPerUsdt: TOMAN_PER_USDT,
        tomanPerCoin: TOMAN_PER_USDT / COINS_PER_USDT
      }
    });
  });
  app.post("/api/p2p/orders", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const { side = "SELL", asset = "COINS", amount, pricePerUnitToman, note } = req.body;
      const cleanAmount = Number(amount);
      const cleanUnitPrice = Number(pricePerUnitToman);
      if (asset !== "COINS" && asset !== "USDT") {
        res.status(400).json({ error: "\u0646\u0648\u0639 \u062F\u0627\u0631\u0627\u06CC\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        res.status(400).json({ error: "\u0645\u0642\u062F\u0627\u0631 \u0633\u0641\u0627\u0631\u0634 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      if (!Number.isFinite(cleanUnitPrice) || cleanUnitPrice <= 0) {
        res.status(400).json({ error: "\u0642\u06CC\u0645\u062A \u0647\u0631 \u0648\u0627\u062D\u062F \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      const normalizedAmount = asset === "USDT" ? Math.round(cleanAmount * 100) / 100 : Math.round(cleanAmount);
      const normalizedSide = side === "BUY" ? "BUY" : "SELL";
      if (normalizedSide === "SELL") {
        appendDoubleEntryTx({
          type: "P2P_TRADE",
          titleFa: `\u0642\u0641\u0644 \u0627\u0645\u0627\u0646\u062A \u0622\u06AF\u0647\u06CC \u0641\u0631\u0648\u0634 P2P (${normalizedAmount} ${asset === "COINS" ? "\u0633\u06A9\u0647" : "\u062A\u0648\u06A9\u0631"})`,
          asset,
          amount: normalizedAmount,
          fromAccount: account.userId,
          toAccount: "P2P_ESCROW",
          note: "\u0627\u0646\u062A\u0642\u0627\u0644 \u0645\u0648\u0642\u062A \u0628\u0647 \u0635\u0646\u062F\u0648\u0642 \u0627\u0645\u0627\u0646\u062A \u062A\u0627 \u0627\u0646\u062C\u0627\u0645 \u0645\u0639\u0627\u0645\u0644\u0647 \u06CC\u0627 \u0644\u063A\u0648"
        });
      }
      const refPrice = asset === "COINS" ? TOMAN_PER_USDT / COINS_PER_USDT : TOMAN_PER_USDT;
      const discountPercent = Math.round((refPrice - cleanUnitPrice) / refPrice * 100);
      const order = {
        id: `p2p_${Date.now()}_${crypto3.randomBytes(2).toString("hex")}`,
        sellerUserId: account.userId,
        sellerHandle: account.handle,
        sellerName: account.displayName,
        side: normalizedSide,
        asset,
        amount: normalizedAmount,
        pricePerUnitToman: Math.round(cleanUnitPrice),
        totalPriceToman: Math.round(normalizedAmount * cleanUnitPrice),
        discountPercent,
        note: note?.trim() ? note.trim().slice(0, 120) : void 0,
        escrowed: normalizedSide === "SELL",
        status: "OPEN",
        createdAt: Date.now()
      };
      db.p2pOrders.unshift(order);
      saveDb(db);
      res.json({
        order,
        orders: db.p2pOrders.filter((o) => o.status === "OPEN"),
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u0633\u0641\u0627\u0631\u0634" });
    }
  });
  app.post("/api/p2p/orders/:id/accept", requireAuth, financeRateLimit, (req, res) => {
    try {
      const buyer = req.authAccount;
      const order = db.p2pOrders.find((o) => o.id === req.params.id && o.status === "OPEN");
      if (!order) {
        res.status(404).json({ error: "\u0627\u06CC\u0646 \u0633\u0641\u0627\u0631\u0634 \u062F\u06CC\u06AF\u0631 \u0641\u0639\u0627\u0644 \u0646\u06CC\u0633\u062A." });
        return;
      }
      if (order.sellerUserId === buyer.userId) {
        res.status(400).json({ error: "\u0627\u0645\u06A9\u0627\u0646 \u062E\u0631\u06CC\u062F \u0633\u0641\u0627\u0631\u0634 \u062E\u0648\u062F\u062A\u0627\u0646 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
        return;
      }
      if (order.side === "SELL") {
        const fromAcc = order.escrowed ? "P2P_ESCROW" : db.accounts[order.sellerUserId] ? order.sellerUserId : "MARKET_VAULT";
        appendDoubleEntryTx({
          type: "P2P_TRADE",
          titleFa: `\u062E\u0631\u06CC\u062F P2P \u0627\u0632 ${order.sellerName} (${order.amount} ${order.asset === "COINS" ? "\u0633\u06A9\u0647" : "\u062A\u0648\u06A9\u0631"})`,
          asset: order.asset,
          amount: order.amount,
          fromAccount: fromAcc,
          toAccount: buyer.userId,
          note: `${order.totalPriceToman.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646`
        });
      } else {
        const toAcc = db.accounts[order.sellerUserId] ? order.sellerUserId : "MARKET_VAULT";
        appendDoubleEntryTx({
          type: "P2P_TRADE",
          titleFa: `\u0641\u0631\u0648\u0634 P2P \u0628\u0647 ${order.sellerName} (${order.amount} ${order.asset === "COINS" ? "\u0633\u06A9\u0647" : "\u062A\u0648\u06A9\u0631"})`,
          asset: order.asset,
          amount: order.amount,
          fromAccount: buyer.userId,
          toAccount: toAcc,
          note: `${order.totalPriceToman.toLocaleString("fa-IR")} \u062A\u0648\u0645\u0627\u0646`
        });
      }
      order.status = "COMPLETED";
      saveDb(db);
      res.json({
        coins: buyer.coins,
        usdt: buyer.usdt,
        orders: db.p2pOrders.filter((o) => o.status === "OPEN"),
        transactions: getUserTransactionsView(buyer.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062C\u0627\u0645 \u0645\u0639\u0627\u0645\u0644\u0647" });
    }
  });
  app.post("/api/p2p/orders/:id/cancel", requireAuth, financeRateLimit, (req, res) => {
    const account = req.authAccount;
    const order = db.p2pOrders.find((o) => o.id === req.params.id && o.status === "OPEN");
    if (!order) {
      res.status(404).json({ error: "\u0633\u0641\u0627\u0631\u0634 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    if (order.sellerUserId !== account.userId) {
      res.status(403).json({ error: "\u0641\u0642\u0637 \u0633\u0627\u0632\u0646\u062F\u0647 \u0633\u0641\u0627\u0631\u0634 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u0622\u0646 \u0631\u0627 \u0644\u063A\u0648 \u06A9\u0646\u062F." });
      return;
    }
    if (order.side === "SELL" && order.escrowed) {
      appendDoubleEntryTx({
        type: "P2P_TRADE",
        titleFa: `\u0622\u0632\u0627\u062F\u0633\u0627\u0632\u06CC \u0627\u0645\u0627\u0646\u062A \u0644\u063A\u0648 \u0622\u06AF\u0647\u06CC P2P (${order.amount} ${order.asset === "COINS" ? "\u0633\u06A9\u0647" : "\u062A\u0648\u06A9\u0631"})`,
        asset: order.asset,
        amount: order.amount,
        fromAccount: "P2P_ESCROW",
        toAccount: account.userId
      });
    }
    order.status = "CANCELLED";
    saveDb(db);
    res.json({
      orders: db.p2pOrders.filter((o) => o.status === "OPEN"),
      coins: account.coins,
      usdt: account.usdt,
      transactions: getUserTransactionsView(account.userId)
    });
  });
  app.post("/api/matches/escrow-enter", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const { tableTitle, entryFee, currency = "COINS" } = req.body;
      if (currency !== "COINS" && currency !== "USDT") {
        res.status(400).json({ error: "\u0627\u0631\u0632 \u0648\u0631\u0648\u062F\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      const fee = Number(entryFee);
      if (!Number.isFinite(fee) || fee <= 0) {
        res.json({ coins: account.coins, usdt: account.usdt });
        return;
      }
      const escrowId = `esc_${Date.now()}_${crypto3.randomBytes(3).toString("hex")}`;
      appendDoubleEntryTx({
        type: "MATCH_ENTRY_FEE",
        titleFa: `\u0648\u0631\u0648\u062F\u06CC \u0645\u06CC\u0632 ${tableTitle || "\u0634\u0644\u0645"}`,
        asset: currency,
        amount: fee,
        fromAccount: account.userId,
        toAccount: "MATCH_ESCROW",
        note: "\u0627\u0646\u062A\u0642\u0627\u0644 \u0628\u0647 \u0635\u0646\u062F\u0648\u0642 \u0627\u0645\u0627\u0646\u062A \u0645\u06CC\u0632"
      });
      const list = db.activeEscrowsByUser[account.userId] || [];
      list.push({
        id: escrowId,
        currency,
        entryFee: fee,
        tableTitle: (tableTitle || "\u0645\u06CC\u0632 \u0628\u0627\u0632\u06CC").slice(0, 48),
        createdAt: Date.now()
      });
      db.activeEscrowsByUser[account.userId] = list.slice(-10);
      saveDb(db);
      res.json({
        escrowId,
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u0645\u0648\u062C\u0648\u062F\u06CC \u0628\u0631\u0627\u06CC \u0648\u0631\u0648\u062F \u0628\u0647 \u0645\u06CC\u0632 \u06A9\u0627\u0641\u06CC \u0646\u06CC\u0633\u062A." });
    }
  });
  app.post("/api/matches/settle", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const {
        tableId,
        tableTitle,
        won,
        wasShelem,
        payoutAmount,
        currency = "COINS",
        myScore,
        opponentScore,
        isDefaultTable = false
      } = req.body;
      if (currency !== "COINS" && currency !== "USDT") {
        res.status(400).json({ error: "\u0627\u0631\u0632 \u062A\u0633\u0648\u06CC\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      const escrows = db.activeEscrowsByUser[account.userId] || [];
      const matchIdx = escrows.findIndex((e) => e.currency === currency);
      if (matchIdx === -1) {
        if (won && Number(payoutAmount) > 0) {
          res.status(400).json({ error: "\u0633\u0646\u062F \u0648\u0631\u0648\u062F (Escrow) \u0641\u0639\u0627\u0644\u06CC \u0628\u0631\u0627\u06CC \u062A\u0633\u0648\u06CC\u0647 \u062C\u0627\u06CC\u0632\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
          return;
        }
      } else {
        const [consumed] = escrows.splice(matchIdx, 1);
        db.activeEscrowsByUser[account.userId] = escrows;
        if (won) {
          const vipActive = isAccountVipActive(account);
          const feeMultiplier = vipActive ? 3.96 : 3.6;
          const maxPayout = currency === "USDT" ? Math.round(consumed.entryFee * feeMultiplier * 1e3) / 1e3 : Math.round(consumed.entryFee * feeMultiplier * 100) / 100;
          const requested = Number(payoutAmount);
          const safePayout = Number.isFinite(requested) && requested > 0 ? Math.min(requested, maxPayout) : maxPayout;
          if (safePayout > 0) {
            appendDoubleEntryTx({
              type: "MATCH_WIN",
              titleFa: wasShelem ? `\u062C\u0627\u06CC\u0632\u0647 \u0634\u0644\u0645 \u0637\u0644\u0627\u06CC\u06CC \u062F\u0631 ${tableTitle || consumed.tableTitle}` : `\u062C\u0627\u06CC\u0632\u0647 \u0628\u0631\u062F \u062F\u0631 ${tableTitle || consumed.tableTitle}`,
              asset: currency,
              amount: safePayout,
              fromAccount: "MATCH_ESCROW",
              toAccount: account.userId,
              note: `\u0646\u062A\u06CC\u062C\u0647 \u062F\u0633\u062A: ${myScore ?? 0} \u0628\u0647 ${opponentScore ?? 0}`
            });
          }
        }
      }
      const progression = applyServerMatchProgress(
        account,
        isDefaultTable && tableId ? tableId : void 0,
        Boolean(won)
      );
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const streak = db.dailyStreakByUser[account.userId] || {
        day: 0,
        claimedDays: [],
        lastClaimDate: null,
        lastPlayedDate: null
      };
      streak.lastPlayedDate = today;
      db.dailyStreakByUser[account.userId] = streak;
      saveDb(db);
      res.json({
        coins: account.coins,
        usdt: account.usdt,
        progression,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062A\u0633\u0648\u06CC\u0647 \u062F\u0633\u062A" });
    }
  });
  app.post("/api/referrals/stage", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      ensureAccountProgressDefaults(account);
      const { stage = "INSTALL" } = req.body;
      const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const refRec = db.dailyReferralByUser[account.userId];
      const usedToday = refRec && refRec.date === today ? refRec.count : 0;
      if (stage === "INSTALL") {
        if (usedToday >= REFERRAL_DAILY_LIMIT) {
          res.status(429).json({ error: "\u0633\u0642\u0641 \u0631\u0648\u0632\u0627\u0646\u0647 \u062B\u0628\u062A \u062F\u0639\u0648\u062A \u062C\u062F\u06CC\u062F \u062A\u06A9\u0645\u06CC\u0644 \u0634\u062F\u0647 \u0627\u0633\u062A." });
          return;
        }
        db.dailyReferralByUser[account.userId] = { date: today, count: usedToday + 1 };
        account.pendingReferrals += 1;
        appendDoubleEntryTx({
          type: "REFERRAL_BONUS",
          titleFa: `\u067E\u0627\u062F\u0627\u0634 \u0646\u0635\u0628 \u0648 \u062B\u0628\u062A\u200C\u0646\u0627\u0645 \u062F\u0648\u0633\u062A (${REFERRAL_INSTALL_COINS} \u0633\u06A9\u0647)`,
          asset: "COINS",
          amount: REFERRAL_INSTALL_COINS,
          fromAccount: "TREASURY",
          toAccount: account.userId
        });
        saveDb(db);
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins: REFERRAL_INSTALL_COINS,
          progression: serializeAccountProgress(account),
          transactions: getUserTransactionsView(account.userId)
        });
        return;
      }
      if (stage === "VERIFY_LEVEL_1") {
        if (account.pendingReferrals <= 0) {
          res.status(400).json({ error: "\u062F\u0639\u0648\u062A \u062F\u0631 \u0627\u0646\u062A\u0638\u0627\u0631 \u062A\u0627\u06CC\u06CC\u062F \u0633\u0637\u062D \u06F1 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
          return;
        }
        account.pendingReferrals -= 1;
        account.verifiedReferrals += 1;
        appendDoubleEntryTx({
          type: "REFERRAL_BONUS",
          titleFa: `\u062A\u0627\u06CC\u06CC\u062F \u062F\u0639\u0648\u062A \u062F\u0648\u0633\u062A \u067E\u0633 \u0627\u0632 \u0633\u0637\u062D \u06F1 (${REFERRAL_VERIFIED_REMAINING_COINS} \u0633\u06A9\u0647)`,
          asset: "COINS",
          amount: REFERRAL_VERIFIED_REMAINING_COINS,
          fromAccount: "TREASURY",
          toAccount: account.userId
        });
        let bonusUnlocked = false;
        if (account.verifiedReferrals >= REFERRAL_LOYAL_FRIEND_TARGET) {
          bonusUnlocked = unlockHonorIfEligible(
            account,
            "loyal_friend",
            REFERRAL_LOYAL_FRIEND_BONUS_COINS
          );
        }
        saveDb(db);
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins: REFERRAL_VERIFIED_REMAINING_COINS + (bonusUnlocked ? REFERRAL_LOYAL_FRIEND_BONUS_COINS : 0),
          loyalFriendUnlocked: bonusUnlocked,
          progression: serializeAccountProgress(account),
          transactions: getUserTransactionsView(account.userId)
        });
        return;
      }
      res.status(400).json({ error: "\u0645\u0631\u062D\u0644\u0647 \u062F\u0639\u0648\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u067E\u0631\u062F\u0627\u0632\u0634 \u062F\u0639\u0648\u062A" });
    }
  });
  app.get("/api/leagues/config", (req, res) => {
    const rawPeriod = String(req.query.period || "weekly");
    const period = rawPeriod === "monthly" || rawPeriod === "seasonal" ? rawPeriod : "weekly";
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const session = token && db.sessions[token] && db.sessions[token].expiresAt > Date.now() ? db.sessions[token] : null;
    const authAccount = session ? db.accounts[session.userId] : void 0;
    if (authAccount) ensureAccountProgressDefaults(authAccount);
    const prizeMap = { weekly: 50, monthly: 100, seasonal: 200 };
    const titleMap = {
      weekly: "\u0644\u06CC\u06AF \u0647\u0641\u062A\u06AF\u06CC \u062A\u0648\u06A9\u0631",
      monthly: "\u0644\u06CC\u06AF \u0645\u0627\u0647\u0627\u0646\u0647 \u062A\u0648\u06A9\u0631",
      seasonal: "\u0644\u06CC\u06AF \u0641\u0635\u0644\u06CC \u062A\u0648\u06A9\u0631"
    };
    const subtitleMap = {
      weekly: "\u0628\u0631 \u0627\u0633\u0627\u0633 \u0627\u0645\u062A\u06CC\u0627\u0632 \u0628\u0631\u062F \u0648 \u0628\u0627\u062E\u062A \u062F\u0631 \u0645\u06CC\u0632\u0647\u0627\u06CC \u0631\u0633\u0645\u06CC \u0637\u0648\u0644 \u0647\u0641\u062A\u0647",
      monthly: "\u0628\u0631 \u0627\u0633\u0627\u0633 \u0645\u062C\u0645\u0648\u0639 \u0627\u0645\u062A\u06CC\u0627\u0632 \u0631\u0633\u0645\u06CC \u062F\u0631 \u0637\u0648\u0644 \u0645\u0627\u0647 \u062C\u0627\u0631\u06CC",
      seasonal: "\u0631\u0642\u0627\u0628\u062A \u0628\u0632\u0631\u06AF \u0641\u0635\u0644 \u0628\u0627 \u062C\u0627\u06CC\u0632\u0647 \u0627\u0635\u0644\u06CC \u06F2\u06F0\u06F0 \u062A\u0648\u06A9\u0631"
    };
    const secondsMap = {
      weekly: 3 * 86400 + 14 * 3600 + 27 * 60 + 45,
      monthly: 18 * 86400 + 6 * 3600 + 12 * 60,
      seasonal: 64 * 86400 + 11 * 3600 + 5 * 60
    };
    const seasonIdMap = {
      weekly: "winter_1405_weekly",
      monthly: "winter_1405_monthly",
      seasonal: "winter_1405_seasonal"
    };
    const userPoints = authAccount?.leaguePoints?.[period] ?? 0;
    const userWins = authAccount?.defaultWins ?? 0;
    const userLosses = authAccount?.defaultLosses ?? 0;
    const realAccounts = Object.values(db.accounts);
    const currentInstalls = Math.max(LEAGUE_CURRENT_INSTALLS, realAccounts.length);
    const baseRows = realAccounts.map((acc) => {
      ensureAccountProgressDefaults(acc);
      const pts = acc.leaguePoints?.[period] ?? 0;
      const wins = acc.defaultWins ?? 0;
      const losses = acc.defaultLosses ?? 0;
      const isMe = Boolean(authAccount && acc.userId === authAccount.userId);
      return {
        name: isMe ? `${acc.displayName} (\u0634\u0645\u0627)` : acc.displayName,
        handle: acc.handle,
        points: pts,
        shelems: 0,
        winRate: wins + losses > 0 ? Math.round(wins / (wins + losses) * 100) : 0,
        prizeUsdt: 0,
        isVip: acc.isVip,
        isMe
      };
    }).sort((a, b) => b.points - a.points).slice(0, 50).map((row, idx) => ({
      rank: idx + 1,
      ...row,
      prizeUsdt: idx === 0 ? prizeMap[period] : idx === 1 ? Math.round(prizeMap[period] * 0.5) : idx === 2 ? Math.round(prizeMap[period] * 0.3) : 0
    }));
    const myRank = baseRows.find((r) => r.isMe)?.rank ?? 0;
    res.json({
      schemaVersion: "1.0.0",
      updatedAt: Date.now(),
      period,
      seasonId: seasonIdMap[period],
      title: titleMap[period],
      subtitle: subtitleMap[period],
      prizeUsdt: prizeMap[period],
      secondsLeft: secondsMap[period],
      theme: {
        accentColor: period === "seasonal" ? "#2dd4bf" : period === "monthly" ? "#fbbf24" : "#f5d87d",
        highlightColor: "#145340",
        badgeBg: "rgba(212, 175, 55, 0.16)"
      },
      announcement: {
        visible: true,
        title: "\u0627\u0637\u0644\u0627\u0639\u06CC\u0647 \u0634\u0631\u0648\u0639 \u0644\u06CC\u06AF\u200C\u0647\u0627\u06CC \u0648\u0627\u0642\u0639\u06CC \u062C\u0627\u06CC\u0632\u0647\u200C\u062F\u0627\u0631",
        body: "\u067E\u0633 \u0627\u0632 \u0631\u0633\u06CC\u062F\u0646 \u0628\u0647 \u06F1\u06F0,\u06F0\u06F0\u06F0 \u0646\u0635\u0628 \u0628\u0627\u0632\u06CC\u060C \u0644\u06CC\u06AF\u200C\u0647\u0627\u06CC \u0648\u0627\u0642\u0639\u06CC \u062C\u0627\u06CC\u0632\u0647\u200C\u062F\u0627\u0631 (\u06F5\u06F0\u060C \u06F1\u06F0\u06F0 \u0648 \u06F2\u06F0\u06F0 \u062A\u0648\u06A9\u0631) \u0634\u0631\u0648\u0639 \u0645\u06CC\u200C\u0634\u0648\u0646\u062F. \u0647\u0645\u200C\u0627\u06A9\u0646\u0648\u0646 \u0628\u0627 \u0628\u0627\u0632\u06CC \u062F\u0631 \u0645\u06CC\u0632\u0647\u0627\u06CC \u0631\u0633\u0645\u06CC \u0648 \u0627\u0641\u0632\u0627\u06CC\u0634 \u0627\u0645\u062A\u06CC\u0627\u0632 \u062E\u0648\u062F \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0634\u0627\u0646\u0633\u200C\u062A\u0627\u0646 \u0631\u0627 \u0628\u0631\u0627\u06CC \u0628\u0631\u062F\u0646 \u062F\u0631 \u0644\u06CC\u06AF\u200C\u0647\u0627 \u0628\u0627\u0644\u0627 \u0628\u0628\u0631\u06CC\u062F."
      },
      milestone: {
        visible: true,
        label: "\u067E\u06CC\u0634\u0631\u0641\u062A \u062A\u0627 \u0634\u0631\u0648\u0639 \u062C\u0648\u0627\u06CC\u0632 \u0646\u0642\u062F\u06CC \u0644\u06CC\u06AF",
        currentInstalls,
        targetInstalls: LEAGUE_INSTALL_TARGET
      },
      tabs: [
        { id: "weekly", label: "\u0647\u0641\u062A\u06AF\u06CC", prizeUsdt: 50 },
        { id: "monthly", label: "\u0645\u0627\u0647\u0627\u0646\u0647", prizeUsdt: 100 },
        { id: "seasonal", label: "\u0641\u0635\u0644\u06CC", prizeUsdt: 200 }
      ],
      sections: [
        { id: "announcement", visible: true, order: 1 },
        { id: "milestone", visible: true, order: 2 },
        { id: "hero_prize", visible: true, order: 3 },
        { id: "my_status", visible: true, order: 4 },
        { id: "tiers", visible: true, order: 5 },
        { id: "leaderboard", visible: true, order: 6 }
      ],
      tiers: [
        { name: "\u062A\u0627\u0632\u0647\u200C\u06A9\u0627\u0631", img: "/assets/league-rookie-cut.webp", range: "\u06F0 - \u06F1\u06F0\u06F0 \u0627\u0645\u062A\u06CC\u0627\u0632" },
        { name: "\u0646\u0642\u0631\u0647\u200C\u0627\u06CC", img: "/assets/league-silver-cut.webp", range: "\u06F1\u06F0\u06F0 - \u06F3\u06F0\u06F0 \u0627\u0645\u062A\u06CC\u0627\u0632" },
        { name: "\u0637\u0644\u0627\u06CC\u06CC", img: "/assets/league-gold-cut.webp", range: "\u06F3\u06F0\u06F0 - \u06F7\u06F0\u06F0 \u0627\u0645\u062A\u06CC\u0627\u0632" },
        { name: "\u067E\u0644\u0627\u062A\u06CC\u0646\u06CC\u0648\u0645", img: "/assets/league-platinum-cut.webp", range: "+\u06F7\u06F0\u06F0 \u0627\u0645\u062A\u06CC\u0627\u0632" },
        { name: "\u0627\u0641\u0633\u0627\u0646\u0647\u200C\u0627\u06CC", img: "/assets/league-legend-cut.webp", range: "+\u06F1,\u06F5\u06F0\u06F0 \u0627\u0645\u062A\u06CC\u0627\u0632" }
      ],
      myStats: {
        rank: myRank,
        points: userPoints,
        defaultWins: userWins,
        defaultLosses: userLosses
      },
      leaderboard: baseRows
    });
  });
  app.get("/api/market/config", (_req, res) => {
    res.json({
      schemaVersion: "1.0.0",
      updatedAt: Date.now(),
      title: "\u0645\u0627\u0631\u06A9\u062A \u0648 \u062E\u0631\u06CC\u062F \u0633\u06A9\u0647 / \u062A\u0648\u06A9\u0631",
      subtitle: `\u0647\u0631 ${COINS_PER_USDT.toLocaleString("en-US")} \u0633\u06A9\u0647 = \u06F1 \u062A\u0648\u06A9\u0631 = ${TOMAN_PER_USDT.toLocaleString("en-US")} \u062A\u0648\u0645\u0627\u0646`,
      defaultTab: "store",
      adRewardCoins: AD_REWARD_COINS,
      theme: {
        accentColor: "#f5d87d",
        highlightBg: "rgba(20, 83, 64, 0.92)",
        bannerBorder: "rgba(212, 175, 55, 0.45)"
      },
      tabs: {
        storeLabel: "\u0641\u0631\u0648\u0634\u06AF\u0627\u0647 \u0631\u0633\u0645\u06CC \u0628\u0627\u0632\u06CC",
        p2pLabel: "\u0628\u0627\u0632\u0627\u0631 \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 (P2P)",
        p2pEnabled: true
      },
      banner: {
        visible: true,
        badge: "\u067E\u06CC\u0634\u0646\u0647\u0627\u062F \u0648\u06CC\u0698\u0647",
        title: "\u0634\u0627\u0631\u0698 \u0645\u0633\u062A\u0642\u06CC\u0645 \u0628\u0627 \u062F\u0631\u06AF\u0627\u0647 \u0634\u062A\u0627\u0628 \u06CC\u0627 \u062A\u0648\u06A9\u0631 \u0628\u062F\u0648\u0646 \u06A9\u0627\u0631\u0645\u0632\u062F",
        subtitle: "\u0628\u0633\u062A\u0647\u200C\u0647\u0627\u06CC \u0633\u06A9\u0647 \u0648 \u0622\u06CC\u062A\u0645\u200C\u0647\u0627\u06CC \u0639\u06CC\u0646\u06A9 \u0632\u0646\u062F\u0647 \u0627\u0632 \u0633\u0631\u0648\u0631 \u0645\u062F\u06CC\u0631\u06CC\u062A \u0648 \u0628\u0647\u200C\u0631\u0648\u0632\u0631\u0633\u0627\u0646\u06CC \u0645\u06CC\u200C\u0634\u0648\u0646\u062F.",
        ctaLabel: "\u0634\u0627\u0631\u0698 \u0631\u06CC\u0627\u0644\u06CC \u0634\u062A\u0627\u0628",
        ctaAction: "FIAT"
      },
      sections: [
        { id: "banner", visible: true, order: 1 },
        {
          id: "vip_packs",
          visible: true,
          order: 2,
          title: "\u0628\u0633\u062A\u0647\u200C\u0647\u0627\u06CC \u0639\u0636\u0648\u06CC\u062A VIP (\u06A9\u0627\u0631\u0645\u0632\u062F \u06F1\u066A \u0645\u06CC\u0632\u0647\u0627)"
        },
        {
          id: "coin_packs",
          visible: true,
          order: 3,
          title: "\u062E\u0631\u06CC\u062F \u0633\u06A9\u0647 \u0648 \u062A\u0648\u06A9\u0631 (\u0646\u0631\u062E \u0631\u0633\u0645\u06CC)"
        },
        {
          id: "ar_preview",
          visible: true,
          order: 4,
          title: "\u062A\u0633\u062A \u0632\u0646\u062F\u0647 \u0639\u06CC\u0646\u06A9 \u0631\u0648\u06CC \u062F\u0648\u0631\u0628\u06CC\u0646"
        },
        {
          id: "eyewear",
          visible: true,
          order: 5,
          title: "\u0639\u06CC\u0646\u06A9\u200C\u0647\u0627\u06CC \u0632\u0646\u062F\u0647 \u062F\u0648\u0631\u0628\u06CC\u0646"
        },
        {
          id: "card_backs",
          visible: true,
          order: 6,
          title: "\u0637\u0631\u062D\u200C\u0647\u0627\u06CC \u067E\u0634\u062A \u0648\u0631\u0642 \u0634\u0644\u0645"
        }
      ],
      vipPacks: Object.values(VIP_PACK_CATALOG),
      coinPacks: [
        { id: "pack_sm", title: "\u06A9\u06CC\u0633\u0647 \u06F5\u06F0\u06F0 \u0633\u06A9\u0647", coins: 500, usdtCost: 0.5 },
        {
          id: "pack_md",
          title: "\u0635\u0646\u062F\u0648\u0642 \u06F1,\u06F0\u06F0\u06F0 \u0633\u06A9\u0647 (\u06F1 \u062F\u0644\u0627\u0631)",
          coins: 1e3,
          usdtCost: 1,
          badge: "\u0645\u062D\u0628\u0648\u0628",
          highlight: true
        },
        { id: "pack_lg", title: "\u062E\u0632\u0627\u0646\u0647 \u06F2,\u06F5\u06F0\u06F0 \u0633\u06A9\u0647", coins: 2500, usdtCost: 2.5 },
        { id: "pack_xl", title: "\u06AF\u0646\u062C\u06CC\u0646\u0647 \u06F5,\u06F0\u06F0\u06F0 \u0633\u06A9\u0647", coins: 5e3, usdtCost: 5, badge: "VIP" }
      ],
      skins: [
        {
          id: "none",
          name: "\u0628\u062F\u0648\u0646 \u0639\u06CC\u0646\u06A9",
          description: "\u0646\u0645\u0627\u06CC\u0634 \u062A\u0635\u0648\u06CC\u0631 \u062E\u0627\u0645 \u0648 \u0637\u0628\u06CC\u0639\u06CC \u062F\u0648\u0631\u0628\u06CC\u0646 \u0634\u0645\u0627",
          priceCoins: 0,
          vipOnly: false
        },
        {
          id: "gold_shades",
          name: "\u0639\u06CC\u0646\u06A9 \u0637\u0644\u0627\u06CC\u06CC \u0634\u0627\u0647",
          description: "\u0641\u0631\u06CC\u0645 \u0637\u0644\u0627\u06CC\u06CC \u06A9\u0644\u0627\u0633\u06CC\u06A9 \u0647\u0645\u0627\u0647\u0646\u06AF \u0628\u0627 \u062D\u0631\u06A9\u062A \u0633\u0631 \u0648 \u0686\u0634\u0645",
          priceCoins: 0,
          vipOnly: false
        },
        {
          id: "thug_glasses",
          name: "\u0639\u06CC\u0646\u06A9 \u067E\u06CC\u06A9\u0633\u0644\u06CC \u0645\u0634\u06A9\u06CC",
          description: "\u0627\u0633\u062A\u0627\u06CC\u0644 \u0628\u0627\u062D\u0627\u0644 \u0648 \u067E\u06CC\u06A9\u0633\u0644\u06CC \u0628\u0631\u0627\u06CC \u0645\u06CC\u0632\u0647\u0627\u06CC \u0631\u0642\u0627\u0628\u062A\u06CC",
          priceCoins: 0,
          vipOnly: false
        },
        {
          id: "heart_glasses",
          name: "\u0639\u06CC\u0646\u06A9 \u0642\u0644\u0628\u06CC \u0642\u0631\u0645\u0632",
          description: "\u0639\u06CC\u0646\u06A9 \u0634\u06CC\u06A9 \u0648 \u0641\u0627\u0646\u062A\u0632\u06CC \u0648\u06CC\u0698\u0647 \u0686\u062A \u062A\u0635\u0648\u06CC\u0631\u06CC",
          priceCoins: 0,
          vipOnly: false
        },
        {
          id: "cyber_visor",
          name: "\u0648\u06CC\u0632\u0648\u0631 \u0646\u0626\u0648\u0646\u06CC \u0622\u06CC\u0646\u062F\u0647",
          description: "\u0639\u06CC\u0646\u06A9 \u0641\u06CC\u0631\u0648\u0632\u0647\u200C\u0627\u06CC \u062F\u0631\u062E\u0634\u0627\u0646 \u0628\u0627 \u0627\u0641\u06A9\u062A \u0644\u06CC\u0632\u0631\u06CC \u0632\u0646\u062F\u0647",
          priceCoins: 250,
          vipOnly: true,
          badge: "\u062C\u062F\u06CC\u062F"
        }
      ]
    });
  });
  app.post("/api/leagues/claim-reward", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const { seasonId = "winter_1405", prizeUsdt = 50, bonusCoins = 1e3 } = req.body;
      if (!SEASON_ID_REGEX.test(seasonId)) {
        res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0641\u0635\u0644 \u0644\u06CC\u06AF \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      if (db.claimedLeagueByUser[account.userId] === seasonId) {
        res.status(409).json({ error: "\u067E\u0627\u062F\u0627\u0634 \u0627\u06CC\u0646 \u062F\u0648\u0631\u0647 \u0644\u06CC\u06AF \u0642\u0628\u0644\u0627\u064B \u0628\u0647 \u06A9\u06CC\u0641 \u067E\u0648\u0644 \u0634\u0645\u0627 \u0648\u0627\u0631\u06CC\u0632 \u0634\u062F\u0647 \u0627\u0633\u062A." });
        return;
      }
      const safeUsdt = Math.max(0, Math.min(MAX_LEAGUE_USDT, Number(prizeUsdt) || 0));
      const safeCoins = Math.max(0, Math.min(MAX_LEAGUE_COINS, Math.round(Number(bonusCoins) || 0)));
      db.claimedLeagueByUser[account.userId] = seasonId;
      if (safeUsdt > 0) {
        appendDoubleEntryTx({
          type: "LEAGUE_PRIZE",
          titleFa: "\u067E\u0627\u062F\u0627\u0634 \u062A\u0648\u06A9\u0631\u06CC \u0631\u062A\u0628\u0647\u200C\u0628\u0646\u062F\u06CC \u0644\u06CC\u06AF \u0642\u0647\u0631\u0645\u0627\u0646\u0627\u0646",
          asset: "USDT",
          amount: safeUsdt,
          fromAccount: "LEAGUE_POOL",
          toAccount: account.userId,
          note: `\u0641\u0635\u0644 ${seasonId}`
        });
      }
      if (safeCoins > 0) {
        appendDoubleEntryTx({
          type: "LEAGUE_PRIZE",
          titleFa: "\u0633\u06A9\u0647 \u0627\u0641\u062A\u062E\u0627\u0631 \u067E\u0627\u06CC\u0627\u0646 \u0647\u0641\u062A\u0647 \u0644\u06CC\u06AF",
          asset: "COINS",
          amount: safeCoins,
          fromAccount: "LEAGUE_POOL",
          toAccount: account.userId,
          note: `\u0641\u0635\u0644 ${seasonId}`
        });
      }
      res.json({
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u062F\u0631\u06CC\u0627\u0641\u062A \u062C\u0627\u06CC\u0632\u0647 \u0644\u06CC\u06AF" });
    }
  });
  app.post("/api/contacts/match", requireAuth, (req, res) => {
    const { contacts } = req.body;
    if (!Array.isArray(contacts)) {
      res.status(400).json({ error: "\u0644\u06CC\u0633\u062A \u0645\u062E\u0627\u0637\u0628\u06CC\u0646 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      return;
    }
    const accountsList = Object.values(db.accounts);
    const myAccount = req.authAccount;
    const foundIds = new Set(myAccount.contactUserIds || []);
    const matched = contacts.map((c, idx) => {
      const cleanPhone = normalizePhone(c.phone || "");
      const registered = accountsList.find((acc) => acc.phone && normalizePhone(acc.phone) === cleanPhone);
      if (registered && registered.userId !== myAccount.userId) {
        foundIds.add(registered.userId);
      }
      return {
        id: c.id || `cnt_${idx}_${Date.now()}`,
        name: c.name || (registered ? registered.displayName : "\u0645\u062E\u0627\u0637\u0628"),
        phone: c.phone || cleanPhone,
        isRegistered: Boolean(registered),
        userHandle: registered?.handle,
        userLevel: registered ? registered.isVip ? 26 : 16 : void 0
      };
    });
    myAccount.contactUserIds = Array.from(foundIds).slice(-500);
    saveDb(db);
    res.json({ contacts: matched });
  });
  app.post("/api/bot/bid", (req, res) => {
    try {
      const { hand, jokerMode = true, context } = req.body;
      if (!Array.isArray(hand) || hand.length === 0 || hand.length > 18) {
        res.status(400).json({ error: "\u0622\u0631\u0627\u06CC\u0647 \u06A9\u0627\u0631\u062A\u200C\u0647\u0627\u06CC \u062F\u0633\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
        return;
      }
      const decision = evaluateProHandStrength(hand, Boolean(jokerMode), context);
      res.json(decision);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0645\u062D\u0627\u0633\u0628\u0647 \u0645\u0632\u0627\u06CC\u062F\u0647" });
    }
  });
  app.post("/api/bot/kitty-discard", (req, res) => {
    try {
      const { mergedHand, jokerMode = true } = req.body;
      if (!Array.isArray(mergedHand) || mergedHand.length < 16 || mergedHand.length > 18) {
        res.status(400).json({ error: "\u062A\u0639\u062F\u0627\u062F \u0628\u0631\u06AF\u200C\u0647\u0627\u06CC \u0632\u0645\u06CC\u0646 \u0648 \u062F\u0633\u062A \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
        return;
      }
      const result = chooseProBotKittyDiscards(mergedHand, Boolean(jokerMode));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0627\u0631\u062A \u0632\u0645\u06CC\u0646" });
    }
  });
  app.post("/api/bot/play-card", (req, res) => {
    try {
      const { hand, trick, trumpSuit, seat, jokerMode = true, context } = req.body;
      if (!Array.isArray(hand) || hand.length === 0 || !Array.isArray(trick) || typeof seat !== "number") {
        res.status(400).json({ error: "\u0648\u0631\u0648\u062F\u06CC \u062A\u0635\u0645\u06CC\u0645\u200C\u06AF\u06CC\u0631\u06CC \u0631\u0628\u0627\u062A \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      const card = chooseProAiCard(hand, trick, trumpSuit ?? null, seat, Boolean(jokerMode), context);
      res.json({ card });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u0628\u0631\u06AF \u0631\u0628\u0627\u062A" });
    }
  });
  app.post("/api/bot/hokm-trump", (req, res) => {
    try {
      const { initial5 } = req.body;
      if (!Array.isArray(initial5) || initial5.length < 1 || initial5.length > 13) {
        res.status(400).json({ error: "\u0622\u0631\u0627\u06CC\u0647 \u06F5 \u0628\u0631\u06AF \u0627\u0628\u062A\u062F\u0627\u06CC\u06CC \u0628\u0631\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628 \u062D\u06A9\u0645 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
        return;
      }
      const trumpSuit = chooseHokmTrump(initial5);
      res.json({ trumpSuit });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u062D\u06A9\u0645 \u0631\u0628\u0627\u062A" });
    }
  });
  app.post("/api/bot/hokm-play", (req, res) => {
    try {
      const { hand, trick, trumpSuit, seat, context } = req.body;
      if (!Array.isArray(hand) || hand.length === 0 || !Array.isArray(trick) || !isHokmBaseSuit(trumpSuit) || typeof seat !== "number") {
        res.status(400).json({ error: "\u0648\u0631\u0648\u062F\u06CC \u062A\u0635\u0645\u06CC\u0645\u200C\u06AF\u06CC\u0631\u06CC \u0631\u0628\u0627\u062A \u062D\u06A9\u0645 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
        return;
      }
      const card = chooseHokmAiCard(hand, trick, trumpSuit, seat, context);
      res.json({ card });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u0646\u062A\u062E\u0627\u0628 \u0628\u0631\u06AF \u0631\u0628\u0627\u062A \u062D\u06A9\u0645" });
    }
  });
  app.get("/api/tables/public", (_req, res) => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const publicTables = Object.values(db.tables).filter((t) => Boolean(t.isPublic)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 30).map(sanitizeTableForClient);
    res.json({ tables: publicTables });
  });
  app.post("/api/tables/create", requireAuth, financeRateLimit, (req, res) => {
    try {
      const account = req.authAccount;
      const {
        title,
        gameType = "shelem",
        targetRounds = HOKM_TARGET_ROUNDS,
        mediaMode = "OPTIONAL",
        jokerMode = true,
        targetScore = 500,
        currencyMode = "COINS",
        entryCoins = 50,
        entryUsdt = 1,
        antiCheat = false,
        isPublic = false,
        password
      } = req.body;
      const cleanGameType = gameType === "hokm" ? "hokm" : "shelem";
      const cleanIsPublic = Boolean(isPublic);
      const defaultName = cleanGameType === "hokm" ? cleanIsPublic ? "\u0645\u06CC\u0632 \u0639\u0645\u0648\u0645\u06CC \u062D\u06A9\u0645" : "\u0645\u06CC\u0632 \u062E\u0635\u0648\u0635\u06CC \u062D\u06A9\u0645" : cleanIsPublic ? "\u0645\u06CC\u0632 \u0639\u0645\u0648\u0645\u06CC \u0634\u0627\u0647" : "\u0645\u06CC\u0632 \u062E\u0635\u0648\u0635\u06CC \u0634\u0627\u0647";
      const cleanTitle = (title || defaultName).trim().slice(0, 48);
      const validTarget = cleanGameType === "hokm" ? HOKM_TARGET_ROUNDS : Math.max(165, Math.min(2e3, Math.round(Number(targetScore) || 500)));
      const cleanTargetRounds = cleanGameType === "hokm" ? Math.max(1, Math.min(7, Math.round(Number(targetRounds) || HOKM_TARGET_ROUNDS))) : void 0;
      const cleanCoins = Math.max(0, Math.round(Number(entryCoins) || 0));
      const cleanUsdt = Math.max(0, Math.round((Number(entryUsdt) || 0) * 100) / 100);
      const useAntiCheat = Boolean(antiCheat);
      const ANTI_CHEAT_FEE = 1;
      if (currencyMode === "COINS" && cleanCoins <= 0) {
        res.status(400).json({ error: "\u0645\u0628\u0644\u063A \u0648\u0631\u0648\u062F\u06CC \u0633\u06A9\u0647 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F." });
        return;
      }
      if (currencyMode === "USDT" && cleanUsdt <= 0) {
        res.status(400).json({ error: "\u0645\u0628\u0644\u063A \u0648\u0631\u0648\u062F\u06CC \u062A\u0648\u06A9\u0631 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F." });
        return;
      }
      if (currencyMode === "EITHER" && (cleanCoins <= 0 || cleanUsdt <= 0)) {
        res.status(400).json({ error: "\u062F\u0631 \u062D\u0627\u0644\u062A \u0645\u0639\u0627\u062F\u0644 \u0647\u0631 \u062F\u0648 \u0645\u0628\u0644\u063A \u0633\u06A9\u0647 \u0648 \u062A\u0648\u06A9\u0631 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F." });
        return;
      }
      if (useAntiCheat) {
        if (account.usdt < ANTI_CHEAT_FEE) {
          res.status(400).json({
            error: "\u0628\u0631\u0627\u06CC \u0641\u0639\u0627\u0644\u200C\u0633\u0627\u0632\u06CC \u0622\u0646\u062A\u06CC\u200C\u0686\u06CC\u062A \u0648 \u0630\u062E\u06CC\u0631\u0647 \u0641\u06CC\u0644\u0645 \u0628\u0627\u0632\u06CC \u062D\u062F\u0627\u0642\u0644 \u06F1 \u062A\u0648\u06A9\u0631 \u0645\u0648\u062C\u0648\u062F\u06CC \u0644\u0627\u0632\u0645 \u0627\u0633\u062A."
          });
          return;
        }
        appendDoubleEntryTx({
          type: "ANTI_CHEAT_FEE",
          titleFa: `\u0647\u0632\u06CC\u0646\u0647 \u0622\u0646\u062A\u06CC\u200C\u0686\u06CC\u062A \u0648 \u0636\u0628\u0637 \u0648\u06CC\u062F\u06CC\u0648 \u0645\u06CC\u0632 ${cleanTitle}`,
          asset: "USDT",
          amount: ANTI_CHEAT_FEE,
          fromAccount: account.userId,
          toAccount: "SUPPORT_VAULT",
          note: "\u0630\u062E\u06CC\u0631\u0647 \u0641\u06CC\u0644\u0645 \u0628\u0627\u0632\u06CC + \u0628\u0631\u0631\u0633\u06CC \u062A\u0642\u0644\u0628 (\u06F2\u06F5\u066A \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC / \u06F7\u06F5\u066A \u062F\u0648 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u0633\u0627\u0644\u0645 + \u0628\u0646 \u0645\u062A\u062E\u0644\u0641)"
        });
      }
      let inviteCode = "";
      for (let i = 0; i < 8; i++) {
        const candidate = `SHLM-${crypto3.randomBytes(2).toString("hex").toUpperCase()}`;
        if (!db.tables[candidate]) {
          inviteCode = candidate;
          break;
        }
      }
      if (!inviteCode) {
        inviteCode = `SHLM-${Date.now().toString().slice(-4)}`;
      }
      const rawPassword = !cleanIsPublic && password?.trim() ? password.trim().slice(0, 64) : "";
      const table = {
        id: `tbl_${Date.now()}_${crypto3.randomBytes(2).toString("hex")}`,
        inviteCode,
        hostUserId: account.userId,
        hostHandle: account.handle,
        title: cleanTitle,
        gameType: cleanGameType,
        targetRounds: cleanTargetRounds,
        mediaMode: mediaMode === "REQUIRED" || mediaMode === "OFF" ? mediaMode : "OPTIONAL",
        jokerMode: cleanGameType === "hokm" ? false : Boolean(jokerMode),
        targetScore: validTarget,
        currencyMode: currencyMode === "USDT" || currencyMode === "EITHER" ? currencyMode : "COINS",
        entryCoins: cleanCoins,
        entryUsdt: cleanUsdt,
        antiCheat: useAntiCheat,
        antiCheatFeeUsdt: useAntiCheat ? ANTI_CHEAT_FEE : 0,
        isPublic: cleanIsPublic,
        passwordHash: rawPassword ? hashSecret(rawPassword) : void 0,
        createdAt: Date.now()
      };
      db.tables[inviteCode] = table;
      saveDb(db);
      res.json({
        table: sanitizeTableForClient(table),
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId)
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u062E\u0637\u0627 \u062F\u0631 \u0627\u06CC\u062C\u0627\u062F \u0645\u06CC\u0632" });
    }
  });
  app.post("/api/tables/join", requireAuth, (req, res) => {
    const { code, password } = req.body;
    const cleanCode = (code || "").trim().toUpperCase();
    const table = db.tables[cleanCode];
    if (!table) {
      res.status(404).json({ error: "\u0645\u06CC\u0632 \u0628\u0627 \u0627\u06CC\u0646 \u06A9\u062F \u062F\u0639\u0648\u062A \u062F\u0631 \u0633\u0631\u0648\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const candidate = (password || "").trim();
    if (table.passwordHash) {
      if (!candidate || !verifySecret(candidate, table.passwordHash)) {
        res.status(403).json({ error: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0645\u06CC\u0632 \u0635\u062D\u06CC\u062D \u0646\u06CC\u0633\u062A." });
        return;
      }
    } else if (table.password) {
      const a = Buffer.from(table.password);
      const b = Buffer.from(candidate);
      if (a.length !== b.length || !crypto3.timingSafeEqual(a, b)) {
        res.status(403).json({ error: "\u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0645\u06CC\u0632 \u0635\u062D\u06CC\u062D \u0646\u06CC\u0633\u062A." });
        return;
      }
    }
    res.json({
      table: sanitizeTableForClient(table)
    });
  });
  app.post("/api/cheat-reports", requireAuth, (req, res) => {
    const account = req.authAccount;
    const {
      matchId,
      videoAuditId,
      tableName,
      suspectName,
      reason,
      antiCheatMatch = true
    } = req.body;
    const cleanReason = (reason || "").trim();
    if (cleanReason.length < 6) {
      res.status(400).json({ error: "\u0644\u0637\u0641\u0627\u064B \u0634\u0631\u062D \u062A\u062E\u0644\u0641 \u06CC\u0627 \u062A\u0628\u0627\u0646\u06CC \u0631\u0627 \u0628\u0627 \u062C\u0632\u0626\u06CC\u0627\u062A \u0628\u06CC\u0634\u062A\u0631 \u0628\u0646\u0648\u06CC\u0633\u06CC\u062F." });
      return;
    }
    const report = {
      id: `REP-${Date.now().toString().slice(-6)}`,
      reporterUserId: account.userId,
      reporterHandle: account.handle,
      matchId: (matchId || "live").trim(),
      videoAuditId: (videoAuditId || "VID-LIVE-AUDIT").trim(),
      tableName: (tableName || "\u0645\u06CC\u0632 \u0634\u0644\u0645").trim(),
      suspectName: (suspectName || "\u062D\u0631\u06CC\u0641 \u0633\u0631 \u0645\u06CC\u0632").trim(),
      reason: cleanReason.slice(0, 500),
      antiCheatMatch: Boolean(antiCheatMatch),
      status: "PENDING_SUPPORT_REVIEW",
      penaltyPolicy: "\u062F\u0631 \u0635\u0648\u0631\u062A \u0627\u062D\u0631\u0627\u0632 \u062A\u0642\u0644\u0628: \u0628\u0646 \u062D\u0633\u0627\u0628 \u0645\u062A\u0642\u0644\u0628 + \u06F2\u06F5\u066A \u067E\u0627\u062A \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC + \u06F7\u06F5\u066A \u067E\u0627\u062A \u0628\u06CC\u0646 \u062F\u0648 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u0633\u0627\u0644\u0645",
      createdAt: Date.now()
    };
    db.cheatReports.push(report);
    saveDb(db);
    res.json({
      report,
      message: "\u06AF\u0632\u0627\u0631\u0634 \u062A\u0642\u0644\u0628 \u0648 \u0641\u06CC\u0644\u0645 \u0628\u0627\u0632\u06CC \u0628\u0631\u0627\u06CC \u062A\u06CC\u0645 \u067E\u0634\u062A\u06CC\u0628\u0627\u0646\u06CC \u0627\u0631\u0633\u0627\u0644 \u0634\u062F."
    });
  });
  app.post("/api/user/privacy", requireAuth, (req, res) => {
    const account = req.authAccount;
    const {
      allowFriendSpectate,
      privacyHidePhone,
      privacyHideEmail,
      privacyHideFullName,
      invitePolicy,
      inviteNotifyPolicy
    } = req.body;
    if (typeof allowFriendSpectate === "boolean") account.allowFriendSpectate = allowFriendSpectate;
    if (typeof privacyHidePhone === "boolean") account.privacyHidePhone = privacyHidePhone;
    if (typeof privacyHideEmail === "boolean") account.privacyHideEmail = privacyHideEmail;
    if (typeof privacyHideFullName === "boolean") account.privacyHideFullName = privacyHideFullName;
    if (typeof invitePolicy === "string" && ["EVERYONE", "CONTACTS", "FRIENDS", "NOBODY"].includes(invitePolicy)) {
      account.invitePolicy = invitePolicy;
    }
    if (typeof inviteNotifyPolicy === "string" && ["EVERYONE", "CONTACTS", "FRIENDS", "NEVER"].includes(inviteNotifyPolicy)) {
      account.inviteNotifyPolicy = inviteNotifyPolicy;
    }
    saveDb(db);
    res.json({
      allowFriendSpectate: account.allowFriendSpectate ?? true,
      privacyHidePhone: account.privacyHidePhone ?? true,
      privacyHideEmail: account.privacyHideEmail ?? true,
      privacyHideFullName: account.privacyHideFullName ?? true,
      invitePolicy: account.invitePolicy || "EVERYONE",
      inviteNotifyPolicy: account.inviteNotifyPolicy || "EVERYONE"
    });
  });
  app.post("/api/user/profile", requireAuth, (req, res) => {
    const account = req.authAccount;
    const { handle, displayName, bio, phone, avatarUrl } = req.body || {};
    if (typeof handle === "string" && handle.trim()) {
      const clean = handle.trim();
      const nextHandle = clean.startsWith("@") ? clean : `@${clean}`;
      if (!HANDLE_REGEX.test(nextHandle)) {
        res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0631\u0628\u0631\u06CC \u0628\u0627\u06CC\u062F \u06F5 \u062A\u0627 \u06F2\u06F4 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0627\u0646\u06AF\u0644\u06CC\u0633\u06CC\u060C \u0639\u062F\u062F \u06CC\u0627 _ \u0628\u0627\u0634\u062F." });
        return;
      }
      const nextKey = nextHandle.toLowerCase();
      const prevKey = account.handle.toLowerCase();
      const existingOwnerId = db.handleIndex[nextKey];
      if (existingOwnerId && existingOwnerId !== account.userId) {
        res.status(409).json({ error: "\u0627\u06CC\u0646 \u0634\u0646\u0627\u0633\u0647 \u06A9\u0627\u0631\u0628\u0631\u06CC (@handle) \u0642\u0628\u0644\u0627\u064B \u062A\u0648\u0633\u0637 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u062F\u06CC\u06AF\u0631\u06CC \u062B\u0628\u062A \u0634\u062F\u0647 \u0627\u0633\u062A." });
        return;
      }
      if (prevKey !== nextKey) {
        if (db.handleIndex[prevKey] === account.userId) {
          delete db.handleIndex[prevKey];
        }
        account.handle = nextHandle;
        db.handleIndex[nextKey] = account.userId;
      } else {
        account.handle = nextHandle;
        db.handleIndex[nextKey] = account.userId;
      }
    }
    if (typeof displayName === "string" && displayName.trim()) {
      account.displayName = displayName.trim().slice(0, 40);
    }
    if (typeof bio === "string") {
      account.bio = bio.trim().slice(0, 160);
    }
    if (typeof phone === "string") {
      const trimmedPhone = phone.trim();
      const nextNorm = trimmedPhone ? normalizePhone(trimmedPhone) : "";
      const prevNorm = account.phone ? normalizePhone(account.phone) : "";
      if (nextNorm !== prevNorm) {
        account.phone = nextNorm || void 0;
        account.phoneVerified = false;
      }
    }
    if (typeof avatarUrl === "string" && avatarUrl.trim()) {
      const rawAvatar = avatarUrl.trim();
      const dataMatch = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(rawAvatar);
      if (dataMatch) {
        try {
          const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ""), "base64");
          if (buf.length > 0 && buf.length <= AVATAR_MAX_BYTES) {
            const ext = dataMatch[1].toLowerCase() === "png" ? "png" : dataMatch[1].toLowerCase() === "webp" ? "webp" : "jpg";
            fs2.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
            const safeId = account.userId.replace(/[^a-zA-Z0-9_]/g, "");
            const fileName = `${safeId}_${Date.now()}.${ext}`;
            fs2.writeFileSync(path2.join(AVATAR_UPLOAD_DIR, fileName), buf);
            account.avatarUrl = `/assets/uploads/avatars/${fileName}`;
          }
        } catch {
        }
      } else {
        const trimmed = rawAvatar.slice(0, 300);
        if (trimmed.startsWith("/")) {
          account.avatarUrl = trimmed;
        } else {
          try {
            const parsed = new URL(trimmed);
            if (parsed.protocol === "https:" || parsed.protocol === "http:") {
              account.avatarUrl = trimmed;
            }
          } catch {
          }
        }
      }
    }
    account.lastActiveAt = Date.now();
    saveDb(db);
    const vipActive = isAccountVipActive(account);
    res.json({
      ok: true,
      account: {
        userId: account.userId,
        handle: account.handle,
        displayName: account.displayName,
        bio: account.bio || "",
        avatarUrl: avatarOf(account),
        phone: account.phone || "",
        phoneVerified: Boolean(account.phoneVerified),
        walletAddress: account.walletAddress,
        coins: account.coins,
        usdt: account.usdt,
        isVip: vipActive,
        vipExpiresAt: account.vipExpiresAt ?? null,
        gamesPlayed: (account.defaultWins || 0) + (account.defaultLosses || 0),
        wins: account.defaultWins || 0,
        losses: account.defaultLosses || 0,
        shelemCount: account.shelemCount || 0,
        allowFriendSpectate: account.allowFriendSpectate ?? true,
        invitePolicy: account.invitePolicy || "EVERYONE",
        inviteNotifyPolicy: account.inviteNotifyPolicy || "EVERYONE",
        ...serializeAccountProgress(account)
      }
    });
  });
  app.get("/api/friends/:handle/live", requireAuth, (req, res) => {
    const rawHandle = decodeURIComponent(req.params.handle || "").trim();
    const normalized = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
    const targetId = db.handleIndex[normalized.toLowerCase()];
    const targetAcc = targetId ? db.accounts[targetId] : void 0;
    if (!targetAcc) {
      res.status(404).json({
        allowed: false,
        error: "\u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u062F\u0631 \u062D\u0627\u0644 \u062D\u0627\u0636\u0631 \u062F\u0631 \u0633\u0631\u0648\u0631 \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u06CC\u0627 \u062F\u0631 \u0628\u0627\u0632\u06CC \u0632\u0646\u062F\u0647 \u0646\u06CC\u0633\u062A."
      });
      return;
    }
    if (targetAcc.allowFriendSpectate === false) {
      res.status(403).json({
        allowed: false,
        error: "\u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u0646\u0645\u0627\u06CC\u0634 \u0628\u0627\u0632\u06CC \u0632\u0646\u062F\u0647 \u0628\u0647 \u062F\u0648\u0633\u062A\u0627\u0646 \u0631\u0627 \u062F\u0631 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u062D\u0631\u06CC\u0645 \u062E\u0635\u0648\u0635\u06CC \u0628\u0633\u062A\u0647 \u0627\u0633\u062A."
      });
      return;
    }
    let liveMatch = Array.from(liveMatches.values()).find(
      (m) => m.status === "active" && m.seats.some((s) => s.userId === targetAcc.userId)
    );
    if (!liveMatch) {
      const playingRoom = Object.values(db.rooms).find(
        (r) => r.status === "playing" && r.seats.some((s) => s.userId === targetAcc.userId)
      );
      if (playingRoom) {
        liveMatch = ensureLiveMatchForRoom(playingRoom) || void 0;
      }
    }
    if (!liveMatch) {
      res.status(404).json({
        allowed: false,
        error: "\u0627\u06CC\u0646 \u062F\u0648\u0633\u062A \u062F\u0631 \u062D\u0627\u0644 \u062D\u0627\u0636\u0631 \u0631\u0648\u06CC \u0645\u06CC\u0632 \u0641\u0639\u0627\u0644\u06CC \u0646\u06CC\u0633\u062A."
      });
      return;
    }
    const friendAbsSeat = Math.max(
      0,
      liveMatch.seats.findIndex((s) => s.userId === targetAcc.userId)
    );
    const toRel = (abs) => (abs - friendAbsSeat + 4) % 4;
    const friendTeamIsA = friendAbsSeat % 2 === 0;
    const nowMs = Date.now();
    res.json({
      allowed: true,
      snapshot: {
        matchId: liveMatch.roomId,
        friendName: targetAcc.displayName,
        friendHandle: targetAcc.handle,
        tableTitle: liveMatch.title,
        jokerMode: liveMatch.jokerMode,
        antiCheat: liveMatch.antiCheat,
        targetScore: liveMatch.targetScore,
        phase: liveMatch.phase,
        trumpSuit: liveMatch.trumpSuit,
        bidderName: liveMatch.bidderSeat !== null ? liveMatch.seats[liveMatch.bidderSeat]?.name || "\u062D\u0627\u06A9\u0645" : "\u2014",
        currentBid: liveMatch.currentBid,
        trickNumber: liveMatch.tricksPlayed + 1,
        scoreTeamA: friendTeamIsA ? liveMatch.scoreTeamA : liveMatch.scoreTeamB,
        scoreTeamB: friendTeamIsA ? liveMatch.scoreTeamB : liveMatch.scoreTeamA,
        cumulativeA: friendTeamIsA ? liveMatch.cumulativeA : liveMatch.cumulativeB,
        cumulativeB: friendTeamIsA ? liveMatch.cumulativeB : liveMatch.cumulativeA,
        seats: [0, 1, 2, 3].map((rel) => {
          const s = liveMatch.seats[(friendAbsSeat + rel) % 4];
          const acc = db.accounts[s.userId];
          const pingMs = acc?.pingUpdatedAt && nowMs - acc.pingUpdatedAt < 6e4 ? acc.pingMs : void 0;
          return {
            seat: rel,
            name: s.name,
            avatar: avatarOf(acc) || s.avatarUrl || `/assets/av-${s.seat % 3 + 1}.webp`,
            level: acc?.level ?? s.level ?? 0,
            pingMs
          };
        }),
        trickCards: liveMatch.trickCards.map((tc) => ({ seat: toRel(tc.seat), card: tc.card }))
      }
    });
  });
  const nowHm = () => {
    const d = /* @__PURE__ */ new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const roomSeatView = (room, seat) => {
    const acc = seat.userId ? db.accounts[seat.userId] : void 0;
    const inv = seat.invitedUserId ? db.accounts[seat.invitedUserId] : void 0;
    const pingMs = acc?.pingUpdatedAt && Date.now() - acc.pingUpdatedAt < 6e4 ? acc.pingMs : void 0;
    return {
      seat: seat.seat,
      userId: seat.userId || null,
      name: acc ? acc.displayName : "",
      handle: acc ? acc.handle : "",
      avatarUrl: avatarOf(acc),
      level: acc ? acc.level ?? 0 : 0,
      isVip: acc ? Boolean(acc.isVip) : false,
      pingMs,
      ready: Boolean(seat.ready),
      invitedUserId: seat.invitedUserId || null,
      invitedBy: seat.invitedBy || null,
      invitedName: inv ? inv.displayName : "",
      invitedHandle: inv ? inv.handle : "",
      ruleVote: seat.userId && room.ruleVotes ? room.ruleVotes[seat.userId] || null : null,
      mediaVote: Boolean(seat.userId && room.mediaVotes ? room.mediaVotes[seat.userId] : false)
    };
  };
  const computeRoomRuleVoteCounts = (room) => {
    const activeIds = new Set(room.seats.map((s) => s.userId).filter(Boolean));
    const votes = room.ruleVotes || {};
    let joker = 0;
    let classic = 0;
    for (const [uid, choice] of Object.entries(votes)) {
      if (!activeIds.has(uid)) continue;
      if (choice === "joker") joker += 1;
      else if (choice === "classic") classic += 1;
    }
    return { joker, classic };
  };
  const computeRoomMediaState = (room) => {
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith("tbl_"));
    const activeIds = room.seats.map((s) => s.userId).filter(Boolean);
    const votes = room.mediaVotes || {};
    const activeMediaVotes = {};
    let yes = 0;
    for (const uid of activeIds) {
      const agreed = Boolean(votes[uid]);
      activeMediaVotes[uid] = agreed;
      if (agreed) yes += 1;
    }
    const allowMedia = Boolean(room.allowMedia);
    const mediaAllowed = true;
    return {
      isCustom,
      allowMedia,
      mediaVotes: activeMediaVotes,
      mediaConsentCount: yes,
      mediaRequiredCount: 3,
      mediaAllowed
    };
  };
  const roomView = (room) => {
    const gameType = room.gameType || (room.tierId.startsWith("hokm_") ? "hokm" : "shelem");
    const ruleVoteCounts = computeRoomRuleVoteCounts(room);
    const activeVotes = {};
    if (room.ruleVotes) {
      const activeIds = new Set(room.seats.map((s) => s.userId).filter(Boolean));
      for (const [uid, choice] of Object.entries(room.ruleVotes)) {
        if (activeIds.has(uid)) activeVotes[uid] = choice;
      }
    }
    const mediaState = computeRoomMediaState(room);
    const isCustom = mediaState.isCustom;
    const locked = gameType === "shelem" && !isCustom ? ruleVoteCounts.joker >= 3 ? "joker" : ruleVoteCounts.classic >= 3 ? "classic" : null : null;
    const ruleTieBreakerNote = gameType === "shelem" && !isCustom && ruleVoteCounts.joker === 2 && ruleVoteCounts.classic === 2 ? "\u062A\u0633\u0627\u0648\u06CC \u06F2 \u0628\u0647 \u06F2 \u2014 \u062F\u0631 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u0628\u0627 \u067E\u062E\u0634 \u06A9\u0627\u0631\u062A \u062A\u06A9\u060C \u0646\u0648\u0639 \u0628\u0627\u0632\u06CC \u0645\u0634\u062E\u0635 \u0645\u06CC\u200C\u0634\u0648\u062F." : void 0;
    return {
      id: room.id,
      tierId: room.tierId,
      gameType,
      targetRounds: gameType === "hokm" ? room.targetRounds || HOKM_TARGET_ROUNDS : void 0,
      title: room.title,
      entryCoins: room.entryCoins,
      entryUsdt: room.entryUsdt,
      currency: room.currency,
      isPractice: room.isPractice,
      isPrivate: Boolean(room.isPrivate),
      isCustom,
      jokerMode: gameType === "hokm" ? false : Boolean(room.jokerMode ?? room.tierId !== "classic_no_joker"),
      ruleVotes: activeVotes,
      ruleVoteCounts,
      ruleLockedByMajority: locked,
      ruleTieBreakerNote,
      allowMedia: mediaState.allowMedia,
      mediaVotes: mediaState.mediaVotes,
      mediaConsentCount: mediaState.mediaConsentCount,
      mediaRequiredCount: mediaState.mediaRequiredCount,
      mediaAllowed: mediaState.mediaAllowed,
      inviteCode: room.inviteCode,
      hostUserId: room.hostUserId,
      seatInviters: room.seatInviters || {},
      status: room.status,
      seats: room.seats.map((s) => roomSeatView(room, s)),
      messages: (room.messages || []).slice(-40),
      occupied: room.seats.filter((s) => s.userId).length,
      readyDeadline: room.readyDeadline,
      createdAt: room.createdAt
    };
  };
  const appendRoomLog = (room, entry) => {
    if (!room.messages) room.messages = [];
    room.messages.push({
      id: `rm_${Date.now()}_${crypto3.randomBytes(2).toString("hex")}`,
      ...entry,
      time: nowHm()
    });
    if (room.messages.length > 60) {
      room.messages.splice(0, room.messages.length - 60);
    }
  };
  const pushNotification = (userId, n) => {
    const notif = {
      id: `ntf_${Date.now()}_${crypto3.randomBytes(3).toString("hex")}`,
      userId,
      ...n,
      createdAt: Date.now(),
      read: false
    };
    db.notifications.push(notif);
    if (db.notifications.length > 2e3) {
      db.notifications.splice(0, db.notifications.length - 2e3);
    }
    return notif;
  };
  const isFriendOf = (a, b) => Boolean(a.friends?.includes(b.userId) || b.friends?.includes(a.userId));
  const isContactOf = (owner, other) => Boolean(owner.contactUserIds?.includes(other.userId));
  const inviteAllowedByPolicy = (target, inviter) => {
    const policy = target.invitePolicy || "EVERYONE";
    if (policy === "NOBODY") return false;
    if (policy === "EVERYONE") return true;
    if (policy === "FRIENDS") return isFriendOf(target, inviter);
    return isContactOf(target, inviter);
  };
  const notifyAllowedByPolicy = (target, inviter) => {
    const policy = target.inviteNotifyPolicy || "EVERYONE";
    if (policy === "NEVER") return false;
    if (policy === "EVERYONE") return true;
    if (policy === "FRIENDS") return isFriendOf(target, inviter);
    return isContactOf(target, inviter);
  };
  const joinableSeatIndex = (room, userId) => {
    if (room.status !== "waiting") return -1;
    if (db.roomBans?.[room.id]?.[userId]) return -1;
    const mine = room.seats.find((s) => s.userId === userId);
    if (mine) return mine.seat;
    const reserved = room.seats.find((s) => !s.userId && s.invitedUserId === userId);
    if (reserved) return reserved.seat;
    const free = room.seats.find((s) => !s.userId && !s.invitedUserId);
    return free ? free.seat : -1;
  };
  registerMiniGameAccess("table", {
    isMember: (roomId, userId) => Boolean(db.rooms[roomId]?.seats?.some((s) => s.userId === userId)),
    getView: () => null
  });
  registerMiniGameAccess("match", {
    isMember: (roomId, userId) => Boolean(liveMatches.get(roomId)?.seats?.some((s) => s.userId === userId)),
    getView: () => null
  });
  const realtimeFingerprints = /* @__PURE__ */ new Map();
  const realtimeFingerprintOf = (kind, id) => {
    if (kind === "table") {
      const room = db.rooms[id];
      if (!room) return "";
      return [
        room.updatedAt || 0,
        room.status,
        (room.seats || []).map((s) => `${s.userId || "-"}:${s.ready ? 1 : 0}:${s.ruleVote || ""}:${s.mediaVote ? 1 : 0}`).join(","),
        (room.messages || []).length,
        room.ruleLockedByMajority || ""
      ].join("|");
    }
    const m = liveMatches.get(id);
    if (!m) return "";
    return [
      m.updatedAt || 0,
      m.phase,
      m.status,
      m.roundNumber,
      m.turnSeat,
      m.turnStartedAt || 0,
      (m.trickCards || []).length,
      (m.hands || []).map((h) => h?.length || 0).join(","),
      m.discardedCards?.length || 0,
      `${m.scoreTeamA}:${m.scoreTeamB}:${m.cumulativeA}:${m.cumulativeB}:${m.roundsTeamA}:${m.roundsTeamB}`,
      (m.nextHandReadySeats || []).length,
      (m.chat || []).length,
      m.trumpSuit || "",
      m.currentBid || 0,
      m.bidderSeat ?? ""
    ].join("|");
  };
  const notifyRealtimeState = (kind, id) => {
    try {
      const fp = realtimeFingerprintOf(kind, id);
      if (!fp) return;
      const key = `${kind}:${id}`;
      if (realtimeFingerprints.get(key) === fp) return;
      if (realtimeFingerprints.size > 4e3) realtimeFingerprints.clear();
      realtimeFingerprints.set(key, fp);
      publishRealtimeUpdate(kind, id);
    } catch {
    }
  };
  app.use((req, res, next) => {
    const reqPath = req.path || "";
    if (reqPath === "/api/rooms/enter" || reqPath === "/api/rooms/create" || reqPath === "/api/matches/live/start") {
      const origJson = res.json.bind(res);
      res.json = ((body) => {
        try {
          const id2 = String(body && (body.room?.id || body.match?.roomId) || "");
          if (id2) {
            const kind2 = reqPath === "/api/matches/live/start" ? "match" : "table";
            setTimeout(() => notifyRealtimeState(kind2, id2), 0);
          }
        } catch {
        }
        return origJson(body);
      });
      next();
      return;
    }
    const m = /^\/api\/(rooms|matches\/live)\/([^/]+)/.exec(reqPath);
    if (!m) {
      next();
      return;
    }
    const kind = m[1] === "rooms" ? "table" : "match";
    const id = decodeURIComponent(m[2]);
    const fire = () => notifyRealtimeState(kind, id);
    res.on("finish", fire);
    res.on("close", fire);
    next();
  });
  app.post("/api/rooms/enter", requireAuth, (req, res) => {
    try {
      pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
      const account = req.authAccount;
      const body = req.body || {};
      const tierId = String(body.tierId || "default").slice(0, 60);
      const customTable = Object.values(db.tables).find(
        (t) => t.id === tierId || body.inviteCode && t.inviteCode.toUpperCase() === String(body.inviteCode).trim().toUpperCase()
      );
      const derivedGameType = customTable?.gameType ? customTable.gameType : body.gameType === "hokm" || tierId.startsWith("hokm_") ? "hokm" : "shelem";
      const derivedIsCustom = Boolean(customTable || body.isPrivate || tierId.startsWith("tbl_"));
      const derivedPrivate = customTable ? !Boolean(customTable.isPublic) : typeof body.isPrivate === "boolean" ? body.isPrivate : Boolean(body.inviteCode);
      let room;
      if (body.roomId) {
        room = db.rooms[String(body.roomId)];
        if (!room) {
          res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
          return;
        }
      } else if (body.inviteCode && derivedPrivate) {
        const code = String(body.inviteCode).trim().toUpperCase();
        room = Object.values(db.rooms).find(
          (r) => r.inviteCode.toUpperCase() === code && r.status !== "closed"
        );
      } else if (!body.createNew && !derivedPrivate) {
        const code = body.inviteCode ? String(body.inviteCode).trim().toUpperCase() : "";
        room = Object.values(db.rooms).filter((r) => {
          const rType = r.gameType || (r.tierId.startsWith("hokm_") ? "hokm" : "shelem");
          return !r.isPractice && !r.isPrivate && r.status === "waiting" && rType === derivedGameType && (r.tierId === tierId || code && r.inviteCode.toUpperCase() === code);
        }).sort(
          (a, b) => b.seats.filter((s) => s.userId).length - a.seats.filter((s) => s.userId).length || b.createdAt - a.createdAt
        ).find((r) => joinableSeatIndex(r, account.userId) >= 0);
      }
      if (room) {
        if (db.roomBans?.[room.id]?.[account.userId]) {
          log.log("room", "room_enter_banned", { ...reqMeta(req), roomId: room.id, uid: account.userId });
          res.status(403).json({
            error: "\u0634\u0645\u0627 \u0628\u0647\u200C\u062F\u0644\u06CC\u0644 \u0622\u0645\u0627\u062F\u0647\u200C\u0646\u0634\u062F\u0646 \u0627\u0632 \u0627\u06CC\u0646 \u0627\u062A\u0627\u0642 \u0627\u062E\u0631\u0627\u062C \u0634\u062F\u0647\u200C\u0627\u06CC\u062F\u061B \u067E\u0633 \u0627\u0632 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u062F\u0631 \u0627\u06CC\u0646 \u0627\u062A\u0627\u0642\u060C \u0645\u062D\u062F\u0648\u062F\u06CC\u062A \u0634\u0645\u0627 \u0628\u0631\u062F\u0627\u0634\u062A\u0647 \u0645\u06CC\u200C\u0634\u0648\u062F."
          });
          return;
        }
        const seatIdx = joinableSeatIndex(room, account.userId);
        if (seatIdx < 0) {
          res.status(409).json({ error: "\u0627\u06CC\u0646 \u0645\u06CC\u0632 \u067E\u0631 \u0627\u0633\u062A \u06CC\u0627 \u0628\u0627\u0632\u06CC \u0622\u0646 \u0634\u0631\u0648\u0639 \u0634\u062F\u0647 \u0627\u0633\u062A." });
          return;
        }
        const now2 = Date.now();
        const seat = room.seats[seatIdx];
        if (!seat.userId) {
          if (seat.invitedBy && seat.invitedUserId === account.userId) {
            if (!room.seatInviters) room.seatInviters = {};
            room.seatInviters[account.userId] = seat.invitedBy;
          }
          seat.userId = account.userId;
          seat.ready = false;
          seat.joinedAt = now2;
          seat.invitedUserId = null;
          seat.invitedBy = null;
          seat.invitedAt = void 0;
        }
        seat.lastSeenAt = now2;
        room.updatedAt = now2;
        saveDb(db);
        log.log("room", "room_enter", {
          ...reqMeta(req),
          roomId: room.id,
          tierId: room.tierId,
          seat: seatIdx,
          uid: account.userId,
          occupied: room.seats.filter((s) => Boolean(s.userId)).length
        });
        res.json({ room: roomView(room), seat: seatIdx });
        return;
      }
      let inviteCode = derivedPrivate && body.inviteCode ? String(body.inviteCode).trim().toUpperCase() : "";
      if (!inviteCode && body.inviteCode && !Object.values(db.rooms).some(
        (r) => r.inviteCode.toUpperCase() === String(body.inviteCode).trim().toUpperCase() && r.status !== "closed"
      )) {
        inviteCode = String(body.inviteCode).trim().toUpperCase();
      }
      if (!inviteCode) {
        for (let i = 0; i < 8; i++) {
          const cand = `SHLM-${crypto3.randomBytes(2).toString("hex").toUpperCase()}`;
          if (!db.rooms[cand] && !Object.values(db.rooms).some((r) => r.inviteCode === cand) && !db.tables[cand]) {
            inviteCode = cand;
            break;
          }
        }
        if (!inviteCode) inviteCode = `SHLM-${Date.now().toString().slice(-5)}`;
      }
      const now = Date.now();
      const initialJokerMode = derivedGameType === "hokm" ? false : customTable ? Boolean(customTable.jokerMode) : typeof body.jokerMode === "boolean" ? body.jokerMode : tierId !== "classic_no_joker";
      const newRoom = {
        id: `room_${now}_${crypto3.randomBytes(2).toString("hex")}`,
        tierId,
        gameType: derivedGameType,
        targetRounds: derivedGameType === "hokm" ? customTable?.targetRounds || Number(body.targetRounds) || HOKM_TARGET_ROUNDS : void 0,
        title: String(body.title || (derivedGameType === "hokm" ? "\u0645\u06CC\u0632 \u062D\u06A9\u0645" : "\u0645\u06CC\u0632 \u0634\u0644\u0645")).slice(0, 48),
        entryCoins: Math.max(0, Math.round(Number(body.entryCoins) || 0)),
        entryUsdt: Math.max(0, Number(body.entryUsdt) || 0),
        currency: body.currency === "USDT" ? "USDT" : "COINS",
        isPractice: Boolean(body.isPractice),
        isPrivate: derivedPrivate,
        isCustom: derivedIsCustom,
        jokerMode: initialJokerMode,
        ruleVotes: {},
        ruleLockedByMajority: null,
        inviteCode,
        hostUserId: account.userId,
        seatInviters: {},
        seats: [
          { seat: 0, userId: account.userId, ready: false, lastSeenAt: now, joinedAt: now },
          { seat: 1, userId: null, ready: false },
          { seat: 2, userId: null, ready: false },
          { seat: 3, userId: null, ready: false }
        ],
        status: "waiting",
        createdAt: now,
        updatedAt: now
      };
      db.rooms[newRoom.id] = newRoom;
      saveDb(db);
      log.log("room", "room_create", {
        ...reqMeta(req),
        roomId: newRoom.id,
        tierId,
        gameType: derivedGameType,
        uid: account.userId,
        private: derivedPrivate
      });
      res.json({ room: roomView(newRoom), seat: 0 });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "\u0648\u0631\u0648\u062F \u0628\u0647 \u0645\u06CC\u0632 \u0646\u0627\u0645\u0648\u0641\u0642 \u0628\u0648\u062F." });
    }
  });
  app.get("/api/rooms/summary", (_req, res) => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const byTier = {};
    const waitingRooms = Object.values(db.rooms).filter((r) => !r.isPractice).sort((a, b) => b.createdAt - a.createdAt);
    for (const r of waitingRooms) {
      const t = byTier[r.tierId] || (byTier[r.tierId] = { waiting: 0, players: 0, playing: 0 });
      const occ = r.seats.filter((s) => s.userId).length;
      if (r.status === "waiting") {
        if (occ < 4) {
          t.waiting += 1;
          if (occ > t.players) t.players = occ;
        }
      } else if (r.status === "playing") {
        t.playing += 1;
      }
    }
    res.json({ byTier });
  });
  app.get("/api/rooms/:roomId", requireAuth, (req, res) => {
    const account = req.authAccount;
    const roomId = String(req.params.roomId || "");
    const existing = db.rooms[roomId];
    if (existing) {
      const seatNow = existing.seats.find((s) => s.userId === account.userId);
      if (seatNow) seatNow.lastSeenAt = Date.now();
    }
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const room = db.rooms[roomId];
    if (!room) {
      log.log("room", "room_get_404", { ...reqMeta(req), roomId, uid: account.userId }, { throttleMs: 2e3 });
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F \u06CC\u0627 \u0628\u0633\u062A\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/ready", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const seat = room.seats.find((s) => s.userId === account.userId);
    if (!seat) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0631\u0648\u06CC \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const now = Date.now();
    seat.lastSeenAt = now;
    const nextReady = Boolean((req.body || {}).ready);
    const rGameType = room.gameType || (room.tierId.startsWith("hokm_") ? "hokm" : "shelem");
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith("tbl_"));
    if (nextReady && rGameType === "shelem" && !isCustom && !room.ruleVotes?.[account.userId]) {
      res.status(400).json({ error: "\u0627\u0628\u062A\u062F\u0627 \u0627\u0632 \u0628\u0627\u0644\u0627\u06CC \u0635\u0641\u062D\u0647 \xAB\u0628\u0627 \u062C\u0648\u06A9\u0631\xBB \u06CC\u0627 \xAB\u06A9\u0644\u0627\u0633\u06CC\u06A9\xBB \u0631\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u06CC\u062F." });
      return;
    }
    seat.ready = nextReady;
    appendRoomLog(room, {
      userId: account.userId,
      sender: account.displayName,
      text: seat.ready ? `\xAB${account.displayName}\xBB \u062A\u06CC\u06A9 \u0622\u0645\u0627\u062F\u06AF\u06CC \u0632\u062F \u2713` : `\xAB${account.displayName}\xBB \u062A\u06CC\u06A9 \u0622\u0645\u0627\u062F\u06AF\u06CC \u0631\u0627 \u0628\u0631\u062F\u0627\u0634\u062A.`,
      kind: "ready"
    });
    const occupied = room.seats.filter((s) => s.userId).length;
    if (room.status === "waiting" && occupied === 4 && room.seats.every((s) => s.ready)) {
      room.status = "playing";
      room.readyDeadline = void 0;
      clearRoomBans(room.id);
      ensureLiveMatchForRoom(room);
    }
    room.updatedAt = now;
    saveDb(db);
    log.log("room", "room_ready", {
      roomId: room.id,
      uid: account.userId,
      ready: nextReady,
      occupied,
      status: room.status
    });
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/rule", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const rGameType = room.gameType || (room.tierId.startsWith("hokm_") ? "hokm" : "shelem");
    if (rGameType !== "shelem") {
      res.status(400).json({ error: "\u062A\u063A\u06CC\u06CC\u0631 \u062D\u0627\u0644\u062A \u062C\u0648\u06A9\u0631/\u06A9\u0644\u0627\u0633\u06CC\u06A9 \u0641\u0642\u0637 \u0628\u0631\u0627\u06CC \u0628\u0627\u0632\u06CC \u0634\u0644\u0645 \u0641\u0639\u0627\u0644 \u0627\u0633\u062A." });
      return;
    }
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith("tbl_"));
    if (!isCustom) {
      res.status(403).json({ error: "\u062F\u0631 \u0645\u06CC\u0632\u0647\u0627\u06CC \u0631\u0633\u0645\u06CC \u0646\u0648\u0639 \u0628\u0627\u0632\u06CC \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0631\u0627\u06CC\u200C\u06AF\u06CC\u0631\u06CC \u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u062A\u0639\u06CC\u06CC\u0646 \u0645\u06CC\u200C\u0634\u0648\u062F." });
      return;
    }
    if (room.hostUserId !== account.userId) {
      res.status(403).json({ error: "\u0641\u0642\u0637 \u0633\u0627\u0632\u0646\u062F\u0647 \u0645\u06CC\u0632 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u0642\u0648\u0627\u0646\u06CC\u0646 \u0631\u0627 \u062A\u063A\u06CC\u06CC\u0631 \u062F\u0647\u062F." });
      return;
    }
    if (room.status !== "waiting") {
      res.status(409).json({ error: "\u067E\u0633 \u0627\u0632 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u0627\u0645\u06A9\u0627\u0646 \u062A\u063A\u06CC\u06CC\u0631 \u0642\u0648\u0627\u0646\u06CC\u0646 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const nextJoker = Boolean((req.body || {}).jokerMode);
    room.jokerMode = nextJoker;
    const customTable = Object.values(db.tables).find(
      (t) => t.id === room.tierId || t.inviteCode.toUpperCase() === room.inviteCode.toUpperCase()
    );
    if (customTable) customTable.jokerMode = nextJoker;
    appendRoomLog(room, {
      userId: account.userId,
      sender: "\u0642\u0627\u0646\u0648\u0646 \u0645\u06CC\u0632",
      text: `\u0645\u06CC\u0632\u0628\u0627\u0646 \u062D\u0627\u0644\u062A \u0628\u0627\u0632\u06CC \u0631\u0627 \u0631\u0648\u06CC \xAB${nextJoker ? "\u0628\u0627 \u062C\u0648\u06A9\u0631" : "\u06A9\u0644\u0627\u0633\u06CC\u06A9"}\xBB \u0642\u0631\u0627\u0631 \u062F\u0627\u062F.`,
      kind: "rule"
    });
    room.updatedAt = Date.now();
    saveDb(db);
    log.log("room", "room_rule_set", { roomId: room.id, uid: account.userId, jokerMode: nextJoker });
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/media-permission", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const seat = room.seats.find((s) => s.userId === account.userId);
    if (!seat) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    if (room.status !== "waiting") {
      res.status(409).json({ error: "\u067E\u0633 \u0627\u0632 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u0627\u0645\u06A9\u0627\u0646 \u062A\u063A\u06CC\u06CC\u0631 \u0645\u062C\u0648\u0632 \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648 \u0645\u06CC\u06A9\u0631\u0648\u0641\u0648\u0646 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const allow = Boolean((req.body || {}).allow);
    if (!room.mediaVotes) room.mediaVotes = {};
    room.mediaVotes[account.userId] = allow;
    seat.mediaVote = allow;
    const ms = computeRoomMediaState(room);
    appendRoomLog(room, {
      userId: account.userId,
      sender: "\u0645\u062C\u0648\u0632 \u0631\u0633\u0627\u0646\u0647",
      text: allow ? `${account.displayName} \u0628\u0627 \u0641\u0639\u0627\u0644 \u0634\u062F\u0646 \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648 \u0645\u06CC\u06A9\u0631\u0648\u0641\u0648\u0646 \u062F\u0631 \u0628\u0627\u0632\u06CC \u0645\u0648\u0627\u0641\u0642\u062A \u06A9\u0631\u062F (${ms.mediaConsentCount}/\u06F3).` : `${account.displayName} \u0645\u0648\u0627\u0641\u0642\u062A \u0628\u0627 \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648 \u0645\u06CC\u06A9\u0631\u0648\u0641\u0648\u0646 \u062F\u0631 \u0628\u0627\u0632\u06CC \u0631\u0627 \u0644\u063A\u0648 \u06A9\u0631\u062F.`,
      kind: "rule"
    });
    room.updatedAt = Date.now();
    saveDb(db);
    log.log("room", "room_media_permission", { roomId: room.id, uid: account.userId, allow });
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/vote-rule", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const rGameType = room.gameType || (room.tierId.startsWith("hokm_") ? "hokm" : "shelem");
    if (rGameType !== "shelem") {
      res.status(400).json({ error: "\u0631\u0627\u06CC\u200C\u06AF\u06CC\u0631\u06CC \u062C\u0648\u06A9\u0631/\u06A9\u0644\u0627\u0633\u06CC\u06A9 \u0641\u0642\u0637 \u0628\u0631\u0627\u06CC \u0645\u06CC\u0632\u0647\u0627\u06CC \u0634\u0644\u0645 \u0627\u0633\u062A." });
      return;
    }
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith("tbl_"));
    if (isCustom) {
      res.status(400).json({ error: "\u062F\u0631 \u0645\u06CC\u0632 \u0633\u0627\u062E\u062A\u0647\u200C\u0634\u062F\u0647 \u062A\u0648\u0633\u0637 \u06A9\u0627\u0631\u0628\u0631\u060C \u0642\u0627\u0646\u0648\u0646 \u0631\u0627 \u0641\u0642\u0637 \u0633\u0627\u0632\u0646\u062F\u0647 \u0645\u06CC\u0632 \u062A\u0639\u06CC\u06CC\u0646 \u0645\u06CC\u200C\u06A9\u0646\u062F." });
      return;
    }
    if (room.status !== "waiting") {
      res.status(409).json({ error: "\u067E\u0633 \u0627\u0632 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u0627\u0645\u06A9\u0627\u0646 \u062A\u063A\u06CC\u06CC\u0631 \u0631\u0627\u06CC \u0646\u06CC\u0633\u062A." });
      return;
    }
    const seat = room.seats.find((s) => s.userId === account.userId);
    if (!seat) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0631\u0648\u06CC \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const voteRaw = String((req.body || {}).vote || "");
    if (voteRaw !== "joker" && voteRaw !== "classic") {
      res.status(400).json({ error: "\u06AF\u0632\u06CC\u0646\u0647 \u0631\u0627\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      return;
    }
    const vote = voteRaw;
    if (!room.ruleVotes) room.ruleVotes = {};
    const prevLocked = room.ruleLockedByMajority || null;
    if (prevLocked && vote !== prevLocked) {
      res.status(409).json({
        error: `\u0627\u06A9\u062B\u0631\u06CC\u062A (\u06F3 \u0628\u0627\u0632\u06CC\u06A9\u0646) \u062D\u0627\u0644\u062A \xAB${prevLocked === "joker" ? "\u0628\u0627 \u062C\u0648\u06A9\u0631" : "\u06A9\u0644\u0627\u0633\u06CC\u06A9"}\xBB \u0631\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0631\u062F\u0647\u200C\u0627\u0646\u062F. \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062E\u0627\u0631\u062C \u0634\u0648\u06CC\u062F \u06CC\u0627 \u0628\u0627 \u0627\u06CC\u0646 \u062D\u0627\u0644\u062A \u0628\u0627\u0632\u06CC \u06A9\u0646\u06CC\u062F.`
      });
      return;
    }
    room.ruleVotes[account.userId] = vote;
    seat.ruleVote = vote;
    seat.lastSeenAt = Date.now();
    const counts = computeRoomRuleVoteCounts(room);
    if (counts.joker >= 3) {
      room.ruleLockedByMajority = "joker";
      room.jokerMode = true;
    } else if (counts.classic >= 3) {
      room.ruleLockedByMajority = "classic";
      room.jokerMode = false;
    } else {
      room.ruleLockedByMajority = null;
      if (counts.joker > counts.classic) room.jokerMode = true;
      else if (counts.classic > counts.joker) room.jokerMode = false;
    }
    const voteLabel = vote === "joker" ? "\u0628\u0627 \u062C\u0648\u06A9\u0631" : "\u06A9\u0644\u0627\u0633\u06CC\u06A9";
    if (room.ruleLockedByMajority && room.ruleLockedByMajority !== prevLocked) {
      appendRoomLog(room, {
        userId: account.userId,
        sender: "\u0631\u0627\u06CC\u200C\u06AF\u06CC\u0631\u06CC \u0645\u06CC\u0632",
        text: `\u06F3 \u0628\u0627\u0632\u06CC\u06A9\u0646 \xAB${voteLabel}\xBB \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0631\u062F\u0646\u062F \u2014 \u062D\u0627\u0644\u062A \u0628\u0627\u0632\u06CC \u0642\u0641\u0644 \u0634\u062F. \u0646\u0641\u0631 \u0686\u0647\u0627\u0631\u0645 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062E\u0627\u0631\u062C \u0634\u0648\u062F \u06CC\u0627 \u0628\u0627 \u0627\u06CC\u0646 \u062D\u0627\u0644\u062A \u0628\u0627\u0632\u06CC \u06A9\u0646\u062F.`,
        kind: "rule"
      });
    } else if (counts.joker === 2 && counts.classic === 2) {
      appendRoomLog(room, {
        userId: account.userId,
        sender: "\u0631\u0627\u06CC\u200C\u06AF\u06CC\u0631\u06CC \u0645\u06CC\u0632",
        text: "\u0631\u0627\u06CC\u200C\u0647\u0627 \u06F2 \u0628\u0647 \u06F2 \u0645\u0633\u0627\u0648\u06CC \u0634\u062F \u2014 \u062F\u0631 \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u0628\u0627 \u067E\u062E\u0634 \u06A9\u0627\u0631\u062A \u062A\u06A9\u060C \u0646\u0648\u0639 \u0628\u0627\u0632\u06CC \u0645\u0634\u062E\u0635 \u0645\u06CC\u200C\u0634\u0648\u062F.",
        kind: "rule"
      });
    } else {
      appendRoomLog(room, {
        userId: account.userId,
        sender: account.displayName,
        text: `\xAB${account.displayName}\xBB \u0628\u0647 \u062D\u0627\u0644\u062A \xAB${voteLabel}\xBB \u0631\u0627\u06CC \u062F\u0627\u062F.`,
        kind: "rule"
      });
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log("room", "room_vote_rule", {
      roomId: room.id,
      uid: account.userId,
      vote,
      joker: counts.joker,
      classic: counts.classic,
      locked: room.ruleLockedByMajority
    });
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/chat", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = room.seats.find((s) => s.userId === account.userId);
    if (!mySeat) {
      res.status(403).json({ error: "\u0641\u0642\u0637 \u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u062F\u0627\u062E\u0644 \u0627\u062A\u0627\u0642 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u067E\u06CC\u0627\u0645 \u0627\u0631\u0633\u0627\u0644 \u06A9\u0646\u0646\u062F." });
      return;
    }
    const text = String((req.body || {}).text || "").trim().slice(0, 180);
    if (!text) {
      res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u06CC\u0627\u0645 \u062E\u0627\u0644\u06CC \u0627\u0633\u062A." });
      return;
    }
    const now = Date.now();
    mySeat.lastSeenAt = now;
    appendRoomLog(room, {
      userId: account.userId,
      sender: account.displayName,
      text,
      kind: "chat"
    });
    room.updatedAt = now;
    saveDb(db);
    log.log("room", "room_chat", { roomId: room.id, uid: account.userId, text: text.slice(0, 120) });
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/leave", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.json({ ok: true });
      return;
    }
    for (const seat of room.seats) {
      if (seat.userId === account.userId) {
        seat.userId = null;
        seat.ready = false;
        seat.lastSeenAt = void 0;
        seat.joinedAt = void 0;
      }
      if (!seat.userId && seat.invitedBy === account.userId) {
        seat.invitedUserId = null;
        seat.invitedBy = null;
        seat.invitedAt = void 0;
      }
    }
    if (room.seatInviters?.[account.userId]) {
      delete room.seatInviters[account.userId];
    }
    if (room.ruleVotes?.[account.userId]) {
      delete room.ruleVotes[account.userId];
      const counts = computeRoomRuleVoteCounts(room);
      if (counts.joker < 3 && counts.classic < 3) {
        room.ruleLockedByMajority = null;
      }
    }
    if (room.mediaVotes?.[account.userId] !== void 0) {
      delete room.mediaVotes[account.userId];
    }
    const occupied = room.seats.filter((s) => s.userId).length;
    if (occupied === 0) {
      delete db.rooms[room.id];
      clearRoomBans(room.id);
    } else {
      if (room.hostUserId === account.userId) {
        const nextHost = room.seats.find((s) => s.userId);
        if (nextHost?.userId) room.hostUserId = nextHost.userId;
      }
      if (room.status === "playing") room.status = "waiting";
      if (occupied < 4) room.readyDeadline = void 0;
      room.updatedAt = Date.now();
    }
    saveDb(db);
    log.log("room", "room_leave", {
      ...reqMeta(req),
      roomId: room.id,
      uid: account.userId,
      occupiedAfter: occupied,
      roomDeleted: occupied === 0
    });
    res.json({ ok: true });
  });
  app.post("/api/rooms/:roomId/invite", requireAuth, (req, res) => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = room.seats.find((s) => s.userId === account.userId);
    if (!mySeat) {
      res.status(403).json({ error: "\u0641\u0642\u0637 \u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u062F\u0627\u062E\u0644 \u0645\u06CC\u0632 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u0646\u062F \u062F\u0639\u0648\u062A \u0628\u0641\u0631\u0633\u062A\u0646\u062F." });
      return;
    }
    mySeat.lastSeenAt = Date.now();
    if (room.isPrivate && room.hostUserId !== account.userId) {
      res.status(403).json({ error: "\u062F\u0631 \u0645\u06CC\u0632 \u062E\u0635\u0648\u0635\u06CC \u0641\u0642\u0637 \u0645\u0627\u0644\u06A9 \u0645\u06CC\u0632 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u0631\u0627 \u0631\u0648\u06CC \u0635\u0646\u062F\u0644\u06CC\u200C\u0647\u0627 \u0628\u0646\u0634\u0627\u0646\u062F." });
      return;
    }
    const { seat, handle, userId, phone } = req.body || {};
    const seatIdx = Number(seat);
    const targetSeat = Number.isInteger(seatIdx) ? room.seats[seatIdx] : void 0;
    if (!targetSeat) {
      res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0635\u0646\u062F\u0644\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      return;
    }
    if (targetSeat.userId) {
      res.status(409).json({ error: "\u0627\u06CC\u0646 \u0635\u0646\u062F\u0644\u06CC \u067E\u0631 \u0627\u0633\u062A." });
      return;
    }
    if (!room.isPrivate) {
      if (targetSeat.invitedUserId && targetSeat.invitedBy && targetSeat.invitedBy !== account.userId) {
        res.status(409).json({ error: "\u0627\u06CC\u0646 \u0635\u0646\u062F\u0644\u06CC \u0628\u0631\u0627\u06CC \u062F\u0639\u0648\u062A \u0628\u0627\u0632\u06CC\u06A9\u0646 \u062F\u06CC\u06AF\u0631\u06CC \u0631\u0632\u0631\u0648 \u0634\u062F\u0647 \u0627\u0633\u062A." });
        return;
      }
      const pendingByMe = room.seats.filter(
        (s) => s.seat !== seatIdx && !s.userId && s.invitedUserId && s.invitedBy === account.userId
      ).length;
      const seatedByMe = room.seats.filter(
        (s) => s.userId && room.seatInviters?.[s.userId] === account.userId
      ).length;
      if (pendingByMe + seatedByMe >= 1) {
        res.status(403).json({ error: "\u062F\u0631 \u0645\u06CC\u0632\u0647\u0627\u06CC \u0639\u0645\u0648\u0645\u06CC \u0647\u0631 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u0641\u0642\u0637 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u06CC\u06A9 \u0646\u0641\u0631 \u0631\u0627 \u062F\u0639\u0648\u062A \u06A9\u0646\u062F." });
        return;
      }
    }
    let target;
    if (userId) target = db.accounts[String(userId)];
    else if (handle) {
      const raw = String(handle).trim();
      const norm = raw.startsWith("@") ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      target = id ? db.accounts[id] : void 0;
    } else if (phone) {
      const p = normalizePhone(String(phone));
      target = Object.values(db.accounts).find((a) => a.phone && normalizePhone(a.phone) === p);
    }
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F\u061B \u0634\u0646\u0627\u0633\u0647 (@handle) \u06CC\u0627 \u0634\u0645\u0627\u0631\u0647 \u0631\u0627 \u0628\u0631\u0631\u0633\u06CC \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (target.userId === account.userId) {
      res.status(400).json({ error: "\u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u062F\u0639\u0648\u062A \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (room.seats.some((s) => s.userId === target.userId)) {
      res.status(409).json({ error: "\u0627\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631 \u0647\u0645\u06CC\u0646 \u062D\u0627\u0644\u0627 \u0631\u0648\u06CC \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u0646\u0634\u0633\u062A\u0647 \u0627\u0633\u062A." });
      return;
    }
    if (room.seats.some((s) => s.seat !== seatIdx && !s.userId && s.invitedUserId === target.userId)) {
      res.status(409).json({ error: "\u0627\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631 \u0642\u0628\u0644\u0627\u064B \u0628\u0631\u0627\u06CC \u0635\u0646\u062F\u0644\u06CC \u062F\u06CC\u06AF\u0631\u06CC \u0631\u0648\u06CC \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u062F\u0639\u0648\u062A \u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    if (!inviteAllowedByPolicy(target, account)) {
      res.status(403).json({ error: "\u0627\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631 \u0627\u062C\u0627\u0632\u0647\u0654 \u062F\u0639\u0648\u062A\u200C\u0634\u062F\u0646 \u0628\u0647 \u0645\u06CC\u0632 \u0631\u0627 \u0628\u0631\u0627\u06CC \u0634\u0645\u0627 \u0628\u0627\u0632 \u0646\u06AF\u0630\u0627\u0634\u062A\u0647 \u0627\u0633\u062A." });
      return;
    }
    targetSeat.invitedUserId = target.userId;
    targetSeat.invitedBy = account.userId;
    targetSeat.invitedAt = Date.now();
    const notified = notifyAllowedByPolicy(target, account);
    if (notified) {
      pushNotification(target.userId, {
        type: "TABLE_INVITE",
        fromUserId: account.userId,
        fromName: account.displayName,
        roomId: room.id,
        roomTitle: room.title,
        seat: seatIdx,
        message: `${account.displayName} \u0634\u0645\u0627 \u0631\u0627 \u0628\u0647 \u0645\u06CC\u0632 \xAB${room.title}\xBB \u062F\u0639\u0648\u062A \u06A9\u0631\u062F.`
      });
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log("room", "room_invite", {
      ...reqMeta(req),
      roomId: room.id,
      uid: account.userId,
      targetUid: target.userId,
      seat: seatIdx,
      notified
    });
    res.json({
      ok: true,
      notified,
      seat: seatIdx,
      room: roomView(room),
      target: { userId: target.userId, handle: target.handle, displayName: target.displayName }
    });
  });
  app.post("/api/rooms/:roomId/decline", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (room) {
      const seatIdx = Number((req.body || {}).seat);
      const seat = room.seats.find((s) => s.seat === seatIdx);
      if (seat && seat.invitedUserId === account.userId) {
        seat.invitedUserId = null;
        seat.invitedBy = null;
        seat.invitedAt = void 0;
        room.updatedAt = Date.now();
        saveDb(db);
      }
    }
    for (const n of db.notifications) {
      if (n.userId === account.userId && n.roomId === String(req.params.roomId || "") && n.type === "TABLE_INVITE") {
        n.read = true;
      }
    }
    saveDb(db);
    log.log("room", "room_invite_decline", { roomId: String(req.params.roomId || ""), uid: account.userId });
    res.json({ ok: true });
  });
  app.post("/api/rooms/:roomId/kick", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    if (room.hostUserId !== account.userId) {
      res.status(403).json({ error: "\u0641\u0642\u0637 \u0645\u06CC\u0632\u0628\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u0628\u0627\u0632\u06CC\u06A9\u0646 \u0631\u0627 \u0627\u0632 \u0635\u0646\u062F\u0644\u06CC \u0628\u0631\u062F\u0627\u0631\u062F." });
      return;
    }
    const kickIsCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith("tbl_"));
    if (!kickIsCustom) {
      res.status(403).json({ error: "\u062F\u0631 \u0645\u06CC\u0632\u0647\u0627\u06CC \u0631\u0633\u0645\u06CC \u0627\u0645\u06A9\u0627\u0646 \u0628\u0631\u062F\u0627\u0634\u062A\u0646 \u0628\u0627\u0632\u06CC\u06A9\u0646 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
      return;
    }
    const seatIdx = Number((req.body || {}).seat);
    const seat = room.seats.find((s) => s.seat === seatIdx);
    if (!seat || seat.userId === account.userId) {
      res.status(400).json({ error: "\u0627\u06CC\u0646 \u0635\u0646\u062F\u0644\u06CC \u0642\u0627\u0628\u0644 \u062D\u0630\u0641 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const kickedAcc = seat.userId ? db.accounts[seat.userId] : void 0;
    if (seat.userId && room.seatInviters?.[seat.userId]) {
      delete room.seatInviters[seat.userId];
    }
    if (seat.userId && room.mediaVotes?.[seat.userId] !== void 0) {
      delete room.mediaVotes[seat.userId];
    }
    seat.userId = null;
    seat.ready = false;
    seat.mediaVote = void 0;
    seat.lastSeenAt = void 0;
    seat.joinedAt = void 0;
    seat.invitedUserId = null;
    seat.invitedBy = null;
    seat.invitedAt = void 0;
    if (kickedAcc) {
      appendRoomLog(room, {
        userId: account.userId,
        sender: account.displayName,
        text: `\xAB${kickedAcc.displayName}\xBB \u062A\u0648\u0633\u0637 \u0645\u06CC\u0632\u0628\u0627\u0646 \u0627\u0632 \u0635\u0646\u062F\u0644\u06CC \u0628\u0631\u062F\u0627\u0634\u062A\u0647 \u0634\u062F.`,
        kind: "kick"
      });
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log("room", "room_kick", {
      ...reqMeta(req),
      roomId: room.id,
      uid: account.userId,
      kickedUid: kickedAcc?.userId,
      seat: seatIdx
    });
    res.json({ room: roomView(room) });
  });
  app.post("/api/rooms/:roomId/seat-move", requireAuth, (req, res) => {
    const account = req.authAccount;
    const room = db.rooms[String(req.params.roomId || "")];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    if (room.hostUserId !== account.userId) {
      res.status(403).json({ error: "\u0641\u0642\u0637 \u0645\u06CC\u0632\u0628\u0627\u0646 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062C\u0627\u06CC \u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u0631\u0627 \u062C\u0627\u0628\u062C\u0627 \u06A9\u0646\u062F." });
      return;
    }
    const moveIsCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith("tbl_"));
    if (!moveIsCustom) {
      res.status(403).json({ error: "\u062F\u0631 \u0645\u06CC\u0632\u0647\u0627\u06CC \u0631\u0633\u0645\u06CC \u0627\u0645\u06A9\u0627\u0646 \u062C\u0627\u0628\u062C\u0627\u06CC\u06CC \u0628\u0627\u0632\u06CC\u06A9\u0646\u0627\u0646 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
      return;
    }
    if (room.status !== "waiting") {
      res.status(400).json({ error: "\u062C\u0627\u0628\u062C\u0627\u06CC\u06CC \u0641\u0642\u0637 \u062F\u0631 \u0627\u062A\u0627\u0642 \u0627\u0646\u062A\u0638\u0627\u0631 \u0645\u0645\u06A9\u0646 \u0627\u0633\u062A." });
      return;
    }
    const fromIdx = Number((req.body || {}).fromSeat);
    const toIdx = Number((req.body || {}).toSeat);
    if (!Number.isInteger(fromIdx) || !Number.isInteger(toIdx) || fromIdx === toIdx) {
      res.status(400).json({ error: "\u0634\u0645\u0627\u0631\u0647 \u0635\u0646\u062F\u0644\u06CC \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      return;
    }
    const fromSeat = room.seats.find((s) => s.seat === fromIdx);
    const toSeat = room.seats.find((s) => s.seat === toIdx);
    if (!fromSeat || !toSeat) {
      res.status(400).json({ error: "\u0635\u0646\u062F\u0644\u06CC \u0645\u0648\u0631\u062F \u0646\u0638\u0631 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    if (!fromSeat.userId) {
      res.status(400).json({ error: "\u0627\u06CC\u0646 \u0635\u0646\u062F\u0644\u06CC \u062E\u0627\u0644\u06CC \u0627\u0633\u062A." });
      return;
    }
    const swapFields = ["userId", "ready", "lastSeenAt", "joinedAt", "mediaVote", "invitedUserId", "invitedBy", "invitedAt"];
    for (const f of swapFields) {
      const a = fromSeat[f];
      fromSeat[f] = toSeat[f];
      toSeat[f] = a;
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log("room", "room_seat_move", { roomId: room.id, uid: account.userId, from: fromIdx, to: toIdx });
    res.json({ room: roomView(room) });
  });
  const liveMatches = /* @__PURE__ */ new Map();
  const LIVE_TURN_BID_SEC = 15;
  const LIVE_TURN_KITTY_SEC = 35;
  const LIVE_TURN_TRUMP_SEC = 15;
  const LIVE_TURN_PLAY_SEC = 15;
  const getLiveTurnLimitSeconds = (phase) => {
    if (phase === "KITTY_DISCARD") return LIVE_TURN_KITTY_SEC;
    if (phase === "HOKM_TRUMP") return LIVE_TURN_TRUMP_SEC;
    if (phase === "BIDDING") return LIVE_TURN_BID_SEC;
    return LIVE_TURN_PLAY_SEC;
  };
  const getOfficialTargetScore = (tierId, jokerMode) => {
    switch (tierId) {
      case "starter_joker":
        return jokerMode ? 400 : 300;
      case "classic_no_joker":
        return jokerMode ? 650 : 500;
      case "pro_joker":
        return jokerMode ? 900 : 700;
      case "shah_heavy":
        return jokerMode ? 1100 : 900;
      case "vip_usdt":
        return jokerMode ? 1200 : 1e3;
      default:
        return jokerMode ? 700 : 500;
    }
  };
  const dealLiveHokmHand = (m) => {
    const { initial5, batch4A, batch4B } = dealHokmStages(m.hakemSeat);
    m.hands = initial5;
    m.hokmPendingBatchA = batch4A;
    m.hokmPendingBatchB = batch4B;
    m.kitty = [];
    m.discardedCards = [];
    m.discardedPoints = 0;
    m.phase = "HOKM_TRUMP";
    m.turnSeat = m.hakemSeat;
    m.turnStartedAt = Date.now();
    m.bidderSeat = m.hakemSeat;
    m.passedSeats = [];
    m.seatBids = {};
    m.trumpSuit = null;
    m.trickCards = [];
    m.tricksPlayed = 0;
    m.tricksTeamA = 0;
    m.tricksTeamB = 0;
    m.scoreTeamA = 0;
    m.scoreTeamB = 0;
    m.lastTrickWinnerSeat = null;
    m.lastCompletedTrick = null;
    m.nextHandReadySeats = [];
    m.moveLogs = [];
    m.updatedAt = Date.now();
  };
  const dealLiveHand = (m) => {
    if (m.gameType === "hokm") {
      dealLiveHokmHand(m);
      return;
    }
    const { hands, kitty } = dealShelemHands(m.jokerMode);
    m.hands = hands;
    m.kitty = kitty;
    m.discardedCards = [];
    m.discardedPoints = 0;
    m.phase = "BIDDING";
    m.turnSeat = (m.dealerSeat + 1) % 4;
    m.turnStartedAt = Date.now();
    m.currentBid = 95;
    m.bidderSeat = null;
    m.passedSeats = [];
    m.seatBids = {};
    m.trumpSuit = null;
    m.trickCards = [];
    m.tricksPlayed = 0;
    m.tricksTeamA = 0;
    m.tricksTeamB = 0;
    m.scoreTeamA = 0;
    m.scoreTeamB = 0;
    m.lastTrickWinnerSeat = null;
    m.lastCompletedTrick = null;
    m.nextHandReadySeats = [];
    m.updatedAt = Date.now();
  };
  const ensureLiveMatchForRoom = (room) => {
    const existing = liveMatches.get(room.id);
    if (existing) return existing;
    if (room.seats.filter((s) => s.userId).length < 4) return null;
    const customTable = Object.values(db.tables).find(
      (t) => t.id === room.tierId || t.inviteCode.toUpperCase() === room.inviteCode.toUpperCase()
    );
    const gameType = room.gameType || customTable?.gameType || (room.tierId.startsWith("hokm_") ? "hokm" : "shelem");
    const isCustom = Boolean(room.isCustom || room.isPrivate || customTable || room.tierId.startsWith("tbl_"));
    const seats = room.seats.map((s, idx) => {
      const acc = s.userId ? db.accounts[s.userId] : void 0;
      return {
        seat: idx,
        userId: s.userId || "",
        name: acc?.displayName || `\u0628\u0627\u0632\u06CC\u06A9\u0646 ${idx + 1}`,
        handle: acc?.handle || `@player_${idx + 1}`,
        avatarUrl: avatarOf(acc),
        level: acc?.level ?? 0,
        isVip: acc ? isAccountVipActive(acc) : false
      };
    });
    let jokerMode = false;
    let ruleTieBreaker = null;
    if (gameType === "shelem") {
      if (isCustom) {
        jokerMode = typeof room.jokerMode === "boolean" ? room.jokerMode : customTable ? Boolean(customTable.jokerMode) : room.tierId !== "classic_no_joker";
      } else {
        const counts = computeRoomRuleVoteCounts(room);
        if (counts.joker >= 3 || counts.joker > counts.classic) {
          jokerMode = true;
        } else if (counts.classic >= 3 || counts.classic > counts.joker) {
          jokerMode = false;
        } else if (counts.joker === 2 && counts.classic === 2) {
          const draw = runAceDrawSeat(0);
          const winnerUser = room.seats[draw.winnerSeat]?.userId;
          const winnerVote = winnerUser && room.ruleVotes ? room.ruleVotes[winnerUser] : "classic";
          jokerMode = winnerVote === "joker";
          ruleTieBreaker = {
            winnerSeat: draw.winnerSeat,
            winnerName: seats[draw.winnerSeat]?.name || `\u0628\u0627\u0632\u06CC\u06A9\u0646 ${draw.winnerSeat + 1}`,
            aceCard: draw.aceCard,
            chosenJokerMode: jokerMode
          };
        } else {
          jokerMode = typeof room.jokerMode === "boolean" ? room.jokerMode : room.tierId !== "classic_no_joker";
        }
      }
    }
    const firstHakem = gameType === "hokm" ? runAceDrawSeat(0).winnerSeat : 0;
    const targetScore = gameType === "hokm" ? room.targetRounds || customTable?.targetRounds || HOKM_TARGET_ROUNDS : customTable ? customTable.targetScore : getOfficialTargetScore(room.tierId, jokerMode);
    const initialMediaVotes = {};
    let initialMediaYes = 0;
    for (const s of seats) {
      if (!s.userId) continue;
      const agreed = Boolean(room.mediaVotes?.[s.userId]);
      initialMediaVotes[s.userId] = agreed;
      if (agreed) initialMediaYes += 1;
    }
    const match = {
      roomId: room.id,
      tierId: room.tierId,
      gameType,
      targetRounds: gameType === "hokm" ? room.targetRounds || customTable?.targetRounds || HOKM_TARGET_ROUNDS : 0,
      title: room.title,
      jokerMode,
      ruleTieBreaker,
      antiCheat: Boolean(customTable?.antiCheat),
      mediaVotes: initialMediaVotes,
      mediaAllowed: initialMediaYes >= 3,
      currency: room.currency,
      entryCoins: room.entryCoins,
      entryUsdt: room.entryUsdt,
      targetScore,
      seats,
      phase: gameType === "hokm" ? "HOKM_TRUMP" : "BIDDING",
      status: "active",
      roundNumber: 1,
      dealerSeat: 3,
      hakemSeat: firstHakem,
      turnSeat: firstHakem,
      turnStartedAt: Date.now(),
      hands: [[], [], [], []],
      hokmPendingBatchA: null,
      hokmPendingBatchB: null,
      kitty: [],
      discardedCards: [],
      discardedPoints: 0,
      currentBid: 95,
      bidderSeat: gameType === "hokm" ? firstHakem : null,
      passedSeats: [],
      seatBids: {},
      trumpSuit: null,
      trickCards: [],
      tricksPlayed: 0,
      tricksTeamA: 0,
      tricksTeamB: 0,
      scoreTeamA: 0,
      scoreTeamB: 0,
      cumulativeA: 0,
      cumulativeB: 0,
      roundsTeamA: 0,
      roundsTeamB: 0,
      lastTrickWinnerSeat: null,
      lastCompletedTrick: null,
      lastHandSummary: null,
      winnerTeam: null,
      nextHandReadySeats: [],
      moveLogs: [],
      chat: [],
      settled: false,
      updatedAt: Date.now()
    };
    if (ruleTieBreaker) {
      match.chat.push({
        id: `mc_tie_${Date.now()}`,
        seat: ruleTieBreaker.winnerSeat,
        sender: "\u0642\u0631\u0639\u0647 \u0622\u0633",
        text: `\u0631\u0627\u06CC\u200C\u0647\u0627 \u06F2 \u0628\u0647 \u06F2 \u0634\u062F! \xAB${ruleTieBreaker.winnerName}\xBB \u062A\u06A9 \u0622\u0648\u0631\u062F \u0648 \u0628\u0627\u0632\u06CC \xAB${jokerMode ? "\u0628\u0627 \u062C\u0648\u06A9\u0631" : "\u06A9\u0644\u0627\u0633\u06CC\u06A9"}\xBB \u0634\u0631\u0648\u0639 \u0645\u06CC\u200C\u0634\u0648\u062F.`,
        time: nowHm()
      });
    }
    dealLiveHand(match);
    liveMatches.set(room.id, match);
    room.status = "playing";
    room.readyDeadline = void 0;
    clearRoomBans(room.id);
    room.updatedAt = Date.now();
    log.log("room", "match_started", { roomId: room.id, tierId: room.tierId, gameType, jokerMode });
    return match;
  };
  const settleLiveMatch = (m) => {
    if (m.settled || !m.winnerTeam) return;
    m.settled = true;
    m.status = "finished";
    log.log("room", "match_finished", { roomId: m.roomId, tierId: m.tierId, winnerTeam: m.winnerTeam, rounds: m.roundNumber });
    const isOfficial = Object.prototype.hasOwnProperty.call(DEFAULT_TABLE_XP_RULES, m.tierId);
    const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const entryFee = m.currency === "USDT" ? m.entryUsdt : m.entryCoins;
    const roundAsset = (val) => m.currency === "USDT" ? Math.round(val * 1e3) / 1e3 : Math.round(val * 100) / 100;
    for (const s of m.seats) {
      const acc = db.accounts[s.userId];
      if (!acc) continue;
      const myTeam = s.seat % 2 === 0 ? "A" : "B";
      const won = myTeam === m.winnerTeam;
      const feeFactor = isAccountVipActive(acc) ? 0.99 : 0.9;
      const winnerSharePayout = entryFee > 0 ? roundAsset(entryFee * 2 * feeFactor) : 0;
      const escrows = db.activeEscrowsByUser[acc.userId] || [];
      const idx = escrows.findIndex((e) => e.currency === m.currency);
      if (idx >= 0) {
        escrows.splice(idx, 1);
        db.activeEscrowsByUser[acc.userId] = escrows;
        if (won && winnerSharePayout > 0) {
          appendDoubleEntryTx({
            type: "MATCH_WIN",
            titleFa: `\u062C\u0627\u06CC\u0632\u0647 \u0628\u0631\u062F \u0686\u0646\u062F\u0646\u0641\u0631\u0647 \u062F\u0631 ${m.title}${isAccountVipActive(acc) ? " (\u06A9\u0627\u0631\u0645\u0632\u062F \u06F1\u066A VIP)" : ""}`,
            asset: m.currency,
            amount: winnerSharePayout,
            fromAccount: "MATCH_ESCROW",
            toAccount: acc.userId,
            note: `\u0646\u062A\u06CC\u062C\u0647 \u062A\u06CC\u0645\u06CC: ${m.cumulativeA} \u0628\u0647 ${m.cumulativeB}`
          });
        }
      }
      applyServerMatchProgress(acc, isOfficial ? m.tierId : void 0, won);
      const streak = db.dailyStreakByUser[acc.userId] || {
        day: 0,
        claimedDays: [],
        lastClaimDate: null,
        lastPlayedDate: null
      };
      streak.lastPlayedDate = today;
      db.dailyStreakByUser[acc.userId] = streak;
    }
    const room = db.rooms[m.roomId];
    if (room) {
      room.status = "closed";
      room.updatedAt = Date.now();
    }
    saveDb(db);
  };
  const applyLiveBidAction = (m, seat, action, amount) => {
    if (m.phase !== "BIDDING" || m.turnSeat !== seat) {
      return "\u0646\u0648\u0628\u062A \u0645\u0632\u0627\u06CC\u062F\u0647 \u0634\u0645\u0627 \u0646\u06CC\u0633\u062A.";
    }
    const maxPts = getMaxDeckPoints2(m.jokerMode);
    if (action === "PASS") {
      if (!m.passedSeats.includes(seat)) m.passedSeats.push(seat);
      m.seatBids[seat] = "\u067E\u0627\u0633";
    } else if (action === "SHELEM") {
      m.currentBid = maxPts;
      m.bidderSeat = seat;
      m.seatBids[seat] = "\u0634\u0644\u0645!";
      m.phase = "KITTY_DISCARD";
      m.turnSeat = seat;
      m.hands[seat] = sortHand2([...m.hands[seat], ...m.kitty]);
      m.turnStartedAt = Date.now();
      m.updatedAt = Date.now();
      return null;
    } else {
      const bid = Math.round(Number(amount));
      if (!Number.isFinite(bid) || bid <= m.currentBid || bid > maxPts || bid % 5 !== 0) {
        return "\u0645\u0628\u0644\u063A \u062E\u0648\u0627\u0646\u062F\u0647\u200C\u0634\u062F\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.";
      }
      m.currentBid = bid;
      m.bidderSeat = seat;
      m.seatBids[seat] = String(bid);
    }
    const activeSeats = [0, 1, 2, 3].filter((s) => !m.passedSeats.includes(s));
    if (activeSeats.length === 1 && m.bidderSeat !== null) {
      m.phase = "KITTY_DISCARD";
      m.turnSeat = m.bidderSeat;
      m.hands[m.bidderSeat] = sortHand2([...m.hands[m.bidderSeat], ...m.kitty]);
    } else if (activeSeats.length === 0) {
      m.bidderSeat = (m.dealerSeat + 1) % 4;
      m.currentBid = 100;
      m.phase = "KITTY_DISCARD";
      m.turnSeat = m.bidderSeat;
      m.hands[m.bidderSeat] = sortHand2([...m.hands[m.bidderSeat], ...m.kitty]);
    } else {
      let next = (seat + 1) % 4;
      for (let i = 0; i < 4; i++) {
        if (!m.passedSeats.includes(next)) break;
        next = (next + 1) % 4;
      }
      m.turnSeat = next;
    }
    m.turnStartedAt = Date.now();
    m.updatedAt = Date.now();
    return null;
  };
  const applyLiveDiscard = (m, seat, cardIds, trumpSuit) => {
    if (m.phase !== "KITTY_DISCARD" || m.bidderSeat !== seat) {
      return "\u0641\u0642\u0637 \u062D\u0627\u06A9\u0645 \u062F\u0631 \u0645\u0631\u062D\u0644\u0647 \u0632\u0645\u06CC\u0646 \u06AF\u0630\u0627\u0634\u062A\u0646 \u0645\u062C\u0627\u0632 \u0627\u0633\u062A.";
    }
    const need = getKittySize2(m.jokerMode);
    if (!Array.isArray(cardIds) || cardIds.length !== need) {
      return `\u0628\u0627\u06CC\u062F \u062F\u0642\u06CC\u0642\u0627\u064B ${need} \u0628\u0631\u06AF \u0632\u0645\u06CC\u0646 \u0628\u06AF\u0630\u0627\u0631\u06CC\u062F.`;
    }
    const uniqueIds = new Set(cardIds);
    if (uniqueIds.size !== need) {
      return "\u06A9\u0627\u0631\u062A \u062A\u06A9\u0631\u0627\u0631\u06CC \u062F\u0631 \u0632\u0645\u06CC\u0646 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A.";
    }
    const hand = m.hands[seat];
    const discards = hand.filter((c) => uniqueIds.has(c.id));
    if (discards.length !== need) {
      return "\u06A9\u0627\u0631\u062A\u200C\u0647\u0627\u06CC \u0627\u0646\u062A\u062E\u0627\u0628\u200C\u0634\u062F\u0647 \u062F\u0631 \u062F\u0633\u062A \u0634\u0645\u0627 \u0646\u06CC\u0633\u062A\u0646\u062F.";
    }
    if (trumpSuit && ["hearts", "spades", "diamonds", "clubs"].includes(trumpSuit)) {
      m.trumpSuit = trumpSuit;
      m.hands[seat] = sortHand2(hand.filter((c) => !uniqueIds.has(c.id)), trumpSuit);
      m.hands = m.hands.map(
        (h, idx) => idx === seat ? m.hands[seat] : sortHand2(h, trumpSuit)
      );
    } else {
      m.trumpSuit = null;
      m.hands[seat] = sortHand2(hand.filter((c) => !uniqueIds.has(c.id)));
    }
    m.discardedCards = discards;
    m.discardedPoints = discards.reduce((sum, c) => sum + c.points, 0);
    m.kitty = [];
    m.phase = "PLAYING";
    m.turnSeat = seat;
    m.turnStartedAt = Date.now();
    m.updatedAt = Date.now();
    return null;
  };
  const applyLiveHokmTrump = (m, seat, trumpSuit) => {
    if (m.gameType !== "hokm" || m.phase !== "HOKM_TRUMP") {
      return "\u0627\u06A9\u0646\u0648\u0646 \u0632\u0645\u0627\u0646 \u0627\u0646\u062A\u062E\u0627\u0628 \u062D\u06A9\u0645 \u0646\u06CC\u0633\u062A.";
    }
    if (m.hakemSeat !== seat) {
      return "\u0641\u0642\u0637 \u062D\u0627\u06A9\u0645 \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062D\u06A9\u0645 \u0631\u0627 \u0627\u0646\u062A\u062E\u0627\u0628 \u06A9\u0646\u062F.";
    }
    if (!isHokmBaseSuit(trumpSuit)) {
      return "\u062E\u0627\u0644 \u062D\u06A9\u0645 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.";
    }
    m.trumpSuit = trumpSuit;
    const bA = m.hokmPendingBatchA || [[], [], [], []];
    const bB = m.hokmPendingBatchB || [[], [], [], []];
    m.hands = [0, 1, 2, 3].map(
      (s) => sortHokmHand([...m.hands[s], ...bA[s], ...bB[s]], trumpSuit)
    );
    m.hokmPendingBatchA = null;
    m.hokmPendingBatchB = null;
    m.phase = "PLAYING";
    m.turnSeat = m.hakemSeat;
    m.turnStartedAt = Date.now();
    m.updatedAt = Date.now();
    return null;
  };
  const buildHokmHistoryFromLogs = (logs) => {
    const out = [];
    for (const log2 of logs) {
      for (const c of log2.cards || []) {
        if (typeof c.seat === "number" && c.card) {
          out.push({ trickNumber: log2.trickNumber, seat: c.seat, card: c.card });
        }
      }
    }
    return out;
  };
  const applyLiveCardPlay = (m, seat, cardId) => {
    if (m.phase !== "PLAYING" || m.turnSeat !== seat) {
      return "\u0646\u0648\u0628\u062A \u0628\u0627\u0632\u06CC \u0634\u0645\u0627 \u0646\u06CC\u0633\u062A.";
    }
    const hand = m.hands[seat];
    const card = hand.find((c) => c.id === cardId);
    if (!card) {
      return "\u0627\u06CC\u0646 \u0628\u0631\u06AF \u062F\u0631 \u062F\u0633\u062A \u0634\u0645\u0627 \u0646\u06CC\u0633\u062A.";
    }
    if (m.gameType === "hokm") {
      const leadSuit2 = m.trickCards.length > 0 && isHokmBaseSuit(m.trickCards[0].card.suit) ? m.trickCards[0].card.suit : null;
      if (!isHokmCardPlayable(card, hand, leadSuit2)) {
        return "\u0637\u0628\u0642 \u0642\u0648\u0627\u0646\u06CC\u0646 \u062D\u06A9\u0645\u060C \u0628\u0627\u06CC\u062F \u062E\u0627\u0644 \u0633\u0631 \u0631\u0627 \u0631\u0639\u0627\u06CC\u062A \u06A9\u0646\u06CC\u062F.";
      }
      const activeTrump2 = isHokmBaseSuit(m.trumpSuit) ? m.trumpSuit : "spades";
      m.hands[seat] = sortHokmHand(hand.filter((c) => c.id !== card.id), activeTrump2);
      m.trickCards.push({ seat, card });
      if (m.trickCards.length < 4) {
        m.turnSeat = (seat + 1) % 4;
        m.turnStartedAt = Date.now();
        m.updatedAt = Date.now();
        return null;
      }
      const completedCards2 = [...m.trickCards];
      const winnerSeat2 = resolveHokmTrickWinner(m.trickCards, activeTrump2);
      m.lastTrickWinnerSeat = winnerSeat2;
      m.lastCompletedTrick = {
        cards: completedCards2,
        winnerSeat: winnerSeat2,
        points: 0,
        at: Date.now()
      };
      m.tricksPlayed += 1;
      m.moveLogs.push({
        trickNumber: m.tricksPlayed,
        winnerSeat: winnerSeat2,
        winnerName: m.seats[winnerSeat2]?.name || `\u0635\u0646\u062F\u0644\u06CC ${winnerSeat2 + 1}`,
        pointsEarned: 0,
        cards: completedCards2.map((tc) => ({
          seat: tc.seat,
          playerName: m.seats[tc.seat]?.name || `\u0635\u0646\u062F\u0644\u06CC ${tc.seat + 1}`,
          cardLabel: getCardLabelFa(tc.card),
          card: tc.card
        }))
      });
      if (winnerSeat2 % 2 === 0) m.tricksTeamA += 1;
      else m.tricksTeamB += 1;
      m.trickCards = [];
      m.turnSeat = winnerSeat2;
      m.turnStartedAt = Date.now();
      if (m.tricksTeamA >= HOKM_TARGET_TRICKS || m.tricksTeamB >= HOKM_TARGET_TRICKS) {
        const res = evaluateHokmHandResult({
          hakemSeat: m.hakemSeat,
          tricksTeamA: m.tricksTeamA,
          tricksTeamB: m.tricksTeamB
        });
        const deltaA = res.winnerTeam === "A" ? res.roundsAwarded : 0;
        const deltaB = res.winnerTeam === "B" ? res.roundsAwarded : 0;
        m.roundsTeamA += deltaA;
        m.roundsTeamB += deltaB;
        m.cumulativeA = m.roundsTeamA;
        m.cumulativeB = m.roundsTeamB;
        const prevHakem = m.hakemSeat;
        m.hakemSeat = res.nextHakemSeat;
        m.lastHandSummary = {
          bidderSeat: prevHakem,
          bid: HOKM_TARGET_TRICKS,
          made: (prevHakem % 2 === 0 ? "A" : "B") === res.winnerTeam,
          wasShelem: res.kotType !== "none",
          deltaA,
          deltaB,
          kotType: res.kotType,
          roundsAwarded: res.roundsAwarded,
          winnerIsA: res.winnerTeam === "A"
        };
        if (m.roundsTeamA >= m.targetRounds || m.roundsTeamB >= m.targetRounds) {
          m.winnerTeam = m.roundsTeamA >= m.roundsTeamB ? "A" : "B";
          m.phase = "MATCH_OVER";
          settleLiveMatch(m);
        } else {
          m.phase = "HAND_OVER";
          m.nextHandReadySeats = [];
        }
      }
      m.updatedAt = Date.now();
      return null;
    }
    const leadSuit = getTrickLeadSuit2(m.trickCards, m.trumpSuit);
    if (!isCardPlayable(card, hand, leadSuit, m.trumpSuit)) {
      return "\u0637\u0628\u0642 \u0642\u0648\u0627\u0646\u06CC\u0646 \u0634\u0644\u0645\u060C \u0628\u0627\u06CC\u062F \u062E\u0627\u0644 \u0633\u0631 \u0631\u0627 \u0631\u0639\u0627\u06CC\u062A \u06A9\u0646\u06CC\u062F.";
    }
    if (m.trickCards.length === 0 && m.trumpSuit === null && card.suit !== "joker") {
      m.trumpSuit = card.suit;
      m.hands = m.hands.map(
        (h, idx) => sortHand2(idx === seat ? h.filter((c) => c.id !== card.id) : h, m.trumpSuit)
      );
    } else {
      m.hands[seat] = sortHand2(hand.filter((c) => c.id !== card.id), m.trumpSuit);
    }
    m.trickCards.push({ seat, card });
    if (m.trickCards.length < 4) {
      m.turnSeat = (seat + 1) % 4;
      m.turnStartedAt = Date.now();
      m.updatedAt = Date.now();
      return null;
    }
    const activeTrump = m.trumpSuit || "spades";
    const completedCards = [...m.trickCards];
    const { winnerSeat, points } = resolveTrickWinner(m.trickCards, activeTrump);
    m.lastTrickWinnerSeat = winnerSeat;
    m.lastCompletedTrick = {
      cards: completedCards,
      winnerSeat,
      points,
      at: Date.now()
    };
    m.tricksPlayed += 1;
    m.moveLogs.push({
      trickNumber: m.tricksPlayed,
      winnerSeat,
      winnerName: m.seats[winnerSeat]?.name || `\u0635\u0646\u062F\u0644\u06CC ${winnerSeat + 1}`,
      pointsEarned: points,
      cards: completedCards.map((tc) => ({
        seat: tc.seat,
        playerName: m.seats[tc.seat]?.name || `\u0635\u0646\u062F\u0644\u06CC ${tc.seat + 1}`,
        cardLabel: getCardLabelFa(tc.card),
        card: tc.card
      }))
    });
    if (winnerSeat % 2 === 0) {
      m.tricksTeamA += 1;
      m.scoreTeamA += points;
    } else {
      m.tricksTeamB += 1;
      m.scoreTeamB += points;
    }
    m.trickCards = [];
    m.turnSeat = winnerSeat;
    m.turnStartedAt = Date.now();
    if (m.tricksPlayed >= 12) {
      const bidderIsA = (m.bidderSeat ?? 0) % 2 === 0;
      const bidderTricks = bidderIsA ? m.tricksTeamA : m.tricksTeamB;
      const bidderPts = (bidderIsA ? m.scoreTeamA : m.scoreTeamB) + m.discardedPoints + 5;
      const oppPts = bidderIsA ? m.scoreTeamB : m.scoreTeamA;
      const wasShelem = bidderTricks === 12;
      const scoreRes = calculateShelemHandScore({
        bidderIsA,
        bidderScore: bidderPts,
        oppScore: oppPts,
        currentBid: m.currentBid,
        jokerMode: m.jokerMode,
        wasShelem
      });
      const deltaA = scoreRes.deltaA;
      const deltaB = scoreRes.deltaB;
      const made = scoreRes.made;
      m.cumulativeA += deltaA;
      m.cumulativeB += deltaB;
      m.lastHandSummary = {
        bidderSeat: m.bidderSeat ?? 0,
        bid: m.currentBid,
        made,
        wasShelem,
        deltaA,
        deltaB
      };
      if (m.cumulativeA >= m.targetScore || m.cumulativeB >= m.targetScore) {
        m.winnerTeam = m.cumulativeA >= m.cumulativeB ? "A" : "B";
        m.phase = "MATCH_OVER";
        settleLiveMatch(m);
      } else {
        m.phase = "HAND_OVER";
        m.nextHandReadySeats = [];
      }
    }
    m.updatedAt = Date.now();
    return null;
  };
  const advanceLiveTurnTimeoutIfNeeded = (m) => {
    if (m.status !== "active" || m.settled) return false;
    if (m.phase !== "BIDDING" && m.phase !== "KITTY_DISCARD" && m.phase !== "HOKM_TRUMP" && m.phase !== "PLAYING") {
      return false;
    }
    const limitSec = getLiveTurnLimitSeconds(m.phase);
    if (Date.now() - m.turnStartedAt < limitSec * 1e3) return false;
    const seat = m.turnSeat;
    const seatName = m.seats[seat]?.name || `\u0635\u0646\u062F\u0644\u06CC ${seat + 1}`;
    if (m.phase === "HOKM_TRUMP") {
      const chosenTrump = chooseHokmTrump(m.hands[seat]);
      applyLiveHokmTrump(m, seat, chosenTrump);
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: "\u0631\u0628\u0627\u062A \u0645\u06CC\u0632",
        text: `\u0632\u0645\u0627\u0646 ${seatName} \u062A\u0645\u0627\u0645 \u0634\u062F \u2014 \u062D\u06A9\u0645 \u062A\u0648\u0633\u0637 \u0631\u0628\u0627\u062A \u0627\u0646\u062A\u062E\u0627\u0628 \u0634\u062F.`,
        time: nowHm()
      });
    } else if (m.phase === "BIDDING") {
      const { maxBid, shouldBidOverPartner } = evaluateProHandStrength(m.hands[seat], m.jokerMode, {
        seat,
        bidderSeat: m.bidderSeat,
        passedSeats: m.passedSeats,
        currentBid: m.currentBid
      });
      const nextBid = m.currentBid + 5;
      const canBid = shouldBidOverPartner && nextBid <= maxBid && nextBid <= getMaxDeckPoints2(m.jokerMode);
      const err = applyLiveBidAction(m, seat, canBid ? "BID" : "PASS", canBid ? nextBid : void 0);
      if (err) {
        applyLiveBidAction(m, seat, "PASS");
      }
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: "\u0631\u0628\u0627\u062A \u0645\u06CC\u0632",
        text: `\u0632\u0645\u0627\u0646 ${seatName} \u062A\u0645\u0627\u0645 \u0634\u062F \u2014 ${canBid ? `\u067E\u06CC\u0634\u0646\u0647\u0627\u062F ${nextBid}` : "\u067E\u0627\u0633"} \u062E\u0648\u062F\u06A9\u0627\u0631 \u062B\u0628\u062A \u0634\u062F.`,
        time: nowHm()
      });
    } else if (m.phase === "KITTY_DISCARD") {
      const result = chooseProBotKittyDiscards(m.hands[seat], m.jokerMode);
      applyLiveDiscard(
        m,
        seat,
        result.discards.map((c) => c.id),
        result.chosenTrump
      );
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: "\u0631\u0628\u0627\u062A \u0645\u06CC\u0632",
        text: `\u0632\u0645\u0627\u0646 ${seatName} \u062A\u0645\u0627\u0645 \u0634\u062F \u2014 \u0632\u0645\u06CC\u0646 \u0648 \u062D\u06A9\u0645 \u062A\u0648\u0633\u0637 \u0631\u0628\u0627\u062A \u0627\u0646\u062A\u062E\u0627\u0628 \u0634\u062F.`,
        time: nowHm()
      });
    } else if (m.phase === "PLAYING") {
      const hand = m.hands[seat];
      if (!hand.length) return false;
      if (m.gameType === "hokm") {
        const activeTrump = isHokmBaseSuit(m.trumpSuit) ? m.trumpSuit : "spades";
        const chosen = chooseHokmAiCard(hand, m.trickCards, activeTrump, seat, {
          playedHistory: buildHokmHistoryFromLogs(m.moveLogs),
          hakemSeat: m.hakemSeat,
          tricksTeamA: m.tricksTeamA,
          tricksTeamB: m.tricksTeamB,
          trickIndex: m.tricksPlayed + 1
        });
        const err = applyLiveCardPlay(m, seat, chosen.id);
        if (err) {
          const leadSuit = m.trickCards.length > 0 && isHokmBaseSuit(m.trickCards[0].card.suit) ? m.trickCards[0].card.suit : null;
          const fallback = hand.find((c) => isHokmCardPlayable(c, hand, leadSuit)) || hand[0];
          if (fallback) applyLiveCardPlay(m, seat, fallback.id);
        }
      } else {
        const chosen = chooseProAiCard(hand, m.trickCards, m.trumpSuit, seat, m.jokerMode, {
          playedHistory: [],
          bidderSeat: m.bidderSeat,
          discardedCards: m.discardedCards,
          currentBid: m.currentBid,
          scoreTeamA: m.scoreTeamA,
          scoreTeamB: m.scoreTeamB,
          trickIndex: m.tricksPlayed + 1
        });
        const err = applyLiveCardPlay(m, seat, chosen.id);
        if (err) {
          const leadSuit = getTrickLeadSuit2(m.trickCards, m.trumpSuit);
          const fallback = hand.find((c) => isCardPlayable(c, hand, leadSuit, m.trumpSuit)) || hand[0];
          if (fallback) applyLiveCardPlay(m, seat, fallback.id);
        }
      }
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: "\u0631\u0628\u0627\u062A \u0645\u06CC\u0632",
        text: `\u0632\u0645\u0627\u0646 ${seatName} \u062A\u0645\u0627\u0645 \u0634\u062F \u2014 \u0628\u0631\u06AF \u062A\u0648\u0633\u0637 \u0631\u0628\u0627\u062A \u0628\u0627\u0632\u06CC \u0634\u062F.`,
        time: nowHm()
      });
    }
    if (m.chat.length > 50) m.chat.splice(0, m.chat.length - 50);
    return true;
  };
  const liveTimeoutTimer = setInterval(() => {
    for (const m of liveMatches.values()) {
      advanceLiveTurnTimeoutIfNeeded(m);
    }
  }, 1e3);
  if (typeof liveTimeoutTimer.unref === "function") liveTimeoutTimer.unref();
  const serializeLiveMatchForUser = (m, userId) => {
    const myAbsSeat = m.seats.findIndex((s) => s.userId === userId);
    if (myAbsSeat < 0) return null;
    const toRel = (abs) => (abs - myAbsSeat + 4) % 4;
    const myTeamIsA = myAbsSeat % 2 === 0;
    const canSeeKitty = m.phase === "KITTY_DISCARD" && m.bidderSeat === myAbsSeat;
    const relSeatBids = {};
    for (const [k, v] of Object.entries(m.seatBids)) {
      relSeatBids[toRel(Number(k))] = v;
    }
    const turnLimitSeconds = getLiveTurnLimitSeconds(m.phase);
    const elapsedSec = Math.floor((Date.now() - m.turnStartedAt) / 1e3);
    const turnSecondsLeft = m.phase === "BIDDING" || m.phase === "KITTY_DISCARD" || m.phase === "HOKM_TRUMP" || m.phase === "PLAYING" ? Math.max(0, Math.min(turnLimitSeconds, turnLimitSeconds - elapsedSec)) : 0;
    const mediaVotes = {};
    let mediaYes = 0;
    for (const s of m.seats) {
      if (!s.userId) continue;
      const agreed = Boolean(m.mediaVotes?.[s.userId]);
      mediaVotes[s.userId] = agreed;
      if (agreed) mediaYes += 1;
    }
    const mediaAllowedNow = mediaYes >= 3;
    m.mediaAllowed = mediaAllowedNow;
    return {
      roomId: m.roomId,
      tierId: m.tierId,
      gameType: m.gameType,
      targetRounds: m.targetRounds,
      title: m.title,
      jokerMode: m.jokerMode,
      ruleTieBreaker: m.ruleTieBreaker ? {
        winnerSeat: toRel(m.ruleTieBreaker.winnerSeat),
        winnerName: m.ruleTieBreaker.winnerName,
        aceCard: m.ruleTieBreaker.aceCard,
        chosenJokerMode: m.ruleTieBreaker.chosenJokerMode
      } : null,
      antiCheat: m.antiCheat,
      mediaAllowed: mediaAllowedNow,
      mediaVotes,
      mediaConsentCount: mediaYes,
      mediaRequiredCount: 3,
      myMediaVote: Boolean(mediaVotes[userId]),
      currency: m.currency,
      entryCoins: m.entryCoins,
      entryUsdt: m.entryUsdt,
      targetScore: m.targetScore,
      phase: m.phase,
      status: m.status,
      roundNumber: m.roundNumber,
      dealerSeat: toRel(m.dealerSeat),
      hakemSeat: toRel(m.hakemSeat),
      turnSeat: toRel(m.turnSeat),
      turnSecondsLeft,
      turnLimitSeconds,
      bidderSeat: m.bidderSeat !== null ? toRel(m.bidderSeat) : null,
      currentBid: m.currentBid,
      passedSeats: m.passedSeats.map(toRel),
      seatBids: relSeatBids,
      trumpSuit: m.trumpSuit,
      myHand: m.gameType === "hokm" ? sortHokmHand(m.hands[myAbsSeat], m.trumpSuit) : sortHand2(m.hands[myAbsSeat], m.trumpSuit),
      handCounts: [0, 1, 2, 3].map((rel) => m.hands[(myAbsSeat + rel) % 4].length),
      kitty: canSeeKitty ? m.kitty : [],
      kittySize: m.gameType === "hokm" ? 0 : getKittySize2(m.jokerMode),
      trickCards: m.trickCards.map((tc) => ({ seat: toRel(tc.seat), card: tc.card })),
      tricksPlayed: m.tricksPlayed,
      myTricks: myTeamIsA ? m.tricksTeamA : m.tricksTeamB,
      oppTricks: myTeamIsA ? m.tricksTeamB : m.tricksTeamA,
      myScore: myTeamIsA ? m.scoreTeamA : m.scoreTeamB,
      oppScore: myTeamIsA ? m.scoreTeamB : m.scoreTeamA,
      myCumulative: myTeamIsA ? m.cumulativeA : m.cumulativeB,
      oppCumulative: myTeamIsA ? m.cumulativeB : m.cumulativeA,
      myRounds: myTeamIsA ? m.roundsTeamA : m.roundsTeamB,
      oppRounds: myTeamIsA ? m.roundsTeamB : m.roundsTeamA,
      lastTrickWinnerSeat: m.lastTrickWinnerSeat !== null ? toRel(m.lastTrickWinnerSeat) : null,
      lastCompletedTrick: m.lastCompletedTrick && Date.now() - m.lastCompletedTrick.at < 3500 ? {
        cards: m.lastCompletedTrick.cards.map((tc) => ({
          seat: toRel(tc.seat),
          card: tc.card
        })),
        winnerSeat: toRel(m.lastCompletedTrick.winnerSeat),
        points: m.lastCompletedTrick.points,
        at: m.lastCompletedTrick.at
      } : null,
      lastHandSummary: m.lastHandSummary ? {
        bidderSeat: toRel(m.lastHandSummary.bidderSeat),
        bid: m.lastHandSummary.bid,
        made: m.lastHandSummary.made,
        wasShelem: m.lastHandSummary.wasShelem,
        myDelta: myTeamIsA ? m.lastHandSummary.deltaA : m.lastHandSummary.deltaB,
        oppDelta: myTeamIsA ? m.lastHandSummary.deltaB : m.lastHandSummary.deltaA,
        kotType: m.lastHandSummary.kotType,
        roundsAwarded: m.lastHandSummary.roundsAwarded,
        winnerIsMe: typeof m.lastHandSummary.winnerIsA === "boolean" ? m.lastHandSummary.winnerIsA === myTeamIsA : void 0
      } : null,
      winnerIsMe: m.winnerTeam ? m.winnerTeam === "A" === myTeamIsA : null,
      nextHandReadySeats: m.nextHandReadySeats.map(toRel),
      moveLogs: m.moveLogs.map((log2) => ({
        ...log2,
        winnerSeat: typeof log2.winnerSeat === "number" ? toRel(log2.winnerSeat) : void 0,
        cards: log2.cards.map((c) => ({
          ...c,
          seat: typeof c.seat === "number" ? toRel(c.seat) : void 0
        }))
      })),
      seats: [0, 1, 2, 3].map((rel) => {
        const s = m.seats[(myAbsSeat + rel) % 4];
        const acc = db.accounts[s.userId];
        const pingMs = acc?.pingUpdatedAt && Date.now() - acc.pingUpdatedAt < 6e4 ? acc.pingMs : void 0;
        return {
          seat: rel,
          userId: s.userId,
          name: s.name,
          handle: s.handle,
          avatarUrl: avatarOf(acc) || s.avatarUrl,
          level: acc?.level ?? s.level,
          isVip: s.isVip,
          mediaVote: Boolean(mediaVotes[s.userId]),
          pingMs
        };
      }),
      chat: m.chat.slice(-40).map((c) => ({ ...c, seat: toRel(c.seat) })),
      updatedAt: m.updatedAt
    };
  };
  app.get("/api/matches/active", requireAuth, (req, res) => {
    const account = req.authAccount;
    let found = null;
    for (const m of liveMatches.values()) {
      if (m.status === "active" && m.phase !== "MATCH_OVER") {
        if (m.seats.some((s) => s.userId === account.userId)) {
          found = m;
          break;
        }
      }
    }
    if (!found) {
      for (const room of Object.values(db.rooms)) {
        if (room.status === "playing" && room.seats.some((s) => s.userId === account.userId)) {
          found = ensureLiveMatchForRoom(room);
          if (found && found.status === "active") break;
          found = null;
        }
      }
    }
    if (!found) {
      res.json({ activeMatch: null });
      return;
    }
    res.json({
      activeMatch: {
        roomId: found.roomId,
        tierId: found.tierId,
        title: found.title,
        gameType: found.gameType,
        jokerMode: found.jokerMode,
        currency: found.currency,
        entryCoins: found.entryCoins,
        entryUsdt: found.entryUsdt,
        roundNumber: found.roundNumber,
        phase: found.phase,
        mediaAllowed: Boolean(found.mediaAllowed)
      }
    });
  });
  app.post("/api/matches/live/start", requireAuth, (req, res) => {
    const account = req.authAccount;
    const roomId = String((req.body || {}).roomId || "");
    const room = db.rooms[roomId];
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    if (!room.seats.some((s) => s.userId === account.userId)) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const m = ensureLiveMatchForRoom(room);
    if (!m) {
      res.status(409).json({ error: "\u0628\u0631\u0627\u06CC \u0634\u0631\u0648\u0639 \u0628\u0627\u0632\u06CC \u0628\u0627\u06CC\u062F \u0647\u0631 \u06F4 \u0635\u0646\u062F\u0644\u06CC \u062A\u0648\u0633\u0637 \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0648\u0627\u0642\u0639\u06CC \u067E\u0631 \u0634\u0648\u062F." });
      return;
    }
    saveDb(db);
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.get("/api/matches/live/:roomId", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u0632\u0646\u062F\u0647 \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    advanceLiveTurnTimeoutIfNeeded(m);
    const view = serializeLiveMatchForUser(m, account.userId);
    if (!view) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    res.json({ match: view });
  });
  app.post("/api/matches/live/:roomId/bid", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const { action, amount } = req.body || {};
    const err = applyLiveBidAction(m, mySeat, action || "BID", amount);
    if (err) {
      res.status(err.includes("\u0646\u0627\u0645\u0639\u062A\u0628\u0631") ? 400 : 409).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.post("/api/matches/live/:roomId/discard", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const { cardIds, trumpSuit } = req.body || {};
    const err = applyLiveDiscard(m, mySeat, cardIds, trumpSuit);
    if (err) {
      res.status(err.includes("\u062D\u0627\u06A9\u0645") ? 403 : 400).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.post("/api/matches/live/:roomId/trump", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const trumpSuit = String((req.body || {}).trumpSuit || "");
    const err = applyLiveHokmTrump(m, mySeat, trumpSuit);
    if (err) {
      res.status(err.includes("\u062D\u0627\u06A9\u0645") ? 403 : 400).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.post("/api/matches/live/:roomId/play", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const cardId = String((req.body || {}).cardId || "");
    const err = applyLiveCardPlay(m, mySeat, cardId);
    if (err) {
      res.status(err.includes("\u0646\u0648\u0628\u062A") ? 409 : 400).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.post("/api/matches/live/:roomId/next-hand", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0 || m.phase !== "HAND_OVER") {
      res.status(409).json({ error: "\u0627\u0644\u0627\u0646 \u0627\u0645\u06A9\u0627\u0646 \u0631\u0641\u062A\u0646 \u0628\u0647 \u062F\u0633\u062A \u0628\u0639\u062F \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (!m.nextHandReadySeats.includes(mySeat)) {
      m.nextHandReadySeats.push(mySeat);
    }
    if (m.nextHandReadySeats.length >= 4) {
      m.roundNumber += 1;
      if (m.gameType === "shelem") {
        m.dealerSeat = (m.dealerSeat + 1) % 4;
      }
      dealLiveHand(m);
    }
    m.updatedAt = Date.now();
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.post("/api/matches/live/:roomId/chat", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const text = String((req.body || {}).text || "").trim().slice(0, 140);
    if (!text) {
      res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u06CC\u0627\u0645 \u062E\u0627\u0644\u06CC \u0627\u0633\u062A." });
      return;
    }
    m.chat.push({
      id: `mc_${Date.now()}_${crypto3.randomBytes(2).toString("hex")}`,
      seat: mySeat,
      sender: account.displayName,
      text,
      time: nowHm()
    });
    if (m.chat.length > 50) m.chat.splice(0, m.chat.length - 50);
    m.updatedAt = Date.now();
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.post("/api/matches/live/:roomId/media-permission", requireAuth, (req, res) => {
    const account = req.authAccount;
    const m = liveMatches.get(String(req.params.roomId || ""));
    if (!m) {
      res.status(404).json({ error: "\u0628\u0627\u0632\u06CC \u06CC\u0627\u0641\u062A \u0646\u0634\u062F." });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const allow = Boolean((req.body || {}).allow);
    if (!m.mediaVotes) m.mediaVotes = {};
    m.mediaVotes[account.userId] = allow;
    let yes = 0;
    for (const s of m.seats) {
      if (s.userId && m.mediaVotes[s.userId]) yes += 1;
    }
    m.mediaAllowed = yes >= 3;
    m.chat.push({
      id: `mc_${Date.now()}_${crypto3.randomBytes(2).toString("hex")}`,
      seat: mySeat,
      sender: "\u0645\u062C\u0648\u0632 \u0631\u0633\u0627\u0646\u0647",
      text: allow ? `${account.displayName} \u0628\u0627 \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648 \u0645\u06CC\u06A9\u0631\u0648\u0641\u0648\u0646 \u0645\u0648\u0627\u0641\u0642\u062A \u06A9\u0631\u062F (${yes}/\u06F3).` : `${account.displayName} \u0645\u0648\u0627\u0641\u0642\u062A \u062F\u0648\u0631\u0628\u06CC\u0646 \u0648 \u0645\u06CC\u06A9\u0631\u0648\u0641\u0648\u0646 \u0631\u0627 \u0644\u063A\u0648 \u06A9\u0631\u062F (${yes}/\u06F3).`,
      time: nowHm()
    });
    if (m.chat.length > 50) m.chat.splice(0, m.chat.length - 50);
    m.updatedAt = Date.now();
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });
  app.get("/api/notifications", requireAuth, (req, res) => {
    const account = req.authAccount;
    const mine = db.notifications.filter((n) => n.userId === account.userId).sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
    res.json({
      notifications: mine,
      unreadCount: mine.filter((n) => !n.read).length
    });
  });
  app.post("/api/notifications/read-all", requireAuth, (req, res) => {
    const account = req.authAccount;
    for (const n of db.notifications) {
      if (n.userId === account.userId) n.read = true;
    }
    saveDb(db);
    res.json({ ok: true });
  });
  app.post("/api/notifications/:notifId/read", requireAuth, (req, res) => {
    const account = req.authAccount;
    const id = String(req.params.notifId || "");
    const n = db.notifications.find((x) => x.id === id && x.userId === account.userId);
    if (n) {
      n.read = true;
      saveDb(db);
    }
    res.json({ ok: true });
  });
  const getUserPresenceStatus = (acc) => {
    const now = Date.now();
    const last = acc.lastActiveAt || 0;
    const inLiveMatch = Array.from(liveMatches.values()).some(
      (m) => m.status === "active" && m.seats.some((s) => s.userId === acc.userId)
    );
    const inPlayingRoom = Object.values(db.rooms).some(
      (r) => r.status === "playing" && r.seats.some((s) => s.userId === acc.userId)
    );
    if (inLiveMatch || inPlayingRoom) return "in_game";
    const inActiveRoom = Object.values(db.rooms).some(
      (r) => r.status === "waiting" && r.seats.some((s) => s.userId === acc.userId && now - (s.lastSeenAt || r.updatedAt) <= ROOM_SEAT_STALE_MS)
    );
    if (inActiveRoom || now - last <= 9e4) return "online";
    if (now - last <= 20 * 6e4) return "recent";
    return "offline";
  };
  pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
  const roomPruneTimer = setInterval(() => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
  }, 15e3);
  if (typeof roomPruneTimer.unref === "function") roomPruneTimer.unref();
  app.get("/api/users/lookup", requireAuth, (req, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) {
      res.json({ users: [] });
      return;
    }
    const me = req.authAccount;
    const norm = (q.startsWith("@") ? q.slice(1) : q).toLowerCase();
    const digits = normalizePhone(q);
    const users = Object.values(db.accounts).filter((a) => a.userId !== me.userId).filter(
      (a) => a.handle.toLowerCase().includes("@" + norm) || digits.length >= 6 && a.phone && normalizePhone(a.phone).includes(digits)
    ).slice(0, 10).map((a) => ({
      userId: a.userId,
      handle: a.handle,
      displayName: a.displayName,
      avatarUrl: avatarOf(a),
      level: a.level ?? 0,
      isVip: Boolean(a.isVip),
      status: getUserPresenceStatus(a),
      lastActiveAt: a.lastActiveAt || a.createdAt
    }));
    res.json({ users });
  });
  app.post("/api/friends/presence", requireAuth, (req, res) => {
    const me = req.authAccount;
    const body = req.body || {};
    const seenIds = /* @__PURE__ */ new Set();
    const results = [];
    const addAccount = (acc) => {
      if (!acc || acc.userId === me.userId || seenIds.has(acc.userId)) return;
      seenIds.add(acc.userId);
      results.push({
        userId: acc.userId,
        handle: acc.handle,
        displayName: acc.displayName,
        avatarUrl: avatarOf(acc),
        level: acc.level ?? 0,
        isVip: Boolean(acc.isVip),
        status: getUserPresenceStatus(acc),
        lastActiveAt: acc.lastActiveAt || acc.createdAt
      });
    };
    for (const fid of me.friends || []) {
      addAccount(db.accounts[fid]);
    }
    if (Array.isArray(body.handles)) {
      for (const raw of body.handles.slice(0, 50)) {
        const clean = String(raw || "").trim();
        if (!clean) continue;
        const norm = clean.startsWith("@") ? clean : `@${clean}`;
        const uid = db.handleIndex[norm.toLowerCase()];
        if (uid) addAccount(db.accounts[uid]);
      }
    }
    const rank = {
      in_game: 0,
      online: 1,
      recent: 2,
      offline: 3
    };
    results.sort((a, b) => rank[a.status] - rank[b.status] || (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
    res.json({ friends: results });
  });
  app.get("/api/users/profile/:handle", requireAuth, (req, res) => {
    const me = req.authAccount;
    const raw = decodeURIComponent(req.params.handle || "").trim();
    const norm = raw.startsWith("@") ? raw : `@${raw}`;
    const targetId = db.handleIndex[norm.toLowerCase()];
    const target = targetId ? db.accounts[targetId] : void 0;
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const wins = target.defaultWins || 0;
    const losses = target.defaultLosses || 0;
    res.json({
      profile: {
        id: target.userId,
        displayName: target.displayName,
        handle: target.handle,
        bio: target.bio || "",
        avatarUrl: avatarOf(target) || "/assets/av-1.webp",
        level: target.level ?? 0,
        isVip: isAccountVipActive(target),
        phoneVerified: Boolean(target.phoneVerified),
        gamesPlayed: wins + losses,
        wins,
        losses,
        shelemCount: target.shelemCount || 0,
        leaguePoints: target.leaguePoints || { weekly: 0, monthly: 0, seasonal: 0 },
        status: getUserPresenceStatus(target),
        isFriend: (me.friends || []).includes(target.userId)
      }
    });
  });
  const makeThreadKey = (a, b) => a < b ? `${a}::${b}` : `${b}::${a}`;
  const dmWaiters = /* @__PURE__ */ new Map();
  const dmRateBuckets = /* @__PURE__ */ new Map();
  const formatDmTimeFa = (ts) => new Date(ts).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
  const buildFriendListView = (me) => {
    const partnerIds = new Set(me.friends || []);
    const threadStats = /* @__PURE__ */ new Map();
    for (const msg of db.directMessages) {
      if (msg.fromUserId !== me.userId && msg.toUserId !== me.userId) continue;
      const otherId = msg.fromUserId === me.userId ? msg.toUserId : msg.fromUserId;
      partnerIds.add(otherId);
      const prev = threadStats.get(otherId);
      const isUnread = msg.toUserId === me.userId && !msg.read;
      if (!prev) {
        threadStats.set(otherId, {
          lastText: msg.text,
          lastAt: msg.createdAt,
          unread: isUnread ? 1 : 0
        });
      } else {
        if (msg.createdAt >= prev.lastAt) {
          prev.lastText = msg.text;
          prev.lastAt = msg.createdAt;
        }
        if (isUnread) prev.unread += 1;
      }
    }
    const list = Array.from(partnerIds).filter((uid) => uid !== me.userId && Boolean(db.accounts[uid])).map((uid) => {
      const acc = db.accounts[uid];
      const st = threadStats.get(uid);
      const pres = getUserPresenceStatus(acc);
      const wins = acc.defaultWins || 0;
      const losses = acc.defaultLosses || 0;
      return {
        id: acc.userId,
        name: acc.displayName,
        handle: acc.handle,
        avatarUrl: avatarOf(acc),
        level: acc.level ?? 0,
        isVip: isAccountVipActive(acc),
        status: pres === "in_game" ? "in_game" : pres === "online" ? "online" : "offline",
        lastMessage: st ? st.lastText : "",
        lastTime: st ? formatDmTimeFa(st.lastAt) : "",
        lastMessageAt: st ? st.lastAt : 0,
        unread: st ? st.unread : 0,
        avatarSeed: (acc.displayName || acc.handle)[0]?.toUpperCase() || "U",
        phoneVerified: Boolean(acc.phoneVerified),
        gamesPlayed: wins + losses,
        wins,
        shelemCount: acc.shelemCount || 0
      };
    });
    list.sort((a, b) => {
      if (b.lastMessageAt !== a.lastMessageAt) return b.lastMessageAt - a.lastMessageAt;
      const rank = { in_game: 0, online: 1, offline: 2 };
      return rank[a.status] - rank[b.status];
    });
    return list;
  };
  const notifyDmWaiters = (userId, msg, sender) => {
    const waiters = dmWaiters.get(userId);
    if (!waiters || waiters.size === 0) return;
    dmWaiters.delete(userId);
    const payload = {
      messages: [
        {
          id: msg.id,
          fromUserId: msg.fromUserId,
          fromHandle: sender.handle,
          fromName: sender.displayName,
          toUserId: msg.toUserId,
          text: msg.text,
          createdAt: msg.createdAt,
          time: formatDmTimeFa(msg.createdAt)
        }
      ]
    };
    for (const w of waiters) {
      clearTimeout(w.timer);
      if (!w.res.headersSent) {
        w.res.json(payload);
      }
    }
  };
  app.get("/api/friends", requireAuth, (req, res) => {
    const account = req.authAccount;
    res.json({ friends: buildFriendListView(account) });
  });
  app.post("/api/friends/add", requireAuth, (req, res) => {
    const account = req.authAccount;
    const raw = String((req.body || {}).handle || "").trim();
    const norm = raw.startsWith("@") ? raw : `@${raw}`;
    const id = db.handleIndex[norm.toLowerCase()];
    const target = id ? db.accounts[id] : void 0;
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u0628\u0627 \u0627\u06CC\u0646 \u0634\u0646\u0627\u0633\u0647 \u062F\u0631 \u0633\u0631\u0648\u0631 \u062B\u0628\u062A \u0646\u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    if (target.userId === account.userId) {
      res.status(400).json({ error: "\u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u0627\u0636\u0627\u0641\u0647 \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (!account.friends) account.friends = [];
    if (!account.friends.includes(target.userId)) account.friends.push(target.userId);
    saveDb(db);
    const friendView = buildFriendListView(account).find((f) => f.id === target.userId);
    res.json({ ok: true, friends: account.friends.length, friend: friendView });
  });
  app.post("/api/friends/remove", requireAuth, (req, res) => {
    const account = req.authAccount;
    const raw = String((req.body || {}).handle || "").trim();
    const norm = raw.startsWith("@") ? raw : `@${raw}`;
    const id = db.handleIndex[norm.toLowerCase()];
    if (id && account.friends) {
      account.friends = account.friends.filter((f) => f !== id);
      saveDb(db);
    }
    res.json({ ok: true });
  });
  app.get("/api/messages/threads", requireAuth, (req, res) => {
    res.json({ threads: buildFriendListView(req.authAccount) });
  });
  app.get("/api/messages/wait", requireAuth, (req, res) => {
    const me = req.authAccount;
    const afterRaw = Number(req.query.after || 0);
    const after = Number.isFinite(afterRaw) ? afterRaw : 0;
    const pending = db.directMessages.filter((m) => m.toUserId === me.userId && m.createdAt > after).sort((a, b) => a.createdAt - b.createdAt).slice(-30).map((m) => {
      const sender = db.accounts[m.fromUserId];
      return {
        id: m.id,
        fromUserId: m.fromUserId,
        fromHandle: sender?.handle || "",
        fromName: sender?.displayName || "\u0628\u0627\u0632\u06CC\u06A9\u0646",
        toUserId: m.toUserId,
        text: m.text,
        createdAt: m.createdAt,
        time: formatDmTimeFa(m.createdAt)
      };
    });
    if (pending.length > 0) {
      res.json({ messages: pending });
      return;
    }
    let waiters = dmWaiters.get(me.userId);
    if (!waiters) {
      waiters = /* @__PURE__ */ new Set();
      dmWaiters.set(me.userId, waiters);
    }
    const waiter = {
      res,
      timer: setTimeout(() => {
        const set = dmWaiters.get(me.userId);
        if (set) {
          set.delete(waiter);
          if (set.size === 0) dmWaiters.delete(me.userId);
        }
        if (!res.headersSent) res.json({ messages: [] });
      }, 12e3)
    };
    waiters.add(waiter);
    req.on("close", () => {
      clearTimeout(waiter.timer);
      const set = dmWaiters.get(me.userId);
      if (set) {
        set.delete(waiter);
        if (set.size === 0) dmWaiters.delete(me.userId);
      }
    });
  });
  app.get("/api/messages/:handle", requireAuth, (req, res) => {
    const me = req.authAccount;
    const raw = decodeURIComponent(req.params.handle || "").trim();
    const norm = raw.startsWith("@") ? raw : `@${raw}`;
    const targetId = db.handleIndex[norm.toLowerCase()];
    const target = targetId ? db.accounts[targetId] : void 0;
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const key = makeThreadKey(me.userId, target.userId);
    let dirty = false;
    const messages = db.directMessages.filter((m) => m.threadKey === key).sort((a, b) => a.createdAt - b.createdAt).slice(-150).map((m) => {
      if (m.toUserId === me.userId && !m.read) {
        m.read = true;
        dirty = true;
      }
      return {
        id: m.id,
        fromUserId: m.fromUserId,
        toUserId: m.toUserId,
        fromMe: m.fromUserId === me.userId,
        text: m.text,
        createdAt: m.createdAt,
        time: formatDmTimeFa(m.createdAt),
        read: m.read
      };
    });
    if (dirty) {
      for (const n of db.notifications) {
        if (!n.read && n.userId === me.userId && n.fromUserId === target.userId) {
          n.read = true;
        }
      }
      saveDb(db);
    }
    res.json({ messages });
  });
  app.post("/api/messages/:handle", requireAuth, (req, res) => {
    const me = req.authAccount;
    const raw = decodeURIComponent(req.params.handle || "").trim();
    const norm = raw.startsWith("@") ? raw : `@${raw}`;
    const targetId = db.handleIndex[norm.toLowerCase()];
    const target = targetId ? db.accounts[targetId] : void 0;
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u0645\u0642\u0635\u062F \u062F\u0631 \u0633\u0631\u0648\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    if (target.userId === me.userId) {
      res.status(400).json({ error: "\u0627\u0645\u06A9\u0627\u0646 \u0627\u0631\u0633\u0627\u0644 \u067E\u06CC\u0627\u0645 \u0628\u0647 \u062E\u0648\u062F\u062A\u0627\u0646 \u0648\u062C\u0648\u062F \u0646\u062F\u0627\u0631\u062F." });
      return;
    }
    const now = Date.now();
    const recent = (dmRateBuckets.get(me.userId) || []).filter((t) => now - t < 1e4);
    if (recent.length >= 25) {
      res.status(429).json({ error: "\u062A\u0639\u062F\u0627\u062F \u067E\u06CC\u0627\u0645\u200C\u0647\u0627 \u0632\u06CC\u0627\u062F \u0627\u0633\u062A\u061B \u0644\u0637\u0641\u0627\u064B \u0686\u0646\u062F \u0644\u062D\u0638\u0647 \u0635\u0628\u0631 \u06A9\u0646\u06CC\u062F." });
      return;
    }
    recent.push(now);
    dmRateBuckets.set(me.userId, recent);
    const text = String((req.body || {}).text || "").replace(/\s+/g, " ").trim().slice(0, 500);
    if (!text) {
      res.status(400).json({ error: "\u0645\u062A\u0646 \u067E\u06CC\u0627\u0645 \u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u062E\u0627\u0644\u06CC \u0628\u0627\u0634\u062F." });
      return;
    }
    const msg = {
      id: `dm_${now}_${crypto3.randomBytes(4).toString("hex")}`,
      threadKey: makeThreadKey(me.userId, target.userId),
      fromUserId: me.userId,
      toUserId: target.userId,
      text,
      createdAt: now,
      read: false
    };
    db.directMessages.push(msg);
    if (db.directMessages.length > 2500) {
      db.directMessages.splice(0, db.directMessages.length - 2500);
    }
    db.notifications.push({
      id: `ntf_dm_${now}_${crypto3.randomBytes(3).toString("hex")}`,
      userId: target.userId,
      type: "INFO",
      fromUserId: me.userId,
      fromName: me.displayName,
      message: `\u067E\u06CC\u0627\u0645 \u062C\u062F\u06CC\u062F \u0627\u0632 ${me.displayName} (${me.handle}): ${text.slice(0, 80)}`,
      createdAt: now,
      read: false
    });
    if (db.notifications.length > 800) {
      db.notifications.splice(0, db.notifications.length - 800);
    }
    saveDb(db);
    notifyDmWaiters(target.userId, msg, me);
    res.json({
      ok: true,
      message: {
        id: msg.id,
        fromUserId: msg.fromUserId,
        toUserId: msg.toUserId,
        fromMe: true,
        text: msg.text,
        createdAt: msg.createdAt,
        time: formatDmTimeFa(msg.createdAt),
        read: false
      }
    });
  });
  const rtcRooms = /* @__PURE__ */ new Map();
  const rtcPrune = () => {
    const now = Date.now();
    for (const [roomId, room] of rtcRooms) {
      for (const [pid, p] of room) {
        if (now - p.lastSeen > 45e3) room.delete(pid);
      }
      if (room.size === 0) rtcRooms.delete(roomId);
    }
  };
  const rtcPruneTimer = setInterval(rtcPrune, 2e4);
  if (typeof rtcPruneTimer.unref === "function") rtcPruneTimer.unref();
  const rtcPeersOf = (roomId, except) => Array.from(rtcRooms.get(roomId)?.values() || []).filter((p) => p.peerId !== except).map((p) => ({ peerId: p.peerId, userId: p.userId, displayName: p.displayName }));
  const rtcFlush = (roomId, peer, res) => {
    const msgs = peer.messages;
    peer.messages = [];
    const payload = { messages: msgs, peers: rtcPeersOf(roomId, peer.peerId), seq: peer.seq };
    if (res) {
      try {
        res.json(payload);
      } catch {
      }
    }
  };
  const rtcDeliver = (roomId, to, from, data) => {
    const peer = rtcRooms.get(roomId)?.get(to);
    if (!peer) return false;
    peer.seq += 1;
    peer.messages.push({ seq: peer.seq, from, data });
    if (peer.messages.length > 200) peer.messages.splice(0, peer.messages.length - 200);
    if (peer.waiter) {
      const w = peer.waiter;
      peer.waiter = void 0;
      clearTimeout(w.timer);
      rtcFlush(roomId, peer, w.res);
    }
    return true;
  };
  app.get("/api/rtc/ice", requireAuth, (req, res) => {
    const secret = String(process.env.TURN_SECRET || "");
    const host = String(process.env.TURN_HOST || "shelem.ccmaker.ir");
    const tlsHost = String(process.env.TURN_TLS_HOST || "turn.ccmaker.ir");
    const publicIp = String(process.env.TURN_PUBLIC_IP || "40.233.70.119");
    const reqHost = String(req.headers.host || "").toLowerCase().split(":")[0];
    const viaMainDomain = reqHost === "shelem.ccmaker.ir";
    const iceServers = [];
    if (secret) {
      const ttl = 3600;
      const user = (req.authAccount?.userId || "player").slice(0, 24);
      const username = `${Math.floor(Date.now() / 1e3) + ttl}:${user}`;
      const credential = crypto3.createHmac("sha1", secret).update(username).digest("base64");
      const turnUrls = viaMainDomain ? [
        `turn:${host}:3478?transport=udp`,
        `turn:${host}:3478?transport=tcp`,
        `turn:${publicIp}:3478?transport=udp`,
        `turn:${publicIp}:3478?transport=tcp`,
        `turns:${tlsHost}:5349?transport=tcp`
      ] : [`turn:${publicIp}:3478?transport=udp`, `turn:${publicIp}:3478?transport=tcp`];
      iceServers.push({ urls: turnUrls, username, credential });
      iceServers.push({
        urls: viaMainDomain ? [`stun:${host}:3478`, `stun:${publicIp}:3478`] : [`stun:${publicIp}:3478`]
      });
    } else {
      iceServers.push({ urls: ["stun:stun.l.google.com:19302"] });
    }
    res.json({ iceServers });
    log.log("media", "rtc_ice", { uid: req.authAccount?.userId, turnsConfigured: Boolean(secret) }, { throttleMs: 5e3 });
  });
  const b64Url = (input) => Buffer.from(input).toString("base64").replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const createLiveKitToken = (opts) => {
    const now = Math.floor(Date.now() / 1e3);
    const header = b64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payload = b64Url(
      JSON.stringify({
        iss: opts.apiKey,
        sub: opts.identity,
        name: opts.name,
        nbf: now - 5,
        exp: now + (opts.ttlSec ?? 7200),
        video: {
          roomJoin: true,
          room: opts.roomName,
          canPublish: opts.canPublish,
          canSubscribe: opts.canSubscribe,
          canPublishData: opts.canPublish
        }
      })
    );
    const sig = b64Url(
      crypto3.createHmac("sha256", opts.apiSecret).update(`${header}.${payload}`).digest()
    );
    return `${header}.${payload}.${sig}`;
  };
  app.post("/api/livekit/token", requireAuth, (req, res) => {
    const account = req.authAccount;
    const roomId = String((req.body || {}).roomId || "").trim();
    if (!roomId) {
      res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0627\u062A\u0627\u0642 \u0644\u0627\u0632\u0645 \u0627\u0633\u062A." });
      return;
    }
    const room = db.rooms[roomId];
    const match = liveMatches.get(roomId);
    const isMember = Boolean(
      room?.seats.some((s) => s.userId === account.userId) || match?.seats.some((s) => s.userId === account.userId)
    );
    if (!isMember) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0645\u06CC\u0632 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const mediaAllowed = match ? Object.values(match.mediaVotes || {}).filter(Boolean).length >= 3 || Boolean(match.mediaAllowed) : room ? computeRoomMediaState(room).mediaAllowed : false;
    const url = String(process.env.LIVEKIT_URL || "").trim();
    const apiKey = String(process.env.LIVEKIT_API_KEY || "").trim();
    const apiSecret = String(process.env.LIVEKIT_API_SECRET || "").trim();
    if (!url || !apiKey || !apiSecret) {
      res.json({ enabled: false, canPublish: mediaAllowed });
      return;
    }
    const token = createLiveKitToken({
      apiKey,
      apiSecret,
      identity: account.userId,
      name: account.displayName || account.handle || "\u0628\u0627\u0632\u06CC\u06A9\u0646",
      roomName: `shelem_${roomId}`,
      canPublish: mediaAllowed,
      canSubscribe: true
    });
    res.json({
      enabled: true,
      url,
      roomName: `shelem_${roomId}`,
      token,
      canPublish: mediaAllowed
    });
    log.log("media", "livekit_token", { roomId, uid: account.userId, canPublish: mediaAllowed });
  });
  app.post("/api/rtc/join", requireAuth, (req, res) => {
    const { roomId, peerId, displayName } = req.body || {};
    if (!roomId || !peerId) {
      res.status(400).json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0627\u062A\u0627\u0642 \u0648 \u0647\u0645\u062A\u0627 \u0644\u0627\u0632\u0645 \u0627\u0633\u062A." });
      return;
    }
    rtcPrune();
    let room = rtcRooms.get(roomId);
    if (!room) {
      room = /* @__PURE__ */ new Map();
      rtcRooms.set(roomId, room);
    }
    const acc = req.authAccount;
    const name = String(displayName || acc.displayName || acc.handle || "\u0628\u0627\u0632\u06CC\u06A9\u0646");
    const prev = room.get(peerId);
    if (prev && prev.userId !== acc.userId) {
      res.status(403).json({ error: "\u0627\u06CC\u0646 \u0634\u0646\u0627\u0633\u0647 \u0647\u0645\u062A\u0627 \u0645\u062A\u0639\u0644\u0642 \u0628\u0647 \u06A9\u0627\u0631\u0628\u0631 \u062F\u06CC\u06AF\u0631\u06CC \u0627\u0633\u062A." });
      return;
    }
    if (prev?.waiter) {
      clearTimeout(prev.waiter.timer);
      rtcFlush(roomId, prev, prev.waiter.res);
    }
    const peers = rtcPeersOf(roomId, peerId);
    room.set(peerId, {
      peerId,
      userId: acc.userId,
      displayName: name,
      messages: [],
      seq: 0,
      lastSeen: Date.now()
    });
    for (const p of room.values()) {
      if (p.peerId !== peerId) {
        rtcDeliver(roomId, p.peerId, peerId, {
          type: "peer-joined",
          peer: { peerId, userId: acc.userId, displayName: name }
        });
      }
    }
    res.json({ peerId, peers });
    log.log("media", "rtc_join", {
      roomId,
      uid: acc.userId,
      peerId,
      peers: peers.length
    });
  });
  app.post("/api/rtc/signal", requireAuth, (req, res) => {
    const { roomId, from, to, data } = req.body || {};
    if (!roomId || !from || !to) {
      res.status(400).json({ error: "\u067E\u0627\u0631\u0627\u0645\u062A\u0631\u0647\u0627\u06CC \u0633\u06CC\u06AF\u0646\u0627\u0644\u06CC\u0646\u06AF \u0646\u0627\u0642\u0635 \u0627\u0633\u062A." });
      return;
    }
    const sender = rtcRooms.get(roomId)?.get(from);
    if (!sender || sender.userId !== req.authAccount.userId) {
      res.status(403).json({ error: "\u0647\u0648\u06CC\u062A \u0641\u0631\u0633\u062A\u0646\u062F\u0647 \u0633\u06CC\u06AF\u0646\u0627\u0644 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." });
      return;
    }
    sender.lastSeen = Date.now();
    const delivered = rtcDeliver(roomId, to, from, data);
    if (!delivered) {
      log.log("media", "rtc_signal_undelivered", { roomId, from, to, uid: req.authAccount.userId }, { throttleMs: 1e3 });
    }
    res.json({ ok: delivered });
  });
  app.get("/api/rtc/poll", requireAuth, (req, res) => {
    const roomId = String(req.query.roomId || "");
    const peerId = String(req.query.peerId || "");
    const peer = rtcRooms.get(roomId)?.get(peerId);
    if (!peer) {
      log.log("media", "rtc_poll_gone", { roomId, peerId, uid: req.authAccount.userId }, { throttleMs: 5e3 });
      res.json({ messages: [], peers: [], gone: true });
      return;
    }
    if (peer.userId !== req.authAccount.userId) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0627\u06CC\u0646 \u0647\u0645\u062A\u0627 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    peer.lastSeen = Date.now();
    if (peer.messages.length > 0) {
      rtcFlush(roomId, peer, res);
      return;
    }
    if (peer.waiter) {
      clearTimeout(peer.waiter.timer);
      const prevRes = peer.waiter.res;
      peer.waiter = void 0;
      rtcFlush(roomId, peer, prevRes);
    }
    const timer = setTimeout(() => {
      if (peer.waiter?.res === res) {
        peer.waiter = void 0;
        rtcFlush(roomId, peer, res);
      }
    }, 12e3);
    peer.waiter = { res, timer };
    req.on("close", () => {
      if (peer.waiter?.res === res) {
        clearTimeout(peer.waiter.timer);
        peer.waiter = void 0;
      }
    });
  });
  app.post("/api/rtc/leave", requireAuth, (req, res) => {
    const { roomId, peerId } = req.body || {};
    if (!roomId || !peerId) {
      res.json({ ok: true });
      return;
    }
    const room = rtcRooms.get(roomId);
    if (!room) {
      res.json({ ok: true });
      return;
    }
    const prev = room.get(peerId);
    if (!prev) {
      res.json({ ok: true });
      return;
    }
    if (prev.userId !== req.authAccount.userId) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0628\u0647 \u0627\u06CC\u0646 \u0647\u0645\u062A\u0627 \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (prev.waiter) {
      clearTimeout(prev.waiter.timer);
      try {
        prev.waiter.res.json({ messages: [], peers: [], gone: true });
      } catch {
      }
    }
    room.delete(peerId);
    if (room.size === 0) rtcRooms.delete(roomId);
    for (const p of room.values()) {
      rtcDeliver(roomId, p.peerId, peerId, { type: "peer-left", peerId });
    }
    log.log("media", "rtc_leave", { roomId, uid: req.authAccount.userId, peerId }, { throttleMs: 1e3 });
    res.json({ ok: true });
  });
  const DUEL_SUITS_ORDER = ["spades", "hearts", "clubs", "diamonds"];
  const DUEL_RANKS_ORDER = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const DUEL_MAX_ROUNDS = 4;
  const DUEL_ROUND_OVER_MS = 15e3;
  const duelRooms = /* @__PURE__ */ new Map();
  const duelCodeIndex = /* @__PURE__ */ new Map();
  registerMiniGameAccess("duel", {
    isMember: (roomId, userId) => {
      const room = duelRooms.get(roomId);
      return Boolean(room && room.players.some((p) => p.userId === userId));
    },
    getView: (roomId) => {
      const room = duelRooms.get(roomId);
      return room ? { room: serializeDuelRoom(room), serverTime: Date.now() } : null;
    },
    touch: (roomId, userId) => {
      const room = duelRooms.get(roomId);
      const p = room?.players.find((x) => x.userId === userId);
      if (p) p.lastSeen = Date.now();
    }
  });
  const duelSuitsForRound = (round) => {
    const count = Math.max(1, Math.min(DUEL_MAX_ROUNDS, Math.floor(round)));
    return DUEL_SUITS_ORDER.slice(0, count);
  };
  const duelShuffle = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = crypto3.randomInt(0, i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const generateDuelDeck = (round) => {
    const suits = duelSuitsForRound(round);
    const sequence = [];
    const raw = [];
    for (const suit of suits) {
      for (const rank of DUEL_RANKS_ORDER) {
        const id = `${suit}_${rank}`;
        sequence.push(id);
        raw.push({ id, suit, rank });
      }
    }
    const total = raw.length;
    const cols = total <= 13 ? 4 : total <= 26 ? 5 : total <= 39 ? 6 : 7;
    const rows = Math.ceil((total + (total <= 13 ? 3 : total <= 26 ? 4 : 3)) / cols);
    const padX = total <= 13 ? 0.12 : total <= 26 ? 0.1 : 0.08;
    const padY = total <= 13 ? 0.11 : total <= 26 ? 0.095 : 0.075;
    const usableW = 1 - padX * 2;
    const usableH = 1 - padY * 2;
    const cellW = usableW / Math.max(1, cols - 1);
    const cellH = usableH / Math.max(1, rows - 1);
    const slots = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const jx = (Math.random() - 0.5) * cellW * (total <= 13 ? 0.45 : total <= 26 ? 0.36 : 0.28);
        const jy = (Math.random() - 0.5) * cellH * (total <= 13 ? 0.45 : total <= 26 ? 0.36 : 0.28);
        const x = Math.max(padX * 0.85, Math.min(1 - padX * 0.85, padX + c * cellW + jx));
        const y = Math.max(padY * 0.85, Math.min(1 - padY * 0.85, padY + r * cellH + jy));
        slots.push({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) });
      }
    }
    const chosenSlots = duelShuffle(slots).slice(0, total);
    const zOrder = duelShuffle(Array.from({ length: total }, (_, i) => i + 1));
    const cards = duelShuffle(raw).map((c, idx) => ({
      ...c,
      x: chosenSlots[idx].x,
      y: chosenSlots[idx].y,
      rot: Math.round((Math.random() - 0.5) * (total <= 13 ? 22 : total <= 26 ? 18 : 14)),
      z: zOrder[idx]
    }));
    return { cards, sequence };
  };
  const makeDuelInviteCode = () => {
    for (let i = 0; i < 20; i += 1) {
      const cand = `DUEL-${crypto3.randomBytes(2).toString("hex").toUpperCase()}`;
      if (!duelCodeIndex.has(cand)) return cand;
    }
    return `DUEL-${crypto3.randomBytes(3).toString("hex").toUpperCase()}`;
  };
  const makeDuelPlayer = (acc) => {
    const now = Date.now();
    return {
      userId: acc.userId,
      handle: acc.handle,
      displayName: acc.displayName || acc.handle || "\u0628\u0627\u0632\u06CC\u06A9\u0646",
      avatarUrl: acc.avatarUrl || "",
      level: Number(acc.level || 1),
      isVip: Boolean(acc.isVip),
      score: 0,
      progress: 0,
      wrongTaps: 0,
      micOn: false,
      lastTapAt: 0,
      lastSeen: now
    };
  };
  const serializeDuelRoom = (room) => ({
    id: room.id,
    inviteCode: room.inviteCode,
    isPublic: room.isPublic,
    hostUserId: room.hostUserId,
    phase: room.phase,
    round: room.round,
    maxRounds: DUEL_MAX_ROUNDS,
    roundPoints: room.round,
    suits: duelSuitsForRound(room.round),
    cards: room.cards,
    sequence: room.sequence,
    totalCards: room.sequence.length,
    players: room.players.map((p) => ({
      userId: p.userId,
      handle: p.handle,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      level: p.level,
      isVip: p.isVip,
      score: p.score,
      progress: p.progress,
      wrongTaps: p.wrongTaps,
      micOn: p.micOn,
      lastTapAt: p.lastTapAt
    })),
    roundStartsAt: room.roundStartsAt,
    roundOverEndsAt: room.roundOverEndsAt,
    nextRoundVotes: room.nextRoundVotes,
    roundWinnerId: room.roundWinnerId,
    winnerId: room.winnerId,
    forfeitById: room.forfeitById,
    roundHistory: room.roundHistory,
    rematchVotes: room.rematchVotes,
    serverTime: Date.now(),
    version: room.version,
    updatedAt: room.updatedAt
  });
  const clearDuelTimer = (room) => {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = void 0;
    }
  };
  const broadcastDuel = (room) => {
    room.version += 1;
    room.updatedAt = Date.now();
    const payload = { room: serializeDuelRoom(room), serverTime: room.updatedAt };
    const waiters = room.waiters.splice(0, room.waiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      try {
        w.res.json(payload);
      } catch {
      }
    }
    publishMiniGame("duel", room.id, payload.room, payload.serverTime);
  };
  const startDuelRoundCountdown = (room, roundNum) => {
    clearDuelTimer(room);
    const { cards, sequence } = generateDuelDeck(roundNum);
    room.round = roundNum;
    room.cards = cards;
    room.sequence = sequence;
    room.roundWinnerId = null;
    room.roundOverEndsAt = 0;
    room.nextRoundVotes = [];
    room.phase = "countdown";
    room.roundStartsAt = Date.now() + 3e3;
    for (const p of room.players) {
      p.progress = 0;
      p.wrongTaps = 0;
      p.lastTapAt = 0;
    }
    broadcastDuel(room);
    const roomId = room.id;
    room.timer = setTimeout(() => {
      const active = duelRooms.get(roomId);
      if (!active || active.phase !== "countdown") return;
      active.phase = "playing";
      active.timer = void 0;
      broadcastDuel(active);
      kickDuelBotIfPresent(active.id);
    }, 3e3);
    if (typeof room.timer.unref === "function") room.timer.unref();
  };
  const applyDuelTap = (room, player, cleanCardId, roundNum) => {
    if (room.phase !== "playing" || Number(roundNum) !== room.round) {
      return { accepted: false, roundWon: false };
    }
    const expectedId = room.sequence[player.progress];
    if (!expectedId || cleanCardId !== expectedId) {
      player.wrongTaps += 1;
      broadcastDuel(room);
      return { accepted: false, roundWon: false, expectedCardId: expectedId || null };
    }
    const now = Date.now();
    player.progress += 1;
    player.lastTapAt = now;
    if (player.progress >= room.sequence.length) {
      const pts = room.round;
      player.score += pts;
      room.roundWinnerId = player.userId;
      room.roundHistory.push({
        round: room.round,
        points: pts,
        winnerId: player.userId,
        winnerName: player.displayName,
        finishedAt: now,
        durationMs: Math.max(0, now - room.roundStartsAt)
      });
      clearDuelTimer(room);
      clearDuelBotTimer(room.id);
      if (room.round >= DUEL_MAX_ROUNDS) {
        room.phase = "finished";
        room.rematchVotes = [];
        const [p0, p1] = room.players;
        if (p0 && p1) {
          room.winnerId = p0.score > p1.score ? p0.userId : p1.score > p0.score ? p1.userId : null;
        } else {
          room.winnerId = player.userId;
        }
        broadcastDuel(room);
      } else {
        room.phase = "round_over";
        room.nextRoundVotes = [];
        room.roundOverEndsAt = Date.now() + DUEL_ROUND_OVER_MS;
        const nextRound = room.round + 1;
        const rid = room.id;
        broadcastDuel(room);
        room.timer = setTimeout(() => {
          const active = duelRooms.get(rid);
          if (!active || active.phase !== "round_over" || active.players.length < 2) return;
          startDuelRoundCountdown(active, nextRound);
        }, DUEL_ROUND_OVER_MS);
        if (typeof room.timer.unref === "function") room.timer.unref();
      }
      return { accepted: true, roundWon: true };
    }
    broadcastDuel(room);
    return { accepted: true, roundWon: false };
  };
  const kickDuelBotIfPresent = (roomId) => {
    scheduleDuelBotStep({
      roomId,
      getRoom: () => duelRooms.get(roomId),
      onBotTap: (cardId, roundNum) => {
        const active = duelRooms.get(roomId);
        if (!active || active.phase !== "playing") return;
        const bot = active.players.find((p) => isDuelBotUserId(p.userId));
        if (!bot) return;
        const result = applyDuelTap(active, bot, cardId, roundNum);
        if (result.accepted && !result.roundWon && active.phase === "playing") {
          kickDuelBotIfPresent(roomId);
        }
      }
    });
  };
  const duelPrune = () => {
    const now = Date.now();
    for (const [id, room] of duelRooms) {
      const maxIdle = room.phase === "waiting" ? 5 * 6e4 : 20 * 6e4;
      if (now - room.updatedAt > maxIdle) {
        clearDuelTimer(room);
        clearDuelBotTimer(id);
        for (const w of room.waiters.splice(0, room.waiters.length)) {
          clearTimeout(w.timer);
          try {
            w.res.json({ gone: true });
          } catch {
          }
        }
        closeMiniGameRoom("duel", id);
        duelCodeIndex.delete(room.inviteCode);
        duelRooms.delete(id);
      }
    }
  };
  const duelPruneTimer = setInterval(duelPrune, 3e4);
  if (typeof duelPruneTimer.unref === "function") duelPruneTimer.unref();
  const createDuelRoomInternal = (host, isPublic) => {
    const now = Date.now();
    const id = `duel_${now}_${crypto3.randomBytes(3).toString("hex")}`;
    const inviteCode = makeDuelInviteCode();
    const room = {
      id,
      inviteCode,
      isPublic,
      hostUserId: host.userId,
      phase: "waiting",
      round: 1,
      cards: [],
      sequence: [],
      players: [makeDuelPlayer(host)],
      roundStartsAt: 0,
      roundOverEndsAt: 0,
      nextRoundVotes: [],
      roundWinnerId: null,
      winnerId: null,
      forfeitById: null,
      roundHistory: [],
      rematchVotes: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      waiters: []
    };
    duelRooms.set(id, room);
    duelCodeIndex.set(inviteCode, id);
    return room;
  };
  const joinDuelRoomPlayer = (room, acc) => {
    const existing = room.players.find((p) => p.userId === acc.userId);
    if (existing) {
      existing.displayName = acc.displayName || existing.displayName;
      existing.avatarUrl = acc.avatarUrl || existing.avatarUrl;
      existing.lastSeen = Date.now();
      return true;
    }
    if (room.players.length >= 2 || room.phase !== "waiting") return false;
    room.players.push(makeDuelPlayer(acc));
    startDuelRoundCountdown(room, 1);
    return true;
  };
  app.post("/api/duel/matchmake", requireAuth, (req, res) => {
    duelPrune();
    const acc = req.authAccount;
    for (const room of duelRooms.values()) {
      if (room.isPublic && room.phase === "waiting" && room.players.some((p) => p.userId === acc.userId)) {
        res.json({ room: serializeDuelRoom(room), matched: false });
        return;
      }
    }
    const open = Array.from(duelRooms.values()).filter(
      (r) => r.isPublic && r.phase === "waiting" && r.players.length === 1 && r.players[0].userId !== acc.userId && Date.now() - r.updatedAt < 4 * 6e4
    ).sort((a, b) => a.createdAt - b.createdAt)[0];
    if (open) {
      joinDuelRoomPlayer(open, acc);
      log.log("room", "duel_matched", { roomId: open.id, uid: acc.userId });
      res.json({ room: serializeDuelRoom(open), matched: true });
      return;
    }
    const created = createDuelRoomInternal(acc, true);
    log.log("room", "duel_queue_created", { roomId: created.id, uid: acc.userId });
    res.json({ room: serializeDuelRoom(created), matched: false });
  });
  app.post("/api/duel/create", requireAuth, (req, res) => {
    duelPrune();
    const acc = req.authAccount;
    const room = createDuelRoomInternal(acc, false);
    log.log("room", "duel_private_created", { roomId: room.id, code: room.inviteCode, uid: acc.userId });
    res.json({ room: serializeDuelRoom(room) });
  });
  app.post("/api/duel/join", requireAuth, (req, res) => {
    duelPrune();
    const acc = req.authAccount;
    const body = req.body || {};
    const rawCode = String(body.inviteCode || "").trim().toUpperCase();
    const rawRoomId = String(body.roomId || "").trim().replace(/^duel:/, "");
    const roomId = rawRoomId || duelCodeIndex.get(rawCode) || "";
    const room = roomId ? duelRooms.get(roomId) : void 0;
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F \u06CC\u0627 \u0628\u0633\u062A\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    if (!joinDuelRoomPlayer(room, acc)) {
      res.status(409).json({ error: "\u0627\u06CC\u0646 \u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u0631 \u0634\u062F\u0647 \u06CC\u0627 \u0634\u0631\u0648\u0639 \u0634\u062F\u0647 \u0627\u0633\u062A." });
      return;
    }
    log.log("room", "duel_joined", { roomId: room.id, uid: acc.userId });
    res.json({ room: serializeDuelRoom(room) });
  });
  app.get("/api/duel/rooms/:roomId", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const me = room.players.find((p) => p.userId === acc.userId);
    if (!me) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    me.lastSeen = Date.now();
    res.json({ room: serializeDuelRoom(room) });
  });
  app.get("/api/duel/rooms/:roomId/wait", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.json({ gone: true });
      return;
    }
    const acc = req.authAccount;
    const me = room.players.find((p) => p.userId === acc.userId);
    if (!me) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    me.lastSeen = Date.now();
    const clientVersion = Number(req.query.version || 0);
    if (!Number.isFinite(clientVersion) || clientVersion < room.version) {
      res.json({ room: serializeDuelRoom(room), serverTime: Date.now() });
      return;
    }
    room.waiters = room.waiters.filter((w) => {
      if (w.userId === acc.userId) {
        clearTimeout(w.timer);
        try {
          w.res.json({ room: serializeDuelRoom(room), serverTime: Date.now(), unchanged: true });
        } catch {
        }
        return false;
      }
      return true;
    });
    const timer = setTimeout(() => {
      room.waiters = room.waiters.filter((w) => w.res !== res);
      try {
        res.json({ room: serializeDuelRoom(room), serverTime: Date.now(), unchanged: true });
      } catch {
      }
    }, 15e3);
    room.waiters.push({ userId: acc.userId, res, timer });
    req.on("close", () => {
      clearTimeout(timer);
      room.waiters = room.waiters.filter((w) => w.res !== res);
    });
  });
  app.post("/api/duel/rooms/:roomId/tap", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0628\u0627\u0632\u06CC \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    player.lastSeen = Date.now();
    const { cardId, round } = req.body || {};
    const result = applyDuelTap(room, player, String(cardId || "").trim(), Number(round));
    res.json({
      accepted: result.accepted,
      roundWon: result.roundWon,
      ...result.expectedCardId !== void 0 ? { expectedCardId: result.expectedCardId } : {},
      room: serializeDuelRoom(room)
    });
  });
  app.post("/api/duel/test-bot", requireAuth, (req, res) => {
    if (!isDuelTestBotEnabled()) {
      res.status(404).json({ error: "\u062D\u0627\u0644\u062A \u062A\u0633\u062A \u0628\u0627\u062A \u063A\u06CC\u0631\u0641\u0639\u0627\u0644 \u0627\u0633\u062A." });
      return;
    }
    duelPrune();
    const acc = req.authAccount;
    const room = createDuelRoomInternal(acc, false);
    room.players.push({
      userId: DUEL_BOT_USER_ID,
      handle: DUEL_BOT_HANDLE,
      displayName: DUEL_BOT_NAME,
      avatarUrl: DUEL_BOT_AVATAR,
      level: 7,
      isVip: true,
      score: 0,
      progress: 0,
      wrongTaps: 0,
      micOn: false,
      lastTapAt: 0,
      lastSeen: Date.now()
    });
    startDuelRoundCountdown(room, 1);
    log.log("room", "duel_test_bot_started", { roomId: room.id, uid: acc.userId });
    res.json({ room: serializeDuelRoom(room) });
  });
  app.post("/api/duel/rooms/:roomId/mic", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.micOn = Boolean((req.body || {}).micOn);
    player.lastSeen = Date.now();
    broadcastDuel(room);
    res.json({ ok: true, room: serializeDuelRoom(room) });
  });
  app.post("/api/duel/rooms/:roomId/rematch", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (room.phase !== "finished" || room.players.length < 2) {
      res.status(409).json({ error: "\u0628\u0627\u0632\u06CC \u0645\u062C\u062F\u062F \u062F\u0631 \u062D\u0627\u0644 \u062D\u0627\u0636\u0631 \u0645\u0645\u06A9\u0646 \u0646\u06CC\u0633\u062A." });
      return;
    }
    if (!room.rematchVotes.includes(acc.userId)) {
      room.rematchVotes.push(acc.userId);
    }
    const botInRoom = room.players.find((p) => isDuelBotUserId(p.userId));
    if (botInRoom && !room.rematchVotes.includes(botInRoom.userId)) {
      room.rematchVotes.push(botInRoom.userId);
    }
    if (room.rematchVotes.length >= 2) {
      room.rematchVotes = [];
      room.roundHistory = [];
      room.winnerId = null;
      room.forfeitById = null;
      for (const p of room.players) {
        p.score = 0;
        p.progress = 0;
        p.wrongTaps = 0;
      }
      startDuelRoundCountdown(room, 1);
    } else {
      broadcastDuel(room);
    }
    res.json({ room: serializeDuelRoom(room) });
  });
  app.post("/api/duel/rooms/:roomId/next-round", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: "\u062F\u0633\u062A\u0631\u0633\u06CC \u0645\u062C\u0627\u0632 \u0646\u06CC\u0633\u062A." });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== "round_over" || room.round >= DUEL_MAX_ROUNDS || room.players.length < 2) {
      res.json({ room: serializeDuelRoom(room) });
      return;
    }
    if (!room.nextRoundVotes.includes(acc.userId)) {
      room.nextRoundVotes.push(acc.userId);
    }
    const botInRoom = room.players.find((p) => isDuelBotUserId(p.userId));
    if (botInRoom && !room.nextRoundVotes.includes(botInRoom.userId)) {
      room.nextRoundVotes.push(botInRoom.userId);
    }
    if (room.nextRoundVotes.length >= 2) {
      clearDuelTimer(room);
      startDuelRoundCountdown(room, room.round + 1);
    } else {
      broadcastDuel(room);
    }
    res.json({ room: serializeDuelRoom(room) });
  });
  app.post("/api/duel/rooms/:roomId/leave", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    clearDuelBotTimer(room.id);
    const acc = req.authAccount;
    const idx = room.players.findIndex((p) => p.userId === acc.userId);
    if (idx === -1) {
      res.json({ ok: true });
      return;
    }
    clearDuelTimer(room);
    if (room.phase === "waiting" || room.players.length <= 1) {
      for (const w of room.waiters.splice(0, room.waiters.length)) {
        clearTimeout(w.timer);
        try {
          w.res.json({ gone: true });
        } catch {
        }
      }
      closeMiniGameRoom("duel", room.id);
      duelCodeIndex.delete(room.inviteCode);
      duelRooms.delete(room.id);
      res.json({ ok: true });
      return;
    }
    const remaining = room.players.find((p) => p.userId !== acc.userId);
    if (room.phase !== "finished" && remaining) {
      room.phase = "finished";
      room.winnerId = remaining.userId;
      room.forfeitById = acc.userId;
    }
    broadcastDuel(room);
    res.json({ ok: true });
  });
  app.post("/api/duel/rooms/:roomId/invite", requireAuth, (req, res) => {
    const room = duelRooms.get(String(req.params.roomId || ""));
    if (!room) {
      res.status(404).json({ error: "\u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    const acc = req.authAccount;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: "\u0634\u0645\u0627 \u0639\u0636\u0648 \u0627\u06CC\u0646 \u0627\u062A\u0627\u0642 \u062F\u0648\u0626\u0644 \u0646\u06CC\u0633\u062A\u06CC\u062F." });
      return;
    }
    const { handle, userId } = req.body || {};
    let target;
    if (userId) target = db.accounts[String(userId)];
    else if (handle) {
      const raw = String(handle).trim();
      const norm = raw.startsWith("@") ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      target = id ? db.accounts[id] : void 0;
    }
    if (!target) {
      res.status(404).json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." });
      return;
    }
    if (target.userId === acc.userId) {
      res.status(400).json({ error: "\u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u062F\u0639\u0648\u062A \u06A9\u0646\u06CC\u062F." });
      return;
    }
    if (!inviteAllowedByPolicy(target, acc)) {
      res.status(403).json({ error: "\u0627\u06CC\u0646 \u06A9\u0627\u0631\u0628\u0631 \u0627\u062C\u0627\u0632\u0647 \u062F\u0639\u0648\u062A \u0631\u0627 \u0628\u0627\u0632 \u0646\u06AF\u0630\u0627\u0634\u062A\u0647 \u0627\u0633\u062A." });
      return;
    }
    const notified = notifyAllowedByPolicy(target, acc);
    if (notified) {
      pushNotification(target.userId, {
        type: "TABLE_INVITE",
        fromUserId: acc.userId,
        fromName: acc.displayName,
        roomId: `duel:${room.id}`,
        roomTitle: "\u062F\u0648\u0626\u0644 \u0633\u0631\u0639\u062A \u06A9\u0627\u0631\u062A",
        message: `${acc.displayName} \u0634\u0645\u0627 \u0631\u0627 \u0628\u0647 \u062F\u0648\u0626\u0644 \u0633\u0631\u0639\u062A \u06A9\u0627\u0631\u062A \u062F\u0639\u0648\u062A \u06A9\u0631\u062F! (\u06A9\u062F: ${room.inviteCode})`
      });
      saveDb(db);
    }
    res.json({ ok: true, notified, target: { userId: target.userId, handle: target.handle } });
  });
  registerPinWheelRoutes(app, {
    requireAuth,
    findAccountById: (uid) => {
      const a = db.accounts[uid];
      return a ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip } : null;
    },
    findAccountByHandle: (handle) => {
      const raw = String(handle).trim();
      const norm = raw.startsWith("@") ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      const a = id ? db.accounts[id] : void 0;
      return a ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip } : null;
    },
    canInvite: (targetUid, fromUid) => {
      const target = db.accounts[targetUid];
      const from = db.accounts[fromUid];
      return Boolean(target && from && inviteAllowedByPolicy(target, from));
    },
    canNotify: (targetUid, fromUid) => {
      const target = db.accounts[targetUid];
      const from = db.accounts[fromUid];
      return Boolean(target && from && notifyAllowedByPolicy(target, from));
    },
    pushNotification: (targetUid, notif) => {
      pushNotification(targetUid, notif);
      saveDb(db);
    },
    logEvent: (event, data) => {
      log.log("room", event, data || {});
    }
  });
  registerBackgammonRoutes(app, {
    requireAuth,
    findAccountById: (uid) => {
      const a = db.accounts[uid];
      return a ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip } : null;
    },
    findAccountByHandle: (handle) => {
      const raw = String(handle).trim();
      const norm = raw.startsWith("@") ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      const a = id ? db.accounts[id] : void 0;
      return a ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip } : null;
    },
    canInvite: (targetUid, fromUid) => {
      const target = db.accounts[targetUid];
      const from = db.accounts[fromUid];
      return Boolean(target && from && inviteAllowedByPolicy(target, from));
    },
    canNotify: (targetUid, fromUid) => {
      const target = db.accounts[targetUid];
      const from = db.accounts[fromUid];
      return Boolean(target && from && notifyAllowedByPolicy(target, from));
    },
    pushNotification: (targetUid, notif) => {
      pushNotification(targetUid, notif);
      saveDb(db);
    },
    logEvent: (event, data) => {
      log.log("room", event, data || {});
    }
  });
  const publicAssetsDir = path2.resolve(APP_ROOT, "public/assets");
  app.use(
    "/assets",
    express.static(publicAssetsDir, {
      maxAge: "365d",
      immutable: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("asset-manifest.json")) {
          res.setHeader("Cache-Control", "no-cache, must-revalidate");
          return;
        }
        if (filePath.includes(`${path2.sep}uploads${path2.sep}`)) {
          res.setHeader("Cache-Control", "no-cache, must-revalidate");
          return;
        }
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    })
  );
  app.use(
    "/mediapipe",
    express.static(path2.resolve(APP_ROOT, "public/mediapipe"), {
      maxAge: "365d",
      immutable: true,
      setHeaders: (res, filePath) => {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        if (filePath.endsWith(".wasm")) {
          res.setHeader("Content-Type", "application/wasm");
        } else if (filePath.endsWith(".js")) {
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
        } else if (filePath.endsWith(".task")) {
          res.setHeader("Content-Type", "application/octet-stream");
        }
      }
    })
  );
  app.use(
    "/models",
    express.static(path2.resolve(APP_ROOT, "public/models"), {
      maxAge: "365d",
      immutable: true,
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    })
  );
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(APP_ROOT, "dist");
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("index.html") || filePath.endsWith("sw.js")) {
            res.setHeader("Cache-Control", "no-cache, must-revalidate");
          } else if (/\.(png|jpe?g|webp|svg|woff2?|wasm|task)$/i.test(filePath)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        }
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, must-revalidate");
      res.sendFile(path2.join(distDir, "index.html"));
    });
  }
  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({ error: "\u0633\u0627\u062E\u062A\u0627\u0631 \u062F\u0627\u062F\u0647 \u0627\u0631\u0633\u0627\u0644\u06CC (JSON) \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." });
      return;
    }
    const msg = err instanceof Error ? err.message : "unknown";
    log.log("support", "unhandled_error", {
      ...reqMeta(_req),
      message: msg,
      stack: err instanceof Error && err.stack ? err.stack.split("\n").slice(0, 4).join(" | ") : void 0
    });
    console.error("Unhandled server error:", msg);
    res.status(500).json({ error: "\u062E\u0637\u0627\u06CC \u062F\u0627\u062E\u0644\u06CC \u0633\u0631\u0648\u0631. \u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062A\u0644\u0627\u0634 \u06A9\u0646\u06CC\u062F." });
  });
  const httpServer = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Tjoker server running on http://0.0.0.0:${PORT}`);
    log.log("dev", "server_started", {
      port: PORT,
      channels: log.config.channels,
      logDir: log.dir
    });
  });
  attachMiniGameWebSocket(httpServer, {
    resolveUserId: (token) => {
      const session = db.sessions[token];
      if (!session || session.expiresAt <= Date.now()) return null;
      const account = db.accounts[session.userId];
      if (!account) return null;
      return account.userId;
    },
    log: (event, data) => log.log("dev", event, data, { throttleMs: 2e3 })
  });
}
startServer().catch((err) => {
  log.log("support", "server_start_failed", { message: err instanceof Error ? err.message : String(err) });
  console.error("Failed to start server:", err);
  process.exit(1);
});
