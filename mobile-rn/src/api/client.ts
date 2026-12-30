import { t } from "../i18n";
import { APP_CONFIG } from '../config/env';
import { ShelemNative } from '../native/ShelemNative';
import type { ActiveMatchSummary, BaseSuit, Card, DirectMessage, FriendItem, GameType, LiveMatchView, NotificationItem, PublicProfile, RoomView, RuleVoteChoice, TierSummary, TransactionItem, UserAccount, VipSkinId } from '../types';
let authToken: string | null = null;
let latestServerPingMs: number | null = null;
let latestServerPingAt = 0;
const TOKEN_PREF_KEY = 'shelem_auth_token';

/** Last measured round-trip to the server (ms), used for the seat ping chips. */
export function getLatestServerPingMs(): number | null {
  return latestServerPingMs;
}

/** Timestamp (ms) of the last successful ping — 0 after a failed probe. */
export function getLatestServerPingAt(): number {
  return latestServerPingAt;
}

export interface AppConfigResponse {
  schemaVersion?: string;
  updatedAt?: number;
  app?: {
    latestVersionCode?: number;
    latestVersionName?: string;
    apkUrl?: string;
    playStoreUrl?: string;
    forceUpdate?: boolean;
    notes?: string;
  };
  wheelPrizes?: Array<{
    id: string;
    label: string;
    type: 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D';
    value: number;
    color?: string;
  }>;
  dailyStreakCoins?: number[];
}

export async function fetchAppConfig(): Promise<AppConfigResponse> {
  return apiRequest('/api/app/config', { method: 'GET' }, 12000);
}

export interface KhayyamRubai {
  id: number;
  fitzNumber: number;
  fa: [string, string, string, string];
  en: [string, string, string, string];
  ar: [string, string, string, string];
}

export async function fetchRandomKhayyam(excludeId?: number): Promise<{ rubai: KhayyamRubai; count: number }> {
  const qs = typeof excludeId === 'number' && excludeId > 0 ? `?exclude=${encodeURIComponent(String(excludeId))}` : '';
  return apiRequest(`/api/khayyam/random${qs}`, { method: 'GET', cache: 'no-store' }, 8000);
}
export function setAuthToken(token: string | null): void {
  authToken = token;
  // Persist so the user stays logged in after an app restart (SharedPreferences on Android).
  if (token) {
    void ShelemNative.setPref(TOKEN_PREF_KEY, token);
  } else {
    void ShelemNative.removePref(TOKEN_PREF_KEY);
  }
}
export function getAuthToken(): string | null {
  return authToken;
}

