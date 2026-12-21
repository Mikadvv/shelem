import { APP_CONFIG } from '../config/env';
import type {
  BaseSuit,
  Card,
  DirectMessage,
  FriendItem,
  LiveMatchView,
  NotificationItem,
  PublicProfile,
  RoomView,
  TierSummary,
  TransactionItem,
  UserAccount,
  VipSkinId,
} from '../types';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(`${APP_CONFIG.API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'خطا در ارتباط با سرور');
  }
  return data as T;
}

export async function pingServerMs(): Promise<number | null> {
  const start = Date.now();
  try {
    const res = await fetch(`${APP_CONFIG.API_BASE_URL}/healthz`, { method: 'GET' });
    if (!res.ok) return null;
    return Math.max(5, Date.now() - start);
  } catch {
    return null;
  }
}

export async function loginOrResumeSession(payload: {
  handle: string;
  displayName: string;
  phone?: string;
}): Promise<{ token: string; account: UserAccount; transactions: TransactionItem[] }> {
  const data = await apiRequest<{
    token: string;
    account: UserAccount;
    transactions: TransactionItem[];
  }>('/api/auth/session', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  authToken = data.token;
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    if (authToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    authToken = null;
  }
}

export async function checkSession(): Promise<{ account: UserAccount }> {
  return apiRequest('/api/auth/session', { method: 'GET' });
}

export async function updateProfile(payload: {
  handle?: string;
  displayName?: string;
  bio?: string;
  phone?: string;
  avatarUrl?: string;
}): Promise<{ ok: boolean; account: UserAccount }> {
  return apiRequest('/api/user/profile', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateActiveSkin(payload: {
  activeSkin: VipSkinId;
  setAsTrial?: boolean;
}): Promise<{
  activeSkin: VipSkinId;
  ownedSkins: string[];
  trialSkinId: VipSkinId | null;
  trialSkinExpiresAt: number | null;
}> {
  return apiRequest('/api/user/skin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updatePrivacySettings(payload: {
  allowFriendSpectate?: boolean;
  privacyHidePhone?: boolean;
  privacyHideEmail?: boolean;
  privacyHideFullName?: boolean;
  invitePolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
}): Promise<{
  allowFriendSpectate: boolean;
  privacyHidePhone: boolean;
  privacyHideEmail: boolean;
  privacyHideFullName: boolean;
  invitePolicy: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
}> {
  return apiRequest('/api/user/privacy', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchWalletSummary(): Promise<{
  walletAddress: string;
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/wallet/summary', { method: 'GET' });
}

export async function fetchRoomsSummary(): Promise<{
  byTier: Record<string, TierSummary>;
}> {
  return apiRequest('/api/rooms/summary', { method: 'GET' });
}

export async function enterRoom(payload: {
  tierId?: string;
  title?: string;
  entryCoins?: number;
  entryUsdt?: number;
  currency?: 'COINS' | 'USDT';
  isPractice?: boolean;
  isPrivate?: boolean;
  inviteCode?: string;
  roomId?: string;
  createNew?: boolean;
}): Promise<{ room: RoomView; seat?: number }> {
  return apiRequest('/api/rooms/enter', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchRoom(roomId: string): Promise<{ room: RoomView }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'GET' });
}

export async function setRoomReady(roomId: string, ready: boolean): Promise<{ room: RoomView }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/ready`, {
    method: 'POST',
    body: JSON.stringify({ ready }),
  });
}

export async function sendRoomChat(roomId: string, text: string): Promise<{ room: RoomView }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function inviteToRoom(
  roomId: string,
  payload: { seat: number; handle?: string; userId?: string; phone?: string }
): Promise<{ ok: boolean; notified: boolean; seat: number; room?: RoomView }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function kickFromRoom(roomId: string, seat: number): Promise<{ room: RoomView }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/kick`, {
    method: 'POST',
    body: JSON.stringify({ seat }),
  });
}

export async function fetchFriendsPresence(handles: string[]): Promise<{
  friends: Array<{
    userId: string;
    handle: string;
    displayName: string;
    avatarUrl?: string;
    level: number;
    isVip: boolean;
    status: 'in_game' | 'online' | 'recent' | 'offline';
    lastActiveAt?: number;
  }>;
}> {
  return apiRequest('/api/friends/presence', {
    method: 'POST',
    body: JSON.stringify({ handles }),
  });
}

export async function lookupUsers(q: string): Promise<{
  users: Array<{
    userId: string;
    handle: string;
    displayName: string;
    avatarUrl?: string;
    level: number;
    isVip: boolean;
    status?: 'online' | 'recent' | 'offline';
    lastActiveAt?: number;
  }>;
}> {
  return apiRequest(`/api/users/lookup?q=${encodeURIComponent(q)}`, { method: 'GET' });
}

export async function leaveRoom(roomId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
}

export async function startLiveMatch(roomId: string): Promise<{ match: LiveMatchView }> {
  return apiRequest('/api/matches/live/start', {
    method: 'POST',
    body: JSON.stringify({ roomId }),
  });
}

export async function fetchLiveMatch(roomId: string): Promise<{ match: LiveMatchView }> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}`, { method: 'GET' });
}

