export type BaseSuit = 'hearts' | 'spades' | 'diamonds' | 'clubs';
export type Suit = BaseSuit | 'joker';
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

export type VipSkinId =
  | 'none'
  | 'gold_shades'
  | 'thug_glasses'
  | 'heart_glasses'
  | 'cyber_visor';

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
  points: number;
}

export interface UserAccount {
  userId: string;
  handle: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  phone?: string;
  phoneVerified?: boolean;
  walletAddress: string;
  coins: number;
  usdt: number;
  isVip: boolean;
  vipExpiresAt?: number | null;
  level: number;
  xp: number;
  xpNext: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  shelemCount: number;
  allowFriendSpectate?: boolean;
  privacyHidePhone?: boolean;
  privacyHideEmail?: boolean;
  privacyHideFullName?: boolean;
  invitePolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
  ownedSkins?: string[];
  activeSkin?: VipSkinId;
  trialSkinId?: VipSkinId | null;
  trialSkinExpiresAt?: number | null;
  dailyStreakDay?: number;
  dailyClaimedDays?: number[];
  lastDailyClaimDate?: string | null;
  lastPlayedDate?: string | null;
  dailyClaimedToday?: boolean;
  canSpinToday?: boolean;
  adRespinCredits?: number;
  verifiedReferrals?: number;
  pendingReferrals?: number;
  referralCode?: string;
  referralEarnings?: number;
  isGuest?: boolean;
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
  lastMessageAt: number;
  unread: number;
  avatarSeed: string;
  phoneVerified?: boolean;
  gamesPlayed?: number;
  wins?: number;
  shelemCount?: number;
}

export interface DirectMessage {
  id: string;
  fromUserId: string;
  toUserId: string;
  fromMe?: boolean;
  fromHandle?: string;
  fromName?: string;
  text: string;
  createdAt: number;
  time: string;
  read?: boolean;
}

export interface PublicProfile {
  id: string;
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  phoneVerified: boolean;
  gamesPlayed: number;
  wins: number;
  losses: number;
  shelemCount: number;
  status: 'in_game' | 'online' | 'recent' | 'offline';
  isFriend: boolean;
}

export type GameType = 'shelem' | 'hokm';
export type RuleVoteChoice = 'joker' | 'classic';
export type HokmKotType = 'none' | 'kot' | 'separeh_kot';

export interface TableTier {
  id: string;
  title: string;
  subtitle: string;
  gameType?: GameType;
  currency: 'COINS' | 'USDT';
  currencyMode?: 'COINS' | 'USDT' | 'EITHER';
  entryFee: number;
  equivalentCoins?: number;
  equivalentUsdt?: number;
  prizePool: number;
  jokerMode: boolean;
  requiresCameraMic?: boolean;
  mediaMode?: 'OPTIONAL' | 'REQUIRED' | 'OFF';
  targetScore: number;
  targetRounds?: number;
  antiCheat?: boolean;
  inviteCode?: string;
  isHost?: boolean;
  isPublic?: boolean;
  isCustom?: boolean;
  playersOnline?: number;
  maxPlayers?: number;
  theme?: 'emerald' | 'gold' | 'bronze';
}

export interface TierSummary {
  waiting: number;
  players: number;
  playing: number;
}

export interface RoomSeat {
  seat: number;
  userId: string | null;
  name: string;
  handle: string;
  avatarUrl?: string;
  level?: number;
  isVip?: boolean;
  pingMs?: number;
  ready: boolean;
  ruleVote?: RuleVoteChoice | null;
  mediaVote?: boolean;
  invitedUserId?: string | null;
  invitedBy?: string | null;
  invitedName?: string;
  invitedHandle?: string;
}

export interface RoomChatMessage {
  id: string;
  userId: string;
  sender: string;
  text: string;
  time: string;
  kind: 'chat' | 'join' | 'ready' | 'kick' | 'rule';
}

export interface RoomView {
  id: string;
  tierId: string;
  title: string;
  gameType?: GameType;
  entryCoins: number;
  entryUsdt: number;
  currency: 'COINS' | 'USDT';
  isPractice?: boolean;
  isPrivate?: boolean;
  isCustom?: boolean;
  inviteCode: string;
  hostUserId: string;
  seatInviters?: Record<string, string>;
  jokerMode?: boolean;
  ruleVotes?: Record<string, RuleVoteChoice>;
  ruleVoteCounts?: { joker: number; classic: number };
  ruleTieBreakerNote?: string | null;
  ruleLockedByMajority?: RuleVoteChoice | null;
  allowMedia?: boolean;
  mediaVotes?: Record<string, boolean>;
  mediaConsentCount?: number;
  mediaRequiredCount?: number;
  mediaAllowed?: boolean;
  targetScore?: number;
  targetRounds?: number;
  antiCheat?: boolean;
  seats: RoomSeat[];
  messages: RoomChatMessage[];
  occupied?: number;
  readyDeadline?: number;
  status: 'waiting' | 'playing' | 'closed';
}

