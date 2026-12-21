export type AppScreen =
  | 'LOGIN'
  | 'HOME'
  | 'TABLES'
  | 'MATCHMAKING'
  | 'GAME'
  | 'LEAGUES'
  | 'MARKET'
  | 'FRIENDS'
  | 'REWARDS'
  | 'PROFILE';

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

export type VipSkinId =
  | 'none'
  | 'gold_shades'
  | 'thug_glasses'
  | 'heart_glasses'
  | 'cyber_visor';

export interface VipSkin {
  id: VipSkinId;
  name: string;
  description: string;
  priceCoins: number;
  priceUsdt?: number;
  vipOnly: boolean;
  badge?: string;
}

export interface UserProfile {
  id: string;
  displayName: string;
  fullName: string;
  handle: string;
  email: string;
  isGuest: boolean;
  isVip: boolean;
  level: number;
  xp: number;
  xpNext: number;
  coins: number;
  usdt: number;
  referralCode: string;
  referralCount: number;
  referralEarnings: number;
  phone: string;
  phoneVerified: boolean;
  countryCode: string;
  conductScore: number;
  friendsCount: number;
  gamesPlayed: number;
  wins: number;
  shelemCount: number;
  leagueRank: number;
  bio: string;
  avatarUrl?: string;
  activeSkin: VipSkinId;
  ownedSkins: VipSkinId[];
  allowFriendSpectate?: boolean;
  privacyHidePhone?: boolean;
  privacyHideEmail?: boolean;
  privacyHideFullName?: boolean;
  invitePolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
  dailyStreakDay?: number;
  dailyClaimedDays?: number[];
  lastDailyClaimDate?: string | null;
  lastPlayedDate?: string | null;
  trialSkinId?: VipSkinId | null;
  trialSkinExpiresAt?: number | null;
  vipExpiresAt?: number | null;
  defaultWins?: number;
  defaultLosses?: number;
  leaguePointsWeekly?: number;
  leaguePointsMonthly?: number;
  leaguePointsSeasonal?: number;
  verifiedReferrals?: number;
  pendingReferrals?: number;
  unlockedHonors?: HonorId[];
  claimedHonorRewards?: HonorId[];
}

export type LeaguePeriod = 'weekly' | 'monthly' | 'seasonal';

export type HonorId =
  | 'loyal_friend'
  | 'wins_100'
  | 'wins_500'
  | 'wins_1000'
  | 'champ_weekly'
  | 'champ_monthly'
  | 'champ_seasonal';

export interface HonorDefinition {
  id: HonorId;
  title: string;
  medalImg: string;
  description: string;
  target: number;
  unitLabel: string;
  rewardCoins?: number;
  metric: 'verifiedReferrals' | 'defaultWins' | 'champWeekly' | 'champMonthly' | 'champSeasonal';
}

export type LeagueSduiSectionId =
  | 'announcement'
  | 'milestone'
  | 'hero_prize'
  | 'my_status'
  | 'tiers'
  | 'leaderboard';

export interface ServerDrivenLeagueConfig {
  schemaVersion: string;
  updatedAt: number;
  period: LeaguePeriod;
  seasonId: string;
  title: string;
  subtitle: string;
  prizeUsdt: number;
  secondsLeft: number;
  theme: {
    accentColor: string;
    highlightColor: string;
    badgeBg: string;
  };
  announcement: {
    visible: boolean;
    title: string;
    body: string;
  };
  milestone: {
    visible: boolean;
    label: string;
    currentInstalls: number;
    targetInstalls: number;
  };
  tabs: Array<{
    id: LeaguePeriod;
    label: string;
    prizeUsdt: number;
  }>;
  sections: Array<{
    id: LeagueSduiSectionId;
    visible: boolean;
    order: number;
  }>;
  tiers: Array<{
    name: string;
    img: string;
    range: string;
  }>;
  myStats: {
    rank: number;
    points: number;
    defaultWins: number;
    defaultLosses: number;
  };
  leaderboard: LeagueEntry[];
}

export type MarketSduiSectionId =
  | 'banner'
  | 'vip_packs'
  | 'coin_packs'
  | 'ar_preview'
  | 'eyewear'
  | 'card_backs';

export interface MarketSduiCoinPack {
  id: string;
  title: string;
  coins: number;
  usdtCost: number;
  badge?: string;
  highlight?: boolean;
}

export interface MarketSduiVipPack {
  id: string;
  title: string;
  days: number;
  priceCoins: number;
  priceUsdt: number;
  badge?: string;
  highlight?: boolean;
  perks: string;
}

