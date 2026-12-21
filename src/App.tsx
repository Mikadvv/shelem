/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useState } from 'react';
import { I18nProvider } from './i18n/I18nContext';
import { CoinFlyBurst, CoinFlyOverlay } from './components/CoinFlyOverlay';
import { AppShell } from './components/AppShell';
import { FriendsScreen } from './components/FriendsScreen';
import { GameTableScreen } from './components/GameTableScreen';
import { HomeScreen } from './components/HomeScreen';
import { LeaguesScreen } from './components/LeaguesScreen';
import { LoginScreen } from './components/LoginScreen';
import { MarketScreen } from './components/MarketScreen';
import { MatchmakingScreen } from './components/MatchmakingScreen';
import {
  DailyRewardModal,
  LuckyWheelModal,
  PracticeModeModal,
  ReferralModal,
  RulesModal,
  SettingsModal,
  WalletModal,
} from './components/Modals';
import { MenuModal, NotificationsModal } from './components/MenuAndNotifications';
import { ProfileScreen } from './components/ProfileScreen';
import { RewardsScreen } from './components/RewardsScreen';
import { CardBackId } from './components/ShelemAssets';
import { TablesScreen } from './components/TablesScreen';
import { PublicPlayerProfile } from './components/UserProfileModal';
import {
  createEmptyUserProfile,
  DEFAULT_TABLE_XP_RULES,
  getDailyRewardForDay,
  getXpRequiredForLevel,
  isDefaultTableId,
  REFERRAL_INSTALL_COINS,
  REFERRAL_LOYAL_FRIEND_BONUS_COINS,
  REFERRAL_LOYAL_FRIEND_TARGET,
  REFERRAL_VERIFIED_REMAINING_COINS,
  TABLE_TIERS,
} from './data/mockData';
import {
  AppLanguage,
  AppNotificationItem,
  AppScreen,
  CameraQuality,
  FriendItem,
  FriendRequestItem,
  LeaguePeriod,
  MarketSduiVipPack,
  MatchHistoryItem,
  ServerTransaction,
  SpinPrize,
  TableThemeId,
  TableTier,
  UserProfile,
  VipSkin,
  VipSkinId,
} from './types/shelem';
import {
  addFriendOnServer,
  buyVipPackOnServer,
  buyVipSkinOnServer,
  checkoutFiatCoinsOnServer,
  claimLeagueRewardOnServer,
  claimRewardOnServer,
  declineRoomInviteOnServer,
  enterMatchEscrowOnServer,
  enterRoomOnServer,
  exchangeAssetOnServer,
  fetchFriendsOnServer,
  fetchFriendsPresenceOnServer,
  fetchNotificationsOnServer,
  markAllNotificationsReadOnServer,
  markNotificationReadOnServer,
  ServerProgressionState,
  settleMatchOnServer,
  transferAssetOnServer,
  triggerReferralStageOnServer,
  updateActiveSkinOnServer,
  updateInvitePrivacyOnServer,
  measureServerPingMs,
  updateProfileOnServer,
  updateSpectatePrivacyOnServer,
  verifyCryptoDepositOnServer,
  WalletResponse,
  watchAdRewardOnServer,
} from './utils/apiClient';
import { precacheAllCardAssets } from './utils/assetPreloader';
import { stopStreamSafely } from './utils/audioProcessor';
import { playUiTone } from './utils/formatters';
import {
  endVerifiedSession,
  hasActiveSession,
  startVerifiedSession,
} from './utils/sessionService';

const STORAGE_KEY = 'shelem_live_state_v2';
const LEGACY_STORAGE_KEY = 'shelem_live_state_v1';

interface PersistedState {
  screen: AppScreen;
  user: UserProfile;
  matchHistory: MatchHistoryItem[];
  friends: FriendItem[];
  cardBack: CardBackId;
  tableTheme: TableThemeId;
  cameraQuality: CameraQuality;
  language: AppLanguage;
  soundEnabled: boolean;
  lastDailyClaimDate: string | null;
  lastWheelSpinDate: string | null;
  leagueSeasonClaimed: boolean;
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadInitialState(): PersistedState {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed.user && parsed.screen) {
        const safeLevel = Math.max(0, Math.floor(Number(parsed.user.level ?? 0)));
        const expectedNext = getXpRequiredForLevel(safeLevel);
        const rawXp = Math.max(0, Math.floor(Number(parsed.user.xp ?? 0)));
        const normalizedXp = Math.min(expectedNext - 1, rawXp);
        const validSkinIds = new Set<VipSkinId>([
          'none',
          'gold_shades',
          'thug_glasses',
          'heart_glasses',
          'cyber_visor',
        ]);
        const safeActiveSkin: VipSkinId = validSkinIds.has(parsed.user.activeSkin)
          ? parsed.user.activeSkin
          : 'gold_shades';
        const safeOwnedSkins: VipSkinId[] = Array.from(
          new Set<VipSkinId>([
            'none',
            'gold_shades',
            'thug_glasses',
            'heart_glasses',
            ...(parsed.user.ownedSkins || []).filter((id): id is VipSkinId => validSkinIds.has(id)),
          ])
        );
        const migratedCoins =
          parsed.user.coins >= 100000
            ? Math.round(parsed.user.coins / 100)
            : parsed.user.coins;
        const migratedReferral =
          (parsed.user.referralEarnings || 0) >= 10000
            ? Math.round((parsed.user.referralEarnings || 0) / 100)
            : parsed.user.referralEarnings || 0;
        return {
          screen: parsed.screen === 'GAME' || parsed.screen === 'MATCHMAKING' ? 'HOME' : parsed.screen,
          user: {
            ...parsed.user,
            coins: migratedCoins,
            referralEarnings: migratedReferral,
            level: safeLevel,
            xp: normalizedXp,
            xpNext: expectedNext,
            defaultWins: parsed.user.defaultWins ?? 0,
            defaultLosses: parsed.user.defaultLosses ?? 0,
            leaguePointsWeekly: parsed.user.leaguePointsWeekly ?? 0,
            leaguePointsMonthly: parsed.user.leaguePointsMonthly ?? 0,
            leaguePointsSeasonal: parsed.user.leaguePointsSeasonal ?? 0,
            verifiedReferrals: parsed.user.verifiedReferrals ?? 0,
            pendingReferrals: parsed.user.pendingReferrals ?? 0,
            unlockedHonors: parsed.user.unlockedHonors ?? [],
            claimedHonorRewards: parsed.user.claimedHonorRewards ?? [],
            activeSkin: safeActiveSkin,
            ownedSkins: safeOwnedSkins,
            dailyStreakDay: parsed.user.dailyStreakDay || 1,
            dailyClaimedDays: parsed.user.dailyClaimedDays || [],
            lastPlayedDate: parsed.user.lastPlayedDate || null,
          },
          matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory : [],
          friends: Array.isArray(parsed.friends) ? parsed.friends : [],
          cardBack: parsed.cardBack || 'saltanat',
          tableTheme: parsed.tableTheme || 'emerald',
          cameraQuality: parsed.cameraQuality || '480p',
          language: parsed.language || 'fa',
          soundEnabled: parsed.soundEnabled ?? true,
          lastDailyClaimDate: parsed.lastDailyClaimDate || null,
          lastWheelSpinDate: parsed.lastWheelSpinDate || null,
          leagueSeasonClaimed: Boolean(parsed.leagueSeasonClaimed),
        };
      }
    }
  } catch {
    // Fallback to defaults
  }
  return {
    screen: 'LOGIN',
    user: createEmptyUserProfile(),
    matchHistory: [],
    friends: [],
    cardBack: 'saltanat',
    tableTheme: 'emerald',
    cameraQuality: '480p',
    language: 'fa',
    soundEnabled: true,
    lastDailyClaimDate: null,
    lastWheelSpinDate: null,
    leagueSeasonClaimed: false,
  };
}

