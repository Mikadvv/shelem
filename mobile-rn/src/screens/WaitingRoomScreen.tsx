import { useI18n } from "../i18n";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { fetchFriendsPresence, fetchRoom, getLatestServerPingAt, getLatestServerPingMs, inviteToRoom, kickFromRoom, leaveRoom, lookupUsers, moveRoomSeat, sendRoomChat, setRoomMediaPermission, setRoomReady, setRoomRule, startLiveMatch, voteRoomRule } from '../api/client';
import { subscribeRealtimeUpdate } from '../api/realtimeUpdate';
import { APP_CONFIG } from '../config/env';
import { ShelemNative, type ShareTarget } from '../native/ShelemNative';
import type { PublicPlayerInspectPayload } from '../components/ExtraModals';
import { SeatPingBadge } from '../components/SeatPingBadge';
import { VoiceLevelRing } from '../components/VoiceLevelRing';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { useLiveSeatMedia, SeatMediaSlot } from '../media/LiveMediaBridge';
import { formatCoins, formatUsdt } from '../theme';
import type { FriendItem, GameType, RoomView, RuleVoteChoice, TableTier, UserAccount } from '../types';
const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const READY_TIMEOUT_SECONDS = 60;
const OPPONENT_SLOTS = [{
  relIdx: 1,
  defaultName: 'حریف ۱',
  avatar: '/assets/av-1.webp',
  angleDeg: 0
}, {
  relIdx: 2,
  defaultName: 'یار شما',
  avatar: '/assets/av-2.webp',
  angleDeg: -90
}, {
  relIdx: 3,
  defaultName: 'حریف ۲',
  avatar: '/assets/av-3.webp',
  angleDeg: 180
}];
const WR_TABLE_RATIO = 712 / 720; // exact aspect ratio of trimmed wr-table.png
const WR_TABLE_FELT_CX = 0.4993; // measured horizontal felt center inside wr-table.png
const WR_TABLE_FELT_CY = 0.4792; // measured vertical felt center inside wr-table.png (accounts for 3D bottom rim)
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

/**
 * Single-line text that stays clipped to its box when short, and smoothly
 * scrolls horizontally (right -> left, RTL friendly) when it does not fit so
 * the whole string can be read.
 */