export interface LiveMatchSeat {
  seat: number;
  userId: string;
  name: string;
  handle: string;
  avatarUrl?: string;
  level?: number;
  isVip?: boolean;
  mediaVote?: boolean;
  pingMs?: number;
}

export interface LiveMatchView {
  roomId: string;
  tierId: string;
  title: string;
  gameType?: GameType;
  jokerMode: boolean;
  antiCheat?: boolean;
  mediaAllowed?: boolean;
  mediaVotes?: Record<string, boolean>;
  mediaConsentCount?: number;
  mediaRequiredCount?: number;
  myMediaVote?: boolean;
  currency: 'COINS' | 'USDT';
  entryCoins: number;
  entryUsdt: number;
  targetScore: number;
  targetRounds?: number;
  phase: 'BIDDING' | 'KITTY_DISCARD' | 'HOKM_TRUMP' | 'PLAYING' | 'HAND_OVER' | 'MATCH_OVER' | 'FINISHED';
  status: string;
  roundNumber: number;
  dealerSeat: number;
  turnSeat: number;
  turnSecondsLeft: number;
  turnLimitSeconds: number;
  bidderSeat: number | null;
  hakemSeat?: number | null;
  currentBid: number;
  passedSeats: number[];
  seatBids: Record<number, string>;
  trumpSuit: BaseSuit | null;
  myHand: Card[];
  handCounts: number[];
  kitty: Card[];
  kittySize: number;
  trickCards: Array<{ seat: number; card: Card }>;
  tricksPlayed: number;
  myTricks: number;
  oppTricks: number;
  myScore: number;
  oppScore: number;
  myCumulative: number;
  oppCumulative: number;
  myRounds?: number;
  oppRounds?: number;
  lastTrickWinnerSeat: number | null;
  lastCompletedTrick: {
    cards: Array<{ seat: number; card: Card }>;
    winnerSeat: number;
    points: number;
    at: number;
  } | null;
  lastHandSummary: {
    bidderSeat: number;
    bid: number;
    made: boolean;
    wasShelem: boolean;
    kotType?: HokmKotType;
    winnerIsMe?: boolean;
    roundsAwarded?: number;
    myDelta: number;
    oppDelta: number;
  } | null;
  ruleTieBreaker?: {
    winnerSeat: number;
    winnerName: string;
    aceCard: Card;
    chosenJokerMode: boolean;
  } | null;
  winnerIsMe: boolean | null;
  nextHandReadySeats: number[];
  seats: LiveMatchSeat[];
  chat: Array<{ id: string; seat: number; sender: string; text: string; time: string }>;
  updatedAt: number;
}

export interface NotificationItem {
  id: string;
  type: 'TABLE_INVITE' | 'INFO';
  fromName?: string;
  roomId?: string;
  roomTitle?: string;
  seat?: number;
  message: string;
  createdAt: number;
  read: boolean;
}

export interface TransactionItem {
  id: string;
  blockHeight?: number;
  txHash?: string;
  timestamp?: number;
  dateFa: string;
  type: string;
  titleFa: string;
  currency: 'COINS' | 'USDT';
  amountDelta: number;
  fee?: number;
  counterparty?: string;
  direction: 'IN' | 'OUT';
  note?: string;
  status?: string;
}

export interface ActiveMatchSummary {
  roomId: string;
  title: string;
  tierId: string;
  gameType: GameType;
  jokerMode: boolean;
  currency: 'COINS' | 'USDT';
  entryCoins: number;
  entryUsdt: number;
  phase: LiveMatchView['phase'];
  roundNumber: number;
  turnSecondsLeft: number;
  isMyTurn: boolean;
  myScore: number;
  oppScore: number;
  myRounds?: number;
  oppRounds?: number;
  updatedAt: number;
}

export type AppRoute =
  | 'LOGIN'
  | 'LOBBY'
  | 'TABLES'
  | 'WAITING_ROOM'
  | 'GAME'
  | 'LEAGUES'
  | 'MARKET'
  | 'REWARDS'
  | 'FRIENDS'
  | 'PROFILE'
  | 'MINIGAMES';
