import {
  dealShelemHands,
  getKittySize,
  getMaxDeckPoints,
  getLegalCards,
  resolveTrickWinner,
  calculateShelemHandScore,
  getTrickLeadSuit,
} from './src/utils/shelemEngine.ts';
import type { Card, BaseSuit } from './mobile-rn/src/types.ts';

function rnd(n: number) { return Math.floor(Math.random() * n); }

type Outcome = {
  jokerMode: boolean;
  bid: number;
  bidderSeat: number;
  bidderIsA: boolean;
  tricksA: number;
  tricksB: number;
  scoreA: number;
  scoreB: number;
  discard: number;
  finalA: number;
  finalB: number;
  wasShelem: boolean;
  made: boolean;
  deltaA: number;
  deltaB: number;
};

function playHand(jokerMode: boolean): Outcome {
  const { hands, kitty } = dealShelemHands(jokerMode);
  const bidderSeat = rnd(4);
  const maxPts = getMaxDeckPoints(jokerMode);
  const bid = 100 + 5 * rnd(Math.floor((maxPts - 100) / 5) + 1);
  // hakem takes kitty, discards kittySize cards at random
  const merged = [...hands[bidderSeat], ...kitty];
  const kittyN = getKittySize(jokerMode);
  const discarded: Card[] = [];
  const pool = [...merged];
  for (let i = 0; i < kittyN; i++) {
    const idx = rnd(pool.length);
    discarded.push(pool.splice(idx, 1)[0]);
  }
  const discardPts = discarded.reduce((s, c) => s + c.points, 0);
  const h: Card[][] = hands.map((x) => [...x]);
  h[bidderSeat] = pool;

  const trump: BaseSuit = (['hearts','spades','diamonds','clubs'] as BaseSuit[])[rnd(4)];
  let leader = bidderSeat;
  let scoreA = 0, scoreB = 0, tricksA = 0, tricksB = 0;
  for (let t = 0; t < 12; t++) {
    const trick: Array<{ seat: number; card: Card }> = [];
    let seat = leader;
    for (let k = 0; k < 4; k++) {
      const leadSuit = getTrickLeadSuit(trick, trump);
      const legal = getLegalCards(h[seat], leadSuit, trump);
      const card = legal[rnd(legal.length)];
      h[seat] = h[seat].filter((c) => c.id !== card.id);
      trick.push({ seat, card });
      seat = (seat + 1) % 4;
    }
    const { winnerSeat, points } = resolveTrickWinner(trick, trump);
    if (winnerSeat % 2 === 0) { tricksA++; scoreA += points; } else { tricksB++; scoreB += points; }
    leader = winnerSeat;
  }
  const bidderTeam = bidderSeat % 2 === 0 ? 'A' : 'B';
  const finalA = scoreA + (bidderTeam === 'A' ? discardPts : 0);
  const finalB = scoreB + (bidderTeam === 'B' ? discardPts : 0);
  const bidderIsA = bidderTeam === 'A';
  const bidderScore = bidderIsA ? finalA : finalB;
  const oppScore = bidderIsA ? finalB : finalA;
  // RN offline (and web offline) condition:
  const wasShelem = tricksA >= 12 || tricksB >= 12 || finalA === 0 || finalB === 0;
  const scoreRes = calculateShelemHandScore({ bidderIsA, bidderScore, oppScore, currentBid: bid, jokerMode, wasShelem });
  return {
    jokerMode, bid, bidderSeat, bidderIsA, tricksA, tricksB, scoreA, scoreB, discard: discardPts,
    finalA, finalB, wasShelem, made: scoreRes.made, deltaA: scoreRes.deltaA, deltaB: scoreRes.deltaB,
  };
}

const N = 4000;
const outs: Outcome[] = [];
for (let i = 0; i < N; i++) outs.push(playHand(i % 2 === 0));

// total-points sanity check
const totals = new Set(outs.map((o) => o.finalA + o.finalB));
console.log('distinct final totals:', [...totals].sort((a, b) => a - b).join(','));

// 1) shelem cases that are NOT a true bidder shelem
const badShelem = outs.filter((o) => o.wasShelem && !(o.bidderIsA ? o.tricksA === 12 : o.tricksB === 12));
console.log('wasShelem flagged but bidder did NOT take 12 tricks:', badShelem.length, '/', outs.length);
const sample = badShelem.slice(0, 8);
for (const o of sample) console.log('  BAD SHELEM', JSON.stringify(o));

// 2) any outcome where one delta is 250 and the other 15
const hit = outs.filter((o) => (o.deltaA === 250 && o.deltaB === 15) || (o.deltaA === 15 && o.deltaB === 250));
console.log('delta 250/15 outcomes:', hit.length);
for (const o of hit.slice(0, 5)) console.log('  HIT', JSON.stringify(o));

// 3) distribution of delta pairs for wasShelem cases
const shelemForms = new Map<string, number>();
for (const o of outs.filter((x) => x.wasShelem)) {
  const k = `bidderIsA=${o.bidderIsA} trA=${o.tricksA} trB=${o.tricksB} bidderScore=${o.bidderIsA ? o.finalA : o.finalB} opp=${o.bidderIsA ? o.finalB : o.finalA} -> dA=${o.deltaA} dB=${o.deltaB}`;
  shelemForms.set(k, (shelemForms.get(k) ?? 0) + 1);
}
console.log('shelem forms (top 12):');
[...shelemForms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log('  ', v, k));

// 4) failed-bid double-negative distribution
const fail = outs.filter((o) => !o.made && !o.wasShelem);
const doubleFail = fail.filter((o) => o.deltaA < 0 || o.deltaB < 0);
console.log('failed contracts:', fail.length, 'penalised:', doubleFail.length);
const penForms = new Map<string, number>();
for (const o of doubleFail) {
  const pen = o.bidderIsA ? -o.deltaA : -o.deltaB;
  penForms.set(`bid=${o.bid} pen=${pen}`, (penForms.get(`bid=${o.bid} pen=${pen}`) ?? 0) + 1);
}
console.log('sample penalties:', [...penForms.entries()].slice(0, 12).map((e) => e[0]).join(' | '));

// 5) true shelem by bidder: what does opponent get?
const trueShelem = outs.filter((o) => o.wasShelem && (o.bidderIsA ? o.tricksA === 12 : o.tricksB === 12));
console.log('true shelem count:', trueShelem.length);
for (const o of trueShelem.slice(0, 5)) console.log('  TRUE SHELEM', JSON.stringify(o));