export async function bidLiveMatch(
  roomId: string,
  payload: { action: 'BID' | 'PASS' | 'SHELEM'; amount?: number }
): Promise<{ match: LiveMatchView }> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/bid`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function discardLiveMatch(
  roomId: string,
  payload: { cardIds: string[]; trumpSuit?: BaseSuit }
): Promise<{ match: LiveMatchView }> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/discard`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function playLiveMatchCard(roomId: string, cardId: string): Promise<{ match: LiveMatchView }> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/play`, {
    method: 'POST',
    body: JSON.stringify({ cardId }),
  });
}

export async function nextHandLiveMatch(roomId: string): Promise<{ match: LiveMatchView }> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/next-hand`, { method: 'POST' });
}

export async function sendLiveMatchChat(roomId: string, text: string): Promise<{ match: LiveMatchView }> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function fetchFriends(): Promise<{ friends: FriendItem[] }> {
  return apiRequest('/api/friends', { method: 'GET' });
}

export async function addFriend(handle: string): Promise<{ ok: boolean; friends: number; friend?: FriendItem }> {
  return apiRequest('/api/friends/add', {
    method: 'POST',
    body: JSON.stringify({ handle }),
  });
}

export async function fetchPublicProfile(handle: string): Promise<{ profile: PublicProfile }> {
  return apiRequest(`/api/users/profile/${encodeURIComponent(handle)}`, { method: 'GET' });
}

export async function fetchDirectMessages(handle: string): Promise<{ messages: DirectMessage[] }> {
  return apiRequest(`/api/messages/${encodeURIComponent(handle)}`, { method: 'GET' });
}

export async function sendDirectMessage(
  handle: string,
  text: string
): Promise<{ ok: boolean; message: DirectMessage }> {
  return apiRequest(`/api/messages/${encodeURIComponent(handle)}`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function waitForDirectMessages(
  afterMs: number,
  signal?: AbortSignal
): Promise<{ messages: DirectMessage[] }> {
  return apiRequest(`/api/messages/wait?after=${encodeURIComponent(String(afterMs))}`, {
    method: 'GET',
    signal,
  });
}

export async function fetchNotifications(): Promise<{ notifications: NotificationItem[] }> {
  return apiRequest('/api/notifications', { method: 'GET' });
}

export async function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  return apiRequest('/api/notifications/read-all', { method: 'POST' });
}

export async function markNotificationRead(notifId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/notifications/${encodeURIComponent(notifId)}/read`, { method: 'POST' });
}

export async function declineRoomInvite(roomId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/decline`, { method: 'POST' });
}

export async function removeFriend(handle: string): Promise<{ ok: boolean }> {
  return apiRequest('/api/friends/remove', {
    method: 'POST',
    body: JSON.stringify({ handle }),
  });
}

