import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import {
  chooseProAiCard,
  chooseProBotKittyDiscards,
  evaluateProHandStrength,
  type BotPlayContext,
  type Card as BotCard,
  type Suit as BotSuit,
} from './server/proBotEngine.ts';
// [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
import {
  DUEL_BOT_AVATAR,
  DUEL_BOT_HANDLE,
  DUEL_BOT_NAME,
  DUEL_BOT_USER_ID,
  clearDuelBotTimer,
  isDuelBotUserId,
  isDuelTestBotEnabled,
  scheduleDuelBotStep,
} from './server/duelTestBot.ts';
// [DUEL-TEST-BOT END]
import { registerPinWheelRoutes } from './server/pinWheelDuel.ts';
import { registerBackgammonRoutes } from './server/backgammonDuel.ts';
import {
  publishMiniGame,
  publishRealtimeUpdate,
  closeMiniGameRoom,
  registerMiniGameAccess,
  attachMiniGameWebSocket,
} from './server/minigameWs.ts';
import { KHAYYAM_RUBAIYAT, pickRandomKhayyam } from './server/khayyamRubaiyat.ts';
import {
  calculateShelemHandScore,
  dealShelemHands,
  getCardLabelFa,
  getKittySize,
  getMaxDeckPoints,
  getTrickLeadSuit,
  isCardPlayable,
  resolveTrickWinner,
  sortHand,
} from './src/utils/shelemEngine.ts';
import {
  HOKM_TARGET_ROUNDS,
  HOKM_TARGET_TRICKS,
  chooseHokmAiCard,
  chooseHokmTrump,
  dealHokmStages,
  evaluateHokmHandResult,
  isHokmBaseSuit,
  isHokmCardPlayable,
  resolveHokmTrickWinner,
  runAceDrawSeat,
  sortHokmHand,
  type AceTieBreakerResult,
  type HokmBaseSuit,
  type HokmBotContext,
  type HokmKotType,
  type HokmPlayedRecord,
} from './server/hokmBotEngine.ts';
import type { Card as GameCard, Suit as GameSuit, TrickMoveLog } from './src/types/shelem.ts';
import { createLogger, reqMeta } from './server/log.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT =
  path.basename(__dirname) === 'dist-server' ? path.resolve(__dirname, '..') : __dirname;
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(APP_ROOT, '.data');
const DB_PATH = path.resolve(DATA_DIR, 'shelem-ledger.json');
// Bounded per-channel JSON-lines logs (session / room / security / media / support / dev).
const log = createLogger({ dataDir: DATA_DIR });
// Custom (cropped) profile pictures are stored here and served from /assets.
const AVATAR_UPLOAD_DIR = path.resolve(APP_ROOT, 'public/assets/uploads/avatars');
const AVATAR_MAX_BYTES = 900_000;

type AssetSymbol = 'COINS' | 'USDT';
type MediaMode = 'REQUIRED' | 'OFF' | 'OPTIONAL';
type CurrencyMode = 'COINS' | 'USDT' | 'EITHER';

const COINS_PER_USDT = 1000;
const TOMAN_PER_USDT = Number(process.env.TOMAN_PER_USDT) || 300000;
const AD_DAILY_LIMIT = 5;
const AD_REWARD_COINS = 15;
const REFERRAL_INSTALL_COINS = 50;
const REFERRAL_VERIFIED_REMAINING_COINS = 100;
const REFERRAL_BONUS_COINS = REFERRAL_INSTALL_COINS + REFERRAL_VERIFIED_REMAINING_COINS;
const REFERRAL_LOYAL_FRIEND_TARGET = 25;
const REFERRAL_LOYAL_FRIEND_BONUS_COINS = 1000;
const REFERRAL_DAILY_LIMIT = 5;
const MAX_LEAGUE_USDT = 200;
const MAX_LEAGUE_COINS = 1000;
const GENESIS_NEW_USER_COINS = 50;

const LEAGUE_INSTALL_TARGET = 10000;
const LEAGUE_CURRENT_INSTALLS = Number(process.env.LEAGUE_CURRENT_INSTALLS) || 0;

const DEFAULT_TABLE_XP_RULES: Record<string, { win: number; loss: number }> = {
  starter_joker: { loss: 1, win: 3 },
  classic_no_joker: { loss: 2, win: 6 },
  pro_joker: { loss: 3, win: 9 },
  shah_heavy: { loss: 4, win: 12 },
  vip_usdt: { loss: 5, win: 15 },
  hokm_starter: { loss: 1, win: 3 },
  hokm_classic: { loss: 2, win: 6 },
  hokm_pro: { loss: 3, win: 9 },
  hokm_shah: { loss: 4, win: 12 },
  hokm_vip_usdt: { loss: 5, win: 15 },
};

function getXpRequiredForLevel(level: number): number {
  const safeLv = Math.max(0, Math.floor(level));
  let req = 100;
  for (let i = 0; i < safeLv; i++) {
    req = Math.floor(req * 1.1);
  }
  return req;
}

const HANDLE_REGEX = /^@[A-Za-z0-9_]{5,24}$/;
const HEX_TX_REGEX = /^[a-fA-F0-9]{12,66}$/;
const SEASON_ID_REGEX = /^[A-Za-z0-9_-]{3,40}$/;

const FIAT_COIN_PACKAGES: Record<string, { coins: number; priceToman: number; label: string }> = {
  fiat_1: { coins: 500, priceToman: 150000, label: 'بسته برنزی' },
  fiat_2: { coins: 1000, priceToman: 300000, label: 'بسته نقره‌ای (۱ دلار)' },
  fiat_3: { coins: 2500, priceToman: 720000, label: 'بسته طلایی' },
  fiat_4: { coins: 5000, priceToman: 1380000, label: 'بسته شاهانه VIP' },
};

const SKIN_PRICE_CATALOG: Record<string, { name: string; priceCoins: number }> = {
  none: { name: 'بدون عینک', priceCoins: 0 },
  gold_shades: { name: 'عینک طلایی شاه', priceCoins: 0 },
  thug_glasses: { name: 'عینک پیکسلی مشکی', priceCoins: 0 },
  heart_glasses: { name: 'عینک قلبی قرمز', priceCoins: 0 },
  cyber_visor: { name: 'ویزور نئونی آینده', priceCoins: 250 },
};

const VIP_PACK_CATALOG: Record<
  string,
  {
    id: string;
    title: string;
    days: number;
    priceCoins: number;
    priceUsdt: number;
    badge?: string;
    highlight?: boolean;
    perks: string;
  }
> = {
  vip_7d: {
    id: 'vip_7d',
    title: 'بسته VIP هفتگی (۷ روزه)',
    days: 7,
    priceCoins: 500,
    priceUsdt: 0.5,
    perks: 'کارمزد میزها ۱٪ به‌جای ۱۰٪ + نشان طلایی VIP',
  },
  vip_30d: {
    id: 'vip_30d',
    title: 'بسته VIP ماهانه (۳۰ روزه)',
    days: 30,
    priceCoins: 1500,
    priceUsdt: 1.5,
    badge: 'محبوب',
    highlight: true,
    perks: 'کارمزد ۱٪ تمام میزها + اولویت اتاق و عینک ویژه',
  },
  vip_90d: {
    id: 'vip_90d',
    title: 'بسته VIP فصلی (۹۰ روزه)',
    days: 90,
    priceCoins: 3500,
    priceUsdt: 3.5,
    badge: 'به‌صرفه',
    perks: '۳ ماه کارمزد ۱٪ + تاج VIP و دسترسی کامل امکانات',
  },
};

type WheelPrizeConfig = {
  id: string;
  label: string;
  type: 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D';
  value: number;
  color?: string;
};

let SERVER_WHEEL_PRIZES: WheelPrizeConfig[] = [
  { id: 'p1', label: '۵ سکه', type: 'COINS', value: 5, color: '#0d4f40' },
  { id: 'p2', label: 'اسکین ۷ روزه', type: 'SKIN_7D', value: 7, color: '#3e276b' },
  { id: 'p3', label: '۱۰ سکه', type: 'COINS', value: 10, color: '#145340' },
  { id: 'p4', label: '۳ روز VIP', type: 'VIP_3D', value: 3, color: '#785113' },
  { id: 'p5', label: '۲۰ سکه', type: 'COINS', value: 20, color: '#0b4437' },
  { id: 'p6', label: '۱ توکر', type: 'USDT', value: 1, color: '#10625b' },
  { id: 'p7', label: '۳۰ سکه', type: 'COINS', value: 30, color: '#5f3b0c' },
  { id: 'p8', label: '۵۰ سکه', type: 'COINS', value: 50, color: '#845916' },
];

// ---------------------------------------------------------------------------
// Owner-editable runtime config (no app update & no rebuild required).
// Stored in .data/app-config.json on the server; edit the file and it applies
// on the next request. Missing keys fall back to these defaults.
// ---------------------------------------------------------------------------
const I18N_DIR = path.resolve(DATA_DIR, 'i18n');
const APP_CONFIG_PATH = path.resolve(DATA_DIR, 'app-config.json');

const DEFAULT_APP_CONFIG = {
  app: {
    latestVersionCode: 7,
    latestVersionName: '1.0.3',
    apkUrl: 'https://shelem.ccmaker.ir/download/app-release.apk',
    playStoreUrl: '',
    forceUpdate: false,
    notes: 'نسخه 1.0.3: دانلودر تصاویر پیش از شروع بازی (لود سریع و آفلاین)، تایمر تعویض زمین ۳۵ ثانیه، رفع کرش نسخه React، پشتیبانی واقعی، تماس تصویری WebRTC، ترجمه کامل انگلیسی',
  },
  wheelPrizes: [
    { id: 'p1', label: '۵ سکه', type: 'COINS', value: 5, color: '#0d4f40' },
    { id: 'p2', label: 'اسکین ۷ روزه', type: 'SKIN_7D', value: 7, color: '#3e276b' },
    { id: 'p3', label: '۱۰ سکه', type: 'COINS', value: 10, color: '#145340' },
    { id: 'p4', label: '۳ روز VIP', type: 'VIP_3D', value: 3, color: '#785113' },
    { id: 'p5', label: '۲۰ سکه', type: 'COINS', value: 20, color: '#0b4437' },
    { id: 'p6', label: '۱ توکر', type: 'USDT', value: 1, color: '#10625b' },
    { id: 'p7', label: '۳۰ سکه', type: 'COINS', value: 30, color: '#5f3b0c' },
    { id: 'p8', label: '۵۰ سکه', type: 'COINS', value: 50, color: '#845916' },
  ] as WheelPrizeConfig[],
  dailyStreakCoins: [5, 5, 5, 5, 5, 15, 15, 15, 15, 15, 50, 50, 50, 50, 100],
};

function loadOwnerAppConfig(): typeof DEFAULT_APP_CONFIG {
  let parsed: any = null;
  try {
    if (fs.existsSync(APP_CONFIG_PATH)) {
      parsed = JSON.parse(fs.readFileSync(APP_CONFIG_PATH, 'utf8'));
    }
  } catch {
    parsed = null;
  }
  const merged: typeof DEFAULT_APP_CONFIG = {
    ...DEFAULT_APP_CONFIG,
    ...(parsed && typeof parsed === 'object' ? parsed : {}),
    app: { ...DEFAULT_APP_CONFIG.app, ...((parsed && parsed.app) || {}) },
  };
  if (!Array.isArray(merged.wheelPrizes) || merged.wheelPrizes.length === 0) {
    merged.wheelPrizes = DEFAULT_APP_CONFIG.wheelPrizes;
  }
  if (!Array.isArray(merged.dailyStreakCoins) || merged.dailyStreakCoins.length === 0) {
    merged.dailyStreakCoins = DEFAULT_APP_CONFIG.dailyStreakCoins;
  }
  return merged;
}

let OWNER_CONFIG = loadOwnerAppConfig();
SERVER_WHEEL_PRIZES = OWNER_CONFIG.wheelPrizes;

function refreshOwnerConfig(): void {
  OWNER_CONFIG = loadOwnerAppConfig();
  SERVER_WHEEL_PRIZES = OWNER_CONFIG.wheelPrizes;
}

type LedgerTxType =
  | 'GENESIS_ALLOCATION'
  | 'MATCH_WIN'
  | 'MATCH_ENTRY_FEE'
  | 'ANTI_CHEAT_FEE'
  | 'ANTI_CHEAT_PENALTY_PAYOUT'
  | 'DAILY_GIFT'
  | 'WHEEL_SPIN'
  | 'REFERRAL_BONUS'
  | 'DEPOSIT_USDT'
  | 'BUY_COIN_PACK'
  | 'EXCHANGE_SWAP'
  | 'TRANSFER'
  | 'VIP_SKIN_PURCHASE'
  | 'VIP_PURCHASE'
  | 'AD_REWARD'
  | 'LEAGUE_PRIZE'
  | 'P2P_TRADE';

interface ServerP2POrder {
  id: string;
  sellerUserId: string;
  sellerHandle: string;
  sellerName: string;
  side: 'SELL' | 'BUY';
  asset: AssetSymbol;
  amount: number;
  pricePerUnitToman: number;
  totalPriceToman: number;
  discountPercent: number;
  note?: string;
  escrowed?: boolean;
  status: 'OPEN' | 'COMPLETED' | 'CANCELLED';
  createdAt: number;
}

interface ServerDailyStreakState {
  day: number; // 1..15
  claimedDays: number[];
  lastClaimDate: string | null;
  lastPlayedDate: string | null;
}

interface ServerAccount {
  userId: string;
  handle: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  walletAddress: string;
  phone?: string;
  phoneVerified: boolean;
  isVip: boolean;
  vipExpiresAt?: number | null;
  coins: number;
  usdt: number;
  level?: number;
  xp?: number;
  defaultWins?: number;
  defaultLosses?: number;
  shelemCount?: number;
  leaguePoints?: { weekly: number; monthly: number; seasonal: number };
  verifiedReferrals?: number;
  pendingReferrals?: number;
  unlockedHonors?: string[];
  claimedHonorRewards?: string[];
  referredByUserId?: string;
  referralVerifiedPaid?: boolean;
  allowFriendSpectate?: boolean;
  privacyHidePhone?: boolean;
  privacyHideEmail?: boolean;
  privacyHideFullName?: boolean;
  /** Who is allowed to add me to a table seat: EVERYONE | CONTACTS | FRIENDS | NOBODY */
  invitePolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  /** Whose table invitations trigger a notification for me: EVERYONE | CONTACTS | FRIENDS | NEVER */
  inviteNotifyPolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
  /** userIds of accounts this user added as friends (server-side copy for invite privacy). */
  friends?: string[];
  /** userIds matched from this user's phone contacts (set by /api/contacts/match). */
  contactUserIds?: string[];
  pingMs?: number;
  pingUpdatedAt?: number;
  lastActiveAt?: number;
  ownedSkins?: string[];
  activeSkin?: string;
  trialSkinId?: string;
  trialSkinExpiresAt?: number | null;
  createdAt: number;
}

// ── Deterministic default avatars ──────────────────────────────────────────
// An account that never picked a picture gets a stable preset derived from
// its userId, so the same player looks identical on every phone and on web.
const DEFAULT_AVATAR_POOL = ['/assets/av-1.webp', '/assets/av-2.webp', '/assets/av-3.webp'];
const defaultAvatarFor = (userId: string): string => {
  let h = 2166136261;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return DEFAULT_AVATAR_POOL[(h >>> 0) % DEFAULT_AVATAR_POOL.length];
};
const avatarOf = (acc?: { userId?: string; avatarUrl?: string } | null): string => {
  if (!acc) return '';
  return acc.avatarUrl || (acc.userId ? defaultAvatarFor(acc.userId) : '');
};

interface ServerDirectMessage {
  id: string;
  threadKey: string;
  fromUserId: string;
  toUserId: string;
  text: string;
  createdAt: number;
  read: boolean;
}

interface RoomChatMessage {
  id: string;
  userId: string;
  sender: string;
  text: string;
  time: string;
  kind: 'chat' | 'join' | 'ready' | 'kick' | 'rule';
}

interface RoomSeat {
  seat: number;
  userId: string | null;
  ready: boolean;
  lastSeenAt?: number;
  joinedAt?: number;
  invitedUserId?: string | null;
  invitedBy?: string | null;
  invitedAt?: number;
  ruleVote?: 'joker' | 'classic' | null;
  mediaVote?: boolean;
}

interface RoomRecord {
  id: string;
  tierId: string;
  gameType?: 'shelem' | 'hokm';
  targetRounds?: number;
  title: string;
  entryCoins: number;
  entryUsdt: number;
  currency: AssetSymbol;
  isPractice: boolean;
  isPrivate?: boolean;
  isCustom?: boolean;
  jokerMode?: boolean;
  ruleVotes?: Record<string, 'joker' | 'classic'>;
  ruleLockedByMajority?: 'joker' | 'classic' | null;
  allowMedia?: boolean;
  mediaVotes?: Record<string, boolean>;
  inviteCode: string;
  hostUserId: string;
  seatInviters?: Record<string, string>;
  seats: RoomSeat[];
  messages?: RoomChatMessage[];
  status: 'waiting' | 'playing' | 'closed';
  /** While all 4 seats are taken and the room hasn't started, players get 60s to press ready. */
  readyDeadline?: number;
  createdAt: number;
  updatedAt: number;
}

interface ServerNotification {
  id: string;
  userId: string;
  type: 'TABLE_INVITE' | 'INFO';
  fromUserId?: string;
  fromName?: string;
  roomId?: string;
  roomTitle?: string;
  seat?: number;
  message: string;
  createdAt: number;
  read: boolean;
}

interface ServerTableRecord {
  id: string;
  inviteCode: string;
  hostUserId: string;
  hostHandle: string;
  title: string;
  gameType?: 'shelem' | 'hokm';
  targetRounds?: number;
  mediaMode: MediaMode;
  jokerMode: boolean;
  targetScore: number;
  currencyMode: CurrencyMode;
  entryCoins: number;
  entryUsdt: number;
  antiCheat: boolean;
  antiCheatFeeUsdt: number;
  isPublic?: boolean;
  passwordHash?: string;
  password?: string; // legacy read-only migration compatibility
  createdAt: number;
}

interface ServerCheatReport {
  id: string;
  reporterUserId: string;
  reporterHandle: string;
  matchId: string;
  videoAuditId: string;
  tableName: string;
  suspectName: string;
  reason: string;
  antiCheatMatch: boolean;
  status: 'PENDING_SUPPORT_REVIEW' | 'RESOLVED';
  penaltyPolicy: string;
  createdAt: number;
}

interface ServerSession {
  token: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface ServerLedgerTx {
  id: string;
  blockHeight: number;
  txHash: string;
  prevHash: string;
  timestamp: number;
  dateFa: string;
  type: LedgerTxType;
  titleFa: string;
  asset: AssetSymbol;
  amount: number;
  fee: number;
  fromAccount: string;
  toAccount: string;
  fromLabel: string;
  toLabel: string;
  note?: string;
  externalTxId?: string;
  status: 'CONFIRMED';
}

interface ActiveEscrowEntry {
  id: string;
  currency: AssetSymbol;
  entryFee: number;
  tableTitle: string;
  createdAt: number;
}

interface LedgerDb {
  accounts: Record<string, ServerAccount>;
  handleIndex: Record<string, string>;
  walletIndex: Record<string, string>;
  sessions: Record<string, ServerSession>;
  transactions: ServerLedgerTx[];
  usedCryptoTxIds: string[];
  claimedDailyByUser: Record<string, string>;
  dailyStreakByUser: Record<string, ServerDailyStreakState>;
  adWatchesByUser: Record<string, { date: string; count: number }>;
  adRespinCredits: Record<string, number>;
  dailyReferralByUser: Record<string, { date: string; count: number }>;
  activeEscrowsByUser: Record<string, ActiveEscrowEntry[]>;
  claimedWheelByUser: Record<string, string>;
  claimedLeagueByUser: Record<string, string>;
  tables: Record<string, ServerTableRecord>;
  cheatReports: ServerCheatReport[];
  p2pOrders: ServerP2POrder[];
  rooms: Record<string, RoomRecord>;
  /** roomId -> userId -> timestamp; players removed for not pressing ready can't re-enter that room until it starts playing. */
  roomBans: Record<string, Record<string, number>>;
  notifications: ServerNotification[];
  directMessages: ServerDirectMessage[];
  supportTickets: ServerSupportTicket[];
}

interface ServerSupportTicket {
  id: string;
  userId: string;
  handle: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'ANSWERED' | 'CLOSED';
  createdAt: number;
  replies: Array<{ from: 'SUPPORT' | 'USER'; text: string; createdAt: number }>;
}

const SYSTEM_ACCOUNTS = new Set([
  'TREASURY',
  'TRON_BRIDGE',
  'LIQUIDITY_POOL',
  'MATCH_ESCROW',
  'P2P_ESCROW',
  'LEAGUE_POOL',
  'FIAT_GATEWAY',
  'MARKET_VAULT',
  'SUPPORT_VAULT',
]);

const SYSTEM_LABELS: Record<string, string> = {
  TREASURY: 'خزانه مرکزی توکر',
  TRON_BRIDGE: 'پل شبکه ترون (TRC-20)',
  LIQUIDITY_POOL: 'استخر نقدینگی تبدیل',
  MATCH_ESCROW: 'صندوق امانت میز بازی',
  P2P_ESCROW: 'صندوق امانت معاملات P2P',
  LEAGUE_POOL: 'صندوق جوایز لیگ',
  FIAT_GATEWAY: 'درگاه بانکی شاپرک',
  MARKET_VAULT: 'فروشگاه توکر',
  SUPPORT_VAULT: 'واحد پشتیبانی و آنتی‌چیت',
};

function makeWalletAddress(seed: string): string {
  const digest = crypto.createHash('sha256').update(seed).digest('hex').toUpperCase();
  return `SHLM${digest.slice(0, 26)}`;
}

function getFaDateString(ts: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
}

function computeTxHash(
  prevHash: string,
  blockHeight: number,
  fromAccount: string,
  toAccount: string,
  asset: AssetSymbol,
  amount: number,
  timestamp: number
): string {
  return crypto
    .createHash('sha256')
    .update(`${prevHash}|${blockHeight}|${fromAccount}|${toAccount}|${asset}|${amount}|${timestamp}`)
    .digest('hex');
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(secret, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function createInitialDb(): LedgerDb {
  const db: LedgerDb = {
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
    supportTickets: [],
  };

  return db;
}

function loadDb(): LedgerDb {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LedgerDb>;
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
          supportTickets: Array.isArray(parsed.supportTickets) ? parsed.supportTickets : [],
        };
      }
    }
  } catch {
    // Recreate on corrupt store
  }
  const initial = createInitialDb();
  saveDb(initial);
  return initial;
}

function saveDb(db: LedgerDb): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

const db = loadDb();

function getAccountLabel(accountId: string): string {
  if (SYSTEM_LABELS[accountId]) return SYSTEM_LABELS[accountId];
  const acc = db.accounts[accountId];
  return acc ? acc.handle : accountId;
}

function appendDoubleEntryTx(params: {
  type: LedgerTxType;
  titleFa: string;
  asset: AssetSymbol;
  amount: number;
  fee?: number;
  fromAccount: string;
  toAccount: string;
  note?: string;
  externalTxId?: string;
}): ServerLedgerTx {
  const { type, titleFa, asset, amount, fee = 0, fromAccount, toAccount, note, externalTxId } = params;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('مبلغ تراکنش نامعتبر است.');
  }
  if (!Number.isFinite(fee) || fee < 0) {
    throw new Error('کارمزد تراکنش نامعتبر است.');
  }
  if (fromAccount === toAccount) {
    throw new Error('حساب مبدأ و مقصد نمی‌توانند یکسان باشند.');
  }

  // Debit sender if user account
  if (!SYSTEM_ACCOUNTS.has(fromAccount)) {
    const sender = db.accounts[fromAccount];
    if (!sender) throw new Error('حساب مبدأ یافت نشد.');
    const totalDebit = amount + fee;
    if (asset === 'COINS') {
      if (sender.coins < totalDebit) throw new Error('موجودی سکه کافی نیست.');
      sender.coins = Math.round((sender.coins - totalDebit) * 100) / 100;
    } else {
      if (sender.usdt < totalDebit) throw new Error('موجودی توکر کافی نیست.');
      sender.usdt = Math.round((sender.usdt - totalDebit) * 1000) / 1000;
    }
  }

  // Credit receiver if user account
  if (!SYSTEM_ACCOUNTS.has(toAccount)) {
    const receiver = db.accounts[toAccount];
    if (!receiver) throw new Error('حساب مقصد یافت نشد.');
    if (asset === 'COINS') {
      receiver.coins = Math.round((receiver.coins + amount) * 100) / 100;
    } else {
      receiver.usdt = Math.round((receiver.usdt + amount) * 1000) / 1000;
    }
  }

  const lastTx = db.transactions[db.transactions.length - 1];
  const prevHash = lastTx ? lastTx.txHash : '0'.repeat(64);
  const blockHeight = (lastTx?.blockHeight ?? 0) + 1;
  const timestamp = Date.now();
  const txHash = computeTxHash(prevHash, blockHeight, fromAccount, toAccount, asset, amount, timestamp);

  const tx: ServerLedgerTx = {
    id: `tx_${timestamp}_${crypto.randomBytes(3).toString('hex')}`,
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
    status: 'CONFIRMED',
  };

  db.transactions.push(tx);
  if (db.transactions.length > 2000) {
    db.transactions = db.transactions.slice(-2000);
  }
  saveDb(db);
  return tx;
}

function getUserTransactionsView(userId: string) {
  return db.transactions
    .filter((tx) => tx.fromAccount === userId || tx.toAccount === userId)
    .slice()
    .reverse()
    .map((tx) => {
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
        direction: isCredit ? ('IN' as const) : ('OUT' as const),
        note: tx.note,
        status: tx.status,
      };
    });
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('98') && digits.length >= 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

interface AuthedRequest extends Request {
  authAccount?: ServerAccount;
  authToken?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    log.log('security', 'auth_missing_token', reqMeta(req), { throttleMs: 5000 });
    res.status(401).json({ error: 'نشست کاربری یافت نشد. لطفاً دوباره وارد شوید.' });
    return;
  }
  const session = db.sessions[token];
  if (!session || session.expiresAt <= Date.now()) {
    if (session) {
      delete db.sessions[token];
      saveDb(db);
    }
    log.log('security', 'auth_invalid_token', { ...reqMeta(req), expired: Boolean(session) }, { throttleMs: 5000 });
    res.status(401).json({ error: 'نشست شما منقضی شده است.' });
    return;
  }
  const account = db.accounts[session.userId];
  if (!account) {
    log.log('security', 'auth_account_missing', reqMeta(req), { throttleMs: 5000 });
    res.status(401).json({ error: 'حساب کاربری در سرور یافت نشد.' });
    return;
  }
  account.lastActiveAt = Date.now();
  const rawPing = Number(req.headers['x-client-ping']);
  if (Number.isFinite(rawPing) && rawPing > 0 && rawPing <= 2000) {
    account.pingMs = Math.round(rawPing);
    account.pingUpdatedAt = Date.now();
  }
  req.authAccount = account;
  req.authToken = token;
  next();
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [tok, sess] of Object.entries(db.sessions)) {
    if (!sess || sess.expiresAt <= now || !db.accounts[sess.userId]) {
      delete db.sessions[tok];
    }
  }
}

const ROOM_SEAT_STALE_MS = 180_000;
const ROOM_INVITE_STALE_MS = 90_000;
/** Once all 4 seats are filled in a waiting room, players get this long to press ready. */
const ROOM_READY_TIMEOUT_MS = 60_000;

function roomLogTimeLabel(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function addRoomBan(roomId: string, userId: string): void {
  if (!db.roomBans) db.roomBans = {};
  if (!db.roomBans[roomId]) db.roomBans[roomId] = {};
  db.roomBans[roomId][userId] = Date.now();
}

function clearRoomBans(roomId: string): void {
  if (db.roomBans && db.roomBans[roomId]) delete db.roomBans[roomId];
}

function pruneStaleRoomsAndSeats(activeMatchRoomIds?: Set<string>): boolean {
  const now = Date.now();
  let changed = false;

  for (const [roomId, room] of Object.entries(db.rooms)) {
    if (!room || room.status === 'closed') {
      delete db.rooms[roomId];
      clearRoomBans(roomId);
      log.log('room', 'room_deleted', { roomId, reason: 'closed' });
      changed = true;
      continue;
    }

    if (room.status === 'playing') {
      const hasLiveMatch = activeMatchRoomIds ? activeMatchRoomIds.has(roomId) : false;
      if (!hasLiveMatch && now - (room.updatedAt || room.createdAt) > 45_000) {
        delete db.rooms[roomId];
        clearRoomBans(roomId);
        log.log('room', 'room_deleted', { roomId, reason: 'playing_no_live_match', tierId: room.tierId });
        changed = true;
      }
      continue;
    }

    // room.status === 'waiting'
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
          seat.lastSeenAt = undefined;
          seat.joinedAt = undefined;
          log.log('room', 'room_seat_stale', {
            roomId,
            uid: staleUid,
            seat: seat.seat,
            ageMs: now - lastSeen,
            accountMissing: !accExists,
          });
          changed = true;
        }
      } else if (seat.invitedUserId) {
        const invAt = seat.invitedAt || room.updatedAt || room.createdAt || 0;
        if (!db.accounts[seat.invitedUserId] || now - invAt > ROOM_INVITE_STALE_MS) {
          seat.invitedUserId = null;
          seat.invitedBy = null;
          seat.invitedAt = undefined;
          changed = true;
        }
      }
    }

    // Ready-check: with all four seats filled, players get 60s to press ready. Anyone
    // who still hasn't pressed it is removed from this room and banned from it until
    // the room starts playing (ensureLiveMatchForRoom clears the ban on game start).
    const filledSeats = room.seats.filter((s) => Boolean(s.userId));
    if (filledSeats.length === 4) {
      if (!room.readyDeadline) {
        room.readyDeadline = now + ROOM_READY_TIMEOUT_MS;
        log.log('room', 'room_ready_deadline_armed', {
          roomId,
          deadline: new Date(room.readyDeadline).toISOString(),
        });
        changed = true;
      } else if (now >= room.readyDeadline) {
        for (const seat of room.seats) {
          if (!seat.userId || seat.ready) continue;
          const uid = seat.userId;
          const acc = db.accounts[uid];
          addRoomBan(roomId, uid);
          log.log('room', 'room_ready_timeout_kick', { roomId, uid, seat: seat.seat });
          if (room.seatInviters && uid) delete room.seatInviters[uid];
          if (room.mediaVotes && room.mediaVotes[uid] !== undefined) delete room.mediaVotes[uid];
          seat.userId = null;
          seat.ready = false;
          seat.lastSeenAt = undefined;
          seat.joinedAt = undefined;
          seat.mediaVote = undefined;
          seat.invitedUserId = null;
          seat.invitedBy = null;
          seat.invitedAt = undefined;
          if (!room.messages) room.messages = [];
          room.messages.push({
            id: `rm_${now}_${crypto.randomBytes(2).toString('hex')}`,
            userId: 'system',
            sender: 'سیستم',
            text: `«${acc?.displayName || 'بازیکن'}» تیک آمادگی نزد و از میز خارج شد.`,
            kind: 'kick',
            time: roomLogTimeLabel(now),
          });
          if (room.messages.length > 60) room.messages.splice(0, room.messages.length - 60);
        }
        room.readyDeadline = undefined;
        changed = true;
      }
    } else if (room.readyDeadline) {
      room.readyDeadline = undefined;
      changed = true;
    }

    const occupiedSeats = room.seats.filter((s) => Boolean(s.userId));
    if (occupiedSeats.length === 0) {
      delete db.rooms[roomId];
      clearRoomBans(roomId);
      log.log('room', 'room_deleted', { roomId, reason: 'all_seats_empty', tierId: room.tierId });
      changed = true;
      continue;
    }

    if (!occupiedSeats.some((s) => s.userId === room.hostUserId)) {
      room.hostUserId = occupiedSeats[0].userId!;
      changed = true;
    }
  }

  if (changed) {
    saveDb(db);
  }
  return changed;
}