export default function App() {
  const [initial] = useState<PersistedState>(() => loadInitialState());

  const [screen, setScreen] = useState<AppScreen>(initial.screen);
  const [user, setUser] = useState<UserProfile>(initial.user);
  const [walletAddress, setWalletAddress] = useState<string | undefined>(undefined);
  const [transactions, setTransactions] = useState<ServerTransaction[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchHistoryItem[]>(initial.matchHistory);
  const [friends, setFriends] = useState<FriendItem[]>(initial.friends);
  const [initialChatFriendId, setInitialChatFriendId] = useState<string | null>(null);

  const [cardBack, setCardBack] = useState<CardBackId>(initial.cardBack);
  const [tableTheme, setTableTheme] = useState<TableThemeId>(initial.tableTheme);
  const [cameraQuality, setCameraQuality] = useState<CameraQuality>(initial.cameraQuality);
  const [language, setLanguage] = useState<AppLanguage>(initial.language);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initial.soundEnabled);
  const [lastDailyClaimDate, setLastDailyClaimDate] = useState<string | null>(initial.lastDailyClaimDate);
  const [lastWheelSpinDate, setLastWheelSpinDate] = useState<string | null>(initial.lastWheelSpinDate);
  const [leagueSeasonClaimed, setLeagueSeasonClaimed] = useState<boolean>(initial.leagueSeasonClaimed);

  // Active game session state
  const [selectedTier, setSelectedTier] = useState<TableTier>(TABLE_TIERS[0]);
  const [isPractice, setIsPractice] = useState(false);
  const [practiceMode, setPracticeMode] = useState<'offline' | 'online'>('offline');
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [simulatedCam, setSimulatedCam] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);

  // Modals
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletTab, setWalletTab] = useState<'exchange' | 'transfer' | 'deposit' | 'fiat'>('exchange');
  const [wheelOpen, setWheelOpen] = useState(false);
  const [referralOpen, setReferralOpen] = useState(false);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [appNotifications, setAppNotifications] = useState<AppNotificationItem[]>([]);
  const [inviteRoomId, setInviteRoomId] = useState<string | null>(null);
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [practicePickerOpen, setPracticePickerOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [leaguePeriod, setLeaguePeriod] = useState<LeaguePeriod>('weekly');
  const [coinFlyBurst, setCoinFlyBurst] = useState<CoinFlyBurst | null>(null);

  const triggerCoinFly = useCallback(
    (originRect?: DOMRect, asset: 'COINS' | 'USDT' = 'COINS', count = 9) => {
      const fromX = originRect
        ? originRect.left + originRect.width * 0.5
        : window.innerWidth * 0.5;
      const fromY = originRect
        ? originRect.top + originRect.height * 0.5
        : window.innerHeight * 0.52;
      setCoinFlyBurst({ id: Date.now() + Math.random(), count, fromX, fromY, asset });
    },
    []
  );

  const applyWalletResponse = useCallback((res: WalletResponse) => {
    setUser((prev) => ({
      ...prev,
      coins: res.coins,
      usdt: res.usdt,
    }));
    if (res.walletAddress) setWalletAddress(res.walletAddress);
    if (Array.isArray(res.transactions)) setTransactions(res.transactions);
  }, []);

  const applyProgressionState = useCallback((prog?: Partial<ServerProgressionState>) => {
    if (!prog) return;
    setUser((prev) => {
      const nextLv = typeof prog.level === 'number' ? Math.max(0, prog.level) : prev.level;
      const nextXpMax =
        typeof prog.xpNext === 'number' && prog.xpNext > 0
          ? prog.xpNext
          : getXpRequiredForLevel(nextLv);
      return {
        ...prev,
        level: nextLv,
        xp: typeof prog.xp === 'number' ? Math.max(0, prog.xp) : prev.xp,
        xpNext: nextXpMax,
        defaultWins: typeof prog.defaultWins === 'number' ? prog.defaultWins : prev.defaultWins,
        defaultLosses: typeof prog.defaultLosses === 'number' ? prog.defaultLosses : prev.defaultLosses,
        leaguePointsWeekly:
          prog.leaguePoints && typeof prog.leaguePoints.weekly === 'number'
            ? prog.leaguePoints.weekly
            : prev.leaguePointsWeekly,
        leaguePointsMonthly:
          prog.leaguePoints && typeof prog.leaguePoints.monthly === 'number'
            ? prog.leaguePoints.monthly
            : prev.leaguePointsMonthly,
        leaguePointsSeasonal:
          prog.leaguePoints && typeof prog.leaguePoints.seasonal === 'number'
            ? prog.leaguePoints.seasonal
            : prev.leaguePointsSeasonal,
        verifiedReferrals:
          typeof prog.verifiedReferrals === 'number'
            ? prog.verifiedReferrals
            : prev.verifiedReferrals,
        pendingReferrals:
          typeof prog.pendingReferrals === 'number'
            ? prog.pendingReferrals
            : prev.pendingReferrals,
        referralCount:
          typeof prog.verifiedReferrals === 'number'
            ? prog.verifiedReferrals
            : prev.referralCount,
        unlockedHonors: Array.isArray(prog.unlockedHonors)
          ? prog.unlockedHonors
          : prev.unlockedHonors,
        claimedHonorRewards: Array.isArray(prog.claimedHonorRewards)
          ? prog.claimedHonorRewards
          : prev.claimedHonorRewards,
      };
    });
  }, []);

  const ensureServerSession = useCallback(
    async (profileOverride?: Partial<UserProfile>) => {
      const targetUser = { ...user, ...profileOverride };
      if (targetUser.isGuest) return;
      if (hasActiveSession() && !profileOverride) return;
      try {
        const res = await startVerifiedSession({
          userId: targetUser.id,
          handle: targetUser.handle,
          displayName: targetUser.displayName,
          avatarUrl: targetUser.avatarUrl,
          isVip: targetUser.isVip,
          phone: targetUser.phone,
        });
        setWalletAddress(res.account.walletAddress);
        setTransactions(res.transactions);
        setUser((prev) => ({
          ...prev,
          id: res.account.userId,
          handle: res.account.handle || prev.handle,
          displayName: res.account.displayName || prev.displayName,
          bio: typeof res.account.bio === 'string' ? res.account.bio : prev.bio,
          avatarUrl: res.account.avatarUrl || prev.avatarUrl,
          phone: typeof res.account.phone === 'string' ? res.account.phone : prev.phone,
          phoneVerified:
            typeof res.account.phoneVerified === 'boolean'
              ? res.account.phoneVerified
              : prev.phoneVerified,
          gamesPlayed:
            typeof res.account.gamesPlayed === 'number'
              ? res.account.gamesPlayed
              : prev.gamesPlayed,
          wins: typeof res.account.wins === 'number' ? res.account.wins : prev.wins,
          defaultLosses:
            typeof res.account.losses === 'number'
              ? res.account.losses
              : prev.defaultLosses,
          shelemCount:
            typeof res.account.shelemCount === 'number'
              ? res.account.shelemCount
              : prev.shelemCount,
          coins: res.account.coins,
          usdt: res.account.usdt,
          isVip: Boolean(res.account.isVip),
          vipExpiresAt: res.account.vipExpiresAt ?? prev.vipExpiresAt,
          ownedSkins: Array.isArray(res.account.ownedSkins)
            ? (res.account.ownedSkins as VipSkinId[])
            : prev.ownedSkins,
          activeSkin: (res.account.activeSkin as VipSkinId) || prev.activeSkin || 'none',
          trialSkinId: (res.account.trialSkinId as VipSkinId) ?? prev.trialSkinId ?? null,
          trialSkinExpiresAt:
            res.account.trialSkinExpiresAt ?? prev.trialSkinExpiresAt ?? null,
          allowFriendSpectate:
            typeof res.account.allowFriendSpectate === 'boolean'
              ? res.account.allowFriendSpectate
              : prev.allowFriendSpectate ?? true,
          invitePolicy:
            res.account.invitePolicy || prev.invitePolicy || 'EVERYONE',
          inviteNotifyPolicy:
            res.account.inviteNotifyPolicy || prev.inviteNotifyPolicy || 'EVERYONE',
        }));
        applyProgressionState(res.account);
      } catch {
        // Server unavailable fallback keeps local UI responsive
      }
    },
    [user, applyProgressionState]
  );

  // Sync server session, preload all card assets, lock orientation, and measure ping
  useEffect(() => {
    void precacheAllCardAssets();
    if (typeof window !== 'undefined' && window.screen && window.screen.orientation && typeof window.screen.orientation.lock === 'function') {
      window.screen.orientation.lock('portrait').catch(() => {});
    }
    void measureServerPingMs();
    const pingTimer = window.setInterval(() => {
      void measureServerPingMs();
    }, 8000);

    if (!user.isGuest && screen !== 'LOGIN') {
      void ensureServerSession();
    }
    return () => window.clearInterval(pingTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll server notifications (table invitations, etc.) while signed in.
  useEffect(() => {
    if (user.isGuest) return;
    let cancelled = false;
    const load = async () => {
      try {
        await ensureServerSession();
        const res = await fetchNotificationsOnServer();
        if (cancelled) return;
        setAppNotifications(
          (res.notifications || []).map((n) => ({
            id: n.id,
            category: 'app' as const,
            title: n.type === 'TABLE_INVITE' ? 'دعوت به میز' : 'اعلان',
            body: n.message,
            timeLabel: new Date(n.createdAt).toLocaleTimeString('fa-IR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            read: n.read,
            inviteType: n.type === 'TABLE_INVITE' ? ('TABLE_INVITE' as const) : undefined,
            roomId: n.roomId,
            roomTitle: n.roomTitle,
            inviteSeat: n.seat,
            fromName: n.fromName,
          }))
        );
      } catch {
        // ignore transient errors
      }
    };
    void load();
    const timer = window.setInterval(load, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user.isGuest]);

  // Sync real server friends list, unread DM counts, and presence periodically
  useEffect(() => {
    if (user.isGuest) return;
    let cancelled = false;
    const syncFriends = async () => {
      try {
        await ensureServerSession();
        const serverList = await fetchFriendsOnServer();
        if (cancelled || !serverList || !Array.isArray(serverList.friends)) return;
        setFriends(
          serverList.friends.map((f) => ({
            id: f.id,
            name: f.name,
            handle: f.handle,
            avatarUrl: f.avatarUrl,
            level: f.level,
            isVip: f.isVip,
            status: f.status,
            lastMessage: f.lastMessage,
            lastTime: f.lastTime,
            unread: f.unread,
            avatarSeed: f.avatarSeed,
            phoneVerified: f.phoneVerified,
            gamesPlayed: f.gamesPlayed,
            wins: f.wins,
            shelemCount: f.shelemCount,
          }))
        );
        setUser((prev) => ({ ...prev, friendsCount: serverList.friends.length }));
      } catch {
        // Fallback: refresh presence for already-loaded list
        try {
          const res = await fetchFriendsPresenceOnServer(friends.map((f) => f.handle));
          if (cancelled || !res || !res.friends || res.friends.length === 0) return;
          const presenceMap = new Map(res.friends.map((p) => [p.handle.toLowerCase(), p.status]));
          setFriends((prev) =>
            prev.map((f) => {
              const serverStatus = presenceMap.get(f.handle.toLowerCase());
              if (!serverStatus) return f;
              return {
                ...f,
                status: serverStatus === 'offline' ? 'offline' : serverStatus === 'in_game' ? 'in_game' : 'online',
              };
            })
          );
        } catch {
          // ignore transient errors
        }
      }
    };
    void syncFriends();
    const timer = window.setInterval(syncFriends, 7000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.isGuest]);

  useEffect(() => {
    try {
      const toSave: PersistedState = {
        screen: screen === 'GAME' || screen === 'MATCHMAKING' ? 'HOME' : screen,
        user,
        matchHistory,
        friends,
        cardBack,
        tableTheme,
        cameraQuality,
        language,
        soundEnabled,
        lastDailyClaimDate,
        lastWheelSpinDate,
        leagueSeasonClaimed,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore storage quota issues
    }
  }, [
    screen,
    user,
    matchHistory,
    friends,
    cardBack,
    tableTheme,
    cameraQuality,
    language,
    soundEnabled,
    lastDailyClaimDate,
    lastWheelSpinDate,
    leagueSeasonClaimed,
  ]);

  const today = getTodayKey();
  const dailyClaimed = lastDailyClaimDate === today;
  const canSpinWheel = lastWheelSpinDate !== today;

  const handleLoginAccount = async (displayName: string, handle: string) => {
    playUiTone('win', soundEnabled);
    const base = createEmptyUserProfile();
    const nextUser: UserProfile = {
      ...base,
      id: `usr_${handle.replace(/^@/, '').toLowerCase()}`,
      isGuest: false,
      displayName,
      handle,
      referralCode: `SH-${handle.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}`,
    };
    setUser(nextUser);
    setScreen('HOME');
    await ensureServerSession(nextUser);
  };

  const handleLoginGuest = async () => {
    playUiTone('click', soundEnabled);
    await endVerifiedSession();
    setWalletAddress(undefined);
    setTransactions([]);
    setUser({
      ...createEmptyUserProfile(),
      id: 'guest_local',
      displayName: 'مهمان شلم',
      handle: '@Guest',
      isGuest: true,
    });
    setScreen('HOME');
  };

  const handleAddFriend = async (
    handle: string,
    _displayName?: string
  ): Promise<{ ok: boolean; error?: string; friendId?: string }> => {
    const clean = handle.trim().startsWith('@') ? handle.trim() : `@${handle.trim()}`;
    const existing = friends.find((f) => f.handle.toLowerCase() === clean.toLowerCase());
    if (existing) return { ok: true, friendId: existing.id };

    try {
      await ensureServerSession();
      const res = await addFriendOnServer(clean);
      const added = res.friend;
      if (added) {
        setFriends((prev) => {
          if (prev.some((f) => f.id === added.id || f.handle.toLowerCase() === added.handle.toLowerCase())) {
            return prev;
          }
          return [
            {
              id: added.id,
              name: added.name,
              handle: added.handle,
              avatarUrl: added.avatarUrl,
              level: added.level,
              isVip: added.isVip,
              status: added.status,
              lastMessage: added.lastMessage,
              lastTime: added.lastTime,
              unread: added.unread,
              avatarSeed: added.avatarSeed,
              phoneVerified: added.phoneVerified,
              gamesPlayed: added.gamesPlayed,
              wins: added.wins,
              shelemCount: added.shelemCount,
            },
            ...prev,
          ];
        });
        setUser((p) => ({ ...p, friendsCount: res.friends }));
        return { ok: true, friendId: added.id };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'افزودن دوست روی سرور ناموفق بود.',
      };
    }
  };

  const handleFriendRequestFromProfile = (player: PublicPlayerProfile) => {
    void handleAddFriend(player.handle, player.displayName);
  };

  const handleDirectMessageFromProfile = (player: PublicPlayerProfile) => {
    void handleAddFriend(player.handle, player.displayName).then((res) => {
      if (res.friendId) {
        setInitialChatFriendId(res.friendId);
        setScreen('FRIENDS');
      }
    });
  };

  const handleStartTable = (tier: TableTier) => {
    setSelectedTier(tier);
    setIsPractice(false);
    setScreen('MATCHMAKING');
  };

  const handleOpenPracticePicker = () => {
    setPracticePickerOpen(true);
  };

  const handleLaunchPractice = ({
    mode,
    jokerMode,
    targetScore,
  }: {
    mode: 'offline' | 'online';
    jokerMode: boolean;
    targetScore: number;
  }) => {
    setPracticePickerOpen(false);
    setSelectedTier({
      id: `practice_table_${mode}`,
      title: mode === 'online' ? 'تمرین آنلاین (سرور)' : 'تمرین آفلاین',
      subtitle: `۴ نفره · رایگان · ${jokerMode ? 'با جوکر (۲۰۰)' : 'بدون جوکر (۱۶۵)'} · تا ${targetScore}`,
      currency: 'COINS',
      entryFee: 0,
      prizePool: 0,
      jokerMode,
      requiresCameraMic: false,
      targetScore,
      playersOnline: 1,
      maxPlayers: 4,
      theme: 'emerald',
    });
    setPracticeMode(mode);
    setIsPractice(true);
    setActiveRoomId(null);
    setCameraStream(null);
    setSimulatedCam(true);
    setScreen('GAME');
  };

  const handleJoinPrivateCode = (code: string, password?: string) => {
    const feeMul = user.isVip ? 3.96 : 3.6;
    handleStartTable({
      id: `private_${code}`,
      title: `میز خصوصی ${code}`,
      subtitle: `۴ نفره · با دوستان · با جوکر${password ? ' · رمزدار' : ''}`,
      currency: 'COINS',
      entryFee: 50,
      prizePool: Math.round(50 * feeMul),
      targetScore: 900,
      jokerMode: true,
      requiresCameraMic: false,
      inviteCode: code,
      isPublic: false,
      password,
      playersOnline: 0,
      maxPlayers: 4,
      theme: 'gold',
    });
  };

  const handleAcceptTableInvite = async (item: AppNotificationItem) => {
    if (!item.roomId) return;
    try {
      await ensureServerSession();
      const res = await enterRoomOnServer({ roomId: item.roomId });
      const r = res.room;
      const feeMul = user.isVip ? 3.96 : 3.6;
      setSelectedTier({
        id: r.tierId,
        title: r.title,
        subtitle: `۴ نفره · ورودی ${r.entryCoins} سکه`,
        currency: r.currency,
        entryFee: r.currency === 'USDT' ? r.entryUsdt : r.entryCoins,
        prizePool:
          r.currency === 'USDT'
            ? Number((r.entryUsdt * feeMul).toFixed(2))
            : Math.round(r.entryCoins * feeMul),
        jokerMode: true,
        requiresCameraMic: false,
        targetScore: 500,
        playersOnline: r.occupied,
        maxPlayers: 4,
        theme: 'emerald',
        inviteCode: r.inviteCode,
        isPublic: !r.isPrivate,
        isHost: r.hostUserId === user.id,
      });
      setIsPractice(Boolean(r.isPractice));
      setInviteRoomId(r.id);
      setNotificationsOpen(false);
      setScreen('MATCHMAKING');
      void markNotificationReadOnServer(item.id).catch(() => undefined);
    } catch {
      setAppNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    }
  };

  const handleDeclineTableInvite = async (item: AppNotificationItem) => {
    if (item.roomId) {
      try {
        await declineRoomInviteOnServer(item.roomId, item.inviteSeat);
      } catch {
        // ignore
      }
    }
    setAppNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    void markNotificationReadOnServer(item.id).catch(() => undefined);
  };

  const handleCompleteMatch = async ({
    match,
    coinsDelta,
    usdtDelta,
    xpDelta,
    won,
    wasShelem,
    alreadySettledOnServer,
  }: {
    match: MatchHistoryItem;
    coinsDelta: number;
    usdtDelta: number;
    xpDelta: number;
    won: boolean;
    wasShelem: boolean;
    alreadySettledOnServer?: boolean;
  }) => {
    if (user.isGuest) return;

    const todayKey = getTodayKey();
    const isOfficialTable = !isPractice && isDefaultTableId(selectedTier.id);
    const rule = isOfficialTable ? DEFAULT_TABLE_XP_RULES[selectedTier.id] : undefined;
    const localXpGain = rule ? (won ? rule.win : rule.loss) : Math.max(0, xpDelta);
    const finalXpGain = isOfficialTable ? localXpGain : 0;

    setMatchHistory((prev) => [match, ...prev]);

    if (won && (coinsDelta > 0 || usdtDelta > 0)) {
      triggerCoinFly(undefined, usdtDelta > 0 && coinsDelta <= 0 ? 'USDT' : 'COINS', 12);
    }

    // Live multiplayer matches are already settled atomically for all 4 players on the server.
    if (alreadySettledOnServer) {
      setUser((prev) => ({
        ...prev,
        gamesPlayed: prev.gamesPlayed + 1,
        wins: prev.wins + (won ? 1 : 0),
        shelemCount: prev.shelemCount + (wasShelem && won ? 1 : 0),
        lastPlayedDate: todayKey,
      }));
      try {
        const res = await startVerifiedSession({
          userId: user.id,
          handle: user.handle,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
          isVip: user.isVip,
          phone: user.phone,
        });
        setWalletAddress(res.account.walletAddress);
        setTransactions(res.transactions);
        setUser((prev) => ({
          ...prev,
          coins: res.account.coins,
          usdt: res.account.usdt,
          isVip: res.account.isVip,
          vipExpiresAt: res.account.vipExpiresAt ?? prev.vipExpiresAt,
        }));
        applyProgressionState(res.account);
      } catch {
        // Keep UI responsive
      }
      return;
    }

    setUser((prev) => {
      let lv = Math.max(0, prev.level ?? 0);
      let xpPool = Math.max(0, prev.xp || 0) + finalXpGain;
      let req = getXpRequiredForLevel(lv);
      while (xpPool >= req) {
        xpPool -= req;
        lv += 1;
        req = getXpRequiredForLevel(lv);
      }
      return {
        ...prev,
        coins: Math.max(0, prev.coins + coinsDelta),
        usdt: Math.max(0, prev.usdt + usdtDelta),
        xp: xpPool,
        level: lv,
        xpNext: req,
        defaultWins: (prev.defaultWins ?? 0) + (isOfficialTable && won ? 1 : 0),
        defaultLosses: (prev.defaultLosses ?? 0) + (isOfficialTable && !won ? 1 : 0),
        leaguePointsWeekly: (prev.leaguePointsWeekly ?? 0) + finalXpGain,
        leaguePointsMonthly: (prev.leaguePointsMonthly ?? 0) + finalXpGain,
        leaguePointsSeasonal: (prev.leaguePointsSeasonal ?? 0) + finalXpGain,
        gamesPlayed: prev.gamesPlayed + 1,
        wins: prev.wins + (won ? 1 : 0),
        shelemCount: prev.shelemCount + (wasShelem && won ? 1 : 0),
        lastPlayedDate: todayKey,
      };
    });

    if (!isPractice && (selectedTier.entryFee > 0 || isOfficialTable)) {
      try {
        await ensureServerSession();
        const feeMul = user.isVip ? 3.96 : 3.6;
        const payoutAmount = won
          ? selectedTier.currency === 'USDT'
            ? Number((selectedTier.entryFee * feeMul).toFixed(3))
            : Math.round(selectedTier.entryFee * feeMul)
          : 0;
        const res = await settleMatchOnServer({
          tableId: selectedTier.id,
          tableTitle: match.tableName,
          won,
          wasShelem,
          payoutAmount,
          currency: match.currency,
          myScore: match.myScore,
          opponentScore: match.opponentScore,
          isDefaultTable: isOfficialTable,
        });
        applyWalletResponse(res);
        applyProgressionState(res.progression);
      } catch {
        // Keep responsive if offline
      }
    }
  };

  const openWallet = (tab: 'exchange' | 'transfer' | 'deposit' | 'fiat' = 'exchange') => {
    if (user.isGuest) {
      setScreen('LOGIN');
      return;
    }
    setWalletTab(tab);
    setWalletOpen(true);
  };

  const handleReferralStage = async (
    stage: 'INSTALL' | 'VERIFY_LEVEL_1',
    originRect?: DOMRect
  ) => {
    triggerCoinFly(originRect, 'COINS', stage === 'INSTALL' ? 5 : 10);
    try {
      await ensureServerSession();
      const res = await triggerReferralStageOnServer(stage);
      applyWalletResponse(res);
      applyProgressionState(res.progression);
      setUser((p) => ({
        ...p,
        referralEarnings: (p.referralEarnings || 0) + (res.awardedCoins || 0),
      }));
    } catch {
      setUser((p) => {
        if (stage === 'INSTALL') {
          return {
            ...p,
            coins: p.coins + REFERRAL_INSTALL_COINS,
            pendingReferrals: (p.pendingReferrals ?? 0) + 1,
            referralEarnings: (p.referralEarnings || 0) + REFERRAL_INSTALL_COINS,
          };
        }
        if ((p.pendingReferrals ?? 0) <= 0) return p;
        const nextVerified = (p.verifiedReferrals ?? 0) + 1;
        const unlockedAlready = Boolean(p.unlockedHonors?.includes('loyal_friend'));
        const unlockNow = !unlockedAlready && nextVerified >= REFERRAL_LOYAL_FRIEND_TARGET;
        const bonus =
          REFERRAL_VERIFIED_REMAINING_COINS +
          (unlockNow ? REFERRAL_LOYAL_FRIEND_BONUS_COINS : 0);
        return {
          ...p,
          coins: p.coins + bonus,
          pendingReferrals: Math.max(0, (p.pendingReferrals ?? 0) - 1),
          verifiedReferrals: nextVerified,
          referralCount: nextVerified,
          referralEarnings: (p.referralEarnings || 0) + bonus,
          unlockedHonors: unlockNow
            ? Array.from(new Set([...(p.unlockedHonors || []), 'loyal_friend']))
            : p.unlockedHonors,
        };
      });
    }
  };

  const handleWatchAdReward = async (originRect?: DOMRect): Promise<boolean> => {
    try {
      await ensureServerSession();
      const res = await watchAdRewardOnServer('COINS');
      if (!res.available) return false;
      applyWalletResponse(res);
      triggerCoinFly(originRect, 'COINS', 9);
      return true;
    } catch {
      return false;
    }
  };

  if (screen === 'LOGIN') {
    return (
      <I18nProvider lang={language} setLang={setLanguage}>
        <LoginScreen
          onLoginAccount={handleLoginAccount}
          onLoginGuest={handleLoginGuest}
        />
      </I18nProvider>
    );
  }

  if (screen === 'GAME') {
    return (
      <I18nProvider lang={language} setLang={setLanguage}>
        <GameTableScreen
          roomId={activeRoomId}
          tier={selectedTier}
          isPractice={isPractice}
          practiceMode={practiceMode}
          user={user}
          cardBack={cardBack}
          tableTheme={tableTheme}
          soundEnabled={soundEnabled}
          cameraStream={cameraStream}
          simulatedCam={simulatedCam}
          onExitTable={() => {
            if (cameraStream) {
              stopStreamSafely(cameraStream);
              setCameraStream(null);
            }
            setActiveRoomId(null);
            setScreen('HOME');
          }}
          onOpenRules={() => setRulesOpen(true)}
          onSelectSkin={(skinId) => {
            setUser((prev) => ({ ...prev, activeSkin: skinId }));
            if (!user.isGuest) {
              void updateActiveSkinOnServer({ activeSkin: skinId }).catch(() => {});
            }
          }}
          onSendFriendRequest={handleFriendRequestFromProfile}
          onSendDirectMessage={handleDirectMessageFromProfile}
          onCompleteMatch={handleCompleteMatch}
        />
        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
        <CoinFlyOverlay burst={coinFlyBurst} />
      </I18nProvider>
    );
  }

  const unreadFriendsList = friends.filter((f) => f.unread > 0);
  const unreadFriendsCount = unreadFriendsList.reduce((sum, f) => sum + f.unread, 0);
  const unreadAppNotifCount = appNotifications.filter((n) => !n.read).length;
  const totalNotificationsCount =
    unreadAppNotifCount + unreadFriendsCount + friendRequests.length;

  return (
    <I18nProvider lang={language} setLang={setLanguage}>
    <AppShell
      activeScreen={screen}
      user={user}
      soundEnabled={soundEnabled}
      unreadFriendsCount={unreadFriendsCount}
      unreadNotificationsCount={totalNotificationsCount}
      onNavigate={(next) => {
        playUiTone('click', soundEnabled);
        setScreen(next);
      }}
      onToggleSound={() => setSoundEnabled((p) => !p)}
      onOpenWallet={() => openWallet('exchange')}
      onOpenSettings={() => setSettingsOpen(true)}
      onOpenMenu={() => {
        playUiTone('click', soundEnabled);
        setMenuOpen(true);
      }}
      onOpenNotifications={() => {
        playUiTone('click', soundEnabled);
        setNotificationsOpen(true);
      }}
      onOpenRewards={() => {
        playUiTone('click', soundEnabled);
        if (user.isGuest) setScreen('LOGIN');
        else setScreen('REWARDS');
      }}
      onRequestAuth={() => setScreen('LOGIN')}
    >
      {screen === 'HOME' && (
        <HomeScreen
          user={user}
          soundEnabled={soundEnabled}
          dailyClaimed={dailyClaimed}
          lastMatch={matchHistory[0]}
          onNavigate={setScreen}
          onOpenLeaguePeriod={(period) => {
            setLeaguePeriod(period);
            setScreen('LEAGUES');
          }}
          onQuickPlayTable={handleStartTable}
          onStartPractice={handleOpenPracticePicker}
          onOpenDailyReward={() => setDailyModalOpen(true)}
          onJoinPrivateCode={handleJoinPrivateCode}
          onOpenWheel={() => setWheelOpen(true)}
          onOpenReferral={() => setReferralOpen(true)}
          onRequestAuth={() => setScreen('LOGIN')}
        />
      )}

      {screen === 'TABLES' && (
        <TablesScreen
          user={user}
          soundEnabled={soundEnabled}
          onSelectTable={handleStartTable}
          onJoinPrivateCode={handleJoinPrivateCode}
          onStartPractice={handleOpenPracticePicker}
          onOpenRules={() => setRulesOpen(true)}
          onEnsureSession={() => ensureServerSession()}
          onApplyWalletResponse={applyWalletResponse}
          onRequestAuth={() => setScreen('LOGIN')}
          onOpenWallet={() => openWallet('deposit')}
          onOpenSettings={() => setSettingsOpen(true)}
          onBack={() => setScreen('HOME')}
        />
      )}

      {screen === 'MATCHMAKING' && (
        <MatchmakingScreen
          tier={selectedTier}
          user={user}
          soundEnabled={soundEnabled}
          cameraQuality={cameraQuality}
          friends={friends}
          inviteRoomId={inviteRoomId}
          onCancel={() => {
            setInviteRoomId(null);
            setScreen('TABLES');
          }}
          onSendFriendRequest={handleFriendRequestFromProfile}
          onSendDirectMessage={handleDirectMessageFromProfile}
          onInviteToGame={(p) => handleJoinPrivateCode(`VIP-${p.displayName.slice(0, 2)}`)}
          onReadyToPlay={async (stream, sim, roomId) => {
            if (!user.isGuest && selectedTier.entryFee > 0) {
              try {
                await ensureServerSession();
                const res = await enterMatchEscrowOnServer({
                  tableTitle: selectedTier.title,
                  entryFee: selectedTier.entryFee,
                  currency: selectedTier.currency,
                });
                applyWalletResponse(res);
              } catch {
                // Fallback decrement locally if server offline
                setUser((prev) => ({
                  ...prev,
                  coins:
                    selectedTier.currency === 'COINS'
                      ? Math.max(0, prev.coins - selectedTier.entryFee)
                      : prev.coins,
                  usdt:
                    selectedTier.currency === 'USDT'
                      ? Math.max(0, prev.usdt - selectedTier.entryFee)
                      : prev.usdt,
                }));
              }
            }
            setActiveRoomId(roomId || null);
            setCameraStream(stream);
            setSimulatedCam(sim);
            setScreen('GAME');
          }}
        />
      )}

      {screen === 'LEAGUES' && (
        <LeaguesScreen
          user={user}
          soundEnabled={soundEnabled}
          initialPeriod={leaguePeriod}
          seasonClaimed={leagueSeasonClaimed}
          onBack={() => setScreen('HOME')}
          onSendFriendRequest={handleFriendRequestFromProfile}
          onSendDirectMessage={handleDirectMessageFromProfile}
          onInviteToGame={(p) => handleJoinPrivateCode(`VIP-${p.displayName.slice(0, 2)}`)}
          onClaimSeasonReward={async (seasonId, prizeUsdt, bonusCoins) => {
            await ensureServerSession();
            const res = await claimLeagueRewardOnServer({
              seasonId,
              prizeUsdt,
              bonusCoins,
            });
            setLeagueSeasonClaimed(true);
            applyWalletResponse(res);
          }}
        />
      )}

      {screen === 'MARKET' && (
        <MarketScreen
          user={user}
          cardBack={cardBack}
          soundEnabled={soundEnabled}
          onSelectCardBack={setCardBack}
          onBuySkin={async (skin: VipSkin) => {
            try {
              await ensureServerSession();
              const res = await buyVipSkinOnServer({
                skinId: skin.id,
                skinName: skin.name,
                priceCoins: skin.priceCoins,
              });
              applyWalletResponse(res);
            } catch {
              setUser((prev) => ({
                ...prev,
                coins: Math.max(0, prev.coins - skin.priceCoins),
              }));
            }
            setUser((prev) => ({
              ...prev,
              ownedSkins: prev.ownedSkins.includes(skin.id)
                ? prev.ownedSkins
                : [...prev.ownedSkins, skin.id],
              activeSkin: skin.id,
            }));
          }}
          onEquipSkin={(skinId: VipSkinId) => {
            setUser((prev) => ({ ...prev, activeSkin: skinId }));
            if (!user.isGuest) {
              void updateActiveSkinOnServer({ activeSkin: skinId }).catch(() => {});
            }
          }}
          onBuyCoinPack={async (coins, usdtCost, originRect) => {
            triggerCoinFly(originRect, 'COINS', 10);
            try {
              await ensureServerSession();
              const res = await exchangeAssetOnServer({
                direction: 'USDT_TO_COINS',
                amount: usdtCost,
              });
              applyWalletResponse(res);
            } catch {
              setUser((prev) => ({
                ...prev,
                usdt: Math.max(0, prev.usdt - usdtCost),
                coins: prev.coins + coins,
              }));
            }
          }}
          onBuyVipPack={async (pack: MarketSduiVipPack, currency, originRect) => {
            triggerCoinFly(originRect, currency, 10);
            await ensureServerSession();
            const res = await buyVipPackOnServer({
              packageId: pack.id,
              currency,
            });
            applyWalletResponse(res);
            setUser((prev) => ({
              ...prev,
              isVip: Boolean(res.isVip),
              vipExpiresAt: res.vipExpiresAt,
            }));
          }}
          onWatchAdReward={handleWatchAdReward}
          onOpenFiatBuy={() => openWallet('fiat')}
          onEnsureSession={() => ensureServerSession()}
          onApplyWalletResponse={applyWalletResponse}
          onFlyCoins={(rect, asset) => triggerCoinFly(rect, asset || 'COINS', 9)}
          onRequestAuth={() => setScreen('LOGIN')}
        />
      )}

      {screen === 'FRIENDS' && (
        <FriendsScreen
          user={user}
          friends={friends}
          cardBack={cardBack}
          tableTheme={tableTheme}
          soundEnabled={soundEnabled}
          initialChatFriendId={initialChatFriendId}
          onClearInitialChat={() => setInitialChatFriendId(null)}
          onEnsureSession={() => ensureServerSession()}
          onSendMessage={(friendId, text) => {
            setFriends((prev) =>
              prev.map((f) =>
                f.id === friendId ? { ...f, lastMessage: text, lastTime: 'الان', unread: 0 } : f
              )
            );
          }}
          onAddFriend={(handle, displayName) => handleAddFriend(handle, displayName)}
          onInviteToTable={(friendName) => {
            handleJoinPrivateCode(`VIP-${friendName.slice(0, 2)}`);
          }}
          onRequestAuth={() => setScreen('LOGIN')}
        />
      )}

      {screen === 'PROFILE' && (
        <ProfileScreen
          user={user}
          walletAddress={walletAddress}
          transactions={transactions}
          matchHistory={matchHistory}
          soundEnabled={soundEnabled}
          onVerifyPhone={(phone) => {
            setUser((prev) => ({ ...prev, phone, phoneVerified: true }));
            void updateProfileOnServer({ phone }).catch(() => undefined);
          }}
          onUpdateProfile={async (updates) => {
            if (user.isGuest) {
              setUser((prev) => ({ ...prev, ...updates }));
              return;
            }
            await ensureServerSession();
            const res = await updateProfileOnServer({
              handle: updates.handle,
              displayName: updates.displayName,
              bio: updates.bio,
              phone: updates.phone,
              avatarUrl: updates.avatarUrl,
            });
            setUser((prev) => ({
              ...prev,
              id: res.account.userId,
              handle: res.account.handle,
              displayName: res.account.displayName,
              bio: res.account.bio ?? prev.bio,
              avatarUrl: res.account.avatarUrl || prev.avatarUrl,
              phone: res.account.phone ?? prev.phone,
              phoneVerified: Boolean(res.account.phoneVerified),
              isVip: Boolean(res.account.isVip),
            }));
          }}
          onOpenWallet={(t) => openWallet(t)}
          onOpenFriends={() => setScreen('FRIENDS')}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenMarket={() => setScreen('MARKET')}
          onOpenTables={() => setScreen('TABLES')}
          onOpenReferral={() => setReferralOpen(true)}
          onBack={() => setScreen('HOME')}
          onRequestAuth={() => setScreen('LOGIN')}
        />
      )}

      {screen === 'REWARDS' && (
        <RewardsScreen
          user={user}
          dailyClaimed={dailyClaimed}
          canSpin={canSpinWheel}
          soundEnabled={soundEnabled}
          onOpenDailyTable={() => setDailyModalOpen(true)}
          onOpenWheel={() => setWheelOpen(true)}
          onReferralStage={handleReferralStage}
          onWatchAdReward={handleWatchAdReward}
          onGoToMarket={() => setScreen('MARKET')}
          onRequestAuth={() => setScreen('LOGIN')}
        />
      )}

      {/* Modals */}
      <WalletModal
        open={walletOpen}
        initialTab={walletTab}
        user={user}
        walletAddress={walletAddress}
        soundEnabled={soundEnabled}
        onClose={() => setWalletOpen(false)}
        onBuyCoinsWithUsdt={async (usdtAmount) => {
          await ensureServerSession();
          const res = await exchangeAssetOnServer({
            direction: 'USDT_TO_COINS',
            amount: usdtAmount,
          });
          applyWalletResponse(res);
        }}
        onConvertCoinsToUsdt={async (coinsAmount) => {
          await ensureServerSession();
          const res = await exchangeAssetOnServer({
            direction: 'COINS_TO_USDT',
            amount: coinsAmount,
          });
          applyWalletResponse(res);
        }}
        onTransferAsset={async (target, amount, asset) => {
          await ensureServerSession();
          const res = await transferAssetOnServer({ target, amount, asset });
          applyWalletResponse(res);
        }}
        onVerifyCryptoDeposit={async (txHash, amountUsdt) => {
          await ensureServerSession();
          const res = await verifyCryptoDepositOnServer({ txHash, amountUsdt });
          applyWalletResponse(res);
        }}
        onFiatCheckout={async (pack) => {
          await ensureServerSession();
          const res = await checkoutFiatCoinsOnServer({
            packageId: pack.id,
            coins: pack.coins,
            priceToman: pack.priceToman,
          });
          applyWalletResponse(res);
          return res.refId;
        }}
      />

      <LuckyWheelModal
        open={wheelOpen}
        canSpin={canSpinWheel}
        soundEnabled={soundEnabled}
        onClose={() => setWheelOpen(false)}
        onGoToMarket={() => setScreen('MARKET')}
        onWatchAdForRespin={async () => {
          try {
            await ensureServerSession();
            const res = await watchAdRewardOnServer('WHEEL_RESPIN');
            return Boolean(res.available);
          } catch {
            return false;
          }
        }}
        onSelectTrialSkin={(skinId) => {
          const expiresAt = Date.now() + 7 * 86400_000;
          setUser((p) => ({
            ...p,
            trialSkinId: skinId,
            trialSkinExpiresAt: expiresAt,
            activeSkin: skinId,
          }));
        }}
        onClaimPrize={async (prize: SpinPrize, viaAd: boolean, originRect?: DOMRect) => {
          if (!viaAd) setLastWheelSpinDate(today);
          if (prize.type === 'VIP_3D') {
            setUser((p) => ({
              ...p,
              isVip: true,
              vipExpiresAt: Math.max(Date.now(), p.vipExpiresAt || 0) + 3 * 86400_000,
            }));
            return;
          }
          if (prize.type === 'SKIN_7D') {
            return;
          }
          triggerCoinFly(originRect, prize.type, prize.type === 'USDT' ? 8 : 10);
          try {
            await ensureServerSession();
            const res = await claimRewardOnServer({
              rewardType: 'WHEEL_SPIN',
              amount: prize.value,
              asset: prize.type,
              label: prize.label,
              viaAd,
            });
            applyWalletResponse(res);
          } catch {
            setUser((p) => ({
              ...p,
              coins: prize.type === 'COINS' ? p.coins + prize.value : p.coins,
              usdt: prize.type === 'USDT' ? p.usdt + prize.value : p.usdt,
            }));
          }
        }}
      />

      <DailyRewardModal
        open={dailyModalOpen}
        user={user}
        dailyClaimed={dailyClaimed}
        soundEnabled={soundEnabled}
        onClose={() => setDailyModalOpen(false)}
        onClaimDailyGift={async (originRect) => {
          const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
          const keptStreak =
            lastDailyClaimDate === yesterday && user.lastPlayedDate === yesterday;
          const prevDay = user.dailyStreakDay || 1;
          const nextDay = keptStreak ? (prevDay >= 15 ? 1 : prevDay + 1) : 1;
          const rewardCoins = getDailyRewardForDay(nextDay);
          setLastDailyClaimDate(today);
          triggerCoinFly(originRect, 'COINS', 10);
          try {
            await ensureServerSession();
            const res = await claimRewardOnServer({
              rewardType: 'DAILY_GIFT',
              amount: rewardCoins,
              asset: 'COINS',
              label: `هدیه روز ${nextDay}`,
            });
            applyWalletResponse(res);
            setUser((p) => ({
              ...p,
              dailyStreakDay: res.streakDay ?? nextDay,
              dailyClaimedDays: res.claimedDays ?? Array.from(new Set([...(nextDay === 1 ? [] : p.dailyClaimedDays || []), nextDay])),
              lastDailyClaimDate: today,
            }));
          } catch {
            setUser((p) => ({
              ...p,
              coins: p.coins + rewardCoins,
              dailyStreakDay: nextDay,
              dailyClaimedDays: Array.from(new Set([...(nextDay === 1 ? [] : p.dailyClaimedDays || []), nextDay])),
              lastDailyClaimDate: today,
            }));
          }
        }}
      />

      <ReferralModal
        open={referralOpen}
        user={user}
        soundEnabled={soundEnabled}
        onClose={() => setReferralOpen(false)}
        onReferralStage={handleReferralStage}
      />

      <SettingsModal
        open={settingsOpen}
        user={user}
        soundEnabled={soundEnabled}
        cardBack={cardBack}
        tableTheme={tableTheme}
        cameraQuality={cameraQuality}
        language={language}
        onClose={() => setSettingsOpen(false)}
        onToggleSound={() => setSoundEnabled((p) => !p)}
        onToggleAllowSpectate={async () => {
          const next = !(user.allowFriendSpectate ?? true);
          setUser((p) => ({ ...p, allowFriendSpectate: next }));
          try {
            await ensureServerSession();
            await updateSpectatePrivacyOnServer(next);
          } catch {
            // keep local preference responsive
          }
        }}
        onUpdateInvitePolicy={async (policy) => {
          setUser((p) => ({ ...p, invitePolicy: policy }));
          try {
            await ensureServerSession();
            await updateInvitePrivacyOnServer({ invitePolicy: policy });
          } catch {
            // keep local preference responsive
          }
        }}
        onUpdateInviteNotifyPolicy={async (policy) => {
          setUser((p) => ({ ...p, inviteNotifyPolicy: policy }));
          try {
            await ensureServerSession();
            await updateInvitePrivacyOnServer({ inviteNotifyPolicy: policy });
          } catch {
            // keep local preference responsive
          }
        }}
        onOpenRules={() => setRulesOpen(true)}
        onSelectCardBack={setCardBack}
        onSelectTableTheme={setTableTheme}
        onSelectCameraQuality={setCameraQuality}
        onSelectLanguage={setLanguage}
        onUpdateHandle={(newHandle) => {
          setUser((p) => ({ ...p, handle: newHandle }));
        }}
        onSignOut={async () => {
          await endVerifiedSession();
          setWalletAddress(undefined);
          setTransactions([]);
          setSettingsOpen(false);
          setScreen('LOGIN');
        }}
        onResetDemo={async () => {
          localStorage.removeItem(STORAGE_KEY);
          await endVerifiedSession();
          setWalletAddress(undefined);
          setTransactions([]);
          setUser(createEmptyUserProfile());
          setMatchHistory([]);
          setFriends([]);
          setLastDailyClaimDate(null);
          setLastWheelSpinDate(null);
          setLeagueSeasonClaimed(false);
          setTableTheme('emerald');
          setCameraQuality('480p');
          setLanguage('fa');
          setSettingsOpen(false);
          setScreen('LOGIN');
        }}
      />

      <PracticeModeModal
        open={practicePickerOpen}
        soundEnabled={soundEnabled}
        onClose={() => setPracticePickerOpen(false)}
        onSelectMode={handleLaunchPractice}
      />

      <MenuModal
        open={menuOpen}
        user={user}
        soundEnabled={soundEnabled}
        onClose={() => setMenuOpen(false)}
        onNavigate={(next) => setScreen(next)}
        onOpenWallet={() => openWallet('exchange')}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenRules={() => setRulesOpen(true)}
        onRequestAuth={() => setScreen('LOGIN')}
        onSignOut={async () => {
          await endVerifiedSession();
          setWalletAddress(undefined);
          setTransactions([]);
          setMenuOpen(false);
          setScreen('LOGIN');
        }}
      />

      <NotificationsModal
        open={notificationsOpen}
        soundEnabled={soundEnabled}
        notifications={appNotifications}
        unreadFriends={unreadFriendsList}
        friendRequests={friendRequests}
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={() => {
          setAppNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          void markAllNotificationsReadOnServer().catch(() => undefined);
        }}
        onOpenNotification={(item) => {
          setAppNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, read: true } : n))
          );
          if (item.inviteType === 'TABLE_INVITE') {
            void handleAcceptTableInvite(item);
            return;
          }
          if (item.targetScreen) setScreen(item.targetScreen);
        }}
        onAcceptTableInvite={(item) => void handleAcceptTableInvite(item)}
        onDeclineTableInvite={(item) => void handleDeclineTableInvite(item)}
        onOpenFriendChat={(friendId) => {
          setInitialChatFriendId(friendId);
          setScreen('FRIENDS');
        }}
        onAcceptFriendRequest={(requestId) => {
          const req = friendRequests.find((r) => r.id === requestId);
          if (!req) return;
          void handleAddFriend(req.handle, req.name);
          setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
        }}
        onDeclineFriendRequest={(requestId) => {
          setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
        }}
      />

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <CoinFlyOverlay burst={coinFlyBurst} />
    </AppShell>
    </I18nProvider>
  );
}