/** Restores the persisted session token (call once on app start). */
export async function restoreAuthToken(): Promise<string | null> {
  if (authToken) return authToken;
  const saved = await ShelemNative.getPref(TOKEN_PREF_KEY);
  if (saved) authToken = saved;
  return authToken;
}
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}
async function apiRequest<T>(path: string, options: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {})
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  // Let the server publish this player's latency on their seat (ping chip).
  if (latestServerPingMs !== null) {
    headers['X-Client-Ping'] = String(latestServerPingMs);
  }
  // Never let a flaky mobile connection hang a screen forever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const callerSignal = options.signal;
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();else callerSignal.addEventListener('abort', onCallerAbort);
  }
  try {
    const res = await fetch(`${APP_CONFIG.API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(typeof data?.error === 'string' ? data.error : t("kegz9z9"), res.status);
    }
    return data as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error(t("kfrj0xc"));
    }
    throw e;
  } finally {
    clearTimeout(timer);
    if (callerSignal) callerSignal.removeEventListener('abort', onCallerAbort);
  }
}
export async function pingServerMs(): Promise<number | null> {
  // On Android the probe runs natively (background thread, pooled connection),
  // so a busy JS thread (clock ticks, animations, big re-renders) can no longer
  // inflate the reading into a bogus "999ms".
  let ms: number | null = null;
  if (typeof ShelemNative.pingMs === 'function') {
    ms = await ShelemNative.pingMs(`${APP_CONFIG.API_BASE_URL}/healthz`);
  }
  if (ms === null) {
    const start = Date.now();
    // Never let a stalled connection leave this probe hanging for tens of seconds
    // (it is fired every 3s; a hung probe would otherwise pile up alongside the game's
    // long-poll and amplify jitter on Iranian mobile links).
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(`${APP_CONFIG.API_BASE_URL}/healthz`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      });
      if (!res.ok) {
        latestServerPingAt = 0;
        return null;
      }
      ms = Date.now() - start;
    } catch {
      latestServerPingAt = 0;
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  if (!isFinite(ms) || ms <= 0) {
    latestServerPingAt = 0;
    return null;
  }
  // Keep the full reading (the badge shows 3/2/1 bars by <500ms / <1s / above).
  const clamped = Math.max(5, Math.min(9999, Math.round(ms)));
  latestServerPingMs = clamped;
  latestServerPingAt = Date.now();
  return clamped;
}
export async function loginOrResumeSession(payload: {
  handle: string;
  displayName: string;
  phone?: string;
}): Promise<{
  token: string;
  account: UserAccount;
  transactions: TransactionItem[];
}> {
  const data = await apiRequest<{
    token: string;
    account: UserAccount;
    transactions: TransactionItem[];
  }>('/api/auth/session', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  setAuthToken(data.token);
  return data;
}
export async function logoutSession(): Promise<void> {
  try {
    if (authToken) {
      await apiRequest('/api/auth/logout', {
        method: 'POST'
      });
    }
  } finally {
    setAuthToken(null);
  }
}
export async function checkSession(): Promise<{
  account: UserAccount;
}> {
  return apiRequest('/api/auth/session', {
    method: 'GET'
  });
}
export async function updateProfile(payload: {
  handle?: string;
  displayName?: string;
  bio?: string;
  phone?: string;
  avatarUrl?: string;
}): Promise<{
  ok: boolean;
  account: UserAccount;
}> {
  return apiRequest('/api/user/profile', {
    method: 'POST',
    body: JSON.stringify(payload)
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
    body: JSON.stringify(payload)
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
    body: JSON.stringify(payload)
  });
}
export async function fetchWalletSummary(): Promise<{
  walletAddress: string;
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/wallet/summary', {
    method: 'GET'
  });
}
export async function fetchRoomsSummary(): Promise<{
  byTier: Record<string, TierSummary>;
}> {
  return apiRequest('/api/rooms/summary', {
    method: 'GET'
  });
}
export async function enterRoom(payload: {
  tierId?: string;
  gameType?: GameType;
  targetRounds?: number;
  title?: string;
  entryCoins?: number;
  entryUsdt?: number;
  currency?: 'COINS' | 'USDT';
  isPractice?: boolean;
  isPrivate?: boolean;
  jokerMode?: boolean;
  inviteCode?: string;
  roomId?: string;
  createNew?: boolean;
}): Promise<{
  room: RoomView;
  seat?: number;
}> {
  return apiRequest('/api/rooms/enter', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function fetchRoom(roomId: string): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}`, {
    method: 'GET'
  });
}
export async function setRoomReady(roomId: string, ready: boolean): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/ready`, {
    method: 'POST',
    body: JSON.stringify({
      ready
    })
  });
}
export async function setRoomRule(roomId: string, jokerMode: boolean): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/rule`, {
    method: 'POST',
    body: JSON.stringify({ jokerMode }),
  });
}
export async function voteRoomRule(roomId: string, vote: RuleVoteChoice): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/vote-rule`, {
    method: 'POST',
    body: JSON.stringify({ vote }),
  });
}
export async function sendRoomChat(roomId: string, text: string): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({
      text
    })
  });
}
export async function inviteToRoom(roomId: string, payload: {
  seat: number;
  handle?: string;
  userId?: string;
  phone?: string;
}): Promise<{
  ok: boolean;
  notified: boolean;
  seat: number;
  room?: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function kickFromRoom(roomId: string, seat: number): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/kick`, {
    method: 'POST',
    body: JSON.stringify({
      seat
    })
  });
}
export async function moveRoomSeat(roomId: string, fromSeat: number, toSeat: number): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/seat-move`, {
    method: 'POST',
    body: JSON.stringify({
      fromSeat,
      toSeat
    })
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
    body: JSON.stringify({
      handles
    })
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
  return apiRequest(`/api/users/lookup?q=${encodeURIComponent(q)}`, {
    method: 'GET'
  });
}
export async function leaveRoom(roomId: string): Promise<{
  ok: boolean;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/leave`, {
    method: 'POST'
  });
}
export async function startLiveMatch(roomId: string): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest('/api/matches/live/start', {
    method: 'POST',
    body: JSON.stringify({
      roomId
    })
  });
}
export async function fetchLiveMatch(roomId: string): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}`, {
    method: 'GET'
  });
}
export async function bidLiveMatch(roomId: string, payload: {
  action: 'BID' | 'PASS' | 'SHELEM';
  amount?: number;
}): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/bid`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function discardLiveMatch(roomId: string, payload: {
  cardIds: string[];
  trumpSuit?: BaseSuit;
}): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/discard`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function chooseLiveHokmTrump(roomId: string, trumpSuit: BaseSuit): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/trump`, {
    method: 'POST',
    body: JSON.stringify({ trumpSuit }),
  });
}
export async function playLiveMatchCard(roomId: string, cardId: string): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/play`, {
    method: 'POST',
    body: JSON.stringify({
      cardId
    })
  });
}
export async function nextHandLiveMatch(roomId: string): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/next-hand`, {
    method: 'POST'
  });
}
export async function sendLiveMatchChat(roomId: string, text: string): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({
      text
    })
  });
}
export async function setLiveMatchMediaPermission(roomId: string, allow: boolean): Promise<{
  match: LiveMatchView;
}> {
  return apiRequest(`/api/matches/live/${encodeURIComponent(roomId)}/media-permission`, {
    method: 'POST',
    body: JSON.stringify({
      allow
    })
  });
}
export async function fetchFriends(): Promise<{
  friends: FriendItem[];
}> {
  return apiRequest('/api/friends', {
    method: 'GET'
  });
}
export async function addFriend(handle: string): Promise<{
  ok: boolean;
  friends: number;
  friend?: FriendItem;
}> {
  return apiRequest('/api/friends/add', {
    method: 'POST',
    body: JSON.stringify({
      handle
    })
  });
}
export async function fetchPublicProfile(handle: string): Promise<{
  profile: PublicProfile;
}> {
  return apiRequest(`/api/users/profile/${encodeURIComponent(handle)}`, {
    method: 'GET'
  });
}
export async function fetchDirectMessages(handle: string): Promise<{
  messages: DirectMessage[];
}> {
  return apiRequest(`/api/messages/${encodeURIComponent(handle)}`, {
    method: 'GET'
  });
}
export async function sendDirectMessage(handle: string, text: string): Promise<{
  ok: boolean;
  message: DirectMessage;
}> {
  return apiRequest(`/api/messages/${encodeURIComponent(handle)}`, {
    method: 'POST',
    body: JSON.stringify({
      text
    })
  });
}
export async function waitForDirectMessages(afterMs: number, signal?: AbortSignal): Promise<{
  messages: DirectMessage[];
}> {
  return apiRequest(`/api/messages/wait?after=${encodeURIComponent(String(afterMs))}`, {
    method: 'GET',
    signal
  }, 45000);
}
export async function fetchNotifications(): Promise<{
  notifications: NotificationItem[];
}> {
  return apiRequest('/api/notifications', {
    method: 'GET'
  });
}
export async function markAllNotificationsRead(): Promise<{
  ok: boolean;
}> {
  return apiRequest('/api/notifications/read-all', {
    method: 'POST'
  });
}
export async function markNotificationRead(notifId: string): Promise<{
  ok: boolean;
}> {
  return apiRequest(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
    method: 'POST'
  });
}
export async function declineRoomInvite(roomId: string): Promise<{
  ok: boolean;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/decline`, {
    method: 'POST'
  });
}
export async function removeFriend(handle: string): Promise<{
  ok: boolean;
}> {
  return apiRequest('/api/friends/remove', {
    method: 'POST',
    body: JSON.stringify({
      handle
    })
  });
}
export async function transferWalletAsset(payload: {
  target: string;
  amount: number;
  asset: 'COINS' | 'USDT';
}): Promise<{
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/wallet/transfer', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function exchangeWalletAsset(payload: {
  direction: 'USDT_TO_COINS' | 'COINS_TO_USDT';
  amount: number;
}): Promise<{
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/wallet/exchange', {
    method: 'POST',
    body: JSON.stringify(payload)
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
    body: JSON.stringify({
      packageId
    })
  });
}
export async function submitCryptoDeposit(payload: {
  txHash: string;
  amountUsdt: number;
}): Promise<{
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/wallet/crypto-deposit', {
    method: 'POST',
    body: JSON.stringify(payload)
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
  return apiRequest('/api/market/config', {
    method: 'GET'
  });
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
    body: JSON.stringify(payload)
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
    body: JSON.stringify(payload)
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
  prize?: {
    id: string;
    label: string;
    type: 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D';
    value: number;
  };
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/rewards/claim', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function watchAdReward(purpose: 'COINS' | 'WHEEL_RESPIN' = 'COINS'): Promise<{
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
    body: JSON.stringify({
      purpose
    })
  });
}
export async function triggerReferralStage(stage: 'INSTALL' | 'VERIFY_LEVEL_1'): Promise<{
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
    body: JSON.stringify({
      stage
    })
  });
}
export async function fetchPricingRate(): Promise<{
  coinsPerUsdt: number;
  tomanPerUsdt: number;
  tomanPerCoin: number;
  updatedAt: number;
  source: string;
}> {
  return apiRequest('/api/pricing/rate', {
    method: 'GET'
  });
}
export async function claimLeagueReward(payload: {
  seasonId: string;
  prizeUsdt: number;
  bonusCoins: number;
}): Promise<{
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/leagues/claim-reward', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function matchPhoneContacts(contacts: Array<{
  id?: string;
  name?: string;
  phone?: string;
}>): Promise<{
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
    body: JSON.stringify({
      contacts
    })
  });
}
export async function enterMatchEscrow(payload: {
  tableTitle: string;
  entryFee: number;
  currency: 'COINS' | 'USDT';
}): Promise<{
  coins: number;
  usdt: number;
  escrowId?: string;
  transactions: TransactionItem[];
}> {
  return apiRequest('/api/matches/escrow-enter', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function fetchActiveMatch(): Promise<{
  activeMatch: ActiveMatchSummary | null;
}> {
  return apiRequest('/api/matches/active', {
    method: 'GET'
  });
}
export async function setRoomMediaPermission(roomId: string, allow: boolean): Promise<{
  room: RoomView;
}> {
  return apiRequest(`/api/rooms/${encodeURIComponent(roomId)}/media-permission`, {
    method: 'POST',
    body: JSON.stringify({ allow })
  });
}
export async function fetchLiveKitToken(roomId: string): Promise<{
  enabled: boolean;
  url?: string;
  roomName?: string;
  token?: string;
  canPublish: boolean;
}> {
  return apiRequest('/api/livekit/token', {
    method: 'POST',
    body: JSON.stringify({ roomId })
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
    body: JSON.stringify(payload)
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
}): Promise<{
  bestSuit: BaseSuit;
  maxBid: number;
  shouldBidOverPartner: boolean;
}> {
  return apiRequest('/api/bot/bid', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function requestServerBotKittyDiscard(payload: {
  mergedHand: Card[];
  jokerMode: boolean;
}): Promise<{
  chosenTrump: BaseSuit;
  discards: Card[];
  kept: Card[];
}> {
  return apiRequest('/api/bot/kitty-discard', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function requestServerBotPlayCard(payload: {
  hand: Card[];
  trick: Array<{
    seat: number;
    card: Card;
  }>;
  trumpSuit: BaseSuit | null;
  seat: number;
  jokerMode: boolean;
  context?: {
    playedHistory: Array<{
      trickNumber: number;
      leadSeat: number;
      seat: number;
      card: Card;
    }>;
    bidderSeat: number | null;
    discardedCards: Card[];
    currentBid: number;
    scoreTeamA: number;
    scoreTeamB: number;
    trickIndex: number;
  };
}): Promise<{
  card: Card;
}> {
  return apiRequest('/api/bot/play-card', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}
export async function requestServerHokmBotTrump(payload: {
  initial5: Card[];
}): Promise<{
  trumpSuit: BaseSuit;
}> {
  return apiRequest('/api/bot/hokm-trump', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
export async function requestServerHokmBotPlayCard(payload: {
  hand: Card[];
  trick: Array<{ seat: number; card: Card }>;
  trumpSuit: BaseSuit;
  seat: number;
  context?: {
    playedHistory: Array<{
      trickNumber: number;
      seat: number;
      card: Card;
    }>;
    hakemSeat: number;
    tricksTeamA: number;
    tricksTeamB: number;
    trickIndex: number;
  };
}): Promise<{
  card: Card;
}> {
  return apiRequest('/api/bot/hokm-play', {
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
  tabs?: Array<{
    id: 'weekly' | 'monthly' | 'seasonal';
    label: string;
    prizeUsdt: number;
  }>;
  tiers?: Array<{
    name?: string;
    titleFa?: string;
    img?: string;
    range?: string;
    prizeText?: string;
  }>;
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
export async function fetchLeaguesConfig(period: 'weekly' | 'monthly' | 'seasonal' = 'weekly'): Promise<ServerLeagueConfigResponse> {
  return apiRequest(`/api/leagues/config?period=${encodeURIComponent(period)}`, {
    method: 'GET'
  });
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
  return apiRequest('/api/p2p/orders', {
    method: 'GET'
  });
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
    body: JSON.stringify(payload)
  });
}
export async function acceptP2POrder(orderId: string): Promise<{
  orders: P2POrderItem[];
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest(`/api/p2p/orders/${encodeURIComponent(orderId)}/accept`, {
    method: 'POST'
  });
}
export async function cancelP2POrder(orderId: string): Promise<{
  orders: P2POrderItem[];
  coins: number;
  usdt: number;
  transactions: TransactionItem[];
}> {
  return apiRequest(`/api/p2p/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST'
  });
}
export interface ServerTablePayload {
  id: string;
  inviteCode: string;
  hostUserId?: string;
  hostHandle?: string;
  title: string;
  gameType?: GameType;
  targetRounds?: number;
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
export async function fetchPublicTables(): Promise<{
  tables: ServerTablePayload[];
}> {
  return apiRequest('/api/tables/public', {
    method: 'GET'
  });
}
export async function createCustomTable(payload: {
  title: string;
  gameType?: GameType;
  targetRounds?: number;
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
    body: JSON.stringify(payload)
  });
}
export async function joinCustomTable(payload: {
  code: string;
  password?: string;
}): Promise<{
  table: ServerTablePayload;
}> {
  return apiRequest('/api/tables/join', {
    method: 'POST',
    body: JSON.stringify(payload)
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
    body: JSON.stringify(payload)
  });
}