export async function transferWalletAsset(payload: {
  target: string;
  amount: number;
  asset: 'COINS' | 'USDT';
}): Promise<{ coins: number; usdt: number; transactions: TransactionItem[] }> {
  return apiRequest('/api/wallet/transfer', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function exchangeWalletAsset(payload: {
  direction: 'USDT_TO_COINS' | 'COINS_TO_USDT';
  amount: number;
}): Promise<{ coins: number; usdt: number; transactions: TransactionItem[] }> {
  return apiRequest('/api/wallet/exchange', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fiatCheckout(packageId: string): Promise<{
  refId: string;
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/wallet/fiat-checkout', {
    method: 'POST',
    body: JSON.stringify({ packageId }),
  });
}

export async function submitCryptoDeposit(payload: {
  txHash: string;
  amountUsdt: number;
}): Promise<{ coins: number; usdt: number; transactions: TransactionItem[] }> {
  return apiRequest('/api/wallet/crypto-deposit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface MarketConfigResponse {
  title?: string;
  subtitle?: string;
  vipPacks?: Array<{
    id: string;
    title: string;
    days: number;
    priceCoins: number;
    priceUsdt: number;
    badge?: string;
    perks?: string[];
  }>;
  coinPacks?: Array<{
    id: string;
    title: string;
    coins: number;
    usdtCost: number;
    badge?: string;
    highlight?: boolean;
  }>;
  skins?: Array<{
    id: string;
    name: string;
    description: string;
    priceCoins: number;
    vipOnly: boolean;
    badge?: string;
  }>;
}

export async function fetchMarketConfig(): Promise<MarketConfigResponse> {
  return apiRequest('/api/market/config', { method: 'GET' });
}

export async function buyVipPackage(payload: {
  packageId: string;
  currency: 'COINS' | 'USDT';
}): Promise<{
  isVip: boolean;
  vipExpiresAt: number;
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/market/buy-vip', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function buyMarketSkin(payload: {
  skinId: string;
  skinName?: string;
}): Promise<{
  coins: number;
  usdt: number;
  ownedSkins?: string[];
  activeSkin?: VipSkinId;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/market/buy-skin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function claimServerReward(payload: {
  rewardType: 'DAILY_GIFT' | 'WHEEL_SPIN' | 'REFERRAL_BONUS';
  amount?: number;
  asset?: 'COINS' | 'USDT';
  label?: string;
  prizeId?: string;
  viaAd?: boolean;
}): Promise<{
  coins: number;
  usdt: number;
  awardedCoins?: number;
  streakDay?: number;
  claimedDays?: number[];
  lastClaimDate?: string | null;
  lastPlayedDate?: string | null;
  dailyClaimedToday?: boolean;
  isVip?: boolean;
  vipExpiresAt?: number | null;
  trialSkinExpiresAt?: number | null;
  canSpinToday?: boolean;
  adRespinCredits?: number;
  prize?: { id: string; label: string; type: 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D'; value: number };
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/rewards/claim', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function watchAdReward(
  purpose: 'COINS' | 'WHEEL_RESPIN' = 'COINS'
): Promise<{
  available: boolean;
  remainingToday: number;
  awardedCoins?: number;
  message?: string;
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/ads/reward', {
    method: 'POST',
    body: JSON.stringify({ purpose }),
  });
}

export async function triggerReferralStage(
  stage: 'INSTALL' | 'VERIFY_LEVEL_1'
): Promise<{
  coins: number;
  usdt: number;
  awardedCoins: number;
  loyalFriendUnlocked?: boolean;
  progression?: {
    level: number;
    xp: number;
    xpNext: number;
    verifiedReferrals: number;
    pendingReferrals: number;
    referralEarnings?: number;
  };
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/referrals/stage', {
    method: 'POST',
    body: JSON.stringify({ stage }),
  });
}

export async function fetchPricingRate(): Promise<{
  coinsPerUsdt: number;
  tomanPerUsdt: number;
  tomanPerCoin: number;
  updatedAt: number;
  source: string;
}> {
  return apiRequest('/api/pricing/rate', { method: 'GET' });
}

