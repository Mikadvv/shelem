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

let bad = 0, total = 0;
let hits: string[] = [];

for (let r = 0; r < 6000; r++) {
  const jokerMode = r % 2 === 0;
  const { hands, kitty } = dealShelemHands(jokerMode);
  const bidderSeat = rnd(4);
  const maxPts = getMaxDeckPoints(jokerMode);
  const bid = 100 + 5 * rnd(Math.floor((maxPts - 100) / 5) + 1);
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
  const trump: BaseSuit = (['hearts', 'spades', 'diamonds', 'clubs'] as BaseSuit[])[rnd(4)];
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
  const bidderIsA = bidderSeat % 2 === 0;
  const finalA = scoreA + (bidderIsA ? discardPts + 5 : 0);
  const finalB = scoreB + (bidderIsA ? 0 : discardPts + 5);
  const bidderScore = bidderIsA ? finalA : finalB;
  const oppScore = bidderIsA ? finalB : finalA;
  const bidderTricks = bidderIsA ? tricksA : tricksB;
  const wasShelem = bidderTricks === 12;
  const res = calculateShelemHandScore({ bidderIsA, bidderScore, oppScore, currentBid: bid, jokerMode, wasShelem });
  total++;
  if (wasShelem && oppScore > 0) { bad++; hits.push(JSON.stringify({ jokerMode, bid, bidderSeat, finalA, finalB, oppScore })); }
  if (wasShelem) {
    // display the hand-over "cumulative" line both before/after fix
    const cumA = res.deltaA, cumB = res.deltaB;
    const oldBlue = cumA + finalA, oldRed = cumB + finalB; // old bug: adds final score to cumulative
    hits.push(`SHELEM ${jokerMode ? 'joker' : 'classic'} bid=${bid} deltaA=${res.deltaA} deltaB=${res.deltaB} oldTotalLine=${oldBlue}/${oldRed}`);
  }
  // sanity: deltas sum for made contract = hand total
  if (finalA + finalB !== (jokerMode ? 200 : 165)) {
    if (hits.length < 12) hits.push(`TOTAL ${finalA + finalB} (expected ${jokerMode ? 200 : 165})`);
  }
}
console.log('runs', total, 'shelem-with-opponent-points cases:', bad);
console.log(hits.slice(0, 20).join('\n'));
