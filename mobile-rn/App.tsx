import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Platform, SafeAreaView, StatusBar, StyleSheet, View } from 'react-native';
import {
  checkSession,
  declineRoomInvite,
  enterRoom,
  fetchFriends,
  fetchNotifications,
  fetchWalletSummary,
  loginOrResumeSession,
  logoutSession,
  markAllNotificationsRead,
  markNotificationRead,
} from './src/api/client';
import {
  CheatReportModal,
  CoinFlyOverlay,
  MatchReplayModal,
  type PublicPlayerInspectPayload,
  type ReplayModalPayload,
  UserProfileModal,
} from './src/components/ExtraModals';
import { MenuDrawerModal, NotificationsModal } from './src/components/MenuAndNotifications';
import {
  DailyRewardModal,
  LuckyWheelModal,
  PracticeModeModal,
  ReferralModal,
  RulesModal,
  SettingsModal,
  WalletModal,
} from './src/components/RoyalModals';
import { RoyalShell } from './src/components/RoyalShell';
import type { CardBackId, TableThemeId } from './src/data/tables';
import { FriendsScreen } from './src/screens/FriendsScreen';
import { GameTableScreen } from './src/screens/GameTableScreen';
import { LeaguesScreen } from './src/screens/LeaguesScreen';
import { LobbyScreen } from './src/screens/LobbyScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MarketScreen } from './src/screens/MarketScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { RewardsScreen } from './src/screens/RewardsScreen';
import { TablesScreen } from './src/screens/TablesScreen';
import { WaitingRoomScreen } from './src/screens/WaitingRoomScreen';
import { COLORS } from './src/theme';
import type {
  AppRoute,
  FriendItem,
  NotificationItem,
  RoomView,
  TableTier,
  TransactionItem,
  UserAccount,
} from './src/types';

function makeGuestAccount(): UserAccount {
  return {
    userId: 'guest_local',
    handle: '@Guest',
    displayName: 'مهمان شلم',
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
    isGuest: true,
  };
}

/**
 * Pure React Native Shah Shelem Live Application (ZERO WebView).
 * Pixel-faithful port of EVERY web page, header, drawer, overlay, and modal
 * using the exact /assets/ui-* and /assets/gem artwork kits.
 */