export interface SupportTicketItem {
  id: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'ANSWERED' | 'CLOSED';
  createdAt: number;
  replies: Array<{ from: 'SUPPORT' | 'USER'; text: string; createdAt: number }>;
}

export async function submitSupportTicket(payload: {
  subject: string;
  message: string;
}): Promise<{ ticket: { id: string; status: string; createdAt: number }; message: string }> {
  return apiRequest('/api/support/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchSupportTickets(): Promise<{ tickets: SupportTicketItem[] }> {
  return apiRequest('/api/support/tickets', { method: 'GET' });
}

/* ---------------- Card Speed Duel (2-Player Real-Time Mini-Game) ---------------- */
export type DuelSuit = 'spades' | 'hearts' | 'clubs' | 'diamonds';
export type DuelRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface DuelCardLayout {
  id: string;
  suit: DuelSuit;
  rank: DuelRank;
  x: number;
  y: number;
  rot: number;
  z: number;
}

export interface DuelPlayerState {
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
}

export interface DuelRoundResult {
  round: number;
  points: number;
  winnerId: string;
  winnerName: string;
  finishedAt: number;
  durationMs: number;
}

export interface DuelRoomView {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  maxRounds: number;
  roundPoints: number;
  suits: DuelSuit[];
  cards: DuelCardLayout[];
  sequence: string[];
  totalCards: number;
  players: DuelPlayerState[];
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: DuelRoundResult[];
  rematchVotes: string[];
  serverTime: number;
  version: number;
  updatedAt: number;
}

export async function duelMatchmake(): Promise<{ room: DuelRoomView; matched: boolean }> {
  return apiRequest('/api/duel/matchmake', { method: 'POST' });
}

export async function duelCreateRoom(): Promise<{ room: DuelRoomView }> {
  return apiRequest('/api/duel/create', { method: 'POST' });
}

export async function duelJoinRoom(payload: { inviteCode?: string; roomId?: string }): Promise<{ room: DuelRoomView }> {
  return apiRequest('/api/duel/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function duelFetchRoom(roomId: string): Promise<{ room: DuelRoomView }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}`, { method: 'GET' });
}

export async function duelWaitRoom(
  roomId: string,
  version: number,
  signal?: AbortSignal
): Promise<{ room?: DuelRoomView; serverTime?: number; unchanged?: boolean; gone?: boolean }> {
  return apiRequest(
    `/api/duel/rooms/${encodeURIComponent(roomId)}/wait?version=${encodeURIComponent(String(version))}`,
    { method: 'GET', signal },
    25000
  );
}

export async function duelTapCard(
  roomId: string,
  round: number,
  cardId: string
): Promise<{ accepted: boolean; roundWon?: boolean; expectedCardId?: string | null; room: DuelRoomView }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}/tap`, {
    method: 'POST',
    body: JSON.stringify({ round, cardId }),
  });
}

export async function duelSetMic(roomId: string, micOn: boolean): Promise<{ ok: boolean; room: DuelRoomView }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}/mic`, {
    method: 'POST',
    body: JSON.stringify({ micOn }),
  });
}

