import { t, loadI18n, useI18n } from "./src/i18n";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Modal, Platform, SafeAreaView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { checkSession, declineRoomInvite, enterMatchEscrow, enterRoom, fetchActiveMatch, fetchAppConfig, fetchFriends, fetchNotifications, fetchWalletSummary, loginOrResumeSession, logoutSession, markAllNotificationsRead, markNotificationRead, pingServerMs, restoreAuthToken, settleMatchOnServer, type AppConfigResponse } from './src/api/client';
import { downloadMissingAssets, type AssetPrepProgress } from './src/data/assetCache';
import { setBootSnapshot } from './src/bootStatus';
import { BootSyncScreen, type SyncStageStatus } from './src/components/BootSyncScreen';
import { CheatReportModal, CoinFlyOverlay, MatchReplayModal, type PublicPlayerInspectPayload, type ReplayModalPayload, UserProfileModal } from './src/components/ExtraModals';
import { MenuDrawerModal, NotificationsModal } from './src/components/MenuAndNotifications';
import { MiniGameModal } from './src/components/MiniGameModal';
import { DailyRewardModal, LuckyWheelModal, PracticeModeModal, ReferralModal, RulesModal, SettingsModal, WalletModal } from './src/components/RoyalModals';
import { RoyalShell } from './src/components/RoyalShell';
import type { CardBackId, TableThemeId } from './src/data/tables';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { GameTableScreen } from './src/screens/GameTableScreen';
import { LeaguesScreen } from './src/screens/LeaguesScreen';
import { LobbyScreen } from './src/screens/LobbyScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MarketScreen } from './src/screens/MarketScreen';
import { MiniGamesScreen } from './src/screens/MiniGamesScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { RewardsScreen } from './src/screens/RewardsScreen';
import { TablesScreen } from './src/screens/TablesScreen';
import { WaitingRoomScreen } from './src/screens/WaitingRoomScreen';
import { COLORS } from './src/theme';
import { APP_CONFIG } from './src/config/env';
import type { ActiveMatchSummary, AppRoute, FriendItem, NotificationItem, RoomView, TableTier, TransactionItem, UserAccount } from './src/types';
function makeGuestAccount(): UserAccount {
  return {
    userId: 'guest_local',
    handle: '@Guest',
    displayName: t("k1g6aohs"),
    walletAddress: '',
    coins: 0,
    usdt: 0,
    isVip: false,
    level: 0,
    xp: 0,
    xpNext: 100,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    shelemCount: 0,
    isGuest: true
  };
}

/**
 * Pure React Native Live Shelem Application (ZERO WebView).
 * Pixel-faithful port of EVERY web page, header, drawer, overlay, and modal
 * using the exact /assets/ui-* and /assets/gem artwork kits.
 */
