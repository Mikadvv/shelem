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
  duelCreateRoom,
  duelInviteFriend,
  duelJoinRoom,
  duelLeaveRoom,
  duelMatchmake,
  duelReadyNextRound,
  duelRequestRematch,
  duelSetMic,
  // [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
  duelStartTestBot,
  // [DUEL-TEST-BOT END]
  duelTapCard,
  duelWaitRoom,
  fetchPublicProfile,
  type DuelCardLayout,
  type DuelPlayerState,
  type DuelRoomView,
  type DuelSuit,
} from '../api/client';
import { APP_CONFIG } from '../config/env';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { useI18n } from '../i18n';
import { SeatMediaSlot, stopSharedRawStream, useLiveSeatMedia } from '../media/LiveMediaBridge';
import { ShelemNative, type ShareTarget } from '../native/ShelemNative';
import type { FriendItem, UserAccount } from '../types';
import type { PublicPlayerInspectPayload } from './ExtraModals';
import { VoiceLevelRing } from './VoiceLevelRing';

export interface CardSpeedDuelGameProps {
  user: UserAccount;
  friends: FriendItem[];
  initialInviteCode?: string | null;
  initialRoomId?: string | null;
  onInspectPlayer?: (player: PublicPlayerInspectPayload) => void;
  onRequestAuth?: () => void;
  onClose: () => void;
}

const SUIT_GLYPH: Record<DuelSuit, string> = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

const isRedSuit = (suit: DuelSuit): boolean => suit === 'hearts' || suit === 'diamonds';

function parseCardId(cardId: string | undefined): { suit: DuelSuit; rank: string } | null {
  if (!cardId) return null;
  const idx = cardId.indexOf('_');
  if (idx <= 0) return null;
  const suit = cardId.slice(0, idx) as DuelSuit;
  const rank = cardId.slice(idx + 1);
  if (!SUIT_GLYPH[suit] || !rank) return null;
  return { suit, rank };
}