export async function duelRequestRematch(roomId: string): Promise<{ room: DuelRoomView }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}/rematch`, { method: 'POST' });
}

export async function duelReadyNextRound(roomId: string): Promise<{ room: DuelRoomView }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}/next-round`, { method: 'POST' });
}

export async function duelLeaveRoom(roomId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
}

export async function duelInviteFriend(
  roomId: string,
  payload: { handle?: string; userId?: string }
): Promise<{ ok: boolean; notified: boolean }> {
  return apiRequest(`/api/duel/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
export async function duelStartTestBot(): Promise<{ room: DuelRoomView }> {
  return apiRequest('/api/duel/test-bot', { method: 'POST' });
}
// [DUEL-TEST-BOT END]

/* ---------------- Pin Wheel Duel (2-Player Turn-Based Spinning Wheel Mini-Game) ---------------- */
export interface PinWheelBlade {
  angle: number;
  halfAngle: number;
}

export interface PinWheelPin {
  id: string;
  angle: number;
  ownerId: string;
  seat: 0 | 1;
  createdAt: number;
}

export interface PinWheelPlayerState {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  seat: 0 | 1;
  score: number;
  pinsPlaced: number;
  micOn: boolean;
}

export type PinWheelEndReason = 'hit_blade' | 'hit_pin' | 'timeout' | 'forfeit' | null;

export interface PinWheelRoundResult {
  round: number;
  points: number;
  winnerId: string;
  winnerName: string;
  loserId: string;
  loserName: string;
  reason: Exclude<PinWheelEndReason, null>;
  totalPins: number;
  finishedAt: number;
}

export interface PinWheelRoomView {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  maxRounds: number;
  roundPoints: number;
  baseAngle: number;
  speedRadPerSec: number;
  rotationLimit: number;
  blades: PinWheelBlade[];
  pins: PinWheelPin[];
  players: PinWheelPlayerState[];
  turnUserId: string | null;
  turnStartedAt: number;
  turnDeadlineAt: number;
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  roundLoserId: string | null;
  roundEndReason: PinWheelEndReason;
  lastCollisionAngle: number | null;
  lastCollisionSeat: 0 | 1 | null;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: PinWheelRoundResult[];
  rematchVotes: string[];
  minPinGapRad: number;
  pinBodyHalfRad: number;
  serverTime: number;
  version: number;
  updatedAt: number;
}

export async function pinWheelMatchmake(): Promise<{ room: PinWheelRoomView; matched: boolean }> {
  return apiRequest('/api/pinwheel/matchmake', { method: 'POST' });
}

export async function pinWheelCreateRoom(): Promise<{ room: PinWheelRoomView }> {
  return apiRequest('/api/pinwheel/create', { method: 'POST' });
}

export async function pinWheelJoinRoom(payload: { inviteCode?: string; roomId?: string }): Promise<{ room: PinWheelRoomView }> {
  return apiRequest('/api/pinwheel/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function pinWheelStartPracticeBot(): Promise<{ room: PinWheelRoomView }> {
  return apiRequest('/api/pinwheel/bot', { method: 'POST' });
}

export async function pinWheelWaitRoom(
  roomId: string,
  version: number,
  signal?: AbortSignal
): Promise<{ room?: PinWheelRoomView; serverTime?: number; unchanged?: boolean; gone?: boolean }> {
  return apiRequest(
    `/api/pinwheel/rooms/${encodeURIComponent(roomId)}/wait?version=${encodeURIComponent(String(version))}`,
    { method: 'GET', signal },
    25000
  );
}

export async function pinWheelShoot(
  roomId: string,
  round: number,
  shotAngle?: number
): Promise<{ accepted: boolean; outcome: 'stuck' | 'hit_blade' | 'hit_pin' | 'ignored'; angle: number | null; room: PinWheelRoomView }> {
  return apiRequest(`/api/pinwheel/rooms/${encodeURIComponent(roomId)}/shoot`, {
    method: 'POST',
    body: JSON.stringify({ round, ...(typeof shotAngle === 'number' ? { shotAngle } : {}) }),
  });
}

export async function pinWheelSetMic(roomId: string, micOn: boolean): Promise<{ ok: boolean; room: PinWheelRoomView }> {
  return apiRequest(`/api/pinwheel/rooms/${encodeURIComponent(roomId)}/mic`, {
    method: 'POST',
    body: JSON.stringify({ micOn }),
  });
}

export async function pinWheelRequestRematch(roomId: string): Promise<{ room: PinWheelRoomView }> {
  return apiRequest(`/api/pinwheel/rooms/${encodeURIComponent(roomId)}/rematch`, { method: 'POST' });
}

export async function pinWheelReadyNextRound(roomId: string): Promise<{ room: PinWheelRoomView }> {
  return apiRequest(`/api/pinwheel/rooms/${encodeURIComponent(roomId)}/next-round`, { method: 'POST' });
}

export async function pinWheelLeaveRoom(roomId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/pinwheel/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
}

export async function pinWheelInviteFriend(
  roomId: string,
  payload: { handle?: string; userId?: string }
): Promise<{ ok: boolean; notified: boolean }> {
  return apiRequest(`/api/pinwheel/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/* ---------------- Backgammon Duel (2-Player Turn-Based Persian Backgammon) ---------------- */
export interface BackgammonMoveStep {
  from: number | 'bar';
  to: number | 'off';
  die: number;
  hit?: boolean;
}

export interface BackgammonPlayerState {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  seat: 0 | 1;
  score: number;
  micOn: boolean;
}

export type BackgammonWinType = 'normal' | 'mars' | 'black_mars' | 'double_drop' | 'forfeit' | null;

export interface BackgammonRoundResult {
  round: number;
  points: number;
  winType: Exclude<BackgammonWinType, null>;
  winnerId: string;
  winnerName: string;
  loserId: string;
  loserName: string;
  finishedAt: number;
}

export interface BackgammonRoomView {
  id: string;
  inviteCode: string;
  isPublic: boolean;
  hostUserId: string;
  phase: 'waiting' | 'countdown' | 'playing' | 'round_over' | 'finished';
  round: number;
  targetScore: number;
  points: number[];
  bar: [number, number];
  borneOff: [number, number];
  players: BackgammonPlayerState[];
  turnSeat: 0 | 1;
  turnUserId: string | null;
  turnPhase: 'roll' | 'move' | 'blocked' | 'double_response';
  dice: number[];
  remainingDice: number[];
  doubleValue: number;
  doubleOwnerSeat: 0 | 1 | null;
  doubleOfferPending: boolean;
  doubleOfferedBySeat: 0 | 1 | null;
  doubleCount: number;
  openingRoll: [number, number] | null;
  lastMoveSteps: BackgammonMoveStep[];
  lastMoveSeat: 0 | 1 | null;
  lastMoveId: number;
  turnStartedAt: number;
  turnDeadlineAt: number;
  roundStartsAt: number;
  roundOverEndsAt: number;
  nextRoundVotes: string[];
  roundWinnerId: string | null;
  roundLoserId: string | null;
  roundWinType: BackgammonWinType;
  roundPoints: number;
  winnerId: string | null;
  forfeitById: string | null;
  roundHistory: BackgammonRoundResult[];
  rematchVotes: string[];
  serverTime: number;
  version: number;
  updatedAt: number;
}

export async function backgammonMatchmake(): Promise<{ room: BackgammonRoomView; matched: boolean }> {
  return apiRequest('/api/backgammon/matchmake', { method: 'POST' });
}

export async function backgammonCreateRoom(): Promise<{ room: BackgammonRoomView }> {
  return apiRequest('/api/backgammon/create', { method: 'POST' });
}

export async function backgammonJoinRoom(payload: { inviteCode?: string; roomId?: string }): Promise<{ room: BackgammonRoomView }> {
  return apiRequest('/api/backgammon/join', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function backgammonStartPracticeBot(): Promise<{ room: BackgammonRoomView }> {
  return apiRequest('/api/backgammon/bot', { method: 'POST' });
}

export async function backgammonWaitRoom(
  roomId: string,
  version: number,
  signal?: AbortSignal
): Promise<{ room?: BackgammonRoomView; serverTime?: number; unchanged?: boolean; gone?: boolean }> {
  return apiRequest(
    `/api/backgammon/rooms/${encodeURIComponent(roomId)}/wait?version=${encodeURIComponent(String(version))}`,
    { method: 'GET', signal },
    25000
  );
}

export async function backgammonRoll(roomId: string): Promise<{ ok: boolean; room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/roll`, { method: 'POST' });
}

export async function backgammonOfferDouble(roomId: string): Promise<{ ok: boolean; room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/double`, { method: 'POST' });
}

export async function backgammonRespondDouble(
  roomId: string,
  accept: boolean
): Promise<{ ok: boolean; room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/double-respond`, {
    method: 'POST',
    body: JSON.stringify({ accept }),
  });
}

export async function backgammonMove(
  roomId: string,
  steps: BackgammonMoveStep[]
): Promise<{ ok: boolean; room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/move`, {
    method: 'POST',
    body: JSON.stringify({ steps }),
  });
}

export async function backgammonSetMic(roomId: string, micOn: boolean): Promise<{ ok: boolean; room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/mic`, {
    method: 'POST',
    body: JSON.stringify({ micOn }),
  });
}

export async function backgammonReadyNextRound(roomId: string): Promise<{ room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/next-round`, { method: 'POST' });
}

export async function backgammonRequestRematch(roomId: string): Promise<{ room: BackgammonRoomView }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/rematch`, { method: 'POST' });
}

export async function backgammonInviteFriend(
  roomId: string,
  payload: { handle?: string; userId?: string }
): Promise<{ ok: boolean; notified: boolean }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function backgammonLeaveRoom(roomId: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/backgammon/rooms/${encodeURIComponent(roomId)}/leave`, { method: 'POST' });
}


