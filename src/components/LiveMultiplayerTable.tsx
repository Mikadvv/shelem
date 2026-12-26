import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Crown,
  Flag,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  Table2,
  Trophy,
  X,
} from 'lucide-react';
import {
  bidLiveMatchOnServer,
  chatLiveMatchOnServer,
  discardLiveMatchOnServer,
  fetchLiveMatchOnServer,
  LiveMatchSeatView,
  LiveMatchView,
  nextHandLiveMatchOnServer,
  playLiveMatchCardOnServer,
  startLiveMatchOnServer,
} from '../utils/apiClient';
import {
  attachEchoSafeAudioToStream,
  setStreamMicEnabled,
  stopStreamSafely,
  VOICE_AUDIO_CONSTRAINTS,
} from '../utils/audioProcessor';
import { useFaceFramedVideo, useCompositedFaceStream } from '../utils/faceTracker';
import {
  CardImpactKind,
  formatCoins,
  formatUsdt,
  playCardSlamSound,
  playTickTockSound,
  playUiTone,
  triggerCardImpactHaptic,
} from '../utils/formatters';
import { useI18n } from '../i18n/I18nContext';
import { useRtcRoom, type RtcRemotePeer } from '../utils/rtcRoom';
import {
  getCardImpactKind,
  getCardLabelFa,
  getMaxDeckPoints,
  getTrickLeadSuit,
  isCardPlayable,
  SUIT_SYMBOLS,
} from '../utils/shelemEngine';
import {
  Card,
  MatchHistoryItem,
  Suit,
  TableThemeId,
  TableTier,
  UserProfile,
} from '../types/shelem';
import { CheatReportModal } from './Modals';
import { SeatRemoteVideo } from './SeatRemoteVideo';
import { CARD_BACK_OPTIONS, CardBackId, PlayingCardView } from './ShelemAssets';
import { PublicPlayerProfile, UserProfileModal } from './UserProfileModal';

interface LiveMultiplayerTableProps {
  roomId: string;
  tier: TableTier;
  user: UserProfile;
  cardBack: CardBackId;
  tableTheme?: TableThemeId;
  soundEnabled: boolean;
  cameraStream: MediaStream | null;
  simulatedCam: boolean;
  onExitTable: () => void;
  onOpenRules?: () => void;
  onSendFriendRequest?: (player: PublicPlayerProfile) => void;
  onSendDirectMessage?: (player: PublicPlayerProfile) => void;
  onCompleteMatch: (result: {
    match: MatchHistoryItem;
    coinsDelta: number;
    usdtDelta: number;
    xpDelta: number;
    won: boolean;
    wasShelem: boolean;
    alreadySettledOnServer?: boolean;
  }) => void;
}

const SUIT_OPTIONS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const FALLBACK_AVATARS = ['/assets/av-me.jpg', '/assets/av-1.jpg', '/assets/av-2.jpg', '/assets/av-3.jpg'];
const QUICK_EMOTES = ['شلم بزنیم!', 'آفرین یار 👏', 'عجب دستی!', 'حواس‌جمع باش 🔥'];