function MarqueeText({
  text,
  containerStyle,
  textStyle
}: {
  text: string;
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const [boxW, setBoxW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const shift = useRef(new Animated.Value(0)).current;
  const overflow = boxW > 0 && contentW > boxW + 1;
  const dist = Math.max(0, contentW - boxW);
  useEffect(() => {
    if (!overflow) {
      shift.stopAnimation();
      shift.setValue(0);
      return;
    }
    const anim = Animated.loop(Animated.sequence([
      Animated.delay(650),
      Animated.timing(shift, {
        toValue: dist,
        duration: Math.max(2000, dist * 42),
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER
      }),
      Animated.delay(700),
      Animated.timing(shift, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER
      })
    ]));
    anim.start();
    return () => {
      anim.stop();
    };
  }, [overflow, dist, shift]);
  return (
    <View style={[styles.marqueeBox, containerStyle]} onLayout={e => setBoxW(e.nativeEvent.layout.width)}>
      <Animated.View style={{ transform: [{ translateX: shift }] }}>
        <Text numberOfLines={1} style={textStyle} onLayout={e => setContentW(e.nativeEvent.layout.width)}>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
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
  const { lang, formatDigits, t } = useI18n();
  const quickWaitingPhrases = [t('kwr_qp_1'), t('kwr_qp_2'), t('kwr_qp_3'), t('kwr_qp_4')];
  const win = useWindowDimensions();
  const [boxSize, setBoxSize] = useState({
    w: 0,
    h: 0
  });
  const rawW = boxSize.w > 40 ? boxSize.w : win.width > 40 ? win.width : 390;
  const W = Math.min(rawW, 480);
  const H = boxSize.h > 80 ? boxSize.h : win.height > 80 ? win.height : 844;
  const frameLeft = Math.max(0, (rawW - W) / 2);
  const onRoomUpdatedRef = useRef(onRoomUpdated);
  const onMatchStartedRef = useRef(onMatchStarted);
  const onLeaveRef = useRef(onLeave);
  onRoomUpdatedRef.current = onRoomUpdated;
  onMatchStartedRef.current = onMatchStarted;
  onLeaveRef.current = onLeave;
  const enteredGameRef = useRef(false);
  const spinAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const potPopAnim = useRef(new Animated.Value(1)).current;
  const coinFlyAnim = useRef(new Animated.Value(0)).current;
  const rulePulseAnim = useRef(new Animated.Value(1)).current;
  const [chatText, setChatText] = useState('');
  const [chatOpen, setChatOpen] = useState(true);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [mediaPermBusy, setMediaPermBusy] = useState(false);
  const mediaAllowed = true;
  const [myPingMs, setMyPingMs] = useState<number | null>(() => getLatestServerPingMs());
  const [pingAt, setPingAt] = useState<number>(() => getLatestServerPingAt());
  useEffect(() => {
    const id = setInterval(() => {
      setMyPingMs(getLatestServerPingMs());
      setPingAt(getLatestServerPingAt());
    }, 500);
    return () => clearInterval(id);
  }, []);
  const pingDisconnected = !pingAt || Date.now() - pingAt > 5000;
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  // Keyboard (chat): keep the page fixed; only the chat box + tray slide above the keyboard.
  const [kbHeight, setKbHeight] = useState(0);
  const kbAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', e => {
      const h = e && e.endCoordinates ? e.endCoordinates.height : 0;
      setKbHeight(Math.max(0, Math.round(h || 0)));
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKbHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  useEffect(() => {
    Animated.timing(kbAnim, {
      toValue: kbHeight > 0 ? 1 : 0,
      duration: 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER
    }).start();
  }, [kbHeight, kbAnim]);
  // Room-link sharing (friends + installed messengers)
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTargets, setShareTargets] = useState<ShareTarget[]>([]);
  const {
    localDisplayStream,
    remotePeerByUserId,
    audioLevels,
    localAudioLevel,
    requestMedia
  } = useLiveSeatMedia({
    userId: user.userId,
    roomId: room.id,
    rtcEnabled: true,
    camOn,
    micOn,
    displayName: user.displayName,
    activeSkin: user.activeSkin || 'none',
    autoRequest: false,
    handoffOnMatchStartRef: enteredGameRef
  });
  const [readyCountdown, setReadyCountdown] = useState(READY_TIMEOUT_SECONDS);
  const [allFourReady, setAllFourReady] = useState(false);
  const [coinsFlying, setCoinsFlying] = useState(false);
  // Host-only seat long-press menu: { seat, name } of the pressed avatar; null = closed.
  const [seatMenu, setSeatMenu] = useState<{
    seat: number;
    name: string;
  } | null>(null);
  const [seatMenuStep, setSeatMenuStep] = useState<'actions' | 'move'>('actions');
  const [seatActionBusy, setSeatActionBusy] = useState(false);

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
  const chatScrollRef = useRef<{ scrollToEnd?: (opts?: { animated?: boolean }) => void } | null>(null);
  const scrollChatToBottom = (animated = true) => {
    chatScrollRef.current?.scrollToEnd?.({ animated });
  };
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
    const exitRoom = (message: string) => {
      cancelled = true;
      showToast(message);
      onLeaveRef.current();
    };
    const poll = async () => {
      try {
        const res = await fetchRoom(room.id);
        if (cancelled) return;
        const stillSeated = res.room.seats.some(s => s.userId === user.userId);
        if (!stillSeated && res.room.status !== 'playing') {
          // Removed from the room (ready-timeout kick / host removal) — close the waiting screen.
          exitRoom('از این اتاق خارج شدید.');
          return;
        }
        onRoomUpdatedRef.current(res.room);
        if (res.room.status === 'playing' && !enteredGameRef.current) {
          enteredGameRef.current = true;
          onMatchStartedRef.current(res.room.id);
        }
      } catch (err) {
        if (cancelled) return;
        const status = (err as { status?: number } | null)?.status;
        if (status === 404 || status === 403) {
          // The room was closed/deleted on the server — don't keep a ghost room open.
          exitRoom(status === 404 ? 'این اتاق بسته شد.' : 'دسترسی به این اتاق برای شما مجاز نیست.');
        }
        // other errors are transient network hiccups
      }
    };
    // Realtime push: refresh the instant the room state changes (slow poll as a fallback).
    const unsubRealtime = subscribeRealtimeUpdate('table', room.id, () => {
      if (!cancelled) void poll();
    });
    const timer = setInterval(() => void poll(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      unsubRealtime();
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

  // Always auto-scroll chat to latest message when opened or new logs arrive
  const visibleLogCount = (room.messages && room.messages.length > 0 ? room.messages.length : localLogs.length) + 1;
  useEffect(() => {
    if (!chatOpen) return;
    const timer = setTimeout(() => scrollChatToBottom(true), 45);
    return () => clearTimeout(timer);
  }, [chatOpen, visibleLogCount]);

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

  // Ready-check countdown: the server arms room.readyDeadline (60s) once all 4 seats are
  // filled; whoever still hasn't pressed ready is removed from the room at zero.
  useEffect(() => {
    if (!isFourJoined || allFourReady) return;
    const tick = () => {
      const remain = room.readyDeadline ? Math.max(0, Math.ceil((room.readyDeadline - Date.now()) / 1000)) : READY_TIMEOUT_SECONDS;
      setReadyCountdown(prev => prev === remain ? prev : remain);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [isFourJoined, allFourReady, room.readyDeadline]);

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
  const triggerRuleSelectAttention = () => {
    showToast(t('kwr_select_mode_first'));
    rulePulseAnim.setValue(1);
    Animated.sequence([
      Animated.timing(rulePulseAnim, {
        toValue: 1.06,
        duration: 140,
        easing: Easing.out(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(rulePulseAnim, {
        toValue: 1,
        duration: 180,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  };
  const handleToggleReady = async () => {
    if (allFourReady) return;
    if (!myReady && mustSelectRuleFirst) {
      triggerRuleSelectAttention();
      return;
    }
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
      showToast(err instanceof Error ? err.message : t('kwr_err_rule'));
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
      showToast(err instanceof Error ? err.message : t('kwr_err_vote'));
    } finally {
      setRuleBusy(false);
    }
  };
  const handleToggleMediaPermission = async () => {
    if (mediaPermBusy) return;
    const currentVote = Boolean(room.mediaVotes?.[user.userId]);
    setMediaPermBusy(true);
    try {
      const res = await setRoomMediaPermission(room.id, !currentVote);
      onRoomUpdated(res.room);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('kwr_err_media'));
    } finally {
      setMediaPermBusy(false);
    }
  };
  const handleHostKick = async (serverSeatIdx: number, name: string) => {
    if (allFourReady || seatActionBusy) return;
    setSeatActionBusy(true);
    try {
      const res = await kickFromRoom(room.id, serverSeatIdx);
      onRoomUpdated(res.room);
      setSeatMenu(null);
      setSeatMenuStep('actions');
      showToast(t("k1owo9sl", {
        a0: name
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("k1u2ma9a"));
    } finally {
      setSeatActionBusy(false);
    }
  };
  const handleMoveSeat = async (fromSeat: number, toSeat: number) => {
    if (allFourReady || seatActionBusy || fromSeat === toSeat) return;
    setSeatActionBusy(true);
    try {
      const res = await moveRoomSeat(room.id, fromSeat, toSeat);
      onRoomUpdated(res.room);
      setSeatMenu(null);
      setSeatMenuStep('actions');
      showToast('جای بازیکن عوض شد.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'جابجایی بازیکن ناموفق بود.');
    } finally {
      setSeatActionBusy(false);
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
    } catch (err) {
      // Surface the real server reason (e.g. room closed / seat lost) instead of a generic toast.
      showToast(err instanceof Error && err.message ? err.message : t("k131vi63"));
    }
  };
  const handleCopyInviteCode = () => {
    void ShelemNative.setClipboard(room.inviteCode);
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
  const roomLink = `${APP_CONFIG.WEB_APP_URL}/?join=${encodeURIComponent(room.inviteCode)}`;
  const shareMessage = `بیا شلم بازی کنیم! 🃏\nکد اتاق: ${room.inviteCode}\n${roomLink}`;
  const openShareSheet = () => {
    setShareOpen(true);
    void ShelemNative.getShareTargets().then(list => setShareTargets(list)).catch(() => {});
  };
  const shareRoomTo = async (packageName?: string | null) => {
    const ok = await ShelemNative.shareText({
      packageName: packageName || null,
      title: t('kwr_share_title'),
      text: shareMessage
    });
    if (!ok) showToast('اشتراک‌گذاری ممکن نشد.');
  };
  const copyRoomLink = async () => {
    const ok = await ShelemNative.setClipboard(shareMessage);
    showToast(ok ? t('kwr_share_copied') : 'کپی لینک ممکن نشد.');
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

  const roomGameType: GameType =
    room.gameType || tier?.gameType || (room.tierId?.startsWith('hokm_') ? 'hokm' : 'shelem');
  const isCustomRoom = Boolean(
    room.isCustom || room.isPrivate || tier?.isCustom || room.tierId?.startsWith('tbl_')
  );
  // Custom/private tables are created by the host; official tables are server-managed and
  // must not expose kick / seat-move controls to anyone.
  const canManageSeats = isRoomHost && isCustomRoom;
  const activeJokerMode = Boolean(room.jokerMode ?? tier?.jokerMode ?? true);
  const voteCounts = room.ruleVoteCounts || { joker: 0, classic: 0 };
  const myRuleVote: RuleVoteChoice | null = room.ruleVotes?.[user.userId] || null;
  const lockedRule = room.ruleLockedByMajority || null;
  const isMajorityConflict =
    Boolean(lockedRule) && (myRuleVote ? myRuleVote !== lockedRule : true);
  const isVoteTie = voteCounts.joker === 2 && voteCounts.classic === 2;
  const mustSelectRuleFirst = roomGameType === 'shelem' && !isCustomRoom && !myRuleVote;
  const mediaConsentCount = room.mediaConsentCount ?? 0;
  const mediaRequiredCount = room.mediaRequiredCount ?? 3;
  const myMediaVote = Boolean(room.mediaVotes?.[user.userId]);
  const mediaLockDisabled = false;

  // Always show a clear localized guide as the first message in chat
  const guideText =
    roomGameType === 'hokm'
      ? t('kwr_guide_hokm')
      : isCustomRoom
        ? t('kwr_guide_shelem_custom')
        : t('kwr_guide_shelem_official');
  const baseLogs: LocalLogEntry[] =
    room.messages && room.messages.length > 0
      ? room.messages.map(m => ({
          id: m.id,
          kind: m.kind,
          sender: m.sender,
          text: m.text,
          time: m.time
        }))
      : localLogs;
  const logs: LocalLogEntry[] = [
    {
      id: 'sys_guide_rules',
      kind: 'rule',
      text: guideText,
      time: ''
    },
    ...baseLogs
  ];

  // Derived tier/room info matching web header lines 853-882
  const currency = tier?.currency || room.currency || 'COINS';
  const entryFee = tier?.entryFee ?? (currency === 'USDT' ? room.entryUsdt : room.entryCoins);
  const targetScore = tier?.targetScore ?? room.targetScore ?? 500;
  const titleShort = (tier?.title || room.title || t("krctidx")).split('-')[0].trim();
  const subShort = tier?.subtitle?.split('·')[0].trim() || (room.isPrivate ? t("k1ei8xmc") : t("kjd7gu0"));
  const antiCheatActive = Boolean(tier?.antiCheat ?? room.antiCheat);
  const totalPot = entryFee * 4;
  const totalPotLabel = entryFee <= 0 ? t("k1tkaix1") : currency === 'USDT' ? `${formatDigits(formatUsdt(totalPot))} توکر` : formatDigits(formatCoins(totalPot));
  const headerStatusTitle = allFourReady
    ? t("kss7ng3")
    : isFourJoined
      ? `${t("kp7jzb1")} · ${formatDigits(readyCountdown)}s`
      : t("k19am6ex");
  const headerSubText = `${t("k9j8n7f")} ${
    currency === 'USDT'
      ? `${formatDigits(entryFee.toFixed(2))} توکر`
      : t("k199eqa9", { a0: formatDigits(entryFee) })
  }${
    roomGameType === 'hokm'
      ? t('kwr_hokm_sub_rounds')
      : `${t("k1wmxwjh")}${formatDigits(targetScore)}`
  }${antiCheatActive ? t("khrthf0") : ''} · ${formatDigits(readyCount)}/${formatDigits(4)}${t("kcivj5s")}`;

  // Responsive Geometry — bigger table (90% max width), compact [Joker]-[RoundedSquareCam]-[Classic] bar + meter, taller chat under profile pill
  const hdrH = Math.round(W * (196 / 864));
  const trayH = Math.round(W * 0.1265);
  const ruleBarTop = hdrH + 3;
  const barInnerW = W - 20;
  const togBtnW = Math.min(Math.round(W * 0.335), Math.floor((barInnerW - 56) / 2));
  const togBtnH = Math.max(32, Math.round(togBtnW * (77 / 286)));
  const camMedSize = togBtnH;
  const camCornerRadius = Math.round(camMedSize * 0.25);
  const hasVoteMeter = roomGameType === 'shelem' && !isCustomRoom;
  const ruleBarH = togBtnH + (hasVoteMeter ? 14 : 2);
  const tableBandTop = ruleBarTop + ruleBarH + 3;

  const logBottom = Math.round(trayH + 5);
  const minLogH = Math.max(98, Math.round(H * 0.192));
  const toggleBtnH = Math.max(22, Math.round(W * 0.06));
  const maxContentBottom = H - logBottom - minLogH - toggleBtnH - 6;
  const availTableBandH = Math.max(185, maxContentBottom - tableBandTop);

  // Seat dimensions scaled gently from W and clamped when vertical space is tight
  const seatScale = Math.min(1, availTableBandH / (W * 0.92));
  const seatBoxW = Math.round(W * 0.228 * Math.max(0.75, seatScale));
  const seatBoxH = Math.round(seatBoxW * 1.02);
  const seatRingSize = Math.round(seatBoxW * 0.9);
  const searchCircleSize = Math.round(seatBoxW * 0.68);
  const plateW = Math.round(seatBoxW * 1.02);
  const plateH = Math.round(plateW * (91 / 356));
  const meBoxW = Math.round(seatBoxW * 1.04);
  const meBoxH = Math.round(meBoxW * 1.04);
  const meRingSize = Math.round(meBoxW * 0.92);
  const mePillExtra = Math.round(W * 0.048);

  // Larger round table (up to 90% of W) pushed higher inside tableBandTop
  const maxTableWByWidth = W * 0.90;
  const maxTableHByBand = Math.max(156, availTableBandH - seatBoxH * 0.28 - meBoxH * 0.46);
  const tableH = Math.round(Math.min(maxTableHByBand, maxTableWByWidth / WR_TABLE_RATIO));
  const tableW = Math.round(tableH * WR_TABLE_RATIO);
  const topPad = Math.max(
    seatBoxH * 0.34,
    Math.round((availTableBandH - tableH - seatBoxH * 0.34 - meBoxH * 0.46) * 0.26 + seatBoxH * 0.34)
  );
  const tableLeft = Math.round(frameLeft + (W - tableW) / 2);
  const tableTop = Math.round(tableBandTop + topPad);

  // True green felt center in screen coordinates (accounts for subtle 3D bottom wooden edge)
  const feltCenterX = Math.round(tableLeft + tableW * WR_TABLE_FELT_CX);
  const feltCenterY = Math.round(tableTop + tableH * WR_TABLE_FELT_CY);

  // Seat center coordinates anchored strictly to the golden/wooden rim of wr-table.png
  const getSeatCenter = (relIdx: number): { x: number; y: number } => {
    const padX = seatBoxW * 0.54;
    if (relIdx === 1) {
      return {
        x: Math.min(frameLeft + W - padX, feltCenterX + tableW * 0.445),
        y: feltCenterY
      };
    }
    if (relIdx === 3) {
      return {
        x: Math.max(frameLeft + padX, feltCenterX - tableW * 0.445),
        y: feltCenterY
      };
    }
    if (relIdx === 2) {
      return {
        x: feltCenterX,
        y: Math.max(tableBandTop + seatBoxH * 0.42, tableTop + tableH * 0.07)
      };
    }
    return {
      x: feltCenterX,
      y: Math.min(maxContentBottom - (meBoxH + mePillExtra) / 2, tableTop + tableH * 0.91)
    };
  };
  const mySeatCenter = getSeatCenter(0);
  const mySeatBottom = Math.round(mySeatCenter.y + (meBoxH + mePillExtra) / 2);
  const toggleTop = Math.round(mySeatBottom - 6);
  const logTop = Math.round(mySeatBottom + 10);

  const compassSize = Math.round(tableW * 0.56);
  const compassH = Math.round(compassSize * (362 / 365));
  const centerBtnW = Math.round(allFourReady ? tableW * 0.30 : tableW * 0.24);
  const centerBtnH = Math.round(centerBtnW * (133 / 130));
  // Explicit pixel square radii so Poco/MIUI HyperOS never renders circular pot/ring as a square.
  const centerDiscSize = Math.round(Math.min(centerBtnW, centerBtnH) * 0.72);
  const centerRingSize = Math.round(Math.max(centerBtnW, centerBtnH) + 4);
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
      {/* Waiting Room Background (wr-bg.jpg) — fit the whole image width to the screen, no side crop */}
      <Image source={{
        uri: uiAsset('/ui-m/wr-bg.webp'),
        cache: 'force-cache'
      }} style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: '100%',
        aspectRatio: 756 / 1344
      }} resizeMode="cover" />

      {/* Top Layered Header (.m-tophdr: 864x196) */}
      <View style={[styles.topHdr, {
        left: frameLeft,
        width: W,
        height: hdrH
      }]}>
        <Image source={{
        uri: uiAsset('/ui-m/m2-header.webp'),
        cache: 'force-cache'
      }} style={styles.full} resizeMode="stretch" />

        {/* .m-hdr-tier (left 1.6%, top 4%, width 29%, height 56%) */}
        <View style={[styles.hdrTier, {
        gap: W * 0.012
      }]} pointerEvents="none">
          <Image source={{
          uri: uiAsset('/ui-m/m-badge.webp'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.088,
          height: W * 0.088 * (118 / 112)
        }} resizeMode="contain" />
          <View style={[styles.hdrTierTx, {
          gap: W * 0.004
        }]}>
            <MarqueeText
              text={titleShort}
              containerStyle={styles.hdrTierTextWrap}
              textStyle={[styles.hdrTierTitle, { fontSize: W * 0.025 }]}
            />
            <MarqueeText
              text={subShort}
              containerStyle={styles.hdrTierTextWrap}
              textStyle={[styles.hdrTierSub, { fontSize: W * 0.021 }]}
            />
          </View>
        </View>

        {/* .m-hdr-status (left 36.5%, top 4%, width 49%, height 56%) */}
        <View style={[styles.hdrStatus, {
        gap: W * 0.012
      }]} pointerEvents="none">
          <MarqueeText
            text={headerStatusTitle}
            containerStyle={styles.hdrStatusTextWrap}
            textStyle={[styles.hdrStatusTitle, { fontSize: W * 0.032 }]}
          />
          {!allFourReady && <Animated.View style={{
          width: W * 0.058,
          height: W * 0.058,
          flexShrink: 0,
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
          <MarqueeText
            text={headerSubText}
            containerStyle={styles.hdrSubTextWrap}
            textStyle={[styles.hdrSubText, { fontSize: W * 0.024 }]}
          />
        </View>

        {/* .m-back (left 88.2%, top 11%, width 9.8%, aspectRatio 84/80) */}
        <TouchableOpacity onPress={() => void handleCancel()} activeOpacity={0.85} style={[styles.hdrBackBtn, {
        width: W * 0.098,
        height: W * 0.098 * (80 / 84)
      }]} accessibilityLabel={t("kzh52vs")}>
          <Image source={{
          uri: uiAsset('/ui-m/m-back.webp'),
          cache: 'force-cache'
        }} style={styles.full} resizeMode="contain" />
        </TouchableOpacity>
      </View>

      {/* Aspect-locked Round Table Layer (wr-table.png) — preserves exact circular shape on all devices */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: tableLeft,
          top: tableTop,
          width: tableW,
          height: tableH,
          zIndex: 2
        }}
      >
        <Image source={{
          uri: uiAsset('/ui-m/wr-table.webp'),
          cache: 'force-cache'
        }} style={styles.full} resizeMode="contain" />
      </View>

        {/* Optional Live Cam Status Pill matching Web .m-cam-pill */}
        {tier?.requiresCameraMic && <View style={[styles.camPill, { left: frameLeft + 10, top: tableBandTop + 4 }]}>
            <Text style={[styles.camPillText, {
          fontSize: W * 0.019
        }]}>
              {camOn && micOn ? t("k31nxqx") : t("k1147miq")}
            </Text>
          </View>}

        {/* Rule + Camera Bar: Hokm badge + camera square, or Shelem [With Joker] - [Camera Square] - [Classic] */}
        {(() => {
          const seatVoteByDot = [
            Boolean(getDisplaySeat(2)?.userId && getDisplaySeat(2)?.mediaVote), // Top dot -> Partner
            Boolean(getDisplaySeat(1)?.userId && getDisplaySeat(1)?.mediaVote), // Right dot -> Right Opponent
            Boolean(myMediaVote || (getDisplaySeat(0)?.userId && getDisplaySeat(0)?.mediaVote)), // Bottom dot -> Me
            Boolean(getDisplaySeat(3)?.userId && getDisplaySeat(3)?.mediaVote), // Left dot -> Left Opponent
          ];
          const liveUnlocked = mediaConsentCount >= mediaRequiredCount;
          const dotSize = Math.max(5.5, Math.round(camMedSize * 0.165));
          const dotEdge = -dotSize / 2 + 1;
          const dotMid = (camMedSize - dotSize) / 2;
          const dotPositions = [
            { left: dotMid, top: dotEdge },    // top side -> Partner (relIdx 2)
            { right: dotEdge, top: dotMid },   // right side -> Right Opponent (relIdx 1)
            { left: dotMid, bottom: dotEdge }, // bottom side -> Me (relIdx 0)
            { left: dotEdge, top: dotMid },    // left side -> Left Opponent (relIdx 3)
          ];

          const renderCamSquareBtn = () => (
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={mediaPermBusy || mediaLockDisabled}
              onPress={() => void handleToggleMediaPermission()}
              accessibilityLabel={t('kwr_cam_toggle_a11y')}
              style={[
                styles.camMedallionBtn,
                {
                  width: camMedSize,
                  height: camMedSize,
                  borderRadius: camCornerRadius,
                },
                (myMediaVote || liveUnlocked) && styles.camMedallionBtnOn,
                mediaLockDisabled && styles.ruleVoteBtnDisabled,
              ]}>
              <View style={styles.camIconWrap} pointerEvents="none">
                <View style={styles.camTopBump} />
                <View style={styles.camBody}>
                  <View style={[styles.camLensOuter, (myMediaVote || liveUnlocked) && styles.camLensOuterOn]}>
                    <View style={styles.camLensInner} />
                  </View>
                </View>
                {!myMediaVote && !liveUnlocked && <View style={styles.camSlash} />}
              </View>
              {/* 4 indicator dots on the 4 sides — aligned with table seat positions (top=partner, right, bottom=me, left) */}
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: -2,
                  top: -2,
                  width: camMedSize,
                  height: camMedSize,
                }}
              >
                {dotPositions.map((pos, idx) => {
                  const lit = seatVoteByDot[idx];
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.camSideDot,
                        {
                          width: dotSize,
                          height: dotSize,
                          borderRadius: dotSize / 2,
                        },
                        pos,
                        lit && styles.camSideDotLit,
                      ]}
                    />
                  );
                })}
              </View>
            </TouchableOpacity>
          );

          return (
            <View style={[styles.ruleBarWrap, { top: ruleBarTop, left: frameLeft + 10, right: frameLeft + 10 }]} pointerEvents="box-none">
              {roomGameType === 'hokm' ? (
                <View style={styles.hokmBarRow}>
                  <View style={[styles.ruleBadge, { height: camMedSize, justifyContent: 'center' }]}>
                    <Text style={styles.ruleBadgeText}>{t('kwr_hokm_badge')}</Text>
                  </View>
                  {renderCamSquareBtn()}
                </View>
              ) : (() => {
                const jokerSelected = isCustomRoom
                  ? activeJokerMode
                  : myRuleVote === 'joker' || lockedRule === 'joker';
                const classicSelected = isCustomRoom
                  ? !activeJokerMode
                  : myRuleVote === 'classic' || lockedRule === 'classic';
                const jokerDisabled = isCustomRoom ? !isRoomHost || ruleBusy : ruleBusy || lockedRule === 'classic';
                const classicDisabled = isCustomRoom ? !isRoomHost || ruleBusy : ruleBusy || lockedRule === 'joker';
                const jokerFillPct = Math.min(100, Math.round((voteCounts.joker / 4) * 100));
                const classicFillPct = Math.min(100, Math.round((voteCounts.classic / 4) * 100));
                const btnFontSize = Math.max(9.8, Math.min(13, Math.round(togBtnW * 0.095)));

                return (
                  <View style={styles.ruleOfficialBox}>
                    <Animated.View
                      style={[
                        styles.shelemTogRow,
                        { transform: [{ scale: rulePulseAnim }] },
                        mustSelectRuleFirst && styles.shelemTogRowAttention,
                      ]}>
                      {/* Left: With Joker (s-btn-joker.png) + Vote Fill Meter below */}
                      <View style={[styles.togBtnCol, { width: togBtnW }]}>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          disabled={jokerDisabled}
                          onPress={() =>
                            void (isCustomRoom ? handleHostSetRule(true) : handleVoteRule('joker'))
                          }
                          style={[
                            styles.togArtBtn,
                            { width: togBtnW, height: togBtnH },
                            jokerDisabled && styles.togArtBtnDisabled,
                            !jokerSelected && !jokerDisabled && styles.togArtBtnIdle,
                          ]}>
                          <Image
                            source={{ uri: uiAsset('/ui-s/s-btn-joker.webp'), cache: 'force-cache' }}
                            style={styles.full}
                            resizeMode="stretch"
                          />
                          <View style={styles.togArtLabelJoker} pointerEvents="none">
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.togArtText,
                                { fontSize: btnFontSize },
                                jokerSelected ? styles.togArtTextOn : styles.togArtTextOff,
                              ]}>
                              {t('kwr_joker_btn')}
                            </Text>
                          </View>
                          {jokerSelected && (
                            <View
                              pointerEvents="none"
                              style={[
                                styles.togArtUnderlineJoker,
                                lockedRule === 'joker' && styles.togArtUnderlineLocked,
                              ]}
                            />
                          )}
                        </TouchableOpacity>
                        {!isCustomRoom && (
                          <View
                            style={[
                              styles.voteMeterRow,
                              { flexDirection: lang === 'en' ? 'row' : 'row-reverse' },
                            ]}
                          >
                            <View style={styles.voteMeterTrack}>
                              <View
                                style={[
                                  styles.voteMeterFillJoker,
                                  lockedRule === 'joker' && styles.voteMeterFillLocked,
                                  { width: `${jokerFillPct}%` },
                                ]}
                              />
                            </View>
                            <Text
                              style={[
                                styles.voteMeterNum,
                                voteCounts.joker > 0 && styles.voteMeterNumActive,
                              ]}
                            >
                              {formatDigits(voteCounts.joker)}
                            </Text>
                          </View>
                        )}
                      </View>

                      {/* Center: Rounded-Square Camera Toggle Button (top/bottom flush with side buttons) */}
                      {renderCamSquareBtn()}

                      {/* Right: Classic (s-btn-classic.png) + Vote Fill Meter below */}
                      <View style={[styles.togBtnCol, { width: togBtnW }]}>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          disabled={classicDisabled}
                          onPress={() =>
                            void (isCustomRoom ? handleHostSetRule(false) : handleVoteRule('classic'))
                          }
                          style={[
                            styles.togArtBtn,
                            { width: togBtnW, height: togBtnH },
                            classicDisabled && styles.togArtBtnDisabled,
                            !classicSelected && !classicDisabled && styles.togArtBtnIdle,
                          ]}>
                          <Image
                            source={{ uri: uiAsset('/ui-s/s-btn-classic.webp'), cache: 'force-cache' }}
                            style={styles.full}
                            resizeMode="stretch"
                          />
                          <View style={styles.togArtLabelClassic} pointerEvents="none">
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.togArtText,
                                { fontSize: btnFontSize },
                                classicSelected ? styles.togArtTextOn : styles.togArtTextOff,
                              ]}>
                              {t('kwr_classic_btn')}
                            </Text>
                          </View>
                          {classicSelected && (
                            <View
                              pointerEvents="none"
                              style={[
                                styles.togArtUnderlineClassic,
                                lockedRule === 'classic' && styles.togArtUnderlineLocked,
                              ]}
                            />
                          )}
                        </TouchableOpacity>
                        {!isCustomRoom && (
                          <View
                            style={[
                              styles.voteMeterRow,
                              { flexDirection: lang === 'en' ? 'row' : 'row-reverse' },
                            ]}
                          >
                            <View style={styles.voteMeterTrack}>
                              <View
                                style={[
                                  styles.voteMeterFillClassic,
                                  lockedRule === 'classic' && styles.voteMeterFillLocked,
                                  { width: `${classicFillPct}%` },
                                ]}
                              />
                            </View>
                            <Text
                              style={[
                                styles.voteMeterNum,
                                voteCounts.classic > 0 && styles.voteMeterNumClassicActive,
                              ]}
                            >
                              {formatDigits(voteCounts.classic)}
                            </Text>
                          </View>
                        )}
                      </View>
                    </Animated.View>

                    {isCustomRoom && !isRoomHost ? (
                      <Text style={styles.ruleHintInline}>{t('kwr_host_only')}</Text>
                    ) : isMajorityConflict && lockedRule ? (
                      <View style={styles.ruleNoticeRow}>
                        <TouchableOpacity onPress={() => void handleCancel()} style={styles.ruleLeaveBtn}>
                          <Text style={styles.ruleLeaveBtnText}>{t('kwr_leave_btn')}</Text>
                        </TouchableOpacity>
                        <Text style={styles.ruleNoticeText} numberOfLines={2}>
                          {t('kwr_majority_notice', {
                            a0: lockedRule === 'joker' ? t('kwr_joker_btn') : t('kwr_classic_btn')
                          })}
                        </Text>
                      </View>
                    ) : isVoteTie ? (
                      <Text style={styles.ruleTieText}>{t('kwr_tie_ace')}</Text>
                    ) : null}
                  </View>
                );
              })()}
            </View>
          );
        })()}

        {/* .m-compass at green felt center */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: feltCenterX - compassSize / 2,
            top: feltCenterY - compassH / 2,
            width: compassSize,
            height: compassH,
            opacity: 0.92,
            zIndex: 4
          }}
        >
          <Image source={{
            uri: uiAsset('/ui-m/m2-compass.webp'),
            cache: 'force-cache'
          }} style={styles.full} resizeMode="contain" />
        </View>

        {/* Flying Coins Layer (.m-fly-layer) */}
        {coinsFlying && <View style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 11
      }} pointerEvents="none">
            {[0, 1, 2, 3].map((relIdx) => [0, 1, 2].map(coinIdx => {
          const origin = getSeatCenter(relIdx);
          const startX = origin.x;
          const startY = origin.y;
          const endX = feltCenterX;
          const endY = feltCenterY;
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
          return <Animated.View key={`${relIdx}_${coinIdx}`} style={{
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

        {/* Center Ready / Pot Button (.m-center-btn at felt center) */}
        <Animated.View style={{
        position: 'absolute',
        left: feltCenterX - centerBtnW / 2,
        top: feltCenterY - centerBtnH / 2,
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
            uri: uiAsset('/ui-m/m2-center-btn.webp'),
            cache: 'force-cache'
          }} style={[styles.full, !allFourReady && (mustSelectRuleFirst || !isFourJoined) ? {
            opacity: mustSelectRuleFirst ? 0.72 : 0.92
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
            borderColor: myReady ? '#34d399' : mustSelectRuleFirst ? '#fbbf24' : readyCountdown <= 6 ? '#ff7a6a' : '#ffe083'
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
                      {formatDigits(readyCount)}/{formatDigits(4)} · {formatDigits(readyCountdown)}s
                    </Text>
                  </> : mustSelectRuleFirst ? <>
                    <Text style={[styles.waitCnt, {
                  fontSize: W * 0.028
                }]}>
                      {isFourJoined ? '🔒' : `${formatDigits(joinedCount)}/${formatDigits(4)}`}
                    </Text>
                    <Text style={[styles.waitSub, {
                  fontSize: W * 0.0185,
                  color: '#fde68a',
                  textAlign: 'center'
                }]} numberOfLines={2}>{t('kwr_pick_mode_short')}</Text>
                  </> : !isFourJoined ? <>
                    <Text style={[styles.waitCnt, {
                  fontSize: W * 0.034
                }]}>
                      {formatDigits(joinedCount)}/{formatDigits(4)}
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
                      {formatDigits(readyCountdown)}s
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
        const canManageThisSeat = canManageSeats && Boolean(seatInfo?.userId) && seatInfo?.userId !== user.userId;
        const seatReservedByOther = Boolean(seatInfo?.invitedUserId) && seatInfo?.invitedBy !== user.userId;
        const canInviteThisSeat = isPrivateRoom ? isRoomHost : !seatReservedByOther && (myPublicInvitesUsed < 1 || seatInfo?.invitedBy === user.userId);
        const seatOuterW = joined ? seatBoxW : plateW;
        const seatOuterH = joined ? seatBoxH + W * 0.05 : searchCircleSize + plateH;
        const oppCenter = getSeatCenter(opp.relIdx);
        return <View key={opp.relIdx} style={{
          position: 'absolute',
          left: oppCenter.x - seatOuterW / 2,
          top: oppCenter.y - seatOuterH / 2,
          width: seatOuterW,
          alignItems: 'center',
          zIndex: 8
        }}>
              {joined ? <>
                  <TouchableOpacity activeOpacity={0.86} onLongPress={() => {
                    if (!canManageThisSeat) return;
                    setSeatMenu({ seat: serverSeatIdx, name: displayName });
                    setSeatMenuStep('actions');
                  }} delayLongPress={420} onPress={() => inspectSeatPlayer(seatInfo?.userId || `opp_${opp.relIdx}`, displayName, seatInfo?.handle || `@${displayName.replace(/\s+/g, '_')}`, displayAvatar, displayLevel, Boolean(seatInfo?.isVip))} style={{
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
                  uri: uiAsset('/ui-m/m2-lv-plain.webp'),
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
                        {formatDigits(displayLevel)}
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
                  uri: uiAsset('/ui-m/m2-plate-blue.webp'),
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

                  </TouchableOpacity>

                  {/* Ready / Wait Pill below nameplate */}
                  {isReady ? <Image source={{
              uri: uiAsset('/ui-m/m2-ready-pill.webp'),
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
                uri: uiAsset('/ui-m/m2-plate-blue.webp'),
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

        {/* Bottom Current Player Seat (.m-seat-me anchored to bottom table rim) */}
        <View style={{
        position: 'absolute',
        left: mySeatCenter.x - meBoxW / 2,
        top: mySeatCenter.y - (meBoxH + mePillExtra) / 2,
        width: meBoxW,
        alignItems: 'center',
        zIndex: 8
      }}>
          <TouchableOpacity activeOpacity={0.88} onPress={() => inspectSeatPlayer(user.userId, user.displayName, user.handle, getAbsoluteAssetUri(user.avatarUrl || '/assets/av-me.webp'), user.level, user.isVip)} style={{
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
              <SeatMediaSlot stream={localDisplayStream} camOn={camOn} fallbackAvatarUri={getAbsoluteAssetUri(user.avatarUrl || '/assets/av-me.webp')} fallbackAlt={user.displayName} shape="circle" borderRadius={meRingSize / 2} muted />
              <VoiceLevelRing
                level={localAudioLevel}
                active={Boolean(mediaAllowed && micOn && !camOn)}
                shape="circle"
                width={meRingSize}
                height={meRingSize}
                borderRadius={meRingSize / 2}
              />
            </View>

            {/* ping chip over the camera / avatar (shows "قطع" when no ping for 5s) */}
            <SeatPingBadge pingMs={myPingMs} disconnected={pingDisconnected} fontSize={Math.max(7.2, W * 0.0175)} style={{
            position: 'absolute',
            left: (meBoxW - meRingSize) / 2 + meRingSize * 0.62,
            top: meRingSize * 0.02
          }} />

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
              uri: uiAsset('/ui-m/m2-lv-diamond.webp'),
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
                {formatDigits(user.level)}
              </Text>
            </View>

            {/* .m-me-vip */}
            {user.isVip && <Image source={{
            uri: uiAsset('/ui-m/m2-lv-vip.webp'),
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
              uri: uiAsset('/ui-m/m2-plate-blue.webp'),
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
          uri: uiAsset('/ui-m/m2-ready-pill.webp'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.165,
          height: W * 0.165 * (52 / 137),
          marginTop: -W * 0.014,
          zIndex: 3
        }} resizeMode="contain" /> : <View style={[styles.waitPill, {
          marginTop: -W * 0.008,
          borderColor: mustSelectRuleFirst ? 'rgba(251, 191, 36, 0.85)' : 'rgba(255, 224, 130, 0.72)'
        }]}>
              <Text style={[styles.waitPillText, {
            fontSize: W * 0.021
          }]}>
                {mustSelectRuleFirst ? t('kwr_pick_mode_short') : isFourJoined ? t("kzw9706") : t('kwr_me_wait_ready')}
              </Text>
            </View>}
        </View>

      {/* Collapsible Chat Toggle Pill (.m-chat-toggle) */}
      <TouchableOpacity activeOpacity={0.86} onPress={() => {
      setChatOpen(p => {
        if (!p) setUnreadChatCount(0);
        return !p;
      });
    }} style={[styles.chatToggleBtn, {
      right: frameLeft + W * 0.045,
      top: kbHeight > 0 ? undefined : toggleTop,
      bottom: kbHeight > 0 ? kbHeight + trayH + 8 : undefined,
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
      left: frameLeft + W * 0.045,
      right: frameLeft + W * 0.045,
      top: kbHeight > 0 ? Math.round(hdrH + 8) : logTop,
      bottom: kbHeight + logBottom,
      borderRadius: W * 0.036,
      paddingVertical: W * 0.022,
      paddingHorizontal: W * 0.03
    }]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              gap: W * 0.014
            }}
            {...({
              ref: chatScrollRef,
              onContentSizeChange: () => scrollChatToBottom(true),
              onLayout: () => scrollChatToBottom(false)
            } as Record<string, unknown>)}
          >
            {logs.map(entry => <View key={entry.id} style={[styles.logItem, {
          paddingVertical: W * 0.01,
          paddingHorizontal: W * 0.018,
          borderRadius: W * 0.018
        }, entry.kind === 'rule' && styles.logItemRule, entry.kind === 'ready' && styles.logItemReady, entry.kind === 'kick' && styles.logItemKick]}>
                {entry.time ? <Text style={[styles.logTime, {
            fontSize: W * 0.02
          }]}>{formatDigits(entry.time)}</Text> : null}
                <Text style={[styles.logBody, {
            fontSize: W * 0.026
          }, entry.kind === 'rule' && {
            color: '#fde68a',
            fontWeight: '700'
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
      right: frameLeft + W * 0.045,
      bottom: trayH + 8 + kbHeight,
      borderRadius: W * 0.028,
      padding: W * 0.02,
      gap: W * 0.014
    }]}>
          <View style={[styles.emoteGrid, {
        gap: W * 0.014
      }]}>
            {quickWaitingPhrases.map(phrase => <TouchableOpacity key={phrase} onPress={() => void submitChatMessage(phrase)} style={[styles.emoteBtn, {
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
      <View testID="kb-lift" style={[styles.chatTray, {
      left: frameLeft,
      right: undefined,
      width: W,
      height: trayH,
      bottom: kbHeight
    }]}>
        <Image source={{
        uri: uiAsset('/ui-miz/mz-bar.webp'),
        cache: 'force-cache'
      }} style={styles.full} resizeMode="stretch" />

        {/* Keyboard-open variant: the same bar without the action buttons (cross-fades in) */}
        <Animated.Image source={{
        uri: uiAsset('/ui-miz/mz-bar-kb.webp'),
        cache: 'force-cache'
      }} style={[styles.full, {
        position: 'absolute',
        left: 0,
        top: 0,
        opacity: kbAnim
      }]} resizeMode="stretch" />

        <TextInput value={chatText} onChangeText={setChatText} placeholder={t("k14140w6")} placeholderTextColor="#8ba79b" onSubmitEditing={() => void submitChatMessage(chatText)} style={[styles.ctInput, {
        paddingHorizontal: W * 0.02,
        fontSize: W * 0.025
      }]} />

        {/* Action buttons (collapse while the keyboard is open) */}
        <Animated.View pointerEvents={kbHeight > 0 ? 'none' : 'auto'} style={[styles.full, {
        position: 'absolute',
        left: 0,
        top: 0,
        opacity: kbAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
      }]}>
          {/* #dshChatMic: left 59.877% */}
          <TouchableOpacity onPress={async () => {
          const next = !micOn;
          setMicOn(next);
          if (next) {
            const stream = await requestMedia({
              wantAudio: true,
              wantVideo: camOn
            });
            if (!stream) {
              setMicOn(false);
              showToast('میکروفون در دسترس نیست؛ لطفاً دوباره تلاش کنید.');
            }
          }
        }} style={[styles.ctBtn, {
          left: '59.877%',
          opacity: 1
        }]} accessibilityLabel={t("k1rtnkjr")}>
            {!micOn && <View style={styles.ctSlash} />}
          </TouchableOpacity>

          {/* #dshChatCam: left 69.599% */}
          <TouchableOpacity onPress={async () => {
          const next = !camOn;
          setCamOn(next);
          if (next) {
            const stream = await requestMedia({
              wantVideo: true,
              wantAudio: micOn
            });
            if (!stream) {
              setCamOn(false);
              showToast('دوربین در دسترس نیست؛ لطفاً دوباره تلاش کنید.');
            }
          }
        }} style={[styles.ctBtn, {
          left: '69.599%',
          opacity: 1
        }]} accessibilityLabel={t("k1stlalj")}>
            {!camOn && <View style={styles.ctSlash} />}
          </TouchableOpacity>

          {/* #dshChatEmoji: left 79.321% */}
          <TouchableOpacity onPress={() => setEmoteOpen(p => !p)} style={[styles.ctBtn, {
          left: '79.321%'
        }]} accessibilityLabel={t("khe210k")} />

          {/* Share button (replaces the old gift / copy-code button) */}
          <TouchableOpacity onPress={openShareSheet} style={[styles.ctBtn, {
          left: '89.043%'
        }]} accessibilityLabel={t('kwr_share_title')}>
            <Image source={{
            uri: uiAsset('/ui-miz/mz-ic-share-on.webp'),
            cache: 'force-cache'
          }} style={styles.shareIconOverlay} resizeMode="contain" />
          </TouchableOpacity>
        </Animated.View>

        {/* Send button (paper-plane icon) while the keyboard is open */}
        <Animated.View pointerEvents={kbHeight > 0 ? 'auto' : 'none'} style={{
        position: 'absolute',
        left: '84.5%',
        top: '17%',
        width: '13%',
        height: '66%',
        opacity: kbAnim,
        transform: [{
          scale: kbAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0.7, 1]
          })
        }]
      }}>
          <TouchableOpacity onPress={() => void submitChatMessage(chatText)} style={styles.full} accessibilityLabel="ارسال">
            <Image source={{
            uri: uiAsset('/ui-miz/mz-ic-send-on.webp'),
            cache: 'force-cache'
          }} style={styles.full} resizeMode="contain" />
          </TouchableOpacity>
        </Animated.View>
      </View>

      {/* Toast (.hnotice) */}
      {toastMsg && <View style={[styles.toastWrap, {
      bottom: trayH + 14 + kbHeight
    }]} pointerEvents="none">
          <View style={styles.toastCard}>
            <Text style={styles.toastText}>{toastMsg}</Text>
          </View>
        </View>}

      {/* Invite Player Modal (matching Web lines 1339-1519) */}
      <Modal visible={inviteSeat !== null} transparent animationType="fade" onRequestClose={() => setInviteSeat(null)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter} showsVerticalScrollIndicator={false}>
            <View testID="kb-lift" style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <TouchableOpacity onPress={() => setInviteSeat(null)} style={styles.modalCloseBox} accessibilityLabel={t("kzh0hg0")}>
                  <Text style={styles.modalCloseX}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.modalTitle}>{t("ktlj2ad")}{formatDigits((inviteSeat ?? 0) + 1)})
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
                          {u.handle}{t("k5utrjn")}{formatDigits(u.level)}
                        </Text>
                      </View>
                    </View>)}
                </View>}

              {suggestedFriends.length > 0 && <View style={{
              gap: 6
            }}>
                  <View style={styles.friendsHeaderRow}>
                    <Text style={styles.friendsCount}>{formatDigits(suggestedFriends.length)}</Text>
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

      {/* Host-only seat actions (long-press on a seat avatar, custom/private tables only) */}
      <Modal visible={seatMenu !== null} transparent animationType="fade" onRequestClose={() => {
        setSeatMenu(null);
        setSeatMenuStep('actions');
      }}>
        <View style={styles.modalBackdrop}>
          <View style={styles.seatMenuCard}>
            <Text style={styles.seatMenuTitle}>{seatMenu?.name}</Text>
            {seatMenuStep === 'actions' ? <>
                <TouchableOpacity disabled={seatActionBusy} onPress={() => seatMenu && void handleHostKick(seatMenu.seat, seatMenu.name)} style={styles.seatActBtn}>
                  <Text style={styles.seatActBtnText}>✕ حذف از میز</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={seatActionBusy} onPress={() => setSeatMenuStep('move')} style={styles.seatActBtn}>
                  <Text style={styles.seatActBtnText}>⇄ جابجایی بازیکن</Text>
                </TouchableOpacity>
              </> : <>
                <Text style={styles.seatMenuHint}>انتخاب صندلی مقصد:</Text>
                {room.seats.filter(s => s.seat !== seatMenu?.seat).map(s => {
              const occName = s.userId ? s.name || `#${s.seat + 1}` : 'خالی';
              return <TouchableOpacity key={s.seat} disabled={seatActionBusy} onPress={() => seatMenu && void handleMoveSeat(seatMenu.seat, s.seat)} style={styles.seatActBtn}>
                      <Text style={styles.seatActBtnText}>{`صندلی ${formatDigits(s.seat + 1)} • ${occName}`}</Text>
                    </TouchableOpacity>;
            })}
              </>}
            <TouchableOpacity disabled={seatActionBusy} onPress={() => {
              if (seatMenuStep === 'move') setSeatMenuStep('actions');
              else { setSeatMenu(null); setSeatMenuStep('actions'); }
            }} style={styles.seatCancelBtn}>
              <Text style={styles.seatCancelBtnText}>بازگشت</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Room share sheet: installed messengers + copy link at the top, friends list below */}
      <Modal visible={shareOpen} transparent animationType="fade" onRequestClose={() => setShareOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setShareOpen(false)} style={styles.modalCloseBox} accessibilityLabel={t("kzh0hg0")}>
                <Text style={styles.modalCloseX}>✕</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{t('kwr_share_title')}</Text>
            </View>

            <View style={styles.shareSection}>
              <Text style={styles.shareSectionTitle}>{t('kwr_share_messengers')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shareTargetsRow}>
                {shareTargets.map(target => <TouchableOpacity key={target.packageName} onPress={() => void shareRoomTo(target.packageName)} style={styles.shareTargetBtn}>
                    {target.icon ? <Image source={{
                  uri: target.icon
                }} style={styles.shareTargetIcon} /> : <View style={[styles.shareTargetIcon, styles.shareTargetFallback]}>
                        <Text style={styles.shareTargetFallbackText}>{target.label.slice(0, 1)}</Text>
                      </View>}
                    <Text style={styles.shareTargetLabel} numberOfLines={1}>{target.label}</Text>
                  </TouchableOpacity>)}
                <TouchableOpacity onPress={() => void copyRoomLink()} style={styles.shareTargetBtn}>
                  <View style={[styles.shareTargetIcon, styles.shareCopyIcon]}>
                    <Text style={styles.shareCopyGlyph}>⧉</Text>
                  </View>
                  <Text style={styles.shareTargetLabel} numberOfLines={1}>{t('kwr_share_copy')}</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>

            <Text style={styles.shareSectionTitle}>{t('kwr_share_friends')}</Text>
            {friends.length === 0 ? <Text style={styles.shareEmptyText}>هنوز دوستی ندارید.</Text> : <ScrollView style={{
            maxHeight: 210
          }} showsVerticalScrollIndicator={false} contentContainerStyle={{
            gap: 6
          }}>
                {friends.map(f => <View key={f.id || f.handle} style={styles.inviteRow}>
                    <TouchableOpacity onPress={() => void shareRoomTo(null)} style={styles.inviteGoldBtn}>
                      <Text style={styles.inviteGoldText}>{t('kwr_share_friend_btn')}</Text>
                    </TouchableOpacity>
                    <View style={styles.inviteInfo}>
                      <Text style={styles.inviteName} numberOfLines={1}>
                        {f.status === 'in_game' ? '🟡 ' : f.status === 'online' ? '🟢 ' : '⚪ '}
                        {f.name}
                      </Text>
                      <Text style={styles.inviteSub} numberOfLines={1}>{f.handle}</Text>
                    </View>
                  </View>)}
              </ScrollView>}

            <TouchableOpacity onPress={() => void shareRoomTo(null)} style={styles.shareAllBtn}>
              <Text style={styles.shareAllBtnText}>{t('kwr_share_send')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#081a28',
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
  marqueeBox: {
    overflow: 'hidden',
    alignItems: 'flex-end'
  },
  hdrStatusTextWrap: {
    flex: 1,
    minWidth: 0
  },
  hdrTierTextWrap: {
    width: '100%'
  },
  hdrSubTextWrap: {
    flex: 1,
    minWidth: 0,
    marginLeft: 6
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
    gap: 4,
  },
  hokmBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shelemTogRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 8,
  },
  togBtnCol: {
    alignItems: 'center',
    gap: 3,
  },
  voteMeterRow: {
    width: '90%',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 2,
  },
  voteMeterTrack: {
    flex: 1,
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(4, 18, 15, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(217, 180, 90, 0.34)',
    overflow: 'hidden',
  },
  voteMeterFillJoker: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#fbbf24',
  },
  voteMeterFillClassic: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#2dd4bf',
  },
  voteMeterFillLocked: {
    backgroundColor: '#34d399',
  },
  voteMeterNum: {
    color: '#cbd5e1',
    fontSize: 10,
    fontWeight: '900',
    minWidth: 10,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  voteMeterNumActive: {
    color: '#fde68a',
  },
  voteMeterNumClassicActive: {
    color: '#99f6e4',
  },
  shelemTogRowAttention: {
    borderRadius: 14,
  },
  togArtBtn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  togArtBtnIdle: {
    opacity: 0.86,
  },
  togArtBtnDisabled: {
    opacity: 0.45,
  },
  togArtLabelJoker: {
    position: 'absolute',
    left: '33%',
    right: '7%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togArtLabelClassic: {
    position: 'absolute',
    left: '34%',
    right: '11%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togArtText: {
    fontWeight: '900',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  togArtTextOn: {
    color: '#fffdf3',
  },
  togArtTextOff: {
    color: '#dfd5ba',
    opacity: 0.84,
  },
  togArtUnderlineJoker: {
    position: 'absolute',
    bottom: '12%',
    left: '35%',
    right: '9%',
    height: 3,
    borderRadius: 999,
    backgroundColor: '#fff1b8',
  },
  togArtUnderlineClassic: {
    position: 'absolute',
    bottom: '12%',
    left: '36%',
    right: '13%',
    height: 3,
    borderRadius: 999,
    backgroundColor: '#fff1b8',
  },
  togArtUnderlineLocked: {
    backgroundColor: '#34d399',
  },
  camMedallionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#07241d',
    borderWidth: 2,
    borderColor: '#d9b45a',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 4,
    position: 'relative',
  },
  camMedallionBtnOn: {
    backgroundColor: '#0a4d3a',
    borderColor: '#34d399',
  },
  camIconWrap: {
    width: 19,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  camTopBump: {
    width: 7,
    height: 2.5,
    borderTopLeftRadius: 1.5,
    borderTopRightRadius: 1.5,
    backgroundColor: '#f5df9c',
    marginBottom: 1,
  },
  camBody: {
    width: 17,
    height: 11,
    borderRadius: 3,
    backgroundColor: '#f5df9c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camLensOuter: {
    width: 7.5,
    height: 7.5,
    borderRadius: 3.75,
    backgroundColor: '#09231b',
    borderWidth: 1.2,
    borderColor: '#fff8de',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camLensOuterOn: {
    backgroundColor: '#10b981',
    borderColor: '#d1fae5',
  },
  camLensInner: {
    width: 2.6,
    height: 2.6,
    borderRadius: 1.3,
    backgroundColor: '#e2f8f0',
  },
  camSlash: {
    position: 'absolute',
    width: 19,
    height: 2,
    borderRadius: 2,
    backgroundColor: '#ff5b4a',
    transform: [{ rotate: '-35deg' }],
  },
  camSideDot: {
    position: 'absolute',
    backgroundColor: '#0a2d23',
    borderWidth: 1,
    borderColor: 'rgba(217, 180, 90, 0.5)',
  },
  camSideDotLit: {
    backgroundColor: '#22c55e',
    borderColor: '#d1fae5',
    shadowColor: '#34d399',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 4,
  },
  ruleVoteBtnDisabled: {
    opacity: 0.48,
  },
  ruleBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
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
  ruleHintInline: {
    color: '#e2ecf5',
    fontSize: 9.5,
    fontWeight: '700',
    backgroundColor: 'rgba(5, 22, 18, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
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
  logItemRule: {
    backgroundColor: 'rgba(146, 102, 20, 0.34)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.32)'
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
  shareIconOverlay: {
    width: '100%',
    height: '100%'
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
  },
  seatMenuCard: {
    width: '80%',
    maxWidth: 340,
    backgroundColor: '#0b2a22',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(94, 234, 212, 0.45)',
    padding: 16,
    gap: 8
  },
  seatMenuTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#fdf4e2',
    textAlign: 'center',
    marginBottom: 4
  },
  seatMenuHint: {
    fontSize: 12,
    color: '#a9c2dc',
    textAlign: 'center',
    marginBottom: 2
  },
  seatActBtn: {
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(94, 234, 212, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.35)',
    alignItems: 'center'
  },
  seatActBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#e6fff7'
  },
  seatCancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 2
  },
  seatCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#8fb3a6'
  },
  shareSection: {
    gap: 8
  },
  shareSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#f5d87d',
    textAlign: 'right'
  },
  shareTargetsRow: {
    gap: 10,
    paddingVertical: 2,
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center'
  },
  shareTargetBtn: {
    width: 64,
    alignItems: 'center',
    gap: 5
  },
  shareTargetIcon: {
    width: 42,
    height: 42,
    borderRadius: 12
  },
  shareTargetFallback: {
    backgroundColor: '#0d3b31',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  shareTargetFallbackText: {
    color: '#f5d87d',
    fontWeight: '900',
    fontSize: 16
  },
  shareCopyIcon: {
    backgroundColor: '#0d3b31',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  shareCopyGlyph: {
    color: '#f5d87d',
    fontWeight: '900',
    fontSize: 18
  },
  shareTargetLabel: {
    color: '#e6f3ef',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center'
  },
  shareEmptyText: {
    color: '#9fb7ac',
    fontSize: 11,
    textAlign: 'right'
  },
  shareAllBtn: {
    backgroundColor: '#d4af37',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center'
  },
  shareAllBtnText: {
    color: '#211404',
    fontWeight: '900',
    fontSize: 13
  }
});
