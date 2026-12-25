import { t } from "../i18n";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { fetchFriendsPresence, fetchRoom, getLatestServerPingMs, inviteToRoom, kickFromRoom, leaveRoom, lookupUsers, sendRoomChat, setRoomMediaPermission, setRoomReady, setRoomRule, startLiveMatch, voteRoomRule } from '../api/client';
import type { PublicPlayerInspectPayload } from '../components/ExtraModals';
import { SeatPingBadge } from '../components/SeatPingBadge';
import { VoiceLevelRing } from '../components/VoiceLevelRing';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { useLiveSeatMedia, SeatMediaSlot } from '../media/LiveMediaBridge';
import { formatCoins, formatUsdt, toFa } from '../theme';
import type { FriendItem, GameType, RoomView, RuleVoteChoice, TableTier, UserAccount } from '../types';
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const READY_TIMEOUT_SECONDS = 20;
const QUICK_WAITING_PHRASES = ['سلام به همه! 👋', 'بزن بریم شلم!', 'لطفاً تیک وسط میز رو بزنید ✅', 'موفق باشید 👑'];
const OPPONENT_SLOTS = [{
  relIdx: 1,
  defaultName: 'حریف ۱',
  avatar: '/assets/av-1.jpg',
  leftPct: 0.842,
  topPct: 0.418,
  flyX: 0.845,
  flyY: 0.414
}, {
  relIdx: 2,
  defaultName: 'یار شما',
  avatar: '/assets/av-2.jpg',
  leftPct: 0.5,
  topPct: 0.228,
  flyX: 0.5,
  flyY: 0.205
}, {
  relIdx: 3,
  defaultName: 'حریف ۲',
  avatar: '/assets/av-3.jpg',
  leftPct: 0.158,
  topPct: 0.418,
  flyX: 0.155,
  flyY: 0.414
}];
interface WaitingRoomScreenProps {
  room: RoomView;
  user: UserAccount;
  tier?: TableTier | null;
  friends?: FriendItem[];
  onRoomUpdated: (room: RoomView) => void;
  onMatchStarted: (roomId: string) => void;
  onInspectPlayer?: (player: PublicPlayerInspectPayload) => void;
  onLeave: () => void;
}
interface LocalLogEntry {
  id: string;
  kind: 'join' | 'ready' | 'kick' | 'chat' | 'rule';
  sender?: string;
  text: string;
  time: string;
}
function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export function WaitingRoomScreen({
  room,
  user,
  tier = null,
  friends = [],
  onRoomUpdated,
  onMatchStarted,
  onInspectPlayer,
  onLeave
}: WaitingRoomScreenProps) {
  const win = useWindowDimensions();
  const [boxSize, setBoxSize] = useState({
    w: 0,
    h: 0
  });
  const rawW = boxSize.w > 40 ? boxSize.w : win.width > 40 ? win.width : 390;
  const W = Math.min(rawW, 460);
  const H = boxSize.h > 80 ? boxSize.h : win.height > 80 ? win.height : 844;
  const onRoomUpdatedRef = useRef(onRoomUpdated);
  const onMatchStartedRef = useRef(onMatchStarted);
  onRoomUpdatedRef.current = onRoomUpdated;
  onMatchStartedRef.current = onMatchStarted;
  const enteredGameRef = useRef(false);
  const spinAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const potPopAnim = useRef(new Animated.Value(1)).current;
  const coinFlyAnim = useRef(new Animated.Value(0)).current;
  const [chatText, setChatText] = useState('');
  const [chatOpen, setChatOpen] = useState(true);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [mediaPermBusy, setMediaPermBusy] = useState(false);
  const mediaAllowed = Boolean(room.mediaAllowed);
  const [myPingMs, setMyPingMs] = useState<number | null>(() => getLatestServerPingMs());
  useEffect(() => {
    const id = setInterval(() => setMyPingMs(getLatestServerPingMs()), 5000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!mediaAllowed && (micOn || camOn)) {
      setMicOn(false);
      setCamOn(false);
    }
  }, [mediaAllowed, micOn, camOn]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const {
    localDisplayStream,
    remotePeerByUserId,
    audioLevels,
    localAudioLevel,
    requestMedia
  } = useLiveSeatMedia({
    userId: user.userId,
    roomId: room.id,
    rtcEnabled: mediaAllowed,
    camOn: mediaAllowed && camOn,
    micOn: mediaAllowed && micOn,
    displayName: user.displayName,
    activeSkin: user.activeSkin || 'none',
    autoRequest: false,
    handoffOnMatchStartRef: enteredGameRef
  });
  const [readyCountdown, setReadyCountdown] = useState(READY_TIMEOUT_SECONDS);
  const [allFourReady, setAllFourReady] = useState(false);
  const [coinsFlying, setCoinsFlying] = useState(false);

  // Invite modal state
  const [inviteSeat, setInviteSeat] = useState<number | null>(null);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<Array<{
    userId: string;
    handle: string;
    displayName: string;
    avatarUrl?: string;
    level: number;
    isVip: boolean;
    status?: 'online' | 'recent' | 'offline';
  }>>([]);
  const [friendPresence, setFriendPresence] = useState<Array<{
    userId: string;
    handle: string;
    displayName: string;
    level: number;
    isVip: boolean;
    status: 'in_game' | 'online' | 'recent' | 'offline';
  }>>([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [localLogs, setLocalLogs] = useState<LocalLogEntry[]>(() => [{
    id: 'init_me',
    kind: 'join',
    text: t("kie7n85", {
      a0: user.displayName
    }),
    time: nowTimeLabel()
  }]);
  const prevMsgCountRef = useRef((room.messages || []).length);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(cur => cur === msg ? null : cur), 2600);
  };
  const appendLocalLog = (entry: Omit<LocalLogEntry, 'id' | 'time'>) => {
    setLocalLogs(prev => [...prev.slice(-30), {
      ...entry,
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      time: nowTimeLabel()
    }]);
    if (!chatOpen) {
      setUnreadChatCount(c => c + 1);
      showToast(entry.sender ? `${entry.sender}: ${entry.text}` : entry.text);
    }
  };

  // Continuous header spinner & search/center pulse animations
  useEffect(() => {
    const spinLoop = Animated.loop(Animated.timing(spinAnim, {
      toValue: 1,
      duration: 1150,
      easing: Easing.linear,
      useNativeDriver: USE_NATIVE_DRIVER
    }));
    const pulseLoop = Animated.loop(Animated.sequence([Animated.timing(pulseAnim, {
      toValue: 1.05,
      duration: 750,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: USE_NATIVE_DRIVER
    }), Animated.timing(pulseAnim, {
      toValue: 1,
      duration: 750,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: USE_NATIVE_DRIVER
    })]));
    spinLoop.start();
    pulseLoop.start();
    return () => {
      spinLoop.stop?.();
      pulseLoop.stop?.();
    };
  }, [spinAnim, pulseAnim]);

  // Poll live waiting room state from server every 1.5s matching web
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchRoom(room.id);
        if (cancelled) return;
        onRoomUpdatedRef.current(res.room);
        if (res.room.status === 'playing' && !enteredGameRef.current) {
          enteredGameRef.current = true;
          onMatchStartedRef.current(res.room.id);
        }
      } catch {
        // transient
      }
    };
    const timer = setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [room.id]);

  // Track unread chat when chat panel is collapsed
  useEffect(() => {
    const count = (room.messages || []).length;
    if (count > prevMsgCountRef.current && !chatOpen) {
      const delta = count - prevMsgCountRef.current;
      setUnreadChatCount(c => c + delta);
      const last = room.messages?.[count - 1];
      if (last) {
        showToast(last.sender ? `${last.sender}: ${last.text}` : last.text);
      }
    }
    prevMsgCountRef.current = count;
  }, [room.messages, chatOpen]);

  // Cleanup room membership if unmounted without starting match
  useEffect(() => {
    const rid = room.id;
    return () => {
      if (!enteredGameRef.current) {
        void leaveRoom(rid).catch(() => {});
      }
    };
  }, [room.id]);

  // Rotate seats so relative slot 0 is ALWAYS "me" (bottom), 1=right, 2=top, 3=left
  const myServerSeatIdx = (() => {
    const idx = room.seats.findIndex(s => s.userId === user.userId);
    return idx >= 0 ? idx : 0;
  })();
  const getDisplaySeat = (relIdx: number) => room.seats[(myServerSeatIdx + relIdx) % 4];
  const mySeat = getDisplaySeat(0);
  const myReady = Boolean(mySeat?.userId && mySeat?.ready);
  const joinedCount = room.seats.filter(s => Boolean(s.userId)).length;
  const readyCount = room.seats.filter(s => Boolean(s.userId) && Boolean(s.ready)).length;
  const isFourJoined = joinedCount === 4;

  // Countdown ring when all 4 seated
  useEffect(() => {
    if (!isFourJoined || allFourReady) return;
    const timer = setInterval(() => {
      setReadyCountdown(prev => prev <= 1 ? 0 : prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isFourJoined, allFourReady]);

  // Trigger pot collection animation + startLiveMatch when all 4 ready
  useEffect(() => {
    if (allFourReady) return;
    if (isFourJoined && readyCount === 4) {
      setAllFourReady(true);
      setCoinsFlying(true);
      coinFlyAnim.setValue(0);
      potPopAnim.setValue(0.84);
      Animated.parallel([Animated.timing(coinFlyAnim, {
        toValue: 1,
        duration: 750,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER
      }), Animated.sequence([Animated.timing(potPopAnim, {
        toValue: 1.1,
        duration: 280,
        easing: Easing.out(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER
      }), Animated.timing(potPopAnim, {
        toValue: 1,
        duration: 180,
        useNativeDriver: USE_NATIVE_DRIVER
      })])]).start();
      appendLocalLog({
        kind: 'ready',
        text: t("kw8uox8")
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFourJoined, readyCount, allFourReady]);

  // Launch match after 1700ms pot animation matching web
  useEffect(() => {
    if (!allFourReady || enteredGameRef.current) return;
    const t = setTimeout(async () => {
      if (enteredGameRef.current) return;
      enteredGameRef.current = true;
      try {
        await startLiveMatch(room.id);
      } catch {
        // match may already have been started by host/another seat
      }
      onMatchStartedRef.current(room.id);
    }, 1700);
    return () => clearTimeout(t);
  }, [allFourReady, room.id]);
  const handleCancel = async () => {
    enteredGameRef.current = false;
    try {
      await leaveRoom(room.id);
    } finally {
      onLeave();
    }
  };
  const handleToggleReady = async () => {
    if (allFourReady) return;
    try {
      const res = await setRoomReady(room.id, !myReady);
      onRoomUpdated(res.room);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("k8g6txg"));
    }
  };
  const [ruleBusy, setRuleBusy] = useState(false);
  const handleHostSetRule = async (nextJoker: boolean) => {
    if (ruleBusy || !isRoomHost) return;
    setRuleBusy(true);
    try {
      const res = await setRoomRule(room.id, nextJoker);
      onRoomUpdated(res.room);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تغییر حالت بازی ناموفق بود.');
    } finally {
      setRuleBusy(false);
    }
  };
  const handleVoteRule = async (choice: RuleVoteChoice) => {
    if (ruleBusy) return;
    setRuleBusy(true);
    try {
      const res = await voteRoomRule(room.id, choice);
      onRoomUpdated(res.room);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ثبت رای ناموفق بود.');
    } finally {
      setRuleBusy(false);
    }
  };
  const handleToggleMediaPermission = async () => {
    if (mediaPermBusy) return;
    if (isCustomRoom && !isRoomHost) {
      showToast('اجازه دوربین و میکروفون این میز فقط توسط میزبان تنظیم می‌شود.');
      return;
    }
    const currentVote = isCustomRoom ? Boolean(room.allowMedia) : Boolean(room.mediaVotes?.[user.userId]);
    setMediaPermBusy(true);
    try {
      const res = await setRoomMediaPermission(room.id, !currentVote);
      onRoomUpdated(res.room);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تغییر مجوز مدیا ناموفق بود.');
    } finally {
      setMediaPermBusy(false);
    }
  };
  const handleHostKick = async (serverSeatIdx: number, name: string) => {
    if (allFourReady) return;
    try {
      const res = await kickFromRoom(room.id, serverSeatIdx);
      onRoomUpdated(res.room);
      showToast(t("k1owo9sl", {
        a0: name
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("k1u2ma9a"));
    }
  };
  const submitChatMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setChatText('');
    setEmoteOpen(false);
    try {
      const res = await sendRoomChat(room.id, trimmed);
      onRoomUpdated(res.room);
    } catch {
      showToast(t("k131vi63"));
    }
  };
  const handleCopyInviteCode = () => {
    if (Platform.OS === 'web') {
      const nav = (globalThis as {
        navigator?: {
          clipboard?: {
            writeText?: (s: string) => Promise<void>;
          };
        };
      }).navigator;
      nav?.clipboard?.writeText?.(room.inviteCode).catch(() => {});
    }
    showToast(t("kji48ta", {
      a0: room.inviteCode
    }));
    appendLocalLog({
      kind: 'join',
      text: t("kji48ta", {
        a0: room.inviteCode
      })
    });
  };

  // Invite / lookup logic matching web MatchmakingScreen.tsx lines 638-761
  const isPrivateRoom = Boolean(room.isPrivate ?? tier?.isPublic === false);
  const isRoomHost = room.hostUserId === user.userId;
  const myPublicInvitesUsed = useMemo(() => {
    const pendingCount = room.seats.filter(s => !s.userId && s.invitedUserId && s.invitedBy === user.userId).length;
    const seatedCount = room.seats.filter(s => s.userId && room.seatInviters?.[s.userId] === user.userId).length;
    return pendingCount + seatedCount;
  }, [room.seats, room.seatInviters, user.userId]);
  const suggestedFriends = useMemo(() => {
    const seatedUserIds = new Set(room.seats.map(s => s.userId).filter(Boolean));
    const seatedHandles = new Set(room.seats.map(s => s.handle?.toLowerCase()).filter(Boolean));
    const merged = new Map<string, {
      key: string;
      userId?: string;
      name: string;
      handle: string;
      presence: 'in_game' | 'online' | 'recent' | 'offline';
      level?: number;
    }>();
    for (const f of friends) {
      const cleanHandle = (f.handle.startsWith('@') ? f.handle : `@${f.handle}`).toLowerCase();
      if (seatedHandles.has(cleanHandle)) continue;
      merged.set(cleanHandle, {
        key: f.id || cleanHandle,
        name: f.name,
        handle: f.handle.startsWith('@') ? f.handle : `@${f.handle}`,
        presence: f.status === 'in_game' ? 'in_game' : f.status === 'online' ? 'online' : 'offline',
        level: f.level
      });
    }
    for (const srv of friendPresence) {
      const cleanHandle = srv.handle.toLowerCase();
      if (seatedUserIds.has(srv.userId) || seatedHandles.has(cleanHandle)) {
        merged.delete(cleanHandle);
        continue;
      }
      merged.set(cleanHandle, {
        key: srv.userId,
        userId: srv.userId,
        name: srv.displayName,
        handle: srv.handle,
        presence: srv.status,
        level: srv.level
      });
    }
    const order = {
      in_game: 0,
      online: 1,
      recent: 2,
      offline: 3
    };
    return Array.from(merged.values()).sort((a, b) => order[a.presence] - order[b.presence]);
  }, [friends, friendPresence, room.seats]);
  const openInviteModal = (seatIdx: number) => {
    if (isPrivateRoom && !isRoomHost) {
      showToast(t("k1xi20l7"));
      return;
    }
    const targetSeat = room.seats[seatIdx];
    const replacingOwnInvite = Boolean(targetSeat?.invitedUserId && targetSeat?.invitedBy === user.userId);
    if (!isPrivateRoom && myPublicInvitesUsed >= 1 && !replacingOwnInvite) {
      showToast(t("kpmqegq"));
      return;
    }
    setInviteSeat(seatIdx);
    setLookupQuery('');
    setLookupResults([]);
    void fetchFriendsPresence(friends.map(f => f.handle)).then(res => setFriendPresence(res.friends || [])).catch(() => {});
  };
  const sendSeatInvite = async (payload: {
    handle?: string;
    userId?: string;
  }, label: string) => {
    if (inviteSeat == null) return;
    setInviteBusy(true);
    try {
      const res = await inviteToRoom(room.id, {
        seat: inviteSeat,
        ...payload
      });
      if (res.room) onRoomUpdated(res.room);
      showToast(res.notified ? t("k155nftt", {
        a0: label
      }) : t("k1e7cnzx", {
        a0: label
      }));
      setInviteSeat(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("kkp0b6n"));
    } finally {
      setInviteBusy(false);
    }
  };
  const runUserLookup = async () => {
    const q = lookupQuery.trim();
    if (q.length < 2) return;
    try {
      const res = await lookupUsers(q);
      setLookupResults(res.users || []);
    } catch {
      setLookupResults([]);
    }
  };

  // Logs list: prefer live server room.messages when populated, fallback to localLogs
  const logs: LocalLogEntry[] = room.messages && room.messages.length > 0 ? room.messages.map(m => ({
    id: m.id,
    kind: m.kind,
    sender: m.sender,
    text: m.text,
    time: m.time
  })) : localLogs;

  // Derived tier/room info matching web header lines 853-882
  const currency = tier?.currency || room.currency || 'COINS';
  const entryFee = tier?.entryFee ?? (currency === 'USDT' ? room.entryUsdt : room.entryCoins);
  const targetScore = tier?.targetScore ?? room.targetScore ?? 500;
  const titleShort = (tier?.title || room.title || t("krctidx")).split('-')[0].trim();
  const subShort = tier?.subtitle?.split('·')[0].trim() || (room.isPrivate ? t("k1ei8xmc") : t("kjd7gu0"));
  const antiCheatActive = Boolean(tier?.antiCheat ?? room.antiCheat);
  const totalPot = entryFee * 4;
  const totalPotLabel = entryFee <= 0 ? t("k1tkaix1") : currency === 'USDT' ? `${formatUsdt(totalPot)} ₮` : formatCoins(totalPot);
  const headerStatusTitle = allFourReady ? t("kss7ng3") : isFourJoined ? t("kp7jzb1") : t("k19am6ex");

  // Exact Web CSS Geometry (--W scaled)
  const hdrH = W * (196 / 864);
  const trayH = W * 0.1265;
  const stageTop = W * 0.042;
  const stageH = W * 1.77778;

  // Clamp logbox top smoothly only on very short screens so chat remains usable
  const logBottom = W * 0.145;
  const naturalLogTop = W * 1.365;
  const minLogH = Math.min(104, H * 0.16);
  const logTop = Math.min(naturalLogTop, Math.max(W * 1.18, H - logBottom - minLogH));
  const toggleTop = logTop - W * 0.06;

  // Seat dimensions matching CSS
  const seatBoxW = W * 0.258;
  const seatBoxH = W * 0.266;
  const seatRingSize = W * 0.232;
  const searchCircleSize = W * 0.168;
  const plateW = W * 0.255;
  const plateH = plateW * (91 / 356);
  const meBoxW = W * 0.262;
  const meBoxH = W * 0.278;
  const meRingSize = W * 0.242;
  const compassSize = W * 0.48;
  const compassH = compassSize * (362 / 365);
  const centerBtnW = allFourReady ? W * 0.24 : W * 0.19;
  const centerBtnH = centerBtnW * (133 / 130);
  // Explicit pixel square radii so Poco/MIUI HyperOS never renders circular pot/ring as a square.
  const centerDiscSize = Math.round(Math.min(centerBtnW, centerBtnH) * 0.72);
  const centerRingSize = Math.round(Math.max(centerBtnW, centerBtnH) + 4);
  const roomGameType: GameType =
    room.gameType || tier?.gameType || (room.tierId?.startsWith('hokm_') ? 'hokm' : 'shelem');
  const isCustomRoom = Boolean(
    room.isCustom || room.isPrivate || tier?.isCustom || room.tierId?.startsWith('tbl_')
  );
  const activeJokerMode = Boolean(room.jokerMode ?? tier?.jokerMode ?? true);
  const voteCounts = room.ruleVoteCounts || { joker: 0, classic: 0 };
  const myRuleVote: RuleVoteChoice | null = room.ruleVotes?.[user.userId] || null;
  const lockedRule = room.ruleLockedByMajority || null;
  const isMajorityConflict =
    Boolean(lockedRule) && (myRuleVote ? myRuleVote !== lockedRule : true);
  const isVoteTie = voteCounts.joker === 2 && voteCounts.classic === 2;
  const mediaConsentCount = room.mediaConsentCount ?? 0;
  const mediaRequiredCount = room.mediaRequiredCount ?? joinedCount;
  const myMediaVote = isCustomRoom ? Boolean(room.allowMedia) : Boolean(room.mediaVotes?.[user.userId]);
  const mediaLockDisabled = isCustomRoom && !isRoomHost;
  const spinDeg = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });
  const inspectSeatPlayer = (id: string, displayName: string, handle: string, avatarUrl: string, level: number, isVip: boolean) => {
    onInspectPlayer?.({
      id,
      displayName,
      handle,
      avatarUrl,
      level,
      isVip
    });
  };
  return <View style={styles.root} onLayout={e => {
    const {
      width,
      height
    } = e.nativeEvent.layout;
    if (width > 40 && height > 80) {
      if (Math.abs(width - boxSize.w) > 0.5 || Math.abs(height - boxSize.h) > 0.5) {
        setBoxSize({
          w: width,
          h: height
        });
      }
    }
  }}>
      {/* Top Layered Header (.m-tophdr: 864x196) */}
      <View style={[styles.topHdr, {
      width: W,
      height: hdrH
    }]}>
        <Image source={{
        uri: uiAsset('/ui-m/m2-header.png'),
        cache: 'force-cache'
      }} style={styles.full} resizeMode="stretch" />

        {/* .m-hdr-tier (left 1.6%, top 4%, width 29%, height 56%) */}
        <View style={[styles.hdrTier, {
        gap: W * 0.012
      }]} pointerEvents="none">
          <Image source={{
          uri: uiAsset('/ui-m/m-badge.png'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.088,
          height: W * 0.088 * (118 / 112)
        }} resizeMode="contain" />
          <View style={[styles.hdrTierTx, {
          gap: W * 0.004
        }]}>
            <Text style={[styles.hdrTierTitle, {
            fontSize: W * 0.025
          }]} numberOfLines={1}>
              {titleShort}
            </Text>
            <Text style={[styles.hdrTierSub, {
            fontSize: W * 0.021
          }]} numberOfLines={1}>
              {subShort}
            </Text>
          </View>
        </View>

        {/* .m-hdr-status (left 36.5%, top 4%, width 49%, height 56%) */}
        <View style={[styles.hdrStatus, {
        gap: W * 0.018
      }]} pointerEvents="none">
          {!allFourReady && <Animated.View style={{
          width: W * 0.058,
          height: W * 0.058,
          transform: [{
            rotate: spinDeg
          }]
        }}>
              {Array.from({
            length: 8
          }).map((_, i) => {
            const rad = i * Math.PI / 4;
            const r = W * 0.021;
            const dotSize = W * 0.0125;
            return <View key={i} style={{
              position: 'absolute',
              left: W * 0.029 - dotSize / 2 + Math.sin(rad) * r,
              top: W * 0.029 - dotSize / 2 - Math.cos(rad) * r,
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              backgroundColor: '#f5d88d',
              opacity: 0.2 + i / 8 * 0.8
            }} />;
          })}
            </Animated.View>}
          <Text style={[styles.hdrStatusTitle, {
          fontSize: W * 0.032
        }]} numberOfLines={1}>
            {headerStatusTitle}
          </Text>
        </View>

        {/* .m-hdr-sub (left 46.5%, top 65%, width 51%, height 27%) */}
        <View style={styles.hdrSubRow}>
          <TouchableOpacity onPress={handleCopyInviteCode} activeOpacity={0.75}>
            <Text style={[styles.hdrSubCode, {
            fontSize: W * 0.024
          }]}>
              {room.inviteCode}
            </Text>
          </TouchableOpacity>
          <Text style={[styles.hdrSubText, {
          fontSize: W * 0.024
        }]} numberOfLines={1}>{t("k9j8n7f")}{' '}
            {currency === 'USDT' ? `${toFa(entryFee.toFixed(2))} ₮` : t("k199eqa9", {
            a0: toFa(entryFee)
          })}{roomGameType === 'hokm' ? ' · ۷ دور' : `${t("k1wmxwjh")}${toFa(targetScore)}`}
            {antiCheatActive ? t("khrthf0") : ''} · {toFa(readyCount)}/{toFa(4)}{t("kcivj5s")}{' '}
          </Text>
        </View>

        {/* .m-back (left 88.2%, top 11%, width 9.8%, aspectRatio 84/80) */}
        <TouchableOpacity onPress={() => void handleCancel()} activeOpacity={0.85} style={[styles.hdrBackBtn, {
        width: W * 0.098,
        height: W * 0.098 * (80 / 84)
      }]} accessibilityLabel={t("kzh52vs")}>
          <Image source={{
          uri: uiAsset('/ui-m/m-back.png'),
          cache: 'force-cache'
        }} style={styles.full} resizeMode="contain" />
        </TouchableOpacity>
      </View>

      {/* .m-ground-stage (width W, height W * 1.77778, marginTop W * 0.042) */}
      <View style={{
      position: 'relative',
      marginTop: stageTop,
      width: W,
      height: stageH
    }}>
        <Image source={{
        uri: uiAsset('/ui-m/m2-ground.jpg'),
        cache: 'force-cache'
      }} style={styles.full} resizeMode="stretch" />

        {/* Optional Live Cam Status Pill matching Web .m-cam-pill */}
        {tier?.requiresCameraMic && <View style={styles.camPill}>
            <Text style={[styles.camPillText, {
          fontSize: W * 0.019
        }]}>
              {camOn && micOn ? t("k31nxqx") : t("k1147miq")}
            </Text>
          </View>}

        {/* Rule Bar: Simple badge for Hokm, Host toggle for Custom Shelem, Vote bar for Official Shelem */}
        <View style={[styles.ruleBarWrap, { top: W * 0.016 }]} pointerEvents="box-none">
          {roomGameType === 'hokm' ? (
            <View style={styles.ruleBadge}>
              <Text style={styles.ruleBadgeText}>حکم · ۷ دست / ۷ دور</Text>
            </View>
          ) : isCustomRoom ? (
            <View style={styles.ruleVoteRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={!isRoomHost || ruleBusy}
                onPress={() => void handleHostSetRule(false)}
                style={[
                  styles.ruleVoteBtn,
                  !activeJokerMode && styles.ruleVoteBtnActive,
                  !isRoomHost && styles.ruleVoteBtnDisabled,
                ]}>
                <Text style={[styles.ruleVoteText, !activeJokerMode && styles.ruleVoteTextActive]}>
                  کلاسیک
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={!isRoomHost || ruleBusy}
                onPress={() => void handleHostSetRule(true)}
                style={[
                  styles.ruleVoteBtn,
                  activeJokerMode && styles.ruleVoteBtnActive,
                  !isRoomHost && styles.ruleVoteBtnDisabled,
                ]}>
                <Text style={[styles.ruleVoteText, activeJokerMode && styles.ruleVoteTextActive]}>
                  با جوکر
                </Text>
              </TouchableOpacity>
              {!isRoomHost && (
                <Text style={styles.ruleHintInline}>فقط میزبان</Text>
              )}
            </View>
          ) : (
            <View style={styles.ruleOfficialBox}>
              <View style={styles.ruleVoteRow}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={ruleBusy || lockedRule === 'joker'}
                  onPress={() => void handleVoteRule('classic')}
                  style={[
                    styles.ruleVoteBtn,
                    myRuleVote === 'classic' && styles.ruleVoteBtnActive,
                    lockedRule === 'classic' && styles.ruleVoteBtnLocked,
                    lockedRule === 'joker' && styles.ruleVoteBtnDisabled,
                  ]}>
                  <Text
                    style={[
                      styles.ruleVoteText,
                      (myRuleVote === 'classic' || lockedRule === 'classic') && styles.ruleVoteTextActive,
                    ]}>
                    کلاسیک ({toFa(voteCounts.classic)})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.85}
                  disabled={ruleBusy || lockedRule === 'classic'}
                  onPress={() => void handleVoteRule('joker')}
                  style={[
                    styles.ruleVoteBtn,
                    myRuleVote === 'joker' && styles.ruleVoteBtnActive,
                    lockedRule === 'joker' && styles.ruleVoteBtnLocked,
                    lockedRule === 'classic' && styles.ruleVoteBtnDisabled,
                  ]}>
                  <Text
                    style={[
                      styles.ruleVoteText,
                      (myRuleVote === 'joker' || lockedRule === 'joker') && styles.ruleVoteTextActive,
                    ]}>
                    با جوکر ({toFa(voteCounts.joker)})
                  </Text>
                </TouchableOpacity>
              </View>
              {isMajorityConflict && lockedRule ? (
                <View style={styles.ruleNoticeRow}>
                  <TouchableOpacity onPress={() => void handleCancel()} style={styles.ruleLeaveBtn}>
                    <Text style={styles.ruleLeaveBtnText}>خروج</Text>
                  </TouchableOpacity>
                  <Text style={styles.ruleNoticeText} numberOfLines={2}>
                    اکثریت «{lockedRule === 'joker' ? 'با جوکر' : 'کلاسیک'}» انتخاب کردند؛ می‌توانید بمانید یا خارج شوید.
                  </Text>
                </View>
              ) : isVoteTie ? (
                <Text style={styles.ruleTieText}>تساوی ۲ به ۲ — تعیین با تک‌آس</Text>
              ) : null}
            </View>
          )}
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={mediaPermBusy || mediaLockDisabled}
            onPress={() => void handleToggleMediaPermission()}
            style={[
              styles.mediaPermBtn,
              mediaAllowed && styles.mediaPermBtnOn,
              mediaLockDisabled && styles.ruleVoteBtnDisabled,
            ]}>
            <View style={[styles.mediaPermBox, myMediaVote && styles.mediaPermBoxChecked]}>
              {myMediaVote ? <Text style={styles.mediaPermCheck}>✓</Text> : null}
            </View>
            <Text style={[styles.mediaPermText, mediaAllowed && styles.mediaPermTextOn]}>
              {isCustomRoom
                ? `اجازه دوربین و میکروفون${!isRoomHost ? ' (فقط میزبان)' : ''}`
                : `اجازه دوربین و میکروفون (${toFa(mediaConsentCount)}/${toFa(mediaRequiredCount)})`}
            </Text>
          </TouchableOpacity>
        </View>

        {/* .m-compass at table center (50%, 42.41%) */}
        <Image source={{
        uri: uiAsset('/ui-m/m2-compass.png'),
        cache: 'force-cache'
      }} style={{
        position: 'absolute',
        left: W * 0.5 - compassSize / 2,
        top: stageH * 0.4241 - compassH / 2,
        width: compassSize,
        height: compassH,
        opacity: 0.92
      }} resizeMode="contain" />

        {/* Flying Coins Layer (.m-fly-layer) */}
        {coinsFlying && <View style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 11
      }} pointerEvents="none">
            {[{
          flyX: 0.5,
          flyY: 0.608
        }, ...OPPONENT_SLOTS.map(o => ({
          flyX: o.flyX,
          flyY: o.flyY
        }))].map((pos, sIdx) => [0, 1, 2].map(coinIdx => {
          const startX = W * pos.flyX;
          const startY = stageH * pos.flyY;
          const endX = W * 0.5;
          const endY = stageH * 0.4241;
          const delayFrac = coinIdx * 0.11;
          const cSize = W * 0.062;
          const tx = coinFlyAnim.interpolate({
            inputRange: [0, delayFrac, Math.min(1, delayFrac + 0.72), 1],
            outputRange: [startX, startX, endX, endX]
          });
          const ty = coinFlyAnim.interpolate({
            inputRange: [0, delayFrac, Math.min(1, delayFrac + 0.72), 1],
            outputRange: [startY, startY, endY, endY]
          });
          const op = coinFlyAnim.interpolate({
            inputRange: [0, delayFrac + 0.05, Math.min(0.95, delayFrac + 0.65), 1],
            outputRange: [0, 1, 1, 0]
          });
          return <Animated.View key={`${sIdx}_${coinIdx}`} style={{
            position: 'absolute',
            left: -cSize / 2,
            top: -cSize / 2,
            width: cSize,
            height: cSize,
            borderRadius: cSize / 2,
            borderWidth: 2,
            borderColor: '#fff3c0',
            backgroundColor: '#dca434',
            opacity: op,
            transform: [{
              translateX: tx as unknown as number
            }, {
              translateY: ty as unknown as number
            }]
          }} />;
        }))}
          </View>}

        {/* Center Ready / Pot Button (.m-center-btn at 50%, 42.41%) */}
        <Animated.View style={{
        position: 'absolute',
        left: W * 0.5 - centerBtnW / 2,
        top: stageH * 0.4241 - centerBtnH / 2,
        width: centerBtnW,
        height: centerBtnH,
        zIndex: 12,
        transform: [{
          scale: allFourReady ? potPopAnim : isFourJoined && !myReady ? pulseAnim : 1
        }]
      }}>
          <TouchableOpacity disabled={allFourReady} activeOpacity={0.86} onPress={() => void handleToggleReady()} style={styles.full} accessibilityLabel={allFourReady ? t("kwtv5gq", {
          a0: totalPotLabel
        }) : t("k18o0e01")}>
            <Image source={{
            uri: uiAsset('/ui-m/m2-center-btn.png'),
            cache: 'force-cache'
          }} style={[styles.full, !isFourJoined && !allFourReady ? {
            opacity: 0.92
          } : undefined]} resizeMode="stretch" />

            {/* Countdown indicator border ring when all 4 joined (square pixel dimensions for Poco) */}
            {isFourJoined && !allFourReady && <View pointerEvents="none" style={{
            position: 'absolute',
            left: (centerBtnW - centerRingSize) / 2,
            top: (centerBtnH - centerRingSize) / 2,
            width: centerRingSize,
            height: centerRingSize,
            borderRadius: centerRingSize / 2,
            borderWidth: 3,
            borderColor: myReady ? '#34d399' : readyCountdown <= 6 ? '#ff7a6a' : '#ffe083'
          }} />}

            <View style={styles.centerInnerWrap} pointerEvents="none">
              <View style={[
                styles.centerInnerDisc,
                {
                  width: centerDiscSize,
                  height: centerDiscSize,
                  borderRadius: centerDiscSize / 2,
                  overflow: 'hidden',
                },
                allFourReady && styles.centerInnerPotDisc,
              ]}>
                {allFourReady ? <>
                    <Text style={[styles.potLbl, {
                  fontSize: W * 0.023
                }]}>{t("k188qr41")}</Text>
                    <Text style={[styles.potVal, {
                  fontSize: W * 0.03
                }]} numberOfLines={1}>
                      {totalPotLabel}
                    </Text>
                  </> : myReady ? <>
                    <Text style={[styles.centerCheck, {
                  fontSize: W * 0.048
                }]}>✓</Text>
                    <Text style={[styles.centerSec, {
                  fontSize: W * 0.019
                }]} numberOfLines={1}>
                      {toFa(readyCount)}/{toFa(4)} · {toFa(readyCountdown)}s
                    </Text>
                  </> : !isFourJoined ? <>
                    <Text style={[styles.waitCnt, {
                  fontSize: W * 0.034
                }]}>
                      {toFa(joinedCount)}/{toFa(4)}
                    </Text>
                    <Text style={[styles.waitSub, {
                  fontSize: W * 0.02
                }]}>{t("kzw9706")}</Text>
                  </> : <>
                    <Text style={[styles.centerCheck, {
                  fontSize: W * 0.048
                }]}>✓</Text>
                    <Text style={[styles.centerGo, {
                  fontSize: W * 0.022
                }]} numberOfLines={1}>{t("kzw9706")}</Text>
                    <Text style={[styles.centerSec, {
                  fontSize: W * 0.019
                }]}>
                      {toFa(readyCountdown)}s
                    </Text>
                  </>}
              </View>
            </View>
          </TouchableOpacity>
        </Animated.View>

        {/* 3 Opponent / Partner Seats around Table Rim */}
        {OPPONENT_SLOTS.map(opp => {
        const seatInfo = getDisplaySeat(opp.relIdx);
        const serverSeatIdx = seatInfo?.seat ?? (myServerSeatIdx + opp.relIdx) % 4;
        const joined = Boolean(seatInfo?.userId);
        const isReady = Boolean(seatInfo?.ready);
        const displayName = joined ? seatInfo?.name || opp.defaultName : '';
        const displayLevel = joined ? seatInfo?.level ?? 1 : 0;
        const displayAvatar = getAbsoluteAssetUri(seatInfo?.avatarUrl || opp.avatar);
        const invitedName = !joined && seatInfo?.invitedUserId ? seatInfo.invitedName || t("k1nnbeqp") : '';
        const canHostKick = isRoomHost && Boolean(seatInfo?.userId) && seatInfo?.userId !== user.userId;
        const seatReservedByOther = Boolean(seatInfo?.invitedUserId) && seatInfo?.invitedBy !== user.userId;
        const canInviteThisSeat = isPrivateRoom ? isRoomHost : !seatReservedByOther && (myPublicInvitesUsed < 1 || seatInfo?.invitedBy === user.userId);
        const seatOuterW = joined ? seatBoxW : plateW;
        const seatOuterH = joined ? seatBoxH + W * 0.055 : searchCircleSize + plateH;
        return <View key={opp.relIdx} style={{
          position: 'absolute',
          left: W * opp.leftPct - seatOuterW / 2,
          top: stageH * opp.topPct - seatOuterH / 2,
          width: seatOuterW,
          alignItems: 'center',
          zIndex: 8
        }}>
              {joined ? <>
                  <TouchableOpacity activeOpacity={0.86} onPress={() => inspectSeatPlayer(seatInfo?.userId || `opp_${opp.relIdx}`, displayName, seatInfo?.handle || `@${displayName.replace(/\s+/g, '_')}`, displayAvatar, displayLevel, Boolean(seatInfo?.isVip))} style={{
              width: seatBoxW,
              height: seatBoxH,
              position: 'relative'
            }}>
                    {/* .m-seat-av-hole */}
                    <View style={[styles.seatAvHole, {
                left: (seatBoxW - seatRingSize) / 2,
                top: 0,
                width: seatRingSize,
                height: seatRingSize,
                borderRadius: seatRingSize / 2,
                padding: W * 0.011,
                overflow: 'hidden'
              }, isReady && styles.seatReadyGlow]}>
                      <SeatMediaSlot stream={seatInfo?.userId ? remotePeerByUserId.get(seatInfo.userId)?.stream : undefined} camOn={seatInfo?.userId ? remotePeerByUserId.get(seatInfo.userId)?.camOn : false} fallbackAvatarUri={displayAvatar} fallbackAlt={displayName} shape="circle" borderRadius={seatRingSize / 2} />
                      <VoiceLevelRing
                        level={seatInfo?.userId ? audioLevels[seatInfo.userId] || 0 : 0}
                        active={Boolean(
                          mediaAllowed &&
                          seatInfo?.userId &&
                          !remotePeerByUserId.get(seatInfo.userId)?.camOn &&
                          (remotePeerByUserId.get(seatInfo.userId)?.micOn || (audioLevels[seatInfo.userId] || 0) > 0.025)
                        )}
                        shape="circle"
                        width={seatRingSize}
                        height={seatRingSize}
                        borderRadius={seatRingSize / 2}
                      />
                    </View>

                    {/* ping chip over the camera / avatar */}
                    {typeof seatInfo?.pingMs === 'number' && seatInfo.pingMs > 0 ? <SeatPingBadge pingMs={seatInfo.pingMs} fontSize={Math.max(7.2, W * 0.0175)} style={{
                position: 'absolute',
                left: (seatBoxW - seatRingSize) / 2 + seatRingSize * 0.62,
                top: seatRingSize * 0.02
              }} /> : null}

                    {/* .m-seat-lv */}
                    <View style={{
                position: 'absolute',
                left: 0,
                top: seatBoxH * 0.52,
                width: seatBoxW * 0.24,
                height: seatBoxW * 0.24 * (107 / 104),
                zIndex: 5,
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                      <Image source={{
                  uri: uiAsset('/ui-m/m2-lv-plain.png'),
                  cache: 'force-cache'
                }} style={styles.full} resizeMode="contain" />
                      <View style={[styles.lvCoinBackdrop, {
                  width: seatBoxW * 0.24 * 0.58,
                  height: seatBoxW * 0.24 * 0.58,
                  borderRadius: seatBoxW * 0.24 * 0.29
                }]} />
                      <Text style={[styles.lvBadgeText, {
                  fontSize: W * 0.022
                }]}>
                        {toFa(displayLevel)}
                      </Text>
                    </View>

                    {/* .m-seat-nm */}
                    <View style={{
                position: 'absolute',
                left: -seatBoxW * 0.02,
                bottom: 0,
                width: seatBoxW * 1.04,
                height: seatBoxW * 1.04 * (91 / 356),
                zIndex: 4,
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                      <Image source={{
                  uri: uiAsset('/ui-m/m2-plate-blue.png'),
                  cache: 'force-cache'
                }} style={styles.full} resizeMode="stretch" />
                      <View style={styles.plateTextOverlay}>
                        <Text style={[styles.seatNameText, {
                    fontSize: W * 0.023
                  }]} numberOfLines={1}>
                          {displayName}
                        </Text>
                      </View>
                    </View>

                    {/* Host Kick Button */}
                    {canHostKick && !allFourReady && <TouchableOpacity onPress={() => void handleHostKick(serverSeatIdx, displayName)} style={styles.kickPill}>
                        <Text style={styles.kickPillText}>{t("kdlgsgj")}</Text>
                      </TouchableOpacity>}
                  </TouchableOpacity>

                  {/* Ready / Wait Pill below nameplate */}
                  {isReady ? <Image source={{
              uri: uiAsset('/ui-m/m2-ready-pill.png'),
              cache: 'force-cache'
            }} style={{
              width: W * 0.145,
              height: W * 0.145 * (52 / 137),
              marginTop: -W * 0.012,
              zIndex: 3
            }} resizeMode="contain" /> : <View style={[styles.waitPill, {
              marginTop: -W * 0.008
            }]}>
                      <Text style={[styles.waitPillText, {
                fontSize: W * 0.019
              }]}>{t("kzx05fc")}</Text>
                    </View>}
                </> : <>
                  {/* Searching / Empty Seat Circle */}
                  <Animated.View style={[styles.searchCircle, {
              width: searchCircleSize,
              height: searchCircleSize,
              borderRadius: searchCircleSize / 2,
              transform: [{
                scale: pulseAnim
              }]
            }]}>
                    {canInviteThisSeat ? <TouchableOpacity activeOpacity={0.82} onPress={() => openInviteModal(serverSeatIdx)} style={styles.plusBtn} accessibilityLabel={t("kzh61bz")}>
                        <Text style={[styles.plusIconText, {
                  fontSize: W * 0.072
                }]}>+</Text>
                      </TouchableOpacity> : <TouchableOpacity activeOpacity={0.82} onPress={() => showToast(isPrivateRoom ? t("k1xi20l7") : t("kpmqegq"))} style={styles.waitBadgeBtn} accessibilityLabel={t("kzalmd2")}>
                        <Text style={{
                  fontSize: W * 0.055,
                  opacity: 0.65
                }}>👥</Text>
                      </TouchableOpacity>}
                  </Animated.View>

                  {/* Plate below empty circle */}
                  <View style={{
              marginTop: -W * 0.014,
              width: plateW,
              height: plateH,
              zIndex: 3,
              alignItems: 'center',
              justifyContent: 'center'
            }}>
                    <Image source={{
                uri: uiAsset('/ui-m/m2-plate-blue.png'),
                cache: 'force-cache'
              }} style={styles.full} resizeMode="stretch" />
                    <View style={styles.plateTextOverlay}>
                      <Text style={[styles.emptyPlateText, {
                  fontSize: W * 0.02
                }]} numberOfLines={1}>
                        {invitedName ? t("k3hsixx", {
                    a0: invitedName
                  }) : t("kzalmd2")}
                      </Text>
                    </View>
                  </View>
                </>}
            </View>;
      })}

        {/* Bottom Current Player Seat (.m-seat-me at 50%, 62.6%) */}
        <View style={{
        position: 'absolute',
        left: W * 0.5 - meBoxW / 2,
        top: stageH * 0.626 - (meBoxH + W * 0.055) / 2,
        width: meBoxW,
        alignItems: 'center',
        zIndex: 8
      }}>
          <TouchableOpacity activeOpacity={0.88} onPress={() => inspectSeatPlayer(user.userId, user.displayName, user.handle, getAbsoluteAssetUri(user.avatarUrl || '/assets/av-me.jpg'), user.level, user.isVip)} style={{
          width: meBoxW,
          height: meBoxH,
          position: 'relative'
        }}>
            {/* .m-me-hole */}
            <View style={[styles.seatAvHole, {
            left: (meBoxW - meRingSize) / 2,
            top: 0,
            width: meRingSize,
            height: meRingSize,
            borderRadius: meRingSize / 2,
            padding: W * 0.0115,
            overflow: 'hidden'
          }, myReady && styles.seatReadyGlow]}>
              <SeatMediaSlot stream={localDisplayStream} camOn={camOn} fallbackAvatarUri={getAbsoluteAssetUri(user.avatarUrl || '/assets/av-me.jpg')} fallbackAlt={user.displayName} shape="circle" borderRadius={meRingSize / 2} muted />
              <VoiceLevelRing
                level={localAudioLevel}
                active={Boolean(mediaAllowed && micOn && !camOn)}
                shape="circle"
                width={meRingSize}
                height={meRingSize}
                borderRadius={meRingSize / 2}
              />
            </View>

            {/* ping chip over the camera / avatar */}
            {typeof myPingMs === 'number' && myPingMs > 0 ? <SeatPingBadge pingMs={myPingMs} fontSize={Math.max(7.2, W * 0.0175)} style={{
            position: 'absolute',
            left: (meBoxW - meRingSize) / 2 + meRingSize * 0.62,
            top: meRingSize * 0.02
          }} /> : null}

            {/* .m-me-lv (diamond badge) */}
            <View style={{
            position: 'absolute',
            left: 0,
            top: meBoxH * 0.53,
            width: meBoxW * 0.25,
            height: meBoxW * 0.25 * (111 / 108),
            zIndex: 5,
            alignItems: 'center',
            justifyContent: 'center'
          }}>
              <Image source={{
              uri: uiAsset('/ui-m/m2-lv-diamond.png'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="contain" />
              <View style={[styles.lvCoinBackdrop, {
              width: meBoxW * 0.25 * 0.58,
              height: meBoxW * 0.25 * 0.58,
              borderRadius: meBoxW * 0.25 * 0.29
            }]} />
              <Text style={[styles.lvBadgeText, {
              fontSize: W * 0.022
            }]}>
                {toFa(user.level)}
              </Text>
            </View>

            {/* .m-me-vip */}
            {user.isVip && <Image source={{
            uri: uiAsset('/ui-m/m2-lv-vip.png'),
            cache: 'force-cache'
          }} style={{
            position: 'absolute',
            right: 0,
            top: meBoxH * 0.52,
            width: meBoxW * 0.26,
            height: meBoxW * 0.26 * (102 / 103),
            zIndex: 5
          }} resizeMode="contain" />}

            {/* .m-me-plate */}
            <View style={{
            position: 'absolute',
            left: -meBoxW * 0.06,
            bottom: 0,
            width: meBoxW * 1.12,
            height: meBoxW * 1.12 * (91 / 356),
            zIndex: 4,
            alignItems: 'center',
            justifyContent: 'center'
          }}>
              <Image source={{
              uri: uiAsset('/ui-m/m2-plate-blue.png'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="stretch" />
              <View style={styles.plateTextOverlay}>
                <Text style={[styles.seatNameText, {
                fontSize: W * 0.025
              }]} numberOfLines={1}>
                  {user.displayName}
                </Text>
              </View>
            </View>
          </TouchableOpacity>

          {myReady ? <Image source={{
          uri: uiAsset('/ui-m/m2-ready-pill.png'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.165,
          height: W * 0.165 * (52 / 137),
          marginTop: -W * 0.014,
          zIndex: 3
        }} resizeMode="contain" /> : <View style={[styles.waitPill, {
          marginTop: -W * 0.008,
          borderColor: 'rgba(255, 224, 130, 0.72)'
        }]}>
              <Text style={[styles.waitPillText, {
            fontSize: W * 0.021
          }]}>
                {isFourJoined ? t("kzw9706") : t("k19am6ex")}
              </Text>
            </View>}
        </View>
      </View>

      {/* Collapsible Chat Toggle Pill (.m-chat-toggle) */}
      <TouchableOpacity activeOpacity={0.86} onPress={() => {
      setChatOpen(p => {
        if (!p) setUnreadChatCount(0);
        return !p;
      });
    }} style={[styles.chatToggleBtn, {
      right: W * 0.045,
      top: toggleTop,
      paddingVertical: W * 0.01,
      paddingHorizontal: W * 0.024,
      gap: W * 0.012
    }]}>
        {!chatOpen && unreadChatCount > 0 && <View style={styles.chatDot} />}
        <Text style={[styles.chatToggleText, {
        fontSize: W * 0.024
      }]}>
          💬 {chatOpen ? t("kzh0hg0") : t("k1o2wgwm")}
        </Text>
      </TouchableOpacity>

      {/* Translucent Waiting Room Chat & Event Log Box (.m-logbox) */}
      {chatOpen && <View style={[styles.logBox, {
      left: W * 0.045,
      right: W * 0.045,
      top: logTop,
      bottom: logBottom,
      borderRadius: W * 0.036,
      paddingVertical: W * 0.022,
      paddingHorizontal: W * 0.03
    }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{
        gap: W * 0.014
      }}>
            {logs.map(entry => <View key={entry.id} style={[styles.logItem, {
          paddingVertical: W * 0.01,
          paddingHorizontal: W * 0.018,
          borderRadius: W * 0.018
        }, entry.kind === 'ready' && styles.logItemReady, entry.kind === 'kick' && styles.logItemKick]}>
                <Text style={[styles.logTime, {
            fontSize: W * 0.02
          }]}>{entry.time}</Text>
                <Text style={[styles.logBody, {
            fontSize: W * 0.026
          }, entry.kind === 'ready' && {
            color: '#9bf3c9',
            fontWeight: '700'
          }, entry.kind === 'kick' && {
            color: '#ffb0a4',
            fontWeight: '700'
          }]}>
                  {entry.kind === 'chat' ? <>
                      <Text style={styles.logSender}>{entry.sender}: </Text>
                      {entry.text}
                    </> : `• ${entry.text}`}
                </Text>
              </View>)}
          </ScrollView>
        </View>}

      {/* Quick Emote Popover (.m-emote-pop) */}
      {emoteOpen && <View style={[styles.emotePop, {
      right: W * 0.045,
      bottom: W * 0.142,
      borderRadius: W * 0.028,
      padding: W * 0.02,
      gap: W * 0.014
    }]}>
          <View style={[styles.emoteGrid, {
        gap: W * 0.014
      }]}>
            {QUICK_WAITING_PHRASES.map(phrase => <TouchableOpacity key={phrase} onPress={() => void submitChatMessage(phrase)} style={[styles.emoteBtn, {
          paddingVertical: W * 0.012,
          paddingHorizontal: W * 0.024,
          borderRadius: W * 0.018
        }]}>
                <Text style={[styles.emoteBtnText, {
            fontSize: W * 0.024
          }]}>{phrase}</Text>
              </TouchableOpacity>)}
          </View>
        </View>}

      {/* Bottom mz-bar.png Tray (.chattray — matching Web lines 3975-4034) */}
      <View style={[styles.chatTray, {
      width: W,
      height: trayH
    }]}>
        <Image source={{
        uri: uiAsset('/ui-miz/mz-bar.png'),
        cache: 'force-cache'
      }} style={styles.full} resizeMode="stretch" />

        <TextInput value={chatText} onChangeText={setChatText} placeholder={t("k14140w6")} placeholderTextColor="#8ba79b" onSubmitEditing={() => void submitChatMessage(chatText)} style={[styles.ctInput, {
        paddingHorizontal: W * 0.02,
        fontSize: W * 0.025
      }]} />

        {/* #dshChatMic: left 59.877% */}
        <TouchableOpacity onPress={async () => {
        if (!mediaAllowed) {
          showToast('اجازه دوربین و میکروفون هنوز برای این میز فعال نشده است.');
          return;
        }
        const next = !micOn;
        setMicOn(next);
        if (next) {
          await requestMedia({
            wantAudio: true,
            wantVideo: camOn
          });
        }
      }} style={[styles.ctBtn, {
        left: '59.877%',
        opacity: mediaAllowed ? 1 : 0.45
      }]} accessibilityLabel={t("k1rtnkjr")}>
          {(!mediaAllowed || !micOn) && <View style={styles.ctSlash} />}
        </TouchableOpacity>

        {/* #dshChatCam: left 69.599% */}
        <TouchableOpacity onPress={async () => {
        if (!mediaAllowed) {
          showToast('اجازه دوربین و میکروفون هنوز برای این میز فعال نشده است.');
          return;
        }
        const next = !camOn;
        setCamOn(next);
        if (next) {
          await requestMedia({
            wantVideo: true,
            wantAudio: micOn
          });
        }
      }} style={[styles.ctBtn, {
        left: '69.599%',
        opacity: mediaAllowed ? 1 : 0.45
      }]} accessibilityLabel={t("k1stlalj")}>
          {(!mediaAllowed || !camOn) && <View style={styles.ctSlash} />}
        </TouchableOpacity>

        {/* #dshChatEmoji: left 79.321% */}
        <TouchableOpacity onPress={() => setEmoteOpen(p => !p)} style={[styles.ctBtn, {
        left: '79.321%'
      }]} accessibilityLabel={t("khe210k")} />

        {/* #dshChatGift: left 89.043% -> copy invite code */}
        <TouchableOpacity onPress={handleCopyInviteCode} style={[styles.ctBtn, {
        left: '89.043%'
      }]} accessibilityLabel={t("k1isi5e2")} />
      </View>

      {/* Toast (.hnotice) */}
      {toastMsg && <View style={[styles.toastWrap, {
      bottom: trayH + 14
    }]} pointerEvents="none">
          <View style={styles.toastCard}>
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        </View>}

      {/* Invite Player Modal (matching Web lines 1339-1519) */}
      <Modal visible={inviteSeat !== null} transparent animationType="fade" onRequestClose={() => setInviteSeat(null)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter} showsVerticalScrollIndicator={false}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <TouchableOpacity onPress={() => setInviteSeat(null)} style={styles.modalCloseBox} accessibilityLabel={t("kzh0hg0")}>
                  <Text style={styles.modalCloseX}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.modalTitle}>{t("ktlj2ad")}{toFa((inviteSeat ?? 0) + 1)})
                </Text>
              </View>

              <View style={styles.lookupRow}>
                <TouchableOpacity disabled={inviteBusy} onPress={() => void runUserLookup()} style={styles.lookupBtn}>
                  <Text style={styles.lookupBtnText}>{t("ky6gsw2")}</Text>
                </TouchableOpacity>
                <TextInput value={lookupQuery} onChangeText={setLookupQuery} placeholder={t("kcsyyrn")} placeholderTextColor="#7a9a90" onSubmitEditing={() => void runUserLookup()} style={styles.lookupInput} />
              </View>

              <View style={styles.policyNoteBox}>
                <Text style={styles.policyNoteText}>
                  {isPrivateRoom ? t("k1xi20l7") : t("k11crlwl")}
                </Text>
              </View>

              {lookupResults.length > 0 && <View style={{
              gap: 6
            }}>
                  {lookupResults.map(u => <View key={u.userId} style={styles.inviteRow}>
                      <TouchableOpacity disabled={inviteBusy} onPress={() => void sendSeatInvite({
                  userId: u.userId
                }, u.displayName)} style={styles.inviteGoldBtn}>
                        {inviteBusy ? <ActivityIndicator size="small" color="#211404" /> : <Text style={styles.inviteGoldText}>{t("kzh61bz")}</Text>}
                      </TouchableOpacity>
                      <View style={styles.inviteInfo}>
                        <Text style={styles.inviteName} numberOfLines={1}>
                          {u.status === 'online' ? '🟢 ' : u.status === 'recent' ? '🟡 ' : '⚪ '}
                          {u.displayName}
                        </Text>
                        <Text style={styles.inviteSub} numberOfLines={1}>
                          {u.handle}{t("k5utrjn")}{toFa(u.level)}
                        </Text>
                      </View>
                    </View>)}
                </View>}

              {suggestedFriends.length > 0 && <View style={{
              gap: 6
            }}>
                  <View style={styles.friendsHeaderRow}>
                    <Text style={styles.friendsCount}>{toFa(suggestedFriends.length)}</Text>
                    <Text style={styles.friendsLabel}>{t("krlits5")}</Text>
                  </View>
                  {suggestedFriends.slice(0, 6).map(f => <View key={f.key} style={styles.inviteRow}>
                      <TouchableOpacity disabled={inviteBusy} onPress={() => void sendSeatInvite(f.userId ? {
                  userId: f.userId
                } : {
                  handle: f.handle
                }, f.name)} style={styles.inviteGoldBtn}>
                        <Text style={styles.inviteGoldText}>{t("kzh61bz")}</Text>
                      </TouchableOpacity>
                      <View style={styles.inviteInfo}>
                        <Text style={styles.inviteName} numberOfLines={1}>
                          {f.presence === 'in_game' ? '🟡 ' : f.presence === 'online' ? '🟢 ' : f.presence === 'recent' ? '🟠 ' : '⚪ '}
                          {f.name}
                        </Text>
                        <Text style={styles.inviteSub} numberOfLines={1}>
                          {f.handle}
                          {f.presence === 'in_game' ? t("k1om30zl") : f.presence === 'online' ? t("k1jb2jkx") : f.presence === 'recent' ? t("kygfkhx") : ''}
                        </Text>
                      </View>
                    </View>)}
                </View>}

              <Text style={styles.privacyFootnote}>{t("kwu3vtd")}</Text>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    direction: 'ltr',
    backgroundColor: '#051319',
    overflow: 'hidden'
  },
  full: {
    width: '100%',
    height: '100%'
  },
  /* Header (.m-tophdr) */
  topHdr: {
    position: 'absolute',
    left: 0,
    top: 0,
    zIndex: 15
  },
  hdrTier: {
    position: 'absolute',
    left: '1.6%',
    top: '4%',
    width: '29%',
    height: '56%',
    flexDirection: 'row',
    alignItems: 'center'
  },
  hdrTierTx: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end'
  },
  hdrTierTitle: {
    fontWeight: '800',
    color: '#f6df9d',
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  hdrTierSub: {
    fontWeight: '700',
    color: '#dcebf7',
    textAlign: 'right'
  },
  hdrStatus: {
    position: 'absolute',
    left: '36.5%',
    top: '4%',
    width: '49%',
    height: '56%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  hdrStatusTitle: {
    fontWeight: '800',
    color: '#f4dfa8',
    textShadowColor: 'rgba(0, 0, 0, 0.78)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  hdrSubRow: {
    position: 'absolute',
    left: '46.5%',
    top: '65%',
    width: '51%',
    height: '27%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center'
  },
  hdrSubText: {
    fontWeight: '700',
    color: 'rgba(236, 244, 255, 0.94)'
  },
  hdrSubCode: {
    fontWeight: '800',
    color: '#f5d87d',
    textDecorationLine: 'underline'
  },
  hdrBackBtn: {
    position: 'absolute',
    left: '88.2%',
    top: '11%',
    zIndex: 16
  },
  /* Camera Pill */
  camPill: {
    position: 'absolute',
    left: '2.4%',
    top: '8.6%',
    maxWidth: '42%',
    zIndex: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(6, 24, 21, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(233, 196, 137, 0.48)'
  },
  camPillText: {
    color: '#f5eedc',
    fontWeight: '700',
    textAlign: 'center'
  },
  /* Center Button */
  centerInnerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  centerInnerDisc: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2
  },
  centerInnerPotDisc: {
    backgroundColor: '#d9a436',
    borderWidth: 1.5,
    borderColor: '#fff0b8'
  },
  ruleBarWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 14,
    alignItems: 'center',
    gap: 5,
  },
  mediaPermBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(5, 20, 18, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.34)',
  },
  mediaPermBtnOn: {
    backgroundColor: 'rgba(6, 78, 59, 0.9)',
    borderColor: 'rgba(52, 211, 153, 0.65)',
  },
  mediaPermBox: {
    width: 14,
    height: 14,
    borderRadius: 3.5,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  mediaPermBoxChecked: {
    backgroundColor: '#10b981',
    borderColor: '#a7f3d0',
  },
  mediaPermCheck: {
    color: '#032016',
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 11,
  },
  mediaPermText: {
    color: '#e2e8f0',
    fontSize: 9.8,
    fontWeight: '800',
  },
  mediaPermTextOn: {
    color: '#d1fae5',
  },
  ruleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(6, 26, 22, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.55)',
  },
  ruleBadgeText: {
    color: '#f6df9d',
    fontSize: 11,
    fontWeight: '800',
  },
  ruleOfficialBox: {
    alignItems: 'center',
    gap: 4,
  },
  ruleVoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 20, 18, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(229, 195, 118, 0.42)',
  },
  ruleVoteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)',
  },
  ruleVoteBtnActive: {
    backgroundColor: '#d4a337',
    borderColor: '#fff0b8',
  },
  ruleVoteBtnLocked: {
    backgroundColor: '#10b981',
    borderColor: '#a7f3d0',
  },
  ruleVoteBtnDisabled: {
    opacity: 0.48,
  },
  ruleVoteText: {
    color: '#e5eef5',
    fontSize: 10.5,
    fontWeight: '800',
  },
  ruleVoteTextActive: {
    color: '#1b1102',
  },
  ruleHintInline: {
    color: '#c9d7e4',
    fontSize: 9.5,
    fontWeight: '700',
    marginLeft: 2,
  },
  ruleNoticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(120, 53, 15, 0.94)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#fbbf24',
    maxWidth: '94%',
  },
  ruleNoticeText: {
    color: '#fef3c7',
    fontSize: 10,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  ruleLeaveBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#b91c1c',
  },
  ruleLeaveBtnText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '800',
  },
  ruleTieText: {
    color: '#fde68a',
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: 'rgba(15, 32, 48, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.5)',
  },
  centerCheck: {
    color: '#fffdf0',
    fontWeight: '900',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  centerGo: {
    fontWeight: '800',
    color: '#fff6d1',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  centerSec: {
    fontWeight: '800',
    color: '#e8fff5',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  waitCnt: {
    fontWeight: '800',
    color: '#f6df9d',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  waitSub: {
    fontWeight: '700',
    color: '#d6f5ec'
  },
  potLbl: {
    fontWeight: '800',
    color: '#362004'
  },
  potVal: {
    fontWeight: '900',
    color: '#1f1102'
  },
  /* Seats */
  seatAvHole: {
    position: 'absolute',
    backgroundColor: '#c9a66b',
    borderWidth: 1.5,
    borderColor: '#eddcae',
    overflow: 'hidden'
  },
  seatReadyGlow: {
    borderColor: '#4ade80',
    shadowColor: '#4ade80',
    shadowOffset: {
      width: 0,
      height: 0
    },
    shadowOpacity: 0.85,
    shadowRadius: 10
  },
  lvBadgeText: {
    position: 'absolute',
    fontWeight: '800',
    color: '#fff6dc',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  // Dark coin behind the level digit so it stays readable inside the gold ring.
  lvCoinBackdrop: {
    position: 'absolute',
    backgroundColor: 'rgba(4, 20, 14, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255, 226, 150, 0.7)'
  },
  plateTextOverlay: {
    position: 'absolute',
    left: '12%',
    right: '12%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  seatNameText: {
    fontWeight: '800',
    color: '#fff6e2',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  kickPill: {
    position: 'absolute',
    top: -6,
    right: -4,
    zIndex: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(190, 18, 60, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(253, 164, 175, 0.7)'
  },
  kickPillText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800'
  },
  waitPill: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(11, 34, 42, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(214, 175, 105, 0.45)',
    zIndex: 3
  },
  waitPillText: {
    color: '#f6df9d',
    fontWeight: '700',
    textAlign: 'center'
  },
  /* Searching Empty Seat */
  searchCircle: {
    backgroundColor: 'rgba(10, 44, 35, 0.92)',
    borderWidth: 2,
    borderColor: 'rgba(224, 192, 108, 0.65)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  plusBtn: {
    width: '100%',
    height: '100%',
    borderRadius: 64,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212, 175, 55, 0.2)'
  },
  plusIconText: {
    color: '#ffe8ad',
    fontWeight: '900',
    lineHeight: 34
  },
  waitBadgeBtn: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyPlateText: {
    fontWeight: '700',
    color: '#e4eef9',
    textAlign: 'center'
  },
  /* Chat Toggle Pill & Event Log Box */
  chatToggleBtn: {
    position: 'absolute',
    zIndex: 15,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: 'rgba(10, 38, 32, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(243, 210, 116, 0.65)'
  },
  chatToggleText: {
    color: '#faebd2',
    fontWeight: '800'
  },
  chatBadge: {
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: '#ff4d4f',
    alignItems: 'center',
    justifyContent: 'center'
  },
  // Unread chat indicator: a dot instead of a numeric counter.
  chatDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#ff4d4f'
  },
  chatBadgeText: {
    color: '#ffffff',
    fontWeight: '900'
  },
  logBox: {
    position: 'absolute',
    zIndex: 9,
    borderWidth: 1,
    borderColor: 'rgba(214, 175, 105, 0.38)',
    backgroundColor: 'rgba(5, 22, 24, 0.56)',
    overflow: 'hidden'
  },
  logItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(3, 15, 16, 0.38)'
  },
  logItemReady: {
    backgroundColor: 'rgba(16, 86, 62, 0.38)'
  },
  logItemKick: {
    backgroundColor: 'rgba(110, 28, 24, 0.42)'
  },
  logBody: {
    flex: 1,
    color: '#e6f3ef',
    textAlign: 'right',
    lineHeight: 18
  },
  logSender: {
    color: '#f6d580',
    fontWeight: '800'
  },
  logTime: {
    color: 'rgba(199, 217, 234, 0.65)'
  },
  /* Quick Emote Popover */
  emotePop: {
    position: 'absolute',
    zIndex: 55,
    backgroundColor: 'rgba(5, 22, 24, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(233, 196, 137, 0.52)'
  },
  emoteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    maxWidth: 260,
    justifyContent: 'flex-end'
  },
  emoteBtn: {
    borderWidth: 1,
    borderColor: 'rgba(214, 175, 105, 0.32)',
    backgroundColor: 'rgba(16, 64, 54, 0.72)'
  },
  emoteBtnText: {
    color: '#f6ecd2',
    fontWeight: '700'
  },
  /* Bottom mz-bar.png Tray */
  chatTray: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 50
  },
  ctInput: {
    position: 'absolute',
    left: '4.63%',
    width: '53.79%',
    top: '16%',
    height: '68%',
    backgroundColor: 'transparent',
    textAlign: 'right',
    color: '#eae4d0'
  },
  ctBtn: {
    position: 'absolute',
    top: '19.5%',
    height: '61%',
    width: '7.562%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  ctSlash: {
    width: '92%',
    height: 2.5,
    backgroundColor: '#ff5b4a',
    borderRadius: 2,
    transform: [{
      rotate: '-45deg'
    }]
  },
  /* Toast */
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 80
  },
  toastCard: {
    borderRadius: 12,
    backgroundColor: 'rgba(13, 32, 53, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.65)',
    paddingHorizontal: 14,
    paddingVertical: 8
  },
  toastText: {
    color: '#ffe6ac',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center'
  },
  /* Invite Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 6, 12, 0.78)',
    justifyContent: 'center',
    padding: 16
  },
  modalScrollCenter: {
    flexGrow: 1,
    justifyContent: 'center'
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    backgroundColor: '#07241d',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    padding: 16,
    gap: 10
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  modalCloseBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#08241d',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalCloseX: {
    color: '#d9c79b',
    fontSize: 13,
    fontWeight: '900'
  },
  modalTitle: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#f5d87d',
    textAlign: 'right'
  },
  lookupRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center'
  },
  lookupBtn: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: '#2dd4bf',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12
  },
  lookupBtnText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '800'
  },
  lookupInput: {
    flex: 1,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: '#ffffff',
    fontSize: 12,
    textAlign: 'center'
  },
  policyNoteBox: {
    borderRadius: 10,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  policyNoteText: {
    fontSize: 10,
    color: 'rgba(245, 216, 125, 0.9)',
    textAlign: 'right'
  },
  friendsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  friendsLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7ef3cf'
  },
  friendsCount: {
    fontSize: 10,
    color: '#a9c2dc'
  },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 12,
    backgroundColor: '#051f19',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
    padding: 8
  },
  inviteGoldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  inviteGoldText: {
    color: '#211404',
    fontSize: 10.5,
    fontWeight: '800'
  },
  inviteInfo: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end'
  },
  inviteName: {
    fontSize: 11,
    fontWeight: '800',
    color: '#fdf4e2',
    textAlign: 'right'
  },
  inviteSub: {
    fontSize: 10,
    color: '#a9c2dc',
    textAlign: 'right'
  },
  privacyFootnote: {
    fontSize: 10,
    color: 'rgba(169, 194, 220, 0.8)',
    textAlign: 'right',
    lineHeight: 16
  }
});
