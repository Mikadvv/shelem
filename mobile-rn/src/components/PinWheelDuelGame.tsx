import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Platform,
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
  pinWheelReadyNextRound,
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
const normalizeAngle = (rad: number): number => {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
};

// Shared SVG geometry constants matching server/pinWheelDuel.ts collision math:
// RIM_R=136, BALL_R=6.5 => ballHalfRad = asin(6.5/136) ≈ 2.74°, minPinGapDeg = 5.8°
const SVG_SIZE = 320;
const SVG_C = 160;
const SVG_RIM_R = 136;
const SVG_HUB_R = 24;
const SVG_BALL_R = 6.5;

function wedgeSvgPath(cx: number, cy: number, r: number, centerAngle: number, halfAngle: number): string {
  const a0 = centerAngle - halfAngle;
  const a1 = centerAngle + halfAngle;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy + r * Math.sin(a1);
  const largeArc = halfAngle * 2 > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

// High-contrast colors matching the reference wheel (Seat 0 = Orange, Seat 1 = Sky Blue)
// Ball border matches shaft/head color cleanly with zero contrasting outline.
const SEAT_COLORS = [
  { shaft: '#f97316', head: '#f97316', border: '#f97316', glow: 'rgba(249, 115, 22, 0.7)' },
  { shaft: '#0ea5e9', head: '#0ea5e9', border: '#0ea5e9', glow: 'rgba(14, 165, 233, 0.7)' },
] as const;

const AMBIENT_ITEMS = [
  { glyph: '♠', left: '8%', top: '10%', size: 28, color: '#86efac', phase: 0 },
  { glyph: '♥', left: '82%', top: '13%', size: 26, color: '#fca5a5', phase: 1 },
  { glyph: '♣', left: '13%', top: '42%', size: 24, color: '#86efac', phase: 2 },
  { glyph: '♦', left: '85%', top: '46%', size: 26, color: '#fca5a5', phase: 0.5 },
  { glyph: '🎯', left: '10%', top: '74%', size: 24, color: '#fde68a', phase: 1.5 },
  { glyph: '🏹', left: '80%', top: '78%', size: 25, color: '#fde68a', phase: 2.5 },
  { glyph: '♠', left: '48%', top: '8%', size: 22, color: '#6ee7b7', phase: 1.2 },
] as const;

function AmbientArenaBackdrop() {
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop?.(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 4200, useNativeDriver: false }),
        Animated.timing(drift, { toValue: 0, duration: 4200, useNativeDriver: false }),
      ])
    );
    loop?.start?.();
    return () => loop?.stop?.();
  }, [drift]);

  const dyA = drift.interpolate({ inputRange: [0, 1], outputRange: [-7, 7] });
  const dyB = drift.interpolate({ inputRange: [0, 1], outputRange: [7, -7] });
  const rotA = drift.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '8deg'] });
  const rotB = drift.interpolate({ inputRange: [0, 1], outputRange: ['8deg', '-8deg'] });

  return (
    <View pointerEvents="none" style={styles.ambientBackdrop}>
      {AMBIENT_ITEMS.map((item, idx) => {
        const even = idx % 2 === 0;
        return (
          <Animated.View
            key={`amb_${idx}`}
            style={{
              position: 'absolute',
              left: item.left,
              top: item.top,
              transform: [
                { translateY: even ? dyA : dyB },
                { rotate: even ? rotA : rotB },
              ],
            }}
          >
            <Text
              style={[
                styles.ambientGlyphText,
                { fontSize: item.size, color: item.color },
              ]}
            >
              {item.glyph}
            </Text>
          </Animated.View>
        );
      })}
    </View>
  );
}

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
  const [roundOverSec, setRoundOverSec] = useState(15);
  const [nextRoundBusy, setNextRoundBusy] = useState(false);
  const [wheelAngleRad, setWheelAngleRad] = useState(0);
  const [rotationsLeft, setRotationsLeft] = useState(3);
  const [arenaSize, setArenaSize] = useState({ w: 360, h: 420 });
  const [inspectBusy, setInspectBusy] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [pendingPin, setPendingPin] = useState<{ angle: number; seat: 0 | 1 } | null>(null);
  const [revealResultOverlay, setRevealResultOverlay] = useState(true);

  const roomRef = useRef<PinWheelRoomView | null>(null);
  roomRef.current = room;
  const versionRef = useRef(0);
  const serverOffsetRef = useRef(0);
  const bestRttRef = useRef(Infinity);
  const clockRoomIdRef = useRef<string | null>(null);
  const wheelAnchorRef = useRef<{
    roomId: string;
    round: number;
    startPerfMs: number;
    startAngle: number;
    speed: number;
  } | null>(null);
  const mountedRef = useRef(true);
  const waitAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shootRecoilAnim = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const zoomScaleAnim = useRef(new Animated.Value(0.65)).current;
  const frozenAngleRef = useRef(0);
  const liveWheelAngleRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const syncClockOffset = useCallback((serverTime: number | undefined, sentAtMs?: number) => {
    if (!serverTime || !Number.isFinite(serverTime)) return;
    const now = Date.now();
    if (typeof sentAtMs === 'number' && Number.isFinite(sentAtMs)) {
      const rtt = Math.max(0, now - sentAtMs);
      // Ignore severely jittered packets so the clock never jumps backward/forward mid-match
      if (bestRttRef.current < Infinity && rtt > Math.max(bestRttRef.current * 2.2, 650)) {
        return;
      }
      const estimatedOffset = serverTime - (sentAtMs + rtt / 2);
      if (bestRttRef.current === Infinity || rtt <= bestRttRef.current) {
        bestRttRef.current = rtt;
        serverOffsetRef.current = estimatedOffset;
      } else {
        // Gentle smoothing toward fresher good samples (prevents sudden jumps)
        serverOffsetRef.current = serverOffsetRef.current * 0.85 + estimatedOffset * 0.15;
      }
    } else if (bestRttRef.current === Infinity) {
      serverOffsetRef.current = serverTime - now;
    }
  }, []);

  const applyRoom = useCallback((next: PinWheelRoomView, sentAtMs?: number) => {
    const prev = roomRef.current;
    const isNewRoom = !prev || prev.id !== next.id;
    if (!isNewRoom && (next.version || 0) < versionRef.current) {
      // Drop stale out-of-order responses so wheel/state never roll back
      return;
    }
    if (isNewRoom) {
      clockRoomIdRef.current = next.id;
      bestRttRef.current = Infinity;
      wheelAnchorRef.current = null;
      versionRef.current = next.version || 0;
    } else {
      versionRef.current = Math.max(versionRef.current, next.version || 0);
    }
    syncClockOffset(next.serverTime, sentAtMs);
    roomRef.current = next;
    setRoom(next);
  }, [syncClockOffset]);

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

  // 15s between-round rest countdown synced with server timestamp
  useEffect(() => {
    if (!room || room.phase !== 'round_over' || !room.roundOverEndsAt) {
      setNextRoundBusy(false);
      return;
    }
    const tick = () => {
      const serverNow = Date.now() + serverOffsetRef.current;
      const leftMs = room.roundOverEndsAt - serverNow;
      setRoundOverSec(Math.max(0, Math.ceil(leftMs / 1000)));
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [room?.phase, room?.roundOverEndsAt]);

  // Smooth 60fps monotonic wheel rotation anchored via performance.now()
  // so network latency spikes or new pin packets NEVER jump or teleport the wheel!
  useEffect(() => {
    if (!room) return;
    if (room.phase === 'countdown') {
      setPendingPin(null);
      wheelAnchorRef.current = null;
      setWheelAngleRad(room.baseAngle);
      frozenAngleRef.current = room.baseAngle;
      liveWheelAngleRef.current = room.baseAngle;
      setRotationsLeft(room.rotationLimit);
      return;
    }
    if (room.phase === 'round_over' || room.phase === 'finished') {
      setPendingPin(null);
      wheelAnchorRef.current = null;
      if (room.lastCollisionAngle !== null) {
        const target = Math.PI / 2 - room.lastCollisionAngle;
        const start = frozenAngleRef.current;
        // Ease along the shortest angular delta instead of teleporting instantaneously
        let delta = (target - start) % TWO_PI;
        if (delta > Math.PI) delta -= TWO_PI;
        if (delta < -Math.PI) delta += TWO_PI;
        if (Math.abs(delta) < 0.01) {
          setWheelAngleRad(target);
          frozenAngleRef.current = target;
          liveWheelAngleRef.current = target;
          return;
        }
        const animStart = performance.now();
        const animMs = 180;
        let settleRaf = 0;
        const settleTick = (nowPerf: number) => {
          const p = Math.min(1, (nowPerf - animStart) / animMs);
          const eased = 1 - (1 - p) * (1 - p);
          const cur = start + delta * eased;
          frozenAngleRef.current = cur;
          liveWheelAngleRef.current = cur;
          setWheelAngleRad(cur);
          if (p < 1) {
            settleRaf = requestAnimationFrame(settleTick);
          }
        };
        settleRaf = requestAnimationFrame(settleTick);
        return () => cancelAnimationFrame(settleRaf);
      }
      setWheelAngleRad(frozenAngleRef.current);
      return;
    }
    if (room.phase !== 'playing') return;

    // Establish monotonic phase anchor ONCE per (roomId, round) — never reset mid-round
    if (
      !wheelAnchorRef.current ||
      wheelAnchorRef.current.roomId !== room.id ||
      wheelAnchorRef.current.round !== room.round
    ) {
      const serverNow = Date.now() + serverOffsetRef.current;
      const elapsedSec = Math.max(0, (serverNow - room.roundStartsAt) / 1000);
      const startAngle = room.baseAngle + room.speedRadPerSec * elapsedSec;
      wheelAnchorRef.current = {
        roomId: room.id,
        round: room.round,
        startPerfMs: performance.now(),
        startAngle,
        speed: room.speedRadPerSec,
      };
    }

    let rafId = 0;
    const tick = (nowPerf: number) => {
      const r = roomRef.current;
      const anchor = wheelAnchorRef.current;
      if (!r || r.phase !== 'playing' || !anchor) return;
      const dtSec = Math.max(0, (nowPerf - anchor.startPerfMs) / 1000);
      const nextAngle = anchor.startAngle + anchor.speed * dtSec;
      frozenAngleRef.current = nextAngle;
      liveWheelAngleRef.current = nextAngle;
      setWheelAngleRad(nextAngle);

      const serverNow = Date.now() + serverOffsetRef.current;
      const oneTurnMs = (TWO_PI / Math.max(0.4, Math.abs(anchor.speed))) * 1000;
      const leftMs = Math.max(0, r.turnDeadlineAt - serverNow);
      setRotationsLeft(Math.min(r.rotationLimit, leftMs / oneTurnMs));

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [room?.id, room?.phase, room?.round, room?.roundStartsAt, room?.baseAngle, room?.speedRadPerSec, room?.lastCollisionAngle, room?.rotationLimit]);

  // Show circular zoomed collision view for ~2.8s before presenting round/match result card
  useEffect(() => {
    if (!room) {
      setRevealResultOverlay(true);
      return;
    }
    const hasCollision =
      (room.phase === 'round_over' || room.phase === 'finished') &&
      room.lastCollisionAngle !== null;
    if (!hasCollision) {
      setRevealResultOverlay(true);
      return;
    }
    setRevealResultOverlay(false);
    zoomScaleAnim.setValue(0.62);
    Animated.spring(zoomScaleAnim, {
      toValue: 1,
      friction: 6,
      tension: 85,
      useNativeDriver: false,
    }).start();

    const timer = setTimeout(() => {
      if (mountedRef.current) setRevealResultOverlay(true);
    }, 2800);
    return () => clearTimeout(timer);
  }, [room?.id, room?.phase, room?.round, room?.lastCollisionAngle, zoomScaleAnim]);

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
      const sentAtMs = Date.now();
      const res = await pinWheelMatchmake();
      applyRoom(res.room, sentAtMs);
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
      const sentAtMs = Date.now();
      const res = await pinWheelCreateRoom();
      applyRoom(res.room, sentAtMs);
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
      const sentAtMs = Date.now();
      const res = await pinWheelStartPracticeBot();
      applyRoom(res.room, sentAtMs);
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
      const sentAtMs = Date.now();
      const res = await pinWheelJoinRoom({ inviteCode: clean });
      applyRoom(res.room, sentAtMs);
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
    const sentAtMs = Date.now();
    void pinWheelSetMic(room.id, next)
      .then((res) => {
        if (mountedRef.current) applyRoom(res.room, sentAtMs);
      })
      .catch(() => {});
  };

  const handleShoot = useCallback(() => {
    const r = roomRef.current;
    if (!r || r.phase !== 'playing' || r.turnUserId !== user.userId || shooting) return;

    // Read exact live wheel angle at the instant of tap so the pin sticks
    // EXACTLY where the archer's golden arrow tip points on the outer rim!
    const exactLocalAngle = normalizeAngle(Math.PI / 2 - liveWheelAngleRef.current);
    const meState = r.players.find((p) => p.userId === user.userId);
    const seat: 0 | 1 = meState?.seat ?? 0;

    setShooting(true);
    setPendingPin({ angle: exactLocalAngle, seat });
    triggerShootRecoil();
    try {
      (globalThis as { navigator?: { vibrate?: (ms: number) => void } }).navigator?.vibrate?.(18);
    } catch {
      // ignore
    }
    const sentAtMs = Date.now();
    void pinWheelShoot(r.id, r.round, exactLocalAngle)
      .then((res) => {
        if (!mountedRef.current) return;
        setPendingPin(null);
        applyRoom(res.room, sentAtMs);
        if (res.outcome === 'hit_blade' || res.outcome === 'hit_pin') {
          triggerShake();
          try {
            (globalThis as { navigator?: { vibrate?: (ms: number) => void } }).navigator?.vibrate?.(80);
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        if (mountedRef.current) setPendingPin(null);
      })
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

  const handleNextRound = async () => {
    if (!room || room.phase !== 'round_over' || nextRoundBusy) return;
    setNextRoundBusy(true);
    try {
      const sentAtMs = Date.now();
      const res = await pinWheelReadyNextRound(room.id);
      applyRoom(res.room, sentAtMs);
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kpin_err_generic'));
    } finally {
      if (mountedRef.current) setNextRoundBusy(false);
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

  // Responsive wheel geometry matched to exact SVG box (320x320) & larger/lower archer (520x709)
  const wheelGeom = useMemo(() => {
    const archerH = Math.max(122, Math.min(168, Math.round(arenaSize.h * 0.34)));
    const archerW = Math.round(archerH * (520 / 709));
    const availH = arenaSize.h - archerH - 14;
    const minDim = Math.min(arenaSize.w - 20, availH);
    const boxSize = Math.max(196, Math.min(312, Math.round(minDim)));
    const scale = boxSize / SVG_SIZE;
    const half = boxSize / 2;
    const rimR = SVG_RIM_R * scale;
    const hubR = SVG_HUB_R * scale;
    const ballR = SVG_BALL_R * scale;
    return { boxSize, half, rimR, hubR, ballR, archerH, archerW, scale };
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
            <Image
              source={{ uri: uiAsset('/brand/tjoker-archer.webp'), cache: 'force-cache' }}
              style={{ width: 112, height: 96, marginBottom: 2 }}
              resizeMode="contain"
            />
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
  const nextRoundVotes = room.nextRoundVotes || [];
  const iVotedNextRound = nextRoundVotes.includes(user.userId);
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
          style={[styles.stageTapArea, { justifyContent: 'flex-end', paddingBottom: 6 }]}
        >
        <AmbientArenaBackdrop />
        <View style={styles.wheelStageCol}>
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
            {Platform.OS === 'web' ? (
              <svg
                width={wheelGeom.boxSize}
                height={wheelGeom.boxSize}
                viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
                style={{ display: 'block', pointerEvents: 'none' }}
              >
                <defs>
                  {/* Seamless repeating card-suit pattern (♠ ♥ ♣ ♦) filling blocked wedges & center hub */}
                  <pattern
                    id="pinBlockedTex"
                    width="32"
                    height="32"
                    patternUnits="userSpaceOnUse"
                  >
                    <rect width="32" height="32" fill="#14532d" />
                    {/* Spade (top-left) */}
                    <path
                      d="M8 3.2 C6.4 5.3 3.8 6.8 3.8 8.9 C3.8 10.2 4.8 11 5.9 11 C6.6 11 7.2 10.6 7.5 10.1 L6.7 12.6 L9.3 12.6 L8.5 10.1 C8.8 10.6 9.4 11 10.1 11 C11.2 11 12.2 10.2 12.2 8.9 C12.2 6.8 9.6 5.3 8 3.2 Z"
                      fill="#22c55e"
                      fillOpacity="0.42"
                    />
                    {/* Heart (top-right) */}
                    <path
                      d="M24 12.5 C24 12.5 19.6 9.6 19.6 6.7 C19.6 5.1 20.8 4 22.1 4 C23 4 23.6 4.5 24 5.2 C24.4 4.5 25 4 25.9 4 C27.2 4 28.4 5.1 28.4 6.7 C28.4 9.6 24 12.5 24 12.5 Z"
                      fill="#22c55e"
                      fillOpacity="0.42"
                    />
                    {/* Club (bottom-left) */}
                    <g fill="#22c55e" fillOpacity="0.42">
                      <circle cx="8" cy="21.4" r="2" />
                      <circle cx="5.7" cy="24.2" r="2" />
                      <circle cx="10.3" cy="24.2" r="2" />
                      <path d="M7.3 24.4 L6.7 28.6 L9.3 28.6 L8.7 24.4 Z" />
                    </g>
                    {/* Diamond (bottom-right) */}
                    <path
                      d="M24 19.2 L28.1 24 L24 28.8 L19.9 24 Z"
                      fill="#22c55e"
                      fillOpacity="0.42"
                    />
                  </pattern>
                </defs>

                {/* Open dark wheel field */}
                <circle
                  cx={SVG_C}
                  cy={SVG_C}
                  r={SVG_RIM_R}
                  fill="#020c09"
                />

                {/* Rotating wheel group: seamless suit-textured wedges & hub, thin shafts, rim ring, balls on top */}
                <g transform={`rotate(${spinDeg.toFixed(3)} ${SVG_C} ${SVG_C})`}>
                  {/* Sharp blocked wedges reaching flush to outer rim (no seam stroke) */}
                  {room.blades.map((blade, idx) => (
                    <path
                      key={`wedge_${idx}`}
                      d={wedgeSvgPath(SVG_C, SVG_C, SVG_RIM_R, blade.angle, blade.halfAngle)}
                      fill="url(#pinBlockedTex)"
                      stroke="none"
                    />
                  ))}

                  {/* Pin shafts from center hub to outer circumference */}
                  {room.pins.map((pin) => {
                    const c = SEAT_COLORS[pin.seat];
                    const tx = SVG_C + SVG_RIM_R * Math.cos(pin.angle);
                    const ty = SVG_C + SVG_RIM_R * Math.sin(pin.angle);
                    return (
                      <line
                        key={`shaft_${pin.id}`}
                        x1={SVG_C}
                        y1={SVG_C}
                        x2={tx}
                        y2={ty}
                        stroke={c.shaft}
                        strokeWidth="2.3"
                      />
                    );
                  })}

                  {/* Optimistic pending shot shaft for zero-latency feel */}
                  {pendingPin ? (
                    <line
                      x1={SVG_C}
                      y1={SVG_C}
                      x2={SVG_C + SVG_RIM_R * Math.cos(pendingPin.angle)}
                      y2={SVG_C + SVG_RIM_R * Math.sin(pendingPin.angle)}
                      stroke={SEAT_COLORS[pendingPin.seat].shaft}
                      strokeWidth="2.3"
                      opacity={0.92}
                    />
                  ) : null}

                  {/* Colliding losing shaft */}
                  {room.lastCollisionAngle !== null && (room.phase === 'round_over' || room.phase === 'finished') ? (
                    <line
                      x1={SVG_C}
                      y1={SVG_C}
                      x2={SVG_C + SVG_RIM_R * Math.cos(room.lastCollisionAngle)}
                      y2={SVG_C + SVG_RIM_R * Math.sin(room.lastCollisionAngle)}
                      stroke="#ef4444"
                      strokeWidth="2.8"
                    />
                  ) : null}

                  {/* Seamless center hub sharing the EXACT same suit pattern texture (no border, no text) */}
                  <circle
                    cx={SVG_C}
                    cy={SVG_C}
                    r={SVG_HUB_R}
                    fill="url(#pinBlockedTex)"
                  />

                  {/* Outer circumference ring matching blocked wedges background (#14532d) drawn BELOW pin tail balls */}
                  <circle
                    cx={SVG_C}
                    cy={SVG_C}
                    r={SVG_RIM_R}
                    fill="none"
                    stroke="#14532d"
                    strokeWidth="2.8"
                  />

                  {/* Topmost layer: pin tail balls (same color border/fill, sitting cleanly above the outer ring) */}
                  {room.pins.map((pin) => {
                    const c = SEAT_COLORS[pin.seat];
                    const tx = SVG_C + SVG_RIM_R * Math.cos(pin.angle);
                    const ty = SVG_C + SVG_RIM_R * Math.sin(pin.angle);
                    return (
                      <circle
                        key={`ball_${pin.id}`}
                        cx={tx}
                        cy={ty}
                        r={SVG_BALL_R}
                        fill={c.head}
                        stroke={c.head}
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Optimistic pending shot tail ball */}
                  {pendingPin ? (
                    <circle
                      cx={SVG_C + SVG_RIM_R * Math.cos(pendingPin.angle)}
                      cy={SVG_C + SVG_RIM_R * Math.sin(pendingPin.angle)}
                      r={SVG_BALL_R}
                      fill={SEAT_COLORS[pendingPin.seat].head}
                      stroke={SEAT_COLORS[pendingPin.seat].head}
                      strokeWidth="1"
                      opacity={0.92}
                    />
                  ) : null}

                  {/* Colliding losing tail ball + crisp red impact ring */}
                  {room.lastCollisionAngle !== null && (room.phase === 'round_over' || room.phase === 'finished') ? (
                    (() => {
                      const colSeat: 0 | 1 = room.lastCollisionSeat ?? 0;
                      const c = SEAT_COLORS[colSeat];
                      const tx = SVG_C + SVG_RIM_R * Math.cos(room.lastCollisionAngle);
                      const ty = SVG_C + SVG_RIM_R * Math.sin(room.lastCollisionAngle);
                      return (
                        <g>
                          <circle cx={tx} cy={ty} r={SVG_BALL_R + 1} fill={c.head} stroke="#ef4444" strokeWidth="2.4" />
                          <circle cx={tx} cy={ty} r={16} fill="rgba(239,68,68,0.28)" stroke="#fef08a" strokeWidth="2.2" />
                        </g>
                      );
                    })()
                  ) : null}
                </g>
              </svg>
            ) : (
              /* Fallback View wheel for native non-web builds */
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: wheelGeom.half - wheelGeom.rimR,
                  top: wheelGeom.half - wheelGeom.rimR,
                  width: wheelGeom.rimR * 2,
                  height: wheelGeom.rimR * 2,
                  borderRadius: wheelGeom.rimR,
                  backgroundColor: '#020c09',
                  borderWidth: 2.5,
                  borderColor: '#14532d',
                }}
              />
            )}

            {/* Exact 6 o'clock aim dot ON the outer rim right above the archer's arrow tip */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: wheelGeom.half - 4,
                top: wheelGeom.half + wheelGeom.rimR - 4,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: isMyTurn ? myColor.head : 'rgba(226,232,240,0.45)',
                borderWidth: 1.5,
                borderColor: '#ffffff',
                opacity: room.phase === 'playing' ? 1 : 0.45,
              }}
            />
          </Animated.View>

          {/* Subtle vertical sightline connecting the rim 6 o'clock dot straight down to the arrow tip */}
          <View
            pointerEvents="none"
            style={{
              width: 2,
              height: 10,
              marginTop: -(wheelGeom.half - wheelGeom.rimR) + 4,
              backgroundColor: isMyTurn ? myColor.head : 'rgba(226,232,240,0.3)',
              borderRadius: 1,
            }}
          />

          {/* Tjoker Archer shoot character — arrow tip is symmetrically centered at EXACT 50.0% X! */}
          <Animated.View
            style={[
              styles.archerTapWrap,
              {
                opacity: isMyTurn || room.phase !== 'playing' ? 1 : 0.58,
                transform: [{ translateY: shootRecoilAnim }],
              },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={handleShoot}
              style={{ alignItems: 'center' }}
              accessibilityLabel={t('kpin_tap_to_shoot')}
            >
              <Image
                source={{ uri: uiAsset('/brand/tjoker-archer-aim.webp'), cache: 'force-cache' }}
                style={{ width: wheelGeom.archerW, height: wheelGeom.archerH }}
                resizeMode="contain"
              />
            </TouchableOpacity>
          </Animated.View>
        </View>
        </TouchableOpacity>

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

        {/* Optical Circular Collision Zoom before announcing loss */}
        {!revealResultOverlay &&
        (room.phase === 'round_over' || room.phase === 'finished') &&
        room.lastCollisionAngle !== null ? (
          <View pointerEvents="none" style={styles.zoomOverlayWrap}>
            <Animated.View
              style={[
                styles.zoomCircleLens,
                { transform: [{ scale: zoomScaleAnim }] },
              ]}
            >
              {Platform.OS === 'web' ? (
                <svg
                  width={168}
                  height={168}
                  viewBox="104 236 112 112"
                  style={{ display: 'block', pointerEvents: 'none' }}
                >
                  <defs>
                    <pattern
                      id="pinZoomBlockedTex"
                      width="32"
                      height="32"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect width="32" height="32" fill="#14532d" />
                      <path
                        d="M8 3.2 C6.4 5.3 3.8 6.8 3.8 8.9 C3.8 10.2 4.8 11 5.9 11 C6.6 11 7.2 10.6 7.5 10.1 L6.7 12.6 L9.3 12.6 L8.5 10.1 C8.8 10.6 9.4 11 10.1 11 C11.2 11 12.2 10.2 12.2 8.9 C12.2 6.8 9.6 5.3 8 3.2 Z"
                        fill="#22c55e"
                        fillOpacity="0.42"
                      />
                      <path
                        d="M24 12.5 C24 12.5 19.6 9.6 19.6 6.7 C19.6 5.1 20.8 4 22.1 4 C23 4 23.6 4.5 24 5.2 C24.4 4.5 25 4 25.9 4 C27.2 4 28.4 5.1 28.4 6.7 C28.4 9.6 24 12.5 24 12.5 Z"
                        fill="#22c55e"
                        fillOpacity="0.42"
                      />
                      <g fill="#22c55e" fillOpacity="0.42">
                        <circle cx="8" cy="21.4" r="2" />
                        <circle cx="5.7" cy="24.2" r="2" />
                        <circle cx="10.3" cy="24.2" r="2" />
                        <path d="M7.3 24.4 L6.7 28.6 L9.3 28.6 L8.7 24.4 Z" />
                      </g>
                      <path
                        d="M24 19.2 L28.1 24 L24 28.8 L19.9 24 Z"
                        fill="#22c55e"
                        fillOpacity="0.42"
                      />
                    </pattern>
                  </defs>
                  <rect x="0" y="0" width="320" height="360" fill="#03110d" />
                  <circle cx={SVG_C} cy={SVG_C} r={SVG_RIM_R} fill="#020c09" />
                  <g
                    transform={`rotate(${radToDeg(Math.PI / 2 - room.lastCollisionAngle).toFixed(3)} ${SVG_C} ${SVG_C})`}
                  >
                    {room.blades.map((blade, idx) => (
                      <path
                        key={`zw_${idx}`}
                        d={wedgeSvgPath(SVG_C, SVG_C, SVG_RIM_R, blade.angle, blade.halfAngle)}
                        fill="url(#pinZoomBlockedTex)"
                        stroke="none"
                      />
                    ))}
                    {room.pins.map((pin) => {
                      const c = SEAT_COLORS[pin.seat];
                      const tx = SVG_C + SVG_RIM_R * Math.cos(pin.angle);
                      const ty = SVG_C + SVG_RIM_R * Math.sin(pin.angle);
                      return (
                        <line
                          key={`zs_${pin.id}`}
                          x1={SVG_C}
                          y1={SVG_C}
                          x2={tx}
                          y2={ty}
                          stroke={c.shaft}
                          strokeWidth="2.4"
                        />
                      );
                    })}
                    <line
                      x1={SVG_C}
                      y1={SVG_C}
                      x2={SVG_C + SVG_RIM_R * Math.cos(room.lastCollisionAngle)}
                      y2={SVG_C + SVG_RIM_R * Math.sin(room.lastCollisionAngle)}
                      stroke="#ef4444"
                      strokeWidth="3"
                    />
                    <circle
                      cx={SVG_C}
                      cy={SVG_C}
                      r={SVG_RIM_R}
                      fill="none"
                      stroke="#14532d"
                      strokeWidth="2.8"
                    />
                    {room.pins.map((pin) => {
                      const c = SEAT_COLORS[pin.seat];
                      const tx = SVG_C + SVG_RIM_R * Math.cos(pin.angle);
                      const ty = SVG_C + SVG_RIM_R * Math.sin(pin.angle);
                      return (
                        <circle
                          key={`zb_${pin.id}`}
                          cx={tx}
                          cy={ty}
                          r={SVG_BALL_R}
                          fill={c.head}
                          stroke={c.head}
                          strokeWidth="1"
                        />
                      );
                    })}
                    {(() => {
                      const colSeat: 0 | 1 = room.lastCollisionSeat ?? 0;
                      const c = SEAT_COLORS[colSeat];
                      const tx = SVG_C + SVG_RIM_R * Math.cos(room.lastCollisionAngle);
                      const ty = SVG_C + SVG_RIM_R * Math.sin(room.lastCollisionAngle);
                      return (
                        <g>
                          <circle cx={tx} cy={ty} r={SVG_BALL_R + 1.2} fill={c.head} stroke="#ef4444" strokeWidth="2.4" />
                          <circle cx={tx} cy={ty} r={14} fill="rgba(239,68,68,0.28)" stroke="#fef08a" strokeWidth="2" />
                        </g>
                      );
                    })()}
                  </g>
                </svg>
              ) : (
                <Text style={styles.roundOverEmoji}>💥</Text>
              )}
            </Animated.View>
            {lastRoundRes ? (
              <View style={styles.zoomReasonPill}>
                <Text style={styles.zoomReasonTxt}>{reasonLabel(lastRoundRes.reason)}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Round Over Overlay (15s rest + mutual Next Round skip) */}
        {revealResultOverlay && room.phase === 'round_over' && lastRoundRes ? (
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
              <View style={styles.restTimerPill}>
                <Text style={styles.restTimerTxt}>
                  {t('kpin_next_round_timer', { a0: formatDigits(roundOverSec) })}
                </Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.88}
                disabled={nextRoundBusy || iVotedNextRound}
                onPress={() => void handleNextRound()}
                style={[styles.primaryGoldBtn, iVotedNextRound && { opacity: 0.72 }]}
              >
                <Text style={styles.primaryGoldBtnTxt}>
                  {iVotedNextRound
                    ? t('kpin_next_round_waiting', { a0: formatDigits(nextRoundVotes.length) })
                    : t('kpin_next_round_btn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Match Finished Overlay */}
        {revealResultOverlay && room.phase === 'finished' ? (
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
    justifyContent: 'flex-end',
    backgroundColor: '#03110d',
    position: 'relative',
    overflow: 'hidden',
  },
  ambientBackdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  ambientGlyphText: {
    opacity: 0.085,
    fontWeight: '900',
  },
  wheelStageCol: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 2,
  },
  wheelContainer: {
    position: 'relative',
  },
  archerTapWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0,
  },
  zoomOverlayWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    zIndex: 850,
    backgroundColor: 'rgba(2, 12, 9, 0.45)',
  },
  zoomCircleLens: {
    width: 168,
    height: 168,
    borderRadius: 84,
    overflow: 'hidden',
    borderWidth: 3.5,
    borderColor: '#ef4444',
    backgroundColor: '#03110d',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 18,
    elevation: 14,
  },
  zoomReasonPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(127, 29, 29, 0.92)',
    borderWidth: 1.4,
    borderColor: '#fde68a',
  },
  zoomReasonTxt: {
    color: '#fef08a',
    fontSize: 12.5,
    fontWeight: '900',
  },
  hubReadout: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubDirGlyph: {
    color: 'rgba(253, 230, 138, 0.85)',
    fontSize: 12,
    fontWeight: '900',
    marginBottom: -3,
  },
  hubCountTxt: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '900',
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
    gap: 8,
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
  restTimerPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(212, 175, 55, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    marginVertical: 2,
  },
  restTimerTxt: {
    color: '#fef08a',
    fontSize: 12.5,
    fontWeight: '900',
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
