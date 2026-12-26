import {
  Card,
  HonorId,
  LeaguePeriod,
  MediaRuleMode,
  P2POrder,
  PricingRateInfo,
  ServerDrivenLeagueConfig,
  ServerDrivenMarketConfig,
  ServerTransaction,
  Suit,
  TableCurrencyMode,
  TrickMoveLog,
} from '../types/shelem';
import type { BotPlayContext } from './shelemEngine';

// Session token lives strictly in JS memory (never written to localStorage/sessionStorage).
let memoryBearerToken: string | null = null;
let latestServerPingMs: number | null = null;

export function getLatestServerPingMs(): number | null {
  return latestServerPingMs;
}

export async function measureServerPingMs(): Promise<number | null> {
  const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const res = await fetch('/healthz', { method: 'GET', cache: 'no-store' });
    if (!res.ok) return null;
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ms = Math.max(5, Math.min(999, Math.round(end - start)));
    latestServerPingMs = ms;
    return ms;
  } catch {
    return null;
  }
}

export interface ServerProgressionState {
  level: number;
  xp: number;
  xpNext: number;
  xpGained?: number;
  leveledUp?: boolean;
  defaultWins: number;
  defaultLosses: number;
  leaguePoints: { weekly: number; monthly: number; seasonal: number };
  verifiedReferrals: number;
  pendingReferrals: number;
  unlockedHonors: HonorId[];
  claimedHonorRewards: HonorId[];
}

export interface ServerAccountState {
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
  gamesPlayed?: number;
  wins?: number;
  losses?: number;
  shelemCount?: number;
  allowFriendSpectate?: boolean;
  invitePolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
  level?: number;
  xp?: number;
  xpNext?: number;
  defaultWins?: number;
  defaultLosses?: number;
  leaguePoints?: { weekly: number; monthly: number; seasonal: number };
  verifiedReferrals?: number;
  pendingReferrals?: number;
  referralCode?: string;
  referralEarnings?: number;
  unlockedHonors?: HonorId[];
  claimedHonorRewards?: HonorId[];
  ownedSkins?: string[];
  activeSkin?: string;
  trialSkinId?: string | null;
  trialSkinExpiresAt?: number | null;
  dailyStreakDay?: number;
  dailyClaimedDays?: number[];
  lastDailyClaimDate?: string | null;
  lastPlayedDate?: string | null;
  dailyClaimedToday?: boolean;
  canSpinToday?: boolean;
  adRespinCredits?: number;
}

export interface WalletResponse {
  walletAddress?: string;
  coins: number;
  usdt: number;
  transactions: ServerTransaction[];
}

export function setAuthToken(token: string | null): void {
  memoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return memoryBearerToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (memoryBearerToken) {
    headers.Authorization = `Bearer ${memoryBearerToken}`;
  }
  if (latestServerPingMs !== null) {
    headers['X-Client-Ping'] = String(latestServerPingMs);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(typeof data?.error === 'string' ? data.error : 'خطا در ارتباط با سرور', res.status);
  }
  return data as T;
}

export async function createServerSession(payload: {
  userId?: string;
  handle?: string;
  displayName?: string;
  avatarUrl?: string;
  isVip?: boolean;
  phone?: string;
}): Promise<{
  token: string;
  account: ServerAccountState;
  transactions: ServerTransaction[];
}> {
  const res = await apiFetch<{
    token: string;
    account: ServerAccountState;
    transactions: ServerTransaction[];
  }>('/api/auth/session', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  memoryBearerToken = res.token;
  return res;
}

export async function logoutServerSession(): Promise<void> {
  if (memoryBearerToken) {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore on logout
    }
  }
  memoryBearerToken = null;
}

export async function fetchWalletSummary(): Promise<WalletResponse> {
  return apiFetch<WalletResponse>('/api/wallet/summary', { method: 'GET' });
}