function createRateLimiter(windowMs: number, maxRequests: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      log.log('security', 'rate_limited', { ...reqMeta(req), count: entry.count, windowMs }, { throttleMs: 3000 });
      res.status(429).json({ error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.' });
      return;
    }
    next();
  };
}

function isAccountVipActive(account: ServerAccount): boolean {
  if (!account.isVip) return false;
  if (typeof account.vipExpiresAt === 'number' && account.vipExpiresAt > 0 && account.vipExpiresAt <= Date.now()) {
    account.isVip = false;
    return false;
  }
  return true;
}

function ensureAccountProgressDefaults(account: ServerAccount): void {
  if (typeof account.level !== 'number' || !Number.isFinite(account.level) || account.level < 0) {
    account.level = 0;
  }
  if (typeof account.xp !== 'number' || !Number.isFinite(account.xp) || account.xp < 0) {
    account.xp = 0;
  }
  if (typeof account.defaultWins !== 'number') account.defaultWins = 0;
  if (typeof account.defaultLosses !== 'number') account.defaultLosses = 0;
  if (!account.leaguePoints) {
    account.leaguePoints = { weekly: 0, monthly: 0, seasonal: 0 };
  }
  if (typeof account.verifiedReferrals !== 'number') account.verifiedReferrals = 0;
  if (typeof account.pendingReferrals !== 'number') account.pendingReferrals = 0;
  if (!Array.isArray(account.unlockedHonors)) account.unlockedHonors = [];
  if (!Array.isArray(account.claimedHonorRewards)) account.claimedHonorRewards = [];
  if (!Array.isArray(account.ownedSkins) || account.ownedSkins.length === 0) {
    account.ownedSkins = ['none', 'gold_shades', 'thug_glasses', 'heart_glasses'];
  }
  if (!account.activeSkin || !SKIN_PRICE_CATALOG[account.activeSkin]) {
    account.activeSkin = 'none';
  }
}

function serializeAccountProgress(account: ServerAccount) {
  ensureAccountProgressDefaults(account);
  const level = account.level!;
  const xpNext = getXpRequiredForLevel(level);
  const xp = Math.min(xpNext - 1, Math.max(0, Math.floor(account.xp!)));
  const today = new Date().toISOString().slice(0, 10);
  const streak = db.dailyStreakByUser[account.userId];
  const trialActive =
    typeof account.trialSkinExpiresAt === 'number' && account.trialSkinExpiresAt > Date.now();
  const activeSkin =
    account.activeSkin &&
    (account.ownedSkins!.includes(account.activeSkin) ||
      isAccountVipActive(account) ||
      (trialActive && (!account.trialSkinId || account.trialSkinId === account.activeSkin)))
      ? account.activeSkin
      : 'none';
  const verifiedRefs = account.verifiedReferrals!;
  const pendingRefs = account.pendingReferrals!;
  return {
    level,
    xp,
    xpNext,
    defaultWins: account.defaultWins!,
    defaultLosses: account.defaultLosses!,
    leaguePoints: { ...account.leaguePoints! },
    verifiedReferrals: verifiedRefs,
    pendingReferrals: pendingRefs,
    referralCode: account.handle.replace(/^@/, '').toUpperCase().slice(0, 8) || 'SHAH1405',
    referralEarnings: verifiedRefs * 150 + pendingRefs * 50,
    unlockedHonors: [...account.unlockedHonors!],
    claimedHonorRewards: [...account.claimedHonorRewards!],
    ownedSkins: [...account.ownedSkins!],
    activeSkin,
    trialSkinId: trialActive ? account.trialSkinId || null : null,
    trialSkinExpiresAt: trialActive ? account.trialSkinExpiresAt || null : null,
    dailyStreakDay: streak?.day ?? 1,
    dailyClaimedDays: streak?.claimedDays ?? [],
    lastDailyClaimDate: streak?.lastClaimDate ?? null,
    lastPlayedDate: streak?.lastPlayedDate ?? null,
    dailyClaimedToday: streak?.lastClaimDate === today,
    canSpinToday: db.claimedWheelByUser[account.userId] !== today,
    adRespinCredits: db.adRespinCredits[account.userId] || 0,
  };
}

function unlockHonorIfEligible(account: ServerAccount, honorId: string, rewardCoins = 0): boolean {
  ensureAccountProgressDefaults(account);
  if (account.unlockedHonors!.includes(honorId)) return false;
  account.unlockedHonors!.push(honorId);
  if (rewardCoins > 0 && !account.claimedHonorRewards!.includes(honorId)) {
    account.claimedHonorRewards!.push(honorId);
    appendDoubleEntryTx({
      type: 'REFERRAL_BONUS',
      titleFa: 'پاداش مدال رفیق باوفا (۲۵ دعوت موفق)',
      asset: 'COINS',
      amount: rewardCoins,
      fromAccount: 'TREASURY',
      toAccount: account.userId,
    });
  }
  return true;
}

function applyServerMatchProgress(account: ServerAccount, tableId: string | undefined, won: boolean) {
  ensureAccountProgressDefaults(account);
  const rule = tableId ? DEFAULT_TABLE_XP_RULES[tableId] : undefined;
  if (!rule) {
    return { xpGained: 0, leveledUp: false, ...serializeAccountProgress(account) };
  }
  const xpGained = won ? rule.win : rule.loss;
  const prevLevel = account.level!;
  let level = prevLevel;
  let xp = account.xp! + xpGained;

  while (xp >= getXpRequiredForLevel(level)) {
    xp -= getXpRequiredForLevel(level);
    level += 1;
  }

  account.level = level;
  account.xp = xp;
  if (won) account.defaultWins! += 1;
  else account.defaultLosses! += 1;

  account.leaguePoints!.weekly += xpGained;
  account.leaguePoints!.monthly += xpGained;
  account.leaguePoints!.seasonal += xpGained;

  // Unlock official win honors
  if (account.defaultWins! >= 100) unlockHonorIfEligible(account, 'wins_100');
  if (account.defaultWins! >= 500) unlockHonorIfEligible(account, 'wins_500');
  if (account.defaultWins! >= 1000) unlockHonorIfEligible(account, 'wins_1000');

  // Starting at Level 0: reaching Level 1 verifies the referral and pays the remaining 100 coins
  if (level >= 1 && account.referredByUserId && !account.referralVerifiedPaid) {
    const referrer = db.accounts[account.referredByUserId];
    if (referrer) {
      ensureAccountProgressDefaults(referrer);
      account.referralVerifiedPaid = true;
      referrer.pendingReferrals = Math.max(0, referrer.pendingReferrals! - 1);
      referrer.verifiedReferrals = referrer.verifiedReferrals! + 1;
      appendDoubleEntryTx({
        type: 'REFERRAL_BONUS',
        titleFa: `تایید دعوت دوست (${account.handle}) پس از سطح ۱`,
        asset: 'COINS',
        amount: REFERRAL_VERIFIED_REMAINING_COINS,
        fromAccount: 'TREASURY',
        toAccount: referrer.userId,
      });
      if (referrer.verifiedReferrals >= REFERRAL_LOYAL_FRIEND_TARGET) {
        unlockHonorIfEligible(referrer, 'loyal_friend', REFERRAL_LOYAL_FRIEND_BONUS_COINS);
      }
    }
  }

  return {
    xpGained,
    leveledUp: level > prevLevel,
    ...serializeAccountProgress(account),
  };
}

