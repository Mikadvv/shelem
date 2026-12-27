import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  fetchPublicProfile,
  pinWheelCreateRoom,
  pinWheelInviteFriend,
  pinWheelJoinRoom,
  pinWheelLeaveRoom,
  pinWheelMatchmake,
  pinWheelRequestRematch,
  pinWheelSetMic,
  pinWheelShoot,
  pinWheelStartPracticeBot,
  pinWheelWaitRoom,
  type PinWheelPlayerState,
  type PinWheelRoomView,
} from '../api/client';
import { APP_CONFIG } from '../config/env';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { useI18n } from '../i18n';
import { SeatMediaSlot, stopSharedRawStream, useLiveSeatMedia } from '../media/LiveMediaBridge';
import { ShelemNative, type ShareTarget } from '../native/ShelemNative';
import type { FriendItem, UserAccount } from '../types';
import type { PublicPlayerInspectPayload } from './ExtraModals';
import { VoiceLevelRing } from './VoiceLevelRing';

export interface PinWheelDuelGameProps {
  user: UserAccount;
  friends: FriendItem[];
  initialInviteCode?: string | null;
  initialRoomId?: string | null;
  onInspectPlayer?: (player: PublicPlayerInspectPayload) => void;
  onRequestAuth?: () => void;
  onClose: () => void;
}

const TWO_PI = Math.PI * 2;
const radToDeg = (rad: number): number => (rad * 180) / Math.PI;

// Distinct high-contrast colors for Player Seat 0 (Gold) vs Seat 1 (Cyan)
const SEAT_COLORS = [
  { shaft: '#f59e0b', head: '#fef08a', border: '#b45309', glow: 'rgba(251, 191, 36, 0.7)' },
  { shaft: '#06b6d4', head: '#cffafe', border: '#0e7490', glow: 'rgba(34, 211, 238, 0.7)' },
] as const;