export async function fetchTransactionHistory(): Promise<{
  walletAddress: string;
  transactions: ServerTransaction[];
}> {
  return apiFetch<{ walletAddress: string; transactions: ServerTransaction[] }>(
    '/api/wallet/transactions',
    { method: 'GET' }
  );
}

export async function transferAssetOnServer(payload: {
  target: string;
  amount: number;
  asset: 'COINS' | 'USDT';
}): Promise<WalletResponse> {
  return apiFetch<WalletResponse>('/api/wallet/transfer', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function exchangeAssetOnServer(payload: {
  direction: 'USDT_TO_COINS' | 'COINS_TO_USDT';
  amount: number;
}): Promise<WalletResponse> {
  return apiFetch<WalletResponse>('/api/wallet/exchange', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function checkoutFiatCoinsOnServer(payload: {
  packageId: string;
  coins: number;
  priceToman: number;
}): Promise<WalletResponse & { refId: string }> {
  return apiFetch<WalletResponse & { refId: string }>('/api/wallet/fiat-checkout', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyCryptoDepositOnServer(payload: {
  txHash: string;
  amountUsdt: number;
}): Promise<WalletResponse> {
  return apiFetch<WalletResponse>('/api/wallet/crypto-deposit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function buyVipSkinOnServer(payload: {
  skinId?: string;
  skinName: string;
  priceCoins: number;
}): Promise<WalletResponse & { ownedSkins?: string[]; activeSkin?: string }> {
  return apiFetch('/api/market/buy-skin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateActiveSkinOnServer(payload: {
  activeSkin: string;
  setAsTrial?: boolean;
}): Promise<{
  activeSkin: string;
  ownedSkins: string[];
  trialSkinId: string | null;
  trialSkinExpiresAt: number | null;
}> {
  return apiFetch('/api/user/skin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function buyVipPackOnServer(payload: {
  packageId: string;
  currency: 'COINS' | 'USDT';
}): Promise<WalletResponse & { isVip: boolean; vipExpiresAt: number; packageId: string }> {
  return apiFetch('/api/market/buy-vip', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function claimRewardOnServer(payload: {
  rewardType: 'DAILY_GIFT' | 'WHEEL_SPIN' | 'REFERRAL_BONUS' | 'AD_REWARD';
  amount: number;
  asset: 'COINS' | 'USDT';
  label?: string;
  prizeId?: string;
  viaAd?: boolean;
}): Promise<
  WalletResponse & {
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
  }
> {
  return apiFetch('/api/rewards/claim', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchPricingRate(): Promise<PricingRateInfo> {
  return apiFetch<PricingRateInfo>('/api/pricing/rate', { method: 'GET' });
}

export async function watchAdRewardOnServer(
  purpose: 'COINS' | 'WHEEL_RESPIN' = 'COINS'
): Promise<
  WalletResponse & {
    available: boolean;
    remainingToday: number;
    awardedCoins?: number;
    message?: string;
  }
> {
  return apiFetch('/api/ads/reward', {
    method: 'POST',
    body: JSON.stringify({ purpose }),
  });
}

export async function fetchP2POrders(): Promise<{
  orders: P2POrder[];
  referenceRate: {
    coinsPerUsdt: number;
    tomanPerUsdt: number;
    tomanPerCoin: number;
  };
}> {
  return apiFetch('/api/p2p/orders', { method: 'GET' });
}

export async function createP2POrderOnServer(payload: {
  side: 'SELL' | 'BUY';
  asset: 'COINS' | 'USDT';
  amount: number;
  pricePerUnitToman: number;
  note?: string;
}): Promise<{ order: P2POrder; orders: P2POrder[] } & Partial<WalletResponse>> {
  return apiFetch('/api/p2p/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function acceptP2POrderOnServer(orderId: string): Promise<
  WalletResponse & { orders: P2POrder[] }
> {
  return apiFetch(`/api/p2p/orders/${encodeURIComponent(orderId)}/accept`, {
    method: 'POST',
  });
}

export async function cancelP2POrderOnServer(orderId: string): Promise<
  { orders: P2POrder[] } & Partial<WalletResponse>
> {
  return apiFetch(`/api/p2p/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
  });
}

export async function enterMatchEscrowOnServer(payload: {
  tableTitle: string;
  entryFee: number;
  currency: 'COINS' | 'USDT';
}): Promise<WalletResponse & { escrowId?: string }> {
  return apiFetch<WalletResponse & { escrowId?: string }>('/api/matches/escrow-enter', {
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
}): Promise<WalletResponse & { progression?: ServerProgressionState }> {
  return apiFetch<WalletResponse & { progression?: ServerProgressionState }>('/api/matches/settle', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function triggerReferralStageOnServer(
  stage: 'INSTALL' | 'VERIFY_LEVEL_1'
): Promise<
  WalletResponse & {
    awardedCoins: number;
    loyalFriendUnlocked?: boolean;
    progression: ServerProgressionState;
  }
> {
  return apiFetch('/api/referrals/stage', {
    method: 'POST',
    body: JSON.stringify({ stage }),
  });
}

export async function fetchLeagueSduiConfig(
  period: LeaguePeriod
): Promise<ServerDrivenLeagueConfig> {
  return apiFetch<ServerDrivenLeagueConfig>(
    `/api/leagues/config?period=${encodeURIComponent(period)}`,
    { method: 'GET' }
  );
}

export async function fetchMarketSduiConfig(): Promise<ServerDrivenMarketConfig> {
  return apiFetch<ServerDrivenMarketConfig>('/api/market/config', { method: 'GET' });
}

export async function claimLeagueRewardOnServer(payload: {
  seasonId: string;
  prizeUsdt: number;
  bonusCoins: number;
}): Promise<WalletResponse> {
  return apiFetch<WalletResponse>('/api/leagues/claim-reward', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function matchPhoneContactsOnServer(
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
  return apiFetch('/api/contacts/match', {
    method: 'POST',
    body: JSON.stringify({ contacts }),
  });
}

// --- Server-Side Pro Bot Engine ---
export async function requestServerBotBid(payload: {
  hand: Card[];
  jokerMode: boolean;
  context?: {
    seat?: number;
    bidderSeat?: number | null;
    passedSeats?: number[];
    currentBid?: number;
  };
}): Promise<{ bestSuit: Suit; maxBid: number; shouldBidOverPartner: boolean }> {
  return apiFetch('/api/bot/bid', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function requestServerBotKittyDiscard(payload: {
  mergedHand: Card[];
  jokerMode: boolean;
}): Promise<{ chosenTrump: Suit; discards: Card[]; kept: Card[] }> {
  return apiFetch('/api/bot/kitty-discard', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function requestServerBotPlayCard(payload: {
  hand: Card[];
  trick: { seat: number; card: Card }[];
  trumpSuit: Suit | null;
  seat: number;
  jokerMode: boolean;
  context?: BotPlayContext;
}): Promise<{ card: Card }> {
  return apiFetch('/api/bot/play-card', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Custom Tables & Anti-Cheat ---
export interface ServerTablePayload {
  id: string;
  inviteCode: string;
  hostUserId: string;
  hostHandle: string;
  title: string;
  mediaMode: MediaRuleMode;
  jokerMode: boolean;
  targetScore: number;
  currencyMode: TableCurrencyMode;
  entryCoins: number;
  entryUsdt: number;
  antiCheat: boolean;
  antiCheatFeeUsdt: number;
  hasPassword: boolean;
  isPublic?: boolean;
  playersOnline?: number;
  maxPlayers?: number;
  createdAt: number;
}

export async function fetchPublicTables(): Promise<{ tables: ServerTablePayload[] }> {
  return apiFetch('/api/tables/public', { method: 'GET' });
}

export async function createCustomTableOnServer(payload: {
  title: string;
  mediaMode: MediaRuleMode;
  jokerMode: boolean;
  targetScore: number;
  currencyMode: TableCurrencyMode;
  entryCoins: number;
  entryUsdt: number;
  antiCheat: boolean;
  isPublic: boolean;
  password?: string;
}): Promise<WalletResponse & { table: ServerTablePayload }> {
  return apiFetch('/api/tables/create', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function joinCustomTableOnServer(payload: {
  code: string;
  password?: string;
}): Promise<{ table: ServerTablePayload }> {
  return apiFetch('/api/tables/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCheatReportOnServer(payload: {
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
  return apiFetch('/api/cheat-reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Privacy & Friend Live Spectating ---
export async function updateSpectatePrivacyOnServer(
  allowFriendSpectate: boolean,
  extra?: {
    privacyHidePhone?: boolean;
    privacyHideEmail?: boolean;
    privacyHideFullName?: boolean;
  }
): Promise<{
  allowFriendSpectate: boolean;
  privacyHidePhone: boolean;
  privacyHideEmail: boolean;
  privacyHideFullName: boolean;
}> {
  return apiFetch('/api/user/privacy', {
    method: 'POST',
    body: JSON.stringify({ allowFriendSpectate, ...extra }),
  });
}

export interface LiveSpectateSnapshot {
  friendName: string;
  friendHandle: string;
  tableTitle: string;
  jokerMode: boolean;
  antiCheat: boolean;
  targetScore: number;
  phase?: string;
  trumpSuit: Suit | null;
  bidderName: string;
  currentBid: number;
  trickNumber: number;
  scoreTeamA: number;
  scoreTeamB: number;
  cumulativeA: number;
  cumulativeB: number;
  seats: Array<{ seat: number; name: string; avatar: string; level: number; pingMs?: number }>;
  trickCards: Array<{ seat: number; card: Card }>;
}

export async function fetchFriendLiveGame(handle: string): Promise<{
  allowed: boolean;
  snapshot: LiveSpectateSnapshot;
}> {
  return apiFetch(`/api/friends/${encodeURIComponent(handle)}/live`, {
    method: 'GET',
  });
}


// ---- Real waiting rooms, seat invites, notifications, friends, invite privacy ----
export interface ServerRoomSeat {
  seat: number;
  userId: string | null;
  name: string;
  handle: string;
  avatarUrl?: string;
  level: number;
  isVip: boolean;
  ready: boolean;
  invitedUserId: string | null;
  invitedBy?: string | null;
  invitedName: string;
  invitedHandle: string;
}

export interface ServerRoomMessage {
  id: string;
  userId: string;
  sender: string;
  text: string;
  time: string;
  kind: 'chat' | 'join' | 'ready' | 'kick';
}

export interface ServerRoom {
  id: string;
  tierId: string;
  title: string;
  entryCoins: number;
  entryUsdt: number;
  currency: 'COINS' | 'USDT';
  isPractice: boolean;
  isPrivate: boolean;
  isCustom?: boolean;
  inviteCode: string;
  hostUserId: string;
  seatInviters?: Record<string, string>;
  status: 'waiting' | 'playing' | 'closed';
  seats: ServerRoomSeat[];
  messages?: ServerRoomMessage[];
  occupied: number;
  readyDeadline?: number;
  createdAt: number;
}

export interface ServerUserNotification {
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

export async function enterRoomOnServer(payload: {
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
}): Promise<{ room: ServerRoom; seat: number }> {
  return apiFetch('/api/rooms/enter', { method: 'POST', body: JSON.stringify(payload) });
}

export async function fetchRoomOnServer(roomId: string): Promise<{ room: ServerRoom }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'GET' });
}

export async function setRoomReadyOnServer(roomId: string, ready: boolean): Promise<{ room: ServerRoom }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/ready`, {
    method: 'POST',
    body: JSON.stringify({ ready }),
  });
}

export async function leaveRoomOnServer(roomId: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
}

export async function inviteToRoomOnServer(
  roomId: string,
  payload: { seat: number; handle?: string; userId?: string; phone?: string }
): Promise<{ ok: boolean; notified: boolean; seat: number; target?: { userId: string; handle: string; displayName: string } }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function declineRoomInviteOnServer(roomId: string, seat?: number): Promise<{ ok: boolean }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/decline`, {
    method: 'POST',
    body: JSON.stringify({ seat }),
  });
}

export async function kickFromRoomOnServer(roomId: string, seat: number): Promise<{ room: ServerRoom }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/kick`, {
    method: 'POST',
    body: JSON.stringify({ seat }),
  });
}

export async function moveRoomSeatOnServer(
  roomId: string,
  fromSeat: number,
  toSeat: number
): Promise<{ room: ServerRoom }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/seat-move`, {
    method: 'POST',
    body: JSON.stringify({ fromSeat, toSeat }),
  });
}

export async function fetchRoomsSummary(): Promise<{
  byTier: Record<string, { waiting: number; players: number; playing: number }>;
}> {
  return apiFetch('/api/rooms/summary', { method: 'GET' });
}

export async function fetchNotificationsOnServer(): Promise<{
  notifications: ServerUserNotification[];
  unreadCount: number;
}> {
  return apiFetch('/api/notifications', { method: 'GET' });
}

export async function markNotificationReadOnServer(id: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
}

export async function markAllNotificationsReadOnServer(): Promise<{ ok: boolean }> {
  return apiFetch('/api/notifications/read-all', { method: 'POST' });
}

export interface FriendPresenceItem {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl?: string;
  level: number;
  isVip: boolean;
  status: 'in_game' | 'online' | 'recent' | 'offline';
  lastActiveAt?: number;
}

export async function fetchFriendsPresenceOnServer(handles: string[]): Promise<{
  friends: FriendPresenceItem[];
}> {
  return apiFetch('/api/friends/presence', {
    method: 'POST',
    body: JSON.stringify({ handles }),
  });
}

export async function lookupUsersOnServer(q: string): Promise<{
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
  return apiFetch(`/api/users/lookup?q=${encodeURIComponent(q)}`, { method: 'GET' });
}

export interface ServerFriendView {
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

export interface ServerDirectMessageView {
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

export interface ServerPublicProfileView {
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
  leaguePoints: { weekly: number; monthly: number; seasonal: number };
  status: 'in_game' | 'online' | 'recent' | 'offline';
  isFriend: boolean;
}

export async function updateProfileOnServer(payload: {
  handle?: string;
  displayName?: string;
  bio?: string;
  phone?: string;
  avatarUrl?: string;
}): Promise<{ ok: boolean; account: ServerAccountState }> {
  return apiFetch('/api/user/profile', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUserPublicProfileOnServer(
  handle: string
): Promise<{ profile: ServerPublicProfileView }> {
  return apiFetch(`/api/users/profile/${encodeURIComponent(handle)}`, { method: 'GET' });
}

export async function fetchFriendsOnServer(): Promise<{ friends: ServerFriendView[] }> {
  return apiFetch('/api/friends', { method: 'GET' });
}

export async function addFriendOnServer(
  handle: string
): Promise<{ ok: boolean; friends: number; friend?: ServerFriendView }> {
  return apiFetch('/api/friends/add', { method: 'POST', body: JSON.stringify({ handle }) });
}

export async function removeFriendOnServer(handle: string): Promise<{ ok: boolean }> {
  return apiFetch('/api/friends/remove', { method: 'POST', body: JSON.stringify({ handle }) });
}

export async function fetchDirectMessagesOnServer(
  handle: string
): Promise<{ messages: ServerDirectMessageView[] }> {
  return apiFetch(`/api/messages/${encodeURIComponent(handle)}`, { method: 'GET' });
}

export async function sendDirectMessageOnServer(
  handle: string,
  text: string
): Promise<{ ok: boolean; message: ServerDirectMessageView }> {
  return apiFetch(`/api/messages/${encodeURIComponent(handle)}`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function waitForDirectMessagesOnServer(
  afterMs: number,
  signal?: AbortSignal
): Promise<{ messages: ServerDirectMessageView[] }> {
  return apiFetch(`/api/messages/wait?after=${encodeURIComponent(String(afterMs))}`, {
    method: 'GET',
    signal,
  });
}

export async function updateInvitePrivacyOnServer(payload: {
  invitePolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy?: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
}): Promise<{
  allowFriendSpectate: boolean;
  invitePolicy: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY';
  inviteNotifyPolicy: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER';
}> {
  return apiFetch('/api/user/privacy', { method: 'POST', body: JSON.stringify(payload) });
}

export async function sendRoomChatOnServer(
  roomId: string,
  text: string
): Promise<{ room: ServerRoom }> {
  return apiFetch(`/api/rooms/${encodeURIComponent(roomId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

// ---- Server-Authoritative Live 4-Player Match API ----
export interface LiveMatchSeatView {
  seat: number;
  userId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  mediaVote?: boolean;
  pingMs?: number;
}

export interface LiveMatchView {
  roomId: string;
  tierId: string;
  title: string;
  jokerMode: boolean;
  antiCheat: boolean;
  mediaAllowed?: boolean;
  mediaVotes?: Record<string, boolean>;
  mediaConsentCount?: number;
  mediaRequiredCount?: number;
  myMediaVote?: boolean;
  currency: 'COINS' | 'USDT';
  entryCoins: number;
  entryUsdt: number;
  targetScore: number;
  phase: 'BIDDING' | 'KITTY_DISCARD' | 'PLAYING' | 'HAND_OVER' | 'MATCH_OVER';
  status: 'active' | 'finished';
  roundNumber: number;
  dealerSeat: number;
  turnSeat: number;
  turnSecondsLeft?: number;
  turnLimitSeconds?: number;
  bidderSeat: number | null;
  currentBid: number;
  passedSeats: number[];
  seatBids: Record<number, string>;
  trumpSuit: Suit | null;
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
    myDelta: number;
    oppDelta: number;
  } | null;
  winnerIsMe: boolean | null;
  nextHandReadySeats: number[];
  seats: LiveMatchSeatView[];
  moveLogs?: TrickMoveLog[];
  chat: Array<{ id: string; seat: number; sender: string; text: string; time: string }>;
  updatedAt: number;
}

export async function startLiveMatchOnServer(roomId: string): Promise<{ match: LiveMatchView }> {
  return apiFetch('/api/matches/live/start', {
    method: 'POST',
    body: JSON.stringify({ roomId }),
  });
}

export async function fetchLiveMatchOnServer(roomId: string): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}`, { method: 'GET' });
}

export async function bidLiveMatchOnServer(
  roomId: string,
  payload: { action: 'BID' | 'PASS' | 'SHELEM'; amount?: number }
): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}/bid`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function discardLiveMatchOnServer(
  roomId: string,
  payload: { cardIds: string[]; trumpSuit?: Suit }
): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}/discard`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function playLiveMatchCardOnServer(
  roomId: string,
  cardId: string
): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}/play`, {
    method: 'POST',
    body: JSON.stringify({ cardId }),
  });
}

export async function nextHandLiveMatchOnServer(roomId: string): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}/next-hand`, {
    method: 'POST',
  });
}

export async function chatLiveMatchOnServer(
  roomId: string,
  text: string
): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function setLiveMatchMediaPermissionOnServer(
  roomId: string,
  allow: boolean
): Promise<{ match: LiveMatchView }> {
  return apiFetch(`/api/matches/live/${encodeURIComponent(roomId)}/media-permission`, {
    method: 'POST',
    body: JSON.stringify({ allow }),
  });
}