export function LiveMultiplayerTable({
  roomId,
  tier,
  user,
  cardBack,
  tableTheme = 'emerald',
  soundEnabled,
  cameraStream,
  simulatedCam,
  onExitTable,
  onOpenRules,
  onSendFriendRequest,
  onSendDirectMessage,
  onCompleteMatch,
}: LiveMultiplayerTableProps) {
  const { s, dir, fmt, num } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const arCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(cameraStream);
  const settledReportedRef = useRef(false);
  const lastChatCountRef = useRef(0);
  const seenCardKeysRef = useRef<Set<string> | null>(null);
  const impactTimerRef = useRef<number | null>(null);

  const [match, setMatch] = useState<LiveMatchView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [bidInput, setBidInput] = useState(105);
  const [discardIds, setDiscardIds] = useState<string[]>([]);
  const [pickedTrump, setPickedTrump] = useState<Suit | undefined>(undefined);
  const [chatInput, setChatInput] = useState('');
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cheatModalOpen, setCheatModalOpen] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState<PublicPlayerProfile | null>(null);
  const [seatBubbles, setSeatBubbles] = useState<Record<number, string>>({});
  const [localTurnSeconds, setLocalTurnSeconds] = useState<number>(15);
  const [boardImpact, setBoardImpact] = useState<'none' | 'soft' | 'heavy'>('none');
  const [trickImpactMap, setTrickImpactMap] = useState<Record<string, CardImpactKind>>({});

  const [activeStream, setActiveStream] = useState<MediaStream | null>(cameraStream);
  const [micOn, setMicOn] = useState(
    Boolean(cameraStream?.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled))
  );
  const [camOn, setCamOn] = useState(
    Boolean(cameraStream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)) &&
      !simulatedCam
  );

  const activeSkin = user.activeSkin || 'none';
  const activeCamOn = Boolean(activeStream) && camOn;

  const { compositedStream } = useCompositedFaceStream(
    activeStream,
    activeCamOn,
    activeSkin
  );
  const effectiveLocalStream = compositedStream || activeStream;

  const { transform: faceTransform, objectPosition: faceObjectPosition } = useFaceFramedVideo(
    videoRef,
    activeCamOn && !compositedStream,
    arCanvasRef,
    activeSkin
  );

  useEffect(() => {
    activeStreamRef.current = activeStream;
    if (videoRef.current && effectiveLocalStream && camOn) {
      videoRef.current.srcObject = effectiveLocalStream;
      void videoRef.current.play().catch(() => {});
    }
  }, [activeStream, effectiveLocalStream, camOn]);

  // Attach live WebRTC mesh scoped strictly to this real roomId.
  const rtc = useRtcRoom({
    roomId,
    enabled: Boolean(roomId),
    displayName: user.displayName,
    localStream: effectiveLocalStream,
    camOn: activeCamOn,
  });

  // Map remote WebRTC peers to seat index strictly by userId (never array index).
  const remoteSeatPeers = useMemo(() => {
    const map: Record<number, RtcRemotePeer> = {};
    if (!match) return map;
    for (const remote of rtc.remotes) {
      if (!remote.userId) continue;
      const seat = match.seats.find((s) => s.userId === remote.userId);
      if (seat && seat.seat !== 0) {
        map[seat.seat] = remote;
      }
    }
    return map;
  }, [rtc.remotes, match]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 2800);
  }, []);

  const showSeatBubble = useCallback((seat: number, text: string) => {
    setSeatBubbles((prev) => ({ ...prev, [seat]: text }));
    window.setTimeout(() => {
      setSeatBubbles((prev) => {
        if (prev[seat] !== text) return prev;
        const copy = { ...prev };
        delete copy[seat];
        return copy;
      });
    }, 3400);
  }, []);

  const applyMatchSnapshot = useCallback(
    (next: LiveMatchView) => {
      setMatch(next);
      setLoadError(null);
      if (typeof next.turnSecondsLeft === 'number') {
        setLocalTurnSeconds(next.turnSecondsLeft);
      }

      // Detect newly played cards to play slam sound, heavy shake on trump/cut/joker, and haptics
      const activeList =
        next.trickCards.length > 0
          ? next.trickCards
          : next.lastCompletedTrick?.cards || [];
      const prefix = `${next.roundNumber}_${next.trickCards.length === 0 ? next.tricksPlayed : next.tricksPlayed + 1}`;
      if (seenCardKeysRef.current === null) {
        const init = new Set<string>();
        activeList.forEach((tc) => init.add(`${prefix}_${tc.seat}_${tc.card.id}`));
        seenCardKeysRef.current = init;
      } else {
        let strongestImpact: CardImpactKind | null = null;
        const nextImpacts: Record<string, CardImpactKind> = {};
        activeList.forEach((tc, idx) => {
          const key = `${prefix}_${tc.seat}_${tc.card.id}`;
          if (!seenCardKeysRef.current!.has(key)) {
            seenCardKeysRef.current!.add(key);
            const prior = activeList.slice(0, idx);
            const effectiveTrump =
              next.trumpSuit ?? (prior[0]?.card.suit !== 'joker' ? (prior[0]?.card.suit as Suit | undefined) : null);
            const impact = getCardImpactKind(tc.card, prior, effectiveTrump ?? null);
            nextImpacts[tc.card.id] = impact;
            strongestImpact = impact;
          }
        });
        if (Object.keys(nextImpacts).length > 0) {
          setTrickImpactMap((prev) => ({ ...prev, ...nextImpacts }));
        }
        if (strongestImpact) {
          playCardSlamSound(strongestImpact, soundEnabled);
          triggerCardImpactHaptic(strongestImpact);
          if (strongestImpact !== 'normal') {
            const mode: 'soft' | 'heavy' =
              strongestImpact === 'joker' || strongestImpact === 'cut' ? 'heavy' : 'soft';
            if (impactTimerRef.current !== null) window.clearTimeout(impactTimerRef.current);
            setBoardImpact(mode);
            impactTimerRef.current = window.setTimeout(() => {
              setBoardImpact('none');
              impactTimerRef.current = null;
            }, 400);
          }
        }
      }

      // Show newly arrived chat messages as transient seat bubbles
      if (next.chat.length > lastChatCountRef.current) {
        const fresh = next.chat.slice(lastChatCountRef.current);
        lastChatCountRef.current = next.chat.length;
        for (const msg of fresh.slice(-3)) {
          showSeatBubble(msg.seat, msg.text);
        }
      }

      // Reset discard selection whenever phase moves out of KITTY_DISCARD
      if (next.phase !== 'KITTY_DISCARD') {
        setDiscardIds((prev) => (prev.length ? [] : prev));
        setPickedTrump(undefined);
      }

      // Report finished match to App once (server already settled escrow/XP atomically)
      if (next.phase === 'MATCH_OVER' && !settledReportedRef.current) {
        settledReportedRef.current = true;
        const won = Boolean(next.winnerIsMe);
        const entryCost = next.currency === 'USDT' ? next.entryUsdt : next.entryCoins;
        const shareMul = user.isVip ? 1.98 : 1.8;
        const myGrossShare =
          next.currency === 'USDT'
            ? Number((entryCost * shareMul).toFixed(2))
            : Math.round(entryCost * shareMul);
        const net = won ? myGrossShare - entryCost : -entryCost;
        const item: MatchHistoryItem = {
          id: `live_${next.roomId}_${Date.now()}`,
          dateLabel: new Date().toLocaleDateString('fa-IR'),
          tableName: next.title,
          modeLabel: next.jokerMode ? 'با جوکر' : 'کلاسیک',
          result: won ? 'WIN' : 'LOSS',
          myScore: next.myCumulative,
          opponentScore: next.oppCumulative,
          potDelta: net,
          currency: next.currency,
          wasShelem: Boolean(next.lastHandSummary?.wasShelem),
          aiTakeoverUsed: false,
          videoAuditId: `live_${next.roomId}`,
          trumpSuit: next.trumpSuit || undefined,
          antiCheat: next.antiCheat,
          bidderSeat: next.bidderSeat ?? undefined,
          contractBid: next.currentBid || undefined,
          moves: [],
        };
        onCompleteMatch({
          match: item,
          coinsDelta: next.currency === 'COINS' ? net : 0,
          usdtDelta: next.currency === 'USDT' ? net : 0,
          xpDelta: 0,
          won,
          wasShelem: Boolean(next.lastHandSummary?.wasShelem),
          alreadySettledOnServer: true,
        });
      }
    },
    [onCompleteMatch, showSeatBubble, soundEnabled, user.isVip]
  );

  // Smooth 1-second local countdown synced to server turnSecondsLeft + final 5s tick-tock
  useEffect(() => {
    if (!match) return;
    if (match.phase !== 'BIDDING' && match.phase !== 'KITTY_DISCARD' && match.phase !== 'PLAYING') {
      return;
    }
    const timer = window.setInterval(() => {
      setLocalTurnSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [match?.phase, match?.turnSeat, match?.tricksPlayed, match?.currentBid]);

  useEffect(() => {
    if (!match) return;
    const isMyTurn =
      (match.phase === 'BIDDING' && match.turnSeat === 0) ||
      (match.phase === 'KITTY_DISCARD' && match.bidderSeat === 0) ||
      (match.phase === 'PLAYING' && match.turnSeat === 0);
    if (!isMyTurn) return;
    if (localTurnSeconds >= 1 && localTurnSeconds <= 5) {
      playTickTockSound(localTurnSeconds, soundEnabled);
    }
  }, [localTurnSeconds, match?.phase, match?.turnSeat, match?.bidderSeat, soundEnabled]);

  // Start match (idempotent) + poll live state every 1.1s
  useEffect(() => {
    let cancelled = false;
    let pollTimer: number | null = null;

    const startAndPoll = async () => {
      try {
        const res = await startLiveMatchOnServer(roomId);
        if (!cancelled) applyMatchSnapshot(res.match);
      } catch (err) {
        if (!cancelled) {
          try {
            const fallback = await fetchLiveMatchOnServer(roomId);
            if (!cancelled) applyMatchSnapshot(fallback.match);
          } catch {
            setLoadError(
              err instanceof Error ? err.message : 'اتصال به میز بازی برقرار نشد.'
            );
          }
        }
      }

      pollTimer = window.setInterval(async () => {
        if (cancelled || settledReportedRef.current) return;
        try {
          const res = await fetchLiveMatchOnServer(roomId);
          if (!cancelled) applyMatchSnapshot(res.match);
        } catch {
          // Transient poll glitch — next tick retries automatically
        }
      }, 1100);
    };

    void startAndPoll();

    return () => {
      cancelled = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };
  }, [roomId, applyMatchSnapshot]);

  // Keep bidInput strictly above currentBid whenever bidding state changes
  useEffect(() => {
    if (!match || match.phase !== 'BIDDING') return;
    const maxPts = getMaxDeckPoints(match.jokerMode);
    const minValid = Math.min(maxPts, Math.max(100, match.currentBid + 5));
    setBidInput((prev) => Math.min(maxPts, Math.max(minValid, prev)));
  }, [match?.currentBid, match?.phase, match?.jokerMode]);

  const requestTableMedia = async (wantVideo: boolean, wantAudio: boolean) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      showNotice(s.game.noMediaSupport);
      return;
    }
    try {
      let stream = activeStreamRef.current;
      const needsVideo =
        wantVideo && !stream?.getVideoTracks().some((t) => t.readyState === 'live');
      const needsAudio =
        wantAudio && !stream?.getAudioTracks().some((t) => t.readyState === 'live');
      if (!stream || needsVideo || needsAudio) {
        if (stream && needsVideo) {
          const fresh = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
            audio: wantAudio ? VOICE_AUDIO_CONSTRAINTS : false,
          });
          stopStreamSafely(stream);
          stream = fresh;
        } else if (!stream) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: wantVideo
              ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
              : false,
            audio: wantAudio ? VOICE_AUDIO_CONSTRAINTS : false,
          });
        } else if (needsAudio) {
          await attachEchoSafeAudioToStream(stream);
        }
        activeStreamRef.current = stream;
        setActiveStream(stream);
      }
      if (wantVideo) {
        stream.getVideoTracks().forEach((t) => (t.enabled = true));
        setCamOn(true);
      }
      if (wantAudio) {
        setStreamMicEnabled(stream, true);
        setMicOn(true);
      }
    } catch {
      showNotice(s.game.mediaPermissionDenied);
    }
  };

  const toggleCam = () => {
    const s = activeStreamRef.current;
    const liveVid = s?.getVideoTracks().filter((t) => t.readyState === 'live') ?? [];
    if (!camOn && liveVid.length === 0) {
      void requestTableMedia(true, micOn);
      return;
    }
    const next = !camOn;
    liveVid.forEach((t) => (t.enabled = next));
    setCamOn(next);
  };

  const toggleMic = () => {
    const s = activeStreamRef.current;
    const liveAud = s?.getAudioTracks().filter((t) => t.readyState === 'live') ?? [];
    if (!micOn && liveAud.length === 0) {
      void requestTableMedia(camOn, true);
      return;
    }
    const next = !micOn;
    if (s) setStreamMicEnabled(s, next);
    setMicOn(next);
  };

  const handleBid = async (action: 'BID' | 'PASS' | 'SHELEM', amount?: number) => {
    if (!match || actionBusy) return;
    setActionBusy(true);
    try {
      playUiTone(action === 'PASS' ? 'click' : 'tick', soundEnabled);
      const res = await bidLiveMatchOnServer(roomId, { action, amount });
      applyMatchSnapshot(res.match);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'ثبت خوانش ناموفق بود.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleDiscard = (cardId: string) => {
    if (!match || match.phase !== 'KITTY_DISCARD' || match.bidderSeat !== 0) return;
    setDiscardIds((prev) => {
      if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
      if (prev.length >= match.kittySize) return prev;
      return [...prev, cardId];
    });
  };

  const handleConfirmDiscard = async () => {
    if (!match || actionBusy) return;
    if (discardIds.length !== match.kittySize) {
      showNotice(fmt(s.game.selectExactCards, { count: num(match.kittySize) }));
      return;
    }
    setActionBusy(true);
    try {
      playUiTone('tick', soundEnabled);
      const res = await discardLiveMatchOnServer(roomId, {
        cardIds: discardIds,
        trumpSuit: pickedTrump,
      });
      setDiscardIds([]);
      setPickedTrump(undefined);
      applyMatchSnapshot(res.match);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'ثبت زمین ناموفق بود.');
    } finally {
      setActionBusy(false);
    }
  };

  const handlePlayCard = async (card: Card) => {
    if (!match || actionBusy || match.phase !== 'PLAYING' || match.turnSeat !== 0) return;
    const leadSuit = getTrickLeadSuit(match.trickCards, match.trumpSuit);
    if (!isCardPlayable(card, match.myHand, leadSuit, match.trumpSuit)) {
      showNotice(s.game.mustFollowSuit);
      return;
    }
    setActionBusy(true);
    try {
      const res = await playLiveMatchCardOnServer(roomId, card.id);
      applyMatchSnapshot(res.match);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'بازی برگ ناموفق بود.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleNextHand = async () => {
    if (!match || actionBusy) return;
    setActionBusy(true);
    try {
      playUiTone('click', soundEnabled);
      const res = await nextHandLiveMatchOnServer(roomId);
      applyMatchSnapshot(res.match);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'شروع دست بعد ناموفق بود.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendChat = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    try {
      playUiTone('click', soundEnabled);
      const res = await chatLiveMatchOnServer(roomId, clean);
      setChatInput('');
      applyMatchSnapshot(res.match);
    } catch {
      showNotice('ارسال پیام انجام نشد.');
    }
  };

  const handleInspectSeat = (seat: LiveMatchSeatView) => {
    const isMe = seat.seat === 0;
    setInspectPlayer({
      id: seat.userId,
      displayName: seat.name,
      handle: seat.handle || `@player_${seat.seat}`,
      avatarUrl: seat.avatarUrl || FALLBACK_AVATARS[seat.seat] || FALLBACK_AVATARS[0],
      level: seat.level ?? 0,
      isVip: seat.isVip,
      isFriend: false,
      gamesPlayed: isMe ? user.gamesPlayed : 0,
      wins: isMe ? user.wins : 0,
      shelemCount: isMe ? user.shelemCount : 0,
      leagueRank: isMe ? user.leagueRank : 0,
      conductScore: isMe ? user.conductScore : 100,
    });
  };

  const backOption = CARD_BACK_OPTIONS.find((b) => b.id === cardBack) || CARD_BACK_OPTIONS[0];

  if (!match) {
    return (
      <div className="sl-viewport sl-viewport--table">
        <div className="app" dir="ltr" data-theme={tableTheme}>
          <div className="board flex flex-col items-center justify-center p-6 text-center" dir={dir}>
            <div className="royal-panel rounded-3xl p-6 max-w-xs w-full space-y-4">
              <div className="text-base font-extrabold text-[#f5d87d]">
                {loadError ? s.game.connectErrorTitle : s.game.connectingTitle}
              </div>
              <p className="text-xs text-[#d9c79b]">
                {loadError || s.game.connectingDesc}
              </p>
              <button
                type="button"
                onClick={onExitTable}
                className="w-full py-2.5 rounded-xl bg-rose-700/80 hover:bg-rose-600 text-white text-xs font-extrabold cursor-pointer"
              >
                {s.game.backToLobby}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const maxPoints = getMaxDeckPoints(match.jokerMode);
  const minValidBid = Math.min(maxPoints, Math.max(100, match.currentBid + 5));
  const canBidMore = match.currentBid < maxPoints;
  const effectiveBid = Math.min(maxPoints, Math.max(minValidBid, bidInput));
  const trumpIsRed = match.trumpSuit === 'hearts' || match.trumpSuit === 'diamonds';
  const currentLeadSuit = getTrickLeadSuit(match.trickCards, match.trumpSuit);

  // Display last completed trick for 3.5s after the 4th card so every player sees it cleanly
  const showingCompletedTrick =
    match.trickCards.length === 0 &&
    match.lastCompletedTrick &&
    Date.now() - match.lastCompletedTrick.at < 3500;
  const visibleTrickCards = showingCompletedTrick
    ? match.lastCompletedTrick!.cards
    : match.trickCards;

  const isMyKittyDiscard = match.phase === 'KITTY_DISCARD' && match.bidderSeat === 0;
  const iAmReadyNextHand = match.nextHandReadySeats.includes(0);

  return (
    <div className="sl-viewport sl-viewport--table">
      <div className="app" dir="ltr" data-theme={tableTheme}>
        <div
          className={`board ${
            boardImpact === 'heavy' ? 'impact-heavy' : boardImpact === 'soft' ? 'impact-soft' : ''
          }`}
        >
          {/* Top-left Controls */}
          <div className="topbar">
            <button type="button" onClick={onExitTable} className="tb-btn a" aria-label={s.game.exitTable} />
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="tb-btn b"
              aria-label={s.game.settingsTitle}
            />
            {onOpenRules && (
              <button
                type="button"
                onClick={onOpenRules}
                className="tb-btn tbl"
                dir={dir}
                aria-label={s.common.rules}
              >
                <BookOpen className="w-3.5 h-3.5 text-[#f5d87d] shrink-0" />
                <span>{s.common.rules}</span>
              </button>
            )}
          </div>

          {/* Live Server-Synced Turn Clock */}
          {(match.phase === 'BIDDING' ||
            match.phase === 'KITTY_DISCARD' ||
            match.phase === 'PLAYING') && (
            <div className={`clock ${localTurnSeconds <= 5 ? 'urgent' : ''}`}>
              {num(localTurnSeconds)}
            </div>
          )}

          {/* Center Scoreboard HUD */}
          <div className="hud" dir={dir}>
            <div className="sboard">
              <div className="sb-title">{match.title || tier.title}</div>
              <div className="sb-hokm">
                {match.bidderSeat !== null ? (
                  <>
                    {s.game.contractLabel} <b>{num(match.currentBid)}</b> ·{' '}
                    <b>
                      {num(match.myScore)}-{num(match.oppScore)}
                    </b>{' '}
                    · {s.game.targetLabel} {num(match.targetScore)}
                  </>
                ) : (
                  `${s.game.roundLabel} ${num(match.roundNumber)} · ${s.game.targetLabel} ${num(match.targetScore)}`
                )}
              </div>

              <div className="sb-row">
                <div className="sb-cell">
                  <span className="sb-cap">{s.game.teamUs}</span>
                  <span className="sb-num text-[#7ef3cf]">
                    {num(match.myCumulative + match.myScore)}
                  </span>
                </div>
                <div className="sb-cell" aria-hidden="true" />
                <div className="sb-cell">
                  <span className="sb-cap">{s.game.teamOpp}</span>
                  <span className="sb-num text-rose-200">
                    {num(match.oppCumulative + match.oppScore)}
                  </span>
                </div>
              </div>

              <div className={`sb-trump ${!match.trumpSuit ? 'dim' : trumpIsRed ? 'red' : ''}`}>
                {match.trumpSuit ? SUIT_SYMBOLS[match.trumpSuit] : '?'}
              </div>
            </div>
          </div>

          {/* Top-right wallet chips */}
          <div className="topwallet">
            <div className="coinchip" data-coin-target="true">
              <b>{formatCoins(user.coins)}</b>
            </div>
            <div className="coinchip usdt" data-usdt-target="true">
              <b>{formatUsdt(user.usdt)} توکر</b>
            </div>
          </div>

          {/* Transient Notice */}
          {notice && (
            <div
              className="absolute top-[13%] left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-full bg-[#06241d]/95 border border-[#f5d87d]/60 text-[11px] font-bold text-[#ffe8ad] shadow-xl flex items-center gap-1.5 whitespace-nowrap"
              dir="rtl"
            >
              <AlertCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Seats 2 (partner), 1 (right opponent), 3 (left opponent) */}
          {[2, 1, 3].map((seatIdx) => {
            const seat = match.seats[seatIdx];
            if (!seat) return null;
            const isTurn =
              match.turnSeat === seatIdx &&
              (match.phase === 'BIDDING' || match.phase === 'PLAYING');
            const isBidder = match.bidderSeat === seatIdx;
            const isDealer =
              match.dealerSeat === seatIdx && match.phase === 'BIDDING';
            const seatCls = seatIdx === 2 ? 's2' : seatIdx === 1 ? 's1' : 's3';
            const bidText = match.phase === 'BIDDING' ? match.seatBids[seatIdx] : undefined;
            const isPassed = bidText === 'پاس';
            const peer = remoteSeatPeers[seatIdx];
            const bubble = seatBubbles[seatIdx];

            return (
              <div key={seat.userId} className={`seat ${seatCls} ${isTurn ? 'turn' : ''}`}>
                {bubble && (
                  <div className="seat-bubble" dir="rtl">
                    {bubble}
                  </div>
                )}

                <div
                  className="avwrap cursor-pointer"
                  onClick={() => handleInspectSeat(seat)}
                  role="button"
                  tabIndex={0}
                  aria-label={`پروفایل ${seat.name}`}
                >
                  <div className="av">
                    <SeatRemoteVideo
                      stream={peer?.stream}
                      camOn={peer?.camOn}
                      fallbackAvatarUrl={seat.avatarUrl || FALLBACK_AVATARS[seatIdx]}
                      fallbackAlt={seat.name}
                    />
                  </div>
                  {isBidder && <div className="crown" aria-label={s.game.rulerLabel} />}
                  {isDealer && !isBidder && (
                    <div className="dealer-tag" dir={dir}>
                      {s.game.dealerTag}
                    </div>
                  )}
                  <div className="level">{num(seat.level ?? 0)}</div>
                  <div
                    className={`livepill ${bidText || isTurn ? 'on' : ''} ${isPassed ? 'pass' : ''}`}
                    dir={dir}
                  >
                    {bidText ? (isPassed ? s.game.pass : bidText) : s.game.yourTurn}
                  </div>
                  <div className="nameribbon" dir={dir}>
                    {seat.name}
                  </div>
                </div>

                {(seatIdx === 1 || seatIdx === 2) && (
                  <div className="hw" dir={dir}>
                    <span>{num(seatIdx === 2 ? match.myTricks : match.oppTricks)} {s.game.tricksUnit}</span>
                  </div>
                )}
              </div>
            );
          })}

          {/* Opponent Face-Down Card Fans based purely on server handCounts[] */}
          {match.handCounts[2] > 0 && (
            <div className="opp-fan top" aria-hidden="true">
              {Array.from({ length: match.handCounts[2] }).map((_, idx) => {
                const total = match.handCounts[2];
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(28, 252 / (total - 1)) : 0;
                const tx = Number((offset * spread).toFixed(1));
                const ty = Number((Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1));
                const rot = Number((-offset * 2.5).toFixed(2));
                return (
                  <div
                    key={`s2_${idx}`}
                    className="opp-card"
                    style={
                      {
                        '--x': tx,
                        '--y': ty,
                        '--a': rot,
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <img src={backOption.src} alt="" draggable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {match.handCounts[3] > 0 && (
            <div className="opp-fan left" aria-hidden="true">
              {Array.from({ length: match.handCounts[3] }).map((_, idx) => {
                const total = match.handCounts[3];
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(22, 196 / (total - 1)) : 0;
                const ty = Number((offset * spread).toFixed(1));
                const tx = Number((10 - Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1));
                const rot = Number((90 + offset * 2.7).toFixed(2));
                return (
                  <div
                    key={`s3_${idx}`}
                    className="opp-card"
                    style={
                      {
                        '--x': tx,
                        '--y': ty,
                        '--a': rot,
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <img src={backOption.src} alt="" draggable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {match.handCounts[1] > 0 && (
            <div className="opp-fan right" aria-hidden="true">
              {Array.from({ length: match.handCounts[1] }).map((_, idx) => {
                const total = match.handCounts[1];
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(22, 196 / (total - 1)) : 0;
                const ty = Number((offset * spread).toFixed(1));
                const tx = Number((-10 + Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1));
                const rot = Number((-90 - offset * 2.7).toFixed(2));
                return (
                  <div
                    key={`s1_${idx}`}
                    className="opp-card"
                    style={
                      {
                        '--x': tx,
                        '--y': ty,
                        '--a': rot,
                        zIndex: idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <img src={backOption.src} alt="" draggable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Face-down kitty during bidding */}
          {match.phase === 'BIDDING' && match.kittySize > 0 && (
            <div className={`kittyfan ${match.kittySize === 6 ? 'six' : ''}`} aria-hidden="true">
              {Array.from({ length: match.kittySize }).map((_, idx) => (
                <div key={`kit_${idx}`} className="bk">
                  <img src={backOption.src} alt="" draggable={false} />
                </div>
              ))}
            </div>
          )}

          {/* Center Trick Pile (or last completed trick for 3.5s) */}
          {visibleTrickCards.length > 0 && (
            <div className="trick">
              {visibleTrickCards.map((play) => {
                const slotCls =
                  play.seat === 0
                    ? 'tslot s0'
                    : play.seat === 1
                    ? 'tslot s1'
                    : play.seat === 2
                    ? 'tslot s2'
                    : 'tslot s3';
                const impact = trickImpactMap[play.card.id];
                const slamCls = impact && impact !== 'normal' ? `slam-${impact}` : '';
                return (
                  <div key={`${play.seat}_${play.card.id}`} className={`${slotCls} ${slamCls}`}>
                    <PlayingCardView card={play.card} size="fill" playable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Center Status Plaque */}
          {match.phase === 'PLAYING' && (
            <div className="feltsay" dir={dir}>
              <span>
                {showingCompletedTrick && match.lastCompletedTrick
                  ? `${match.seats[match.lastCompletedTrick.winnerSeat]?.name || ''} (+${num(
                      match.lastCompletedTrick.points
                    )})`
                  : match.trumpSuit
                  ? fmt(s.game.trickProgress, {
                      current: num(match.tricksPlayed + 1),
                      suit: s.suits[match.trumpSuit],
                    })
                  : match.turnSeat === 0
                  ? s.game.leadFirstCard
                  : fmt(s.game.waitingForTurn, {
                      name: match.seats[match.turnSeat]?.name || '',
                    })}
              </span>
            </div>
          )}

          {/* Turn Badge */}
          {match.turnSeat === 0 && match.phase === 'PLAYING' && (
            <div className="sitbadge" aria-label={s.game.yourTurn} />
          )}

          {/* Kitty Discard Panel */}
          {match.phase === 'KITTY_DISCARD' && (
            <div
              className="absolute left-1/2 -translate-x-1/2 z-40 royal-panel rounded-2xl p-3 space-y-2 text-center shadow-2xl"
              style={{ top: 'calc(var(--W) * 0.56)', width: 'calc(var(--W) * 0.86)' }}
              dir={dir}
            >
              {isMyKittyDiscard ? (
                <>
                  <div className="text-xs font-extrabold text-[#f5d87d]">
                    {fmt(s.game.discardPrompt, {
                      bid: num(match.currentBid),
                      count: num(match.kittySize),
                      picked: num(discardIds.length),
                    })}
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    <span className="text-[10px] text-[#d9c79b]">{s.game.pickTrumpOptional}</span>
                    {SUIT_OPTIONS.map((suit) => {
                      const active = pickedTrump === suit;
                      const red = suit === 'hearts' || suit === 'diamonds';
                      return (
                        <button
                          key={suit}
                          type="button"
                          onClick={() => setPickedTrump(active ? undefined : suit)}
                          className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                            active
                              ? 'bg-[#f5d87d]/25 border-[#f5d87d] text-white'
                              : 'bg-black/30 border-[#e0c06c]/25 text-[#d9c79b]'
                          } ${red ? 'text-rose-300' : ''}`}
                        >
                          {SUIT_SYMBOLS[suit]}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={actionBusy || discardIds.length !== match.kittySize}
                    onClick={handleConfirmDiscard}
                    className="w-full py-2 rounded-xl royal-btn-emerald disabled:opacity-45 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{s.game.startGame}</span>
                  </button>
                </>
              ) : (
                <div className="text-xs font-bold text-[#ffe8ad]">
                  {fmt(s.game.waitingDiscard, {
                    name: match.seats[match.bidderSeat ?? 0]?.name || '',
                  })}
                </div>
              )}
            </div>
          )}

          {/* Player Self Seat */}
          <div
            className={`myavatar cursor-pointer ${
              match.turnSeat === 0 && (match.phase === 'BIDDING' || match.phase === 'PLAYING')
                ? 'turn'
                : ''
            } ${match.bidderSeat === 0 ? 'hakem' : ''}`}
            onClick={() => match.seats[0] && handleInspectSeat(match.seats[0])}
            role="button"
            tabIndex={0}
            aria-label="پروفایل شما"
          >
            {seatBubbles[0] && (
              <div className="seat-bubble" dir="rtl">
                {seatBubbles[0]}
              </div>
            )}
            <div className="av">
              {activeCamOn && effectiveLocalStream ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={compositedStream ? 'composited' : ''}
                    style={
                      compositedStream
                        ? { transform: 'scaleX(-1)', objectPosition: '50% 50%' }
                        : { transform: faceTransform, objectPosition: faceObjectPosition }
                    }
                    onLoadedMetadata={(e) => {
                      void e.currentTarget.play().catch(() => {});
                    }}
                  />
                  {!compositedStream && (
                    <canvas
                      ref={arCanvasRef}
                      className="ar-overlay-canvas"
                      style={{ transform: faceTransform }}
                    />
                  )}
                </>
              ) : (
                <img
                  src={user.avatarUrl || '/assets/av-me.jpg'}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                />
              )}
            </div>
            {match.bidderSeat === 0 && <div className="crown" aria-label={s.game.rulerLabel} />}
            {match.dealerSeat === 0 && match.bidderSeat !== 0 && match.phase === 'BIDDING' && (
              <div className="dealer-tag" dir={dir}>
                {s.game.dealerTag}
              </div>
            )}
            <div className="level">{num(user.level ?? 0)}</div>
            <div className="myrib" dir={dir}>
              {user.displayName}
            </div>
          </div>

          {/* Arched Fanned Hand (server-provided own hand only) */}
          <div className="hand">
            {(() => {
              const handCards = match.myHand;
              const total = handCards.length;
              if (total === 0) return null;

              const cardW = 0.18;
              const cardH = 0.261;
              const maxSpan = total > 14 ? 122 : 110;
              const step = total > 1 ? Math.min(13, maxSpan / (total - 1)) : 0;
              const span = step * (total - 1);
              const centerBias = total > 1 ? -Math.min(3, span * 0.03) : 0;
              const minAngle = -span / 2 + centerBias;

              const bottomSpreadMax = total > 14 ? 0.26 : 0.24;
              const bottomStep = total > 1 ? Math.min(0.022, bottomSpreadMax / (total - 1)) : 0;

              let leftMost = Infinity;
              let rightMost = -Infinity;
              const layout = handCards.map((_, i) => {
                const angle = minAngle + i * step;
                const rad = (angle * Math.PI) / 180;
                const offsetX = total > 1 ? (i - (total - 1) / 2) * bottomStep : 0;
                const normT = total > 1 ? i / (total - 1) - 0.5 : 0;
                const offsetY = total > 1 ? (0.25 - normT * normT) * 0.08 : 0.014;
                const xTl = offsetX + cardH * Math.sin(rad);
                const xBr = offsetX + cardW * Math.cos(rad);
                const xTr = xBr + cardH * Math.sin(rad);
                leftMost = Math.min(leftMost, offsetX, xTl, xBr, xTr);
                rightMost = Math.max(rightMost, offsetX, xTl, xBr, xTr);
                return { angle, offsetX, offsetY };
              });

              const centerPivotX = 0.5 - (leftMost + rightMost) / 2;
              const basePivotY = 0.104;

              return handCards.map((card, idx) => {
                const item = layout[idx];
                const rot = Number(item.angle.toFixed(2));
                const cardX = Number((centerPivotX + item.offsetX).toFixed(4));
                const cardY = Number((basePivotY + item.offsetY).toFixed(4));
                const isSelectedDiscard = discardIds.includes(card.id);
                const canPlayCard =
                  match.phase === 'PLAYING' &&
                  match.turnSeat === 0 &&
                  !actionBusy &&
                  isCardPlayable(card, handCards, currentLeadSuit, match.trumpSuit);
                const disabledPlay =
                  match.phase === 'PLAYING' && match.turnSeat === 0 && !canPlayCard;

                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={!isMyKittyDiscard && !canPlayCard}
                    onClick={() => {
                      if (isMyKittyDiscard) {
                        handleToggleDiscard(card.id);
                      } else if (canPlayCard) {
                        void handlePlayCard(card);
                      }
                    }}
                    aria-label={getCardLabelFa(card)}
                    className={`slot ${isSelectedDiscard ? 'picked' : ''} ${
                      isMyKittyDiscard || canPlayCard ? 'playable' : disabledPlay ? 'illegal' : ''
                    }`}
                    style={
                      {
                        '--card-x': cardX,
                        '--card-y': cardY,
                        '--a': rot,
                        zIndex: isSelectedDiscard ? 90 : idx + 1,
                      } as React.CSSProperties
                    }
                  >
                    <PlayingCardView card={card} size="fill" playable />
                  </button>
                );
              });
            })()}
          </div>

          {/* Bidding Controls */}
          {match.phase === 'BIDDING' && (
            <div className="bidpanel" dir={dir}>
              {match.turnSeat === 0 ? (
                <div className="bid-card">
                  <div className="bid-stepper">
                    <button
                      type="button"
                      disabled={!canBidMore || effectiveBid <= minValidBid || actionBusy}
                      onClick={() => {
                        playUiTone('click', soundEnabled);
                        setBidInput(Math.max(minValidBid, effectiveBid - 5));
                      }}
                      className="bid-circle-btn minus"
                      aria-label="-5"
                    >
                      <Minus className="w-4 h-4 stroke-[3]" />
                    </button>

                    <div className="bid-val-box">
                      <span className="bid-val-num tabular-nums">
                        {canBidMore ? num(effectiveBid) : num(maxPoints)}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={!canBidMore || effectiveBid >= maxPoints || actionBusy}
                      onClick={() => {
                        playUiTone('click', soundEnabled);
                        setBidInput(Math.min(maxPoints, effectiveBid + 5));
                      }}
                      className="bid-circle-btn plus"
                      aria-label="+5"
                    >
                      <Plus className="w-4 h-4 stroke-[3]" />
                    </button>

                    <button
                      type="button"
                      disabled={!canBidMore || actionBusy}
                      onClick={() => void handleBid('SHELEM')}
                      className="bid-side-btn"
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>{s.game.shelem} {num(maxPoints)}</span>
                    </button>
                  </div>

                  <div className="bid-actions">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleBid('PASS')}
                      className="bid-act-btn pass"
                    >
                      <X className="w-4 h-4 stroke-[2.75]" />
                      <span>{s.game.pass}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!canBidMore || actionBusy}
                      onClick={() => void handleBid('BID', effectiveBid)}
                      className="bid-act-btn ok"
                    >
                      <Check className="w-4 h-4 stroke-[2.75]" />
                      <span>{s.game.confirmBid} {num(effectiveBid)}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bid-card text-center py-2.5 text-xs font-bold text-[#ffe8ad]">
                  {fmt(s.game.waitingForBid, { name: match.seats[match.turnSeat]?.name || '' })}
                </div>
              )}
            </div>
          )}

          {/* Hand Over / Match Over Overlay */}
          {(match.phase === 'HAND_OVER' || match.phase === 'MATCH_OVER') && (
            <div className="modal">
              <div className="std-sheet max-w-sm" dir={dir}>
                <div className="std-head flex items-center justify-center gap-2">
                  <Trophy className="w-4 h-4 text-[#f5d87d]" />
                  <span>
                    {match.phase === 'MATCH_OVER'
                      ? match.winnerIsMe
                        ? s.game.matchWinTitle
                        : s.game.matchLossTitle
                      : fmt(s.game.handOverTitle, { round: num(match.roundNumber) })}
                  </span>
                </div>
                <div className="std-body space-y-3 text-center">
                  {match.lastHandSummary && (
                    <div className="rounded-xl border border-[#e0c06c]/25 bg-black/30 p-3 text-xs space-y-1">
                      <div className="font-bold text-[#ffe8ad]">
                        {s.game.rulerLabel}: {match.seats[match.lastHandSummary.bidderSeat]?.name || ''} ·{' '}
                        {s.game.contractLabel} {num(match.lastHandSummary.bid)} (
                        {match.lastHandSummary.made ? s.game.bidMade : s.game.bidFailed})
                      </div>
                      <div className="flex justify-around pt-1">
                        <span className="text-[#7ef3cf] font-bold">
                          {s.game.teamUs}: {match.lastHandSummary.myDelta >= 0 ? '+' : ''}
                          {num(match.lastHandSummary.myDelta)}
                        </span>
                        <span className="text-rose-200 font-bold">
                          {s.game.teamOpp}: {match.lastHandSummary.oppDelta >= 0 ? '+' : ''}
                          {num(match.lastHandSummary.oppDelta)}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-around text-sm font-black">
                    <div className="text-[#7ef3cf]">
                      {s.game.teamUs}: {num(match.myCumulative)} / {num(match.targetScore)}
                    </div>
                    <div className="text-rose-200">
                      {s.game.teamOpp}: {num(match.oppCumulative)} / {num(match.targetScore)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {match.phase === 'HAND_OVER' ? (
                      <button
                        type="button"
                        disabled={actionBusy || iAmReadyNextHand}
                        onClick={() => void handleNextHand()}
                        className="flex-1 py-2.5 rounded-xl royal-btn-emerald disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer"
                      >
                        {iAmReadyNextHand
                          ? fmt(s.game.waitingNextHand, { count: num(match.nextHandReadySeats.length) })
                          : fmt(s.game.nextHandBtn, { count: num(match.nextHandReadySeats.length) })}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onExitTable}
                        className="flex-1 py-2.5 rounded-xl royal-btn-gold text-[#2a1804] text-xs font-extrabold cursor-pointer"
                      >
                        {s.game.backToLobby}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCheatModalOpen(true)}
                      className="px-3 py-2.5 rounded-xl bg-rose-950/90 border border-rose-500/50 text-xs font-bold text-rose-200 flex items-center gap-1 cursor-pointer shrink-0"
                      title={s.game.reportCheat}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{s.game.reportCheat}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Chat Tray */}
          <form
            className="chattray"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendChat(chatInput);
            }}
          >
            <input
              type="text"
              dir={dir}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={s.game.chatPlaceholder}
              className="ct-input"
            />
            <button
              type="button"
              onClick={toggleMic}
              className={`ct-btn ${micOn ? '' : 'off'}`}
              aria-label={s.matchmaking.micOn}
            />
            <button
              type="button"
              onClick={toggleCam}
              className={`ct-btn ${camOn ? '' : 'off'}`}
              aria-label={s.matchmaking.cameraOn}
            />
            <button
              type="button"
              onClick={() => setEmoteOpen((p) => !p)}
              className="ct-btn"
              aria-label={s.game.quickEmotes}
            />
            <button
              type="submit"
              className="px-2.5 rounded-lg bg-[#e0c06c]/20 border border-[#e0c06c]/40 text-[#ffe8ad] flex items-center justify-center cursor-pointer"
              aria-label={s.common.send}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          {/* Quick Emotes Modal */}
          {emoteOpen && (
            <div className="modal" onClick={() => setEmoteOpen(false)}>
              <div className="std-sheet" onClick={(e) => e.stopPropagation()} dir={dir}>
                <div className="std-head">{s.game.quickEmotes}</div>
                <div className="std-body">
                  <div className="std-grid">
                    {QUICK_EMOTES.map((msg) => (
                      <button
                        key={msg}
                        type="button"
                        onClick={() => {
                          setEmoteOpen(false);
                          void handleSendChat(msg);
                        }}
                        className="std-chip cursor-pointer"
                      >
                        {msg}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Settings / Report Drawer */}
          {drawerOpen && (
            <div className="modal" onClick={() => setDrawerOpen(false)}>
              <div className="std-sheet" onClick={(e) => e.stopPropagation()} dir={dir}>
                <div className="std-head">{s.game.settingsTitle}</div>
                <div className="std-body space-y-2.5">
                  <div className="rounded-xl border border-[#e0c06c]/25 bg-black/25 p-2.5 text-[11px] text-[#d9c79b] flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      {fmt(s.game.liveTableBadge, { roomId, count: num(rtc.remotes.length) })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      setCheatModalOpen(true);
                    }}
                    className="w-full py-2.5 rounded-xl bg-rose-900/50 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Flag className="w-4 h-4" />
                    <span>{s.game.reportCheat}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onExitTable();
                    }}
                    className="w-full py-2.5 rounded-xl bg-black/40 border border-[#e0c06c]/30 text-[#ffe8ad] text-xs font-bold cursor-pointer"
                  >
                    {s.game.exitTable}
                  </button>
                </div>
              </div>
            </div>
          )}

          <CheatReportModal
            open={cheatModalOpen}
            matchId={roomId}
            videoAuditId={`live_${roomId}`}
            tableName={match.title}
            antiCheatMatch={match.antiCheat}
            suspectOptions={match.seats.slice(1).map((s) => s.name)}
            soundEnabled={soundEnabled}
            onClose={() => setCheatModalOpen(false)}
          />

          <UserProfileModal
            player={inspectPlayer}
            currentUser={user}
            soundEnabled={soundEnabled}
            onClose={() => setInspectPlayer(null)}
            onSendFriendRequest={onSendFriendRequest}
            onSendDirectMessage={onSendDirectMessage}
          />
        </div>
      </div>
    </div>
  );
}