export function CardSpeedDuelGame({
  user,
  friends,
  initialInviteCode,
  initialRoomId,
  onInspectPlayer,
  onRequestAuth,
  onClose,
}: CardSpeedDuelGameProps) {
  const { t, formatDigits } = useI18n();

  const [room, setRoom] = useState<DuelRoomView | null>(null);
  const [localProgress, setLocalProgress] = useState(0);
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
  const [wrongCardId, setWrongCardId] = useState<string | null>(null);
  const [lastFlashId, setLastFlashId] = useState<string | null>(null);
  const [boardSize, setBoardSize] = useState({ w: 360, h: 420 });
  const [inspectBusy, setInspectBusy] = useState(false);

  const roomRef = useRef<DuelRoomView | null>(null);
  roomRef.current = room;
  const versionRef = useRef(0);
  const localProgressRef = useRef(0);
  localProgressRef.current = localProgress;
  const serverOffsetRef = useRef(0);
  const mountedRef = useRef(true);
  const waitAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrongTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeAnim = useRef(new Animated.Value(0)).current;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const applyRoom = useCallback(
    (next: DuelRoomView, resetLocalIfRoundChanged = true) => {
      const prev = roomRef.current;
      if (next.serverTime) {
        serverOffsetRef.current = next.serverTime - Date.now();
      }
      versionRef.current = Math.max(versionRef.current, next.version || 0);
      roomRef.current = next;
      setRoom(next);

      const meState = next.players.find((p) => p.userId === user.userId);
      if (meState) {
        if (
          resetLocalIfRoundChanged &&
          (!prev || prev.id !== next.id || prev.round !== next.round || next.phase === 'countdown')
        ) {
          localProgressRef.current = meState.progress;
          setLocalProgress(meState.progress);
        } else if (meState.progress > localProgressRef.current) {
          localProgressRef.current = meState.progress;
          setLocalProgress(meState.progress);
        }
      }
    },
    [user.userId]
  );

  // Real WebRTC audio-only voice chat shared between the two duelists
  const voiceRoomId = room && room.players.length >= 2 ? `duel_${room.id}` : null;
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
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      stopSharedRawStream(user.userId);
    };
  }, [user.userId]);

  // Auto-join from deep link (?duel=CODE) or accepted in-app invite notification
  useEffect(() => {
    if (user.isGuest) return;
    if (initialRoomId) {
      setBusy(true);
      void duelJoinRoom({ roomId: initialRoomId })
        .then((res) => {
          if (mountedRef.current) applyRoom(res.room);
        })
        .catch((err) => {
          if (mountedRef.current) setErrorMsg(err instanceof Error ? err.message : t('kduel_err_generic'));
        })
        .finally(() => {
          if (mountedRef.current) setBusy(false);
        });
    } else if (initialInviteCode) {
      setBusy(true);
      void duelJoinRoom({ inviteCode: initialInviteCode.trim().toUpperCase() })
        .then((res) => {
          if (mountedRef.current) applyRoom(res.room);
        })
        .catch((err) => {
          if (mountedRef.current) setErrorMsg(err instanceof Error ? err.message : t('kduel_err_generic'));
        })
        .finally(() => {
          if (mountedRef.current) setBusy(false);
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomId, initialInviteCode, user.isGuest]);

  // Long-poll loop for instant server-authoritative updates
  useEffect(() => {
    const roomId = room?.id;
    if (!roomId) return;
    let active = true;

    const loop = async () => {
      while (active && mountedRef.current) {
        const controller = new AbortController();
        waitAbortRef.current = controller;
        try {
          const res = await duelWaitRoom(roomId, versionRef.current, controller.signal);
          if (!active || !mountedRef.current) break;
          if (res.gone) {
            setRoom(null);
            roomRef.current = null;
            setErrorMsg(t('kduel_err_generic'));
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

  // Countdown tick display synced with server timestamp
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

  const handleCloseAndLeave = useCallback(() => {
    const currentRoomId = roomRef.current?.id;
    waitAbortRef.current?.abort();
    stopSharedRawStream(user.userId);
    setMicOn(false);
    if (currentRoomId) {
      void duelLeaveRoom(currentRoomId).catch(() => {});
    }
    onClose();
  }, [onClose, user.userId]);

  const handleLeaveLobbyRoom = useCallback(() => {
    const currentRoomId = roomRef.current?.id;
    waitAbortRef.current?.abort();
    stopSharedRawStream(user.userId);
    setMicOn(false);
    if (currentRoomId) {
      void duelLeaveRoom(currentRoomId).catch(() => {});
    }
    roomRef.current = null;
    versionRef.current = 0;
    setRoom(null);
    setLocalProgress(0);
    localProgressRef.current = 0;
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
      const res = await duelMatchmake();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kduel_err_generic'));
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
      const res = await duelCreateRoom();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kduel_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  // [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
  const handleStartTestBot = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await duelStartTestBot();
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kduel_err_generic'));
    } finally {
      setBusy(false);
    }
  };
  // [DUEL-TEST-BOT END]

  const handleJoinByCode = async () => {
    if (user.isGuest) {
      onRequestAuth?.();
      return;
    }
    const clean = joinCode.trim().toUpperCase();
    if (!clean) {
      setErrorMsg(t('kduel_err_code'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await duelJoinRoom({ inviteCode: clean });
      applyRoom(res.room);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : t('kduel_err_generic'));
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
        showToast(t('kduel_mic_denied'));
        return;
      }
    }
    setMicOn(next);
    void duelSetMic(room.id, next)
      .then((res) => {
        if (mountedRef.current) applyRoom(res.room, false);
      })
      .catch(() => {});
  };

  const triggerShake = useCallback(() => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -7, duration: 40, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 7, duration: 50, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: -4, duration: 40, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 40, useNativeDriver: false }),
    ]).start();
  }, [shakeAnim]);

  const handleCardTap = useCallback(
    (card: DuelCardLayout) => {
      const r = roomRef.current;
      if (!r || r.phase !== 'playing') return;
      const expectedId = r.sequence[localProgressRef.current];
      if (!expectedId) return;

      if (card.id === expectedId) {
        // Optimistic instant clear for ultra-snappy duel feel
        const nextIdx = localProgressRef.current + 1;
        localProgressRef.current = nextIdx;
        setLocalProgress(nextIdx);
        setLastFlashId(card.id);
        try {
          (globalThis as { navigator?: { vibrate?: (ms: number) => void } }).navigator?.vibrate?.(14);
        } catch {
          // ignore
        }
        void duelTapCard(r.id, r.round, card.id)
          .then((res) => {
            if (!mountedRef.current) return;
            if (!res.accepted) {
              const meState = res.room.players.find((p) => p.userId === user.userId);
              if (meState) {
                localProgressRef.current = meState.progress;
                setLocalProgress(meState.progress);
              }
            }
            applyRoom(res.room, false);
          })
          .catch(() => {});
      } else {
        setWrongCardId(card.id);
        if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
        wrongTimerRef.current = setTimeout(() => setWrongCardId(null), 260);
        triggerShake();
        try {
          (globalThis as { navigator?: { vibrate?: (ms: number) => void } }).navigator?.vibrate?.(40);
        } catch {
          // ignore
        }
        void duelTapCard(r.id, r.round, card.id).catch(() => {});
      }
    },
    [applyRoom, triggerShake, user.userId]
  );

  const handleRematch = async () => {
    if (!room) return;
    setBusy(true);
    try {
      const res = await duelRequestRematch(room.id);
      applyRoom(res.room);
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kduel_err_generic'));
    } finally {
      setBusy(false);
    }
  };

  const handleNextRound = async () => {
    if (!room || room.phase !== 'round_over' || nextRoundBusy) return;
    setNextRoundBusy(true);
    try {
      const res = await duelReadyNextRound(room.id);
      applyRoom(res.room);
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kduel_err_generic'));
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
    ? `${APP_CONFIG.WEB_APP_URL}/?duel=${encodeURIComponent(room.inviteCode)}`
    : '';
  const shareMessage = room
    ? t('kduel_share_msg', { a0: room.inviteCode, a1: shareLink })
    : '';

  const handleShareTo = async (packageName?: string | null) => {
    if (!room) return;
    const ok = await ShelemNative.shareText({
      packageName: packageName || null,
      title: t('kduel_share_btn'),
      text: shareMessage,
    });
    if (!ok) {
      void ShelemNative.setClipboard(shareMessage);
      showToast(t('kduel_copied'));
    }
  };

  const handleCopyLink = async () => {
    if (!room) return;
    const ok = await ShelemNative.setClipboard(shareMessage);
    showToast(ok ? t('kduel_copied') : t('kduel_err_generic'));
  };

  const handleInviteFriend = async (friend: FriendItem) => {
    if (!room) return;
    try {
      await duelInviteFriend(room.id, { userId: friend.id, handle: friend.handle });
      setInvitedIds((prev) => ({ ...prev, [friend.id]: true }));
      showToast(t('kduel_invited'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : t('kduel_err_generic'));
    }
  };

  const handleInspectOpponent = async (opp: DuelPlayerState | undefined) => {
    if (!opp || !onInspectPlayer || inspectBusy) return;
    // [DUEL-TEST-BOT START] Avoid 404 profile lookup for the temporary test bot
    if (opp.userId.startsWith('bot_duel_')) {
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
        bio: t('kduel_bot_bio'),
      });
      return;
    }
    // [DUEL-TEST-BOT END]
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
  const oppRemotePeer = opponent ? liveMedia.remotePeerByUserId.get(opponent.userId) : undefined;
  const oppAudioLevel = oppRemotePeer ? Number(liveMedia.audioLevels[oppRemotePeer.peerId] || 0) : 0;

  const clearedSet = useMemo(() => {
    const s = new Set<string>();
    if (!room) return s;
    for (let i = 0; i < localProgress && i < room.sequence.length; i += 1) {
      s.add(room.sequence[i]);
    }
    return s;
  }, [room, localProgress]);

  const targetCardInfo = useMemo(() => {
    if (!room || room.phase !== 'playing') return null;
    return parseCardId(room.sequence[localProgress]);
  }, [room, localProgress]);

  const suitProgress = useMemo(() => {
    if (!room) return [];
    return room.suits.map((suit, idx) => {
      const start = idx * 13;
      const done = Math.max(0, Math.min(13, localProgress - start));
      return { suit, done, total: 13 };
    });
  }, [room, localProgress]);

  // Dynamic card dimensions based on current round density & measured felt board
  const cardDims = useMemo(() => {
    const total = room?.totalCards || 13;
    const baseScale = Math.min(1.08, Math.max(0.84, boardSize.w / 370));
    if (total <= 13) return { w: Math.round(52 * baseScale), h: Math.round(72 * baseScale), rankFs: 16, suitFs: 20 };
    if (total <= 26) return { w: Math.round(44 * baseScale), h: Math.round(61 * baseScale), rankFs: 14, suitFs: 16 };
    if (total <= 39) return { w: Math.round(39 * baseScale), h: Math.round(54 * baseScale), rankFs: 12.5, suitFs: 14 };
    return { w: Math.round(35 * baseScale), h: Math.round(48 * baseScale), rankFs: 11.5, suitFs: 13 };
  }, [room?.totalCards, boardSize.w]);

  /* ---------------- RENDER: LOBBY / ENTRY ---------------- */
  if (!room) {
    return (
      <View style={styles.root}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={handleCloseAndLeave}
            activeOpacity={0.85}
            style={styles.backCircle}
            accessibilityLabel={t('kduel_exit_btn')}
          >
            <Text style={styles.backCircleTxt}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.topTitle}>{t('kduel_title')}</Text>
          <View style={styles.liveChip}>
            <Text style={styles.liveChipTxt}>{t('kduel_badge_live')}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.lobbyScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.heroCard}>
            <Image
              source={{ uri: uiAsset('/brand/tjoker-card-duel.webp'), cache: 'force-cache' }}
              style={{ width: 102, height: 90, marginBottom: 2 }}
              resizeMode="contain"
            />
            <View style={styles.heroSuitRow}>
              <Text style={[styles.heroSuit, { color: '#e2e8f0' }]}>♠</Text>
              <Text style={[styles.heroSuit, { color: '#f87171' }]}>♥</Text>
              <Text style={[styles.heroSuit, { color: '#e2e8f0' }]}>♣</Text>
              <Text style={[styles.heroSuit, { color: '#f87171' }]}>♦</Text>
            </View>
            <Text style={styles.heroTitle}>{t('kduel_title')}</Text>
            <Text style={styles.heroDesc}>{t('kduel_subtitle')}</Text>

            <View style={styles.rulesList}>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kduel_rules_r1')}</Text>
              </View>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kduel_rules_r2')}</Text>
              </View>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kduel_rules_r3')}</Text>
              </View>
              <View style={styles.rulePill}>
                <Text style={styles.rulePillTxt}>{t('kduel_rules_r4')}</Text>
              </View>
            </View>
          </View>

          {user.isGuest ? (
            <View style={styles.guestNotice}>
              <Text style={styles.guestNoticeTxt}>{t('kduel_login_required')}</Text>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => onRequestAuth?.()}
                style={styles.primaryGoldBtn}
              >
                <Text style={styles.primaryGoldBtnTxt}>{t('kduel_btn_join')}</Text>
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
                  <Text style={styles.primaryGoldBtnTxt}>⚡ {t('kduel_btn_random')}</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.88}
                disabled={busy}
                onPress={() => void handleCreateChallenge()}
                style={styles.secondaryEmeraldBtn}
              >
                <Text style={styles.secondaryEmeraldBtnTxt}>🤝 {t('kduel_btn_friend')}</Text>
              </TouchableOpacity>

              <View style={styles.joinRow}>
                <TouchableOpacity
                  activeOpacity={0.88}
                  disabled={busy}
                  onPress={() => void handleJoinByCode()}
                  style={styles.joinBtn}
                >
                  <Text style={styles.joinBtnTxt}>{t('kduel_btn_join')}</Text>
                </TouchableOpacity>
                <TextInput
                  value={joinCode}
                  onChangeText={setJoinCode}
                  placeholder={t('kduel_join_placeholder')}
                  placeholderTextColor="rgba(217,199,155,0.45)"
                  autoCapitalize="characters"
                  style={styles.joinInput}
                />
              </View>

              {/* [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md) */}
              <View style={styles.testBotWrap}>
                <TouchableOpacity
                  activeOpacity={0.86}
                  disabled={busy}
                  onPress={() => void handleStartTestBot()}
                  style={styles.testBotBtn}
                >
                  <Text style={styles.testBotBtnTxt}>🤖 {t('kduel_btn_test_bot')}</Text>
                </TouchableOpacity>
                <Text style={styles.testBotNote}>{t('kduel_test_bot_note')}</Text>
              </View>
              {/* [DUEL-TEST-BOT END] */}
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
            accessibilityLabel={t('kduel_exit_btn')}
          >
            <Text style={styles.backCircleTxt}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.topTitle}>{t('kduel_title')}</Text>
          <TouchableOpacity
            onPress={openShareSheet}
            activeOpacity={0.85}
            style={styles.iconActionCircle}
            accessibilityLabel={t('kduel_share_btn')}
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
              {room.isPublic ? t('kduel_waiting_random') : t('kduel_waiting_friend')}
            </Text>
            <Text style={styles.waitSub}>{t('kduel_waiting_hint')}</Text>

            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('kduel_code_label')}</Text>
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
                <Text style={styles.primaryGoldBtnTxt}>{t('kduel_share_btn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => void handleCopyLink()}
                style={styles.copyBtn}
              >
                <Text style={styles.copyBtnTxt}>⧉ {t('kduel_copy_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Direct in-app friends challenge list */}
          <View style={styles.friendsCard}>
            <Text style={styles.friendsTitle}>{t('kduel_invite_friends')}</Text>
            {friends.length === 0 ? (
              <Text style={styles.friendsEmpty}>{t('kduel_no_friends')}</Text>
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
                        {sent ? t('kduel_invited') : t('kduel_invite_btn')}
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

  /* ---------------- RENDER: LIVE SHARE MODAL ---------------- */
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
              <Text style={styles.sheetTitle}>{t('kduel_share_btn')}</Text>
            </View>
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('kduel_code_label')}</Text>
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
                <Text style={styles.primaryGoldBtnTxt}>{t('kduel_share_btn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => void handleCopyLink()}
                style={styles.copyBtn}
              >
                <Text style={styles.copyBtnTxt}>⧉ {t('kduel_copy_btn')}</Text>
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
  const myProgressDisplay = Math.min(room.totalCards, localProgress);
  const oppProgressDisplay = opponent?.progress ?? 0;
  const myPct = room.totalCards > 0 ? (myProgressDisplay / room.totalCards) * 100 : 0;
  const oppPct = room.totalCards > 0 ? (oppProgressDisplay / room.totalCards) * 100 : 0;
  const lastRoundRes = room.roundHistory[room.roundHistory.length - 1];
  const iVotedRematch = room.rematchVotes.includes(user.userId);
  const nextRoundVotes = room.nextRoundVotes || [];
  const iVotedNextRound = nextRoundVotes.includes(user.userId);
  const isDraw = room.phase === 'finished' && !room.winnerId;
  const iWonMatch = room.phase === 'finished' && room.winnerId === user.userId;

  return (
    <View style={styles.root}>
      {/* Compact Top Duel HUD: Exit | Self Avatar + Score | Round | Rival Avatar (Tap Profile) + Score | Mic */}
      <View style={styles.arenaHud}>
        <TouchableOpacity
          onPress={handleCloseAndLeave}
          activeOpacity={0.85}
          style={styles.backCircleSm}
          accessibilityLabel={t('kduel_exit_btn')}
        >
          <Text style={styles.backCircleSmTxt}>‹</Text>
        </TouchableOpacity>

        {/* Self player compact badge */}
        <View style={styles.playerChip}>
          <View style={styles.miniAvatarFrame}>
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
              {t('kduel_you')}
            </Text>
            <Text style={styles.playerScore}>{formatDigits(myScore)}</Text>
          </View>
        </View>

        {/* Center round pill */}
        <View style={styles.roundCenterPill}>
          <Text style={styles.roundCenterTitle}>
            {t('kduel_round_hud', {
              a0: formatDigits(room.round),
              a1: formatDigits(room.maxRounds),
            })}
          </Text>
          <Text style={styles.roundCenterPts}>
            +{formatDigits(room.roundPoints)}
          </Text>
        </View>

        {/* Opponent compact badge — tapping opens UserProfileModal! */}
        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => void handleInspectOpponent(opponent)}
          style={styles.playerChipOpp}
          accessibilityLabel={t('kduel_view_profile')}
        >
          <View style={styles.playerMetaRight}>
            <Text style={styles.playerName} numberOfLines={1}>
              {opponent?.displayName || t('kduel_opponent')}
            </Text>
            <Text style={[styles.playerScore, { color: '#fca5a5' }]}>
              {formatDigits(oppScore)}
            </Text>
          </View>
          <View style={styles.miniAvatarFrameOpp}>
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
          accessibilityLabel={micOn ? t('kduel_mic_on') : t('kduel_mic_off')}
        >
          <Text style={styles.micGlyph}>{micOn ? '🎙️' : '🔇'}</Text>
        </TouchableOpacity>
      </View>

      {/* Progress bars + Next Target Card indicator */}
      <View style={styles.subHud}>
        <View style={styles.progressCol}>
          <View style={styles.barRow}>
            <Text style={styles.barLbl}>
              {formatDigits(myProgressDisplay)}/{formatDigits(room.totalCards)}
            </Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFillMe, { width: `${myPct}%` }]} />
            </View>
          </View>
          <View style={styles.barRow}>
            <Text style={styles.barLblOpp}>
              {formatDigits(oppProgressDisplay)}/{formatDigits(room.totalCards)}
            </Text>
            <View style={styles.barTrack}>
              <View style={[styles.barFillOpp, { width: `${oppPct}%` }]} />
            </View>
          </View>
        </View>

        {targetCardInfo ? (
          <View style={styles.targetBox}>
            <Text style={styles.targetLabel}>{t('kduel_target_label')}</Text>
            <View style={styles.targetMiniCard}>
              <Text
                style={[
                  styles.targetMiniTxt,
                  { color: isRedSuit(targetCardInfo.suit) ? '#dc2626' : '#0f172a' },
                ]}
              >
                {SUIT_GLYPH[targetCardInfo.suit]} {targetCardInfo.rank}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      {/* Active suits progress strip */}
      <View style={styles.suitsStrip}>
        {suitProgress.map((s) => {
          const red = isRedSuit(s.suit);
          const complete = s.done >= s.total;
          return (
            <View
              key={s.suit}
              style={[
                styles.suitPill,
                complete && styles.suitPillDone,
              ]}
            >
              <Text style={[styles.suitPillGlyph, { color: red ? '#f87171' : '#e2e8f0' }]}>
                {SUIT_GLYPH[s.suit]}
              </Text>
              <Text style={styles.suitPillCount}>
                {formatDigits(s.done)}/{formatDigits(s.total)}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Scattered Card Felt Arena */}
      <Animated.View
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 120 && height > 140) {
            setBoardSize({ w: width, h: height });
          }
        }}
        style={[
          styles.feltBoard,
          { transform: [{ translateX: shakeAnim }] },
        ]}
      >
        <View pointerEvents="none" style={styles.feltInnerBorder} />

        {room.cards.map((card) => {
          if (clearedSet.has(card.id)) return null;
          const red = isRedSuit(card.suit);
          const isWrong = wrongCardId === card.id;
          const isNextHint = lastFlashId === card.id;
          const left = Math.round(card.x * boardSize.w - cardDims.w / 2);
          const top = Math.round(card.y * boardSize.h - cardDims.h / 2);
          return (
            <TouchableOpacity
              key={card.id}
              activeOpacity={0.78}
              onPress={() => handleCardTap(card)}
              style={[
                styles.duelCard,
                {
                  left,
                  top,
                  width: cardDims.w,
                  height: cardDims.h,
                  zIndex: card.z,
                  transform: [{ rotate: `${card.rot}deg` }],
                },
                isWrong && styles.duelCardWrong,
                isNextHint && styles.duelCardHint,
              ]}
            >
              <Text
                style={[
                  styles.duelCardCorner,
                  { color: red ? '#dc2626' : '#0f172a' },
                ]}
              >
                {card.rank}
              </Text>
              <Text
                style={[
                  styles.duelCardRank,
                  { fontSize: cardDims.rankFs, color: red ? '#dc2626' : '#0f172a' },
                ]}
              >
                {card.rank}
              </Text>
              <Text
                style={[
                  styles.duelCardSuit,
                  { fontSize: cardDims.suitFs, color: red ? '#dc2626' : '#0f172a' },
                ]}
              >
                {SUIT_GLYPH[card.suit]}
              </Text>
            </TouchableOpacity>
          );
        })}

        {/* 3-2-1 Countdown Overlay */}
        {room.phase === 'countdown' ? (
          <View style={styles.phaseOverlay}>
            <View style={styles.countdownCard}>
              <Text style={styles.countdownRound}>
                {t('kduel_round_hud', {
                  a0: formatDigits(room.round),
                  a1: formatDigits(room.maxRounds),
                })}{' '}
                · {t('kduel_round_pts', { a0: formatDigits(room.roundPoints) })}
              </Text>
              <Text style={styles.countdownNum}>
                {countdownSec > 0 ? formatDigits(countdownSec) : t('kduel_countdown_go')}
              </Text>
              <View style={styles.countdownSuits}>
                {room.suits.map((su) => (
                  <Text
                    key={su}
                    style={[
                      styles.countdownSuitGlyph,
                      { color: isRedSuit(su) ? '#f87171' : '#f8fafc' },
                    ]}
                  >
                    {SUIT_GLYPH[su]}
                  </Text>
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {/* Round Over Banner (15s rest + mutual Next Round skip) */}
        {room.phase === 'round_over' && lastRoundRes ? (
          <View style={styles.phaseOverlay}>
            <View style={styles.roundOverCard}>
              <Text style={styles.roundOverEmoji}>
                {lastRoundRes.winnerId === user.userId ? '🏆' : '⚡'}
              </Text>
              <Text style={styles.roundOverTitle}>
                {lastRoundRes.winnerId === user.userId
                  ? t('kduel_round_won_you', {
                      a0: formatDigits(lastRoundRes.round),
                      a1: formatDigits(lastRoundRes.points),
                    })
                  : t('kduel_round_won_opp', {
                      a0: lastRoundRes.winnerName,
                      a1: formatDigits(lastRoundRes.round),
                      a2: formatDigits(lastRoundRes.points),
                    })}
              </Text>
              <Text style={styles.roundOverSub}>{t('kduel_next_round_hint')}</Text>
              <View style={styles.restTimerPill}>
                <Text style={styles.restTimerTxt}>
                  {t('kduel_next_round_timer', { a0: formatDigits(roundOverSec) })}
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
                    ? t('kduel_next_round_waiting', { a0: formatDigits(nextRoundVotes.length) })
                    : t('kduel_next_round_btn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* Match Finished Overlay */}
        {room.phase === 'finished' ? (
          <View style={styles.phaseOverlay}>
            <View style={styles.finishCard}>
              <Text style={styles.finishEmoji}>
                {isDraw ? '🤝' : iWonMatch ? '👑' : '🎮'}
              </Text>
              <Text style={styles.finishTitle}>
                {room.forfeitById && room.forfeitById !== user.userId
                  ? t('kduel_forfeit_win')
                  : isDraw
                  ? t('kduel_match_draw')
                  : iWonMatch
                  ? t('kduel_match_win')
                  : t('kduel_match_lose')}
              </Text>

              <View style={styles.finishScoresRow}>
                <View style={styles.finishScoreBox}>
                  <Text style={styles.finishScoreLbl}>{t('kduel_you')}</Text>
                  <Text style={styles.finishScoreVal}>{formatDigits(myScore)}</Text>
                </View>
                <Text style={styles.finishVs}>{t('kduel_vs')}</Text>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => void handleInspectOpponent(opponent)}
                  style={styles.finishScoreBox}
                >
                  <Text style={styles.finishScoreLbl} numberOfLines={1}>
                    {opponent?.displayName || t('kduel_opponent')}
                  </Text>
                  <Text style={[styles.finishScoreVal, { color: '#fca5a5' }]}>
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
                    {iVotedRematch ? t('kduel_rematch_waiting') : t('kduel_rematch_btn')}
                  </Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleCloseAndLeave}
                style={styles.finishExitBtn}
              >
                <Text style={styles.finishExitTxt}>{t('kduel_exit_btn')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </Animated.View>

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
    backgroundColor: '#05271f',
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
    backgroundColor: 'rgba(3, 20, 16, 0.92)',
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
  // [DUEL-TEST-BOT START] Remove before production deploy (see HANDOVER.md)
  testBotWrap: {
    marginTop: 6,
    gap: 5,
    alignItems: 'center',
  },
  testBotBtn: {
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1.3,
    borderStyle: 'dashed',
    borderColor: 'rgba(251, 191, 36, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBotBtnTxt: {
    color: '#fde68a',
    fontSize: 13,
    fontWeight: '800',
  },
  testBotNote: {
    color: 'rgba(253, 230, 138, 0.68)',
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  // [DUEL-TEST-BOT END]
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
  heroSuitRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 2,
  },
  heroSuit: {
    fontSize: 28,
    fontWeight: '900',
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
  rulePillTxt: {
    color: '#f7e09c',
    fontSize: 12,
    fontWeight: '800',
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
    backgroundColor: 'rgba(212, 175, 55, 0.2)',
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
  errorBanner: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
    alignItems: 'center',
  },
  errorBannerTxt: {
    color: '#fecaca',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  waitScroll: {
    padding: 14,
    gap: 12,
  },
  waitCard: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: 'rgba(4, 30, 24, 0.94)',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.55)',
    alignItems: 'center',
    gap: 10,
  },
  waitTitle: {
    color: '#fde68a',
    fontSize: 15.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  waitSub: {
    color: '#cfe3da',
    fontSize: 11.5,
    textAlign: 'center',
    fontWeight: '600',
  },
  codeBox: {
    width: '100%',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(2, 14, 11, 0.85)',
    borderWidth: 1.2,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    alignItems: 'center',
    gap: 2,
  },
  codeLabel: {
    color: '#94b8aa',
    fontSize: 10.5,
    fontWeight: '700',
  },
  codeValue: {
    color: '#fde047',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
  },
  waitBtnsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
  },
  copyBtn: {
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1.2,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyBtnTxt: {
    color: '#fde68a',
    fontSize: 12.5,
    fontWeight: '800',
  },
  friendsCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(4, 26, 21, 0.92)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    gap: 8,
  },
  friendsTitle: {
    color: '#f8e3a1',
    fontSize: 13.5,
    fontWeight: '900',
    textAlign: 'right',
  },
  friendsEmpty: {
    color: '#94b8aa',
    fontSize: 11.5,
    textAlign: 'center',
    paddingVertical: 8,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
    color: '#ecfdf5',
    fontSize: 12.5,
    fontWeight: '800',
  },
  friendHandle: {
    color: '#94b8aa',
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
    color: '#221303',
    fontSize: 11,
    fontWeight: '900',
  },
  arenaHud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 4,
    backgroundColor: 'rgba(3, 18, 14, 0.94)',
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
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 21,
    marginTop: -2,
  },
  playerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  playerChipOpp: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    minWidth: 0,
  },
  miniAvatarFrame: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.8,
    borderColor: '#34d399',
    overflow: 'visible',
    position: 'relative',
  },
  miniAvatarFrameOpp: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.8,
    borderColor: '#f5d87d',
    overflow: 'visible',
    position: 'relative',
  },
  micDotOn: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#10b981',
    borderWidth: 1.5,
    borderColor: '#041f18',
  },
  playerMeta: {
    flex: 1,
    alignItems: 'flex-start',
    minWidth: 0,
  },
  playerMetaRight: {
    flex: 1,
    alignItems: 'flex-end',
    minWidth: 0,
  },
  playerName: {
    color: '#d8ebe2',
    fontSize: 10.5,
    fontWeight: '800',
  },
  playerScore: {
    color: '#6ee7b7',
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 18,
  },
  roundCenterPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(212, 175, 55, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    alignItems: 'center',
  },
  roundCenterTitle: {
    color: '#f8e3a1',
    fontSize: 9.5,
    fontWeight: '800',
  },
  roundCenterPts: {
    color: '#fde047',
    fontSize: 11,
    fontWeight: '900',
  },
  micCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.3,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCircleBtnOn: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderColor: '#34d399',
  },
  micGlyph: {
    fontSize: 14,
  },
  subHud: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(4, 24, 19, 0.92)',
  },
  progressCol: {
    flex: 1,
    gap: 5,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  barLbl: {
    color: '#6ee7b7',
    fontSize: 10,
    fontWeight: '900',
    width: 38,
    textAlign: 'right',
  },
  barLblOpp: {
    color: '#fca5a5',
    fontSize: 10,
    fontWeight: '900',
    width: 38,
    textAlign: 'right',
  },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  barFillMe: {
    height: '100%',
    backgroundColor: '#34d399',
    borderRadius: 3,
  },
  barFillOpp: {
    height: '100%',
    backgroundColor: '#f87171',
    borderRadius: 3,
  },
  targetBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(212, 175, 55, 0.15)',
    borderWidth: 1.4,
    borderColor: '#e8c45b',
  },
  targetLabel: {
    color: '#fde68a',
    fontSize: 10.5,
    fontWeight: '800',
  },
  targetMiniCard: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#fffdf5',
    borderWidth: 1,
    borderColor: '#d4af37',
  },
  targetMiniTxt: {
    fontSize: 14,
    fontWeight: '900',
  },
  suitsStrip: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
    backgroundColor: 'rgba(4, 24, 19, 0.72)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.2)',
  },
  suitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  suitPillDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.22)',
    borderColor: '#34d399',
  },
  suitPillGlyph: {
    fontSize: 12,
    fontWeight: '900',
  },
  suitPillCount: {
    color: '#d8ebe2',
    fontSize: 10,
    fontWeight: '800',
  },
  feltBoard: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#07382c',
    overflow: 'hidden',
  },
  feltInnerBorder: {
    position: 'absolute',
    left: 6,
    right: 6,
    top: 6,
    bottom: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.22)',
  },
  duelCard: {
    position: 'absolute',
    borderRadius: 7,
    backgroundColor: '#fffdf6',
    borderWidth: 1.4,
    borderColor: '#d2b47c',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 4,
    elevation: 4,
  },
  duelCardWrong: {
    backgroundColor: '#fee2e2',
    borderColor: '#dc2626',
    borderWidth: 2.2,
  },
  duelCardHint: {
    borderColor: '#34d399',
  },
  duelCardCorner: {
    position: 'absolute',
    top: 2,
    left: 3,
    fontSize: 8.5,
    fontWeight: '900',
  },
  duelCardRank: {
    fontWeight: '900',
    lineHeight: 18,
  },
  duelCardSuit: {
    fontWeight: '900',
    lineHeight: 20,
    marginTop: -2,
  },
  phaseOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(2, 16, 12, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 999,
  },
  countdownCard: {
    paddingHorizontal: 26,
    paddingVertical: 20,
    borderRadius: 22,
    backgroundColor: '#062c24',
    borderWidth: 2,
    borderColor: '#e8c45b',
    alignItems: 'center',
    gap: 8,
  },
  countdownRound: {
    color: '#fde68a',
    fontSize: 13.5,
    fontWeight: '900',
  },
  countdownNum: {
    color: '#fef08a',
    fontSize: 52,
    fontWeight: '900',
  },
  countdownSuits: {
    flexDirection: 'row',
    gap: 10,
  },
  countdownSuitGlyph: {
    fontSize: 22,
    fontWeight: '900',
  },
  roundOverCard: {
    width: '90%',
    maxWidth: 320,
    paddingHorizontal: 22,
    paddingVertical: 18,
    borderRadius: 20,
    backgroundColor: '#062c24',
    borderWidth: 2,
    borderColor: '#e8c45b',
    alignItems: 'center',
    gap: 8,
  },
  roundOverEmoji: {
    fontSize: 38,
  },
  roundOverTitle: {
    color: '#fde68a',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  roundOverSub: {
    color: '#b7d4c8',
    fontSize: 12,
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
    width: '100%',
    maxWidth: 320,
    padding: 20,
    borderRadius: 22,
    backgroundColor: '#062c24',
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
    color: '#6ee7b7',
    fontSize: 28,
    fontWeight: '900',
  },
  finishVs: {
    color: '#f5d87d',
    fontSize: 13,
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

export default CardSpeedDuelGame;