export async function claimLeagueReward(payload: {
  seasonId: string;
  prizeUsdt: number;
  bonusCoins: number;
}): Promise<{ coins: number; usdt: number; transactions: TransactionItem[] }> {
  return apiRequest('/api/leagues/claim-reward', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function matchPhoneContacts(
  contacts: Array<{ id?: string; name?: string; phone?: string }>
): Promise<{
  contacts: Array<{
    id: string;
    name: string;
    phone: string;
    isRegistered: boolean;
    userHandle?: string;
    userLevel?: number;
  }>;
}> {
  return apiRequest('/api/contacts/match', {
    method: 'POST',
    body: JSON.stringify({ contacts }),
  });
}

export async function enterMatchEscrow(payload: {
  tableTitle: string;
  entryFee: number;
  currency: 'COINS' | 'USDT';
}): Promise<{ coins: number; usdt: number; escrowId?: string; transactions: TransactionItem[] }> {
  return apiRequest('/api/matches/escrow-enter', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function settleMatchOnServer(payload: {
  tableId?: string;
  tableTitle: string;
  won: boolean;
  wasShelem: boolean;
  payoutAmount: number;
  currency: 'COINS' | 'USDT';
  myScore: number;
  opponentScore: number;
  isDefaultTable?: boolean;
}): Promise<{
  coins: number;
  usdt: number;
  progression?: {
    level: number;
    xp: number;
    xpNext: number;
    defaultWins: number;
    defaultLosses: number;
    lastPlayedDate?: string | null;
  };
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/matches/settle', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function requestServerBotBid(payload: {
  hand: Card[];
  jokerMode: boolean;
  context?: {
    seat?: number;
    bidderSeat?: number | null;
    passedSeats?: number[];
    currentBid?: number;
  };
}): Promise<{ bestSuit: BaseSuit; maxBid: number; shouldBidOverPartner: boolean }> {
  return apiRequest('/api/bot/bid', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function requestServerBotKittyDiscard(payload: {
  mergedHand: Card[];
  jokerMode: boolean;
}): Promise<{ chosenTrump: BaseSuit; discards: Card[]; kept: Card[] }> {
  return apiRequest('/api/bot/kitty-discard', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function requestServerBotPlayCard(payload: {
  hand: Card[];
  trick: Array<{ seat: number; card: Card }>;
  trumpSuit: BaseSuit | null;
  seat: number;
  jokerMode: boolean;
  context?: {
    playedHistory: Array<{ trickNumber: number; leadSeat: number; seat: number; card: Card }>;
    bidderSeat: number | null;
    discardedCards: Card[];
    currentBid: number;
    scoreTeamA: number;
    scoreTeamB: number;
    trickIndex: number;
  };
}): Promise<{ card: Card }> {
  return apiRequest('/api/bot/play-card', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface ServerLeagueConfigResponse {
  schemaVersion?: string;
  updatedAt?: number;
  period?: 'weekly' | 'monthly' | 'seasonal';
  seasonId?: string;
  title?: string;
  subtitle?: string;
  prizeUsdt?: number;
  secondsLeft?: number;
  announcement?: {
    visible: boolean;
    title: string;
    body: string;
  };
  milestone?: {
    visible: boolean;
    label: string;
    currentInstalls: number;
    targetInstalls: number;
  };
  tabs?: Array<{ id: 'weekly' | 'monthly' | 'seasonal'; label: string; prizeUsdt: number }>;
  tiers?: Array<{ name?: string; titleFa?: string; img?: string; range?: string; prizeText?: string }>;
  myStats?: {
    rank: number;
    points: number;
    defaultWins: number;
    defaultLosses: number;
  };
  leaderboard?: Array<{
    rank: number;
    name: string;
    handle: string;
    points?: number;
    score?: number;
    shelems?: number;
    winRate?: number;
    prizeUsdt?: number;
    level?: number;
    isVip?: boolean;
    isMe?: boolean;
  }>;
}

export async function fetchLeaguesConfig(
  period: 'weekly' | 'monthly' | 'seasonal' = 'weekly'
): Promise<ServerLeagueConfigResponse> {
  return apiRequest(`/api/leagues/config?period=${encodeURIComponent(period)}`, { method: 'GET' });
}

export interface P2POrderItem {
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
  escrowed?: boolean;
  status: 'OPEN' | 'COMPLETED' | 'CANCELLED';
  createdAt: number;
}

export interface P2POrdersResponse {
  orders: P2POrderItem[];
  referenceRate?: {
    coinsPerUsdt: number;
    tomanPerUsdt: number;
    tomanPerCoin: number;
  };
}

export async function fetchP2POrders(): Promise<P2POrdersResponse> {
  return apiRequest('/api/p2p/orders', { method: 'GET' });
}

export async function createP2POrder(payload: {
  side: 'SELL' | 'BUY';
  asset: 'COINS' | 'USDT';
  amount: number;
  pricePerUnitToman: number;
  note?: string;
}): Promise<{
  order: P2POrderItem;
  orders: P2POrderItem[];
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/p2p/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function acceptP2POrder(orderId: string): Promise<{
  orders: P2POrderItem[];
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest(`/api/p2p/orders/${encodeURIComponent(orderId)}/accept`, {
    method: 'POST',
  });
}

export async function cancelP2POrder(orderId: string): Promise<{
  orders: P2POrderItem[];
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest(`/api/p2p/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
  });
}

export interface ServerTablePayload {
  id: string;
  inviteCode: string;
  hostUserId?: string;
  hostHandle?: string;
  title: string;
  mediaMode: 'REQUIRED' | 'OPTIONAL' | 'OFF';
  jokerMode: boolean;
  targetScore: number;
  currencyMode: 'COINS' | 'USDT' | 'EITHER';
  entryCoins: number;
  entryUsdt: number;
  antiCheat: boolean;
  isPublic?: boolean;
  hasPassword?: boolean;
  playersOnline?: number;
  maxPlayers?: number;
  createdAt: number;
}

export async function fetchPublicTables(): Promise<{ tables: ServerTablePayload[] }> {
  return apiRequest('/api/tables/public', { method: 'GET' });
}

export async function createCustomTable(payload: {
  title: string;
  mediaMode: 'REQUIRED' | 'OPTIONAL' | 'OFF';
  jokerMode: boolean;
  targetScore: number;
  currencyMode: 'COINS' | 'USDT' | 'EITHER';
  entryCoins: number;
  entryUsdt: number;
  antiCheat: boolean;
  isPublic: boolean;
  password?: string;
}): Promise<{
  table: ServerTablePayload;
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/tables/create', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function joinCustomTable(payload: {
  code: string;
  password?: string;
}): Promise<{ table: ServerTablePayload }> {
  return apiRequest('/api/tables/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCheatReport(payload: {
  matchId: string;
  videoAuditId: string;
  tableName: string;
  suspectName: string;
  reason: string;
  antiCheatMatch: boolean;
}): Promise<{
  report: {
    id: string;
    status: string;
    penaltyPolicy: string;
  };
  message: string;
}> {
  return apiRequest('/api/cheat-reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