export interface ServerDrivenMarketConfig {
  schemaVersion: string;
  updatedAt: number;
  title: string;
  subtitle: string;
  defaultTab: 'store' | 'p2p';
  adRewardCoins: number;
  theme: {
    accentColor: string;
    highlightBg: string;
    bannerBorder: string;
  };
  tabs: {
    storeLabel: string;
    p2pLabel: string;
    p2pEnabled: boolean;
  };
  banner: {
    visible: boolean;
    badge?: string;
    title: string;
    subtitle: string;
    ctaLabel: string;
    ctaAction: 'FIAT' | 'P2P' | 'AD';
  };
  sections: Array<{
    id: MarketSduiSectionId;
    visible: boolean;
    order: number;
    title?: string;
    subtitle?: string;
  }>;
  coinPacks: MarketSduiCoinPack[];
  vipPacks?: MarketSduiVipPack[];
  skins: Array<VipSkin & { badge?: string }>;
}

export type SpinPrizeType = 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D';

export interface SpinPrize {
  id: string;
  label: string;
  type: SpinPrizeType;
  value: number;
  color: string;
}

export interface P2POrder {
  id: string;
  sellerUserId: string;
  sellerHandle: string;
  sellerName: string;
  side: 'SELL' | 'BUY';
  asset: 'COINS' | 'USDT';
  amount: number;
  pricePerUnitToman: number;
  totalPriceToman: number;
  discountPercent: number;
  note?: string;
  status: 'OPEN' | 'COMPLETED' | 'CANCELLED';
  createdAt: number;
}

export interface PricingRateInfo {
  coinsPerUsdt: number;
  tomanPerUsdt: number;
  tomanPerCoin: number;
  updatedAt: number;
  source: 'FIXED_CONFIG' | 'LIVE_API';
}

export type TableThemeId = 'emerald' | 'sapphire' | 'obsidian';
export type CameraQuality = '480p' | '720p';
export type AppLanguage = 'fa' | 'en';

export interface ServerTransaction {
  id: string;
  blockHeight: number;
  txHash: string;
  timestamp: number;
  dateFa: string;
  type: string;
  titleFa: string;
  currency: 'COINS' | 'USDT';
  amountDelta: number;
  fee: number;
  counterparty: string;
  direction: 'IN' | 'OUT';
  note?: string;
  status: 'CONFIRMED';
}

export type MediaRuleMode = 'REQUIRED' | 'OFF' | 'OPTIONAL';
export type TableCurrencyMode = 'COINS' | 'USDT' | 'EITHER';

export interface TableTier {
  id: string;
  title: string;
  subtitle: string;
  currency: 'COINS' | 'USDT';
  entryFee: number;
  prizePool: number;
  jokerMode: boolean;
  requiresCameraMic: boolean;
  mediaMode?: MediaRuleMode;
  targetScore?: number;
  currencyMode?: TableCurrencyMode;
  equivalentCoins?: number;
  equivalentUsdt?: number;
  antiCheat?: boolean;
  inviteCode?: string;
  playersOnline: number;
  maxPlayers: number;
  featured?: boolean;
  theme: 'emerald' | 'gold' | 'teal' | 'bronze';
  password?: string;
  isHost?: boolean;
  isPublic?: boolean;
}

export interface TrickMoveLog {
  trickNumber: number;
  winnerName: string;
  winnerSeat?: number;
  pointsEarned: number;
  cards: { seat?: number; playerName: string; cardLabel: string; card?: Card }[];
}

export interface MatchHistoryItem {
  id: string;
  dateLabel: string;
  tableName: string;
  modeLabel: string;
  result: 'WIN' | 'LOSS';
  myScore: number;
  opponentScore: number;
  potDelta: number;
  currency: 'COINS' | 'USDT';
  wasShelem: boolean;
  aiTakeoverUsed: boolean;
  videoAuditId: string;
  trumpSuit?: Suit;
  antiCheat?: boolean;
  practiceMode?: 'offline' | 'online';
  bidderSeat?: number;
  contractBid?: number;
  moves: TrickMoveLog[];
}

export interface FriendItem {
  id: string;
  name: string;
  handle: string;
  avatarUrl?: string;
  level: number;
  isVip: boolean;
  status: 'online' | 'in_game' | 'offline';
  lastMessage: string;
  lastTime: string;
  unread: number;
  avatarSeed: string;
  phoneVerified?: boolean;
  gamesPlayed?: number;
  wins?: number;
  shelemCount?: number;
}

export interface LeagueEntry {
  rank: number;
  name: string;
  handle: string;
  points: number;
  shelems: number;
  winRate: number;
  prizeUsdt: number;
  isVip: boolean;
  isMe?: boolean;
}

export interface AppNotificationItem {
  id: string;
  category: 'app' | 'system';
  title: string;
  body: string;
  timeLabel: string;
  read: boolean;
  targetScreen?: AppScreen;
  /** Server-side table invitation (accept / decline buttons in the notifications sheet). */
  inviteType?: 'TABLE_INVITE';
  roomId?: string;
  roomTitle?: string;
  inviteSeat?: number;
  fromName?: string;
}

export interface FriendRequestItem {
  id: string;
  name: string;
  handle: string;
  level: number;
  timeLabel: string;
}