export default function App() {
  useI18n(); // re-render the whole tree when the language changes
  const [booting, setBooting] = useState(true);
  const [assetPrep, setAssetPrep] = useState<(AssetPrepProgress & { error?: string | null }) | null>(null);
  const [authStatus, setAuthStatus] = useState<SyncStageStatus>('active');
  const [configStatus, setConfigStatus] = useState<SyncStageStatus>('pending');
  const [assetStatus, setAssetStatus] = useState<SyncStageStatus>('pending');
  const [assetsDone, setAssetsDone] = useState(false);
  const assetsReadyRef = useRef(false);
  const sessionReadyRef = useRef(false);
  const skipAssetsRef = useRef(false);
  const assetsMountedRef = useRef(true);
  const [appConfig, setAppConfig] = useState<AppConfigResponse | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [route, setRoute] = useState<AppRoute>('LOGIN');
  const [user, setUser] = useState<UserAccount>(makeGuestAccount());
  // Guards so a room is charged into escrow and settled exactly once.
  const escrowedRoomRef = useRef<string | null>(null);
  const settledRoomRef = useRef<string | null>(null);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Shared user visual preferences
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cardBack, setCardBack] = useState<CardBackId>('saltanat');
  const [tableTheme, setTableTheme] = useState<TableThemeId>('emerald');

  // All Overlays / Drawers / Modals matching web App.tsx
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [walletTab, setWalletTab] = useState<'fiat' | 'deposit' | 'exchange' | 'transfer'>('exchange');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [miniGameOpen, setMiniGameOpen] = useState(false);
  const [referralOpen, setReferralOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState<PublicPlayerInspectPayload | null>(null);
  const [replayPayload, setReplayPayload] = useState<ReplayModalPayload | null>(null);
  const [cheatReportTable, setCheatReportTable] = useState<string | null>(null);
  const [coinFlyKey, setCoinFlyKey] = useState(0);
  const [activeRoom, setActiveRoom] = useState<RoomView | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeTier, setActiveTier] = useState<TableTier | null>(null);
  const [pendingDuelCode, setPendingDuelCode] = useState<string | null>(null);
  const [pendingDuelRoomId, setPendingDuelRoomId] = useState<string | null>(null);
  const [pendingPinCode, setPendingPinCode] = useState<string | null>(null);
  const [pendingPinRoomId, setPendingPinRoomId] = useState<string | null>(null);
  const [pendingBgCode, setPendingBgCode] = useState<string | null>(null);
  const [pendingBgRoomId, setPendingBgRoomId] = useState<string | null>(null);
  const [activeMatchSummary, setActiveMatchSummary] = useState<ActiveMatchSummary | null>(null);
  const [gameMode, setGameMode] = useState<'live' | 'practice'>('practice');
  const [practiceGameType, setPracticeGameType] = useState<'shelem' | 'hokm'>('shelem');
  const [practiceMode, setPracticeMode] = useState<'online' | 'offline'>('online');
  const [practiceJoker, setPracticeJoker] = useState(true);
  const [practiceTarget, setPracticeTarget] = useState(500);
  const refreshFriends = useCallback(async () => {
    if (user.isGuest) return;
    try {
      const res = await fetchFriends();
      setFriends(res.friends || []);
    } catch {
      // transient
    }
  }, [user.isGuest]);
  const refreshNotifications = useCallback(async () => {
    if (user.isGuest) return;
    try {
      const res = await fetchNotifications();
      setNotifications(res.notifications || []);
    } catch {
      // transient
    }
  }, [user.isGuest]);
  const refreshWallet = useCallback(async () => {
    if (user.isGuest) return;
    try {
      const [res, sessionRes] = await Promise.all([fetchWalletSummary(), checkSession().catch(() => null)]);
      setTransactions(res.transactions || []);
      setUser(prev => ({
        ...prev,
        ...(sessionRes?.account || {}),
        coins: res.coins,
        usdt: res.usdt,
        walletAddress: res.walletAddress,
        isGuest: false
      }));
    } catch {
      // transient
    }
  }, [user.isGuest]);
  const applyWalletUpdate = useCallback((coins: number, usdt: number, txs: TransactionItem[]) => {
    setUser(prev => {
      if (coins > prev.coins || usdt > prev.usdt) {
        setCoinFlyKey(k => k + 1);
      }
      return {
        ...prev,
        coins,
        usdt
      };
    });
    if (txs.length > 0) setTransactions(txs);
  }, []);
  const openWallet = useCallback((tab: 'fiat' | 'deposit' | 'exchange' | 'transfer' = 'exchange') => {
    setWalletTab(tab);
    setWalletOpen(true);
  }, []);

  const finishBootIfReady = useCallback(() => {
    if (sessionReadyRef.current && assetsReadyRef.current) setBooting(false);
  }, []);
  // Boot & background downloader: fetches the artwork pack once into the local cache.
  // For new/logged-out users it runs silently behind LoginScreen with a subtle bar;
  // for returning logged-in users it displays inside the royal BootSyncScreen.
  const runAssetPrep = useCallback(async () => {
    setAssetsDone(false);
    setAssetStatus('active');
    setAssetPrep({ done: 0, total: 0, bytes: 0, totalBytes: 0, error: null });
    const res = await downloadMissingAssets({
      onProgress: p => {
        if (assetsMountedRef.current) setAssetPrep({ ...p, error: null });
      },
      shouldStop: () => skipAssetsRef.current
    }).catch(() => null);
    if (!assetsMountedRef.current) return;
    if (!res || res.error) {
      setAssetStatus('error');
      setAssetPrep({ done: 0, total: 0, bytes: 0, totalBytes: 0, error: res?.error || 'failed' });
      return;
    }
    setAssetPrep(null);
    setAssetStatus('done');
    setAssetsDone(true);
    assetsReadyRef.current = true;
    finishBootIfReady();
  }, [finishBootIfReady]);
  const retryAssetPrep = useCallback(() => {
    skipAssetsRef.current = false;
    void runAssetPrep();
  }, [runAssetPrep]);
  const skipAssetPrep = useCallback(() => {
    skipAssetsRef.current = true;
    setAssetPrep(null);
    setAssetStatus('done');
    setAssetsDone(true);
    assetsReadyRef.current = true;
    finishBootIfReady();
  }, [finishBootIfReady]);

  // Publish the boot state so the web shell (fullscreen gate / loading screen) can mirror it.
  useEffect(() => {
    setBootSnapshot({
      booting,
      authStatus,
      configStatus,
      assetStatus,
      assetPrep,
      assetsDone,
      ready: !booting && assetsDone,
    });
  }, [booting, authStatus, configStatus, assetStatus, assetPrep, assetsDone]);
  useEffect(() => {
    setBootSnapshot({ retryAssets: retryAssetPrep, skipAssets: skipAssetPrep });
  }, [retryAssetPrep, skipAssetPrep]);
  // Publish the active route so the web shell knows when the player is in a match
  // (exit-fullscreen gate button becomes "return to game" instead of "enter game").
  useEffect(() => {
    setBootSnapshot({ route });
  }, [route]);

  // Restore persisted session + sync server config/language packs on launch.
  useEffect(() => {
    let cancelled = false;
    assetsMountedRef.current = true;
    void runAssetPrep();
    (async () => {
      setAuthStatus('active');
      let hasToken = false;
      try {
        const token = await restoreAuthToken();
        hasToken = Boolean(token);
        if (!hasToken) {
          // Show LoginScreen immediately while config & assets finish in background!
          if (!cancelled) {
            setAuthStatus('done');
            sessionReadyRef.current = true;
            setBooting(false);
          }
          setConfigStatus('active');
          await loadI18n().catch(() => {});
          const cfg = await fetchAppConfig().catch(() => null);
          if (!cancelled) {
            if (cfg) setAppConfig(cfg);
            setConfigStatus('done');
          }
          return;
        }
        // Returning authenticated user: sync config + session inside BootSyncScreen
        setConfigStatus('active');
        const [, cfg] = await Promise.all([
          loadI18n().catch(() => {}),
          fetchAppConfig().catch(() => null)
        ]);
        if (cfg && !cancelled) setAppConfig(cfg);
        if (!cancelled) setConfigStatus('done');

        const session = await checkSession();
        if (cancelled) return;
        setUser({
          ...session.account,
          isGuest: false
        });
        try {
          const wallet = await fetchWalletSummary();
          if (cancelled) return;
          setTransactions(wallet.transactions || []);
          setUser(prev => ({
            ...prev,
            coins: wallet.coins,
            usdt: wallet.usdt,
            walletAddress: wallet.walletAddress
          }));
        } catch {
          // wallet refresh is retried when entering the lobby
        }
        setRoute('LOBBY');
      } catch {
        // expired or invalid token -> clean logout to LoginScreen immediately
        await logoutSession().catch(() => {});
        if (!cancelled) setBooting(false);
      } finally {
        if (!cancelled) {
          setAuthStatus('done');
          setConfigStatus(prev => (prev === 'done' ? prev : 'done'));
          sessionReadyRef.current = true;
          finishBootIfReady();
        }
      }
    })();
    return () => {
      cancelled = true;
      assetsMountedRef.current = false;
    };
  }, [runAssetPrep, finishBootIfReady]);
  const handleLiveMatchStarted = useCallback(async (roomId: string) => {
    setActiveRoomId(roomId);
    setGameMode('live');
    setRoute('GAME');
    if (user.isGuest || escrowedRoomRef.current === roomId) return;
    escrowedRoomRef.current = roomId;
    settledRoomRef.current = null;
    const tier = activeTier;
    const room = activeRoom;
    const currency = tier?.currency || room?.currency || 'COINS';
    const entryFee = tier ? tier.entryFee : currency === 'USDT' ? room?.entryUsdt || 0 : room?.entryCoins || 0;
    if (!entryFee || entryFee <= 0) return;
    try {
      const res = await enterMatchEscrow({
        tableTitle: tier?.title || room?.title || t("k1tehyyt"),
        entryFee,
        currency
      });
      applyWalletUpdate(res.coins, res.usdt, res.transactions || []);
    } catch {
      // Server rejected escrow (e.g. insufficient balance) -> reconcile from server
      void refreshWallet();
    }
  }, [user.isGuest, activeTier, activeRoom, applyWalletUpdate, refreshWallet]);
  const handleLiveMatchEnd = useCallback(async (info: {
    won: boolean;
    wasShelem: boolean;
    myScore: number;
    opponentScore: number;
    currency: 'COINS' | 'USDT';
    tierId: string;
    title: string;
  }) => {
    const roomId = activeRoomId || '';
    if (user.isGuest || settledRoomRef.current === roomId) return;
    settledRoomRef.current = roomId;
    const tier = activeTier;
    const room = activeRoom;
    const currency = info.currency || tier?.currency || room?.currency || 'COINS';
    const entryFee = tier ? tier.entryFee : currency === 'USDT' ? room?.entryUsdt || 0 : room?.entryCoins || 0;
    const feeMul = user.isVip ? 3.96 : 3.6;
    const payoutAmount = info.won ? currency === 'USDT' ? Number((entryFee * feeMul).toFixed(3)) : Math.round(entryFee * feeMul) : 0;
    const isDefaultTable = ['starter_joker', 'classic_no_joker', 'pro_joker', 'shah_heavy', 'vip_usdt'].includes(info.tierId);
    try {
      const res = await settleMatchOnServer({
        tableId: info.tierId,
        tableTitle: info.title || tier?.title || room?.title || t("k1tehyyt"),
        won: info.won,
        wasShelem: info.wasShelem,
        payoutAmount,
        currency,
        myScore: info.myScore,
        opponentScore: info.opponentScore,
        isDefaultTable
      });
      applyWalletUpdate(res.coins, res.usdt, res.transactions || []);
      if (res.progression) {
        const prog = res.progression;
        setUser(prev => ({
          ...prev,
          level: typeof prog.level === 'number' ? prog.level : prev.level,
          xp: typeof prog.xp === 'number' ? prog.xp : prev.xp,
          xpNext: typeof prog.xpNext === 'number' ? prog.xpNext : prev.xpNext,
          wins: prev.wins + (info.won ? 1 : 0),
          losses: prev.losses + (info.won ? 0 : 1),
          gamesPlayed: prev.gamesPlayed + 1
        }));
      }
      escrowedRoomRef.current = null;
    } catch {
      // Keep the UI responsive; wallet will be reconciled from the server on exit.
      void refreshWallet();
    }
  }, [user.isGuest, user.isVip, activeRoomId, activeTier, activeRoom, applyWalletUpdate, refreshWallet]);
  useEffect(() => {
    // Measure round-trip latency to the server and keep it fresh: every API
    // call then carries X-Client-Ping so opponents see this player's ping.
    if (route === 'LOGIN') return;
    let alive = true;
    // Guard against pile-up: skip this tick while the previous probe is still in flight.
    // On high-latency / stalled mobile links the old code stacked up to ~10 parallel
    // /healthz requests, all of which then flushed together and starved the game's sync.
    let pingInFlight = false;
    const tick = () => {
      if (!alive || pingInFlight) return;
      pingInFlight = true;
      void pingServerMs().finally(() => {
        pingInFlight = false;
      });
    };
    tick();
    const pingTimer = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(pingTimer);
    };
  }, [route]);
  useEffect(() => {
    if (user.isGuest || route !== 'LOBBY') {
      if (user.isGuest) setActiveMatchSummary(null);
      return;
    }
    let alive = true;
    const loadActive = async () => {
      try {
        const res = await fetchActiveMatch();
        if (alive) setActiveMatchSummary(res.activeMatch || null);
      } catch {
        // transient
      }
    };
    void loadActive();
    const timer = setInterval(() => void loadActive(), 12000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [user.isGuest, user.userId, route]);
  useEffect(() => {
    if (user.isGuest || route === 'LOGIN') return;
    void refreshFriends();
    void refreshNotifications();
    const timer = setInterval(() => {
      void refreshFriends();
      void refreshNotifications();
    }, 8000);
    return () => clearInterval(timer);
  }, [user.isGuest, route, refreshFriends, refreshNotifications]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (cheatReportTable) {
        setCheatReportTable(null);
        return true;
      }
      if (replayPayload) {
        setReplayPayload(null);
        return true;
      }
      if (inspectPlayer) {
        setInspectPlayer(null);
        return true;
      }
      if (practiceOpen) {
        setPracticeOpen(false);
        return true;
      }
      if (referralOpen) {
        setReferralOpen(false);
        return true;
      }
      if (dailyOpen) {
        setDailyOpen(false);
        return true;
      }
      if (wheelOpen) {
        setWheelOpen(false);
        return true;
      }
      if (miniGameOpen) {
        setMiniGameOpen(false);
        return true;
      }
      if (rulesOpen) {
        setRulesOpen(false);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (walletOpen) {
        setWalletOpen(false);
        return true;
      }
      if (notifOpen) {
        setNotifOpen(false);
        return true;
      }
      if (menuOpen) {
        setMenuOpen(false);
        return true;
      }
      if (route !== 'LOGIN' && route !== 'LOBBY') {
        setRoute('LOBBY');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [route, menuOpen, notifOpen, walletOpen, settingsOpen, rulesOpen, wheelOpen, dailyOpen, miniGameOpen, referralOpen, practiceOpen, inspectPlayer, replayPayload, cheatReportTable]);
  const handleLogin = async (displayName: string, handle: string) => {
    const res = await loginOrResumeSession({
      displayName,
      handle
    });
    setUser({
      ...res.account,
      isGuest: false
    });
    setTransactions(res.transactions || []);
    setAuthStatus('done');
    setRoute('LOBBY');
    if (!assetsReadyRef.current) setBooting(true);
  };
  const handleGuest = () => {
    setUser(makeGuestAccount());
    setAuthStatus('done');
    setRoute('LOBBY');
    if (!assetsReadyRef.current) setBooting(true);
  };
  const handleLogout = async () => {
    await logoutSession();
    setUser(makeGuestAccount());
    setTransactions([]);
    setFriends([]);
    setNotifications([]);
    setActiveRoom(null);
    setActiveRoomId(null);
    setMenuOpen(false);
    setNotifOpen(false);
    setWalletOpen(false);
    setSettingsOpen(false);
    setRoute('LOGIN');
  };
  const handleEnterTier = async (tier: TableTier) => {
    if (user.isGuest) {
      setRoute('LOGIN');
      return;
    }
    const res = await enterRoom({
      ...(tier.inviteCode ? {
        inviteCode: tier.inviteCode
      } : {
        tierId: tier.id
      }),
      gameType: tier.gameType || (tier.id.startsWith('hokm_') ? 'hokm' : 'shelem'),
      targetRounds: tier.targetRounds,
      jokerMode: tier.jokerMode,
      title: tier.title,
      entryCoins: tier.currency === 'COINS' ? tier.entryFee : tier.equivalentCoins || 0,
      entryUsdt: tier.currency === 'USDT' ? tier.entryFee : tier.equivalentUsdt || 0,
      currency: tier.currency,
      isPrivate: tier.isPublic === false
    });
    setActiveTier(tier);
    setActiveRoom(res.room);
    setActiveRoomId(res.room.id);
    setRoute('WAITING_ROOM');
  };
  const handleJoinCode = async (code: string) => {
    if (user.isGuest) {
      setRoute('LOGIN');
      return;
    }
    const res = await enterRoom({
      inviteCode: code
    });
    setActiveTier(null);
    setActiveRoom(res.room);
    setActiveRoomId(res.room.id);
    setRoute('WAITING_ROOM');
  };
  // Web: deep link `?join=SHLM-XXXX`, `?duel=DUEL-XXXX`, `?pinwheel=PIN-XXXX`, or `?backgammon=BG-XXXX`.
  useEffect(() => {
    if (Platform.OS !== 'web' || route !== 'LOBBY' || user.isGuest) return;
    let joinCode = '';
    let duelCode = '';
    let pinCode = '';
    let bgCode = '';
    try {
      const params = new URLSearchParams(window.location.search);
      joinCode = (params.get('join') || '').trim().toUpperCase();
      duelCode = (params.get('duel') || '').trim().toUpperCase();
      pinCode = (params.get('pinwheel') || '').trim().toUpperCase();
      bgCode = (params.get('backgammon') || '').trim().toUpperCase();
    } catch {
      return;
    }
    if (!joinCode && !duelCode && !pinCode && !bgCode) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      url.searchParams.delete('duel');
      url.searchParams.delete('pinwheel');
      url.searchParams.delete('backgammon');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
    if (bgCode) {
      setPendingBgCode(bgCode);
      setRoute('MINIGAMES');
      return;
    }
    if (pinCode) {
      setPendingPinCode(pinCode);
      setRoute('MINIGAMES');
      return;
    }
    if (duelCode) {
      setPendingDuelCode(duelCode);
      setRoute('MINIGAMES');
      return;
    }
    void handleJoinCode(joinCode).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, user.isGuest, user.userId]);
  const handleAcceptTableInvite = async (item: NotificationItem) => {
    if (!item.roomId) return;
    await markNotificationRead(item.id).catch(() => {});
    if (item.roomId.startsWith('backgammon:')) {
      setPendingBgRoomId(item.roomId.slice('backgammon:'.length));
      setRoute('MINIGAMES');
      void refreshNotifications();
      return;
    }
    if (item.roomId.startsWith('pinwheel:')) {
      setPendingPinRoomId(item.roomId.slice('pinwheel:'.length));
      setRoute('MINIGAMES');
      void refreshNotifications();
      return;
    }
    if (item.roomId.startsWith('duel:')) {
      setPendingDuelRoomId(item.roomId.slice('duel:'.length));
      setRoute('MINIGAMES');
      void refreshNotifications();
      return;
    }
    try {
      const res = await enterRoom({
        roomId: item.roomId
      });
      setActiveTier(null);
      setActiveRoom(res.room);
      setActiveRoomId(res.room.id);
      setRoute('WAITING_ROOM');
    } catch {
      // room may have closed
    }
    void refreshNotifications();
  };
  const handleDeclineTableInvite = async (item: NotificationItem) => {
    await markNotificationRead(item.id).catch(() => {});
    if (item.roomId) {
      await declineRoomInvite(item.roomId).catch(() => {});
    }
    void refreshNotifications();
  };
  const updateInfo =
    appConfig?.app && Number(appConfig.app.latestVersionCode || 0) > APP_CONFIG.APP_VERSION_CODE
      ? appConfig.app
      : null;
  const unreadFriends = friends.filter(f => (f.unread || 0) > 0);
  // DM alerts are surfaced through the unread message rows (not as separate
  // app notifications) so the bell never double-counts them.
  const unreadNotifs = notifications.filter(n => !n.read && !n.id.startsWith('ntf_dm_')).length + unreadFriends.length;
  const unreadMsgs = unreadFriends.reduce((sum, f) => sum + (f.unread || 0), 0);
  const inShell = route === 'LOBBY' || route === 'LEAGUES' || route === 'MARKET' || route === 'FRIENDS' || route === 'REWARDS';
  return <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bgSurface} />

      {booting ? (
        <BootSyncScreen
          authStatus={authStatus}
          configStatus={configStatus}
          assetStatus={assetStatus}
          assetPrep={assetPrep}
          onRetryAssets={retryAssetPrep}
          onSkipAssets={skipAssetPrep}
        />
      ) : route === 'LOGIN' ? (
        <LoginScreen
          onLogin={handleLogin}
          onGuest={handleGuest}
          onOpenRules={() => setRulesOpen(true)}
          assetSync={
            !assetsDone && assetPrep
              ? {
                  ...assetPrep,
                  ready: assetsDone,
                }
              : null
          }
          onRetryAssets={retryAssetPrep}
        />
      ) : <View style={styles.stageShell}>
          {inShell && <RoyalShell route={route} user={user} unreadNotifications={unreadNotifs} unreadMessages={unreadMsgs} onNavigate={next => {
        if (next === 'PROFILE') void refreshWallet();
        setRoute(next);
      }} onOpenNotifications={() => setNotifOpen(true)} onOpenMenu={() => setMenuOpen(true)} onOpenSettings={() => setSettingsOpen(true)} onOpenWallet={() => openWallet('exchange')} onRequestAuth={() => setRoute('LOGIN')}>
              {route === 'LOBBY' && <LobbyScreen user={user} activeMatch={activeMatchSummary} onResumeActiveMatch={match => {
          setActiveRoomId(match.roomId);
          setGameMode('live');
          setRoute('GAME');
        }} onOpenTables={() => setRoute('TABLES')} onOpenLeagues={() => setRoute('LEAGUES')} onStartPractice={joker => {
          setPracticeJoker(joker);
          setGameMode('practice');
          setRoute('GAME');
        }} onOpenFriends={() => setRoute('FRIENDS')} onOpenMarket={() => setRoute('MARKET')} onOpenRewards={() => setRoute('REWARDS')} onOpenWheel={() => setWheelOpen(true)} onOpenDaily={() => setDailyOpen(true)} onOpenMiniGame={() => setRoute('MINIGAMES')} onOpenPractice={() => setPracticeOpen(true)} onRefreshAccount={refreshWallet} onJoinPrivateCode={handleJoinCode} onRequestAuth={() => setRoute('LOGIN')} />}

              {route === 'LEAGUES' && <LeaguesScreen user={user} onOpenTables={() => setRoute('TABLES')} onWalletUpdated={applyWalletUpdate} />}

              {route === 'MARKET' && <MarketScreen user={user} cardBack={cardBack} onSelectCardBack={setCardBack} onOpenWallet={tab => openWallet(tab)} onAccountUpdated={partial => setUser(prev => ({
          ...prev,
          ...partial
        }))} onWalletUpdated={applyWalletUpdate} />}

              {route === 'FRIENDS' && <FriendsScreen user={user} friends={friends} onRefreshFriends={refreshFriends} onRequestAuth={() => setRoute('LOGIN')} onInviteHandle={() => setRoute('TABLES')} />}

              {route === 'REWARDS' && <RewardsScreen user={user} onOpenWheel={() => setWheelOpen(true)} onOpenDaily={() => setDailyOpen(true)} onOpenReferral={() => setReferralOpen(true)} onOpenTables={() => setRoute('TABLES')} onOpenMarket={() => setRoute('MARKET')} onRequestAuth={() => setRoute('LOGIN')} onWalletUpdated={applyWalletUpdate} onAccountUpdated={partial => setUser(prev => ({
          ...prev,
          ...partial
        }))} />}
            </RoyalShell>}

          {route === 'TABLES' && <TablesScreen user={user} onEnterTier={handleEnterTier} onJoinCode={handleJoinCode} onStartPractice={() => setPracticeOpen(true)} onOpenWallet={() => openWallet('exchange')} onOpenSettings={() => setSettingsOpen(true)} onWalletUpdated={applyWalletUpdate} onRequestAuth={() => setRoute('LOGIN')} onBack={() => setRoute('LOBBY')} />}

          {route === 'MINIGAMES' && <MiniGamesScreen user={user} friends={friends} initialDuelCode={pendingDuelCode} initialDuelRoomId={pendingDuelRoomId} initialPinCode={pendingPinCode} initialPinRoomId={pendingPinRoomId} initialBgCode={pendingBgCode} initialBgRoomId={pendingBgRoomId} onDuelLinkConsumed={() => {
        setPendingDuelCode(null);
        setPendingDuelRoomId(null);
      }} onPinLinkConsumed={() => {
        setPendingPinCode(null);
        setPendingPinRoomId(null);
      }} onBgLinkConsumed={() => {
        setPendingBgCode(null);
        setPendingBgRoomId(null);
      }} onInspectPlayer={p => setInspectPlayer(p)} onRequestAuth={() => setRoute('LOGIN')} onOpenWallet={() => openWallet('exchange')} onOpenSettings={() => setSettingsOpen(true)} onBack={() => setRoute('LOBBY')} />}

          {route === 'WAITING_ROOM' && activeRoom && <WaitingRoomScreen room={activeRoom} user={user} tier={activeTier} friends={friends} onRoomUpdated={setActiveRoom} onMatchStarted={rid => {
        void handleLiveMatchStarted(rid);
      }} onInspectPlayer={p => setInspectPlayer(p)} onLeave={() => {
        setActiveRoom(null);
        setActiveTier(null);
        setRoute('TABLES');
      }} />}

          {route === 'GAME' && <GameTableScreen user={user} mode={gameMode} gameType={gameMode === 'live' ? activeRoom?.gameType || activeTier?.gameType || 'shelem' : practiceGameType} practiceMode={practiceMode} roomId={activeRoomId} jokerMode={practiceJoker} targetScore={practiceTarget} cardBack={cardBack} tableTheme={tableTheme} onOpenSettings={() => setSettingsOpen(true)} onOpenWallet={() => openWallet('exchange')} onOpenRules={() => setRulesOpen(true)} onInspectPlayer={p => setInspectPlayer(p)} onOpenReplay={payload => setReplayPayload(payload)} onOpenCheatReport={tableLabel => setCheatReportTable(tableLabel)} onAccountUpdated={partial => setUser(prev => ({
        ...prev,
        ...partial
      }))} onLiveMatchEnd={info => void handleLiveMatchEnd(info)} onExit={() => {
        void refreshWallet();
        setRoute('LOBBY');
      }} />}

          {route === 'PROFILE' && <ProfileScreen user={user} transactions={transactions} onAccountUpdated={acc => setUser({
        ...acc,
        isGuest: false
      })} onOpenWallet={tab => openWallet(tab)} onOpenSettings={() => setSettingsOpen(true)} onOpenFriends={() => setRoute('FRIENDS')} onRequestAuth={() => setRoute('LOGIN')} onBack={() => setRoute('LOBBY')} onLogout={handleLogout} />}
        </View>}

      {/* ---------------- ALL ROYAL OVERLAYS & MODALS ---------------- */}
      <MenuDrawerModal visible={menuOpen} user={user} onClose={() => setMenuOpen(false)} onNavigate={next => {
      if (next === 'PROFILE') void refreshWallet();
      setRoute(next);
    }} onOpenWallet={() => openWallet('exchange')} onOpenSettings={() => setSettingsOpen(true)} onOpenRules={() => setRulesOpen(true)} onSignOut={() => void handleLogout()} onRequestAuth={() => setRoute('LOGIN')} />

      <NotificationsModal visible={notifOpen} notifications={notifications} unreadFriends={unreadFriends} onClose={() => setNotifOpen(false)} onMarkAllRead={async () => {
      await markAllNotificationsRead().catch(() => {});
      void refreshNotifications();
    }} onAcceptTableInvite={handleAcceptTableInvite} onDeclineTableInvite={handleDeclineTableInvite} onOpenFriendChat={() => setRoute('FRIENDS')} />

      <WalletModal visible={walletOpen} initialTab={walletTab} user={user} onClose={() => setWalletOpen(false)} onWalletUpdated={applyWalletUpdate} />

      <SettingsModal visible={settingsOpen} user={user} soundEnabled={soundEnabled} cardBack={cardBack} tableTheme={tableTheme} onClose={() => setSettingsOpen(false)} onToggleSound={() => setSoundEnabled(v => !v)} onSelectCardBack={setCardBack} onSelectTableTheme={setTableTheme} onOpenRules={() => setRulesOpen(true)} onAccountUpdated={partial => setUser(prev => ({
      ...prev,
      ...partial,
      isGuest: false
    }))} onLogout={handleLogout} />

      <RulesModal visible={rulesOpen} onClose={() => setRulesOpen(false)} />

      <LuckyWheelModal visible={wheelOpen} user={user} prizes={appConfig?.wheelPrizes} onClose={() => setWheelOpen(false)} onWalletUpdated={applyWalletUpdate} onAccountUpdated={partial => setUser(prev => ({
      ...prev,
      ...partial
    }))} onGoToMarket={() => {
      setWheelOpen(false);
      setRoute('MARKET');
    }} />

      <DailyRewardModal visible={dailyOpen} user={user} streakCoins={appConfig?.dailyStreakCoins} onClose={() => setDailyOpen(false)} onWalletUpdated={applyWalletUpdate} onAccountUpdated={partial => setUser(prev => ({
      ...prev,
      ...partial
    }))} />

      <ReferralModal visible={referralOpen} user={user} onClose={() => setReferralOpen(false)} onWalletUpdated={applyWalletUpdate} onAccountUpdated={partial => setUser(prev => ({
      ...prev,
      ...partial
    }))} />

      <MiniGameModal visible={miniGameOpen} onClose={() => setMiniGameOpen(false)} />

      <PracticeModeModal visible={practiceOpen} onClose={() => setPracticeOpen(false)} onStart={({
      gameType: nextGameType,
      jokerMode,
      targetScore,
      practiceMode: nextPm
    }) => {
      setPracticeGameType(nextGameType);
      setPracticeJoker(jokerMode);
      setPracticeTarget(targetScore);
      setPracticeMode(nextPm);
      setGameMode('practice');
      setRoute('GAME');
    }} />

      <UserProfileModal visible={Boolean(inspectPlayer)} player={inspectPlayer} currentUser={user} onClose={() => setInspectPlayer(null)} />

      <MatchReplayModal visible={Boolean(replayPayload)} replay={replayPayload} tableTheme={tableTheme} onClose={() => setReplayPayload(null)} onReportCheat={tableLabel => {
      setReplayPayload(null);
      setCheatReportTable(tableLabel);
    }} />

      <CheatReportModal visible={Boolean(cheatReportTable)} tableLabel={cheatReportTable || t("k1tehyyt")} user={user} onClose={() => setCheatReportTable(null)} />

      <CoinFlyOverlay triggerKey={coinFlyKey} />

      {updateInfo && !updateDismissed ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!updateInfo.forceUpdate) setUpdateDismissed(true);
          }}
        >
          <View style={styles.updateBackdrop}>
            <View style={styles.updateCard}>
              <Text style={styles.updateTitle}>{t('k1kbwsbh')}</Text>
              <Text style={styles.updateDesc}>
                {t('k1t7zbbs', { a0: updateInfo.latestVersionName || '' })}
              </Text>
              {updateInfo.notes ? <Text style={styles.updateNotes}>{updateInfo.notes}</Text> : null}
              {updateInfo.apkUrl ? (
                <TouchableOpacity
                  style={styles.updateBtn}
                  onPress={() => void Linking.openURL(updateInfo.apkUrl || '')}
                >
                  <Text style={styles.updateBtnTxt}>{t('k19l4h0x')}</Text>
                </TouchableOpacity>
              ) : null}
              {updateInfo.playStoreUrl ? (
                <TouchableOpacity
                  style={[styles.updateBtn, styles.updateBtnAlt]}
                  onPress={() => void Linking.openURL(updateInfo.playStoreUrl || '')}
                >
                  <Text style={styles.updateBtnTxt}>{t('k1ulhek4')}</Text>
                </TouchableOpacity>
              ) : null}
              {!updateInfo.forceUpdate ? (
                <TouchableOpacity style={styles.updateLater} onPress={() => setUpdateDismissed(true)}>
                  <Text style={styles.updateLaterTxt}>{t('ky3rv3b')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000a14'
  },
  bootWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#041410',
    paddingHorizontal: 24
  },
  prepBox: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    gap: 10
  },
  prepTitle: { color: '#f5d87d', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  prepDesc: { color: '#cfe3da', fontSize: 12.5, lineHeight: 20, textAlign: 'center' },
  prepStatus: { color: '#fdf6e6', fontSize: 14, fontWeight: '800', textAlign: 'center' },
  prepMeta: { color: '#9db4aa', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  prepBar: {
    width: '100%',
    height: 10,
    borderRadius: 6,
    backgroundColor: '#10352b',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1e5142'
  },
  prepBarFill: { height: '100%', backgroundColor: '#e8c65a', borderRadius: 6 },
  prepErr: { color: '#ffb4a2', fontSize: 12.5, lineHeight: 20, textAlign: 'center' },
  prepBtn: {
    backgroundColor: '#f5d87d',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 28,
    alignItems: 'center',
    marginTop: 4
  },
  prepBtnTxt: { color: '#0b1f17', fontSize: 14, fontWeight: '900' },
  prepSkip: { paddingVertical: 10, paddingHorizontal: 16, marginTop: 2 },
  prepSkipTxt: { color: '#8ba49b', fontSize: 13, fontWeight: '700' },
  stageShell: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: '#041410'
  },
  updateBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22
  },
  updateCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#08251d',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#d4af37',
    padding: 22,
    gap: 10
  },
  updateTitle: { color: '#f5d87d', fontSize: 18, fontWeight: '900', textAlign: 'right' },
  updateDesc: { color: '#fdf6e6', fontSize: 13, lineHeight: 21, textAlign: 'right' },
  updateNotes: { color: '#d9c79b', fontSize: 12, lineHeight: 19, textAlign: 'right' },
  updateBtn: {
    backgroundColor: '#f5d87d',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4
  },
  updateBtnAlt: { backgroundColor: '#167963' },
  updateBtnTxt: { color: '#0b1f17', fontSize: 14, fontWeight: '900' },
  updateLater: { alignItems: 'center', paddingVertical: 8 },
  updateLaterTxt: { color: '#8ba49b', fontSize: 13, fontWeight: '700' }
});