export function PinWheelDuelGame({
  user,
  friends,
  initialInviteCode,
  initialRoomId,
  onInspectPlayer,
  onRequestAuth,
  onClose,
}: PinWheelDuelGameProps) {
  const { t, formatDigits } = useI18n();

  const [room, setRoom] = useState<PinWheelRoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(initialInviteCode || '');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTargets, setShareTargets] = useState<ShareTarget[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [micOn, setMicOn] = useState(false);
  const [countdownSec, setCountdownSec] = useState(3);
  const [wheelAngleRad, setWheelAngleRad] = useState(0);
  const [rotationsLeft, setRotationsLeft] = useState(3);
  const [arenaSize, setArenaSize] = useState({ w: 360, h: 420 });
  const [inspectBusy, setInspectBusy] = useState(false);
  const [shooting, setShooting] = useState(false);

  const roomRef = useRef<PinWheelRoomView | null>(null);
  roomRef.current = room;
  const versionRef = useRef(0);
  const serverOffsetRef = useRef(0);
  const mountedRef = useRef(true);
  const waitAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shootRecoilAnim = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const frozenAngleRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const applyRoom = useCallback((next: PinWheelRoomView) => {
    if (next.serverTime) {
      serverOffsetRef.current = next.serverTime - Date.now();
    }
    versionRef.current = Math.max(versionRef.current, next.version || 0);
    roomRef.current = next;
    setRoom(next);
  }, []);

  // Real WebRTC audio-only voice chat shared between the two players
  const voiceRoomId = room && room.players.length >= 2 ? `pinwheel_${room.id}` : null;
  const liveMedia = useLiveSeatMedia({
    userId: user.userId,
    roomId: voiceRoomId,
    rtcEnabled: Boolean(voiceRoomId),
    camOn: false,
    micOn,
    displayName: user.displayName || user.handle,
    autoRequest: false,
  });

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      waitAbortRef.current?.abort();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      stopSharedRawStream(user.userId);
    };
  }, [user.userId]);

  // Auto-join from deep link (?pinwheel=CODE) or accepted in-app notification
  useEffect(() => {
    if (user.isGuest) return;
    if (initialRoomId) {
      setBusy(true);
      void pinWheelJoinRoom({ roomId: initialRoomId })
        .then((res) => {
          if (mountedRef.current) applyRoom(res.room);
        })
        .catch((err) => {
          if (mountedRef.current) setErrorMsg(err instanceof Error ? err.message : t('kpin_err_generic'));
        })
        .finally(() => {
          if (mountedRef.current) setBusy(false);
        });
    } else if (initialInviteCode) {
      setBusy(true);
      void pinWheelJoinRoom({ inviteCode: initialInviteCode.trim().toUpperCase() })
        .then((res) => {
          if (mountedRef.current) applyRoom(res.room);
        })
        .catch((err) => {
          if (mountedRef.current) setErrorMsg(err instanceof Error ? err.message : t('kpin_err_generic'));
        })
        .finally(() => {
          if (mountedRef.current) setBusy(false);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomId, initialInviteCode, user.isGuest]);

  // Long-poll loop for instant server-authoritative sync
  useEffect(() => {
    const roomId = room?.id;
    if (!roomId) return;
    let active = true;

    const loop = async () => {
      while (active && mountedRef.current) {
        const controller = new AbortController();
        waitAbortRef.current = controller;
        try {
          const res = await pinWheelWaitRoom(roomId, versionRef.current, controller.signal);
          if (!active || !mountedRef.current) break;
          if (res.gone) {
            setRoom(null);
            roomRef.current = null;
            setErrorMsg(t('kpin_err_generic'));
            break;
          }
          if (res.room && !res.unchanged) {
            applyRoom(res.room);
          }
        } catch {
          if (!active || controller.signal.aborted) break;
          await new Promise((r) => setTimeout(r, 900));
        }
      }
    };

    void loop();
    return () => {
      active = false;
      waitAbortRef.current?.abort();
    };
  }, [room?.id, applyRoom, t]);

  // Countdown tick synced with server timestamp
  useEffect(() => {
    if (!room || room.phase !== 'countdown') return;
    const tick = () => {
      const serverNow = Date.now() + serverOffsetRef.current;
      const leftMs = room.roundStartsAt - serverNow;
      setCountdownSec(Math.max(0, Math.ceil(leftMs / 1000)));
    };
    tick();
    const id = setInterval(tick, 120);
    return () => clearInterval(id);
  }, [room?.phase, room?.roundStartsAt]);

  // Smooth 60fps wheel rotation loop synced with exact server clock
  useEffect(() => {
    if (!room) return;
    if (room.phase === 'countdown') {
      setWheelAngleRad(room.baseAngle);
      frozenAngleRef.current = room.baseAngle;
      setRotationsLeft(room.rotationLimit);
      return;
    }
    if (room.phase === 'round_over' || room.phase === 'finished') {
      if (room.lastCollisionAngle !== null) {
        const snap = Math.PI / 2 - room.lastCollisionAngle;
        setWheelAngleRad(snap);
        frozenAngleRef.current = snap;
      } else {
        setWheelAngleRad(frozenAngleRef.current);
      }
      return;
    }
    if (room.phase !== 'playing') return;

    let rafId = 0;
    const tick = () => {
      const r = roomRef.current;
      if (!r || r.phase !== 'playing') return;
      const serverNow = Date.now() + serverOffsetRef.current;
      const elapsedSec = Math.max(0, (serverNow - r.roundStartsAt) / 1000);
      const nextAngle = r.baseAngle + r.speedRadPerSec * elapsedSec;
      frozenAngleRef.current = nextAngle;
      setWheelAngleRad(nextAngle);

      const oneTurnMs = (TWO_PI / Math.max(0.4, Math.abs(r.speedRadPerSec))) * 1000;
      const leftMs = Math.max(0, r.turnDeadlineAt - serverNow);
      setRotationsLeft(Math.min(r.rotationLimit, leftMs / oneTurnMs));

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [room?.phase, room?.round, room?.roundStartsAt, room?.baseAngle, room?.speedRadPerSec, room?.turnDeadlineAt, room?.lastCollisionAngle, room?.rotationLimit]);

  const triggerShake = useCallback(() => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -8, duration: 40, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 45, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: -5, duration: 45, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 40, useNativeDriver: false }),
    ]).start();
  }, [shakeAnim]);

  const triggerShootRecoil = useCallback(() => {
    shootRecoilAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shootRecoilAnim, { toValue: -26, duration: 60, useNativeDriver: false }),
      Animated.timing(shootRecoilAnim, { toValue: 0, duration: 90, useNativeDriver: false }),
    ]).start();
  }, [shootRecoilAnim]);

  const handleCloseAndLeave = useCallback(() => {
    const currentRoomId = roomRef.current?.id;
    waitAbortRef.current?.abort();
    stopSharedRawStream(user.userId);
    setMicOn(false);
    if (currentRoomId) {
      void pinWheelLeaveRoom(currentRoomId).catch(() => {});
    }
    onClose();
  }, [onClose, user.userId]);

  const handleLeaveLobbyRoom = useCallback(() => {
    const currentRoomId = roomRef.current?.id;
    waitAbortRef.current?.abort();
    stopSharedRawStream(user.userId);
    setMicOn(false);
    if (currentRoomId) {
      void pinWheelLeaveRoom(currentRoomId).catch(() => {});
    }
    roomRef.current = null;
    versionRef.current = 0;
    setRoom(null);
    setInvitedIds({});
    setErrorMsg(null);
  }, [user.userId]);

  const handleRandomMatch = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await pinWheelMatchmake();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kpin_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChallenge = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await pinWheelCreateRoom();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kpin_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleStartPracticeBot = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await pinWheelStartPracticeBot();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kpin_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    const clean = joinCode.trim().toUpperCase();
    if (!clean) {
      setErrorMsg(t('kpin_err_code'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await pinWheelJoinRoom({ inviteCode: clean });
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kpin_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMic = async () => {
    if (!room) return;
    const next = !micOn;
    if (next && !liveMedia.rawStream) {
      const stream = await liveMedia.requestMedia({ wantVideo: false, wantAudio: true });
      if (!stream) {
        showToast(t('kpin_mic_denied'));
        return;
      }
    }
    setMicOn(next);
    void pinWheelSetMic(room.id, next)
      .then((res) => {
        if (mountedRef.current) applyRoom(res.room);
      })
      .catch(() => {});
  };

  const handleShoot = useCallback(() => {
    const r = roomRef.current;
    if (!r || r.phase !== 'playing' || r.turnUserId !== user.userId || shooting) return;
    setShooting(true);
    triggerShootRecoil();
    try {
      (globalThis as { navigator?: { vibrate?: (ms: number) => void } }).navigator?.vibrate?.(18);
    } catch {
      // ignore
    }
    void pinWheelShoot(r.id, r.round)
      .then((res) => {
        if (!mountedRef.current) return;
        applyRoom(res.room);
        if (res.outcome === 'hit_blade' || res.outcome === 'hit_pin') {
          triggerShake();
          try {
            (globalThis as { navigator?: { vibrate?: (ms: number) => void } }).navigator?.vibrate?.(80);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mountedRef.current) setShooting(false);
      });
  }, [applyRoom, shooting, triggerShake, triggerShootRecoil, user.userId]);

  const handleRematch = async () => {
    if (!room) return;
    setBusy(true);
    try {
      const res = await pinWheelRequestRematch(room.id);
      applyRoom(res.room);
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kpin_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const openShareSheet = () => {
    setShareOpen(true);
    void ShelemNative.getShareTargets()
      .then((list) => setShareTargets(list))
      .catch(() => {});
  };

  const shareLink = room
    ? `${APP_CONFIG.WEB_APP_URL}/?pinwheel=${encodeURIComponent(room.inviteCode)}`
    : '';
  const shareMessage = room
    ? t('kpin_share_msg', { a0: room.inviteCode, a1: shareLink })
    : '';

  const handleShareTo = async (packageName?: string | null) => {
    if (!room) return;
    const ok = await ShelemNative.shareText({
      packageName: packageName || null,
      title: t('kpin_share_btn'),
      text: shareMessage,
    });
    if (!ok) {
      void ShelemNative.setClipboard(shareMessage);
      showToast(t('kpin_copied'));
    }
  };

  const handleCopyLink = async () => {
    if (!room) return;
    const ok = await ShelemNative.setClipboard(shareMessage);
    showToast(ok ? t('kpin_copied') : t('kpin_err_generic'));
  };

  const handleInviteFriend = async (friend: FriendItem) => {
    if (!room) return;
    try {
      await pinWheelInviteFriend(room.id, { userId: friend.id, handle: friend.handle });
      setInvitedIds((prev) => ({ ...prev, [friend.id]: true }));
      showToast(t('kpin_invited'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kpin_err_generic'));
    }
  };

  const handleInspectOpponent = async (opp: PinWheelPlayerState | undefined) => {
    if (!opp || !onInspectPlayer || inspectBusy) return;
    if (opp.userId.startsWith('bot_pin_')) {
      onInspectPlayer({
        id: opp.userId,
        displayName: opp.displayName,
        handle: opp.handle,
        avatarUrl: opp.avatarUrl,
        level: opp.level,
        isVip: opp.isVip,
        gamesPlayed: 0,
        wins: 0,
        shelemCount: 0,
        bio: t('kpin_bot_bio'),
      });
      return;
    }
    setInspectBusy(true);
    try {
      const res = await fetchPublicProfile(opp.handle);
      const p = res.profile;
      onInspectPlayer({
        id: p.id,
        displayName: p.displayName,
        handle: p.handle,
        avatarUrl: p.avatarUrl || opp.avatarUrl,
        level: p.level || opp.level,
        isVip: p.isVip ?? opp.isVip,
        gamesPlayed: p.gamesPlayed,
        wins: p.wins,
        shelemCount: p.shelemCount,
        bio: p.bio,
      });
    } catch {
      onInspectPlayer({
        id: opp.userId,
        displayName: opp.displayName,
        handle: opp.handle,
        avatarUrl: opp.avatarUrl,
        level: opp.level,
        isVip: opp.isVip,
      });
    } finally {
      setInspectBusy(false);
    }
  };

  const me = room?.players.find((p) => p.userId === user.userId);
  const opponent = room?.players.find((p) => p.userId !== user.userId);
  const mySeat = me?.seat ?? 0;
  const oppSeat = opponent?.seat ?? (mySeat === 0 ? 1 : 0);
  const myColor = SEAT_COLORS[mySeat];
  const oppColor = SEAT_COLORS[oppSeat];
  const oppRemotePeer = opponent ? liveMedia.remotePeerByUserId.get(opponent.userId) : undefined;
  const oppAudioLevel = oppRemotePeer ? Number(liveMedia.audioLevels[oppRemotePeer.peerId] || 0) : 0;

  // Responsive wheel geometry matched to exact angular physics
  const wheelGeom = useMemo(() => {
    const minDim = Math.min(arenaSize.w - 28, arenaSize.h - 104);
    const boxSize = Math.max(220, Math.min(316, minDim));
    const half = boxSize / 2;
    const hubR = Math.round(boxSize * 0.21);
    const bladeOuterR = Math.round(boxSize * 0.315);
    const pinOuterR = Math.round(boxSize * 0.455);
    const headSize = Math.max(11, Math.round(boxSize * 0.044));
    return { boxSize, half, hubR, bladeOuterR, pinOuterR, headSize };
  }, [arenaSize.w, arenaSize.h]);

  /* ---------------- RENDER: LOBBY ---------------- */
  if (!room) {
    return (
      <View style={styles.root}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={handleCloseAndLeave}
            activeOpacity={0.85}
            style={styles.backCircle}
            accessibilityLabel={t('kpin_exit_btn')}
          >
            <Text style={styles.backCircleTxt}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.topTitle}>{t('kpin_title')}</Text>
          <View style={styles.liveChip}>
            <Text style={styles.liveChipTxt}>{t('kpin_badge_live')}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.lobbyScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.heroCard}>
            {/* Decorative mini spinning wheel preview emblem */}
            <View style={styles.heroWheelBadge}>
              <View style={styles.heroWheelBladeA} />
              <View style={styles.heroWheelBladeB} />
              <View style={styles.heroWheelPinGold} />
              <View style={styles.heroWheelPinCyan} />
              <View style={styles.heroWheelCore} />
            </View>
            <Text style={styles.heroTitle}>{t('kpin_title')}</Text>
            <Text style={styles.heroDesc}>{t('kpin_subtitle')}</Text>

            <View style={styles.rulesList}>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kpin_rules_r1')}</Text>
              </View>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kpin_rules_r2')}</Text>
              </View>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kpin_rules_r3')}</Text>
              </View>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kpin_rules_r4')}</Text>
              </View>
              <View style={[styles.rulePill, styles.rulePillWarn]}>
                <Text style={[styles.rulePillTxt, { color: '#fca5a5' }]}>{t('kpin_rules_turn')}</Text>
              </View>
            </View>
          </View>

          {user.isGuest ? (
            <View style={styles.guestNotice}>
              <Text style={styles.guestNoticeTxt}>{t('kpin_login_required')}</Text>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => onRequestAuth?.()}
                style={styles.primaryGoldBtn}
              >
                <Text style={styles.primaryGoldBtnTxt}>{t('kpin_btn_join')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.actionsBox}>
              <TouchableOpacity
                activeOpacity={0.88}
                disabled={busy}
                onPress={() => void handleRandomMatch()}
                style={styles.primaryGoldBtn}
              >
                {busy ? (
                  <ActivityIndicator color="#221303" />
                ) : (
                  <Text style={styles.primaryGoldBtnTxt}>⚡ {t('kpin_btn_random')}</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.88}
                disabled={busy}
                onPress={() => void handleCreateChallenge()}
                style={styles.secondaryEmeraldBtn}
              >
                <Text style={styles.secondaryEmeraldBtnTxt}>🤝 {t('kpin_btn_friend')}</Text>
              </TouchableOpacity>

              <View style={styles.joinRow}>
                <TouchableOpacity
                  activeOpacity={0.88}
                  disabled={busy}
                  onPress={() => void handleJoinByCode()}
                  style={styles.joinBtn}
                >
                  <Text style={styles.joinBtnTxt}>{t('kpin_btn_join')}</Text>
                </TouchableOpacity>
                <TextInput
                  value={joinCode}
                  onChangeText={setJoinCode}
                  placeholder={t('kpin_join_placeholder')}
                  placeholderTextColor="rgba(217,199,155,0.45)"
                  autoCapitalize="characters"
                  style={styles.joinInput}
                />
              </View>

              <View style={styles.practiceBotWrap}>
                <TouchableOpacity
                  activeOpacity={0.86}
                  disabled={busy}
                  onPress={() => void handleStartPracticeBot()}
                  style={styles.practiceBotBtn}
                >
                  <Text style={styles.practiceBotBtnTxt}>🤖 {t('kpin_btn_practice_bot')}</Text>
                </TouchableOpacity>
                <Text style={styles.practiceBotNote}>{t('kpin_practice_bot_note')}</Text>
              </View>
            </View>
          )}

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerTxt}>{errorMsg}</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    );
  }

  /* ---------------- RENDER: WAITING FOR OPPONENT ---------------- */
  if (room.phase === 'waiting') {
    return (
      <View style={styles.root}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={handleLeaveLobbyRoom}
            activeOpacity={0.85}
            style={styles.backCircle}
            accessibilityLabel={t('kpin_exit_btn')}
          >
            <Text style={styles.backCircleTxt}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.topTitle}>{t('kpin_title')}</Text>
          <TouchableOpacity
            onPress={openShareSheet}
            activeOpacity={0.85}
            style={styles.iconActionCircle}
            accessibilityLabel={t('kpin_share_btn')}
          >
            <Image
              source={{ uri: uiAsset('/ui-miz/mz-ic-share-on.webp'), cache: 'force-cache' }}
              style={styles.shareIconImg}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.waitScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.waitCard}>
            <ActivityIndicator size="large" color="#f5d87d" />
            <Text style={styles.waitTitle}>
              {room.isPublic ? t('kpin_waiting_random') : t('kpin_waiting_friend')}
            </Text>
            <Text style={styles.waitSub}>{t('kpin_waiting_hint')}</Text>

            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('kpin_code_label')}</Text>
              <Text style={styles.codeValue}>{room.inviteCode}</Text>
            </View>

            <View style={styles.waitBtnsRow}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={openShareSheet}
                style={[styles.primaryGoldBtn, styles.shareBtnRow, { flex: 1 }]}
              >
                <Image
                  source={{ uri: uiAsset('/ui-miz/mz-ic-share-on.webp'), cache: 'force-cache' }}
                  style={styles.shareIconBtnImg}
                  resizeMode="contain"
                />
                <Text style={styles.primaryGoldBtnTxt}>{t('kpin_share_btn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => void handleCopyLink()}
                style={styles.copyBtn}
              >
                <Text style={styles.copyBtnTxt}>⧉ {t('kpin_copy_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.friendsCard}>
            <Text style={styles.friendsTitle}>{t('kpin_invite_friends')}</Text>
            {friends.length === 0 ? (
              <Text style={styles.friendsEmpty}>{t('kpin_no_friends')}</Text>
            ) : (
              friends.slice(0, 8).map((f) => {
                const sent = Boolean(invitedIds[f.id]);
                return (
                  <View key={f.id} style={styles.friendRow}>
                    <TouchableOpacity
                      disabled={sent}
                      activeOpacity={0.85}
                      onPress={() => void handleInviteFriend(f)}
                      style={[styles.friendInviteBtn, sent && styles.friendInviteBtnDone]}
                    >
                      <Text style={styles.friendInviteBtnTxt}>
                        {sent ? t('kpin_invited') : t('kpin_invite_btn')}
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.friendMeta}>
                      <Text style={styles.friendName} numberOfLines={1}>
                        {f.name}
                      </Text>
                      <Text style={styles.friendHandle} numberOfLines={1}>
                        {f.handle}
                      </Text>
                    </View>
                    <Image
                      source={{ uri: getAbsoluteAssetUri(f.avatarUrl), cache: 'force-cache' }}
                      style={styles.friendAvatar}
                    />
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>

        {toast ? (
          <View pointerEvents="none" style={styles.toast}>
            <Text style={styles.toastTxt}>{toast}</Text>
          </View>
        ) : null}

        {renderShareModal()}
      </View>
    );
  }

  /* ---------------- SHARE MODAL ---------------- */
  function renderShareModal() {
    return (
      <Modal
        visible={shareOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setShareOpen(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setShareOpen(false)}
          style={styles.sheetBackdrop}
        >
          <TouchableOpacity activeOpacity={1} style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <TouchableOpacity onPress={() => setShareOpen(false)} style={styles.sheetCloseBtn}>
                <Text style={styles.sheetCloseTxt}>✕</Text>
              </TouchableOpacity>
              <Text style={styles.sheetTitle}>{t('kpin_share_btn')}</Text>
            </View>
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('kpin_code_label')}</Text>
              <Text style={styles.codeValue}>{room?.inviteCode}</Text>
            </View>
            {shareTargets.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingVertical: 6 }}
              >
                {shareTargets.map((target) => (
                  <TouchableOpacity
                    key={target.packageName}
                    onPress={() => void handleShareTo(target.packageName)}
                    style={styles.shareTarget}
                  >
                    <View style={styles.shareTargetCircle}>
                      <Text style={styles.shareTargetInit}>{target.label.slice(0, 1)}</Text>
                    </View>
                    <Text style={styles.shareTargetLbl} numberOfLines={1}>
                      {target.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}
            <View style={styles.waitBtnsRow}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => void handleShareTo(null)}
                style={[styles.primaryGoldBtn, styles.shareBtnRow, { flex: 1 }]}
              >
                <Image
                  source={{ uri: uiAsset('/ui-miz/mz-ic-share-on.webp'), cache: 'force-cache' }}
                  style={styles.shareIconBtnImg}
                  resizeMode="contain"
                />
                <Text style={styles.primaryGoldBtnTxt}>{t('kpin_share_btn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => void handleCopyLink()}
                style={styles.copyBtn}
              >
                <Text style={styles.copyBtnTxt}>⧉ {t('kpin_copy_btn')}</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    );
  }

  /* ---------------- RENDER: LIVE MATCH ARENA ---------------- */
  const myScore = me?.score ?? 0;
  const oppScore = opponent?.score ?? 0;
  const isMyTurn = room.phase === 'playing' && room.turnUserId === user.userId;
  const rotRatio = Math.max(0, Math.min(1, rotationsLeft / Math.max(1, room.rotationLimit)));
  const urgentTimer = room.phase === 'playing' && rotationsLeft < 0.9;
  const lastRoundRes = room.roundHistory[room.roundHistory.length - 1];
  const iVotedRematch = room.rematchVotes.includes(user.userId);
  const isDraw = room.phase === 'finished' && !room.winnerId;
  const iWonMatch = room.phase === 'finished' && room.winnerId === user.userId;
  const spinDeg = radToDeg(wheelAngleRad);
  const activeTurnSeatColor = isMyTurn ? myColor : oppColor;

  const reasonLabel = (reason: string | undefined): string => {
    if (reason === 'hit_blade') return t('kpin_reason_hit_blade');
    if (reason === 'hit_pin') return t('kpin_reason_hit_pin');
    if (reason === 'timeout') return t('kpin_reason_timeout');
    return '';
  };

  return (
    <View style={styles.root}>
      {/* Compact Top Duel HUD: Exit | Self Avatar + Score | Round | Rival Avatar (Tap Profile) + Score | Mic */}
      <View style={styles.arenaHud}>
        <TouchableOpacity
          onPress={handleCloseAndLeave}
          activeOpacity={0.85}
          style={styles.backCircleSm}
          accessibilityLabel={t('kpin_exit_btn')}
        >
          <Text style={styles.backCircleSmTxt}>‹</Text>
        </TouchableOpacity>

        {/* Self badge */}
        <View style={[styles.playerChip, isMyTurn && styles.playerChipActive]}>
          <View style={[styles.miniAvatarFrame, { borderColor: myColor.shaft }]}>
            <SeatMediaSlot
              stream={liveMedia.localDisplayStream}
              camOn={false}
              fallbackAvatarUri={getAbsoluteAssetUri(me?.avatarUrl || user.avatarUrl)}
              shape="circle"
              borderRadius={20}
              muted
            />
            <VoiceLevelRing
              level={liveMedia.localAudioLevel}
              active={micOn}
              shape="circle"
              width={40}
              height={40}
              borderRadius={20}
            />
            {micOn ? <View style={styles.micDotOn} /> : null}
          </View>
          <View style={styles.playerMeta}>
            <Text style={styles.playerName} numberOfLines={1}>
              {t('kpin_you')}
            </Text>
            <Text style={[styles.playerScore, { color: myColor.head }]}>
              {formatDigits(myScore)}
            </Text>
          </View>
        </View>

        {/* Center round pill */}
        <View style={styles.roundCenterPill}>
          <Text style={styles.roundCenterTitle}>
            {t('kpin_round_hud', {
              a0: formatDigits(room.round),
              a1: formatDigits(room.maxRounds),
            })}
          </Text>
          <Text style={styles.roundCenterPts}>+{formatDigits(room.roundPoints)}</Text>
        </View>

        {/* Opponent badge (tappable to open UserProfileModal) */}
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => void handleInspectOpponent(opponent)}
          style={[
            styles.playerChipOpp,
            room.phase === 'playing' && !isMyTurn && styles.playerChipActiveOpp,
          ]}
          accessibilityLabel={t('kpin_view_profile')}
        >
          <View style={styles.playerMetaRight}>
            <Text style={styles.playerName} numberOfLines={1}>
              {opponent?.displayName || t('kpin_opponent')}
            </Text>
            <Text style={[styles.playerScore, { color: oppColor.head }]}>
              {formatDigits(oppScore)}
            </Text>
          </View>
          <View style={[styles.miniAvatarFrameOpp, { borderColor: oppColor.shaft }]}>
            <SeatMediaSlot
              stream={oppRemotePeer?.stream}
              camOn={false}
              fallbackAvatarUri={getAbsoluteAssetUri(opponent?.avatarUrl)}
              shape="circle"
              borderRadius={20}
              muted={false}
            />
            <VoiceLevelRing
              level={oppAudioLevel}
              active={Boolean(opponent?.micOn)}
              shape="circle"
              width={40}
              height={40}
              borderRadius={20}
            />
            {opponent?.micOn ? <View style={styles.micDotOn} /> : null}
          </View>
        </TouchableOpacity>

        {/* Real WebRTC Mic toggle */}
        <TouchableOpacity
          onPress={() => void handleToggleMic()}
          activeOpacity={0.85}
          style={[styles.micCircleBtn, micOn && styles.micCircleBtnOn]}
          accessibilityLabel={micOn ? t('kpin_mic_on') : t('kpin_mic_off')}
        >
          <Text style={styles.micGlyph}>{micOn ? '🎙️' : '🔇'}</Text>
        </TouchableOpacity>
      </View>

      {/* Turn banner + 3-rotation timer bar + color legend */}
      <View style={styles.turnBar}>
        <View style={styles.turnTopRow}>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: myColor.shaft }]} />
            <Text style={styles.legendTxt}>{t('kpin_color_you')}</Text>
            <View style={[styles.legendDot, { backgroundColor: oppColor.shaft, marginLeft: 8 }]} />
            <Text style={styles.legendTxt}>{t('kpin_color_opp')}</Text>
          </View>
          <Text
            style={[
              styles.turnStatusTxt,
              isMyTurn ? { color: '#fef08a' } : { color: '#67e8f9' },
            ]}
            numberOfLines={1}
          >
            {room.phase === 'playing'
              ? isMyTurn
                ? t('kpin_turn_you')
                : t('kpin_turn_opp', { a0: opponent?.displayName || t('kpin_opponent') })
              : t('kpin_pins_count', { a0: formatDigits(room.pins.length) })}
          </Text>
        </View>
        <View style={styles.rotBarRow}>
          <Text style={[styles.rotLeftTxt, urgentTimer && { color: '#fca5a5' }]}>
            {t('kpin_rot_left', { a0: formatDigits(Math.max(0, rotationsLeft).toFixed(1)) })}
          </Text>
          <View style={styles.rotTrack}>
            <View
              style={[
                styles.rotFill,
                {
                  width: `${rotRatio * 100}%`,
                  backgroundColor: urgentTimer ? '#ef4444' : isMyTurn ? myColor.shaft : oppColor.shaft,
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Full-Arena Tappable Spinning Wheel Stage */}
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 120 && height > 160) {
            setArenaSize({ w: width, h: height });
          }
        }}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={handleShoot}
          style={styles.stageTapArea}
        >
        <Animated.View
          style={[
            styles.wheelContainer,
            {
              width: wheelGeom.boxSize,
              height: wheelGeom.boxSize,
              transform: [{ translateX: shakeAnim }],
            },
          ]}
        >
          {/* Outer subtle target ring showing pin outer orbit */}
          <View
            pointerEvents="none"
            style={[
              styles.orbitGuide,
              {
                width: wheelGeom.pinOuterR * 2,
                height: wheelGeom.pinOuterR * 2,
                borderRadius: wheelGeom.pinOuterR,
                left: wheelGeom.half - wheelGeom.pinOuterR,
                top: wheelGeom.half - wheelGeom.pinOuterR,
              },
            ]}
          />

          {/* Spinning group: blades + stuck pins + hub rotate smoothly together */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: wheelGeom.boxSize,
              height: wheelGeom.boxSize,
              transform: [{ rotate: `${spinDeg}deg` }],
            }}
          >
            {/* Obstacle wedge blades (exact angular width matching server collision!) */}
            {room.blades.map((blade, idx) => {
              const bladeLen = wheelGeom.bladeOuterR - Math.round(wheelGeom.hubR * 0.55);
              const chordH = Math.max(
                12,
                Math.round(2 * Math.sin(blade.halfAngle) * wheelGeom.bladeOuterR)
              );
              return (
                <View
                  key={`b_${idx}`}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: wheelGeom.boxSize,
                    height: wheelGeom.boxSize,
                    transform: [{ rotate: `${radToDeg(blade.angle)}deg` }],
                  }}
                >
                  <View
                    style={[
                      styles.bladeArm,
                      {
                        left: wheelGeom.half + Math.round(wheelGeom.hubR * 0.55),
                        top: wheelGeom.half - chordH / 2,
                        width: bladeLen,
                        height: chordH,
                        borderTopRightRadius: chordH * 0.42,
                        borderBottomRightRadius: chordH * 0.42,
                      },
                    ]}
                  >
                    <View style={styles.bladeInnerGlow} />
                  </View>
                </View>
              );
            })}

            {/* Stuck Player Pins (Seat 0 = Gold, Seat 1 = Cyan) */}
            {room.pins.map((pin) => {
              const c = SEAT_COLORS[pin.seat];
              const startR = Math.round(wheelGeom.hubR * 0.85);
              const shaftLen = wheelGeom.pinOuterR - startR;
              return (
                <View
                  key={pin.id}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: wheelGeom.boxSize,
                    height: wheelGeom.boxSize,
                    transform: [{ rotate: `${radToDeg(pin.angle)}deg` }],
                  }}
                >
                  <View
                    style={{
                      position: 'absolute',
                      left: wheelGeom.half + startR,
                      top: wheelGeom.half - 2.2,
                      width: shaftLen,
                      height: 4.4,
                      borderRadius: 2,
                      backgroundColor: c.shaft,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: wheelGeom.half + wheelGeom.pinOuterR - wheelGeom.headSize / 2,
                      top: wheelGeom.half - wheelGeom.headSize / 2,
                      width: wheelGeom.headSize,
                      height: wheelGeom.headSize,
                      borderRadius: wheelGeom.headSize / 2,
                      backgroundColor: c.head,
                      borderWidth: 2,
                      borderColor: c.border,
                    }}
                  />
                </View>
              );
            })}

            {/* Impact flare on blade/pin collision */}
            {room.lastCollisionAngle !== null && (room.phase === 'round_over' || room.phase === 'finished') ? (
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: wheelGeom.boxSize,
                  height: wheelGeom.boxSize,
                  transform: [{ rotate: `${radToDeg(room.lastCollisionAngle)}deg` }],
                }}
              >
                <View
                  style={[
                    styles.collisionBurst,
                    {
                      left: wheelGeom.half + wheelGeom.bladeOuterR - 18,
                      top: wheelGeom.half - 18,
                    },
                  ]}
                />
              </View>
            ) : null}

            {/* Wheel center hub */}
            <View
              style={[
                styles.wheelHub,
                {
                  width: wheelGeom.hubR * 2,
                  height: wheelGeom.hubR * 2,
                  borderRadius: wheelGeom.hubR,
                  left: wheelGeom.half - wheelGeom.hubR,
                  top: wheelGeom.half - wheelGeom.hubR,
                },
              ]}
            >
              {/* Subtle radial spoke notch so spin speed/direction reads clearly */}
              <View style={styles.hubTick} />
            </View>
          </View>

          {/* Non-rotating center readout inside hub */}
          <View
            pointerEvents="none"
            style={[
              styles.hubReadout,
              {
                width: wheelGeom.hubR * 2,
                height: wheelGeom.hubR * 2,
                left: wheelGeom.half - wheelGeom.hubR,
                top: wheelGeom.half - wheelGeom.hubR,
              },
            ]}
          >
            <Text style={styles.hubDirGlyph}>{room.speedRadPerSec >= 0 ? '↻' : '↺'}</Text>
            <Text style={styles.hubCountTxt}>{formatDigits(room.pins.length)}</Text>
          </View>
        </Animated.View>

        {/* Bottom Launch Arrow + Ready Pin */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.launcherWrap,
            { transform: [{ translateY: shootRecoilAnim }] },
          ]}
        >
          <View
            style={[
              styles.launchArrowHead,
              { borderBottomColor: isMyTurn ? myColor.head : 'rgba(226,232,240,0.45)' },
            ]}
          />
          <View
            style={[
              styles.readyPinShaft,
              { backgroundColor: activeTurnSeatColor.shaft },
            ]}
          />
          <View
            style={[
              styles.readyPinBall,
              {
                backgroundColor: activeTurnSeatColor.head,
                borderColor: activeTurnSeatColor.border,
              },
            ]}
          />
          <Text
            style={[
              styles.tapHintTxt,
              isMyTurn ? { color: '#fef08a' } : { color: 'rgba(203, 213, 225, 0.5)' },
            ]}
          >
            {t('kpin_tap_to_shoot')}
          </Text>
        </Animated.View>

        {/* 3-2-1 Countdown Overlay */}
        {room.phase === 'countdown' ? (
          <View style={styles.phaseOverlay}>
            <View style={styles.countdownCard}>
              <Text style={styles.countdownRound}>
                {t('kpin_round_hud', {
                  a0: formatDigits(room.round),
                  a1: formatDigits(room.maxRounds),
                })}{' '}
                · {t('kpin_round_pts', { a0: formatDigits(room.roundPoints) })}
              </Text>
              <Text style={styles.countdownNum}>
                {countdownSec > 0 ? formatDigits(countdownSec) : t('kpin_countdown_go')}
              </Text>
              <Text style={styles.countdownMeta}>
                {room.speedRadPerSec >= 0 ? '↻' : '↺'} · {formatDigits(room.blades.length)} {t('kpin_blade_warn')}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Round Over Overlay */}
        {room.phase === 'round_over' && lastRoundRes ? (
          <View style={styles.phaseOverlay}>
            <View style={styles.roundOverCard}>
              <Text style={styles.roundOverEmoji}>
                {lastRoundRes.winnerId === user.userId ? '🏆' : '💥'}
              </Text>
              <Text style={styles.roundOverReason}>{reasonLabel(lastRoundRes.reason)}</Text>
              <Text style={styles.roundOverTitle}>
                {lastRoundRes.winnerId === user.userId
                  ? t('kpin_round_won_you', {
                      a0: formatDigits(lastRoundRes.round),
                      a1: formatDigits(lastRoundRes.points),
                    })
                  : t('kpin_round_won_opp', {
                      a0: lastRoundRes.winnerName,
                      a1: formatDigits(lastRoundRes.round),
                      a2: formatDigits(lastRoundRes.points),
                    })}
              </Text>
              <Text style={styles.roundOverSub}>{t('kpin_next_round_hint')}</Text>
            </View>
          </View>
        ) : null}

        {/* Match Finished Overlay */}
        {room.phase === 'finished' ? (
          <View style={styles.phaseOverlay}>
            <View style={styles.finishCard}>
              <Text style={styles.finishEmoji}>
                {isDraw ? '🤝' : iWonMatch ? '👑' : '🎯'}
              </Text>
              <Text style={styles.finishTitle}>
                {room.forfeitById && room.forfeitById !== user.userId
                  ? t('kpin_forfeit_win')
                  : isDraw
                  ? t('kpin_match_draw')
                  : iWonMatch
                  ? t('kpin_match_win')
                  : t('kpin_match_lose')}
              </Text>

              <View style={styles.finishScoresRow}>
                <View style={styles.finishScoreBox}>
                  <Text style={styles.finishScoreLbl}>{t('kpin_you')}</Text>
                  <Text style={[styles.finishScoreVal, { color: myColor.head }]}>
                    {formatDigits(myScore)}
                  </Text>
                </View>
                <Text style={styles.finishVs}>{t('kpin_vs')}</Text>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => void handleInspectOpponent(opponent)}
                  style={styles.finishScoreBox}
                >
                  <Text style={styles.finishScoreLbl} numberOfLines={1}>
                    {opponent?.displayName || t('kpin_opponent')}
                  </Text>
                  <Text style={[styles.finishScoreVal, { color: oppColor.head }]}>
                    {formatDigits(oppScore)}
                  </Text>
                </TouchableOpacity>
              </View>

              {!room.forfeitById && opponent ? (
                <TouchableOpacity
                  activeOpacity={0.88}
                  disabled={busy || iVotedRematch}
                  onPress={() => void handleRematch()}
                  style={[styles.primaryGoldBtn, iVotedRematch && { opacity: 0.7 }]}
                >
                  <Text style={styles.primaryGoldBtnTxt}>
                    {iVotedRematch ? t('kpin_rematch_waiting') : t('kpin_rematch_btn')}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleCloseAndLeave}
                style={styles.finishExitBtn}
              >
                <Text style={styles.finishExitTxt}>{t('kpin_exit_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        </TouchableOpacity>
      </View>

      {toast ? (
        <View pointerEvents="none" style={styles.toast}>
          <Text style={styles.toastTxt}>{toast}</Text>
        </View>
      ) : null}

      {renderShareModal()}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#04231b',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#d2b47c',
    overflow: 'hidden',
    position: 'relative',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(3, 18, 14, 0.94)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.35)',
  },
  topTitle: {
    color: '#f8e3a1',
    fontSize: 16,
    fontWeight: '900',
  },
  backCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.6,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backCircleTxt: {
    color: '#f5d87d',
    fontSize: 22,
    fontWeight: '900',
    lineHeight: 24,
    marginTop: -2,
  },
  iconActionCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(13, 39, 34, 0.92)',
    borderWidth: 1.4,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shareIconImg: {
    width: 22,
    height: 22,
    borderRadius: 5,
  },
  shareIconBtnImg: {
    width: 20,
    height: 20,
    borderRadius: 5,
  },
  shareBtnRow: {
    flexDirection: 'row',
    gap: 7,
  },
  liveChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.5)',
  },
  liveChipTxt: {
    color: '#6ee7b7',
    fontSize: 10,
    fontWeight: '800',
  },
  lobbyScroll: {
    padding: 16,
    gap: 14,
  },
  heroCard: {
    borderRadius: 18,
    backgroundColor: 'rgba(4, 30, 24, 0.94)',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.6)',
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  heroWheelBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 4,
  },
  heroWheelCore: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#0b3d30',
    borderWidth: 2.5,
    borderColor: '#f5d87d',
  },
  heroWheelBladeA: {
    position: 'absolute',
    width: 62,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
    transform: [{ rotate: '30deg' }],
  },
  heroWheelBladeB: {
    position: 'absolute',
    width: 62,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#dc2626',
    transform: [{ rotate: '-50deg' }],
  },
  heroWheelPinGold: {
    position: 'absolute',
    top: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#fef08a',
    borderWidth: 1.5,
    borderColor: '#d97706',
  },
  heroWheelPinCyan: {
    position: 'absolute',
    bottom: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#cffafe',
    borderWidth: 1.5,
    borderColor: '#0891b2',
  },
  heroTitle: {
    color: '#fde68a',
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  heroDesc: {
    color: '#cfe3da',
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'center',
    fontWeight: '600',
  },
  rulesList: {
    width: '100%',
    marginTop: 4,
    gap: 6,
  },
  rulePill: {
    width: '100%',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
    alignItems: 'center',
  },
  rulePillWarn: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  rulePillTxt: {
    color: '#f7e09c',
    fontSize: 11.8,
    fontWeight: '800',
    textAlign: 'center',
  },
  guestNotice: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    gap: 10,
    alignItems: 'center',
  },
  guestNoticeTxt: {
    color: '#fde68a',
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  actionsBox: {
    gap: 10,
  },
  primaryGoldBtn: {
    width: '100%',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#e8c45b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryGoldBtnTxt: {
    color: '#221303',
    fontSize: 14,
    fontWeight: '900',
  },
  secondaryEmeraldBtn: {
    width: '100%',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#0e5a47',
    borderWidth: 1.4,
    borderColor: '#5eead4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryEmeraldBtnTxt: {
    color: '#ecfdf5',
    fontSize: 13.5,
    fontWeight: '900',
  },
  joinRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  joinInput: {
    flex: 1,
    backgroundColor: 'rgba(3, 18, 14, 0.85)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.42)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#fde68a',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  joinBtn: {
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: '#1f4e43',
    borderWidth: 1.2,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinBtnTxt: {
    color: '#fde68a',
    fontSize: 13,
    fontWeight: '900',
  },
  practiceBotWrap: {
    marginTop: 4,
    gap: 5,
    alignItems: 'center',
  },
  practiceBotBtn: {
    width: '100%',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1.3,
    borderColor: 'rgba(56, 189, 248, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  practiceBotBtnTxt: {
    color: '#bae6fd',
    fontSize: 13,
    fontWeight: '800',
  },
  practiceBotNote: {
    color: 'rgba(186, 230, 253, 0.7)',
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  errorBanner: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(220, 38, 38, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.6)',
  },
  errorBannerTxt: {
    color: '#fecaca',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  waitScroll: {
    padding: 16,
    gap: 14,
  },
  waitCard: {
    borderRadius: 18,
    backgroundColor: 'rgba(4, 30, 24, 0.94)',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.6)',
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  waitTitle: {
    color: '#fde68a',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  waitSub: {
    color: '#cfe3da',
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  codeBox: {
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(2, 14, 11, 0.85)',
    borderWidth: 1.2,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    alignItems: 'center',
    gap: 2,
  },
  codeLabel: {
    color: 'rgba(217, 199, 155, 0.72)',
    fontSize: 11,
    fontWeight: '700',
  },
  codeValue: {
    color: '#fef08a',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 2,
  },
  waitBtnsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  copyBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnTxt: {
    color: '#fde68a',
    fontSize: 12.5,
    fontWeight: '800',
  },
  friendsCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(4, 30, 24, 0.88)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    padding: 12,
    gap: 8,
  },
  friendsTitle: {
    color: '#fde68a',
    fontSize: 13.5,
    fontWeight: '900',
    textAlign: 'right',
  },
  friendsEmpty: {
    color: '#b6ccc2',
    fontSize: 11.5,
    textAlign: 'center',
    paddingVertical: 8,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  friendAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#d4af37',
  },
  friendMeta: {
    flex: 1,
    alignItems: 'flex-end',
  },
  friendName: {
    color: '#f8fafc',
    fontSize: 12.5,
    fontWeight: '800',
  },
  friendHandle: {
    color: '#94a3b8',
    fontSize: 10.5,
  },
  friendInviteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#e8c45b',
  },
  friendInviteBtnDone: {
    backgroundColor: '#0e5a47',
  },
  friendInviteBtnTxt: {
    color: '#1b1102',
    fontSize: 11.5,
    fontWeight: '900',
  },
  arenaHud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: 'rgba(2, 16, 13, 0.96)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.35)',
  },
  backCircleSm: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.4,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backCircleSmTxt: {
    color: '#f5d87d',
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 22,
    marginTop: -2,
  },
  playerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  playerChipActive: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(251, 191, 36, 0.65)',
  },
  playerChipOpp: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  playerChipActiveOpp: {
    backgroundColor: 'rgba(6, 182, 212, 0.16)',
    borderColor: 'rgba(34, 211, 238, 0.65)',
  },
  miniAvatarFrame: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: '#fbbf24',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarFrameOpp: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: '#22d3ee',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micDotOn: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#22c55e',
    borderWidth: 1.5,
    borderColor: '#05271f',
  },
  playerMeta: {
    alignItems: 'flex-start',
    maxWidth: 66,
  },
  playerMetaRight: {
    alignItems: 'flex-end',
    maxWidth: 72,
  },
  playerName: {
    color: '#e2e8f0',
    fontSize: 10,
    fontWeight: '700',
  },
  playerScore: {
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 18,
  },
  roundCenterPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    alignItems: 'center',
  },
  roundCenterTitle: {
    color: '#fde68a',
    fontSize: 9.5,
    fontWeight: '800',
  },
  roundCenterPts: {
    color: '#6ee7b7',
    fontSize: 11,
    fontWeight: '900',
  },
  micCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1.4,
    borderColor: 'rgba(148, 163, 184, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCircleBtnOn: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderColor: '#34d399',
  },
  micGlyph: {
    fontSize: 15,
  },
  turnBar: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(4, 24, 19, 0.9)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.24)',
    gap: 5,
  },
  turnTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  legendTxt: {
    color: '#cbd5e1',
    fontSize: 10.5,
    fontWeight: '700',
  },
  turnStatusTxt: {
    fontSize: 12,
    fontWeight: '900',
    flexShrink: 1,
    textAlign: 'right',
  },
  rotBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rotLeftTxt: {
    color: '#fde68a',
    fontSize: 10.5,
    fontWeight: '800',
    minWidth: 48,
  },
  rotTrack: {
    flex: 1,
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  rotFill: {
    height: '100%',
    borderRadius: 999,
  },
  stageTapArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#052b22',
    position: 'relative',
    paddingBottom: 62,
  },
  wheelContainer: {
    position: 'relative',
  },
  orbitGuide: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 216, 125, 0.18)',
  },
  bladeArm: {
    position: 'absolute',
    backgroundColor: '#dc2626',
    borderWidth: 1.6,
    borderColor: '#fca5a5',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 8,
  },
  bladeInnerGlow: {
    width: '72%',
    height: 2,
    backgroundColor: 'rgba(254, 226, 226, 0.7)',
    borderRadius: 1,
  },
  collisionBurst: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.5)',
    borderWidth: 3,
    borderColor: '#fef08a',
  },
  wheelHub: {
    position: 'absolute',
    backgroundColor: '#093429',
    borderWidth: 3.5,
    borderColor: '#e8c45b',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  hubTick: {
    position: 'absolute',
    right: 6,
    width: 10,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#fde68a',
  },
  hubReadout: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubDirGlyph: {
    color: 'rgba(253, 230, 138, 0.72)',
    fontSize: 16,
    fontWeight: '900',
    marginBottom: -2,
  },
  hubCountTxt: {
    color: '#ffffff',
    fontSize: 24,
    fontWeight: '900',
  },
  launcherWrap: {
    position: 'absolute',
    bottom: 12,
    alignItems: 'center',
    gap: 2,
  },
  launchArrowHead: {
    width: 0,
    height: 0,
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderBottomWidth: 13,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginBottom: 2,
  },
  readyPinShaft: {
    width: 4,
    height: 22,
    borderRadius: 2,
  },
  readyPinBall: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    marginTop: -2,
  },
  tapHintTxt: {
    fontSize: 10.5,
    fontWeight: '900',
    marginTop: 4,
    letterSpacing: 0.5,
  },
  phaseOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(2, 14, 11, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    zIndex: 900,
  },
  countdownCard: {
    paddingVertical: 20,
    paddingHorizontal: 28,
    borderRadius: 20,
    backgroundColor: 'rgba(5, 34, 27, 0.96)',
    borderWidth: 2,
    borderColor: '#f5d87d',
    alignItems: 'center',
    gap: 6,
  },
  countdownRound: {
    color: '#fde68a',
    fontSize: 13,
    fontWeight: '800',
  },
  countdownNum: {
    color: '#ffffff',
    fontSize: 52,
    fontWeight: '900',
    lineHeight: 58,
  },
  countdownMeta: {
    color: '#fca5a5',
    fontSize: 13,
    fontWeight: '800',
  },
  roundOverCard: {
    width: '90%',
    maxWidth: 320,
    padding: 18,
    borderRadius: 20,
    backgroundColor: 'rgba(5, 34, 27, 0.97)',
    borderWidth: 2,
    borderColor: '#e8c45b',
    alignItems: 'center',
    gap: 6,
  },
  roundOverEmoji: {
    fontSize: 40,
  },
  roundOverReason: {
    color: '#fca5a5',
    fontSize: 12.5,
    fontWeight: '900',
  },
  roundOverTitle: {
    color: '#fde68a',
    fontSize: 15.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  roundOverSub: {
    color: '#cfe3da',
    fontSize: 11.5,
    fontWeight: '700',
  },
  finishCard: {
    width: '92%',
    maxWidth: 340,
    padding: 20,
    borderRadius: 22,
    backgroundColor: 'rgba(4, 30, 24, 0.98)',
    borderWidth: 2,
    borderColor: '#e8c45b',
    alignItems: 'center',
    gap: 10,
  },
  finishEmoji: {
    fontSize: 44,
  },
  finishTitle: {
    color: '#fde68a',
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
  },
  finishScoresRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: 8,
    marginVertical: 4,
  },
  finishScoreBox: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(2, 14, 11, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    alignItems: 'center',
    gap: 2,
  },
  finishScoreLbl: {
    color: '#cfe3da',
    fontSize: 11.5,
    fontWeight: '800',
  },
  finishScoreVal: {
    fontSize: 28,
    fontWeight: '900',
  },
  finishVs: {
    color: '#f5d87d',
    fontSize: 12,
    fontWeight: '900',
  },
  finishExitBtn: {
    width: '100%',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    alignItems: 'center',
  },
  finishExitTxt: {
    color: '#fde68a',
    fontSize: 13.5,
    fontWeight: '800',
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 20,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(2, 18, 14, 0.94)',
    borderWidth: 1,
    borderColor: '#f5d87d',
    alignItems: 'center',
    zIndex: 1200,
  },
  toastTxt: {
    color: '#fde68a',
    fontSize: 12.5,
    fontWeight: '800',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  sheetCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    backgroundColor: '#062c24',
    borderWidth: 1.8,
    borderColor: '#e0bf6a',
    padding: 16,
    gap: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    color: '#fde68a',
    fontSize: 15,
    fontWeight: '900',
  },
  sheetCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 216, 125, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCloseTxt: {
    color: '#fde68a',
    fontSize: 13,
    fontWeight: '900',
  },
  shareTarget: {
    alignItems: 'center',
    width: 58,
    gap: 4,
  },
  shareTargetCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#0e5a47',
    borderWidth: 1,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareTargetInit: {
    color: '#fde68a',
    fontSize: 16,
    fontWeight: '900',
  },
  shareTargetLbl: {
    color: '#d8ebe2',
    fontSize: 10,
    fontWeight: '700',
  },
});

export default PinWheelDuelGame;
