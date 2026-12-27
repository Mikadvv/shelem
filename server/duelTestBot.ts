/**
 * TEST-ONLY Card Speed Duel Bot
 * ---------------------------------------------------------------------------
 * Allows a single developer/tester to play all 4 rounds of Card Speed Duel
 * against a simulated opponent without needing a second real account.
 *
 * BEFORE PRODUCTION DEPLOYMENT:
 * See HANDOVER.md -> "Card Speed Duel — Test Bot Removal Checklist".
 * Quick kill-switch: set DUEL_TEST_BOT_ENABLED=false (or NODE_ENV=production).
 */

export const DUEL_BOT_ID_PREFIX = 'bot_duel_';
export const DUEL_BOT_USER_ID = 'bot_duel_tjoker';
export const DUEL_BOT_HANDLE = '@tjoker_testbot';
export const DUEL_BOT_NAME = 'بات تست توکر';
export const DUEL_BOT_AVATAR = '/assets/brand/tjoker-player.webp';

export function isDuelTestBotEnabled(): boolean {
  const flag = String(process.env.DUEL_TEST_BOT_ENABLED || '').trim().toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'off') return false;
  if (flag === 'true' || flag === '1' || flag === 'on') return true;
  // Enabled by default outside production so QA/dev preview can test gameplay immediately.
  return process.env.NODE_ENV !== 'production';
}

export function isDuelBotUserId(userId: string | undefined | null): boolean {
  return typeof userId === 'string' && userId.startsWith(DUEL_BOT_ID_PREFIX);
}

/**
 * Returns a realistic per-card reaction delay (ms) for the test bot.
 * Tuned so a focused human can beat it, while keeping every round tense.
 */
export function nextDuelBotDelayMs(totalCards: number): number {
  const base = totalCards <= 13 ? 1150 : totalCards <= 26 ? 980 : totalCards <= 39 ? 880 : 820;
  const jitter = Math.floor(Math.random() * 580);
  const hesitate = Math.random() < 0.14 ? 550 : 0;
  return base + jitter + hesitate;
}

export interface DuelBotDriverRoom {
  id: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  sequence: string[];
  players: Array<{ userId: string; progress: number }>;
}

const botTimers = new Map<string, NodeJS.Timeout>();

export function clearDuelBotTimer(roomId: string): void {
  const existing = botTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    botTimers.delete(roomId);
  }
}

export function scheduleDuelBotStep(opts: {
  roomId: string;
  getRoom: () => DuelBotDriverRoom | undefined;
  onBotTap: (cardId: string, round: number) => void;
}): void {
  clearDuelBotTimer(opts.roomId);
  if (!isDuelTestBotEnabled()) return;

  const room = opts.getRoom();
  if (!room || room.phase !== 'playing') return;
  const bot = room.players.find((p) => isDuelBotUserId(p.userId));
  if (!bot) return;
  if (bot.progress >= room.sequence.length) return;

  const delay = nextDuelBotDelayMs(room.sequence.length);
  const expectedRound = room.round;
  const timer = setTimeout(() => {
    botTimers.delete(opts.roomId);
    const active = opts.getRoom();
    if (!active || active.phase !== 'playing' || active.round !== expectedRound) return;
    const activeBot = active.players.find((p) => isDuelBotUserId(p.userId));
    if (!activeBot) return;
    const nextCardId = active.sequence[activeBot.progress];
    if (!nextCardId) return;
    opts.onBotTap(nextCardId, expectedRound);
  }, delay);
  if (typeof timer.unref === 'function') timer.unref();
  botTimers.set(opts.roomId, timer);
}