function sanitizeTableForClient(table: ServerTableRecord) {
  const { passwordHash, password, ...safe } = table;
  // Real occupancy: number of users actually seated in rooms of this table.
  let playersOnline = 0;
  for (const room of Object.values(db.rooms)) {
    if (room.tierId === table.id && room.status !== 'closed') {
      playersOnline += room.seats.filter((s) => Boolean(s.userId)).length;
    }
  }
  return {
    ...safe,
    isPublic: Boolean(table.isPublic),
    hasPassword: Boolean(passwordHash || password),
    playersOnline,
    maxPlayers: 4,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self)');
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  // Response audit: suspicious responses -> security, server errors -> support, other 4xx -> dev.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      try {
        const status = res.statusCode;
        const meta = reqMeta(req);
        if (status >= 500) {
          log.log('support', 'http_5xx', { ...meta, status, ms: Date.now() - startedAt }, { throttleMs: 1000 });
        } else if (status === 401 || status === 403 || status === 429) {
          log.log('security', 'http_denied', { ...meta, status }, { throttleMs: 2000 });
        } else if (status >= 400) {
          log.log('dev', 'http_4xx', { ...meta, status }, { throttleMs: 2000 });
        }
      } catch {
        // never let logging break a response
      }
    });
    next();
  });

  const authRateLimit = createRateLimiter(60_000, 30);
  const financeRateLimit = createRateLimiter(60_000, 45);

  app.get('/healthz', (_req: Request, res: Response) => {
    res.json({ ok: true, users: Object.keys(db.accounts).length, timestamp: Date.now() });
  });

  // Support tickets (real server persistence; owner reviews them in the ledger file).
  app.post('/api/support/tickets', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const { subject, message } = (req.body || {}) as { subject?: string; message?: string };
    const cleanSubject = String(subject || '').trim().slice(0, 120);
    const cleanMessage = String(message || '').trim().slice(0, 2000);
    if (cleanSubject.length < 2 || cleanMessage.length < 3) {
      res.status(400).json({ error: 'موضوع و متن پیام را کامل وارد کنید.' });
      return;
    }
    const ticket: ServerSupportTicket = {
      id: `tkt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      userId: account.userId,
      handle: account.handle,
      subject: cleanSubject,
      message: cleanMessage,
      status: 'OPEN',
      createdAt: Date.now(),
      replies: [],
    };
    db.supportTickets.push(ticket);
    if (db.supportTickets.length > 1000) {
      db.supportTickets.splice(0, db.supportTickets.length - 1000);
    }
    pushNotification(account.userId, {
      type: 'INFO',
      message: `تیکت پشتیبانی شما با شماره ${ticket.id} ثبت شد و توسط پشتیبانی بررسی می‌شود.`,
    });
    saveDb(db);
    log.log('support', 'ticket_created', {
      ticketId: ticket.id,
      uid: account.userId,
      subject: cleanSubject,
      messageLen: cleanMessage.length,
    });
    res.json({
      ticket: { id: ticket.id, status: ticket.status, createdAt: ticket.createdAt },
      message: 'تیکت شما ثبت شد و توسط پشتیبانی بررسی می‌شود.',
    });
  });

  app.get('/api/support/tickets', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const tickets = db.supportTickets
      .filter((t) => t.userId === account.userId)
      .slice(-50)
      .reverse();
    res.json({ tickets });
  });

  // Owner-editable public app config (update prompt, store links, wheel prizes, daily streak).
  app.get('/api/app/config', (_req: Request, res: Response) => {
    refreshOwnerConfig();
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      schemaVersion: '1.0.0',
      updatedAt: Date.now(),
      app: OWNER_CONFIG.app,
      wheelPrizes: OWNER_CONFIG.wheelPrizes,
      dailyStreakCoins: OWNER_CONFIG.dailyStreakCoins,
    });
  });

  // Server-served Omar Khayyam Rubaiyat (Persian, Edward FitzGerald English, Classical Arabic)
  app.get('/api/khayyam/random', (req: Request, res: Response) => {
    const rawExclude = Number(req.query.exclude);
    const excludeId = Number.isFinite(rawExclude) && rawExclude > 0 ? Math.floor(rawExclude) : undefined;
    const rubai = pickRandomKhayyam(excludeId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      rubai,
      count: KHAYYAM_RUBAIYAT.length,
    });
  });

  app.get('/api/khayyam/list', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      count: KHAYYAM_RUBAIYAT.length,
      items: KHAYYAM_RUBAIYAT,
    });
  });

  // Server-driven language packs: .data/i18n/<app>.<lang>.json (e.g. rn.fa.json, web.en.json)
  app.get('/api/i18n/:appKey?', (req: Request, res: Response) => {
    const appKey =
      String(req.params.appKey || 'rn')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '') || 'rn';
    const packs: Record<string, unknown> = {};
    let languages: string[] = [];
    try {
      if (fs.existsSync(I18N_DIR)) {
        for (const f of fs.readdirSync(I18N_DIR)) {
          const m = /^([a-z0-9_-]+)\.([a-z0-9_-]+)\.json$/i.exec(f);
          if (!m || m[1].toLowerCase() !== appKey) continue;
          const lang = m[2].toLowerCase();
          try {
            packs[lang] = JSON.parse(fs.readFileSync(path.join(I18N_DIR, f), 'utf8'));
            languages.push(lang);
          } catch {
            // skip malformed pack file
          }
        }
      }
    } catch {
      // ignore fs errors
    }
    languages = Array.from(new Set(languages)).sort((a, b) =>
      a === 'fa' ? -1 : b === 'fa' ? 1 : a.localeCompare(b)
    );
    const defaultLanguage = languages.includes('fa') ? 'fa' : languages[0] || 'fa';
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      schemaVersion: '1.0.0',
      updatedAt: Date.now(),
      app: appKey,
      defaultLanguage,
      languages,
      packs,
    });
  });

  // Fast single-language fetch for instant client language switching & sync.
  app.get('/api/i18n/:appKey/:lang', (req: Request, res: Response) => {
    const appKey =
      String(req.params.appKey || 'rn')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '') || 'rn';
    const lang = String(req.params.lang || 'fa')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    if (!lang) {
      res.status(400).json({ error: 'Invalid language code' });
      return;
    }
    const filePath = path.join(I18N_DIR, `${appKey}.${lang}.json`);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Language pack not found', app: appKey, lang });
      return;
    }
    try {
      const pack = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const stat = fs.statSync(filePath);
      res.setHeader('Cache-Control', 'no-cache');
      res.json({
        schemaVersion: '1.0.0',
        app: appKey,
        lang,
        updatedAt: stat.mtimeMs,
        pack,
      });
    } catch {
      res.status(500).json({ error: 'Failed to read language pack' });
    }
  });

  // Strict CORS allowlist when configured via ALLOWED_ORIGINS (never wildcard '*' on auth)
  const allowedOrigins = new Set(
    String(process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  if (allowedOrigins.size > 0) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      const origin = String(req.headers.origin || '');
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Ping');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  // 1. Create or resume server session
  app.post('/api/auth/session', authRateLimit, (req: Request, res: Response) => {
    try {
      const { userId, handle, displayName, phone, avatarUrl } = req.body as {
        userId?: string;
        handle?: string;
        displayName?: string;
        isVip?: boolean;
        phone?: string;
        avatarUrl?: string;
      };
      const sanitizeAvatarUrl = (raw?: string): string | undefined => {
        if (typeof raw !== 'string') return undefined;
        const trimmed = raw.trim().slice(0, 300);
        if (!trimmed) return undefined;
        if (trimmed.startsWith('/')) return trimmed;
        try {
          const u = new URL(trimmed);
          if (u.protocol === 'https:' || u.protocol === 'http:') return trimmed;
        } catch {
          return undefined;
        }
        return undefined;
      };
      const safeAvatar = sanitizeAvatarUrl(avatarUrl);

      const cleanHandle = (handle || '').trim();
      if (!cleanHandle) {
        res.status(400).json({ error: 'وارد کردن شناسه کاربری (@handle) الزامی است.' });
        return;
      }
      const rawNormalized = cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`;
      if (!HANDLE_REGEX.test(rawNormalized)) {
        res.status(400).json({ error: 'شناسه کاربری باید ۵ تا ۲۴ کاراکتر انگلیسی، عدد یا _ باشد.' });
        return;
      }
      const normalizedHandle = rawNormalized;
      const lookupByHandle = db.handleIndex[normalizedHandle.toLowerCase()];
      const safeUserId =
        typeof userId === 'string' && /^[A-Za-z0-9_-]{3,40}$/.test(userId.trim())
          ? userId.trim()
          : undefined;
      const resolvedId =
        (safeUserId && db.accounts[safeUserId] ? safeUserId : undefined) ||
        lookupByHandle ||
        safeUserId ||
        `usr_${crypto.randomBytes(6).toString('hex')}`;

      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const callerSession =
        bearerToken && db.sessions[bearerToken] && db.sessions[bearerToken].expiresAt > Date.now()
          ? db.sessions[bearerToken]
          : null;

      let account = db.accounts[resolvedId];
      let isNewAccount = false;
      if (!account) {
        isNewAccount = true;
        const walletAddress = makeWalletAddress(resolvedId);
        account = {
          userId: resolvedId,
          handle: normalizedHandle,
          displayName: (displayName || 'بازیکن شلم').trim().slice(0, 40),
          avatarUrl: safeAvatar,
          walletAddress,
          phone: phone ? normalizePhone(phone) : undefined,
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
          createdAt: Date.now(),
        };
        db.accounts[resolvedId] = account;
        db.handleIndex[normalizedHandle.toLowerCase()] = resolvedId;
        db.walletIndex[walletAddress] = resolvedId;

        appendDoubleEntryTx({
          type: 'GENESIS_ALLOCATION',
          titleFa: 'هدیه خوش‌آمدگویی عضویت جدید',
          asset: 'COINS',
          amount: GENESIS_NEW_USER_COINS,
          fromAccount: 'TREASURY',
          toAccount: resolvedId,
          note: 'ثبت خودکار در دفتر کل سرور (۵۰ سکه خوش‌آمدگویی)',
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
        if (account.allowFriendSpectate === undefined) {
          account.allowFriendSpectate = true;
        }
      }

      const accProg = serializeAccountProgress(account);
      account.lastActiveAt = Date.now();
      const vipActive = isAccountVipActive(account);

      pruneExpiredSessions();
      const token = crypto.randomBytes(32).toString('hex');
      const now = Date.now();
      db.sessions[token] = {
        token,
        userId: account.userId,
        createdAt: now,
        expiresAt: now + 30 * 24 * 60 * 60 * 1000,
      };
      saveDb(db);
      log.log('session', isNewAccount ? 'account_created' : 'session_created', {
        ...reqMeta(req),
        uid: account.userId,
        handle: account.handle,
      });

      res.json({
        token,
        account: {
          userId: account.userId,
          handle: account.handle,
          displayName: account.displayName,
          bio: account.bio || '',
          avatarUrl: avatarOf(account),
          phone: account.phone || '',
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
          invitePolicy: account.invitePolicy || 'EVERYONE',
          inviteNotifyPolicy: account.inviteNotifyPolicy || 'EVERYONE',
          ...accProg,
        },
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ایجاد نشست' });
    }
  });

  app.get('/api/auth/session', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const vipActive = isAccountVipActive(account);
    res.json({
      account: {
        userId: account.userId,
        handle: account.handle,
        displayName: account.displayName,
        bio: account.bio || '',
        avatarUrl: avatarOf(account),
        phone: account.phone || '',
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
        invitePolicy: account.invitePolicy || 'EVERYONE',
        inviteNotifyPolicy: account.inviteNotifyPolicy || 'EVERYONE',
        ...serializeAccountProgress(account),
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.authToken && db.sessions[req.authToken]) {
      delete db.sessions[req.authToken];
      saveDb(db);
    }
    log.log('session', 'logout', { ...reqMeta(req), uid: req.authAccount?.userId });
    res.json({ ok: true });
  });

  // 2. Wallet summary & immutable transaction history (read-only view of server ledger)
  app.get('/api/wallet/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    res.json({
      walletAddress: account.walletAddress,
      coins: account.coins,
      usdt: account.usdt,
      transactions: getUserTransactionsView(account.userId),
    });
  });

  app.get('/api/wallet/transactions', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    res.json({
      walletAddress: account.walletAddress,
      transactions: getUserTransactionsView(account.userId),
    });
  });

  // 3. P2P Crypto-style asset transfer on server ledger (zero internal fee)
  app.post('/api/wallet/transfer', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const sender = req.authAccount!;
      const { target, amount, asset = 'COINS' } = req.body as {
        target?: string;
        amount?: number;
        asset?: AssetSymbol;
      };

      const cleanTarget = (target || '').trim();
      const numAmount = Number(amount);
      if (!cleanTarget || !Number.isFinite(numAmount) || numAmount <= 0) {
        res.status(400).json({ error: 'مقصد و مبلغ معتبر وارد کنید.' });
        return;
      }
      if (asset !== 'COINS' && asset !== 'USDT') {
        res.status(400).json({ error: 'نوع دارایی نامعتبر است.' });
        return;
      }
      const maxTransfer = asset === 'COINS' ? 1_000_000 : 100_000;
      if (numAmount > maxTransfer) {
        res.status(400).json({ error: 'مبلغ انتقال بیشتر از سقف مجاز هر تراکنش است.' });
        return;
      }

      const normalizedHandle = cleanTarget.startsWith('SHLM')
        ? cleanTarget
        : cleanTarget.startsWith('@')
        ? cleanTarget
        : `@${cleanTarget}`;

      let recipientId =
        db.walletIndex[cleanTarget] || db.handleIndex[normalizedHandle.toLowerCase()];

      if (recipientId === sender.userId) {
        res.status(400).json({ error: 'امکان انتقال به کیف پول خودتان وجود ندارد.' });
        return;
      }

      if (!recipientId) {
        if (cleanTarget.startsWith('SHLM')) {
          res.status(404).json({ error: 'آدرس کیف پول مقصد در شبکه یافت نشد.' });
          return;
        }
        if (!HANDLE_REGEX.test(normalizedHandle)) {
          res.status(400).json({ error: 'شناسه کاربری یا آدرس کیف پول مقصد معتبر نیست.' });
          return;
        }
        recipientId = `usr_${crypto.createHash('sha256').update(normalizedHandle.toLowerCase()).digest('hex').slice(0, 10)}`;
        const walletAddress = makeWalletAddress(recipientId);
        db.accounts[recipientId] = {
          userId: recipientId,
          handle: normalizedHandle,
          displayName: normalizedHandle.replace('@', ''),
          walletAddress,
          phoneVerified: false,
          isVip: false,
          coins: 0,
          usdt: 0,
          createdAt: Date.now(),
        };
        db.handleIndex[normalizedHandle.toLowerCase()] = recipientId;
        db.walletIndex[walletAddress] = recipientId;
      }

      const tx = appendDoubleEntryTx({
        type: 'TRANSFER',
        titleFa: `انتقال دارایی به ${getAccountLabel(recipientId)}`,
        asset,
        amount: asset === 'USDT' ? Math.round(numAmount * 1000) / 1000 : Math.round(numAmount * 100) / 100,
        fee: 0,
        fromAccount: sender.userId,
        toAccount: recipientId,
        note: `ثبت در بلاک #${(db.transactions[db.transactions.length - 1]?.blockHeight ?? 0) + 1}`,
      });

      res.json({
        tx,
        coins: sender.coins,
        usdt: sender.usdt,
        transactions: getUserTransactionsView(sender.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در انتقال' });
    }
  });

  // 4. Atomic USDT <-> COINS Exchange
  app.post('/api/wallet/exchange', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const { direction, amount } = req.body as {
        direction?: 'USDT_TO_COINS' | 'COINS_TO_USDT';
        amount?: number;
      };
      const numAmount = Number(amount);
      const RATE = COINS_PER_USDT;

      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        res.status(400).json({ error: 'مبلغ تبدیل نامعتبر است.' });
        return;
      }

      if (direction === 'USDT_TO_COINS') {
        const coinsOut = Math.round(numAmount * RATE);
        appendDoubleEntryTx({
          type: 'EXCHANGE_SWAP',
          titleFa: `پرداخت ${numAmount} توکر برای تبدیل سکه`,
          asset: 'USDT',
          amount: numAmount,
          fromAccount: account.userId,
          toAccount: 'LIQUIDITY_POOL',
          note: `نرخ ۱ توکر = ${RATE.toLocaleString('en-US')} سکه`,
        });
        appendDoubleEntryTx({
          type: 'EXCHANGE_SWAP',
          titleFa: `دریافت ${coinsOut.toLocaleString('en-US')} سکه از استخر نقدینگی`,
          asset: 'COINS',
          amount: coinsOut,
          fromAccount: 'LIQUIDITY_POOL',
          toAccount: account.userId,
          note: `تبدیل آنی روی دفتر کل سرور`,
        });
      } else if (direction === 'COINS_TO_USDT') {
        const usdtOut = Math.round((numAmount / RATE) * 1000) / 1000;
        appendDoubleEntryTx({
          type: 'EXCHANGE_SWAP',
          titleFa: `فروش ${numAmount.toLocaleString('en-US')} سکه به استخر`,
          asset: 'COINS',
          amount: numAmount,
          fromAccount: account.userId,
          toAccount: 'LIQUIDITY_POOL',
          note: `نرخ تسویه ۱ توکر = ${RATE.toLocaleString('en-US')} سکه`,
        });
        appendDoubleEntryTx({
          type: 'EXCHANGE_SWAP',
          titleFa: `دریافت ${usdtOut} توکر از استخر نقدینگی`,
          asset: 'USDT',
          amount: usdtOut,
          fromAccount: 'LIQUIDITY_POOL',
          toAccount: account.userId,
          note: `تسویه فوری روی دفتر کل سرور`,
        });
      } else {
        res.status(400).json({ error: 'جهت تبدیل نامعتبر است.' });
        return;
      }

      res.json({
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در تبدیل' });
    }
  });

  // 5. Fiat Shetab Checkout (Strict server-side package catalog pricing)
  app.post('/api/wallet/fiat-checkout', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const { packageId } = req.body as {
        packageId?: string;
        coins?: number;
        priceToman?: number;
      };
      const pkg = packageId ? FIAT_COIN_PACKAGES[packageId] : undefined;
      if (!pkg) {
        res.status(400).json({ error: 'بسته انتخاب‌شده در کاتالوگ فروشگاه معتبر نیست.' });
        return;
      }

      const refId = `SHP-${Date.now().toString().slice(-6)}`;
      appendDoubleEntryTx({
        type: 'BUY_COIN_PACK',
        titleFa: `خرید ${pkg.label} با درگاه شاپرک`,
        asset: 'COINS',
        amount: pkg.coins,
        fromAccount: 'FIAT_GATEWAY',
        toAccount: account.userId,
        note: `رسید شاپرک: ${refId} · ${pkg.priceToman.toLocaleString('fa-IR')} تومان`,
      });

      res.json({
        refId,
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در پرداخت' });
    }
  });

  // 6. Crypto Deposit (Strict TXID validation, replay guard, disabled unverified claim in production)
  app.post('/api/wallet/crypto-deposit', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      if (IS_PROD) {
        res.status(503).json({
          error: 'در محیط عملیاتی، تایید واریز فقط پس از بررسی خودکار روی بلاک‌چین توسط سرویس ولت انجام می‌شود.',
        });
        return;
      }
      const { txHash, amountUsdt } = req.body as { txHash?: string; amountUsdt?: number };
      const cleanTx = (txHash || '').trim();
      const numUsdt = Math.round(Number(amountUsdt) * 100) / 100;

      if (!HEX_TX_REGEX.test(cleanTx)) {
        res.status(400).json({ error: 'شناسه تراکنش (TXID) باید ۱۲ تا ۶۶ کاراکتر هگزادسیمال معتبر باشد.' });
        return;
      }
      if (!Number.isFinite(numUsdt) || numUsdt <= 0 || numUsdt > 100) {
        res.status(400).json({ error: 'مبلغ واریز آزمایشی باید بین ۰.۰۱ تا ۱۰۰ توکر باشد.' });
        return;
      }
      if (db.usedCryptoTxIds.includes(cleanTx.toLowerCase())) {
        res.status(409).json({ error: 'این هش تراکنش قبلاً در دفتر کل سرور ثبت شده است.' });
        return;
      }

      db.usedCryptoTxIds.push(cleanTx.toLowerCase());
      appendDoubleEntryTx({
        type: 'DEPOSIT_USDT',
        titleFa: 'واریز توکر آزمایشی (تایید پیش‌نمایش)',
        asset: 'USDT',
        amount: numUsdt,
        fromAccount: 'TRON_BRIDGE',
        toAccount: account.userId,
        note: `TXID: ${cleanTx.slice(0, 14)}...`,
        externalTxId: cleanTx,
      });

      res.json({
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در تایید واریز' });
    }
  });

  // 7. Market VIP Skin Purchase (Strict server-side price catalog)
  app.post('/api/market/buy-skin', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      ensureAccountProgressDefaults(account);
      const { skinId, skinName } = req.body as {
        skinId?: string;
        skinName?: string;
        priceCoins?: number;
      };
      const matchedKey =
        (skinId && SKIN_PRICE_CATALOG[skinId] ? skinId : undefined) ||
        Object.keys(SKIN_PRICE_CATALOG).find(
          (key) => SKIN_PRICE_CATALOG[key].name === (skinName || '').trim()
        );
      const entry = matchedKey ? SKIN_PRICE_CATALOG[matchedKey] : undefined;

      if (!entry || !matchedKey) {
        res.status(400).json({ error: 'این افکت یا اسکین در فروشگاه یافت نشد.' });
        return;
      }

      if (!account.ownedSkins!.includes(matchedKey) && entry.priceCoins > 0) {
        appendDoubleEntryTx({
          type: 'VIP_SKIN_PURCHASE',
          titleFa: `خرید افکت VIP: ${entry.name}`,
          asset: 'COINS',
          amount: entry.priceCoins,
          fromAccount: account.userId,
          toAccount: 'MARKET_VAULT',
        });
      }

      if (!account.ownedSkins!.includes(matchedKey)) {
        account.ownedSkins!.push(matchedKey);
      }
      account.activeSkin = matchedKey;
      saveDb(db);

      res.json({
        coins: account.coins,
        usdt: account.usdt,
        ownedSkins: [...account.ownedSkins!],
        activeSkin: account.activeSkin,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'موجودی سکه کافی نیست.' });
    }
  });

  // 7a. Equip / Activate Skin (persisted in account & synced with trial/VIP access)
  app.post('/api/user/skin', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    ensureAccountProgressDefaults(account);
    const { activeSkin, setAsTrial } = (req.body || {}) as {
      activeSkin?: string;
      setAsTrial?: boolean;
    };
    const nextSkin = (activeSkin || 'none').trim();
    if (!SKIN_PRICE_CATALOG[nextSkin]) {
      res.status(400).json({ error: 'اسکین انتخاب‌شده معتبر نیست.' });
      return;
    }

    const trialActive =
      typeof account.trialSkinExpiresAt === 'number' && account.trialSkinExpiresAt > Date.now();
    const vipActive = isAccountVipActive(account);
    const isOwned = account.ownedSkins!.includes(nextSkin) || SKIN_PRICE_CATALOG[nextSkin].priceCoins === 0;

    if (!isOwned && !vipActive && !trialActive) {
      res.status(403).json({ error: 'ابتدا این عینک را خریداری یا با اکانت VIP فعال کنید.' });
      return;
    }
    if (setAsTrial && trialActive) {
      account.trialSkinId = nextSkin;
    }
    account.activeSkin = nextSkin;
    saveDb(db);
    res.json({
      activeSkin: account.activeSkin,
      ownedSkins: [...account.ownedSkins!],
      trialSkinId: account.trialSkinId || null,
      trialSkinExpiresAt: account.trialSkinExpiresAt ?? null,
    });
  });

  // 7b. Market VIP Package Purchase (1% table fee, VIP crown & eyewear access)
  app.post('/api/market/buy-vip', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const { packageId, currency = 'COINS' } = (req.body || {}) as {
        packageId?: string;
        currency?: AssetSymbol;
      };
      const pkg = packageId ? VIP_PACK_CATALOG[packageId] : undefined;
      if (!pkg) {
        res.status(400).json({ error: 'بسته VIP انتخاب‌شده معتبر نیست.' });
        return;
      }
      const payAsset: AssetSymbol = currency === 'USDT' ? 'USDT' : 'COINS';
      const cost = payAsset === 'USDT' ? pkg.priceUsdt : pkg.priceCoins;
      if (payAsset === 'USDT' && account.usdt < cost) {
        res.status(400).json({ error: 'موجودی توکر برای خرید بسته VIP کافی نیست.' });
        return;
      }
      if (payAsset === 'COINS' && account.coins < cost) {
        res.status(400).json({ error: 'موجودی سکه برای خرید بسته VIP کافی نیست.' });
        return;
      }

      appendDoubleEntryTx({
        type: 'VIP_PURCHASE',
        titleFa: `خرید ${pkg.title}`,
        asset: payAsset,
        amount: cost,
        fromAccount: account.userId,
        toAccount: 'MARKET_VAULT',
        note: 'کارمزد میزها ۱٪ + نشان VIP',
      });

      const baseStart = Math.max(Date.now(), account.vipExpiresAt || 0);
      account.isVip = true;
      account.vipExpiresAt = baseStart + pkg.days * 86400_000;
      saveDb(db);

      res.json({
        isVip: true,
        vipExpiresAt: account.vipExpiresAt,
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خرید بسته VIP ناموفق بود.' });
    }
  });

  // 8. Rewards Claim (Server-enforced amounts, streak, daily wheel & ad respin credits)
  app.post('/api/rewards/claim', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      refreshOwnerConfig();
      const account = req.authAccount!;
      const { rewardType, amount, asset = 'COINS', viaAd = false } = req.body as {
        rewardType?: 'DAILY_GIFT' | 'WHEEL_SPIN' | 'REFERRAL_BONUS' | 'AD_REWARD';
        amount?: number;
        asset?: AssetSymbol;
        label?: string;
        viaAd?: boolean;
      };

      if (!rewardType || rewardType === 'AD_REWARD') {
        res.status(400).json({ error: 'پاداش تبلیغ فقط از مسیر اختصاصی /api/ads/reward مجاز است.' });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);

      if (rewardType === 'DAILY_GIFT') {
        const current = db.dailyStreakByUser[account.userId] || {
          day: 1,
          claimedDays: [],
          lastClaimDate: null,
          lastPlayedDate: null,
        };
        if (current.lastClaimDate === today) {
          res.status(409).json({ error: 'هدیه امروز قبلاً دریافت شده است.' });
          return;
        }
        const keptStreak =
          current.lastClaimDate === yesterday && current.lastPlayedDate === yesterday;
        const nextDay = keptStreak ? (current.day >= 15 ? 1 : current.day + 1) : 1;
        const streakTable = OWNER_CONFIG.dailyStreakCoins;
        const rewardCoins = Number(streakTable[Math.min(nextDay, streakTable.length) - 1] ?? 5);
        const nextClaimed = nextDay === 1 ? [1] : Array.from(new Set([...current.claimedDays, nextDay]));

        db.dailyStreakByUser[account.userId] = {
          day: nextDay,
          claimedDays: nextClaimed,
          lastClaimDate: today,
          lastPlayedDate: current.lastPlayedDate,
        };
        db.claimedDailyByUser[account.userId] = today;

        appendDoubleEntryTx({
          type: 'DAILY_GIFT',
          titleFa: `هدیه روز ${nextDay} ورود روزانه`,
          asset: 'COINS',
          amount: rewardCoins,
          fromAccount: 'TREASURY',
          toAccount: account.userId,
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
          transactions: getUserTransactionsView(account.userId),
        });
        return;
      }

      if (rewardType === 'REFERRAL_BONUS') {
        const refRec = db.dailyReferralByUser[account.userId];
        const usedToday = refRec && refRec.date === today ? refRec.count : 0;
        if (usedToday >= REFERRAL_DAILY_LIMIT) {
          res.status(429).json({ error: 'سقف روزانه پاداش دعوت دوست تکمیل شده است.' });
          return;
        }
        db.dailyReferralByUser[account.userId] = { date: today, count: usedToday + 1 };
        appendDoubleEntryTx({
          type: 'REFERRAL_BONUS',
          titleFa: 'پاداش معرفی و دعوت دوست',
          asset: 'COINS',
          amount: REFERRAL_BONUS_COINS,
          fromAccount: 'TREASURY',
          toAccount: account.userId,
        });
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins: REFERRAL_BONUS_COINS,
          transactions: getUserTransactionsView(account.userId),
        });
        return;
      }

      if (rewardType === 'WHEEL_SPIN') {
        if (viaAd) {
          const credits = db.adRespinCredits[account.userId] || 0;
          if (credits <= 0) {
            res.status(403).json({ error: 'برای چرخش مجدد ابتدا باید یک تبلیغ تاییدشده ببینید.' });
            return;
          }
          db.adRespinCredits[account.userId] = credits - 1;
        } else {
          if (db.claimedWheelByUser[account.userId] === today) {
            res.status(409).json({ error: 'شانس رایگان گردونه امروز استفاده شده است.' });
            return;
          }
          db.claimedWheelByUser[account.userId] = today;
        }

        const reqPrizeId = typeof (req.body as { prizeId?: string }).prizeId === 'string'
          ? (req.body as { prizeId?: string }).prizeId
          : undefined;
        const reqLabel = typeof req.body.label === 'string' ? req.body.label.trim() : '';
        const matchedPrize =
          (reqPrizeId && SERVER_WHEEL_PRIZES.find((p) => p.id === reqPrizeId)) ||
          (reqLabel && SERVER_WHEEL_PRIZES.find((p) => p.label === reqLabel)) ||
          SERVER_WHEEL_PRIZES.find((p) => p.type === asset && p.value === Number(amount));
        const prize =
          matchedPrize ||
          SERVER_WHEEL_PRIZES[crypto.randomInt(0, SERVER_WHEEL_PRIZES.length)];

        if (prize.type === 'COINS' || prize.type === 'USDT') {
          appendDoubleEntryTx({
            type: 'WHEEL_SPIN',
            titleFa: `جایزه گردونه شانس: ${prize.label}`,
            asset: prize.type,
            amount: prize.value,
            fromAccount: 'TREASURY',
            toAccount: account.userId,
          });
        } else if (prize.type === 'VIP_3D') {
          const baseStart = Math.max(Date.now(), account.vipExpiresAt || 0);
          account.isVip = true;
          account.vipExpiresAt = baseStart + prize.value * 86400_000;
          saveDb(db);
        } else if (prize.type === 'SKIN_7D') {
          const baseStart = Math.max(Date.now(), account.trialSkinExpiresAt || 0);
          account.trialSkinExpiresAt = baseStart + prize.value * 86400_000;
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
          transactions: getUserTransactionsView(account.userId),
        });
        return;
      }

      res.status(400).json({ error: 'نوع پاداش نامعتبر است.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ثبت پاداش' });
    }
  });

  // 8b. Pricing Rate Endpoint (ready to swap with live external USD/Toman API)
  app.get('/api/pricing/rate', (_req: Request, res: Response) => {
    res.json({
      coinsPerUsdt: COINS_PER_USDT,
      tomanPerUsdt: TOMAN_PER_USDT,
      tomanPerCoin: TOMAN_PER_USDT / COINS_PER_USDT,
      updatedAt: Date.now(),
      source: process.env.PRICE_API_URL ? 'LIVE_API' : 'FIXED_CONFIG',
    });
  });

  // 8c. Ad Watch Reward & Availability Check
  app.post('/api/ads/reward', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const { purpose = 'COINS' } = req.body as { purpose?: 'COINS' | 'WHEEL_RESPIN' };
    const today = new Date().toISOString().slice(0, 10);
    const rec = db.adWatchesByUser[account.userId];
    const usedToday = rec && rec.date === today ? rec.count : 0;

    if (usedToday >= AD_DAILY_LIMIT) {
      res.json({
        available: false,
        remainingToday: 0,
        message: 'تبلیغی فعلاً برای دیدن وجود ندارد. لطفاً بعداً امتحان کنید یا از مارکت سکه بخرید.',
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
      return;
    }

    db.adWatchesByUser[account.userId] = { date: today, count: usedToday + 1 };

    if (purpose === 'WHEEL_RESPIN') {
      db.adRespinCredits[account.userId] = (db.adRespinCredits[account.userId] || 0) + 1;
      saveDb(db);
    } else if (purpose === 'COINS') {
      appendDoubleEntryTx({
        type: 'AD_REWARD',
        titleFa: `پاداش تماشای تبلیغ (${AD_REWARD_COINS} سکه)`,
        asset: 'COINS',
        amount: AD_REWARD_COINS,
        fromAccount: 'TREASURY',
        toAccount: account.userId,
      });
    } else {
      saveDb(db);
    }

    res.json({
      available: true,
      remainingToday: Math.max(0, AD_DAILY_LIMIT - (usedToday + 1)),
      awardedCoins: purpose === 'COINS' ? AD_REWARD_COINS : 0,
      coins: account.coins,
      usdt: account.usdt,
      transactions: getUserTransactionsView(account.userId),
    });
  });

  // 8d. P2P User Order Book (Buy/Sell coins & USDT at custom/discounted prices)
  app.get('/api/p2p/orders', (_req: Request, res: Response) => {
    const openOrders = db.p2pOrders
      .filter((o) => o.status === 'OPEN')
      .sort((a, b) => a.pricePerUnitToman - b.pricePerUnitToman);
    res.json({
      orders: openOrders,
      referenceRate: {
        coinsPerUsdt: COINS_PER_USDT,
        tomanPerUsdt: TOMAN_PER_USDT,
        tomanPerCoin: TOMAN_PER_USDT / COINS_PER_USDT,
      },
    });
  });

  app.post('/api/p2p/orders', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const { side = 'SELL', asset = 'COINS', amount, pricePerUnitToman, note } = req.body as {
        side?: 'SELL' | 'BUY';
        asset?: AssetSymbol;
        amount?: number;
        pricePerUnitToman?: number;
        note?: string;
      };
      const cleanAmount = Number(amount);
      const cleanUnitPrice = Number(pricePerUnitToman);
      if (asset !== 'COINS' && asset !== 'USDT') {
        res.status(400).json({ error: 'نوع دارایی نامعتبر است.' });
        return;
      }
      if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
        res.status(400).json({ error: 'مقدار سفارش نامعتبر است.' });
        return;
      }
      if (!Number.isFinite(cleanUnitPrice) || cleanUnitPrice <= 0) {
        res.status(400).json({ error: 'قیمت هر واحد نامعتبر است.' });
        return;
      }
      const normalizedAmount =
        asset === 'USDT' ? Math.round(cleanAmount * 100) / 100 : Math.round(cleanAmount);
      const normalizedSide = side === 'BUY' ? 'BUY' : 'SELL';

      if (normalizedSide === 'SELL') {
        appendDoubleEntryTx({
          type: 'P2P_TRADE',
          titleFa: `قفل امانت آگهی فروش P2P (${normalizedAmount} ${asset === 'COINS' ? 'سکه' : 'توکر'})`,
          asset,
          amount: normalizedAmount,
          fromAccount: account.userId,
          toAccount: 'P2P_ESCROW',
          note: 'انتقال موقت به صندوق امانت تا انجام معامله یا لغو',
        });
      }

      const refPrice = asset === 'COINS' ? TOMAN_PER_USDT / COINS_PER_USDT : TOMAN_PER_USDT;
      const discountPercent = Math.round(((refPrice - cleanUnitPrice) / refPrice) * 100);
      const order: ServerP2POrder = {
        id: `p2p_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        sellerUserId: account.userId,
        sellerHandle: account.handle,
        sellerName: account.displayName,
        side: normalizedSide,
        asset,
        amount: normalizedAmount,
        pricePerUnitToman: Math.round(cleanUnitPrice),
        totalPriceToman: Math.round(normalizedAmount * cleanUnitPrice),
        discountPercent,
        note: note?.trim() ? note.trim().slice(0, 120) : undefined,
        escrowed: normalizedSide === 'SELL',
        status: 'OPEN',
        createdAt: Date.now(),
      };
      db.p2pOrders.unshift(order);
      saveDb(db);
      res.json({
        order,
        orders: db.p2pOrders.filter((o) => o.status === 'OPEN'),
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ثبت سفارش' });
    }
  });

  app.post('/api/p2p/orders/:id/accept', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const buyer = req.authAccount!;
      const order = db.p2pOrders.find((o) => o.id === req.params.id && o.status === 'OPEN');
      if (!order) {
        res.status(404).json({ error: 'این سفارش دیگر فعال نیست.' });
        return;
      }
      if (order.sellerUserId === buyer.userId) {
        res.status(400).json({ error: 'امکان خرید سفارش خودتان وجود ندارد.' });
        return;
      }

      if (order.side === 'SELL') {
        const fromAcc = order.escrowed
          ? 'P2P_ESCROW'
          : db.accounts[order.sellerUserId]
          ? order.sellerUserId
          : 'MARKET_VAULT';
        appendDoubleEntryTx({
          type: 'P2P_TRADE',
          titleFa: `خرید P2P از ${order.sellerName} (${order.amount} ${order.asset === 'COINS' ? 'سکه' : 'توکر'})`,
          asset: order.asset,
          amount: order.amount,
          fromAccount: fromAcc,
          toAccount: buyer.userId,
          note: `${order.totalPriceToman.toLocaleString('fa-IR')} تومان`,
        });
      } else {
        const toAcc = db.accounts[order.sellerUserId] ? order.sellerUserId : 'MARKET_VAULT';
        appendDoubleEntryTx({
          type: 'P2P_TRADE',
          titleFa: `فروش P2P به ${order.sellerName} (${order.amount} ${order.asset === 'COINS' ? 'سکه' : 'توکر'})`,
          asset: order.asset,
          amount: order.amount,
          fromAccount: buyer.userId,
          toAccount: toAcc,
          note: `${order.totalPriceToman.toLocaleString('fa-IR')} تومان`,
        });
      }

      order.status = 'COMPLETED';
      saveDb(db);

      res.json({
        coins: buyer.coins,
        usdt: buyer.usdt,
        orders: db.p2pOrders.filter((o) => o.status === 'OPEN'),
        transactions: getUserTransactionsView(buyer.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در انجام معامله' });
    }
  });

  app.post('/api/p2p/orders/:id/cancel', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const order = db.p2pOrders.find((o) => o.id === req.params.id && o.status === 'OPEN');
    if (!order) {
      res.status(404).json({ error: 'سفارش یافت نشد.' });
      return;
    }
    if (order.sellerUserId !== account.userId) {
      res.status(403).json({ error: 'فقط سازنده سفارش می‌تواند آن را لغو کند.' });
      return;
    }
    if (order.side === 'SELL' && order.escrowed) {
      appendDoubleEntryTx({
        type: 'P2P_TRADE',
        titleFa: `آزادسازی امانت لغو آگهی P2P (${order.amount} ${order.asset === 'COINS' ? 'سکه' : 'توکر'})`,
        asset: order.asset,
        amount: order.amount,
        fromAccount: 'P2P_ESCROW',
        toAccount: account.userId,
      });
    }
    order.status = 'CANCELLED';
    saveDb(db);
    res.json({
      orders: db.p2pOrders.filter((o) => o.status === 'OPEN'),
      coins: account.coins,
      usdt: account.usdt,
      transactions: getUserTransactionsView(account.userId),
    });
  });

  // 9. Match Escrow Entry & Settlement (USDT zero-fee 4x, COINS 3.6x)
  app.post('/api/matches/escrow-enter', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const { tableTitle, entryFee, currency = 'COINS' } = req.body as {
        tableTitle?: string;
        entryFee?: number;
        currency?: AssetSymbol;
      };
      if (currency !== 'COINS' && currency !== 'USDT') {
        res.status(400).json({ error: 'ارز ورودی نامعتبر است.' });
        return;
      }
      const fee = Number(entryFee);
      if (!Number.isFinite(fee) || fee <= 0) {
        res.json({ coins: account.coins, usdt: account.usdt });
        return;
      }

      const escrowId = `esc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      appendDoubleEntryTx({
        type: 'MATCH_ENTRY_FEE',
        titleFa: `ورودی میز ${tableTitle || 'شلم'}`,
        asset: currency,
        amount: fee,
        fromAccount: account.userId,
        toAccount: 'MATCH_ESCROW',
        note: 'انتقال به صندوق امانت میز',
      });

      const list = db.activeEscrowsByUser[account.userId] || [];
      list.push({
        id: escrowId,
        currency,
        entryFee: fee,
        tableTitle: (tableTitle || 'میز بازی').slice(0, 48),
        createdAt: Date.now(),
      });
      db.activeEscrowsByUser[account.userId] = list.slice(-10);
      saveDb(db);

      res.json({
        escrowId,
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'موجودی برای ورود به میز کافی نیست.' });
    }
  });

  app.post('/api/matches/settle', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const {
        tableId,
        tableTitle,
        won,
        wasShelem,
        payoutAmount,
        currency = 'COINS',
        myScore,
        opponentScore,
        isDefaultTable = false,
      } = req.body as {
        tableId?: string;
        tableTitle?: string;
        won?: boolean;
        wasShelem?: boolean;
        payoutAmount?: number;
        currency?: AssetSymbol;
        myScore?: number;
        opponentScore?: number;
        isDefaultTable?: boolean;
      };
      if (currency !== 'COINS' && currency !== 'USDT') {
        res.status(400).json({ error: 'ارز تسویه نامعتبر است.' });
        return;
      }

      const escrows = db.activeEscrowsByUser[account.userId] || [];
      const matchIdx = escrows.findIndex((e) => e.currency === currency);
      if (matchIdx === -1) {
        if (won && Number(payoutAmount) > 0) {
          res.status(400).json({ error: 'سند ورود (Escrow) فعالی برای تسویه جایزه یافت نشد.' });
          return;
        }
      } else {
        const [consumed] = escrows.splice(matchIdx, 1);
        db.activeEscrowsByUser[account.userId] = escrows;

        if (won) {
          // Unified commission: 10% standard fee (3.6x team prize), 1% fee for active VIP (3.96x)
          const vipActive = isAccountVipActive(account);
          const feeMultiplier = vipActive ? 3.96 : 3.6;
          const maxPayout =
            currency === 'USDT'
              ? Math.round(consumed.entryFee * feeMultiplier * 1000) / 1000
              : Math.round(consumed.entryFee * feeMultiplier * 100) / 100;
          const requested = Number(payoutAmount);
          const safePayout =
            Number.isFinite(requested) && requested > 0
              ? Math.min(requested, maxPayout)
              : maxPayout;

          if (safePayout > 0) {
            appendDoubleEntryTx({
              type: 'MATCH_WIN',
              titleFa: wasShelem
                ? `جایزه شلم طلایی در ${tableTitle || consumed.tableTitle}`
                : `جایزه برد در ${tableTitle || consumed.tableTitle}`,
              asset: currency,
              amount: safePayout,
              fromAccount: 'MATCH_ESCROW',
              toAccount: account.userId,
              note: `نتیجه دست: ${myScore ?? 0} به ${opponentScore ?? 0}`,
            });
          }
        }
      }

      // Award XP & league points STRICTLY for official default tables (0 for private/public custom tables)
      const progression = applyServerMatchProgress(
        account,
        isDefaultTable && tableId ? tableId : undefined,
        Boolean(won)
      );

      const today = new Date().toISOString().slice(0, 10);
      const streak = db.dailyStreakByUser[account.userId] || {
        day: 0,
        claimedDays: [],
        lastClaimDate: null,
        lastPlayedDate: null,
      };
      streak.lastPlayedDate = today;
      db.dailyStreakByUser[account.userId] = streak;
      saveDb(db);

      res.json({
        coins: account.coins,
        usdt: account.usdt,
        progression,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در تسویه دست' });
    }
  });

  // 9b. Two-stage referral flow (50 coins on install/signup + 100 coins on Level 1; 1000 bonus at 25 verified)
  app.post('/api/referrals/stage', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      ensureAccountProgressDefaults(account);
      const { stage = 'INSTALL' } = req.body as { stage?: 'INSTALL' | 'VERIFY_LEVEL_1' };
      const today = new Date().toISOString().slice(0, 10);
      const refRec = db.dailyReferralByUser[account.userId];
      const usedToday = refRec && refRec.date === today ? refRec.count : 0;

      if (stage === 'INSTALL') {
        if (usedToday >= REFERRAL_DAILY_LIMIT) {
          res.status(429).json({ error: 'سقف روزانه ثبت دعوت جدید تکمیل شده است.' });
          return;
        }
        db.dailyReferralByUser[account.userId] = { date: today, count: usedToday + 1 };
        account.pendingReferrals! += 1;
        appendDoubleEntryTx({
          type: 'REFERRAL_BONUS',
          titleFa: `پاداش نصب و ثبت‌نام دوست (${REFERRAL_INSTALL_COINS} سکه)`,
          asset: 'COINS',
          amount: REFERRAL_INSTALL_COINS,
          fromAccount: 'TREASURY',
          toAccount: account.userId,
        });
        saveDb(db);
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins: REFERRAL_INSTALL_COINS,
          progression: serializeAccountProgress(account),
          transactions: getUserTransactionsView(account.userId),
        });
        return;
      }

      if (stage === 'VERIFY_LEVEL_1') {
        if (account.pendingReferrals! <= 0) {
          res.status(400).json({ error: 'دعوت در انتظار تایید سطح ۱ وجود ندارد.' });
          return;
        }
        account.pendingReferrals! -= 1;
        account.verifiedReferrals! += 1;
        appendDoubleEntryTx({
          type: 'REFERRAL_BONUS',
          titleFa: `تایید دعوت دوست پس از سطح ۱ (${REFERRAL_VERIFIED_REMAINING_COINS} سکه)`,
          asset: 'COINS',
          amount: REFERRAL_VERIFIED_REMAINING_COINS,
          fromAccount: 'TREASURY',
          toAccount: account.userId,
        });
        let bonusUnlocked = false;
        if (account.verifiedReferrals! >= REFERRAL_LOYAL_FRIEND_TARGET) {
          bonusUnlocked = unlockHonorIfEligible(
            account,
            'loyal_friend',
            REFERRAL_LOYAL_FRIEND_BONUS_COINS
          );
        }
        saveDb(db);
        res.json({
          coins: account.coins,
          usdt: account.usdt,
          awardedCoins:
            REFERRAL_VERIFIED_REMAINING_COINS +
            (bonusUnlocked ? REFERRAL_LOYAL_FRIEND_BONUS_COINS : 0),
          loyalFriendUnlocked: bonusUnlocked,
          progression: serializeAccountProgress(account),
          transactions: getUserTransactionsView(account.userId),
        });
        return;
      }

      res.status(400).json({ error: 'مرحله دعوت نامعتبر است.' });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در پردازش دعوت' });
    }
  });

  // 10. Server-Driven UI (SDUI) Leagues Fragment Config (updatable without native Android/iOS releases)
  app.get('/api/leagues/config', (req: Request, res: Response) => {
    const rawPeriod = String(req.query.period || 'weekly');
    const period: 'weekly' | 'monthly' | 'seasonal' =
      rawPeriod === 'monthly' || rawPeriod === 'seasonal' ? rawPeriod : 'weekly';

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const session = token && db.sessions[token] && db.sessions[token].expiresAt > Date.now()
      ? db.sessions[token]
      : null;
    const authAccount = session ? db.accounts[session.userId] : undefined;
    if (authAccount) ensureAccountProgressDefaults(authAccount);

    const prizeMap = { weekly: 50, monthly: 100, seasonal: 200 };
    const titleMap = {
      weekly: 'لیگ هفتگی توکر',
      monthly: 'لیگ ماهانه توکر',
      seasonal: 'لیگ فصلی توکر',
    };
    const subtitleMap = {
      weekly: 'بر اساس امتیاز برد و باخت در میزهای رسمی طول هفته',
      monthly: 'بر اساس مجموع امتیاز رسمی در طول ماه جاری',
      seasonal: 'رقابت بزرگ فصل با جایزه اصلی ۲۰۰ توکر',
    };
    const secondsMap = {
      weekly: 3 * 86400 + 14 * 3600 + 27 * 60 + 45,
      monthly: 18 * 86400 + 6 * 3600 + 12 * 60,
      seasonal: 64 * 86400 + 11 * 3600 + 5 * 60,
    };
    const seasonIdMap = {
      weekly: 'winter_1405_weekly',
      monthly: 'winter_1405_monthly',
      seasonal: 'winter_1405_seasonal',
    };
    const userPoints = authAccount?.leaguePoints?.[period] ?? 0;
    const userWins = authAccount?.defaultWins ?? 0;
    const userLosses = authAccount?.defaultLosses ?? 0;
    const realAccounts = Object.values(db.accounts);
    const currentInstalls = Math.max(LEAGUE_CURRENT_INSTALLS, realAccounts.length);

    const baseRows = realAccounts
      .map((acc) => {
        ensureAccountProgressDefaults(acc);
        const pts = acc.leaguePoints?.[period] ?? 0;
        const wins = acc.defaultWins ?? 0;
        const losses = acc.defaultLosses ?? 0;
        const isMe = Boolean(authAccount && acc.userId === authAccount.userId);
        return {
          name: isMe ? `${acc.displayName} (شما)` : acc.displayName,
          handle: acc.handle,
          points: pts,
          shelems: 0,
          winRate: wins + losses > 0 ? Math.round((wins / (wins + losses)) * 100) : 0,
          prizeUsdt: 0,
          isVip: acc.isVip,
          isMe,
        };
      })
      .sort((a, b) => b.points - a.points)
      .slice(0, 50)
      .map((row, idx) => ({
        rank: idx + 1,
        ...row,
        prizeUsdt:
          idx === 0
            ? prizeMap[period]
            : idx === 1
            ? Math.round(prizeMap[period] * 0.5)
            : idx === 2
            ? Math.round(prizeMap[period] * 0.3)
            : 0,
      }));

    const myRank = baseRows.find((r) => r.isMe)?.rank ?? 0;

    res.json({
      schemaVersion: '1.0.0',
      updatedAt: Date.now(),
      period,
      seasonId: seasonIdMap[period],
      title: titleMap[period],
      subtitle: subtitleMap[period],
      prizeUsdt: prizeMap[period],
      secondsLeft: secondsMap[period],
      theme: {
        accentColor: period === 'seasonal' ? '#2dd4bf' : period === 'monthly' ? '#fbbf24' : '#f5d87d',
        highlightColor: '#145340',
        badgeBg: 'rgba(212, 175, 55, 0.16)',
      },
      announcement: {
        visible: true,
        title: 'اطلاعیه شروع لیگ‌های واقعی جایزه‌دار',
        body: 'پس از رسیدن به ۱۰,۰۰۰ نصب بازی، لیگ‌های واقعی جایزه‌دار (۵۰، ۱۰۰ و ۲۰۰ توکر) شروع می‌شوند. هم‌اکنون با بازی در میزهای رسمی و افزایش امتیاز خود می‌توانید شانس‌تان را برای بردن در لیگ‌ها بالا ببرید.',
      },
      milestone: {
        visible: true,
        label: 'پیشرفت تا شروع جوایز نقدی لیگ',
        currentInstalls,
        targetInstalls: LEAGUE_INSTALL_TARGET,
      },
      tabs: [
        { id: 'weekly', label: 'هفتگی', prizeUsdt: 50 },
        { id: 'monthly', label: 'ماهانه', prizeUsdt: 100 },
        { id: 'seasonal', label: 'فصلی', prizeUsdt: 200 },
      ],
      sections: [
        { id: 'announcement', visible: true, order: 1 },
        { id: 'milestone', visible: true, order: 2 },
        { id: 'hero_prize', visible: true, order: 3 },
        { id: 'my_status', visible: true, order: 4 },
        { id: 'tiers', visible: true, order: 5 },
        { id: 'leaderboard', visible: true, order: 6 },
      ],
      tiers: [
        { name: 'تازه‌کار', img: '/assets/league-rookie-cut.webp', range: '۰ - ۱۰۰ امتیاز' },
        { name: 'نقره‌ای', img: '/assets/league-silver-cut.webp', range: '۱۰۰ - ۳۰۰ امتیاز' },
        { name: 'طلایی', img: '/assets/league-gold-cut.webp', range: '۳۰۰ - ۷۰۰ امتیاز' },
        { name: 'پلاتینیوم', img: '/assets/league-platinum-cut.webp', range: '+۷۰۰ امتیاز' },
        { name: 'افسانه‌ای', img: '/assets/league-legend-cut.webp', range: '+۱,۵۰۰ امتیاز' },
      ],
      myStats: {
        rank: myRank,
        points: userPoints,
        defaultWins: userWins,
        defaultLosses: userLosses,
      },
      leaderboard: baseRows,
    });
  });

  // 10a. Server-Driven UI (SDUI) Market Fragment Config (updatable without native Android/iOS releases)
  app.get('/api/market/config', (_req: Request, res: Response) => {
    res.json({
      schemaVersion: '1.0.0',
      updatedAt: Date.now(),
      title: 'مارکت و خرید سکه / توکر',
      subtitle: `هر ${COINS_PER_USDT.toLocaleString('en-US')} سکه = ۱ توکر = ${TOMAN_PER_USDT.toLocaleString('en-US')} تومان`,
      defaultTab: 'store',
      adRewardCoins: AD_REWARD_COINS,
      theme: {
        accentColor: '#f5d87d',
        highlightBg: 'rgba(20, 83, 64, 0.92)',
        bannerBorder: 'rgba(212, 175, 55, 0.45)',
      },
      tabs: {
        storeLabel: 'فروشگاه رسمی بازی',
        p2pLabel: 'بازار کاربران (P2P)',
        p2pEnabled: true,
      },
      banner: {
        visible: true,
        badge: 'پیشنهاد ویژه',
        title: 'شارژ مستقیم با درگاه شتاب یا توکر بدون کارمزد',
        subtitle: 'بسته‌های سکه و آیتم‌های عینک زنده از سرور مدیریت و به‌روزرسانی می‌شوند.',
        ctaLabel: 'شارژ ریالی شتاب',
        ctaAction: 'FIAT',
      },
      sections: [
        { id: 'banner', visible: true, order: 1 },
        {
          id: 'vip_packs',
          visible: true,
          order: 2,
          title: 'بسته‌های عضویت VIP (کارمزد ۱٪ میزها)',
        },
        {
          id: 'coin_packs',
          visible: true,
          order: 3,
          title: 'خرید سکه و توکر (نرخ رسمی)',
        },
        {
          id: 'ar_preview',
          visible: true,
          order: 4,
          title: 'تست زنده عینک روی دوربین',
        },
        {
          id: 'eyewear',
          visible: true,
          order: 5,
          title: 'عینک‌های زنده دوربین',
        },
        {
          id: 'card_backs',
          visible: true,
          order: 6,
          title: 'طرح‌های پشت ورق شلم',
        },
      ],
      vipPacks: Object.values(VIP_PACK_CATALOG),
      coinPacks: [
        { id: 'pack_sm', title: 'کیسه ۵۰۰ سکه', coins: 500, usdtCost: 0.5 },
        {
          id: 'pack_md',
          title: 'صندوق ۱,۰۰۰ سکه (۱ دلار)',
          coins: 1000,
          usdtCost: 1,
          badge: 'محبوب',
          highlight: true,
        },
        { id: 'pack_lg', title: 'خزانه ۲,۵۰۰ سکه', coins: 2500, usdtCost: 2.5 },
        { id: 'pack_xl', title: 'گنجینه ۵,۰۰۰ سکه', coins: 5000, usdtCost: 5, badge: 'VIP' },
      ],
      skins: [
        {
          id: 'none',
          name: 'بدون عینک',
          description: 'نمایش تصویر خام و طبیعی دوربین شما',
          priceCoins: 0,
          vipOnly: false,
        },
        {
          id: 'gold_shades',
          name: 'عینک طلایی شاه',
          description: 'فریم طلایی کلاسیک هماهنگ با حرکت سر و چشم',
          priceCoins: 0,
          vipOnly: false,
        },
        {
          id: 'thug_glasses',
          name: 'عینک پیکسلی مشکی',
          description: 'استایل باحال و پیکسلی برای میزهای رقابتی',
          priceCoins: 0,
          vipOnly: false,
        },
        {
          id: 'heart_glasses',
          name: 'عینک قلبی قرمز',
          description: 'عینک شیک و فانتزی ویژه چت تصویری',
          priceCoins: 0,
          vipOnly: false,
        },
        {
          id: 'cyber_visor',
          name: 'ویزور نئونی آینده',
          description: 'عینک فیروزه‌ای درخشان با افکت لیزری زنده',
          priceCoins: 250,
          vipOnly: true,
          badge: 'جدید',
        },
      ],
    });
  });

  // 10b. League Seasonal Reward Claim (Server-capped payout)
  app.post('/api/leagues/claim-reward', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const { seasonId = 'winter_1405', prizeUsdt = 50, bonusCoins = 1000 } = req.body as {
        seasonId?: string;
        prizeUsdt?: number;
        bonusCoins?: number;
      };

      if (!SEASON_ID_REGEX.test(seasonId)) {
        res.status(400).json({ error: 'شناسه فصل لیگ نامعتبر است.' });
        return;
      }
      if (db.claimedLeagueByUser[account.userId] === seasonId) {
        res.status(409).json({ error: 'پاداش این دوره لیگ قبلاً به کیف پول شما واریز شده است.' });
        return;
      }

      const safeUsdt = Math.max(0, Math.min(MAX_LEAGUE_USDT, Number(prizeUsdt) || 0));
      const safeCoins = Math.max(0, Math.min(MAX_LEAGUE_COINS, Math.round(Number(bonusCoins) || 0)));

      db.claimedLeagueByUser[account.userId] = seasonId;

      if (safeUsdt > 0) {
        appendDoubleEntryTx({
          type: 'LEAGUE_PRIZE',
          titleFa: 'پاداش توکری رتبه‌بندی لیگ قهرمانان',
          asset: 'USDT',
          amount: safeUsdt,
          fromAccount: 'LEAGUE_POOL',
          toAccount: account.userId,
          note: `فصل ${seasonId}`,
        });
      }
      if (safeCoins > 0) {
        appendDoubleEntryTx({
          type: 'LEAGUE_PRIZE',
          titleFa: 'سکه افتخار پایان هفته لیگ',
          asset: 'COINS',
          amount: safeCoins,
          fromAccount: 'LEAGUE_POOL',
          toAccount: account.userId,
          note: `فصل ${seasonId}`,
        });
      }

      res.json({
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در دریافت جایزه لیگ' });
    }
  });

  // 11. Phone Contact Matching against registered server accounts
  app.post('/api/contacts/match', requireAuth, (req: AuthedRequest, res: Response) => {
    const { contacts } = req.body as { contacts?: Array<{ id?: string; name?: string; phone?: string }> };
    if (!Array.isArray(contacts)) {
      res.status(400).json({ error: 'لیست مخاطبین نامعتبر است.' });
      return;
    }

    const accountsList = Object.values(db.accounts);
    const myAccount = req.authAccount!;
    const foundIds = new Set(myAccount.contactUserIds || []);
    const matched = contacts.map((c, idx) => {
      const cleanPhone = normalizePhone(c.phone || '');
      const registered = accountsList.find((acc) => acc.phone && normalizePhone(acc.phone) === cleanPhone);
      if (registered && registered.userId !== myAccount.userId) {
        foundIds.add(registered.userId);
      }
      return {
        id: c.id || `cnt_${idx}_${Date.now()}`,
        name: c.name || (registered ? registered.displayName : 'مخاطب'),
        phone: c.phone || cleanPhone,
        isRegistered: Boolean(registered),
        userHandle: registered?.handle,
        userLevel: registered ? (registered.isVip ? 26 : 16) : undefined,
      };
    });

    // Remember the matched accounts so the invite privacy rule "CONTACTS" can use them.
    myAccount.contactUserIds = Array.from(foundIds).slice(-500);
    saveDb(db);

    res.json({ contacts: matched });
  });

  // 12. Server-Only Pro Bot Engine Endpoints (Algorithm never exposed to client bundle)
  app.post('/api/bot/bid', (req: Request, res: Response) => {
    try {
      const { hand, jokerMode = true, context } = req.body as {
        hand?: BotCard[];
        jokerMode?: boolean;
        context?: { seat?: number; bidderSeat?: number | null; passedSeats?: number[]; currentBid?: number };
      };
      if (!Array.isArray(hand) || hand.length === 0 || hand.length > 18) {
        res.status(400).json({ error: 'آرایه کارت‌های دست معتبر نیست.' });
        return;
      }
      const decision = evaluateProHandStrength(hand, Boolean(jokerMode), context);
      res.json(decision);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در محاسبه مزایده' });
    }
  });

  app.post('/api/bot/kitty-discard', (req: Request, res: Response) => {
    try {
      const { mergedHand, jokerMode = true } = req.body as {
        mergedHand?: BotCard[];
        jokerMode?: boolean;
      };
      if (!Array.isArray(mergedHand) || mergedHand.length < 16 || mergedHand.length > 18) {
        res.status(400).json({ error: 'تعداد برگ‌های زمین و دست معتبر نیست.' });
        return;
      }
      const result = chooseProBotKittyDiscards(mergedHand, Boolean(jokerMode));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در انتخاب کارت زمین' });
    }
  });

  app.post('/api/bot/play-card', (req: Request, res: Response) => {
    try {
      const { hand, trick, trumpSuit, seat, jokerMode = true, context } = req.body as {
        hand?: BotCard[];
        trick?: { seat: number; card: BotCard }[];
        trumpSuit?: BotSuit | null;
        seat?: number;
        jokerMode?: boolean;
        context?: BotPlayContext;
      };
      if (!Array.isArray(hand) || hand.length === 0 || !Array.isArray(trick) || typeof seat !== 'number') {
        res.status(400).json({ error: 'ورودی تصمیم‌گیری ربات نامعتبر است.' });
        return;
      }
      const card = chooseProAiCard(hand, trick, trumpSuit ?? null, seat, Boolean(jokerMode), context);
      res.json({ card });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در انتخاب برگ ربات' });
    }
  });

  app.post('/api/bot/hokm-trump', (req: Request, res: Response) => {
    try {
      const { initial5 } = req.body as { initial5?: GameCard[] };
      if (!Array.isArray(initial5) || initial5.length < 1 || initial5.length > 13) {
        res.status(400).json({ error: 'آرایه ۵ برگ ابتدایی برای انتخاب حکم معتبر نیست.' });
        return;
      }
      const trumpSuit = chooseHokmTrump(initial5);
      res.json({ trumpSuit });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در انتخاب حکم ربات' });
    }
  });

  app.post('/api/bot/hokm-play', (req: Request, res: Response) => {
    try {
      const { hand, trick, trumpSuit, seat, context } = req.body as {
        hand?: GameCard[];
        trick?: Array<{ seat: number; card: GameCard }>;
        trumpSuit?: HokmBaseSuit;
        seat?: number;
        context?: HokmBotContext;
      };
      if (
        !Array.isArray(hand) ||
        hand.length === 0 ||
        !Array.isArray(trick) ||
        !isHokmBaseSuit(trumpSuit) ||
        typeof seat !== 'number'
      ) {
        res.status(400).json({ error: 'ورودی تصمیم‌گیری ربات حکم نامعتبر است.' });
        return;
      }
      const card = chooseHokmAiCard(hand, trick, trumpSuit, seat, context);
      res.json({ card });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در انتخاب برگ ربات حکم' });
    }
  });

  // 13. Custom Room Creation & Public Tables Listing (scrypt password hashing + Anti-Cheat 1 USDT Fee)
  app.get('/api/tables/public', (_req: Request, res: Response) => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const publicTables = Object.values(db.tables)
      .filter((t) => Boolean(t.isPublic))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30)
      .map(sanitizeTableForClient);
    res.json({ tables: publicTables });
  });

  app.post('/api/tables/create', requireAuth, financeRateLimit, (req: AuthedRequest, res: Response) => {
    try {
      const account = req.authAccount!;
      const {
        title,
        gameType = 'shelem',
        targetRounds = HOKM_TARGET_ROUNDS,
        mediaMode = 'OPTIONAL',
        jokerMode = true,
        targetScore = 500,
        currencyMode = 'COINS',
        entryCoins = 50,
        entryUsdt = 1,
        antiCheat = false,
        isPublic = false,
        password,
      } = req.body as {
        title?: string;
        gameType?: 'shelem' | 'hokm';
        targetRounds?: number;
        mediaMode?: MediaMode;
        jokerMode?: boolean;
        targetScore?: number;
        currencyMode?: CurrencyMode;
        entryCoins?: number;
        entryUsdt?: number;
        antiCheat?: boolean;
        isPublic?: boolean;
        password?: string;
      };

      const cleanGameType: 'shelem' | 'hokm' = gameType === 'hokm' ? 'hokm' : 'shelem';
      const cleanIsPublic = Boolean(isPublic);
      const defaultName =
        cleanGameType === 'hokm'
          ? cleanIsPublic
            ? 'میز عمومی حکم'
            : 'میز خصوصی حکم'
          : cleanIsPublic
          ? 'میز عمومی شاه'
          : 'میز خصوصی شاه';
      const cleanTitle = (title || defaultName).trim().slice(0, 48);
      const validTarget =
        cleanGameType === 'hokm'
          ? HOKM_TARGET_ROUNDS
          : Math.max(165, Math.min(2000, Math.round(Number(targetScore) || 500)));
      const cleanTargetRounds =
        cleanGameType === 'hokm'
          ? Math.max(1, Math.min(7, Math.round(Number(targetRounds) || HOKM_TARGET_ROUNDS)))
          : undefined;
      const cleanCoins = Math.max(0, Math.round(Number(entryCoins) || 0));
      const cleanUsdt = Math.max(0, Math.round((Number(entryUsdt) || 0) * 100) / 100);
      const useAntiCheat = Boolean(antiCheat);
      const ANTI_CHEAT_FEE = 1;

      if (currencyMode === 'COINS' && cleanCoins <= 0) {
        res.status(400).json({ error: 'مبلغ ورودی سکه باید بیشتر از صفر باشد.' });
        return;
      }
      if (currencyMode === 'USDT' && cleanUsdt <= 0) {
        res.status(400).json({ error: 'مبلغ ورودی توکر باید بیشتر از صفر باشد.' });
        return;
      }
      if (currencyMode === 'EITHER' && (cleanCoins <= 0 || cleanUsdt <= 0)) {
        res.status(400).json({ error: 'در حالت معادل هر دو مبلغ سکه و توکر باید بیشتر از صفر باشد.' });
        return;
      }

      if (useAntiCheat) {
        if (account.usdt < ANTI_CHEAT_FEE) {
          res.status(400).json({
            error: 'برای فعال‌سازی آنتی‌چیت و ذخیره فیلم بازی حداقل ۱ توکر موجودی لازم است.',
          });
          return;
        }
        appendDoubleEntryTx({
          type: 'ANTI_CHEAT_FEE',
          titleFa: `هزینه آنتی‌چیت و ضبط ویدیو میز ${cleanTitle}`,
          asset: 'USDT',
          amount: ANTI_CHEAT_FEE,
          fromAccount: account.userId,
          toAccount: 'SUPPORT_VAULT',
          note: 'ذخیره فیلم بازی + بررسی تقلب (۲۵٪ پشتیبانی / ۷۵٪ دو بازیکن سالم + بن متخلف)',
        });
      }

      let inviteCode = '';
      for (let i = 0; i < 8; i++) {
        const candidate = `SHLM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        if (!db.tables[candidate]) {
          inviteCode = candidate;
          break;
        }
      }
      if (!inviteCode) {
        inviteCode = `SHLM-${Date.now().toString().slice(-4)}`;
      }

      const rawPassword = !cleanIsPublic && password?.trim() ? password.trim().slice(0, 64) : '';
      const table: ServerTableRecord = {
        id: `tbl_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        inviteCode,
        hostUserId: account.userId,
        hostHandle: account.handle,
        title: cleanTitle,
        gameType: cleanGameType,
        targetRounds: cleanTargetRounds,
        mediaMode: mediaMode === 'REQUIRED' || mediaMode === 'OFF' ? mediaMode : 'OPTIONAL',
        jokerMode: cleanGameType === 'hokm' ? false : Boolean(jokerMode),
        targetScore: validTarget,
        currencyMode: currencyMode === 'USDT' || currencyMode === 'EITHER' ? currencyMode : 'COINS',
        entryCoins: cleanCoins,
        entryUsdt: cleanUsdt,
        antiCheat: useAntiCheat,
        antiCheatFeeUsdt: useAntiCheat ? ANTI_CHEAT_FEE : 0,
        isPublic: cleanIsPublic,
        passwordHash: rawPassword ? hashSecret(rawPassword) : undefined,
        createdAt: Date.now(),
      };

      db.tables[inviteCode] = table;
      saveDb(db);

      res.json({
        table: sanitizeTableForClient(table),
        coins: account.coins,
        usdt: account.usdt,
        transactions: getUserTransactionsView(account.userId),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'خطا در ایجاد میز' });
    }
  });

  app.post('/api/tables/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const { code, password } = req.body as { code?: string; password?: string };
    const cleanCode = (code || '').trim().toUpperCase();
    const table = db.tables[cleanCode];
    if (!table) {
      res.status(404).json({ error: 'میز با این کد دعوت در سرور یافت نشد.' });
      return;
    }
    const candidate = (password || '').trim();
    if (table.passwordHash) {
      if (!candidate || !verifySecret(candidate, table.passwordHash)) {
        res.status(403).json({ error: 'رمز عبور میز صحیح نیست.' });
        return;
      }
    } else if (table.password) {
      const a = Buffer.from(table.password);
      const b = Buffer.from(candidate);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'رمز عبور میز صحیح نیست.' });
        return;
      }
    }
    res.json({
      table: sanitizeTableForClient(table),
    });
  });

  // 14. Anti-Cheat Report Submission (Video audit + 25% Support / 75% Honest Players policy)
  app.post('/api/cheat-reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const {
      matchId,
      videoAuditId,
      tableName,
      suspectName,
      reason,
      antiCheatMatch = true,
    } = req.body as {
      matchId?: string;
      videoAuditId?: string;
      tableName?: string;
      suspectName?: string;
      reason?: string;
      antiCheatMatch?: boolean;
    };

    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 6) {
      res.status(400).json({ error: 'لطفاً شرح تخلف یا تبانی را با جزئیات بیشتر بنویسید.' });
      return;
    }

    const report: ServerCheatReport = {
      id: `REP-${Date.now().toString().slice(-6)}`,
      reporterUserId: account.userId,
      reporterHandle: account.handle,
      matchId: (matchId || 'live').trim(),
      videoAuditId: (videoAuditId || 'VID-LIVE-AUDIT').trim(),
      tableName: (tableName || 'میز شلم').trim(),
      suspectName: (suspectName || 'حریف سر میز').trim(),
      reason: cleanReason.slice(0, 500),
      antiCheatMatch: Boolean(antiCheatMatch),
      status: 'PENDING_SUPPORT_REVIEW',
      penaltyPolicy: 'در صورت احراز تقلب: بن حساب متقلب + ۲۵٪ پات پشتیبانی + ۷۵٪ پات بین دو بازیکن سالم',
      createdAt: Date.now(),
    };

    db.cheatReports.push(report);
    saveDb(db);

    res.json({
      report,
      message: 'گزارش تقلب و فیلم بازی برای تیم پشتیبانی ارسال شد.',
    });
  });

  // 15. User Privacy Settings & Live Friend Spectating
  app.post('/api/user/privacy', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const {
      allowFriendSpectate,
      privacyHidePhone,
      privacyHideEmail,
      privacyHideFullName,
      invitePolicy,
      inviteNotifyPolicy,
    } = req.body as {
      allowFriendSpectate?: boolean;
      privacyHidePhone?: boolean;
      privacyHideEmail?: boolean;
      privacyHideFullName?: boolean;
      invitePolicy?: string;
      inviteNotifyPolicy?: string;
    };
    if (typeof allowFriendSpectate === 'boolean') account.allowFriendSpectate = allowFriendSpectate;
    if (typeof privacyHidePhone === 'boolean') account.privacyHidePhone = privacyHidePhone;
    if (typeof privacyHideEmail === 'boolean') account.privacyHideEmail = privacyHideEmail;
    if (typeof privacyHideFullName === 'boolean') account.privacyHideFullName = privacyHideFullName;
    if (
      typeof invitePolicy === 'string' &&
      ['EVERYONE', 'CONTACTS', 'FRIENDS', 'NOBODY'].includes(invitePolicy)
    ) {
      account.invitePolicy = invitePolicy as ServerAccount['invitePolicy'];
    }
    if (
      typeof inviteNotifyPolicy === 'string' &&
      ['EVERYONE', 'CONTACTS', 'FRIENDS', 'NEVER'].includes(inviteNotifyPolicy)
    ) {
      account.inviteNotifyPolicy = inviteNotifyPolicy as ServerAccount['inviteNotifyPolicy'];
    }
    saveDb(db);
    res.json({
      allowFriendSpectate: account.allowFriendSpectate ?? true,
      privacyHidePhone: account.privacyHidePhone ?? true,
      privacyHideEmail: account.privacyHideEmail ?? true,
      privacyHideFullName: account.privacyHideFullName ?? true,
      invitePolicy: account.invitePolicy || 'EVERYONE',
      inviteNotifyPolicy: account.inviteNotifyPolicy || 'EVERYONE',
    });
  });

  // 15b. Real Server-Side Profile & Handle Persistence
  app.post('/api/user/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const { handle, displayName, bio, phone, avatarUrl } = (req.body || {}) as {
      handle?: string;
      displayName?: string;
      bio?: string;
      phone?: string;
      avatarUrl?: string;
    };

    if (typeof handle === 'string' && handle.trim()) {
      const clean = handle.trim();
      const nextHandle = clean.startsWith('@') ? clean : `@${clean}`;
      if (!HANDLE_REGEX.test(nextHandle)) {
        res.status(400).json({ error: 'شناسه کاربری باید ۵ تا ۲۴ کاراکتر انگلیسی، عدد یا _ باشد.' });
        return;
      }
      const nextKey = nextHandle.toLowerCase();
      const prevKey = account.handle.toLowerCase();
      const existingOwnerId = db.handleIndex[nextKey];
      if (existingOwnerId && existingOwnerId !== account.userId) {
        res.status(409).json({ error: 'این شناسه کاربری (@handle) قبلاً توسط بازیکن دیگری ثبت شده است.' });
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

    if (typeof displayName === 'string' && displayName.trim()) {
      account.displayName = displayName.trim().slice(0, 40);
    }

    if (typeof bio === 'string') {
      account.bio = bio.trim().slice(0, 160);
    }

    if (typeof phone === 'string') {
      const trimmedPhone = phone.trim();
      const nextNorm = trimmedPhone ? normalizePhone(trimmedPhone) : '';
      const prevNorm = account.phone ? normalizePhone(account.phone) : '';
      if (nextNorm !== prevNorm) {
        account.phone = nextNorm || undefined;
        account.phoneVerified = false;
      }
    }

    if (typeof avatarUrl === 'string' && avatarUrl.trim()) {
      const rawAvatar = avatarUrl.trim();
      const dataMatch = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(rawAvatar);
      if (dataMatch) {
        // Cropped picture from the in-app editor: store it as a file and keep
        // only a small /assets URL on the account.
        try {
          const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
          if (buf.length > 0 && buf.length <= AVATAR_MAX_BYTES) {
            const ext = dataMatch[1].toLowerCase() === 'png' ? 'png' : dataMatch[1].toLowerCase() === 'webp' ? 'webp' : 'jpg';
            fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
            const safeId = account.userId.replace(/[^a-zA-Z0-9_]/g, '');
            const fileName = `${safeId}_${Date.now()}.${ext}`;
            fs.writeFileSync(path.join(AVATAR_UPLOAD_DIR, fileName), buf);
            account.avatarUrl = `/assets/uploads/avatars/${fileName}`;
          }
        } catch {
          // ignore unreadable uploads
        }
      } else {
        const trimmed = rawAvatar.slice(0, 300);
        if (trimmed.startsWith('/')) {
          account.avatarUrl = trimmed;
        } else {
          try {
            const parsed = new URL(trimmed);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
              account.avatarUrl = trimmed;
            }
          } catch {
            // ignore unsafe/invalid URL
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
        bio: account.bio || '',
        avatarUrl: avatarOf(account),
        phone: account.phone || '',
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
        invitePolicy: account.invitePolicy || 'EVERYONE',
        inviteNotifyPolicy: account.inviteNotifyPolicy || 'EVERYONE',
        ...serializeAccountProgress(account),
      },
    });
  });

  app.get('/api/friends/:handle/live', requireAuth, (req: AuthedRequest, res: Response) => {
    const rawHandle = decodeURIComponent(req.params.handle || '').trim();
    const normalized = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
    const targetId = db.handleIndex[normalized.toLowerCase()];
    const targetAcc = targetId ? db.accounts[targetId] : undefined;

    if (!targetAcc) {
      res.status(404).json({
        allowed: false,
        error: 'این بازیکن در حال حاضر در سرور ثبت نشده یا در بازی زنده نیست.',
      });
      return;
    }

    if (targetAcc.allowFriendSpectate === false) {
      res.status(403).json({
        allowed: false,
        error: 'این بازیکن نمایش بازی زنده به دوستان را در تنظیمات حریم خصوصی بسته است.',
      });
      return;
    }

    let liveMatch = Array.from(liveMatches.values()).find(
      (m) => m.status === 'active' && m.seats.some((s) => s.userId === targetAcc.userId)
    );
    if (!liveMatch) {
      const playingRoom = Object.values(db.rooms).find(
        (r) => r.status === 'playing' && r.seats.some((s) => s.userId === targetAcc.userId)
      );
      if (playingRoom) {
        liveMatch = ensureLiveMatchForRoom(playingRoom) || undefined;
      }
    }
    if (!liveMatch) {
      res.status(404).json({
        allowed: false,
        error: 'این دوست در حال حاضر روی میز فعالی نیست.',
      });
      return;
    }

    const friendAbsSeat = Math.max(
      0,
      liveMatch.seats.findIndex((s) => s.userId === targetAcc.userId)
    );
    const toRel = (abs: number) => (abs - friendAbsSeat + 4) % 4;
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
        bidderName:
          liveMatch.bidderSeat !== null ? liveMatch.seats[liveMatch.bidderSeat]?.name || 'حاکم' : '—',
        currentBid: liveMatch.currentBid,
        trickNumber: liveMatch.tricksPlayed + 1,
        scoreTeamA: friendTeamIsA ? liveMatch.scoreTeamA : liveMatch.scoreTeamB,
        scoreTeamB: friendTeamIsA ? liveMatch.scoreTeamB : liveMatch.scoreTeamA,
        cumulativeA: friendTeamIsA ? liveMatch.cumulativeA : liveMatch.cumulativeB,
        cumulativeB: friendTeamIsA ? liveMatch.cumulativeB : liveMatch.cumulativeA,
        seats: [0, 1, 2, 3].map((rel) => {
          const s = liveMatch!.seats[(friendAbsSeat + rel) % 4];
          const acc = db.accounts[s.userId];
          const pingMs =
            acc?.pingUpdatedAt && nowMs - acc.pingUpdatedAt < 60_000 ? acc.pingMs : undefined;
          return {
            seat: rel,
            name: s.name,
            avatar: avatarOf(acc) || s.avatarUrl || `/assets/av-${(s.seat % 3) + 1}.webp`,
            level: acc?.level ?? s.level ?? 0,
            pingMs,
          };
        }),
        trickCards: liveMatch.trickCards.map((tc) => ({ seat: toRel(tc.seat), card: tc.card })),
      },
    });
  });

  // ---- Real waiting rooms (no bots), seat invites, notifications, friends ----
  // Tables are filled by real registered users only. An empty seat can be
  // offered to a friend / contact / any @handle; the invitee gets a notification
  // and joins the room when they accept. Each user controls who may add them to
  // a table (invitePolicy) and whose invites notify them (inviteNotifyPolicy).
  type InvitePolicy = 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  type NotifyPolicy = 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';

  const nowHm = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const roomSeatView = (room: RoomRecord, seat: RoomSeat) => {
    const acc = seat.userId ? db.accounts[seat.userId] : undefined;
    const inv = seat.invitedUserId ? db.accounts[seat.invitedUserId] : undefined;
    const pingMs =
      acc?.pingUpdatedAt && Date.now() - acc.pingUpdatedAt < 60_000 ? acc.pingMs : undefined;
    return {
      seat: seat.seat,
      userId: seat.userId || null,
      name: acc ? acc.displayName : '',
      handle: acc ? acc.handle : '',
      avatarUrl: avatarOf(acc),
      level: acc ? acc.level ?? 0 : 0,
      isVip: acc ? Boolean(acc.isVip) : false,
      pingMs,
      ready: Boolean(seat.ready),
      invitedUserId: seat.invitedUserId || null,
      invitedBy: seat.invitedBy || null,
      invitedName: inv ? inv.displayName : '',
      invitedHandle: inv ? inv.handle : '',
      ruleVote: seat.userId && room.ruleVotes ? room.ruleVotes[seat.userId] || null : null,
      mediaVote: Boolean(seat.userId && room.mediaVotes ? room.mediaVotes[seat.userId] : false),
    };
  };
  const computeRoomRuleVoteCounts = (room: RoomRecord) => {
    const activeIds = new Set(room.seats.map((s) => s.userId).filter(Boolean) as string[]);
    const votes = room.ruleVotes || {};
    let joker = 0;
    let classic = 0;
    for (const [uid, choice] of Object.entries(votes)) {
      if (!activeIds.has(uid)) continue;
      if (choice === 'joker') joker += 1;
      else if (choice === 'classic') classic += 1;
    }
    return { joker, classic };
  };
  const computeRoomMediaState = (room: RoomRecord) => {
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith('tbl_'));
    const activeIds = room.seats.map((s) => s.userId).filter(Boolean) as string[];
    const votes = room.mediaVotes || {};
    const activeMediaVotes: Record<string, boolean> = {};
    let yes = 0;
    for (const uid of activeIds) {
      const agreed = Boolean(votes[uid]);
      activeMediaVotes[uid] = agreed;
      if (agreed) yes += 1;
    }
    const allowMedia = Boolean(room.allowMedia);
    // In the Waiting Room camera and microphone are always allowed; votes carry into the Game Table (where >= 3 approvals unlock media).
    const mediaAllowed = true;
    return {
      isCustom,
      allowMedia,
      mediaVotes: activeMediaVotes,
      mediaConsentCount: yes,
      mediaRequiredCount: 3,
      mediaAllowed,
    };
  };
  const roomView = (room: RoomRecord) => {
    const gameType: 'shelem' | 'hokm' =
      room.gameType || (room.tierId.startsWith('hokm_') ? 'hokm' : 'shelem');
    const ruleVoteCounts = computeRoomRuleVoteCounts(room);
    const activeVotes: Record<string, 'joker' | 'classic'> = {};
    if (room.ruleVotes) {
      const activeIds = new Set(room.seats.map((s) => s.userId).filter(Boolean) as string[]);
      for (const [uid, choice] of Object.entries(room.ruleVotes)) {
        if (activeIds.has(uid)) activeVotes[uid] = choice;
      }
    }
    const mediaState = computeRoomMediaState(room);
    const isCustom = mediaState.isCustom;
    const locked =
      gameType === 'shelem' && !isCustom
        ? ruleVoteCounts.joker >= 3
          ? 'joker'
          : ruleVoteCounts.classic >= 3
          ? 'classic'
          : null
        : null;
    const ruleTieBreakerNote =
      gameType === 'shelem' && !isCustom && ruleVoteCounts.joker === 2 && ruleVoteCounts.classic === 2
        ? 'تساوی ۲ به ۲ — در شروع بازی با پخش کارت تک، نوع بازی مشخص می‌شود.'
        : undefined;
    return {
      id: room.id,
      tierId: room.tierId,
      gameType,
      targetRounds: gameType === 'hokm' ? room.targetRounds || HOKM_TARGET_ROUNDS : undefined,
      title: room.title,
      entryCoins: room.entryCoins,
      entryUsdt: room.entryUsdt,
      currency: room.currency,
      isPractice: room.isPractice,
      isPrivate: Boolean(room.isPrivate),
      isCustom,
      jokerMode: gameType === 'hokm' ? false : Boolean(room.jokerMode ?? room.tierId !== 'classic_no_joker'),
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
      createdAt: room.createdAt,
    };
  };

  const appendRoomLog = (
    room: RoomRecord,
    entry: { userId: string; sender: string; text: string; kind: RoomChatMessage['kind'] }
  ) => {
    if (!room.messages) room.messages = [];
    room.messages.push({
      id: `rm_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      ...entry,
      time: nowHm(),
    });
    if (room.messages.length > 60) {
      room.messages.splice(0, room.messages.length - 60);
    }
  };

  const pushNotification = (
    userId: string,
    n: Omit<ServerNotification, 'id' | 'userId' | 'createdAt' | 'read'>
  ): ServerNotification => {
    const notif: ServerNotification = {
      id: `ntf_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      userId,
      ...n,
      createdAt: Date.now(),
      read: false,
    };
    db.notifications.push(notif);
    if (db.notifications.length > 2000) {
      db.notifications.splice(0, db.notifications.length - 2000);
    }
    return notif;
  };
  const isFriendOf = (a: ServerAccount, b: ServerAccount) =>
    Boolean(a.friends?.includes(b.userId) || b.friends?.includes(a.userId));
  const isContactOf = (owner: ServerAccount, other: ServerAccount) =>
    Boolean(owner.contactUserIds?.includes(other.userId));
  const inviteAllowedByPolicy = (target: ServerAccount, inviter: ServerAccount): boolean => {
    const policy = (target.invitePolicy || 'EVERYONE') as InvitePolicy;
    if (policy === 'NOBODY') return false;
    if (policy === 'EVERYONE') return true;
    if (policy === 'FRIENDS') return isFriendOf(target, inviter);
    return isContactOf(target, inviter); // CONTACTS strictly
  };
  const notifyAllowedByPolicy = (target: ServerAccount, inviter: ServerAccount): boolean => {
    const policy = (target.inviteNotifyPolicy || 'EVERYONE') as NotifyPolicy;
    if (policy === 'NEVER') return false;
    if (policy === 'EVERYONE') return true;
    if (policy === 'FRIENDS') return isFriendOf(target, inviter);
    return isContactOf(target, inviter); // CONTACTS strictly
  };

  const joinableSeatIndex = (room: RoomRecord, userId: string): number => {
    if (room.status !== 'waiting') return -1;
    if (db.roomBans?.[room.id]?.[userId]) return -1;
    const mine = room.seats.find((s) => s.userId === userId);
    if (mine) return mine.seat;
    const reserved = room.seats.find((s) => !s.userId && s.invitedUserId === userId);
    if (reserved) return reserved.seat;
    const free = room.seats.find((s) => !s.userId && !s.invitedUserId);
    return free ? free.seat : -1;
  };

  // ---- Realtime push (WebSocket) for card tables & live matches -----------------
  // Replaces "every client polls every 1.2s" with "push a tiny update when the state
  // actually changed", so hundreds/thousands of concurrent rooms stay cheap and the
  // UI reacts in one round-trip instead of waiting for the next poll tick.
  registerMiniGameAccess('table', {
    isMember: (roomId, userId) =>
      Boolean(db.rooms[roomId]?.seats?.some((s) => s.userId === userId)),
    getView: () => null,
  });
  registerMiniGameAccess('match', {
    isMember: (roomId, userId) =>
      Boolean(liveMatches.get(roomId)?.seats?.some((s) => s.userId === userId)),
    getView: () => null,
  });

  const realtimeFingerprints = new Map<string, string>();
  const realtimeFingerprintOf = (kind: 'table' | 'match', id: string): string => {
    if (kind === 'table') {
      const room = db.rooms[id];
      if (!room) return '';
      return [
        room.updatedAt || 0,
        room.status,
        (room.seats || [])
          .map((s) => `${s.userId || '-'}:${s.ready ? 1 : 0}:${s.ruleVote || ''}:${s.mediaVote ? 1 : 0}`)
          .join(','),
        (room.messages || []).length,
        room.ruleLockedByMajority || '',
      ].join('|');
    }
    const m = liveMatches.get(id);
    if (!m) return '';
    return [
      m.updatedAt || 0,
      m.phase,
      m.status,
      m.roundNumber,
      m.turnSeat,
      m.turnStartedAt || 0,
      (m.trickCards || []).length,
      (m.hands || []).map((h) => h?.length || 0).join(','),
      m.discardedCards?.length || 0,
      `${m.scoreTeamA}:${m.scoreTeamB}:${m.cumulativeA}:${m.cumulativeB}:${m.roundsTeamA}:${m.roundsTeamB}`,
      (m.nextHandReadySeats || []).length,
      (m.chat || []).length,
      m.trumpSuit || '',
      m.currentBid || 0,
      m.bidderSeat ?? '',
    ].join('|');
  };
  const notifyRealtimeState = (kind: 'table' | 'match', id: string) => {
    try {
      const fp = realtimeFingerprintOf(kind, id);
      if (!fp) return;
      const key = `${kind}:${id}`;
      if (realtimeFingerprints.get(key) === fp) return;
      if (realtimeFingerprints.size > 4000) realtimeFingerprints.clear();
      realtimeFingerprints.set(key, fp);
      publishRealtimeUpdate(kind, id);
    } catch {
      // never let a push failure affect the HTTP response
    }
  };
  // After any REST call that touched a room / live match, compare the state fingerprint
  // and push an update to the room's WebSocket subscribers when it actually changed.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const reqPath = req.path || '';
    // Entry/creation endpoints carry the room id only in the response body.
    if (reqPath === '/api/rooms/enter' || reqPath === '/api/rooms/create' || reqPath === '/api/matches/live/start') {
      const origJson = res.json.bind(res);
      res.json = ((body: any) => {
        try {
          const id = String((body && (body.room?.id || body.match?.roomId)) || '');
          if (id) {
            const kind: 'table' | 'match' = reqPath === '/api/matches/live/start' ? 'match' : 'table';
            setTimeout(() => notifyRealtimeState(kind, id), 0);
          }
        } catch {
          // ignore
        }
        return origJson(body);
      }) as typeof res.json;
      next();
      return;
    }
    const m = /^\/api\/(rooms|matches\/live)\/([^/]+)/.exec(reqPath);
    if (!m) {
      next();
      return;
    }
    const kind: 'table' | 'match' = m[1] === 'rooms' ? 'table' : 'match';
    const id = decodeURIComponent(m[2]);
    const fire = () => notifyRealtimeState(kind, id);
    res.on('finish', fire);
    res.on('close', fire);
    next();
  });

  /** Sit at a table: join an open waiting room for the tier, or open a new one. */
  app.post('/api/rooms/enter', requireAuth, (req: AuthedRequest, res: Response) => {
    try {
      pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
      const account = req.authAccount!;
      const body = (req.body || {}) as {
        tierId?: string;
        gameType?: 'shelem' | 'hokm';
        targetRounds?: number;
        title?: string;
        entryCoins?: number;
        entryUsdt?: number;
        currency?: string;
        isPractice?: boolean;
        isPrivate?: boolean;
        inviteCode?: string;
        roomId?: string;
        createNew?: boolean;
        jokerMode?: boolean;
      };
      const tierId = String(body.tierId || 'default').slice(0, 60);
      const customTable = Object.values(db.tables).find(
        (t) =>
          t.id === tierId ||
          (body.inviteCode && t.inviteCode.toUpperCase() === String(body.inviteCode).trim().toUpperCase())
      );
      const derivedGameType: 'shelem' | 'hokm' = customTable?.gameType
        ? customTable.gameType
        : body.gameType === 'hokm' || tierId.startsWith('hokm_')
        ? 'hokm'
        : 'shelem';
      const derivedIsCustom = Boolean(customTable || body.isPrivate || tierId.startsWith('tbl_'));
      const derivedPrivate = customTable
        ? !Boolean(customTable.isPublic)
        : typeof body.isPrivate === 'boolean'
        ? body.isPrivate
        : Boolean(body.inviteCode);

      let room: RoomRecord | undefined;
      if (body.roomId) {
        room = db.rooms[String(body.roomId)];
        if (!room) {
          res.status(404).json({ error: 'اتاق یافت نشد.' });
          return;
        }
      } else if (body.inviteCode && derivedPrivate) {
        const code = String(body.inviteCode).trim().toUpperCase();
        room = Object.values(db.rooms).find(
          (r) => r.inviteCode.toUpperCase() === code && r.status !== 'closed'
        );
      } else if (!body.createNew && !derivedPrivate) {
        const code = body.inviteCode ? String(body.inviteCode).trim().toUpperCase() : '';
        room = Object.values(db.rooms)
          .filter((r) => {
            const rType = r.gameType || (r.tierId.startsWith('hokm_') ? 'hokm' : 'shelem');
            return (
              !r.isPractice &&
              !r.isPrivate &&
              r.status === 'waiting' &&
              rType === derivedGameType &&
              (r.tierId === tierId || (code && r.inviteCode.toUpperCase() === code))
            );
          })
          .sort(
            (a, b) =>
              b.seats.filter((s) => s.userId).length - a.seats.filter((s) => s.userId).length ||
              b.createdAt - a.createdAt
          )
          .find((r) => joinableSeatIndex(r, account.userId) >= 0);
      }

      if (room) {
        if (db.roomBans?.[room.id]?.[account.userId]) {
          log.log('room', 'room_enter_banned', { ...reqMeta(req), roomId: room.id, uid: account.userId });
          res.status(403).json({
            error: 'شما به‌دلیل آماده‌نشدن از این اتاق اخراج شده‌اید؛ پس از شروع بازی در این اتاق، محدودیت شما برداشته می‌شود.',
          });
          return;
        }
        const seatIdx = joinableSeatIndex(room, account.userId);
        if (seatIdx < 0) {
          res.status(409).json({ error: 'این میز پر است یا بازی آن شروع شده است.' });
          return;
        }
        const now = Date.now();
        const seat = room.seats[seatIdx];
        if (!seat.userId) {
          if (seat.invitedBy && seat.invitedUserId === account.userId) {
            if (!room.seatInviters) room.seatInviters = {};
            room.seatInviters[account.userId] = seat.invitedBy;
          }
          seat.userId = account.userId;
          seat.ready = false;
          seat.joinedAt = now;
          seat.invitedUserId = null;
          seat.invitedBy = null;
          seat.invitedAt = undefined;
        }
        seat.lastSeenAt = now;
        room.updatedAt = now;
        saveDb(db);
        log.log('room', 'room_enter', {
          ...reqMeta(req),
          roomId: room.id,
          tierId: room.tierId,
          seat: seatIdx,
          uid: account.userId,
          occupied: room.seats.filter((s) => Boolean(s.userId)).length,
        });
        res.json({ room: roomView(room), seat: seatIdx });
        return;
      }

      let inviteCode =
        derivedPrivate && body.inviteCode ? String(body.inviteCode).trim().toUpperCase() : '';
      if (
        !inviteCode &&
        body.inviteCode &&
        !Object.values(db.rooms).some(
          (r) => r.inviteCode.toUpperCase() === String(body.inviteCode).trim().toUpperCase() && r.status !== 'closed'
        )
      ) {
        inviteCode = String(body.inviteCode).trim().toUpperCase();
      }
      if (!inviteCode) {
        for (let i = 0; i < 8; i++) {
          const cand = `SHLM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          if (!db.rooms[cand] && !Object.values(db.rooms).some((r) => r.inviteCode === cand) && !db.tables[cand]) {
            inviteCode = cand;
            break;
          }
        }
        if (!inviteCode) inviteCode = `SHLM-${Date.now().toString().slice(-5)}`;
      }
      const now = Date.now();
      const initialJokerMode =
        derivedGameType === 'hokm'
          ? false
          : customTable
          ? Boolean(customTable.jokerMode)
          : typeof body.jokerMode === 'boolean'
          ? body.jokerMode
          : tierId !== 'classic_no_joker';
      const newRoom: RoomRecord = {
        id: `room_${now}_${crypto.randomBytes(2).toString('hex')}`,
        tierId,
        gameType: derivedGameType,
        targetRounds:
          derivedGameType === 'hokm'
            ? customTable?.targetRounds || Number(body.targetRounds) || HOKM_TARGET_ROUNDS
            : undefined,
        title: String(body.title || (derivedGameType === 'hokm' ? 'میز حکم' : 'میز شلم')).slice(0, 48),
        entryCoins: Math.max(0, Math.round(Number(body.entryCoins) || 0)),
        entryUsdt: Math.max(0, Number(body.entryUsdt) || 0),
        currency: body.currency === 'USDT' ? 'USDT' : 'COINS',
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
          { seat: 3, userId: null, ready: false },
        ],
        status: 'waiting',
        createdAt: now,
        updatedAt: now,
      };
      db.rooms[newRoom.id] = newRoom;
      saveDb(db);
      log.log('room', 'room_create', {
        ...reqMeta(req),
        roomId: newRoom.id,
        tierId,
        gameType: derivedGameType,
        uid: account.userId,
        private: derivedPrivate,
      });
      res.json({ room: roomView(newRoom), seat: 0 });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ورود به میز ناموفق بود.' });
    }
  });

  app.get('/api/rooms/summary', (_req: Request, res: Response) => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const byTier: Record<string, { waiting: number; players: number; playing: number }> = {};
    const waitingRooms = Object.values(db.rooms)
      .filter((r) => !r.isPractice)
      .sort((a, b) => b.createdAt - a.createdAt);
    for (const r of waitingRooms) {
      const t = byTier[r.tierId] || (byTier[r.tierId] = { waiting: 0, players: 0, playing: 0 });
      const occ = r.seats.filter((s) => s.userId).length;
      if (r.status === 'waiting') {
        // A full waiting room (4/4) is no longer joinable: newcomers get a fresh room of
        // the same tier, so only show occupancy of rooms that still have a free seat.
        if (occ < 4) {
          t.waiting += 1;
          if (occ > t.players) t.players = occ;
        }
      } else if (r.status === 'playing') {
        t.playing += 1;
      }
    }
    res.json({ byTier });
  });

  app.get('/api/rooms/:roomId', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const roomId = String(req.params.roomId || '');
    // Touch the caller's seat BEFORE pruning: an active poller must never be pruned by its
    // own request (otherwise a short reconnect/background pause deletes the whole room).
    const existing = db.rooms[roomId];
    if (existing) {
      const seatNow = existing.seats.find((s) => s.userId === account.userId);
      if (seatNow) seatNow.lastSeenAt = Date.now();
    }
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const room = db.rooms[roomId];
    if (!room) {
      log.log('room', 'room_get_404', { ...reqMeta(req), roomId, uid: account.userId }, { throttleMs: 2000 });
      res.status(404).json({ error: 'اتاق یافت نشد یا بسته شده است.' });
      return;
    }
    res.json({ room: roomView(room) });
  });

  app.post('/api/rooms/:roomId/ready', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const seat = room.seats.find((s) => s.userId === account.userId);
    if (!seat) {
      res.status(403).json({ error: 'شما روی این میز نیستید.' });
      return;
    }
    const now = Date.now();
    seat.lastSeenAt = now;
    const nextReady = Boolean((req.body || {}).ready);
    const rGameType = room.gameType || (room.tierId.startsWith('hokm_') ? 'hokm' : 'shelem');
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith('tbl_'));
    if (nextReady && rGameType === 'shelem' && !isCustom && !room.ruleVotes?.[account.userId]) {
      res.status(400).json({ error: 'ابتدا از بالای صفحه «با جوکر» یا «کلاسیک» را انتخاب کنید.' });
      return;
    }
    seat.ready = nextReady;
    appendRoomLog(room, {
      userId: account.userId,
      sender: account.displayName,
      text: seat.ready
        ? `«${account.displayName}» تیک آمادگی زد ✓`
        : `«${account.displayName}» تیک آمادگی را برداشت.`,
      kind: 'ready',
    });
    const occupied = room.seats.filter((s) => s.userId).length;
    if (room.status === 'waiting' && occupied === 4 && room.seats.every((s) => s.ready)) {
      room.status = 'playing';
      room.readyDeadline = undefined;
      clearRoomBans(room.id);
      ensureLiveMatchForRoom(room);
    }
    room.updatedAt = now;
    saveDb(db);
    log.log('room', 'room_ready', {
      roomId: room.id,
      uid: account.userId,
      ready: nextReady,
      occupied,
      status: room.status,
    });
    res.json({ room: roomView(room) });
  });

  /** Host-only rule toggle (Joker / Classic) for custom Shelem waiting rooms. */
  app.post('/api/rooms/:roomId/rule', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const rGameType = room.gameType || (room.tierId.startsWith('hokm_') ? 'hokm' : 'shelem');
    if (rGameType !== 'shelem') {
      res.status(400).json({ error: 'تغییر حالت جوکر/کلاسیک فقط برای بازی شلم فعال است.' });
      return;
    }
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith('tbl_'));
    if (!isCustom) {
      res.status(403).json({ error: 'در میزهای رسمی نوع بازی از طریق رای‌گیری بازیکنان تعیین می‌شود.' });
      return;
    }
    if (room.hostUserId !== account.userId) {
      res.status(403).json({ error: 'فقط سازنده میز می‌تواند قوانین را تغییر دهد.' });
      return;
    }
    if (room.status !== 'waiting') {
      res.status(409).json({ error: 'پس از شروع بازی امکان تغییر قوانین نیست.' });
      return;
    }
    const nextJoker = Boolean((req.body || {}).jokerMode);
    room.jokerMode = nextJoker;
    // Sync back to custom table record so future joins see the host's choice
    const customTable = Object.values(db.tables).find(
      (t) => t.id === room.tierId || t.inviteCode.toUpperCase() === room.inviteCode.toUpperCase()
    );
    if (customTable) customTable.jokerMode = nextJoker;
    appendRoomLog(room, {
      userId: account.userId,
      sender: 'قانون میز',
      text: `میزبان حالت بازی را روی «${nextJoker ? 'با جوکر' : 'کلاسیک'}» قرار داد.`,
      kind: 'rule',
    });
    room.updatedAt = Date.now();
    saveDb(db);
    log.log('room', 'room_rule_set', { roomId: room.id, uid: account.userId, jokerMode: nextJoker });
    res.json({ room: roomView(room) });
  });

  /** Media (camera & microphone) permission toggle: default OFF, host-controlled on custom rooms, unanimous on official rooms. */
  app.post('/api/rooms/:roomId/media-permission', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const seat = room.seats.find((s) => s.userId === account.userId);
    if (!seat) {
      res.status(403).json({ error: 'شما عضو این میز نیستید.' });
      return;
    }
    if (room.status !== 'waiting') {
      res.status(409).json({ error: 'پس از شروع بازی امکان تغییر مجوز دوربین و میکروفون نیست.' });
      return;
    }
    const allow = Boolean((req.body || {}).allow);
    if (!room.mediaVotes) room.mediaVotes = {};
    room.mediaVotes[account.userId] = allow;
    seat.mediaVote = allow;
    const ms = computeRoomMediaState(room);
    appendRoomLog(room, {
      userId: account.userId,
      sender: 'مجوز رسانه',
      text: allow
        ? `${account.displayName} با فعال شدن دوربین و میکروفون در بازی موافقت کرد (${ms.mediaConsentCount}/۳).`
        : `${account.displayName} موافقت با دوربین و میکروفون در بازی را لغو کرد.`,
      kind: 'rule',
    });
    room.updatedAt = Date.now();
    saveDb(db);
    log.log('room', 'room_media_permission', { roomId: room.id, uid: account.userId, allow });
    res.json({ room: roomView(room) });
  });

  /** Official Shelem table rule voting (3 votes lock rule; 2v2 resolved by Ace draw at start). */
  app.post('/api/rooms/:roomId/vote-rule', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const rGameType = room.gameType || (room.tierId.startsWith('hokm_') ? 'hokm' : 'shelem');
    if (rGameType !== 'shelem') {
      res.status(400).json({ error: 'رای‌گیری جوکر/کلاسیک فقط برای میزهای شلم است.' });
      return;
    }
    const isCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith('tbl_'));
    if (isCustom) {
      res.status(400).json({ error: 'در میز ساخته‌شده توسط کاربر، قانون را فقط سازنده میز تعیین می‌کند.' });
      return;
    }
    if (room.status !== 'waiting') {
      res.status(409).json({ error: 'پس از شروع بازی امکان تغییر رای نیست.' });
      return;
    }
    const seat = room.seats.find((s) => s.userId === account.userId);
    if (!seat) {
      res.status(403).json({ error: 'شما روی این میز نیستید.' });
      return;
    }
    const voteRaw = String((req.body || {}).vote || '');
    if (voteRaw !== 'joker' && voteRaw !== 'classic') {
      res.status(400).json({ error: 'گزینه رای نامعتبر است.' });
      return;
    }
    const vote = voteRaw as 'joker' | 'classic';
    if (!room.ruleVotes) room.ruleVotes = {};
    const prevLocked = room.ruleLockedByMajority || null;
    if (prevLocked && vote !== prevLocked) {
      res.status(409).json({
        error: `اکثریت (۳ بازیکن) حالت «${prevLocked === 'joker' ? 'با جوکر' : 'کلاسیک'}» را انتخاب کرده‌اند. می‌توانید خارج شوید یا با این حالت بازی کنید.`,
      });
      return;
    }
    room.ruleVotes[account.userId] = vote;
    seat.ruleVote = vote;
    seat.lastSeenAt = Date.now();
    const counts = computeRoomRuleVoteCounts(room);
    if (counts.joker >= 3) {
      room.ruleLockedByMajority = 'joker';
      room.jokerMode = true;
    } else if (counts.classic >= 3) {
      room.ruleLockedByMajority = 'classic';
      room.jokerMode = false;
    } else {
      room.ruleLockedByMajority = null;
      if (counts.joker > counts.classic) room.jokerMode = true;
      else if (counts.classic > counts.joker) room.jokerMode = false;
    }
    const voteLabel = vote === 'joker' ? 'با جوکر' : 'کلاسیک';
    if (room.ruleLockedByMajority && room.ruleLockedByMajority !== prevLocked) {
      appendRoomLog(room, {
        userId: account.userId,
        sender: 'رای‌گیری میز',
        text: `۳ بازیکن «${voteLabel}» انتخاب کردند — حالت بازی قفل شد. نفر چهارم می‌تواند خارج شود یا با این حالت بازی کند.`,
        kind: 'rule',
      });
    } else if (counts.joker === 2 && counts.classic === 2) {
      appendRoomLog(room, {
        userId: account.userId,
        sender: 'رای‌گیری میز',
        text: 'رای‌ها ۲ به ۲ مساوی شد — در شروع بازی با پخش کارت تک، نوع بازی مشخص می‌شود.',
        kind: 'rule',
      });
    } else {
      appendRoomLog(room, {
        userId: account.userId,
        sender: account.displayName,
        text: `«${account.displayName}» به حالت «${voteLabel}» رای داد.`,
        kind: 'rule',
      });
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log('room', 'room_vote_rule', {
      roomId: room.id,
      uid: account.userId,
      vote,
      joker: counts.joker,
      classic: counts.classic,
      locked: room.ruleLockedByMajority,
    });
    res.json({ room: roomView(room) });
  });

  app.post('/api/rooms/:roomId/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const mySeat = room.seats.find((s) => s.userId === account.userId);
    if (!mySeat) {
      res.status(403).json({ error: 'فقط بازیکنان داخل اتاق می‌توانند پیام ارسال کنند.' });
      return;
    }
    const text = String((req.body || {}).text || '').trim().slice(0, 180);
    if (!text) {
      res.status(400).json({ error: 'متن پیام خالی است.' });
      return;
    }
    const now = Date.now();
    mySeat.lastSeenAt = now;
    appendRoomLog(room, {
      userId: account.userId,
      sender: account.displayName,
      text,
      kind: 'chat',
    });
    room.updatedAt = now;
    saveDb(db);
    log.log('room', 'room_chat', { roomId: room.id, uid: account.userId, text: text.slice(0, 120) });
    res.json({ room: roomView(room) });
  });

  app.post('/api/rooms/:roomId/leave', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.json({ ok: true });
      return;
    }
    for (const seat of room.seats) {
      if (seat.userId === account.userId) {
        seat.userId = null;
        seat.ready = false;
        seat.lastSeenAt = undefined;
        seat.joinedAt = undefined;
      }
      if (!seat.userId && seat.invitedBy === account.userId) {
        seat.invitedUserId = null;
        seat.invitedBy = null;
        seat.invitedAt = undefined;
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
    if (room.mediaVotes?.[account.userId] !== undefined) {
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
      if (room.status === 'playing') room.status = 'waiting';
      if (occupied < 4) room.readyDeadline = undefined;
      room.updatedAt = Date.now();
    }
    saveDb(db);
    log.log('room', 'room_leave', {
      ...reqMeta(req),
      roomId: room.id,
      uid: account.userId,
      occupiedAfter: occupied,
      roomDeleted: occupied === 0,
    });
    res.json({ ok: true });
  });

  /** Offer an empty seat to a friend, a matched contact, or any @handle / phone. */
  app.post('/api/rooms/:roomId/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    const mySeat = room.seats.find((s) => s.userId === account.userId);
    if (!mySeat) {
      res.status(403).json({ error: 'فقط بازیکنان داخل میز می‌توانند دعوت بفرستند.' });
      return;
    }
    mySeat.lastSeenAt = Date.now();

    if (room.isPrivate && room.hostUserId !== account.userId) {
      res.status(403).json({ error: 'در میز خصوصی فقط مالک میز می‌تواند بازیکنان را روی صندلی‌ها بنشاند.' });
      return;
    }

    const { seat, handle, userId, phone } = (req.body || {}) as {
      seat?: number;
      handle?: string;
      userId?: string;
      phone?: string;
    };
    const seatIdx = Number(seat);
    const targetSeat = Number.isInteger(seatIdx) ? room.seats[seatIdx] : undefined;
    if (!targetSeat) {
      res.status(400).json({ error: 'شماره صندلی نامعتبر است.' });
      return;
    }
    if (targetSeat.userId) {
      res.status(409).json({ error: 'این صندلی پر است.' });
      return;
    }

    if (!room.isPrivate) {
      if (targetSeat.invitedUserId && targetSeat.invitedBy && targetSeat.invitedBy !== account.userId) {
        res.status(409).json({ error: 'این صندلی برای دعوت بازیکن دیگری رزرو شده است.' });
        return;
      }
      const pendingByMe = room.seats.filter(
        (s) => s.seat !== seatIdx && !s.userId && s.invitedUserId && s.invitedBy === account.userId
      ).length;
      const seatedByMe = room.seats.filter(
        (s) => s.userId && room.seatInviters?.[s.userId] === account.userId
      ).length;
      if (pendingByMe + seatedByMe >= 1) {
        res.status(403).json({ error: 'در میزهای عمومی هر بازیکن فقط می‌تواند یک نفر را دعوت کند.' });
        return;
      }
    }

    let target: ServerAccount | undefined;
    if (userId) target = db.accounts[String(userId)];
    else if (handle) {
      const raw = String(handle).trim();
      const norm = raw.startsWith('@') ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      target = id ? db.accounts[id] : undefined;
    } else if (phone) {
      const p = normalizePhone(String(phone));
      target = Object.values(db.accounts).find((a) => a.phone && normalizePhone(a.phone) === p);
    }
    if (!target) {
      res.status(404).json({ error: 'کاربر پیدا نشد؛ شناسه (@handle) یا شماره را بررسی کنید.' });
      return;
    }
    if (target.userId === account.userId) {
      res.status(400).json({ error: 'نمی‌توانید خودتان را دعوت کنید.' });
      return;
    }
    if (room.seats.some((s) => s.userId === target!.userId)) {
      res.status(409).json({ error: 'این کاربر همین حالا روی این میز نشسته است.' });
      return;
    }
    if (room.seats.some((s) => s.seat !== seatIdx && !s.userId && s.invitedUserId === target!.userId)) {
      res.status(409).json({ error: 'این کاربر قبلاً برای صندلی دیگری روی این میز دعوت شده است.' });
      return;
    }
    if (!inviteAllowedByPolicy(target, account)) {
      res.status(403).json({ error: 'این کاربر اجازهٔ دعوت‌شدن به میز را برای شما باز نگذاشته است.' });
      return;
    }
    targetSeat.invitedUserId = target.userId;
    targetSeat.invitedBy = account.userId;
    targetSeat.invitedAt = Date.now();
    const notified = notifyAllowedByPolicy(target, account);
    if (notified) {
      pushNotification(target.userId, {
        type: 'TABLE_INVITE',
        fromUserId: account.userId,
        fromName: account.displayName,
        roomId: room.id,
        roomTitle: room.title,
        seat: seatIdx,
        message: `${account.displayName} شما را به میز «${room.title}» دعوت کرد.`,
      });
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log('room', 'room_invite', {
      ...reqMeta(req),
      roomId: room.id,
      uid: account.userId,
      targetUid: target.userId,
      seat: seatIdx,
      notified,
    });
    res.json({
      ok: true,
      notified,
      seat: seatIdx,
      room: roomView(room),
      target: { userId: target.userId, handle: target.handle, displayName: target.displayName },
    });
  });

  /** Decline an invitation: frees the reserved seat. */
  app.post('/api/rooms/:roomId/decline', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (room) {
      const seatIdx = Number((req.body || {}).seat);
      const seat = room.seats.find((s) => s.seat === seatIdx);
      if (seat && seat.invitedUserId === account.userId) {
        seat.invitedUserId = null;
        seat.invitedBy = null;
        seat.invitedAt = undefined;
        room.updatedAt = Date.now();
        saveDb(db);
      }
    }
    for (const n of db.notifications) {
      if (n.userId === account.userId && n.roomId === String(req.params.roomId || '') && n.type === 'TABLE_INVITE') {
        n.read = true;
      }
    }
    saveDb(db);
    log.log('room', 'room_invite_decline', { roomId: String(req.params.roomId || ''), uid: account.userId });
    res.json({ ok: true });
  });

  /** Host removes a player (or an invite) from a seat. */
  app.post('/api/rooms/:roomId/kick', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    if (room.hostUserId !== account.userId) {
      res.status(403).json({ error: 'فقط میزبان می‌تواند بازیکن را از صندلی بردارد.' });
      return;
    }
    const kickIsCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith('tbl_'));
    if (!kickIsCustom) {
      res.status(403).json({ error: 'در میزهای رسمی امکان برداشتن بازیکن وجود ندارد.' });
      return;
    }
    const seatIdx = Number((req.body || {}).seat);
    const seat = room.seats.find((s) => s.seat === seatIdx);
    if (!seat || seat.userId === account.userId) {
      res.status(400).json({ error: 'این صندلی قابل حذف نیست.' });
      return;
    }
    const kickedAcc = seat.userId ? db.accounts[seat.userId] : undefined;
    if (seat.userId && room.seatInviters?.[seat.userId]) {
      delete room.seatInviters[seat.userId];
    }
    if (seat.userId && room.mediaVotes?.[seat.userId] !== undefined) {
      delete room.mediaVotes[seat.userId];
    }
    seat.userId = null;
    seat.ready = false;
    seat.mediaVote = undefined;
    seat.lastSeenAt = undefined;
    seat.joinedAt = undefined;
    seat.invitedUserId = null;
    seat.invitedBy = null;
    seat.invitedAt = undefined;
    if (kickedAcc) {
      appendRoomLog(room, {
        userId: account.userId,
        sender: account.displayName,
        text: `«${kickedAcc.displayName}» توسط میزبان از صندلی برداشته شد.`,
        kind: 'kick',
      });
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log('room', 'room_kick', {
      ...reqMeta(req),
      roomId: room.id,
      uid: account.userId,
      kickedUid: kickedAcc?.userId,
      seat: seatIdx,
    });
    res.json({ room: roomView(room) });
  });

  // Host-only seat move/swap inside a custom/private table (official tables are locked).
  app.post('/api/rooms/:roomId/seat-move', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const room = db.rooms[String(req.params.roomId || '')];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    if (room.hostUserId !== account.userId) {
      res.status(403).json({ error: 'فقط میزبان می‌تواند جای بازیکنان را جابجا کند.' });
      return;
    }
    const moveIsCustom = Boolean(room.isCustom || room.isPrivate || room.tierId.startsWith('tbl_'));
    if (!moveIsCustom) {
      res.status(403).json({ error: 'در میزهای رسمی امکان جابجایی بازیکنان وجود ندارد.' });
      return;
    }
    if (room.status !== 'waiting') {
      res.status(400).json({ error: 'جابجایی فقط در اتاق انتظار ممکن است.' });
      return;
    }
    const fromIdx = Number((req.body || {}).fromSeat);
    const toIdx = Number((req.body || {}).toSeat);
    if (!Number.isInteger(fromIdx) || !Number.isInteger(toIdx) || fromIdx === toIdx) {
      res.status(400).json({ error: 'شماره صندلی نامعتبر است.' });
      return;
    }
    const fromSeat = room.seats.find((s) => s.seat === fromIdx);
    const toSeat = room.seats.find((s) => s.seat === toIdx);
    if (!fromSeat || !toSeat) {
      res.status(400).json({ error: 'صندلی مورد نظر یافت نشد.' });
      return;
    }
    if (!fromSeat.userId) {
      res.status(400).json({ error: 'این صندلی خالی است.' });
      return;
    }
    const swapFields = ['userId', 'ready', 'lastSeenAt', 'joinedAt', 'mediaVote', 'invitedUserId', 'invitedBy', 'invitedAt'] as const;
    for (const f of swapFields) {
      const a = fromSeat[f];
      (fromSeat as unknown as Record<string, unknown>)[f] = (toSeat as unknown as Record<string, unknown>)[f];
      (toSeat as unknown as Record<string, unknown>)[f] = a;
    }
    room.updatedAt = Date.now();
    saveDb(db);
    log.log('room', 'room_seat_move', { roomId: room.id, uid: account.userId, from: fromIdx, to: toIdx });
    res.json({ room: roomView(room) });
  });

  // ---- Server-Authoritative Live 4-Player Multiplayer Match Engine ----------
  type LivePhase = 'BIDDING' | 'KITTY_DISCARD' | 'HOKM_TRUMP' | 'PLAYING' | 'HAND_OVER' | 'MATCH_OVER';
  interface LiveMatchSeat {
    seat: number;
    userId: string;
    name: string;
    handle: string;
    avatarUrl: string;
    level: number;
    isVip: boolean;
  }
  interface LiveMatchChat {
    id: string;
    seat: number;
    sender: string;
    text: string;
    time: string;
  }
  interface LiveMatchState {
    roomId: string;
    tierId: string;
    gameType: 'shelem' | 'hokm';
    targetRounds: number;
    title: string;
    jokerMode: boolean;
    ruleTieBreaker?: AceTieBreakerResult | null;
    antiCheat: boolean;
    mediaVotes: Record<string, boolean>;
    mediaAllowed: boolean;
    currency: AssetSymbol;
    entryCoins: number;
    entryUsdt: number;
    targetScore: number;
    seats: [LiveMatchSeat, LiveMatchSeat, LiveMatchSeat, LiveMatchSeat];
    phase: LivePhase;
    status: 'active' | 'finished';
    roundNumber: number;
    dealerSeat: number;
    hakemSeat: number;
    turnSeat: number;
    turnStartedAt: number;
    hands: [GameCard[], GameCard[], GameCard[], GameCard[]];
    hokmPendingBatchA?: [GameCard[], GameCard[], GameCard[], GameCard[]] | null;
    hokmPendingBatchB?: [GameCard[], GameCard[], GameCard[], GameCard[]] | null;
    kitty: GameCard[];
    discardedCards: GameCard[];
    discardedPoints: number;
    currentBid: number;
    bidderSeat: number | null;
    passedSeats: number[];
    seatBids: Record<number, string>;
    trumpSuit: GameSuit | null;
    trickCards: Array<{ seat: number; card: GameCard }>;
    tricksPlayed: number;
    tricksTeamA: number;
    tricksTeamB: number;
    scoreTeamA: number;
    scoreTeamB: number;
    cumulativeA: number;
    cumulativeB: number;
    roundsTeamA: number;
    roundsTeamB: number;
    lastTrickWinnerSeat: number | null;
    lastCompletedTrick: {
      cards: Array<{ seat: number; card: GameCard }>;
      winnerSeat: number;
      points: number;
      at: number;
    } | null;
    lastHandSummary: {
      bidderSeat: number;
      bid: number;
      made: boolean;
      wasShelem: boolean;
      deltaA: number;
      deltaB: number;
      kotType?: HokmKotType;
      roundsAwarded?: number;
      winnerIsA?: boolean;
    } | null;
    winnerTeam: 'A' | 'B' | null;
    nextHandReadySeats: number[];
    moveLogs: TrickMoveLog[];
    chat: LiveMatchChat[];
    settled: boolean;
    updatedAt: number;
  }

  const liveMatches = new Map<string, LiveMatchState>();
  const LIVE_TURN_BID_SEC = 15;
  const LIVE_TURN_KITTY_SEC = 35;
  const LIVE_TURN_TRUMP_SEC = 15;
  const LIVE_TURN_PLAY_SEC = 15;
  const getLiveTurnLimitSeconds = (phase: LivePhase): number => {
    if (phase === 'KITTY_DISCARD') return LIVE_TURN_KITTY_SEC;
    if (phase === 'HOKM_TRUMP') return LIVE_TURN_TRUMP_SEC;
    if (phase === 'BIDDING') return LIVE_TURN_BID_SEC;
    return LIVE_TURN_PLAY_SEC;
  };

  const getOfficialTargetScore = (tierId: string, jokerMode: boolean): number => {
    switch (tierId) {
      case 'starter_joker':
        return jokerMode ? 400 : 300;
      case 'classic_no_joker':
        return jokerMode ? 650 : 500;
      case 'pro_joker':
        return jokerMode ? 900 : 700;
      case 'shah_heavy':
        return jokerMode ? 1100 : 900;
      case 'vip_usdt':
        return jokerMode ? 1200 : 1000;
      default:
        return jokerMode ? 700 : 500;
    }
  };

  const dealLiveHokmHand = (m: LiveMatchState) => {
    const { initial5, batch4A, batch4B } = dealHokmStages(m.hakemSeat);
    m.hands = initial5;
    m.hokmPendingBatchA = batch4A;
    m.hokmPendingBatchB = batch4B;
    m.kitty = [];
    m.discardedCards = [];
    m.discardedPoints = 0;
    m.phase = 'HOKM_TRUMP';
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

  const dealLiveHand = (m: LiveMatchState) => {
    if (m.gameType === 'hokm') {
      dealLiveHokmHand(m);
      return;
    }
    const { hands, kitty } = dealShelemHands(m.jokerMode);
    m.hands = hands;
    m.kitty = kitty;
    m.discardedCards = [];
    m.discardedPoints = 0;
    m.phase = 'BIDDING';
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

  const ensureLiveMatchForRoom = (room: RoomRecord): LiveMatchState | null => {
    const existing = liveMatches.get(room.id);
    if (existing) return existing;
    if (room.seats.filter((s) => s.userId).length < 4) return null;
    const customTable = Object.values(db.tables).find(
      (t) => t.id === room.tierId || t.inviteCode.toUpperCase() === room.inviteCode.toUpperCase()
    );
    const gameType: 'shelem' | 'hokm' =
      room.gameType || customTable?.gameType || (room.tierId.startsWith('hokm_') ? 'hokm' : 'shelem');
    const isCustom = Boolean(room.isCustom || room.isPrivate || customTable || room.tierId.startsWith('tbl_'));
    const seats = room.seats.map((s, idx) => {
      const acc = s.userId ? db.accounts[s.userId] : undefined;
      return {
        seat: idx,
        userId: s.userId || '',
        name: acc?.displayName || `بازیکن ${idx + 1}`,
        handle: acc?.handle || `@player_${idx + 1}`,
        avatarUrl: avatarOf(acc),
        level: acc?.level ?? 0,
        isVip: acc ? isAccountVipActive(acc) : false,
      };
    }) as [LiveMatchSeat, LiveMatchSeat, LiveMatchSeat, LiveMatchSeat];

    let jokerMode = false;
    let ruleTieBreaker: AceTieBreakerResult | null = null;
    if (gameType === 'shelem') {
      if (isCustom) {
        jokerMode =
          typeof room.jokerMode === 'boolean'
            ? room.jokerMode
            : customTable
            ? Boolean(customTable.jokerMode)
            : room.tierId !== 'classic_no_joker';
      } else {
        const counts = computeRoomRuleVoteCounts(room);
        if (counts.joker >= 3 || counts.joker > counts.classic) {
          jokerMode = true;
        } else if (counts.classic >= 3 || counts.classic > counts.joker) {
          jokerMode = false;
        } else if (counts.joker === 2 && counts.classic === 2) {
          const draw = runAceDrawSeat(0);
          const winnerUser = room.seats[draw.winnerSeat]?.userId;
          const winnerVote = winnerUser && room.ruleVotes ? room.ruleVotes[winnerUser] : 'classic';
          jokerMode = winnerVote === 'joker';
          ruleTieBreaker = {
            winnerSeat: draw.winnerSeat,
            winnerName: seats[draw.winnerSeat]?.name || `بازیکن ${draw.winnerSeat + 1}`,
            aceCard: draw.aceCard,
            chosenJokerMode: jokerMode,
          };
        } else {
          jokerMode = typeof room.jokerMode === 'boolean' ? room.jokerMode : room.tierId !== 'classic_no_joker';
        }
      }
    }

    const firstHakem = gameType === 'hokm' ? runAceDrawSeat(0).winnerSeat : 0;
    const targetScore =
      gameType === 'hokm'
        ? room.targetRounds || customTable?.targetRounds || HOKM_TARGET_ROUNDS
        : customTable
        ? customTable.targetScore
        : getOfficialTargetScore(room.tierId, jokerMode);

    const initialMediaVotes: Record<string, boolean> = {};
    let initialMediaYes = 0;
    for (const s of seats) {
      if (!s.userId) continue;
      const agreed = Boolean(room.mediaVotes?.[s.userId]);
      initialMediaVotes[s.userId] = agreed;
      if (agreed) initialMediaYes += 1;
    }

    const match: LiveMatchState = {
      roomId: room.id,
      tierId: room.tierId,
      gameType,
      targetRounds: gameType === 'hokm' ? room.targetRounds || customTable?.targetRounds || HOKM_TARGET_ROUNDS : 0,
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
      phase: gameType === 'hokm' ? 'HOKM_TRUMP' : 'BIDDING',
      status: 'active',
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
      bidderSeat: gameType === 'hokm' ? firstHakem : null,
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
      updatedAt: Date.now(),
    };
    if (ruleTieBreaker) {
      match.chat.push({
        id: `mc_tie_${Date.now()}`,
        seat: ruleTieBreaker.winnerSeat,
        sender: 'قرعه آس',
        text: `رای‌ها ۲ به ۲ شد! «${ruleTieBreaker.winnerName}» تک آورد و بازی «${jokerMode ? 'با جوکر' : 'کلاسیک'}» شروع می‌شود.`,
        time: nowHm(),
      });
    }
    dealLiveHand(match);
    liveMatches.set(room.id, match);
    room.status = 'playing';
    room.readyDeadline = undefined;
    clearRoomBans(room.id);
    room.updatedAt = Date.now();
    log.log('room', 'match_started', { roomId: room.id, tierId: room.tierId, gameType, jokerMode });
    return match;
  };

  const settleLiveMatch = (m: LiveMatchState) => {
    if (m.settled || !m.winnerTeam) return;
    m.settled = true;
    m.status = 'finished';
    log.log('room', 'match_finished', { roomId: m.roomId, tierId: m.tierId, winnerTeam: m.winnerTeam, rounds: m.roundNumber });
    const isOfficial = Object.prototype.hasOwnProperty.call(DEFAULT_TABLE_XP_RULES, m.tierId);
    const today = new Date().toISOString().slice(0, 10);
    const entryFee = m.currency === 'USDT' ? m.entryUsdt : m.entryCoins;
    // Pot = 4 * entryFee (2 * entryFee gross share per winning partner).
    // Standard commission = 10% (net 1.8x per winner); VIP commission = 1% (net 1.98x per winner).
    const roundAsset = (val: number) =>
      m.currency === 'USDT' ? Math.round(val * 1000) / 1000 : Math.round(val * 100) / 100;

    for (const s of m.seats) {
      const acc = db.accounts[s.userId];
      if (!acc) continue;
      const myTeam: 'A' | 'B' = s.seat % 2 === 0 ? 'A' : 'B';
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
            type: 'MATCH_WIN',
            titleFa: `جایزه برد چندنفره در ${m.title}${isAccountVipActive(acc) ? ' (کارمزد ۱٪ VIP)' : ''}`,
            asset: m.currency,
            amount: winnerSharePayout,
            fromAccount: 'MATCH_ESCROW',
            toAccount: acc.userId,
            note: `نتیجه تیمی: ${m.cumulativeA} به ${m.cumulativeB}`,
          });
        }
      }
      applyServerMatchProgress(acc, isOfficial ? m.tierId : undefined, won);
      const streak = db.dailyStreakByUser[acc.userId] || {
        day: 0,
        claimedDays: [],
        lastClaimDate: null,
        lastPlayedDate: null,
      };
      streak.lastPlayedDate = today;
      db.dailyStreakByUser[acc.userId] = streak;
    }
    const room = db.rooms[m.roomId];
    if (room) {
      room.status = 'closed';
      room.updatedAt = Date.now();
    }
    saveDb(db);
  };

  const applyLiveBidAction = (
    m: LiveMatchState,
    seat: number,
    action: 'BID' | 'PASS' | 'SHELEM',
    amount?: number
  ): string | null => {
    if (m.phase !== 'BIDDING' || m.turnSeat !== seat) {
      return 'نوبت مزایده شما نیست.';
    }
    const maxPts = getMaxDeckPoints(m.jokerMode);
    if (action === 'PASS') {
      if (!m.passedSeats.includes(seat)) m.passedSeats.push(seat);
      m.seatBids[seat] = 'پاس';
    } else if (action === 'SHELEM') {
      m.currentBid = maxPts;
      m.bidderSeat = seat;
      m.seatBids[seat] = 'شلم!';
      m.phase = 'KITTY_DISCARD';
      m.turnSeat = seat;
      m.hands[seat] = sortHand([...m.hands[seat], ...m.kitty]);
      m.turnStartedAt = Date.now();
      m.updatedAt = Date.now();
      return null;
    } else {
      const bid = Math.round(Number(amount));
      if (!Number.isFinite(bid) || bid <= m.currentBid || bid > maxPts || bid % 5 !== 0) {
        return 'مبلغ خوانده‌شده نامعتبر است.';
      }
      m.currentBid = bid;
      m.bidderSeat = seat;
      m.seatBids[seat] = String(bid);
    }

    const activeSeats = [0, 1, 2, 3].filter((s) => !m.passedSeats.includes(s));
    if (activeSeats.length === 1 && m.bidderSeat !== null) {
      m.phase = 'KITTY_DISCARD';
      m.turnSeat = m.bidderSeat;
      m.hands[m.bidderSeat] = sortHand([...m.hands[m.bidderSeat], ...m.kitty]);
    } else if (activeSeats.length === 0) {
      m.bidderSeat = (m.dealerSeat + 1) % 4;
      m.currentBid = 100;
      m.phase = 'KITTY_DISCARD';
      m.turnSeat = m.bidderSeat;
      m.hands[m.bidderSeat] = sortHand([...m.hands[m.bidderSeat], ...m.kitty]);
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

  const applyLiveDiscard = (
    m: LiveMatchState,
    seat: number,
    cardIds?: string[],
    trumpSuit?: GameSuit
  ): string | null => {
    if (m.phase !== 'KITTY_DISCARD' || m.bidderSeat !== seat) {
      return 'فقط حاکم در مرحله زمین گذاشتن مجاز است.';
    }
    const need = getKittySize(m.jokerMode);
    if (!Array.isArray(cardIds) || cardIds.length !== need) {
      return `باید دقیقاً ${need} برگ زمین بگذارید.`;
    }
    const uniqueIds = new Set(cardIds);
    if (uniqueIds.size !== need) {
      return 'کارت تکراری در زمین مجاز نیست.';
    }
    const hand = m.hands[seat];
    const discards = hand.filter((c) => uniqueIds.has(c.id));
    if (discards.length !== need) {
      return 'کارت‌های انتخاب‌شده در دست شما نیستند.';
    }
    if (trumpSuit && ['hearts', 'spades', 'diamonds', 'clubs'].includes(trumpSuit)) {
      m.trumpSuit = trumpSuit;
      // Remove the discarded cards from the hakem's hand before sorting with the new trump.
      m.hands[seat] = sortHand(hand.filter((c) => !uniqueIds.has(c.id)), trumpSuit);
      m.hands = m.hands.map((h, idx) =>
        idx === seat ? m.hands[seat] : sortHand(h, trumpSuit)
      ) as [GameCard[], GameCard[], GameCard[], GameCard[]];
    } else {
      m.trumpSuit = null;
      m.hands[seat] = sortHand(hand.filter((c) => !uniqueIds.has(c.id)));
    }
    m.discardedCards = discards;
    m.discardedPoints = discards.reduce((sum, c) => sum + c.points, 0);
    m.kitty = [];
    m.phase = 'PLAYING';
    m.turnSeat = seat;
    m.turnStartedAt = Date.now();
    m.updatedAt = Date.now();
    return null;
  };

  const applyLiveHokmTrump = (m: LiveMatchState, seat: number, trumpSuit: GameSuit): string | null => {
    if (m.gameType !== 'hokm' || m.phase !== 'HOKM_TRUMP') {
      return 'اکنون زمان انتخاب حکم نیست.';
    }
    if (m.hakemSeat !== seat) {
      return 'فقط حاکم می‌تواند حکم را انتخاب کند.';
    }
    if (!isHokmBaseSuit(trumpSuit)) {
      return 'خال حکم نامعتبر است.';
    }
    m.trumpSuit = trumpSuit;
    const bA = m.hokmPendingBatchA || [[], [], [], []];
    const bB = m.hokmPendingBatchB || [[], [], [], []];
    m.hands = [0, 1, 2, 3].map((s) =>
      sortHokmHand([...m.hands[s], ...bA[s], ...bB[s]], trumpSuit)
    ) as [GameCard[], GameCard[], GameCard[], GameCard[]];
    m.hokmPendingBatchA = null;
    m.hokmPendingBatchB = null;
    m.phase = 'PLAYING';
    m.turnSeat = m.hakemSeat;
    m.turnStartedAt = Date.now();
    m.updatedAt = Date.now();
    return null;
  };

  const buildHokmHistoryFromLogs = (logs: TrickMoveLog[]): HokmPlayedRecord[] => {
    const out: HokmPlayedRecord[] = [];
    for (const log of logs) {
      for (const c of log.cards || []) {
        if (typeof c.seat === 'number' && c.card) {
          out.push({ trickNumber: log.trickNumber, seat: c.seat, card: c.card });
        }
      }
    }
    return out;
  };

  const applyLiveCardPlay = (m: LiveMatchState, seat: number, cardId: string): string | null => {
    if (m.phase !== 'PLAYING' || m.turnSeat !== seat) {
      return 'نوبت بازی شما نیست.';
    }
    const hand = m.hands[seat];
    const card = hand.find((c) => c.id === cardId);
    if (!card) {
      return 'این برگ در دست شما نیست.';
    }

    if (m.gameType === 'hokm') {
      const leadSuit =
        m.trickCards.length > 0 && isHokmBaseSuit(m.trickCards[0].card.suit)
          ? m.trickCards[0].card.suit
          : null;
      if (!isHokmCardPlayable(card, hand, leadSuit)) {
        return 'طبق قوانین حکم، باید خال سر را رعایت کنید.';
      }
      const activeTrump: HokmBaseSuit = isHokmBaseSuit(m.trumpSuit) ? m.trumpSuit : 'spades';
      m.hands[seat] = sortHokmHand(hand.filter((c) => c.id !== card.id), activeTrump);
      m.trickCards.push({ seat, card });
      if (m.trickCards.length < 4) {
        m.turnSeat = (seat + 1) % 4;
        m.turnStartedAt = Date.now();
        m.updatedAt = Date.now();
        return null;
      }
      const completedCards = [...m.trickCards];
      const winnerSeat = resolveHokmTrickWinner(m.trickCards, activeTrump);
      m.lastTrickWinnerSeat = winnerSeat;
      m.lastCompletedTrick = {
        cards: completedCards,
        winnerSeat,
        points: 0,
        at: Date.now(),
      };
      m.tricksPlayed += 1;
      m.moveLogs.push({
        trickNumber: m.tricksPlayed,
        winnerSeat,
        winnerName: m.seats[winnerSeat]?.name || `صندلی ${winnerSeat + 1}`,
        pointsEarned: 0,
        cards: completedCards.map((tc) => ({
          seat: tc.seat,
          playerName: m.seats[tc.seat]?.name || `صندلی ${tc.seat + 1}`,
          cardLabel: getCardLabelFa(tc.card),
          card: tc.card,
        })),
      });
      if (winnerSeat % 2 === 0) m.tricksTeamA += 1;
      else m.tricksTeamB += 1;
      m.trickCards = [];
      m.turnSeat = winnerSeat;
      m.turnStartedAt = Date.now();

      if (m.tricksTeamA >= HOKM_TARGET_TRICKS || m.tricksTeamB >= HOKM_TARGET_TRICKS) {
        const res = evaluateHokmHandResult({
          hakemSeat: m.hakemSeat,
          tricksTeamA: m.tricksTeamA,
          tricksTeamB: m.tricksTeamB,
        });
        const deltaA = res.winnerTeam === 'A' ? res.roundsAwarded : 0;
        const deltaB = res.winnerTeam === 'B' ? res.roundsAwarded : 0;
        m.roundsTeamA += deltaA;
        m.roundsTeamB += deltaB;
        m.cumulativeA = m.roundsTeamA;
        m.cumulativeB = m.roundsTeamB;
        const prevHakem = m.hakemSeat;
        m.hakemSeat = res.nextHakemSeat;
        m.lastHandSummary = {
          bidderSeat: prevHakem,
          bid: HOKM_TARGET_TRICKS,
          made: (prevHakem % 2 === 0 ? 'A' : 'B') === res.winnerTeam,
          wasShelem: res.kotType !== 'none',
          deltaA,
          deltaB,
          kotType: res.kotType,
          roundsAwarded: res.roundsAwarded,
          winnerIsA: res.winnerTeam === 'A',
        };
        if (m.roundsTeamA >= m.targetRounds || m.roundsTeamB >= m.targetRounds) {
          m.winnerTeam = m.roundsTeamA >= m.roundsTeamB ? 'A' : 'B';
          m.phase = 'MATCH_OVER';
          settleLiveMatch(m);
        } else {
          m.phase = 'HAND_OVER';
          m.nextHandReadySeats = [];
        }
      }
      m.updatedAt = Date.now();
      return null;
    }

    const leadSuit = getTrickLeadSuit(m.trickCards, m.trumpSuit);
    if (!isCardPlayable(card, hand, leadSuit, m.trumpSuit)) {
      return 'طبق قوانین شلم، باید خال سر را رعایت کنید.';
    }

    if (m.trickCards.length === 0 && m.trumpSuit === null && card.suit !== 'joker') {
      m.trumpSuit = card.suit;
      m.hands = m.hands.map((h, idx) =>
        sortHand(idx === seat ? h.filter((c) => c.id !== card.id) : h, m.trumpSuit)
      ) as [GameCard[], GameCard[], GameCard[], GameCard[]];
    } else {
      m.hands[seat] = sortHand(hand.filter((c) => c.id !== card.id), m.trumpSuit);
    }
    m.trickCards.push({ seat, card });

    if (m.trickCards.length < 4) {
      m.turnSeat = (seat + 1) % 4;
      m.turnStartedAt = Date.now();
      m.updatedAt = Date.now();
      return null;
    }

    const activeTrump: GameSuit = m.trumpSuit || 'spades';
    const completedCards = [...m.trickCards];
    const { winnerSeat, points } = resolveTrickWinner(m.trickCards, activeTrump);
    m.lastTrickWinnerSeat = winnerSeat;
    m.lastCompletedTrick = {
      cards: completedCards,
      winnerSeat,
      points,
      at: Date.now(),
    };
    m.tricksPlayed += 1;
    m.moveLogs.push({
      trickNumber: m.tricksPlayed,
      winnerSeat,
      winnerName: m.seats[winnerSeat]?.name || `صندلی ${winnerSeat + 1}`,
      pointsEarned: points,
      cards: completedCards.map((tc) => ({
        seat: tc.seat,
        playerName: m.seats[tc.seat]?.name || `صندلی ${tc.seat + 1}`,
        cardLabel: getCardLabelFa(tc.card),
        card: tc.card,
      })),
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
      // برگ‌های دورریخته حکم یک «دستِ از پیش برده» است: امتیاز برگ‌ها + ۵ امتیاز دست
      const bidderPts = (bidderIsA ? m.scoreTeamA : m.scoreTeamB) + m.discardedPoints + 5;
      const oppPts = bidderIsA ? m.scoreTeamB : m.scoreTeamA;
      const wasShelem = bidderTricks === 12;

      const scoreRes = calculateShelemHandScore({
        bidderIsA,
        bidderScore: bidderPts,
        oppScore: oppPts,
        currentBid: m.currentBid,
        jokerMode: m.jokerMode,
        wasShelem,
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
        deltaB,
      };
      if (m.cumulativeA >= m.targetScore || m.cumulativeB >= m.targetScore) {
        m.winnerTeam = m.cumulativeA >= m.cumulativeB ? 'A' : 'B';
        m.phase = 'MATCH_OVER';
        settleLiveMatch(m);
      } else {
        m.phase = 'HAND_OVER';
        m.nextHandReadySeats = [];
      }
    }
    m.updatedAt = Date.now();
    return null;
  };

  const advanceLiveTurnTimeoutIfNeeded = (m: LiveMatchState): boolean => {
    if (m.status !== 'active' || m.settled) return false;
    if (
      m.phase !== 'BIDDING' &&
      m.phase !== 'KITTY_DISCARD' &&
      m.phase !== 'HOKM_TRUMP' &&
      m.phase !== 'PLAYING'
    ) {
      return false;
    }
    const limitSec = getLiveTurnLimitSeconds(m.phase);
    if (Date.now() - m.turnStartedAt < limitSec * 1000) return false;

    const seat = m.turnSeat;
    const seatName = m.seats[seat]?.name || `صندلی ${seat + 1}`;
    if (m.phase === 'HOKM_TRUMP') {
      const chosenTrump = chooseHokmTrump(m.hands[seat]);
      applyLiveHokmTrump(m, seat, chosenTrump);
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: 'ربات میز',
        text: `زمان ${seatName} تمام شد — حکم توسط ربات انتخاب شد.`,
        time: nowHm(),
      });
    } else if (m.phase === 'BIDDING') {
      const { maxBid, shouldBidOverPartner } = evaluateProHandStrength(m.hands[seat], m.jokerMode, {
        seat,
        bidderSeat: m.bidderSeat,
        passedSeats: m.passedSeats,
        currentBid: m.currentBid,
      });
      const nextBid = m.currentBid + 5;
      const canBid = shouldBidOverPartner && nextBid <= maxBid && nextBid <= getMaxDeckPoints(m.jokerMode);
      const err = applyLiveBidAction(m, seat, canBid ? 'BID' : 'PASS', canBid ? nextBid : undefined);
      if (err) {
        applyLiveBidAction(m, seat, 'PASS');
      }
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: 'ربات میز',
        text: `زمان ${seatName} تمام شد — ${canBid ? `پیشنهاد ${nextBid}` : 'پاس'} خودکار ثبت شد.`,
        time: nowHm(),
      });
    } else if (m.phase === 'KITTY_DISCARD') {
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
        sender: 'ربات میز',
        text: `زمان ${seatName} تمام شد — زمین و حکم توسط ربات انتخاب شد.`,
        time: nowHm(),
      });
    } else if (m.phase === 'PLAYING') {
      const hand = m.hands[seat];
      if (!hand.length) return false;
      if (m.gameType === 'hokm') {
        const activeTrump: HokmBaseSuit = isHokmBaseSuit(m.trumpSuit) ? m.trumpSuit : 'spades';
        const chosen = chooseHokmAiCard(hand, m.trickCards, activeTrump, seat, {
          playedHistory: buildHokmHistoryFromLogs(m.moveLogs),
          hakemSeat: m.hakemSeat,
          tricksTeamA: m.tricksTeamA,
          tricksTeamB: m.tricksTeamB,
          trickIndex: m.tricksPlayed + 1,
        });
        const err = applyLiveCardPlay(m, seat, chosen.id);
        if (err) {
          const leadSuit =
            m.trickCards.length > 0 && isHokmBaseSuit(m.trickCards[0].card.suit)
              ? m.trickCards[0].card.suit
              : null;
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
          trickIndex: m.tricksPlayed + 1,
        });
        const err = applyLiveCardPlay(m, seat, chosen.id);
        if (err) {
          const leadSuit = getTrickLeadSuit(m.trickCards, m.trumpSuit);
          const fallback = hand.find((c) => isCardPlayable(c, hand, leadSuit, m.trumpSuit)) || hand[0];
          if (fallback) applyLiveCardPlay(m, seat, fallback.id);
        }
      }
      m.chat.push({
        id: `mc_bot_${Date.now()}_${seat}`,
        seat,
        sender: 'ربات میز',
        text: `زمان ${seatName} تمام شد — برگ توسط ربات بازی شد.`,
        time: nowHm(),
      });
    }
    if (m.chat.length > 50) m.chat.splice(0, m.chat.length - 50);
    return true;
  };

  const liveTimeoutTimer = setInterval(() => {
    for (const m of liveMatches.values()) {
      advanceLiveTurnTimeoutIfNeeded(m);
    }
  }, 1000);
  if (typeof liveTimeoutTimer.unref === 'function') liveTimeoutTimer.unref();

  /** Player-rotated view: caller is ALWAYS at display seat 0 (bottom). */
  const serializeLiveMatchForUser = (m: LiveMatchState, userId: string) => {
    const myAbsSeat = m.seats.findIndex((s) => s.userId === userId);
    if (myAbsSeat < 0) return null;
    const toRel = (abs: number) => (abs - myAbsSeat + 4) % 4;
    const myTeamIsA = myAbsSeat % 2 === 0;
    const canSeeKitty = m.phase === 'KITTY_DISCARD' && m.bidderSeat === myAbsSeat;
    const relSeatBids: Record<number, string> = {};
    for (const [k, v] of Object.entries(m.seatBids)) {
      relSeatBids[toRel(Number(k))] = v;
    }
    const turnLimitSeconds = getLiveTurnLimitSeconds(m.phase);
    const elapsedSec = Math.floor((Date.now() - m.turnStartedAt) / 1000);
    const turnSecondsLeft =
      m.phase === 'BIDDING' ||
      m.phase === 'KITTY_DISCARD' ||
      m.phase === 'HOKM_TRUMP' ||
      m.phase === 'PLAYING'
        ? Math.max(0, Math.min(turnLimitSeconds, turnLimitSeconds - elapsedSec))
        : 0;
    const mediaVotes: Record<string, boolean> = {};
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
      ruleTieBreaker: m.ruleTieBreaker
        ? {
            winnerSeat: toRel(m.ruleTieBreaker.winnerSeat),
            winnerName: m.ruleTieBreaker.winnerName,
            aceCard: m.ruleTieBreaker.aceCard,
            chosenJokerMode: m.ruleTieBreaker.chosenJokerMode,
          }
        : null,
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
      myHand:
        m.gameType === 'hokm'
          ? sortHokmHand(m.hands[myAbsSeat], m.trumpSuit)
          : sortHand(m.hands[myAbsSeat], m.trumpSuit),
      handCounts: [0, 1, 2, 3].map((rel) => m.hands[(myAbsSeat + rel) % 4].length),
      kitty: canSeeKitty ? m.kitty : [],
      kittySize: m.gameType === 'hokm' ? 0 : getKittySize(m.jokerMode),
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
      lastCompletedTrick:
        m.lastCompletedTrick && Date.now() - m.lastCompletedTrick.at < 3500
          ? {
              cards: m.lastCompletedTrick.cards.map((tc) => ({
                seat: toRel(tc.seat),
                card: tc.card,
              })),
              winnerSeat: toRel(m.lastCompletedTrick.winnerSeat),
              points: m.lastCompletedTrick.points,
              at: m.lastCompletedTrick.at,
            }
          : null,
      lastHandSummary: m.lastHandSummary
        ? {
            bidderSeat: toRel(m.lastHandSummary.bidderSeat),
            bid: m.lastHandSummary.bid,
            made: m.lastHandSummary.made,
            wasShelem: m.lastHandSummary.wasShelem,
            myDelta: myTeamIsA ? m.lastHandSummary.deltaA : m.lastHandSummary.deltaB,
            oppDelta: myTeamIsA ? m.lastHandSummary.deltaB : m.lastHandSummary.deltaA,
            kotType: m.lastHandSummary.kotType,
            roundsAwarded: m.lastHandSummary.roundsAwarded,
            winnerIsMe:
              typeof m.lastHandSummary.winnerIsA === 'boolean'
                ? m.lastHandSummary.winnerIsA === myTeamIsA
                : undefined,
          }
        : null,
      winnerIsMe: m.winnerTeam ? (m.winnerTeam === 'A') === myTeamIsA : null,
      nextHandReadySeats: m.nextHandReadySeats.map(toRel),
      moveLogs: m.moveLogs.map((log) => ({
        ...log,
        winnerSeat: typeof log.winnerSeat === 'number' ? toRel(log.winnerSeat) : undefined,
        cards: log.cards.map((c) => ({
          ...c,
          seat: typeof c.seat === 'number' ? toRel(c.seat) : undefined,
        })),
      })),
      seats: [0, 1, 2, 3].map((rel) => {
        const s = m.seats[(myAbsSeat + rel) % 4];
        const acc = db.accounts[s.userId];
        const pingMs =
          acc?.pingUpdatedAt && Date.now() - acc.pingUpdatedAt < 60_000 ? acc.pingMs : undefined;
        return {
          seat: rel,
          userId: s.userId,
          name: s.name,
          handle: s.handle,
          avatarUrl: avatarOf(acc) || s.avatarUrl,
          level: acc?.level ?? s.level,
          isVip: s.isVip,
          mediaVote: Boolean(mediaVotes[s.userId]),
          pingMs,
        };
      }),
      chat: m.chat.slice(-40).map((c) => ({ ...c, seat: toRel(c.seat) })),
      updatedAt: m.updatedAt,
    };
  };

  /** Resume active match endpoint: lets players return after app crash/close/power-off. */
  app.get('/api/matches/active', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    let found: LiveMatchState | null = null;
    for (const m of liveMatches.values()) {
      if (m.status === 'active' && m.phase !== 'MATCH_OVER') {
        if (m.seats.some((s) => s.userId === account.userId)) {
          found = m;
          break;
        }
      }
    }
    if (!found) {
      for (const room of Object.values(db.rooms)) {
        if (room.status === 'playing' && room.seats.some((s) => s.userId === account.userId)) {
          found = ensureLiveMatchForRoom(room);
          if (found && found.status === 'active') break;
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
        mediaAllowed: Boolean(found.mediaAllowed),
      },
    });
  });

  app.post('/api/matches/live/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const roomId = String((req.body || {}).roomId || '');
    const room = db.rooms[roomId];
    if (!room) {
      res.status(404).json({ error: 'اتاق یافت نشد.' });
      return;
    }
    if (!room.seats.some((s) => s.userId === account.userId)) {
      res.status(403).json({ error: 'شما عضو این میز نیستید.' });
      return;
    }
    const m = ensureLiveMatchForRoom(room);
    if (!m) {
      res.status(409).json({ error: 'برای شروع بازی باید هر ۴ صندلی توسط کاربران واقعی پر شود.' });
      return;
    }
    saveDb(db);
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.get('/api/matches/live/:roomId', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی زنده یافت نشد.' });
      return;
    }
    advanceLiveTurnTimeoutIfNeeded(m);
    const view = serializeLiveMatchForUser(m, account.userId);
    if (!view) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    res.json({ match: view });
  });

  app.post('/api/matches/live/:roomId/bid', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    const { action, amount } = (req.body || {}) as { action?: 'BID' | 'PASS' | 'SHELEM'; amount?: number };
    const err = applyLiveBidAction(m, mySeat, action || 'BID', amount);
    if (err) {
      res.status(err.includes('نامعتبر') ? 400 : 409).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.post('/api/matches/live/:roomId/discard', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    const { cardIds, trumpSuit } = (req.body || {}) as { cardIds?: string[]; trumpSuit?: GameSuit };
    const err = applyLiveDiscard(m, mySeat, cardIds, trumpSuit);
    if (err) {
      res.status(err.includes('حاکم') ? 403 : 400).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.post('/api/matches/live/:roomId/trump', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    const trumpSuit = String((req.body || {}).trumpSuit || '') as GameSuit;
    const err = applyLiveHokmTrump(m, mySeat, trumpSuit);
    if (err) {
      res.status(err.includes('حاکم') ? 403 : 400).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.post('/api/matches/live/:roomId/play', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    const cardId = String((req.body || {}).cardId || '');
    const err = applyLiveCardPlay(m, mySeat, cardId);
    if (err) {
      res.status(err.includes('نوبت') ? 409 : 400).json({ error: err });
      return;
    }
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.post('/api/matches/live/:roomId/next-hand', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0 || m.phase !== 'HAND_OVER') {
      res.status(409).json({ error: 'الان امکان رفتن به دست بعد نیست.' });
      return;
    }
    if (!m.nextHandReadySeats.includes(mySeat)) {
      m.nextHandReadySeats.push(mySeat);
    }
    if (m.nextHandReadySeats.length >= 4) {
      m.roundNumber += 1;
      if (m.gameType === 'shelem') {
        m.dealerSeat = (m.dealerSeat + 1) % 4;
      }
      dealLiveHand(m);
    }
    m.updatedAt = Date.now();
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.post('/api/matches/live/:roomId/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    const text = String((req.body || {}).text || '').trim().slice(0, 140);
    if (!text) {
      res.status(400).json({ error: 'متن پیام خالی است.' });
      return;
    }
    m.chat.push({
      id: `mc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      seat: mySeat,
      sender: account.displayName,
      text,
      time: nowHm(),
    });
    if (m.chat.length > 50) m.chat.splice(0, m.chat.length - 50);
    m.updatedAt = Date.now();
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  app.post('/api/matches/live/:roomId/media-permission', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const m = liveMatches.get(String(req.params.roomId || ''));
    if (!m) {
      res.status(404).json({ error: 'بازی یافت نشد.' });
      return;
    }
    const mySeat = m.seats.findIndex((s) => s.userId === account.userId);
    if (mySeat < 0) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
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
      id: `mc_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      seat: mySeat,
      sender: 'مجوز رسانه',
      text: allow
        ? `${account.displayName} با دوربین و میکروفون موافقت کرد (${yes}/۳).`
        : `${account.displayName} موافقت دوربین و میکروفون را لغو کرد (${yes}/۳).`,
      time: nowHm(),
    });
    if (m.chat.length > 50) m.chat.splice(0, m.chat.length - 50);
    m.updatedAt = Date.now();
    res.json({ match: serializeLiveMatchForUser(m, account.userId) });
  });

  // ---- Notifications for the signed-in user ---------------------------------
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const mine = db.notifications
      .filter((n) => n.userId === account.userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 50);
    res.json({
      notifications: mine,
      unreadCount: mine.filter((n) => !n.read).length,
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    for (const n of db.notifications) {
      if (n.userId === account.userId) n.read = true;
    }
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/notifications/:notifId/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const id = String(req.params.notifId || '');
    const n = db.notifications.find((x) => x.id === id && x.userId === account.userId);
    if (n) {
      n.read = true;
      saveDb(db);
    }
    res.json({ ok: true });
  });

  const getUserPresenceStatus = (acc: ServerAccount): 'in_game' | 'online' | 'recent' | 'offline' => {
    const now = Date.now();
    const last = acc.lastActiveAt || 0;
    const inLiveMatch = Array.from(liveMatches.values()).some(
      (m) => m.status === 'active' && m.seats.some((s) => s.userId === acc.userId)
    );
    const inPlayingRoom = Object.values(db.rooms).some(
      (r) => r.status === 'playing' && r.seats.some((s) => s.userId === acc.userId)
    );
    if (inLiveMatch || inPlayingRoom) return 'in_game';
    const inActiveRoom = Object.values(db.rooms).some(
      (r) =>
        r.status === 'waiting' &&
        r.seats.some((s) => s.userId === acc.userId && now - (s.lastSeenAt || r.updatedAt) <= ROOM_SEAT_STALE_MS)
    );
    if (inActiveRoom || now - last <= 90_000) return 'online';
    if (now - last <= 20 * 60_000) return 'recent';
    return 'offline';
  };

  pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
  const roomPruneTimer = setInterval(() => {
    pruneStaleRoomsAndSeats(new Set(liveMatches.keys()));
  }, 15_000);
  if (typeof roomPruneTimer.unref === 'function') roomPruneTimer.unref();

  // ---- Find a user by @handle or phone (for "invite by ID") -----------------
  app.get('/api/users/lookup', requireAuth, (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.json({ users: [] });
      return;
    }
    const me = req.authAccount!;
    const norm = (q.startsWith('@') ? q.slice(1) : q).toLowerCase();
    const digits = normalizePhone(q);
    const users = Object.values(db.accounts)
      .filter((a) => a.userId !== me.userId)
      .filter(
        (a) =>
          a.handle.toLowerCase().includes('@' + norm) ||
          (digits.length >= 6 && a.phone && normalizePhone(a.phone).includes(digits))
      )
      .slice(0, 10)
      .map((a) => ({
        userId: a.userId,
        handle: a.handle,
        displayName: a.displayName,
        avatarUrl: avatarOf(a),
        level: a.level ?? 0,
        isVip: Boolean(a.isVip),
        status: getUserPresenceStatus(a),
        lastActiveAt: a.lastActiveAt || a.createdAt,
      }));
    res.json({ users });
  });

  // ---- Friend presence for invite modal suggestions -------------------------
  app.post('/api/friends/presence', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authAccount!;
    const body = (req.body || {}) as { handles?: string[] };
    const seenIds = new Set<string>();
    const results: Array<{
      userId: string;
      handle: string;
      displayName: string;
      avatarUrl?: string;
      level: number;
      isVip: boolean;
      status: 'in_game' | 'online' | 'recent' | 'offline';
      lastActiveAt?: number;
    }> = [];

    const addAccount = (acc?: ServerAccount) => {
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
        lastActiveAt: acc.lastActiveAt || acc.createdAt,
      });
    };

    for (const fid of me.friends || []) {
      addAccount(db.accounts[fid]);
    }
    if (Array.isArray(body.handles)) {
      for (const raw of body.handles.slice(0, 50)) {
        const clean = String(raw || '').trim();
        if (!clean) continue;
        const norm = clean.startsWith('@') ? clean : `@${clean}`;
        const uid = db.handleIndex[norm.toLowerCase()];
        if (uid) addAccount(db.accounts[uid]);
      }
    }

    const rank: Record<'in_game' | 'online' | 'recent' | 'offline', number> = {
      in_game: 0,
      online: 1,
      recent: 2,
      offline: 3,
    };
    results.sort((a, b) => rank[a.status] - rank[b.status] || (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
    res.json({ friends: results });
  });

  // ---- Public player profile lookup (real server stats, no fake numbers) -----
  app.get('/api/users/profile/:handle', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authAccount!;
    const raw = decodeURIComponent(req.params.handle || '').trim();
    const norm = raw.startsWith('@') ? raw : `@${raw}`;
    const targetId = db.handleIndex[norm.toLowerCase()];
    const target = targetId ? db.accounts[targetId] : undefined;
    if (!target) {
      res.status(404).json({ error: 'کاربر پیدا نشد.' });
      return;
    }
    const wins = target.defaultWins || 0;
    const losses = target.defaultLosses || 0;
    res.json({
      profile: {
        id: target.userId,
        displayName: target.displayName,
        handle: target.handle,
        bio: target.bio || '',
        avatarUrl: avatarOf(target) || '/assets/av-1.webp',
        level: target.level ?? 0,
        isVip: isAccountVipActive(target),
        phoneVerified: Boolean(target.phoneVerified),
        gamesPlayed: wins + losses,
        wins,
        losses,
        shelemCount: target.shelemCount || 0,
        leaguePoints: target.leaguePoints || { weekly: 0, monthly: 0, seasonal: 0 },
        status: getUserPresenceStatus(target),
        isFriend: (me.friends || []).includes(target.userId),
      },
    });
  });

  // ---- Real-time Direct Messaging (server-persisted + instant long-poll) ----
  const makeThreadKey = (a: string, b: string) => (a < b ? `${a}::${b}` : `${b}::${a}`);
  const dmWaiters = new Map<string, Set<{ res: Response; timer: NodeJS.Timeout }>>();
  const dmRateBuckets = new Map<string, number[]>();

  const formatDmTimeFa = (ts: number) =>
    new Date(ts).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

  const buildFriendListView = (me: ServerAccount) => {
    const partnerIds = new Set<string>(me.friends || []);
    const threadStats = new Map<
      string,
      { lastText: string; lastAt: number; unread: number }
    >();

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
          unread: isUnread ? 1 : 0,
        });
      } else {
        if (msg.createdAt >= prev.lastAt) {
          prev.lastText = msg.text;
          prev.lastAt = msg.createdAt;
        }
        if (isUnread) prev.unread += 1;
      }
    }

    const list = Array.from(partnerIds)
      .filter((uid) => uid !== me.userId && Boolean(db.accounts[uid]))
      .map((uid) => {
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
          status: (pres === 'in_game' ? 'in_game' : pres === 'online' ? 'online' : 'offline') as
            | 'online'
            | 'in_game'
            | 'offline',
          lastMessage: st ? st.lastText : '',
          lastTime: st ? formatDmTimeFa(st.lastAt) : '',
          lastMessageAt: st ? st.lastAt : 0,
          unread: st ? st.unread : 0,
          avatarSeed: (acc.displayName || acc.handle)[0]?.toUpperCase() || 'U',
          phoneVerified: Boolean(acc.phoneVerified),
          gamesPlayed: wins + losses,
          wins,
          shelemCount: acc.shelemCount || 0,
        };
      });

    list.sort((a, b) => {
      if (b.lastMessageAt !== a.lastMessageAt) return b.lastMessageAt - a.lastMessageAt;
      const rank = { in_game: 0, online: 1, offline: 2 };
      return rank[a.status] - rank[b.status];
    });
    return list;
  };

  const notifyDmWaiters = (userId: string, msg: ServerDirectMessage, sender: ServerAccount) => {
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
          time: formatDmTimeFa(msg.createdAt),
        },
      ],
    };
    for (const w of waiters) {
      clearTimeout(w.timer);
      if (!w.res.headersSent) {
        w.res.json(payload);
      }
    }
  };

  // ---- Server-side friends list (real accounts + DM previews) --------------
  app.get('/api/friends', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    res.json({ friends: buildFriendListView(account) });
  });

  app.post('/api/friends/add', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const raw = String((req.body || {}).handle || '').trim();
    const norm = raw.startsWith('@') ? raw : `@${raw}`;
    const id = db.handleIndex[norm.toLowerCase()];
    const target = id ? db.accounts[id] : undefined;
    if (!target) {
      res.status(404).json({ error: 'کاربر با این شناسه در سرور ثبت نشده است.' });
      return;
    }
    if (target.userId === account.userId) {
      res.status(400).json({ error: 'نمی‌توانید خودتان را اضافه کنید.' });
      return;
    }
    if (!account.friends) account.friends = [];
    if (!account.friends.includes(target.userId)) account.friends.push(target.userId);
    saveDb(db);
    const friendView = buildFriendListView(account).find((f) => f.id === target.userId);
    res.json({ ok: true, friends: account.friends.length, friend: friendView });
  });

  app.post('/api/friends/remove', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const raw = String((req.body || {}).handle || '').trim();
    const norm = raw.startsWith('@') ? raw : `@${raw}`;
    const id = db.handleIndex[norm.toLowerCase()];
    if (id && account.friends) {
      account.friends = account.friends.filter((f) => f !== id);
      saveDb(db);
    }
    res.json({ ok: true });
  });

  // ---- Real Direct Messages API --------------------------------------------
  app.get('/api/messages/threads', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ threads: buildFriendListView(req.authAccount!) });
  });

  app.get('/api/messages/wait', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authAccount!;
    const afterRaw = Number(req.query.after || 0);
    const after = Number.isFinite(afterRaw) ? afterRaw : 0;

    const pending = db.directMessages
      .filter((m) => m.toUserId === me.userId && m.createdAt > after)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-30)
      .map((m) => {
        const sender = db.accounts[m.fromUserId];
        return {
          id: m.id,
          fromUserId: m.fromUserId,
          fromHandle: sender?.handle || '',
          fromName: sender?.displayName || 'بازیکن',
          toUserId: m.toUserId,
          text: m.text,
          createdAt: m.createdAt,
          time: formatDmTimeFa(m.createdAt),
        };
      });

    if (pending.length > 0) {
      res.json({ messages: pending });
      return;
    }

    let waiters = dmWaiters.get(me.userId);
    if (!waiters) {
      waiters = new Set();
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
      }, 12_000),
    };
    waiters.add(waiter);
    req.on('close', () => {
      clearTimeout(waiter.timer);
      const set = dmWaiters.get(me.userId);
      if (set) {
        set.delete(waiter);
        if (set.size === 0) dmWaiters.delete(me.userId);
      }
    });
  });

  app.get('/api/messages/:handle', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authAccount!;
    const raw = decodeURIComponent(req.params.handle || '').trim();
    const norm = raw.startsWith('@') ? raw : `@${raw}`;
    const targetId = db.handleIndex[norm.toLowerCase()];
    const target = targetId ? db.accounts[targetId] : undefined;
    if (!target) {
      res.status(404).json({ error: 'کاربر پیدا نشد.' });
      return;
    }
    const key = makeThreadKey(me.userId, target.userId);
    let dirty = false;
    const messages = db.directMessages
      .filter((m) => m.threadKey === key)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-150)
      .map((m) => {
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
          read: m.read,
        };
      });
    if (dirty) {
      // Reading the thread also clears the "new message" alerts this peer left
      // in the notification centre, so nothing stays unread after it is seen.
      for (const n of db.notifications) {
        if (!n.read && n.userId === me.userId && n.fromUserId === target.userId) {
          n.read = true;
        }
      }
      saveDb(db);
    }
    res.json({ messages });
  });

  app.post('/api/messages/:handle', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authAccount!;
    const raw = decodeURIComponent(req.params.handle || '').trim();
    const norm = raw.startsWith('@') ? raw : `@${raw}`;
    const targetId = db.handleIndex[norm.toLowerCase()];
    const target = targetId ? db.accounts[targetId] : undefined;
    if (!target) {
      res.status(404).json({ error: 'کاربر مقصد در سرور پیدا نشد.' });
      return;
    }
    if (target.userId === me.userId) {
      res.status(400).json({ error: 'امکان ارسال پیام به خودتان وجود ندارد.' });
      return;
    }

    const now = Date.now();
    const recent = (dmRateBuckets.get(me.userId) || []).filter((t) => now - t < 10_000);
    if (recent.length >= 25) {
      res.status(429).json({ error: 'تعداد پیام‌ها زیاد است؛ لطفاً چند لحظه صبر کنید.' });
      return;
    }
    recent.push(now);
    dmRateBuckets.set(me.userId, recent);

    const text = String((req.body || {}).text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
    if (!text) {
      res.status(400).json({ error: 'متن پیام نمی‌تواند خالی باشد.' });
      return;
    }

    const msg: ServerDirectMessage = {
      id: `dm_${now}_${crypto.randomBytes(4).toString('hex')}`,
      threadKey: makeThreadKey(me.userId, target.userId),
      fromUserId: me.userId,
      toUserId: target.userId,
      text,
      createdAt: now,
      read: false,
    };
    db.directMessages.push(msg);
    if (db.directMessages.length > 2500) {
      db.directMessages.splice(0, db.directMessages.length - 2500);
    }

    // Create notification so recipient sees alert even outside the Friends screen
    db.notifications.push({
      id: `ntf_dm_${now}_${crypto.randomBytes(3).toString('hex')}`,
      userId: target.userId,
      type: 'INFO',
      fromUserId: me.userId,
      fromName: me.displayName,
      message: `پیام جدید از ${me.displayName} (${me.handle}): ${text.slice(0, 80)}`,
      createdAt: now,
      read: false,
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
        read: false,
      },
    });
  });

  // ---- Live camera/voice rooms: WebRTC signaling + TURN credentials -------
  // The signaling itself is tiny (offer/answer/ICE); the media flows peer to
  // peer, or through the server's coturn (STUN/TURN 3478/5349) when NAT needs it.
  type RtcPeer = {
    peerId: string;
    userId: string;
    displayName: string;
    messages: Array<{ seq: number; from: string; data: unknown }>;
    seq: number;
    waiter?: { res: Response; timer: NodeJS.Timeout };
    lastSeen: number;
  };
  const rtcRooms = new Map<string, Map<string, RtcPeer>>();
  const rtcPrune = () => {
    const now = Date.now();
    for (const [roomId, room] of rtcRooms) {
      for (const [pid, p] of room) {
        if (now - p.lastSeen > 45_000) room.delete(pid);
      }
      if (room.size === 0) rtcRooms.delete(roomId);
    }
  };
  const rtcPruneTimer = setInterval(rtcPrune, 20_000);
  if (typeof rtcPruneTimer.unref === 'function') rtcPruneTimer.unref();

  const rtcPeersOf = (roomId: string, except?: string) =>
    Array.from(rtcRooms.get(roomId)?.values() || [])
      .filter((p) => p.peerId !== except)
      .map((p) => ({ peerId: p.peerId, userId: p.userId, displayName: p.displayName }));

  const rtcFlush = (roomId: string, peer: RtcPeer, res?: Response) => {
    const msgs = peer.messages;
    peer.messages = [];
    const payload = { messages: msgs, peers: rtcPeersOf(roomId, peer.peerId), seq: peer.seq };
    if (res) {
      try {
        res.json(payload);
      } catch {
        // client went away
      }
    }
  };

  const rtcDeliver = (roomId: string, to: string, from: string, data: unknown): boolean => {
    const peer = rtcRooms.get(roomId)?.get(to);
    if (!peer) return false;
    peer.seq += 1;
    peer.messages.push({ seq: peer.seq, from, data });
    if (peer.messages.length > 200) peer.messages.splice(0, peer.messages.length - 200);
    if (peer.waiter) {
      const w = peer.waiter;
      peer.waiter = undefined;
      clearTimeout(w.timer);
      rtcFlush(roomId, peer, w.res);
    }
    return true;
  };

  // STUN/TURN servers for the browser's RTCPeerConnection.
  // TURN credentials are ephemeral (coturn REST auth: HMAC-SHA1 of "<expiry>:<user>").
  app.get('/api/rtc/ice', requireAuth, (req: AuthedRequest, res: Response) => {
    const secret = String(process.env.TURN_SECRET || '');
    const host = String(process.env.TURN_HOST || 'shelem.ccmaker.ir');
    const tlsHost = String(process.env.TURN_TLS_HOST || 'turn.ccmaker.ir');
    const publicIp = String(process.env.TURN_PUBLIC_IP || '40.233.70.119');
    // The public domain was grey-listed by Iranian ISPs; when the page is served from
    // the bare IP (or any other hostname) only advertise IP-based STUN/TURN, otherwise
    // the browser burns seconds trying the blocked domain before failing over (which
    // showed up as "the camera didn't connect the first time").
    const reqHost = String(req.headers.host || '').toLowerCase().split(':')[0];
    const viaMainDomain = reqHost === 'shelem.ccmaker.ir';
    const iceServers: Array<Record<string, unknown>> = [];
    if (secret) {
      const ttl = 3600;
      const user = (req.authAccount?.userId || 'player').slice(0, 24);
      const username = `${Math.floor(Date.now() / 1000) + ttl}:${user}`;
      const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');
      const turnUrls = viaMainDomain
        ? [
            `turn:${host}:3478?transport=udp`,
            `turn:${host}:3478?transport=tcp`,
            `turn:${publicIp}:3478?transport=udp`,
            `turn:${publicIp}:3478?transport=tcp`,
            `turns:${tlsHost}:5349?transport=tcp`,
          ]
        : [`turn:${publicIp}:3478?transport=udp`, `turn:${publicIp}:3478?transport=tcp`];
      iceServers.push({ urls: turnUrls, username, credential });
      iceServers.push({
        urls: viaMainDomain ? [`stun:${host}:3478`, `stun:${publicIp}:3478`] : [`stun:${publicIp}:3478`],
      });
    } else {
      iceServers.push({ urls: ['stun:stun.l.google.com:19302'] });
    }
    res.json({ iceServers });
    log.log('media', 'rtc_ice', { uid: req.authAccount?.userId, turnsConfigured: Boolean(secret) }, { throttleMs: 5000 });
  });

  // LiveKit SFU JWT token minting (standard HS256 JWT; zero hardcoded secrets).
  // Enforces room mediaAllowed permission before granting publish rights.
  const b64Url = (input: Buffer | string) =>
    Buffer.from(input)
      .toString('base64')
      .replace(/=+$/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');

  const createLiveKitToken = (opts: {
    apiKey: string;
    apiSecret: string;
    identity: string;
    name: string;
    roomName: string;
    canPublish: boolean;
    canSubscribe: boolean;
    ttlSec?: number;
  }): string => {
    const now = Math.floor(Date.now() / 1000);
    const header = b64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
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
          canPublishData: opts.canPublish,
        },
      })
    );
    const sig = b64Url(
      crypto.createHmac('sha256', opts.apiSecret).update(`${header}.${payload}`).digest()
    );
    return `${header}.${payload}.${sig}`;
  };

  app.post('/api/livekit/token', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = req.authAccount!;
    const roomId = String((req.body || {}).roomId || '').trim();
    if (!roomId) {
      res.status(400).json({ error: 'شناسه اتاق لازم است.' });
      return;
    }
    const room = db.rooms[roomId];
    const match = liveMatches.get(roomId);
    const isMember = Boolean(
      room?.seats.some((s) => s.userId === account.userId) ||
        match?.seats.some((s) => s.userId === account.userId)
    );
    if (!isMember) {
      res.status(403).json({ error: 'شما عضو این میز نیستید.' });
      return;
    }
    const mediaAllowed = match
      ? Object.values(match.mediaVotes || {}).filter(Boolean).length >= 3 || Boolean(match.mediaAllowed)
      : room
      ? computeRoomMediaState(room).mediaAllowed
      : false;

    const url = String(process.env.LIVEKIT_URL || '').trim();
    const apiKey = String(process.env.LIVEKIT_API_KEY || '').trim();
    const apiSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
    if (!url || !apiKey || !apiSecret) {
      res.json({ enabled: false, canPublish: mediaAllowed });
      return;
    }
    const token = createLiveKitToken({
      apiKey,
      apiSecret,
      identity: account.userId,
      name: account.displayName || account.handle || 'بازیکن',
      roomName: `shelem_${roomId}`,
      canPublish: mediaAllowed,
      canSubscribe: true,
    });
    res.json({
      enabled: true,
      url,
      roomName: `shelem_${roomId}`,
      token,
      canPublish: mediaAllowed,
    });
    log.log('media', 'livekit_token', { roomId, uid: account.userId, canPublish: mediaAllowed });
  });

  // Join a room: registers the peer and returns the peers already inside.
  app.post('/api/rtc/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const { roomId, peerId, displayName } = (req.body || {}) as {
      roomId?: string;
      peerId?: string;
      displayName?: string;
    };
    if (!roomId || !peerId) {
      res.status(400).json({ error: 'شناسه اتاق و همتا لازم است.' });
      return;
    }
    rtcPrune();
    let room = rtcRooms.get(roomId);
    if (!room) {
      room = new Map();
      rtcRooms.set(roomId, room);
    }
    const acc = req.authAccount!;
    const name = String(displayName || acc.displayName || acc.handle || 'بازیکن');
    const prev = room.get(peerId);
    if (prev && prev.userId !== acc.userId) {
      res.status(403).json({ error: 'این شناسه همتا متعلق به کاربر دیگری است.' });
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
      lastSeen: Date.now(),
    });
    for (const p of room.values()) {
      if (p.peerId !== peerId) {
        rtcDeliver(roomId, p.peerId, peerId, {
          type: 'peer-joined',
          peer: { peerId, userId: acc.userId, displayName: name },
        });
      }
    }
    res.json({ peerId, peers });
    log.log('media', 'rtc_join', {
      roomId,
      uid: acc.userId,
      peerId,
      peers: peers.length,
    });
  });

  // Relay one signaling message (offer / answer / ICE candidate).
  app.post('/api/rtc/signal', requireAuth, (req: AuthedRequest, res: Response) => {
    const { roomId, from, to, data } = (req.body || {}) as {
      roomId?: string;
      from?: string;
      to?: string;
      data?: unknown;
    };
    if (!roomId || !from || !to) {
      res.status(400).json({ error: 'پارامترهای سیگنالینگ ناقص است.' });
      return;
    }
    const sender = rtcRooms.get(roomId)?.get(from);
    if (!sender || sender.userId !== req.authAccount!.userId) {
      res.status(403).json({ error: 'هویت فرستنده سیگنال نامعتبر است.' });
      return;
    }
    sender.lastSeen = Date.now();
    const delivered = rtcDeliver(roomId, to, from, data);
    if (!delivered) {
      log.log('media', 'rtc_signal_undelivered', { roomId, from, to, uid: req.authAccount!.userId }, { throttleMs: 1000 });
    }
    res.json({ ok: delivered });
  });

  // Long-poll: returns queued signaling messages + the current peer list.
  app.get('/api/rtc/poll', requireAuth, (req: AuthedRequest, res: Response) => {
    const roomId = String(req.query.roomId || '');
    const peerId = String(req.query.peerId || '');
    const peer = rtcRooms.get(roomId)?.get(peerId);
    if (!peer) {
      log.log('media', 'rtc_poll_gone', { roomId, peerId, uid: req.authAccount!.userId }, { throttleMs: 5000 });
      res.json({ messages: [], peers: [], gone: true });
      return;
    }
    if (peer.userId !== req.authAccount!.userId) {
      res.status(403).json({ error: 'دسترسی به این همتا مجاز نیست.' });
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
      peer.waiter = undefined;
      rtcFlush(roomId, peer, prevRes);
    }
    const timer = setTimeout(() => {
      if (peer.waiter?.res === res) {
        peer.waiter = undefined;
        rtcFlush(roomId, peer, res);
      }
    }, 12_000);
    peer.waiter = { res, timer };
    req.on('close', () => {
      if (peer.waiter?.res === res) {
        clearTimeout(peer.waiter.timer);
        peer.waiter = undefined;
      }
    });
  });

  // Leave the room and tell the others.
  app.post('/api/rtc/leave', requireAuth, (req: AuthedRequest, res: Response) => {
    const { roomId, peerId } = (req.body || {}) as { roomId?: string; peerId?: string };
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
    if (prev.userId !== req.authAccount!.userId) {
      res.status(403).json({ error: 'دسترسی به این همتا مجاز نیست.' });
      return;
    }
    if (prev.waiter) {
      clearTimeout(prev.waiter.timer);
      try {
        prev.waiter.res.json({ messages: [], peers: [], gone: true });
      } catch {
        // ignore
      }
    }
    room.delete(peerId);
    if (room.size === 0) rtcRooms.delete(roomId);
    for (const p of room.values()) {
      rtcDeliver(roomId, p.peerId, peerId, { type: 'peer-left', peerId });
    }
    log.log('media', 'rtc_leave', { roomId, uid: req.authAccount!.userId, peerId }, { throttleMs: 1000 });
    res.json({ ok: true });
  });

  // ---- Card Speed Duel (2-Player Mini-Game): server-authoritative rooms ----
  type DuelSuit = 'spades' | 'hearts' | 'clubs' | 'diamonds';
  type DuelRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';
  interface DuelCardLayout {
    id: string;
    suit: DuelSuit;
    rank: DuelRank;
    x: number; // normalized 0..1 center
    y: number; // normalized 0..1 center
    rot: number; // degrees
    z: number;
  }
  interface DuelPlayerState {
    userId: string;
    handle: string;
    displayName: string;
    avatarUrl: string;
    level: number;
    isVip: boolean;
    score: number;
    progress: number;
    wrongTaps: number;
    micOn: boolean;
    lastTapAt: number;
    lastSeen: number;
  }
  interface DuelRoundResult {
    round: number;
    points: number;
    winnerId: string;
    winnerName: string;
    finishedAt: number;
    durationMs: number;
  }
  interface DuelRoom {
    id: string;
    inviteCode: string;
    isPublic: boolean;
    hostUserId: string;
    phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
    round: number; // 1..4
    cards: DuelCardLayout[];
    sequence: string[];
    players: DuelPlayerState[];
    roundStartsAt: number;
    roundOverEndsAt: number;
    nextRoundVotes: string[];
    roundWinnerId: string | null;
    winnerId: string | null; // null = draw or unfinished
    forfeitById: string | null;
    roundHistory: DuelRoundResult[];
    rematchVotes: string[];
    version: number;
    createdAt: number;
    updatedAt: number;
    timer?: NodeJS.Timeout;
    waiters: Array<{ userId: string; res: Response; timer: NodeJS.Timeout }>;
  }

  const DUEL_SUITS_ORDER: DuelSuit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  const DUEL_RANKS_ORDER: DuelRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const DUEL_MAX_ROUNDS = 4;
  const DUEL_ROUND_OVER_MS = 15_000;
  const duelRooms = new Map<string, DuelRoom>();
  const duelCodeIndex = new Map<string, string>(); // inviteCode -> roomId

  // WebSocket sync (real-time push). REST long-poll stays as a fallback.
  registerMiniGameAccess('duel', {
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
    },
  });

  const duelSuitsForRound = (round: number): DuelSuit[] => {
    const count = Math.max(1, Math.min(DUEL_MAX_ROUNDS, Math.floor(round)));
    return DUEL_SUITS_ORDER.slice(0, count);
  };

  const duelShuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(0, i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const generateDuelDeck = (round: number): { cards: DuelCardLayout[]; sequence: string[] } => {
    const suits = duelSuitsForRound(round);
    const sequence: string[] = [];
    const raw: Array<{ id: string; suit: DuelSuit; rank: DuelRank }> = [];
    for (const suit of suits) {
      for (const rank of DUEL_RANKS_ORDER) {
        const id = `${suit}_${rank}`;
        sequence.push(id);
        raw.push({ id, suit, rank });
      }
    }
    // Jittered table grid keeps every card inside safe bounds while looking organically scattered.
    const total = raw.length;
    const cols = total <= 13 ? 4 : total <= 26 ? 5 : total <= 39 ? 6 : 7;
    const rows = Math.ceil((total + (total <= 13 ? 3 : total <= 26 ? 4 : 3)) / cols);
    const padX = total <= 13 ? 0.12 : total <= 26 ? 0.1 : 0.08;
    const padY = total <= 13 ? 0.11 : total <= 26 ? 0.095 : 0.075;
    const usableW = 1 - padX * 2;
    const usableH = 1 - padY * 2;
    const cellW = usableW / Math.max(1, cols - 1);
    const cellH = usableH / Math.max(1, rows - 1);
    const slots: Array<{ x: number; y: number }> = [];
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
    const cards: DuelCardLayout[] = duelShuffle(raw).map((c, idx) => ({
      ...c,
      x: chosenSlots[idx].x,
      y: chosenSlots[idx].y,
      rot: Math.round((Math.random() - 0.5) * (total <= 13 ? 22 : total <= 26 ? 18 : 14)),
      z: zOrder[idx],
    }));
    return { cards, sequence };
  };

  const makeDuelInviteCode = (): string => {
    for (let i = 0; i < 20; i += 1) {
      const cand = `DUEL-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      if (!duelCodeIndex.has(cand)) return cand;
    }
    return `DUEL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  };

  const makeDuelPlayer = (acc: ServerAccount): DuelPlayerState => {
    const now = Date.now();
    return {
      userId: acc.userId,
      handle: acc.handle,
      displayName: acc.displayName || acc.handle || 'بازیکن',
      avatarUrl: acc.avatarUrl || '',
      level: Number(acc.level || 1),
      isVip: Boolean(acc.isVip),
      score: 0,
      progress: 0,
      wrongTaps: 0,
      micOn: false,
      lastTapAt: 0,
      lastSeen: now,
    };
  };

  const serializeDuelRoom = (room: DuelRoom) => ({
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
      lastTapAt: p.lastTapAt,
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
    updatedAt: room.updatedAt,
  });

  const clearDuelTimer = (room: DuelRoom) => {
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = undefined;
    }
  };

  const broadcastDuel = (room: DuelRoom) => {
    room.version += 1;
    room.updatedAt = Date.now();
    const payload = { room: serializeDuelRoom(room), serverTime: room.updatedAt };
    const waiters = room.waiters.splice(0, room.waiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      try {
        w.res.json(payload);
      } catch {
        // client disconnected
      }
    }
    // Instant push to WebSocket subscribers (no extra request needed).
    publishMiniGame('duel', room.id, payload.room, payload.serverTime);
  };

  const startDuelRoundCountdown = (room: DuelRoom, roundNum: number) => {
    clearDuelTimer(room);
    const { cards, sequence } = generateDuelDeck(roundNum);
    room.round = roundNum;
    room.cards = cards;
    room.sequence = sequence;
    room.roundWinnerId = null;
    room.roundOverEndsAt = 0;
    room.nextRoundVotes = [];
    room.phase = 'countdown';
    room.roundStartsAt = Date.now() + 3000;
    for (const p of room.players) {
      p.progress = 0;
      p.wrongTaps = 0;
      p.lastTapAt = 0;
    }
    broadcastDuel(room);
    const roomId = room.id;
    room.timer = setTimeout(() => {
      const active = duelRooms.get(roomId);
      if (!active || active.phase !== 'countdown') return;
      active.phase = 'playing';
      active.timer = undefined;
      broadcastDuel(active);
      // [DUEL-TEST-BOT START]
      kickDuelBotIfPresent(active.id);
      // [DUEL-TEST-BOT END]
    }, 3000);
    if (typeof room.timer.unref === 'function') room.timer.unref();
  };

  // Shared server-authoritative tap resolver (used by both real players and the test bot).
  const applyDuelTap = (
    room: DuelRoom,
    player: DuelPlayerState,
    cleanCardId: string,
    roundNum: number
  ): { accepted: boolean; roundWon: boolean; expectedCardId?: string | null } => {
    if (room.phase !== 'playing' || Number(roundNum) !== room.round) {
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
        durationMs: Math.max(0, now - room.roundStartsAt),
      });
      clearDuelTimer(room);
      // [DUEL-TEST-BOT START]
      clearDuelBotTimer(room.id);
      // [DUEL-TEST-BOT END]

      if (room.round >= DUEL_MAX_ROUNDS) {
        room.phase = 'finished';
        room.rematchVotes = [];
        const [p0, p1] = room.players;
        if (p0 && p1) {
          room.winnerId =
            p0.score > p1.score ? p0.userId : p1.score > p0.score ? p1.userId : null;
        } else {
          room.winnerId = player.userId;
        }
        broadcastDuel(room);
      } else {
        room.phase = 'round_over';
        room.nextRoundVotes = [];
        room.roundOverEndsAt = Date.now() + DUEL_ROUND_OVER_MS;
        const nextRound = room.round + 1;
        const rid = room.id;
        broadcastDuel(room);
        room.timer = setTimeout(() => {
          const active = duelRooms.get(rid);
          if (!active || active.phase !== 'round_over' || active.players.length < 2) return;
          startDuelRoundCountdown(active, nextRound);
        }, DUEL_ROUND_OVER_MS);
        if (typeof room.timer.unref === 'function') room.timer.unref();
      }
      return { accepted: true, roundWon: true };
    }

    broadcastDuel(room);
    return { accepted: true, roundWon: false };
  };

  // [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
  const kickDuelBotIfPresent = (roomId: string) => {
    scheduleDuelBotStep({
      roomId,
      getRoom: () => duelRooms.get(roomId),
      onBotTap: (cardId, roundNum) => {
        const active = duelRooms.get(roomId);
        if (!active || active.phase !== 'playing') return;
        const bot = active.players.find((p) => isDuelBotUserId(p.userId));
        if (!bot) return;
        const result = applyDuelTap(active, bot, cardId, roundNum);
        if (result.accepted && !result.roundWon && active.phase === 'playing') {
          kickDuelBotIfPresent(roomId);
        }
      },
    });
  };
  // [DUEL-TEST-BOT END]

  const duelPrune = () => {
    const now = Date.now();
    for (const [id, room] of duelRooms) {
      const maxIdle = room.phase === 'waiting' ? 5 * 60_000 : 20 * 60_000;
      if (now - room.updatedAt > maxIdle) {
        clearDuelTimer(room);
        // [DUEL-TEST-BOT START]
        clearDuelBotTimer(id);
        // [DUEL-TEST-BOT END]
        for (const w of room.waiters.splice(0, room.waiters.length)) {
          clearTimeout(w.timer);
          try {
            w.res.json({ gone: true });
          } catch {
            // ignore
          }
        }
        closeMiniGameRoom('duel', id);
        duelCodeIndex.delete(room.inviteCode);
        duelRooms.delete(id);
      }
    }
  };
  const duelPruneTimer = setInterval(duelPrune, 30_000);
  if (typeof duelPruneTimer.unref === 'function') duelPruneTimer.unref();

  const createDuelRoomInternal = (host: ServerAccount, isPublic: boolean): DuelRoom => {
    const now = Date.now();
    const id = `duel_${now}_${crypto.randomBytes(3).toString('hex')}`;
    const inviteCode = makeDuelInviteCode();
    const room: DuelRoom = {
      id,
      inviteCode,
      isPublic,
      hostUserId: host.userId,
      phase: 'waiting',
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
      waiters: [],
    };
    duelRooms.set(id, room);
    duelCodeIndex.set(inviteCode, id);
    return room;
  };

  const joinDuelRoomPlayer = (room: DuelRoom, acc: ServerAccount): boolean => {
    const existing = room.players.find((p) => p.userId === acc.userId);
    if (existing) {
      existing.displayName = acc.displayName || existing.displayName;
      existing.avatarUrl = acc.avatarUrl || existing.avatarUrl;
      existing.lastSeen = Date.now();
      return true;
    }
    if (room.players.length >= 2 || room.phase !== 'waiting') return false;
    room.players.push(makeDuelPlayer(acc));
    startDuelRoundCountdown(room, 1);
    return true;
  };

  // 1) Quick match with a random waiting player, or create a public room & wait.
  app.post('/api/duel/matchmake', requireAuth, (req: AuthedRequest, res: Response) => {
    duelPrune();
    const acc = req.authAccount!;
    // Rejoin own active waiting public room if still open
    for (const room of duelRooms.values()) {
      if (room.isPublic && room.phase === 'waiting' && room.players.some((p) => p.userId === acc.userId)) {
        res.json({ room: serializeDuelRoom(room), matched: false });
        return;
      }
    }
    // Find an open public room created by someone else
    const open = Array.from(duelRooms.values())
      .filter(
        (r) =>
          r.isPublic &&
          r.phase === 'waiting' &&
          r.players.length === 1 &&
          r.players[0].userId !== acc.userId &&
          Date.now() - r.updatedAt < 4 * 60_000
      )
      .sort((a, b) => a.createdAt - b.createdAt)[0];

    if (open) {
      joinDuelRoomPlayer(open, acc);
      log.log('room', 'duel_matched', { roomId: open.id, uid: acc.userId });
      res.json({ room: serializeDuelRoom(open), matched: true });
      return;
    }

    const created = createDuelRoomInternal(acc, true);
    log.log('room', 'duel_queue_created', { roomId: created.id, uid: acc.userId });
    res.json({ room: serializeDuelRoom(created), matched: false });
  });

  // 2) Create a private challenge room for sharing with a friend.
  app.post('/api/duel/create', requireAuth, (req: AuthedRequest, res: Response) => {
    duelPrune();
    const acc = req.authAccount!;
    const room = createDuelRoomInternal(acc, false);
    log.log('room', 'duel_private_created', { roomId: room.id, code: room.inviteCode, uid: acc.userId });
    res.json({ room: serializeDuelRoom(room) });
  });

  // 3) Join a room by inviteCode or roomId.
  app.post('/api/duel/join', requireAuth, (req: AuthedRequest, res: Response) => {
    duelPrune();
    const acc = req.authAccount!;
    const body = (req.body || {}) as { inviteCode?: string; roomId?: string };
    const rawCode = String(body.inviteCode || '').trim().toUpperCase();
    const rawRoomId = String(body.roomId || '').trim().replace(/^duel:/, '');
    const roomId = rawRoomId || duelCodeIndex.get(rawCode) || '';
    const room = roomId ? duelRooms.get(roomId) : undefined;
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد یا بسته شده است.' });
      return;
    }
    if (!joinDuelRoomPlayer(room, acc)) {
      res.status(409).json({ error: 'این اتاق دوئل پر شده یا شروع شده است.' });
      return;
    }
    log.log('room', 'duel_joined', { roomId: room.id, uid: acc.userId });
    res.json({ room: serializeDuelRoom(room) });
  });

  // 4) Fetch current room snapshot.
  app.get('/api/duel/rooms/:roomId', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const me = room.players.find((p) => p.userId === acc.userId);
    if (!me) {
      res.status(403).json({ error: 'شما عضو این اتاق دوئل نیستید.' });
      return;
    }
    me.lastSeen = Date.now();
    res.json({ room: serializeDuelRoom(room) });
  });

  // 5) Real-time long-poll waiting for the next state version.
  app.get('/api/duel/rooms/:roomId/wait', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.json({ gone: true });
      return;
    }
    const acc = req.authAccount!;
    const me = room.players.find((p) => p.userId === acc.userId);
    if (!me) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    me.lastSeen = Date.now();
    const clientVersion = Number(req.query.version || 0);
    if (!Number.isFinite(clientVersion) || clientVersion < room.version) {
      res.json({ room: serializeDuelRoom(room), serverTime: Date.now() });
      return;
    }
    // Replace any stale waiter from the same user
    room.waiters = room.waiters.filter((w) => {
      if (w.userId === acc.userId) {
        clearTimeout(w.timer);
        try {
          w.res.json({ room: serializeDuelRoom(room), serverTime: Date.now(), unchanged: true });
        } catch {
          // ignore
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
        // ignore
      }
    }, 15_000);
    room.waiters.push({ userId: acc.userId, res, timer });
    req.on('close', () => {
      clearTimeout(timer);
      room.waiters = room.waiters.filter((w) => w.res !== res);
    });
  });

  // 6) Server-authoritative card tap.
  app.post('/api/duel/rooms/:roomId/tap', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: 'شما عضو این بازی نیستید.' });
      return;
    }
    player.lastSeen = Date.now();
    const { cardId, round } = (req.body || {}) as { cardId?: string; round?: number };
    const result = applyDuelTap(room, player, String(cardId || '').trim(), Number(round));
    res.json({
      accepted: result.accepted,
      roundWon: result.roundWon,
      ...(result.expectedCardId !== undefined ? { expectedCardId: result.expectedCardId } : {}),
      room: serializeDuelRoom(room),
    });
  });

  // [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
  app.post('/api/duel/test-bot', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!isDuelTestBotEnabled()) {
      res.status(404).json({ error: 'حالت تست بات غیرفعال است.' });
      return;
    }
    duelPrune();
    const acc = req.authAccount!;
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
      lastSeen: Date.now(),
    });
    startDuelRoundCountdown(room, 1);
    log.log('room', 'duel_test_bot_started', { roomId: room.id, uid: acc.userId });
    res.json({ room: serializeDuelRoom(room) });
  });
  // [DUEL-TEST-BOT END]

  // 7) Toggle microphone state indicator (actual voice audio flows over /api/rtc/* mesh).
  app.post('/api/duel/rooms/:roomId/mic', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    player.micOn = Boolean((req.body || {}).micOn);
    player.lastSeen = Date.now();
    broadcastDuel(room);
    res.json({ ok: true, room: serializeDuelRoom(room) });
  });

  // 8) Request rematch after match completes.
  app.post('/api/duel/rooms/:roomId/rematch', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    if (room.phase !== 'finished' || room.players.length < 2) {
      res.status(409).json({ error: 'بازی مجدد در حال حاضر ممکن نیست.' });
      return;
    }
    if (!room.rematchVotes.includes(acc.userId)) {
      room.rematchVotes.push(acc.userId);
    }
    // [DUEL-TEST-BOT START] Auto-accept rematch when playing the test bot
    const botInRoom = room.players.find((p) => isDuelBotUserId(p.userId));
    if (botInRoom && !room.rematchVotes.includes(botInRoom.userId)) {
      room.rematchVotes.push(botInRoom.userId);
    }
    // [DUEL-TEST-BOT END]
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

  // 8b) Vote to skip the 15s round rest and advance immediately when both players agree.
  app.post('/api/duel/rooms/:roomId/next-round', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    const player = room.players.find((p) => p.userId === acc.userId);
    if (!player) {
      res.status(403).json({ error: 'دسترسی مجاز نیست.' });
      return;
    }
    player.lastSeen = Date.now();
    if (room.phase !== 'round_over' || room.round >= DUEL_MAX_ROUNDS || room.players.length < 2) {
      res.json({ room: serializeDuelRoom(room) });
      return;
    }
    if (!room.nextRoundVotes.includes(acc.userId)) {
      room.nextRoundVotes.push(acc.userId);
    }
    // [DUEL-TEST-BOT START] Practice bot agrees immediately once the player opts to skip rest
    const botInRoom = room.players.find((p) => isDuelBotUserId(p.userId));
    if (botInRoom && !room.nextRoundVotes.includes(botInRoom.userId)) {
      room.nextRoundVotes.push(botInRoom.userId);
    }
    // [DUEL-TEST-BOT END]
    if (room.nextRoundVotes.length >= 2) {
      clearDuelTimer(room);
      startDuelRoundCountdown(room, room.round + 1);
    } else {
      broadcastDuel(room);
    }
    res.json({ room: serializeDuelRoom(room) });
  });

  // 9) Leave room (forfeits if match is active).
  app.post('/api/duel/rooms/:roomId/leave', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    // [DUEL-TEST-BOT START]
    clearDuelBotTimer(room.id);
    // [DUEL-TEST-BOT END]
    const acc = req.authAccount!;
    const idx = room.players.findIndex((p) => p.userId === acc.userId);
    if (idx === -1) {
      res.json({ ok: true });
      return;
    }
    clearDuelTimer(room);
    if (room.phase === 'waiting' || room.players.length <= 1) {
      for (const w of room.waiters.splice(0, room.waiters.length)) {
        clearTimeout(w.timer);
        try {
          w.res.json({ gone: true });
        } catch {
          // ignore
        }
      }
      closeMiniGameRoom('duel', room.id);
      duelCodeIndex.delete(room.inviteCode);
      duelRooms.delete(room.id);
      res.json({ ok: true });
      return;
    }
    const remaining = room.players.find((p) => p.userId !== acc.userId);
    if (room.phase !== 'finished' && remaining) {
      room.phase = 'finished';
      room.winnerId = remaining.userId;
      room.forfeitById = acc.userId;
    }
    broadcastDuel(room);
    res.json({ ok: true });
  });

  // 10) Invite a friend directly via in-app notification bell.
  app.post('/api/duel/rooms/:roomId/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const room = duelRooms.get(String(req.params.roomId || ''));
    if (!room) {
      res.status(404).json({ error: 'اتاق دوئل پیدا نشد.' });
      return;
    }
    const acc = req.authAccount!;
    if (!room.players.some((p) => p.userId === acc.userId)) {
      res.status(403).json({ error: 'شما عضو این اتاق دوئل نیستید.' });
      return;
    }
    const { handle, userId } = (req.body || {}) as { handle?: string; userId?: string };
    let target: ServerAccount | undefined;
    if (userId) target = db.accounts[String(userId)];
    else if (handle) {
      const raw = String(handle).trim();
      const norm = raw.startsWith('@') ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      target = id ? db.accounts[id] : undefined;
    }
    if (!target) {
      res.status(404).json({ error: 'کاربر پیدا نشد.' });
      return;
    }
    if (target.userId === acc.userId) {
      res.status(400).json({ error: 'نمی‌توانید خودتان را دعوت کنید.' });
      return;
    }
    if (!inviteAllowedByPolicy(target, acc)) {
      res.status(403).json({ error: 'این کاربر اجازه دعوت را باز نگذاشته است.' });
      return;
    }
    const notified = notifyAllowedByPolicy(target, acc);
    if (notified) {
      pushNotification(target.userId, {
        type: 'TABLE_INVITE',
        fromUserId: acc.userId,
        fromName: acc.displayName,
        roomId: `duel:${room.id}`,
        roomTitle: 'دوئل سرعت کارت',
        message: `${acc.displayName} شما را به دوئل سرعت کارت دعوت کرد! (کد: ${room.inviteCode})`,
      });
      saveDb(db);
    }
    res.json({ ok: true, notified, target: { userId: target.userId, handle: target.handle } });
  });

  // ---------------- Pin Wheel Duel (2-Player Real-Time Turn-Based Mini-Game) ----------------
  registerPinWheelRoutes(app, {
    requireAuth,
    findAccountById: (uid) => {
      const a = db.accounts[uid];
      return a
        ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip }
        : null;
    },
    findAccountByHandle: (handle) => {
      const raw = String(handle).trim();
      const norm = raw.startsWith('@') ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      const a = id ? db.accounts[id] : undefined;
      return a
        ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip }
        : null;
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
      log.log('room', event, data || {});
    },
  });

  // ---------------- Backgammon Duel (2-Player Real-Time Turn-Based Mini-Game) ----------------
  registerBackgammonRoutes(app, {
    requireAuth,
    findAccountById: (uid) => {
      const a = db.accounts[uid];
      return a
        ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip }
        : null;
    },
    findAccountByHandle: (handle) => {
      const raw = String(handle).trim();
      const norm = raw.startsWith('@') ? raw : `@${raw}`;
      const id = db.handleIndex[norm.toLowerCase()];
      const a = id ? db.accounts[id] : undefined;
      return a
        ? { userId: a.userId, handle: a.handle, displayName: a.displayName, avatarUrl: a.avatarUrl, level: a.level, isVip: a.isVip }
        : null;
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
      log.log('room', event, data || {});
    },
  });

  const publicAssetsDir = path.resolve(APP_ROOT, 'public/assets');
  app.use(
    '/assets',
    express.static(publicAssetsDir, {
      maxAge: '365d',
      immutable: true,
      setHeaders: (res, filePath) => {
        // The asset manifest is versioned by content, not by URL, so it must never
        // be served from a stale HTTP cache (otherwise clients keep downloading the
        // file list of an old release).
        if (filePath.endsWith('asset-manifest.json')) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          return;
        }
        // Custom avatars are replaced in place under a stable URL.
        if (filePath.includes(`${path.sep}uploads${path.sep}`)) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          return;
        }
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    })
  );

  app.use(
    '/mediapipe',
    express.static(path.resolve(APP_ROOT, 'public/mediapipe'), {
      maxAge: '365d',
      immutable: true,
      setHeaders: (res, filePath) => {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        if (filePath.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
        } else if (filePath.endsWith('.js')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        } else if (filePath.endsWith('.task')) {
          res.setHeader('Content-Type', 'application/octet-stream');
        }
      },
    })
  );

  app.use(
    '/models',
    express.static(path.resolve(APP_ROOT, 'public/models'), {
      maxAge: '365d',
      immutable: true,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    })
  );

  // 16. Vite dev middleware or production static serving
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(APP_ROOT, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (/\.(png|jpe?g|webp|svg|woff2?|wasm|task)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Safe error handler (never leaks stack traces to clients)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'ساختار داده ارسالی (JSON) معتبر نیست.' });
      return;
    }
    const msg = err instanceof Error ? err.message : 'unknown';
    log.log('support', 'unhandled_error', {
      ...reqMeta(_req),
      message: msg,
      stack: err instanceof Error && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : undefined,
    });
    console.error('Unhandled server error:', msg);
    res.status(500).json({ error: 'خطای داخلی سرور. لطفاً دوباره تلاش کنید.' });
  });

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tjoker server running on http://0.0.0.0:${PORT}`);
    log.log('dev', 'server_started', {
      port: PORT,
      channels: log.config.channels,
      logDir: log.dir,
    });
  });
  // Real-time push for the 2-player mini-games (Tjoker Archer / Card Speed Duel).
  // Same sessions table as the REST API; the token is sent in the first message, not the URL.
  attachMiniGameWebSocket(httpServer, {
    resolveUserId: (token: string) => {
      const session = db.sessions[token];
      if (!session || session.expiresAt <= Date.now()) return null;
      const account = db.accounts[session.userId];
      if (!account) return null;
      return account.userId;
    },
    log: (event, data) => log.log('dev', event, data, { throttleMs: 2000 }),
  });
}

startServer().catch((err) => {
  log.log('support', 'server_start_failed', { message: err instanceof Error ? err.message : String(err) });
  console.error('Failed to start server:', err);
  process.exit(1);
});