export default function App() {
  const [route, setRoute] = useState<AppRoute>('LOGIN');
  const [user, setUser] = useState<UserAccount>(makeGuestAccount());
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
  const [referralOpen, setReferralOpen] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState<PublicPlayerInspectPayload | null>(null);
  const [replayPayload, setReplayPayload] = useState<ReplayModalPayload | null>(null);
  const [cheatReportTable, setCheatReportTable] = useState<string | null>(null);
  const [coinFlyKey, setCoinFlyKey] = useState(0);

  const [activeRoom, setActiveRoom] = useState<RoomView | null>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeTier, setActiveTier] = useState<TableTier | null>(null);
  const [gameMode, setGameMode] = useState<'live' | 'practice'>('practice');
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
      const [res, sessionRes] = await Promise.all([
        fetchWalletSummary(),
        checkSession().catch(() => null),
      ]);
      setTransactions(res.transactions || []);
      setUser((prev) => ({
        ...prev,
        ...(sessionRes?.account || {}),
        coins: res.coins,
        usdt: res.usdt,
        walletAddress: res.walletAddress,
        isGuest: false,
      }));
    } catch {
      // transient
    }
  }, [user.isGuest]);

  const applyWalletUpdate = useCallback((coins: number, usdt: number, txs: TransactionItem[]) => {
    setUser((prev) => {
      if (coins > prev.coins || usdt > prev.usdt) {
        setCoinFlyKey((k) => k + 1);
      }
      return { ...prev, coins, usdt };
    });
    if (txs.length > 0) setTransactions(txs);
  }, []);

  const openWallet = useCallback((tab: 'fiat' | 'deposit' | 'exchange' | 'transfer' = 'exchange') => {
    setWalletTab(tab);
    setWalletOpen(true);
  }, []);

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
      if (cheatReportTable) { setCheatReportTable(null); return true; }
      if (replayPayload) { setReplayPayload(null); return true; }
      if (inspectPlayer) { setInspectPlayer(null); return true; }
      if (practiceOpen) { setPracticeOpen(false); return true; }
      if (referralOpen) { setReferralOpen(false); return true; }
      if (dailyOpen) { setDailyOpen(false); return true; }
      if (wheelOpen) { setWheelOpen(false); return true; }
      if (rulesOpen) { setRulesOpen(false); return true; }
      if (settingsOpen) { setSettingsOpen(false); return true; }
      if (walletOpen) { setWalletOpen(false); return true; }
      if (notifOpen) { setNotifOpen(false); return true; }
      if (menuOpen) { setMenuOpen(false); return true; }
      if (route !== 'LOGIN' && route !== 'LOBBY') {
        setRoute('LOBBY');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    route,
    menuOpen,
    notifOpen,
    walletOpen,
    settingsOpen,
    rulesOpen,
    wheelOpen,
    dailyOpen,
    referralOpen,
    practiceOpen,
    inspectPlayer,
    replayPayload,
    cheatReportTable,
  ]);

  const handleLogin = async (displayName: string, handle: string) => {
    const res = await loginOrResumeSession({ displayName, handle });
    setUser({ ...res.account, isGuest: false });
    setTransactions(res.transactions || []);
    setRoute('LOBBY');
  };

  const handleGuest = () => {
    setUser(makeGuestAccount());
    setRoute('LOBBY');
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
      ...(tier.inviteCode ? { inviteCode: tier.inviteCode } : { tierId: tier.id }),
      title: tier.title,
      entryCoins: tier.currency === 'COINS' ? tier.entryFee : tier.equivalentCoins || 0,
      entryUsdt: tier.currency === 'USDT' ? tier.entryFee : tier.equivalentUsdt || 0,
      currency: tier.currency,
      isPrivate: tier.isPublic === false,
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
    const res = await enterRoom({ inviteCode: code });
    setActiveTier(null);
    setActiveRoom(res.room);
    setActiveRoomId(res.room.id);
    setRoute('WAITING_ROOM');
  };

  const handleAcceptTableInvite = async (item: NotificationItem) => {
    if (!item.roomId) return;
    await markNotificationRead(item.id).catch(() => {});
    try {
      const res = await enterRoom({ roomId: item.roomId });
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

  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const unreadFriends = friends.filter((f) => (f.unread || 0) > 0);
  const unreadMsgs = unreadFriends.reduce((sum, f) => sum + (f.unread || 0), 0);
  const inShell =
    route === 'LOBBY' ||
    route === 'LEAGUES' ||
    route === 'MARKET' ||
    route === 'FRIENDS' ||
    route === 'REWARDS';

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bgSurface} />

      {route === 'LOGIN' ? (
        <LoginScreen onLogin={handleLogin} onGuest={handleGuest} />
      ) : (
        <View style={styles.stageShell}>
          {inShell && (
            <RoyalShell
              route={route}
              user={user}
              unreadNotifications={unreadNotifs}
              unreadMessages={unreadMsgs}
              onNavigate={(next) => {
                if (next === 'PROFILE') void refreshWallet();
                setRoute(next);
              }}
              onOpenNotifications={() => setNotifOpen(true)}
              onOpenMenu={() => setMenuOpen(true)}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenWallet={() => openWallet('exchange')}
              onRequestAuth={() => setRoute('LOGIN')}
            >
              {route === 'LOBBY' && (
                <LobbyScreen
                  user={user}
                  onOpenTables={() => setRoute('TABLES')}
                  onOpenLeagues={() => setRoute('LEAGUES')}
                  onStartPractice={(joker) => {
                    setPracticeJoker(joker);
                    setGameMode('practice');
                    setRoute('GAME');
                  }}
                  onOpenFriends={() => setRoute('FRIENDS')}
                  onOpenMarket={() => setRoute('MARKET')}
                  onOpenRewards={() => setRoute('REWARDS')}
                  onOpenWheel={() => setWheelOpen(true)}
                  onOpenReferral={() => setReferralOpen(true)}
                  onOpenPractice={() => setPracticeOpen(true)}
                  onJoinPrivateCode={handleJoinCode}
                  onRequestAuth={() => setRoute('LOGIN')}
                />
              )}

              {route === 'LEAGUES' && (
                <LeaguesScreen user={user} onOpenTables={() => setRoute('TABLES')} />
              )}

              {route === 'MARKET' && (
                <MarketScreen
                  user={user}
                  cardBack={cardBack}
                  onSelectCardBack={setCardBack}
                  onOpenWallet={(tab) => openWallet(tab)}
                  onAccountUpdated={(partial) => setUser((prev) => ({ ...prev, ...partial }))}
                  onWalletUpdated={applyWalletUpdate}
                />
              )}

              {route === 'FRIENDS' && (
                <FriendsScreen
                  user={user}
                  friends={friends}
                  onRefreshFriends={refreshFriends}
                  onRequestAuth={() => setRoute('LOGIN')}
                  onInviteHandle={() => setRoute('TABLES')}
                />
              )}

              {route === 'REWARDS' && (
                <RewardsScreen
                  user={user}
                  onOpenWheel={() => setWheelOpen(true)}
                  onOpenDaily={() => setDailyOpen(true)}
                  onOpenReferral={() => setReferralOpen(true)}
                  onOpenTables={() => setRoute('TABLES')}
                  onOpenMarket={() => setRoute('MARKET')}
                  onRequestAuth={() => setRoute('LOGIN')}
                  onWalletUpdated={applyWalletUpdate}
                  onAccountUpdated={(partial) => setUser((prev) => ({ ...prev, ...partial }))}
                />
              )}
            </RoyalShell>
          )}

          {route === 'TABLES' && (
            <TablesScreen
              user={user}
              onEnterTier={handleEnterTier}
              onJoinCode={handleJoinCode}
              onStartPractice={() => setPracticeOpen(true)}
              onOpenWallet={() => openWallet('exchange')}
              onOpenSettings={() => setSettingsOpen(true)}
              onWalletUpdated={applyWalletUpdate}
              onRequestAuth={() => setRoute('LOGIN')}
              onBack={() => setRoute('LOBBY')}
            />
          )}

          {route === 'WAITING_ROOM' && activeRoom && (
            <WaitingRoomScreen
              room={activeRoom}
              user={user}
              tier={activeTier}
              friends={friends}
              onRoomUpdated={setActiveRoom}
              onMatchStarted={(rid) => {
                setActiveRoomId(rid);
                setGameMode('live');
                setRoute('GAME');
              }}
              onInspectPlayer={(p) => setInspectPlayer(p)}
              onLeave={() => {
                setActiveRoom(null);
                setActiveTier(null);
                setRoute('TABLES');
              }}
            />
          )}

          {route === 'GAME' && (
            <GameTableScreen
              user={user}
              mode={gameMode}
              practiceMode={practiceMode}
              roomId={activeRoomId}
              jokerMode={practiceJoker}
              targetScore={practiceTarget}
              cardBack={cardBack}
              tableTheme={tableTheme}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenWallet={() => openWallet('exchange')}
              onOpenRules={() => setRulesOpen(true)}
              onInspectPlayer={(p) => setInspectPlayer(p)}
              onOpenReplay={(payload) => setReplayPayload(payload)}
              onOpenCheatReport={(tableLabel) => setCheatReportTable(tableLabel)}
              onAccountUpdated={(partial) => setUser((prev) => ({ ...prev, ...partial }))}
              onExit={() => {
                void refreshWallet();
                setRoute('LOBBY');
              }}
            />
          )}

          {route === 'PROFILE' && (
            <ProfileScreen
              user={user}
              transactions={transactions}
              onAccountUpdated={(acc) => setUser({ ...acc, isGuest: false })}
              onOpenWallet={(tab) => openWallet(tab)}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenFriends={() => setRoute('FRIENDS')}
              onRequestAuth={() => setRoute('LOGIN')}
              onBack={() => setRoute('LOBBY')}
              onLogout={handleLogout}
            />
          )}
        </View>
      )}

      {/* ---------------- ALL ROYAL OVERLAYS & MODALS ---------------- */}
      <MenuDrawerModal
        visible={menuOpen}
        user={user}
        onClose={() => setMenuOpen(false)}
        onNavigate={(next) => {
          if (next === 'PROFILE') void refreshWallet();
          setRoute(next);
        }}
        onOpenWallet={() => openWallet('exchange')}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenRules={() => setRulesOpen(true)}
        onSignOut={() => void handleLogout()}
        onRequestAuth={() => setRoute('LOGIN')}
      />

      <NotificationsModal
        visible={notifOpen}
        notifications={notifications}
        unreadFriends={unreadFriends}
        onClose={() => setNotifOpen(false)}
        onMarkAllRead={async () => {
          await markAllNotificationsRead().catch(() => {});
          void refreshNotifications();
        }}
        onAcceptTableInvite={handleAcceptTableInvite}
        onDeclineTableInvite={handleDeclineTableInvite}
        onOpenFriendChat={() => setRoute('FRIENDS')}
      />

      <WalletModal
        visible={walletOpen}
        initialTab={walletTab}
        user={user}
        onClose={() => setWalletOpen(false)}
        onWalletUpdated={applyWalletUpdate}
      />

      <SettingsModal
        visible={settingsOpen}
        user={user}
        soundEnabled={soundEnabled}
        cardBack={cardBack}
        tableTheme={tableTheme}
        onClose={() => setSettingsOpen(false)}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        onSelectCardBack={setCardBack}
        onSelectTableTheme={setTableTheme}
        onOpenRules={() => setRulesOpen(true)}
        onAccountUpdated={(acc) => setUser({ ...acc, isGuest: false })}
        onLogout={handleLogout}
      />

      <RulesModal visible={rulesOpen} onClose={() => setRulesOpen(false)} />

      <LuckyWheelModal
        visible={wheelOpen}
        user={user}
        onClose={() => setWheelOpen(false)}
        onWalletUpdated={applyWalletUpdate}
        onAccountUpdated={(partial) => setUser((prev) => ({ ...prev, ...partial }))}
        onGoToMarket={() => {
          setWheelOpen(false);
          setRoute('MARKET');
        }}
      />

      <DailyRewardModal
        visible={dailyOpen}
        user={user}
        onClose={() => setDailyOpen(false)}
        onWalletUpdated={applyWalletUpdate}
        onAccountUpdated={(partial) => setUser((prev) => ({ ...prev, ...partial }))}
      />

      <ReferralModal
        visible={referralOpen}
        user={user}
        onClose={() => setReferralOpen(false)}
        onWalletUpdated={applyWalletUpdate}
        onAccountUpdated={(partial) => setUser((prev) => ({ ...prev, ...partial }))}
      />

      <PracticeModeModal
        visible={practiceOpen}
        onClose={() => setPracticeOpen(false)}
        onStart={({ jokerMode, targetScore, practiceMode: nextPm }) => {
          setPracticeJoker(jokerMode);
          setPracticeTarget(targetScore);
          setPracticeMode(nextPm);
          setGameMode('practice');
          setRoute('GAME');
        }}
      />

      <UserProfileModal
        visible={Boolean(inspectPlayer)}
        player={inspectPlayer}
        currentUser={user}
        onClose={() => setInspectPlayer(null)}
      />

      <MatchReplayModal
        visible={Boolean(replayPayload)}
        replay={replayPayload}
        tableTheme={tableTheme}
        onClose={() => setReplayPayload(null)}
        onReportCheat={(tableLabel) => {
          setReplayPayload(null);
          setCheatReportTable(tableLabel);
        }}
      />

      <CheatReportModal
        visible={Boolean(cheatReportTable)}
        tableLabel={cheatReportTable || 'میز شلم'}
        user={user}
        onClose={() => setCheatReportTable(null)}
      />

      <CoinFlyOverlay triggerKey={coinFlyKey} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%', height: '100%', backgroundColor: '#000a14' },
  stageShell: {
    flex: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: '#041410',
  },
});
