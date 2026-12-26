import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  Coins,
  Crown,
  Flag,
  Mic,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Table2,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_TABLE_XP_RULES, VIP_SKINS } from '../data/mockData';
import {
  Card,
  MatchHistoryItem,
  Suit,
  TableThemeId,
  TableTier,
  TrickMoveLog,
  UserProfile,
  VipSkinId,
} from '../types/shelem';
import {
  Eye,
  RefreshCw,
} from 'lucide-react';
import {
  LiveSpectateSnapshot,
  requestServerBotBid,
  requestServerBotKittyDiscard,
  requestServerBotPlayCard,
} from '../utils/apiClient';
import {
  attachEchoSafeAudioToStream,
  setStreamMicEnabled,
  setStreamRemotePlaybackActive,
  stopAudioTracksSafely,
  stopStreamSafely,
  VOICE_AUDIO_CONSTRAINTS,
} from '../utils/audioProcessor';
import { useFaceFramedVideo, useCompositedFaceStream } from '../utils/faceTracker';
import { useRtcRoom, type RtcRemotePeer } from '../utils/rtcRoom';
import {
  CardImpactKind,
  formatCoins,
  formatUsdt,
  playCardSlamSound,
  playTickTockSound,
  playUiTone,
  toFa,
  triggerCardImpactHaptic,
} from '../utils/formatters';
import {
  calculateShelemHandScore,
  chooseAiCard,
  chooseBotKittyDiscards,
  dealShelemHands,
  evaluateHandStrength,
  generateAceDrawSequence,
  getCardImpactKind,
  getCardLabelFa,
  getKittySize,
  getMaxDeckPoints,
  getTrickLeadSuit,
  isCardPlayable,
  PlayedCardRecord,
  resolveTrickWinner,
  sortHand,
  SUIT_NAMES_FA,
  SUIT_SYMBOLS,
} from '../utils/shelemEngine';
import { CheatReportModal } from './Modals';
import { LiveMultiplayerTable } from './LiveMultiplayerTable';
import { SeatRemoteVideo } from './SeatRemoteVideo';
import { CARD_BACK_OPTIONS, CardBackId, PlayingCardView } from './ShelemAssets';
import { PublicPlayerProfile, UserProfileModal } from './UserProfileModal';

interface GameTableScreenProps {
  roomId?: string | null;
  tier: TableTier;
  isPractice: boolean;
  practiceMode?: 'offline' | 'online';
  user: UserProfile;
  cardBack: CardBackId;
  tableTheme?: TableThemeId;
  soundEnabled: boolean;
  cameraStream: MediaStream | null;
  simulatedCam: boolean;
  onExitTable: () => void;
  onOpenRules?: () => void;
  onSelectSkin?: (skinId: VipSkinId) => void;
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

type Phase = 'ACE_DRAW' | 'DEALING' | 'BIDDING' | 'KITTY_DISCARD' | 'PLAYING' | 'HAND_OVER';

interface FlyingDealCard {
  id: string;
  target: 's0' | 's1' | 's2' | 's3' | 'kitty';
  rot: number;
}

interface RoundHistoryEntry {
  round: number;
  teamAScore: number;
  teamBScore: number;
  contractBid: number;
  bidderName: string;
  won: boolean;
}

interface DragCardState {
  card: Card;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  moved: boolean;
}

const SEAT_INFO = [
  { seat: 0, name: 'شما', avatar: '/assets/av-me.jpg', team: 'A' as const, level: 0 },
  { seat: 1, name: 'حریف ۱', avatar: '/assets/av-1.jpg', team: 'B' as const, level: 0 },
  { seat: 2, name: 'یار شما', avatar: '/assets/av-2.jpg', team: 'A' as const, level: 0 },
  { seat: 3, name: 'حریف ۲', avatar: '/assets/av-3.jpg', team: 'B' as const, level: 0 },
];

const QUICK_EMOTES = ['شلم بزنیم!', 'آفرین یار 👏', 'عجب دستی!', 'حواس‌جمع باش 🔥'];
const VOICE_PRESETS = [
  '🎙️ سلام رفقا، بزن بریم!',
  '🎙️ حاکم کیه؟',
  '🎙️ برگ برنده رو بیار یار!',
  '🎙️ دست‌مریزاد، عالی بازی کردی!',
];
const QUICK_GIFTS = [
  { icon: '☕', label: 'چای داغ' },
  { icon: '🌹', label: 'گل رز' },
  { icon: '👑', label: 'تاج طلایی' },
  { icon: '🔥', label: 'آتش' },
];
const MEDIA_ENFORCE_SECONDS = 25;
const HAND_OVER_TIMEOUT_SECONDS = 30;

export function GameTableScreen(props: GameTableScreenProps) {
  if (!props.isPractice && props.roomId) {
    return (
      <LiveMultiplayerTable
        roomId={props.roomId}
        tier={props.tier}
        user={props.user}
        cardBack={props.cardBack}
        tableTheme={props.tableTheme}
        soundEnabled={props.soundEnabled}
        cameraStream={props.cameraStream}
        simulatedCam={props.simulatedCam}
        onExitTable={props.onExitTable}
        onOpenRules={props.onOpenRules}
        onSendFriendRequest={props.onSendFriendRequest}
        onSendDirectMessage={props.onSendDirectMessage}
        onCompleteMatch={props.onCompleteMatch}
      />
    );
  }
  return <LocalGameTableScreen {...props} />;
}

function LocalGameTableScreen({
  roomId,
  tier,
  isPractice,
  practiceMode = 'offline',
  user,
  cardBack,
  tableTheme = 'emerald',
  soundEnabled,
  cameraStream,
  simulatedCam,
  onExitTable,
  onOpenRules,
  onSelectSkin,
  onSendFriendRequest,
  onSendDirectMessage,
  onCompleteMatch,
}: GameTableScreenProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const arCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const handContainerRef = useRef<HTMLDivElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(cameraStream);

  const [activeStream, setActiveStream] = useState<MediaStream | null>(cameraStream);
  const [activeSkin, setActiveSkin] = useState<VipSkinId>(user.activeSkin || 'none');
  const [micOn, setMicOn] = useState(
    Boolean(cameraStream?.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled))
  );
  const [camOn, setCamOn] = useState(
    Boolean(cameraStream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled))
  );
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

  // Live camera/voice room: everyone at the same table sees and hears each other
  // (WebRTC mesh, signaling through /api/rtc/*, TURN = the box's coturn).
  const rtc = useRtcRoom({
    roomId: roomId || tier.id,
    enabled: Boolean(activeStream) && !simulatedCam && !isPractice,
    displayName: user.displayName,
    localStream: effectiveLocalStream,
    camOn: activeCamOn,
  });
  const remoteSeatPeers: Record<number, RtcRemotePeer> = {};
  rtc.remotes.forEach((r, idx) => {
    if (idx < 3) remoteSeatPeers[[1, 2, 3][idx]] = r;
  });

  useEffect(() => {
    setActiveSkin(user.activeSkin || 'none');
  }, [user.activeSkin]);
  const [mediaCountdown, setMediaCountdown] = useState(MEDIA_ENFORCE_SECONDS);
  const [aiTakeover, setAiTakeover] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [tableNotice, setTableNotice] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tableScoreOpen, setTableScoreOpen] = useState(false);
  const [cheatModalOpen, setCheatModalOpen] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [flyingGift, setFlyingGift] = useState<{ id: string; icon: string; label: string } | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [seatBubbles, setSeatBubbles] = useState<Record<number, string>>({});
  const [inspectPlayer, setInspectPlayer] = useState<PublicPlayerProfile | null>(null);

  // Game state
  const [phase, setPhase] = useState<Phase>('ACE_DRAW');
  const [hands, setHands] = useState<[Card[], Card[], Card[], Card[]]>([[], [], [], []]);
  const [kitty, setKitty] = useState<Card[]>([]);
  const [turnSeat, setTurnSeat] = useState(0);
  const [turnSeconds, setTurnSeconds] = useState(15);
  const [firstReceiverSeat, setFirstReceiverSeat] = useState(0);
  const [dealerSeat, setDealerSeat] = useState(3);
  const [aceDraws, setAceDraws] = useState<{ seat: number; card: Card; isAce: boolean }[]>([]);
  const [aceWinnerSeat, setAceWinnerSeat] = useState<number | null>(null);
  const [kittyDealtCount, setKittyDealtCount] = useState(0);
  const [dealStatusMsg, setDealStatusMsg] = useState('');
  const [flyingCards, setFlyingCards] = useState<FlyingDealCard[]>([]);
  const dealTimersRef = useRef<number[]>([]);

  // Bidding state
  const [currentBid, setCurrentBid] = useState(95);
  const [bidderSeat, setBidderSeat] = useState<number | null>(null);
  const [passedSeats, setPassedSeats] = useState<number[]>([]);
  const [seatBids, setSeatBids] = useState<Record<number, string>>({});
  const [userBidInput, setUserBidInput] = useState(105);

  // Kitty 1-by-1 Swap & Trump
  const [pickedHandCardId, setPickedHandCardId] = useState<string | null>(null);
  const [pickedKittyCardId, setPickedKittyCardId] = useState<string | null>(null);
  const [swapCount, setSwapCount] = useState(0);
  const [discardedCards, setDiscardedCards] = useState<Card[]>([]);
  const [trumpSuit, setTrumpSuit] = useState<Suit | null>(null);
  const [discardedPoints, setDiscardedPoints] = useState(0);

  // Drag & drop state
  const [dragState, setDragState] = useState<DragCardState | null>(null);

  // Trick state
  const [trick, setTrick] = useState<{ seat: number; card: Card }[]>([]);
  const [trickIndex, setTrickIndex] = useState(1);
  const [resolvingTrick, setResolvingTrick] = useState(false);
  const [lastTrickWinnerMsg, setLastTrickWinnerMsg] = useState<string | null>(null);
  const [scoreTeamA, setScoreTeamA] = useState(0);
  const [scoreTeamB, setScoreTeamB] = useState(0);
  const [tricksTeamA, setTricksTeamA] = useState(0);
  const [tricksTeamB, setTricksTeamB] = useState(0);
  const [moveLogs, setMoveLogs] = useState<TrickMoveLog[]>([]);
  const [playedHistory, setPlayedHistory] = useState<PlayedCardRecord[]>([]);
  const [aiEverUsed, setAiEverUsed] = useState(false);
  const [boardImpact, setBoardImpact] = useState<'none' | 'soft' | 'heavy'>('none');
  const [trickImpactMap, setTrickImpactMap] = useState<Record<string, CardImpactKind>>({});
  const impactTimerRef = useRef<number | null>(null);
  const timeoutHandledRef = useRef<string | null>(null);

  // Match-long Cumulative Scoring & 30s Hand-Over transition
  const targetScore = tier.targetScore || 500;
  const [roundNumber, setRoundNumber] = useState(1);
  const [cumulativeA, setCumulativeA] = useState(0);
  const [cumulativeB, setCumulativeB] = useState(0);
  const [roundHistory, setRoundHistory] = useState<RoundHistoryEntry[]>([]);
  const [handOverSeconds, setHandOverSeconds] = useState(HAND_OVER_TIMEOUT_SECONDS);
  const [nextHandReadySeats, setNextHandReadySeats] = useState<boolean[]>([
    false,
    false,
    false,
    false,
  ]);
  const [videoAuditId] = useState(
    () => `VID-ENC-${Math.floor(10000 + Math.random() * 89999)}-SRV`
  );
  const [lastMatchId, setLastMatchId] = useState(() => `m_${Date.now().toString().slice(-4)}`);

  const [handSummary, setHandSummary] = useState<{
    won: boolean;
    myTeamFinal: number;
    oppTeamFinal: number;
    wasShelem: boolean;
    potDelta: number;
    nextCumulativeA: number;
    nextCumulativeB: number;
    matchFinished: boolean;
  } | null>(null);

  const maxPoints = getMaxDeckPoints(tier.jokerMode);
  const kittySize = getKittySize(tier.jokerMode);
  const backOption = CARD_BACK_OPTIONS.find((b) => b.id === cardBack) || CARD_BACK_OPTIONS[0];

  const shouldUseServerBot = (!isPractice || practiceMode === 'online') && !offlineFallback;

  const showTableNotice = (msg: string) => {
    setTableNotice(msg);
    window.setTimeout(() => {
      setTableNotice((cur) => (cur === msg ? null : cur));
    }, 3000);
  };

  const clearDealTimers = () => {
    dealTimersRef.current.forEach((id) => window.clearTimeout(id));
    dealTimersRef.current = [];
  };

  const scheduleDealTimer = (fn: () => void, delayMs: number) => {
    const id = window.setTimeout(fn, delayMs);
    dealTimersRef.current.push(id);
    return id;
  };

  const spawnFlyingCard = (target: FlyingDealCard['target'], rot = 0) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setFlyingCards((prev) => [...prev.slice(-6), { id, target, rot }]);
    scheduleDealTimer(() => {
      setFlyingCards((prev) => prev.filter((item) => item.id !== id));
    }, 260);
  };

  const beginDealingSequence = (
    plannedHands: [Card[], Card[], Card[], Card[]],
    plannedKitty: Card[],
    receiverSeat: number
  ) => {
    const dSeat = (receiverSeat + 3) % 4;
    const seatNames = SEAT_INFO.map((s) => (s.seat === 0 ? 'شما' : s.name));
    setPhase('DEALING');
    setFirstReceiverSeat(receiverSeat);
    setDealerSeat(dSeat);
    setTurnSeat(receiverSeat);
    setHands([[], [], [], []]);
    setKitty(plannedKitty);
    setKittyDealtCount(0);
    setDealStatusMsg(`پخش ۱۲ برگ برای ${seatNames[receiverSeat]}`);

    const seatTarget = (seat: number): FlyingDealCard['target'] =>
      seat === 0 ? 's0' : seat === 1 ? 's1' : seat === 2 ? 's2' : 's3';

    const seat1 = receiverSeat;
    const seat2 = (receiverSeat + 1) % 4;
    const seat3 = (receiverSeat + 2) % 4;
    const seat4 = dSeat;

    const CARD_STEP_MS = 52;
    const STAGE_GAP_MS = 160;
    const KITTY_STEP_MS = 88;
    let cursorMs = 160;

    const dealSeatCards = (seat: number, label: string) => {
      const target = seatTarget(seat);
      const cards = plannedHands[seat];
      scheduleDealTimer(() => {
        setTurnSeat(seat);
        setDealStatusMsg(label);
      }, cursorMs);

      cards.forEach((card, idx) => {
        const at = cursorMs + idx * CARD_STEP_MS;
        scheduleDealTimer(() => {
          spawnFlyingCard(target, (idx - 5.5) * 2.5);
          if (idx % 3 === 0) playUiTone('card', soundEnabled);
          setHands((prev) => {
            const next: [Card[], Card[], Card[], Card[]] = [prev[0], prev[1], prev[2], prev[3]];
            next[seat] = seat === 0 ? sortHand([...prev[0], card]) : [...prev[seat], card];
            return next;
          });
        }, at);
      });
      cursorMs += cards.length * CARD_STEP_MS + STAGE_GAP_MS;
    };

    dealSeatCards(seat1, `نفر اول (${seatNames[seat1]}): ۱۲ برگ`);
    dealSeatCards(seat2, `دست راست (${seatNames[seat2]}): ۱۲ برگ`);
    dealSeatCards(seat3, `نفر سوم (${seatNames[seat3]}): ۱۲ برگ`);

    scheduleDealTimer(() => {
      setTurnSeat(seat4);
      setDealStatusMsg(`گذاشتن ${toFa(plannedKitty.length)} برگ زمین...`);
    }, cursorMs);

    plannedKitty.forEach((_, idx) => {
      const at = cursorMs + idx * KITTY_STEP_MS;
      scheduleDealTimer(() => {
        spawnFlyingCard('kitty', (idx - (plannedKitty.length - 1) / 2) * 3);
        playUiTone('card', soundEnabled);
        setKittyDealtCount(idx + 1);
      }, at);
    });
    cursorMs += plannedKitty.length * KITTY_STEP_MS + STAGE_GAP_MS;

    dealSeatCards(seat4, `نفر آخر · پخش‌کننده (${seatNames[seat4]}): ۱۲ برگ`);

    scheduleDealTimer(() => {
      setFlyingCards([]);
      setDealStatusMsg('');
      setPhase('BIDDING');
      setTurnSeat(receiverSeat);
      setTurnSeconds(15);
      playUiTone('tick', soundEnabled);
    }, cursorMs + 200);
  };

  const startNewHand = (isInitial = false) => {
    clearDealTimers();
    if (!isInitial && handSummary?.matchFinished) {
      setCumulativeA(0);
      setCumulativeB(0);
      setRoundHistory([]);
      setRoundNumber(1);
    } else if (!isInitial) {
      setRoundNumber((r) => r + 1);
    }

    const dealt = dealShelemHands(tier.jokerMode);
    setHands([[], [], [], []]);
    setKitty(dealt.kitty);
    setKittyDealtCount(0);
    setAceDraws([]);
    setAceWinnerSeat(null);
    setFlyingCards([]);
    setTurnSeconds(15);
    setCurrentBid(95);
    setBidderSeat(null);
    setPassedSeats([]);
    setSeatBids({});
    setUserBidInput(105);
    setPickedHandCardId(null);
    setPickedKittyCardId(null);
    setSwapCount(0);
    setDiscardedCards([]);
    setTrumpSuit(null);
    setDiscardedPoints(0);
    setDragState(null);
    setTrick([]);
    setTrickIndex(1);
    setResolvingTrick(false);
    setLastTrickWinnerMsg(null);
    setScoreTeamA(0);
    setScoreTeamB(0);
    setTricksTeamA(0);
    setTricksTeamB(0);
    setMoveLogs([]);
    setPlayedHistory([]);
    setHandSummary(null);
    setHandOverSeconds(HAND_OVER_TIMEOUT_SECONDS);
    setNextHandReadySeats([false, false, false, false]);

    if (isInitial) {
      const { draws, aceSeat } = generateAceDrawSequence();
      setPhase('ACE_DRAW');
      setTurnSeat(0);
      setDealStatusMsg('پخش کارت برای تعیین نفر اول (تک)...');

      const FLIP_STEP_MS = 300;
      draws.forEach((draw, idx) => {
        const at = 240 + idx * FLIP_STEP_MS;
        scheduleDealTimer(() => {
          setTurnSeat(draw.seat);
          spawnFlyingCard(
            draw.seat === 0 ? 's0' : draw.seat === 1 ? 's1' : draw.seat === 2 ? 's2' : 's3',
            0
          );
          playUiTone(draw.isAce ? 'win' : 'card', soundEnabled);
          setAceDraws((prev) => {
            const filtered = prev.filter((item) => item.seat !== draw.seat);
            return [...filtered, draw];
          });

          if (draw.isAce) {
            const winnerName = draw.seat === 0 ? 'شما' : SEAT_INFO[draw.seat].name;
            setAceWinnerSeat(draw.seat);
            setFirstReceiverSeat(draw.seat);
            setDealerSeat((draw.seat + 3) % 4);
            setDealStatusMsg(`تک به ${winnerName} رسید! نفر اول برگ می‌گیرد`);
            showBubble(draw.seat, 'تک رسید! نفر اول');
          }
        }, at);
      });

      const finishDrawMs = 240 + draws.length * FLIP_STEP_MS + 900;
      scheduleDealTimer(() => {
        setAceDraws([]);
        setAceWinnerSeat(null);
        beginDealingSequence(dealt.hands, dealt.kitty, aceSeat);
      }, finishDrawMs);
    } else {
      const nextFirst = (firstReceiverSeat + 1) % 4;
      beginDealingSequence(dealt.hands, dealt.kitty, nextFirst);
    }
  };

  const attachVideoStream = (stream: MediaStream | null) => {
    const el = videoRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = true;
    el.playsInline = true;
    void el.play().catch(() => {});
  };

  useEffect(() => {
    startNewHand(true);
    return () => {
      clearDealTimers();
      if (activeStreamRef.current) {
        stopStreamSafely(activeStreamRef.current);
        activeStreamRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (cameraStream && cameraStream !== activeStreamRef.current) {
      activeStreamRef.current = cameraStream;
      setActiveStream(cameraStream);
      setCamOn(
        Boolean(cameraStream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)) &&
          !simulatedCam
      );
      setMicOn(
        Boolean(cameraStream.getAudioTracks().some((t) => t.readyState === 'live' && t.enabled))
      );
    }
  }, [cameraStream, simulatedCam]);

  useEffect(() => {
    if (activeStream && camOn) {
      attachVideoStream(activeStream);
    }
  }, [activeStream, camOn]);

  const mediaViolated = !isPractice && tier.requiresCameraMic && (!camOn || !micOn);

  useEffect(() => {
    if (!mediaViolated || phase === 'HAND_OVER') {
      setMediaCountdown(MEDIA_ENFORCE_SECONDS);
      return;
    }
    const timer = window.setInterval(() => {
      setMediaCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mediaViolated, phase]);

  useEffect(() => {
    if (!mediaViolated || phase === 'HAND_OVER' || mediaCountdown > 0) return;
    onExitTable();
  }, [mediaCountdown, mediaViolated, phase, onExitTable]);

  // HAND_OVER 30-second auto-advance + 4-player "برو دست بعد" ready ticks (paused if match finished)
  useEffect(() => {
    if (phase !== 'HAND_OVER' || handSummary?.matchFinished) return;
    setHandOverSeconds(HAND_OVER_TIMEOUT_SECONDS);
    setNextHandReadySeats([false, false, false, false]);

    const t1 = window.setTimeout(() => {
      setNextHandReadySeats((p) => [p[0], true, p[2], p[3]]);
    }, 1200);
    const t2 = window.setTimeout(() => {
      setNextHandReadySeats((p) => [p[0], p[1], true, p[3]]);
    }, 2300);
    const t3 = window.setTimeout(() => {
      setNextHandReadySeats((p) => [p[0], p[1], p[2], true]);
    }, 3400);

    const interval = window.setInterval(() => {
      setHandOverSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearInterval(interval);
    };
  }, [phase, handSummary?.matchFinished]);

  useEffect(() => {
    if (phase !== 'HAND_OVER' || handSummary?.matchFinished) return;
    if (handOverSeconds <= 0 || nextHandReadySeats.every(Boolean)) {
      const t = window.setTimeout(() => {
        startNewHand(false);
      }, 450);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, handOverSeconds, nextHandReadySeats, handSummary?.matchFinished]);

  const showBubble = (seat: number, text: string) => {
    if (seat !== 0 && activeStreamRef.current) {
      setStreamRemotePlaybackActive(activeStreamRef.current, true);
      window.setTimeout(() => {
        setStreamRemotePlaybackActive(activeStreamRef.current, false);
      }, 900);
    }
    setSeatBubbles((prev) => ({ ...prev, [seat]: text }));
    setTimeout(() => {
      setSeatBubbles((prev) => {
        const next = { ...prev };
        delete next[seat];
        return next;
      });
    }, 2600);
  };

  const requestTableMedia = async (opts: { wantVideo: boolean; wantAudio: boolean }) => {
    const { wantVideo, wantAudio } = opts;
    if (!wantVideo && !wantAudio) return;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('UNSUPPORTED');
      }

      const attempts: MediaStreamConstraints[] = [];
      if (wantVideo && wantAudio) {
        attempts.push(
          {
            video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
            audio: VOICE_AUDIO_CONSTRAINTS,
          },
          { video: true, audio: VOICE_AUDIO_CONSTRAINTS },
          { video: true, audio: true },
          { video: true, audio: false }
        );
      } else if (wantVideo) {
        attempts.push(
          {
            video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
            audio: false,
          },
          { video: true, audio: false }
        );
      } else {
        attempts.push({ video: false, audio: VOICE_AUDIO_CONSTRAINTS }, { video: false, audio: true });
      }

      let freshStream: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          freshStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
          const errName = (err as { name?: string })?.name;
          if (
            errName === 'NotAllowedError' ||
            errName === 'PermissionDeniedError' ||
            errName === 'SecurityError'
          ) {
            throw err;
          }
        }
      }

      if (!freshStream) {
        throw lastErr || new Error('NO_DEVICE');
      }

      const processedFresh =
        freshStream.getAudioTracks().length > 0
          ? attachEchoSafeAudioToStream(freshStream)
          : freshStream;

      const prevStream = activeStreamRef.current;
      const keepVideo =
        processedFresh.getVideoTracks().length > 0
          ? processedFresh.getVideoTracks()
          : prevStream?.getVideoTracks().filter((t) => t.readyState === 'live') || [];
      const keepAudio =
        processedFresh.getAudioTracks().length > 0
          ? processedFresh.getAudioTracks()
          : prevStream?.getAudioTracks().filter((t) => t.readyState === 'live') || [];

      if (prevStream) {
        if (processedFresh.getVideoTracks().length > 0) {
          prevStream.getVideoTracks().forEach((t) => t.stop());
        }
        if (processedFresh.getAudioTracks().length > 0) {
          stopAudioTracksSafely(prevStream.getAudioTracks());
        }
      }

      const merged = new MediaStream([...keepVideo, ...keepAudio]);
      activeStreamRef.current = merged;
      setActiveStream(merged);

      const hasLiveVideo = merged.getVideoTracks().some((t) => t.readyState === 'live');
      const hasLiveAudio = merged.getAudioTracks().some((t) => t.readyState === 'live');
      if (wantVideo) setCamOn(hasLiveVideo);
      if (wantAudio) setMicOn(hasLiveAudio);

      attachVideoStream(merged);
      if (wantVideo && hasLiveVideo) {
        showTableNotice('دوربین زنده شما روی میز فعال شد');
      }
    } catch (err) {
      const errName = (err as { name?: string; message?: string })?.name || (err as Error)?.message;
      if (wantVideo) setCamOn(false);
      if (wantAudio) setMicOn(false);
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'
      ) {
        showTableNotice('دسترسی دوربین توسط مرورگر رد شد؛ مجوز دوربین را فعال کنید.');
      } else if (
        errName === 'NotFoundError' ||
        errName === 'DevicesNotFoundError' ||
        errName === 'NO_DEVICE'
      ) {
        showTableNotice('دوربین یا میکروفون روی دستگاه شناسایی نشد.');
      } else if (errName === 'UNSUPPORTED') {
        showTableNotice('مرورگر در این وضعیت اجازه دسترسی به دوربین را نمی‌دهد.');
      } else {
        showTableNotice('امکان روشن کردن دوربین وجود ندارد.');
      }
    }
  };

  const toggleMic = () => {
    playUiTone('click', soundEnabled);
    const liveAudio =
      activeStreamRef.current?.getAudioTracks().filter((t) => t.readyState === 'live') || [];
    if (liveAudio.length > 0) {
      const next = !micOn;
      setStreamMicEnabled(activeStreamRef.current, next);
      setMicOn(next);
    } else {
      void requestTableMedia({ wantVideo: camOn, wantAudio: true });
    }
  };

  const toggleCam = () => {
    playUiTone('click', soundEnabled);
    const liveVideo =
      activeStreamRef.current?.getVideoTracks().filter((t) => t.readyState === 'live') || [];
    if (liveVideo.length > 0) {
      const next = !camOn;
      liveVideo.forEach((t) => {
        t.enabled = next;
      });
      setCamOn(next);
      if (next && activeStreamRef.current) {
        window.setTimeout(() => attachVideoStream(activeStreamRef.current), 20);
      }
    } else {
      void requestTableMedia({ wantVideo: true, wantAudio: micOn });
    }
  };

  const handleInspectSeat = (seatIdx: number) => {
    playUiTone('click', soundEnabled);
    if (seatIdx === 0) {
      setInspectPlayer({
        id: user.id,
        displayName: user.displayName,
        handle: user.handle,
        avatarUrl: user.avatarUrl || '/assets/av-me.jpg',
        level: user.level,
        isVip: user.isVip,
        vipTierTitle: user.isVip ? 'شلم‌باز ویژه VIP' : 'بازیکن رسمی',
        phoneVerified: user.phoneVerified,
        gamesPlayed: user.gamesPlayed,
        wins: user.wins,
        shelemCount: user.shelemCount,
        leagueRank: user.leagueRank,
        bio: user.bio,
      });
    } else if (seatIdx === 1) {
      setInspectPlayer({
        id: 'bot-1',
        displayName: 'حریف ۱',
        handle: '@bot_seat_1',
        avatarUrl: '/assets/av-1.jpg',
        level: 0,
        isVip: false,
        vipTierTitle: 'هوش مصنوعی میز',
        phoneVerified: false,
        gamesPlayed: 0,
        wins: 0,
        shelemCount: 0,
        leagueRank: 0,
        bio: 'بازیکن خودکار در بازی تمرینی.',
      });
    } else if (seatIdx === 2) {
      setInspectPlayer({
        id: 'bot-2',
        displayName: 'یار شما',
        handle: '@bot_seat_2',
        avatarUrl: '/assets/av-2.jpg',
        level: 0,
        isVip: false,
        vipTierTitle: 'هوش مصنوعی میز',
        phoneVerified: false,
        gamesPlayed: 0,
        wins: 0,
        shelemCount: 0,
        leagueRank: 0,
        bio: 'هم‌تیمی خودکار در بازی تمرینی.',
      });
    } else {
      setInspectPlayer({
        id: 'bot-3',
        displayName: 'حریف ۲',
        handle: '@bot_seat_3',
        avatarUrl: '/assets/av-3.jpg',
        level: 0,
        isVip: false,
        vipTierTitle: 'هوش مصنوعی میز',
        phoneVerified: false,
        gamesPlayed: 0,
        wins: 0,
        shelemCount: 0,
        leagueRank: 0,
        bio: 'بازیکن خودکار در بازی تمرینی.',
      });
    }
  };

  const advanceBidding = (
    nextPassed: number[],
    nextBidder: number | null,
    nextBidVal: number,
    fromSeat: number
  ) => {
    if (nextPassed.length >= 3 && nextBidder !== null) {
      void finishBidding(nextBidder, nextBidVal);
      return;
    }
    if (nextPassed.length === 4) {
      void finishBidding(dealerSeat, 100);
      return;
    }

    let next = (fromSeat + 1) % 4;
    for (let i = 0; i < 4; i++) {
      if (!nextPassed.includes(next)) break;
      next = (next + 1) % 4;
    }
    setTurnSeat(next);
    setTurnSeconds(15);
    setUserBidInput(Math.min(maxPoints, Math.max(100, nextBidVal + 5)));
  };

  const finishBidding = async (winnerSeat: number, finalBid: number) => {
    setBidderSeat(winnerSeat);
    setCurrentBid(finalBid);
    if (winnerSeat === 0) {
      // Reveal kitty face-up on felt between Seat 3 & Seat 1 for 1-by-1 swapping
      setPickedHandCardId(null);
      setPickedKittyCardId(null);
      setSwapCount(0);
      setPhase('KITTY_DISCARD');
      setTurnSeat(0);
      setTurnSeconds(35);
      playUiTone('win', soundEnabled);
    } else {
      const merged = sortHand([...hands[winnerSeat], ...kitty]);
      let discards: Card[] = [];
      let kept: Card[] = [];
      if (shouldUseServerBot) {
        try {
          const res = await requestServerBotKittyDiscard({
            mergedHand: merged,
            jokerMode: tier.jokerMode,
          });
          discards = res.discards;
          kept = res.kept;
        } catch {
          setOfflineFallback(true);
          showTableNotice('اتصال سرور قطع شد — ربات آفلاین بازی را ادامه می‌دهد');
          const localRes = chooseBotKittyDiscards(merged, tier.jokerMode);
          discards = localRes.discards;
          kept = localRes.kept;
        }
      } else {
        const localRes = chooseBotKittyDiscards(merged, tier.jokerMode);
        discards = localRes.discards;
        kept = localRes.kept;
      }

      const dPts = discards.reduce((sum, c) => sum + c.points, 0);
      setHands((prev) => {
        const copy: [Card[], Card[], Card[], Card[]] = [...prev] as [Card[], Card[], Card[], Card[]];
        copy[winnerSeat] = kept;
        return copy;
      });
      setDiscardedCards(discards);
      setTrumpSuit(null);
      setDiscardedPoints(dPts);
      setTricksTeamA(0);
      setTricksTeamB(0);
      setPhase('PLAYING');
      setTurnSeat(winnerSeat);
      setTurnSeconds(15);
      showBubble(winnerSeat, 'کارت زمین را گذاشتم');
    }
  };

  // Bot Bidding Effect (server pro bot when online, offline heuristic + fallback)
  useEffect(() => {
    if (phase !== 'BIDDING') return;
    if (turnSeat === 0 && !aiTakeover) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      let maxBid = 100;
      let shouldBidOverPartner = false;

      if (shouldUseServerBot) {
        try {
          const res = await requestServerBotBid({
            hand: hands[turnSeat],
            jokerMode: tier.jokerMode,
            context: {
              seat: turnSeat,
              bidderSeat,
              passedSeats,
              currentBid,
            },
          });
          maxBid = res.maxBid;
          shouldBidOverPartner = res.shouldBidOverPartner;
        } catch {
          setOfflineFallback(true);
          showTableNotice('اتصال سرور قطع شد — ربات آفلاین بازی را ادامه می‌دهد');
          const local = evaluateHandStrength(hands[turnSeat], tier.jokerMode, {
            seat: turnSeat,
            bidderSeat,
            passedSeats,
            currentBid,
          });
          maxBid = local.maxBid;
          shouldBidOverPartner = local.shouldBidOverPartner;
        }
      } else {
        const local = evaluateHandStrength(hands[turnSeat], tier.jokerMode, {
          seat: turnSeat,
          bidderSeat,
          passedSeats,
          currentBid,
        });
        maxBid = local.maxBid;
        shouldBidOverPartner = local.shouldBidOverPartner;
      }

      if (cancelled) return;
      const minRequired = Math.max(100, currentBid + 5);
      if (shouldBidOverPartner && currentBid < maxPoints && maxBid >= minRequired) {
        const newBid = Math.min(maxPoints, minRequired);
        playUiTone('tick', soundEnabled);
        setCurrentBid(newBid);
        setBidderSeat(turnSeat);
        setSeatBids((prev) => ({ ...prev, [turnSeat]: `${toFa(newBid)}` }));
        advanceBidding(passedSeats, turnSeat, newBid, turnSeat);
      } else {
        playUiTone('click', soundEnabled);
        const nextPassed = [...passedSeats, turnSeat];
        setPassedSeats(nextPassed);
        setSeatBids((prev) => ({ ...prev, [turnSeat]: 'پاس' }));
        advanceBidding(nextPassed, bidderSeat, currentBid, turnSeat);
      }
    }, 620);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, turnSeat, aiTakeover, currentBid, passedSeats, shouldUseServerBot]);

  const triggerCardImpact = (impact: CardImpactKind) => {
    playCardSlamSound(impact, soundEnabled);
    triggerCardImpactHaptic(impact);
    if (impact === 'normal') return;
    const mode: 'soft' | 'heavy' = impact === 'joker' || impact === 'cut' ? 'heavy' : 'soft';
    if (impactTimerRef.current !== null) window.clearTimeout(impactTimerRef.current);
    setBoardImpact(mode);
    impactTimerRef.current = window.setTimeout(() => {
      setBoardImpact('none');
      impactTimerRef.current = null;
    }, 400);
  };

  const playCardFromSeat = (seat: number, card: Card) => {
    if (resolvingTrick || phase !== 'PLAYING' || turnSeat !== seat) return;
    const seatHand = hands[seat];
    if (!seatHand || !seatHand.some((c) => c.id === card.id)) return;
    const trickLead = getTrickLeadSuit(trick, trumpSuit);
    if (!isCardPlayable(card, seatHand, trickLead, trumpSuit)) return;

    let activeTrump: Suit | null = trumpSuit;
    if (activeTrump === null && trick.length === 0) {
      const firstSuit: Suit = card.suit === 'joker' ? 'spades' : card.suit;
      activeTrump = firstSuit;
      setTrumpSuit(firstSuit);
      showBubble(seat, `حکم: ${SUIT_NAMES_FA[firstSuit]}`);
    }

    const impact = getCardImpactKind(card, trick, activeTrump);
    triggerCardImpact(impact);
    setTrickImpactMap((prev) => ({ ...prev, [card.id]: impact }));

    const updatedTrick = [...trick, { seat, card }];
    setHands((prev) => {
      const next: [Card[], Card[], Card[], Card[]] = [...prev] as [Card[], Card[], Card[], Card[]];
      next[seat] = next[seat].filter((c) => c.id !== card.id);
      return next;
    });
    setTrick(updatedTrick);

    if (updatedTrick.length < 4) {
      setTurnSeat((seat + 1) % 4);
      setTurnSeconds(15);
      return;
    }

    setResolvingTrick(true);
    const resolvedTrump: Suit =
      activeTrump ?? (updatedTrick[0].card.suit !== 'joker' ? updatedTrick[0].card.suit : 'spades');
    const { winnerSeat, points } = resolveTrickWinner(updatedTrick, resolvedTrump);
    const winnerTeam = SEAT_INFO[winnerSeat].team;
    const isLastTrick = trickIndex >= 12;

    const newLog: TrickMoveLog = {
      trickNumber: trickIndex,
      winnerName: winnerSeat === 0 ? `شما (${user.displayName})` : SEAT_INFO[winnerSeat].name,
      winnerSeat,
      pointsEarned: points,
      cards: updatedTrick.map((t) => ({
        seat: t.seat,
        playerName: t.seat === 0 ? `شما (${user.displayName})` : SEAT_INFO[t.seat].name,
        cardLabel: getCardLabelFa(t.card),
        card: t.card,
      })),
    };

    const nextScoreA = scoreTeamA + (winnerTeam === 'A' ? points : 0);
    const nextScoreB = scoreTeamB + (winnerTeam === 'B' ? points : 0);
    setLastTrickWinnerMsg(`دست ${toFa(trickIndex)}: ${SEAT_INFO[winnerSeat].name} (+${toFa(points)})`);
    setMoveLogs((prev) => [...prev, newLog]);
    const trickLeadSeat = updatedTrick[0].seat;
    setPlayedHistory((prev) => [
      ...prev,
      ...updatedTrick.map((t) => ({
        trickNumber: trickIndex,
        leadSeat: trickLeadSeat,
        seat: t.seat,
        card: t.card,
      })),
    ]);

    setTimeout(() => {
      if (winnerTeam === 'A') {
        setTricksTeamA((t) => t + 1);
      } else {
        setTricksTeamB((t) => t + 1);
      }
      setTrick([]);
      setResolvingTrick(false);

      if (isLastTrick) {
        const bidderTeam = bidderSeat !== null ? SEAT_INFO[bidderSeat].team : 'A';
        // برگ‌های دورریخته حکم یک «دستِ از پیش برده» است: امتیاز برگ‌ها + ۵ امتیاز دست
        const finalA = nextScoreA + (bidderTeam === 'A' ? discardedPoints + 5 : 0);
        const finalB = nextScoreB + (bidderTeam === 'B' ? discardedPoints + 5 : 0);
        setScoreTeamA(finalA);
        setScoreTeamB(finalB);

        const bidderIsA = bidderTeam === 'A';
        const bidderScore = bidderIsA ? finalA : finalB;
        const oppScore = bidderIsA ? finalB : finalA;
        const finalTricksA = tricksTeamA + (winnerTeam === 'A' ? 1 : 0);
        const finalTricksB = tricksTeamB + (winnerTeam === 'B' ? 1 : 0);
        const bidderTricks = bidderIsA ? finalTricksA : finalTricksB;
        const wasShelem = bidderTricks === 12;

        const scoreRes = calculateShelemHandScore({
          bidderIsA,
          bidderScore,
          oppScore,
          currentBid,
          jokerMode: tier.jokerMode,
          wasShelem,
        });

        const teamAWon = bidderIsA ? scoreRes.made || wasShelem : !(scoreRes.made || wasShelem);

        const nextCumA = cumulativeA + scoreRes.deltaA;
        const nextCumB = cumulativeB + scoreRes.deltaB;
        const matchFinished = nextCumA >= targetScore || nextCumB >= targetScore;
        const overallMatchWon = nextCumA >= nextCumB;

        setCumulativeA(nextCumA);
        setCumulativeB(nextCumB);
        setRoundHistory((prev) => [
          ...prev,
          {
            round: roundNumber,
            teamAScore: finalA,
            teamBScore: finalB,
            contractBid: currentBid,
            bidderName: bidderSeat !== null ? SEAT_INFO[bidderSeat].name : 'حاکم',
            won: teamAWon,
          },
        ]);

        const feeMul = user.isVip ? 3.96 : 3.6;
        const matchWinPrize =
          tier.currency === 'USDT'
            ? Number((tier.entryFee * feeMul).toFixed(2))
            : Math.round(tier.entryFee * feeMul);

        const coinsDelta =
          !matchFinished || isPractice || tier.currency !== 'COINS'
            ? 0
            : overallMatchWon
            ? matchWinPrize - tier.entryFee
            : -tier.entryFee;
        const usdtDelta =
          !matchFinished || isPractice || tier.currency !== 'USDT'
            ? 0
            : overallMatchWon
            ? matchWinPrize - tier.entryFee
            : -tier.entryFee;
        const potDelta = !matchFinished ? 0 : tier.currency === 'USDT' ? usdtDelta : coinsDelta;

        const matchId = `m_${Date.now().toString().slice(-4)}`;
        setLastMatchId(matchId);

        const matchRecord: MatchHistoryItem = {
          id: matchId,
          dateLabel: 'هم‌اکنون',
          tableName: isPractice
            ? practiceMode === 'online'
              ? 'تمرین آنلاین (سرور)'
              : 'تمرین آفلاین'
            : tier.title,
          modeLabel: `${tier.jokerMode ? 'با جوکر' : 'بدون جوکر'} · ${
            tier.requiresCameraMic && !isPractice
              ? 'دوربین زنده'
              : practiceMode === 'online'
              ? 'ربات سرور'
              : 'آفلاین/تمرینی'
          }`,
          result: overallMatchWon ? 'WIN' : 'LOSS',
          myScore: nextCumA,
          opponentScore: nextCumB,
          potDelta,
          currency: tier.currency,
          wasShelem,
          aiTakeoverUsed: aiEverUsed,
          videoAuditId,
          trumpSuit: resolvedTrump,
          antiCheat: Boolean(tier.antiCheat),
          practiceMode: isPractice ? practiceMode : undefined,
          bidderSeat: bidderSeat ?? 0,
          contractBid: currentBid,
          moves: [...moveLogs, newLog],
        };

        playUiTone(
          matchFinished ? (overallMatchWon ? 'win' : 'click') : teamAWon ? 'win' : 'click',
          soundEnabled
        );
        setHandSummary({
          won: matchFinished ? overallMatchWon : teamAWon,
          myTeamFinal: finalA,
          oppTeamFinal: finalB,
          wasShelem,
          potDelta,
          nextCumulativeA: nextCumA,
          nextCumulativeB: nextCumB,
          matchFinished,
        });
        setPhase('HAND_OVER');
        if (matchFinished) {
          const rule = !isPractice ? DEFAULT_TABLE_XP_RULES[tier.id] : undefined;
          const tableXpDelta = rule ? (overallMatchWon ? rule.win : rule.loss) : 0;
          onCompleteMatch({
            match: matchRecord,
            coinsDelta,
            usdtDelta,
            xpDelta: tableXpDelta,
            won: overallMatchWon,
            wasShelem,
          });
        }
      } else {
        setScoreTeamA(nextScoreA);
        setScoreTeamB(nextScoreB);
        setTrickIndex((prev) => prev + 1);
        setTurnSeat(winnerSeat);
        setTurnSeconds(15);
      }
    }, 900);
  };

  // Bot Card Play Effect (Server Pro Bot with Automatic Offline Fallback)
  useEffect(() => {
    if (phase !== 'PLAYING' || resolvingTrick) return;
    if (turnSeat === 0 && !aiTakeover) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      const hand = hands[turnSeat];
      if (!hand || hand.length === 0) return;

      let chosen: Card;
      if (shouldUseServerBot) {
        try {
          const res = await requestServerBotPlayCard({
            hand,
            trick,
            trumpSuit,
            seat: turnSeat,
            jokerMode: tier.jokerMode,
            context: {
              playedHistory,
              discardedCards,
              bidderSeat,
              currentBid,
              scoreTeamA,
              scoreTeamB,
              trickIndex,
            },
          });
          chosen = res.card;
        } catch {
          setOfflineFallback(true);
          showTableNotice('اتصال سرور قطع شد — ربات آفلاین بازی را ادامه می‌دهد');
          chosen = chooseAiCard(hand, trick, trumpSuit, turnSeat, tier.jokerMode, {
            playedHistory,
            discardedCards,
            bidderSeat,
            currentBid,
            scoreTeamA,
            scoreTeamB,
            trickIndex,
          });
        }
      } else {
        chosen = chooseAiCard(hand, trick, trumpSuit, turnSeat, tier.jokerMode, {
          playedHistory,
          discardedCards,
          bidderSeat,
          currentBid,
          scoreTeamA,
          scoreTeamB,
          trickIndex,
        });
      }

      if (!cancelled) {
        playCardFromSeat(turnSeat, chosen);
      }
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, turnSeat, resolvingTrick, aiTakeover, trick, shouldUseServerBot]);

  // Turn countdown timer across BIDDING, KITTY_DISCARD, and PLAYING
  useEffect(() => {
    if (phase !== 'PLAYING' && phase !== 'BIDDING' && phase !== 'KITTY_DISCARD') return;
    if (resolvingTrick) return;
    timeoutHandledRef.current = null;
    const interval = window.setInterval(() => {
      setTurnSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase, turnSeat, resolvingTrick, trickIndex, currentBid, passedSeats.length]);

  // Last 5 seconds tick-tock warning on player's own turn
  useEffect(() => {
    if (resolvingTrick) return;
    const isHumanTurn =
      (phase === 'BIDDING' && turnSeat === 0 && !aiTakeover) ||
      phase === 'KITTY_DISCARD' ||
      (phase === 'PLAYING' && turnSeat === 0 && !aiTakeover);
    if (!isHumanTurn) return;
    if (turnSeconds >= 1 && turnSeconds <= 5) {
      playTickTockSound(turnSeconds, soundEnabled);
    }
  }, [turnSeconds, phase, turnSeat, aiTakeover, resolvingTrick, soundEnabled]);

  // Auto-bid / auto-kitty / auto-play when turn timer reaches 0
  useEffect(() => {
    if (turnSeconds > 0 || resolvingTrick) return;
    if (phase !== 'PLAYING' && phase !== 'BIDDING' && phase !== 'KITTY_DISCARD') return;
    if (turnSeat !== 0 && phase !== 'KITTY_DISCARD') return;

    const turnKey = `${roundNumber}_${phase}_${trickIndex}_${turnSeat}_${currentBid}_${passedSeats.length}`;
    if (timeoutHandledRef.current === turnKey) return;
    timeoutHandledRef.current = turnKey;

    if (phase === 'BIDDING' && turnSeat === 0) {
      const minRequired = Math.max(100, currentBid + 5);
      const decision = evaluateHandStrength(hands[0], tier.jokerMode, {
        seat: 0,
        bidderSeat,
        passedSeats,
        currentBid,
      });
      if (decision.shouldBidOverPartner && currentBid < maxPoints && decision.maxBid >= minRequired) {
        const newBid = Math.min(maxPoints, minRequired);
        playUiTone('tick', soundEnabled);
        setCurrentBid(newBid);
        setBidderSeat(0);
        setSeatBids((p) => ({ ...p, 0: toFa(newBid) }));
        showBubble(0, `زمان تمام شد — پیشنهاد ${toFa(newBid)}`);
        advanceBidding(passedSeats, 0, newBid, 0);
      } else {
        playUiTone('click', soundEnabled);
        const nextPassed = [...passedSeats, 0];
        setPassedSeats(nextPassed);
        setSeatBids((p) => ({ ...p, 0: 'پاس' }));
        showBubble(0, 'زمان تمام شد — پاس');
        advanceBidding(nextPassed, bidderSeat, currentBid, 0);
      }
      return;
    }

    if (phase === 'KITTY_DISCARD') {
      const merged = sortHand([...hands[0], ...kitty]);
      const { discards, kept } = chooseBotKittyDiscards(merged, tier.jokerMode);
      const dPts = discards.reduce((s, c) => s + c.points, 0);
      setHands((prev) => [kept, prev[1], prev[2], prev[3]]);
      setKitty([]);
      setDiscardedCards(discards);
      setDiscardedPoints(dPts);
      setPickedHandCardId(null);
      setPickedKittyCardId(null);
      setTricksTeamA(0);
      setTricksTeamB(0);
      setPhase('PLAYING');
      setTurnSeat(0);
      setTurnSeconds(15);
      playUiTone('win', soundEnabled);
      showBubble(0, 'زمان تمام شد — زمین توسط ربات ثبت شد');
      return;
    }

    if (phase === 'PLAYING' && turnSeat === 0 && hands[0].length > 0) {
      const autoCard = chooseAiCard(hands[0], trick, trumpSuit, 0, tier.jokerMode, {
        playedHistory,
        discardedCards,
        bidderSeat,
        currentBid,
        scoreTeamA,
        scoreTeamB,
        trickIndex,
      });
      showBubble(0, 'زمان تمام شد — برگ خودکار');
      playCardFromSeat(0, autoCard);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnSeconds, phase, turnSeat, resolvingTrick]);

  // Pointer Drag-and-Drop tracking for playable cards
  const isPointerInTrickDropzone = (clientX: number, clientY: number): boolean => {
    const dropEl = dropZoneRef.current;
    const handEl = handContainerRef.current;
    if (!dropEl) return false;
    const r = dropEl.getBoundingClientRect();
    // Generous center target
    const padX = r.width * 0.25;
    const padY = r.height * 0.3;
    const insideDrop =
      clientX >= r.left - padX &&
      clientX <= r.right + padX &&
      clientY >= r.top - padY &&
      clientY <= r.bottom + padY;
    if (!insideDrop) return false;

    // Make sure user did not drag back down onto the bottom hand region
    if (handEl) {
      const hr = handEl.getBoundingClientRect();
      if (clientY >= hr.bottom - hr.height * 0.26) {
        return false;
      }
    }
    return true;
  };

  useEffect(() => {
    if (!dragState) return;

    const handleMove = (e: PointerEvent) => {
      setDragState((prev) => {
        if (!prev) return null;
        const dist = Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY);
        return {
          ...prev,
          curX: e.clientX,
          curY: e.clientY,
          moved: prev.moved || dist > 10,
        };
      });
    };

    const handleUp = (e: PointerEvent) => {
      setDragState((prev) => {
        if (!prev) return null;
        if (prev.moved && isPointerInTrickDropzone(e.clientX, e.clientY)) {
          playCardFromSeat(0, prev.card);
        } else if (!prev.moved) {
          showTableNotice('برای بازی کردن، برگ را به وسط میز بکشید');
        } else {
          playUiTone('click', soundEnabled);
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(dragState)]);

  // 1-by-1 Kitty Swap handlers
  const performKittySwap = (handId: string, kittyId: string) => {
    const hCard = hands[0].find((c) => c.id === handId);
    const kIdx = kitty.findIndex((c) => c.id === kittyId);
    if (!hCard || kIdx === -1) return;
    const kCard = kitty[kIdx];

    playUiTone('card', soundEnabled);
    setHands((prev) => [
      sortHand(prev[0].map((c) => (c.id === handId ? kCard : c))),
      prev[1],
      prev[2],
      prev[3],
    ]);
    setKitty((prev) => prev.map((c, idx) => (idx === kIdx ? hCard : c)));
    setPickedHandCardId(null);
    setPickedKittyCardId(null);
    setSwapCount((c) => c + 1);
  };

  const handleTapHandInSwap = (cardId: string) => {
    playUiTone('click', soundEnabled);
    if (pickedKittyCardId) {
      performKittySwap(cardId, pickedKittyCardId);
    } else {
      setPickedHandCardId((prev) => (prev === cardId ? null : cardId));
    }
  };

  const handleTapKittyInSwap = (cardId: string) => {
    playUiTone('click', soundEnabled);
    if (pickedHandCardId) {
      performKittySwap(pickedHandCardId, cardId);
    } else {
      setPickedKittyCardId((prev) => (prev === cardId ? null : cardId));
    }
  };

  const confirmKittySwapDone = () => {
    if (phase !== 'KITTY_DISCARD') return;
    const dPts = kitty.reduce((s, c) => s + c.points, 0);
    setDiscardedCards(kitty);
    setDiscardedPoints(dPts);
    setPickedHandCardId(null);
    setPickedKittyCardId(null);
    setTricksTeamA(0);
    setTricksTeamB(0);
    setPhase('PLAYING');
    setTurnSeat(0);
    setTurnSeconds(15);
    playUiTone('win', soundEnabled);
  };

  const currentLeadSuit = getTrickLeadSuit(trick, trumpSuit);
  const minValidBid = Math.min(maxPoints, Math.max(100, currentBid + 5));
  const canBidMore = currentBid < maxPoints;
  const effectiveBid = Math.min(maxPoints, Math.max(minValidBid, userBidInput));
  const trumpIsRed = trumpSuit === 'hearts' || trumpSuit === 'diamonds';
  const dragIsOverDrop =
    dragState?.moved && isPointerInTrickDropzone(dragState.curX, dragState.curY);

  return (
    <div className="sl-viewport sl-viewport--table">
      <div className="app" dir="ltr" data-theme={tableTheme}>
        <div
          className={`board ${
            boardImpact === 'heavy' ? 'impact-heavy' : boardImpact === 'soft' ? 'impact-soft' : ''
          }`}
          ref={handContainerRef}
        >
          {/* Top-left Controls: Exit, Settings/AI, and جدول بازی (Mic/Cam removed from top bar) */}
          <div className="topbar">
            <button type="button" onClick={onExitTable} className="tb-btn a" aria-label="خروج از میز" />
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="tb-btn b"
              aria-label="تنظیمات و دستیار هوشمند"
            />
            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setTableScoreOpen(true);
              }}
              className="tb-btn tbl"
              dir="rtl"
              aria-label="جدول بازی"
            >
              <Table2 className="w-3.5 h-3.5 text-[#f5d87d] shrink-0" />
              <span>جدول بازی</span>
            </button>
          </div>

          {/* Turn Clock */}
          <div className={`clock ${turnSeconds <= 5 ? 'urgent' : ''}`}>{toFa(turnSeconds)}</div>

          {/* Center Scoreboard HUD (.hud > .sboard) */}
          <div className="hud" dir="rtl">
            <div className="sboard">
              <div className="sb-title">
                {isPractice
                  ? practiceMode === 'online' && !offlineFallback
                    ? 'تمرین آنلاین (سرور)'
                    : 'تمرین آفلاین'
                  : tier.title}
              </div>
              <div className="sb-hokm">
                {bidderSeat !== null ? (
                  <>
                    تعهد <b>{toFa(currentBid)}</b> · دست فعلی{' '}
                    <b>{toFa(scoreTeamA)}-{toFa(scoreTeamB)}</b> · هدف {toFa(targetScore)}
                  </>
                ) : (
                  `دور ${toFa(roundNumber)} · شرط برد ${toFa(targetScore)}`
                )}
              </div>

              <div className="sb-row">
                <div className="sb-cell">
                  <span className="sb-cap">تیم ما (کل)</span>
                  <span className="sb-num text-[#7ef3cf]">{toFa(cumulativeA + scoreTeamA)}</span>
                </div>
                <div className="sb-cell" aria-hidden="true" />
                <div className="sb-cell">
                  <span className="sb-cap">تیم حریف (کل)</span>
                  <span className="sb-num text-rose-200">{toFa(cumulativeB + scoreTeamB)}</span>
                </div>
              </div>

              <div className={`sb-trump ${!trumpSuit ? 'dim' : trumpIsRed ? 'red' : ''}`}>
                {trumpSuit ? SUIT_SYMBOLS[trumpSuit] : '؟'}
              </div>
            </div>
          </div>

          {/* Top-Right Wallet Chips */}
          <div className="topwallet">
            <div className="coinchip" data-coin-target="true">
              <b>{formatCoins(user.coins)}</b>
            </div>
            <div className="coinchip usdt" data-usdt-target="true">
              <b>{formatUsdt(user.usdt)} توکر</b>
            </div>
          </div>

          {/* Offline Fallback / Drag Hint Toast */}
          {tableNotice && (
            <div
              className="absolute top-[13%] left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-full bg-[#06241d]/95 border border-[#f5d87d]/60 text-[11px] font-bold text-[#ffe8ad] shadow-xl flex items-center gap-1.5 whitespace-nowrap"
              dir="rtl"
            >
              {offlineFallback && <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
              <span>{tableNotice}</span>
            </div>
          )}

          {/* Table Media Condition Warning Banner */}
          {mediaViolated && (
            <div
              className="absolute top-14 left-1/2 -translate-x-1/2 z-30 max-w-[92%] px-3 py-1.5 rounded-full bg-rose-950/90 border border-rose-500/70 text-rose-200 text-[11px] font-bold shadow-xl flex items-center gap-2 backdrop-blur-md"
              dir="rtl"
            >
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>دوربین و صوت الزامی است · {toFa(mediaCountdown)}s</span>
              <button
                type="button"
                onClick={() => {
                  const hasLiveCam = Boolean(
                    activeStreamRef.current?.getVideoTracks().some((t) => t.readyState === 'live')
                  );
                  const hasLiveMic = Boolean(
                    activeStreamRef.current?.getAudioTracks().some((t) => t.readyState === 'live')
                  );
                  if (!hasLiveCam || !hasLiveMic) {
                    void requestTableMedia({ wantVideo: true, wantAudio: true });
                  } else {
                    if (!camOn) toggleCam();
                    if (!micOn) toggleMic();
                  }
                }}
                className="px-2 py-0.5 rounded-md bg-rose-700 hover:bg-rose-600 text-white text-[10px] cursor-pointer"
              >
                فعال‌سازی
              </button>
            </div>
          )}

          {/* Opponent / Partner Seats */}
          {[2, 1, 3].map((seatIdx) => {
            const info = SEAT_INFO[seatIdx];
            const isTurn = turnSeat === seatIdx && phase !== 'HAND_OVER';
            const isBidder = bidderSeat === seatIdx;
            const isDealer = dealerSeat === seatIdx && (phase === 'DEALING' || phase === 'BIDDING');
            const bubble = seatBubbles[seatIdx];
            const seatCls = seatIdx === 2 ? 's2' : seatIdx === 1 ? 's1' : 's3';
            const bidText = phase === 'BIDDING' ? seatBids[seatIdx] : undefined;
            const isPassed = bidText === 'پاس';

            return (
              <div key={seatIdx} className={`seat ${seatCls} ${isTurn ? 'turn' : ''}`}>
                {bubble && (
                  <div className="seat-bubble" dir="rtl">
                    {bubble}
                  </div>
                )}

                <div
                  className="avwrap cursor-pointer"
                  onClick={() => handleInspectSeat(seatIdx)}
                  role="button"
                  tabIndex={0}
                  aria-label={`پروفایل ${info.name}`}
                >
                  <div className="av">
                    <SeatRemoteVideo
                      stream={remoteSeatPeers[seatIdx]?.stream}
                      camOn={remoteSeatPeers[seatIdx]?.camOn}
                      fallbackAvatarUrl={info.avatar}
                      fallbackAlt={info.name}
                    />
                  </div>
                  {isBidder && <div className="crown" aria-label="حاکم" />}
                  {isDealer && !isBidder && (
                    <div className="dealer-tag" dir="rtl">
                      پخش‌کننده
                    </div>
                  )}
                  <div className="level">{toFa(info.level)}</div>
                  <div
                    className={`livepill ${bidText || isTurn ? 'on' : ''} ${isPassed ? 'pass' : ''}`}
                    dir="rtl"
                  >
                    {bidText ? bidText : 'نوبت'}
                  </div>
                  <div className="nameribbon" dir="rtl">
                    {info.name}
                  </div>
                </div>

                {(seatIdx === 1 || seatIdx === 2) && (
                  <div className="hw" dir="rtl">
                    <span>{toFa(seatIdx === 2 ? tricksTeamA : tricksTeamB)} دست</span>
                  </div>
                )}
              </div>
            );
          })}

          {/* Opponent Face-Down Card Fans */}
          {hands[2].length > 0 && (
            <div className="opp-fan top" aria-hidden="true">
              {hands[2].map((card, idx) => {
                const total = hands[2].length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(28, 252 / (total - 1)) : 0;
                const tx = Number((offset * spread).toFixed(1));
                const ty = Number((Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1));
                const rot = Number((-offset * 2.5).toFixed(2));
                return (
                  <div
                    key={card.id}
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

          {hands[3].length > 0 && (
            <div className="opp-fan left" aria-hidden="true">
              {hands[3].map((card, idx) => {
                const total = hands[3].length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(22, 196 / (total - 1)) : 0;
                const ty = Number((offset * spread).toFixed(1));
                const tx = Number((10 - Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1));
                const rot = Number((90 + offset * 2.7).toFixed(2));
                return (
                  <div
                    key={card.id}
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

          {hands[1].length > 0 && (
            <div className="opp-fan right" aria-hidden="true">
              {hands[1].map((card, idx) => {
                const total = hands[1].length;
                const mid = (total - 1) / 2;
                const offset = idx - mid;
                const spread = total > 1 ? Math.min(22, 196 / (total - 1)) : 0;
                const ty = Number((offset * spread).toFixed(1));
                const tx = Number((-10 + Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1));
                const rot = Number((-90 - offset * 2.7).toFixed(2));
                return (
                  <div
                    key={card.id}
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

          {/* Kitty Cards Between Left & Right Opponents:
              - Face-down during DEALING & BIDDING
              - Face-up & individually swappable during KITTY_DISCARD */}
          {(phase === 'DEALING' || phase === 'BIDDING') &&
            (phase === 'BIDDING' ? kitty.length : kittyDealtCount) > 0 && (
              <div className={`kittyfan ${kitty.length === 6 ? 'six' : ''}`}>
                {kitty
                  .slice(0, phase === 'BIDDING' ? kitty.length : kittyDealtCount)
                  .map((card) => (
                    <div key={card.id} className="bk">
                      <img src={backOption.src} alt="" draggable={false} />
                    </div>
                  ))}
              </div>
            )}

          {phase === 'KITTY_DISCARD' && kitty.length > 0 && (
            <div className={`kittyfan faceup interactive ${kitty.length === 6 ? 'six' : ''}`}>
              {kitty.map((card) => {
                const isPicked = pickedKittyCardId === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleTapKittyInSwap(card.id)}
                    className={`bk ${isPicked ? 'swap-pick' : ''}`}
                    aria-label={getCardLabelFa(card)}
                  >
                    <PlayingCardView card={card} size="fill" playable />
                  </button>
                );
              })}
            </div>
          )}

          {/* Center Dealing Deck Stack & Flying Deal Sprites */}
          {(phase === 'ACE_DRAW' || phase === 'DEALING') && (
            <div className="deal-stage" aria-hidden="true">
              <div className="deal-deck">
                <div className="deck-layer l3">
                  <img src={backOption.src} alt="" draggable={false} />
                </div>
                <div className="deck-layer l2">
                  <img src={backOption.src} alt="" draggable={false} />
                </div>
                <div className="deck-layer l1">
                  <img src={backOption.src} alt="" draggable={false} />
                </div>
              </div>
              {flyingCards.map((fc) => (
                <div
                  key={fc.id}
                  className={`deal-fly to-${fc.target}`}
                  style={{ '--fly-rot': `${fc.rot}deg` } as React.CSSProperties}
                >
                  <img src={backOption.src} alt="" draggable={false} />
                </div>
              ))}
            </div>
          )}

          {/* Ace Draw Reveal Cards */}
          {phase === 'ACE_DRAW' && aceDraws.length > 0 && (
            <div className="trick acedraw-trick">
              {aceDraws.map((draw) => {
                const slotCls =
                  draw.seat === 0
                    ? 'tslot s0'
                    : draw.seat === 1
                    ? 'tslot s1'
                    : draw.seat === 2
                    ? 'tslot s2'
                    : 'tslot s3';
                const isAceWin = aceWinnerSeat === draw.seat && draw.isAce;
                return (
                  <div
                    key={`${draw.seat}_${draw.card.id}`}
                    className={`${slotCls} ${isAceWin ? 'ace-win' : ''}`}
                  >
                    <PlayingCardView card={draw.card} size="fill" playable={false} />
                    {isAceWin && (
                      <div className="ace-win-badge" dir="rtl">
                        تک · نفر اول
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Drag-and-Drop Center Trick Dropzone Target */}
          <div
            ref={dropZoneRef}
            className={`trick-dropzone ${dragIsOverDrop ? 'hot' : ''}`}
            style={{
              opacity:
                phase === 'PLAYING' && turnSeat === 0 && !aiTakeover
                  ? dragState?.moved
                    ? 1
                    : 0.25
                  : 0,
            }}
            aria-hidden="true"
          />

          {/* Center Trick Pile */}
          {phase !== 'ACE_DRAW' && (
            <div className="trick">
              {trick.map((play) => {
                const slotCls =
                  play.seat === 0
                    ? 'tslot s0'
                    : play.seat === 1
                    ? 'tslot s1'
                    : play.seat === 2
                    ? 'tslot s2'
                    : 'tslot s3';
                const impact = trickImpactMap[play.card.id];
                const slamCls =
                  impact && impact !== 'normal' ? `slam-${impact}` : '';
                return (
                  <div key={`${play.seat}_${play.card.id}`} className={`${slotCls} ${slamCls}`}>
                    <PlayingCardView card={play.card} size="fill" playable={false} />
                  </div>
                );
              })}
            </div>
          )}

          {/* Center Felt Plaque */}
          {(phase === 'ACE_DRAW' || phase === 'DEALING' || phase === 'PLAYING') && (
            <div
              className={`feltsay ${phase === 'ACE_DRAW' || phase === 'DEALING' ? 'deal-banner' : ''}`}
              dir="rtl"
            >
              <span>
                {phase === 'ACE_DRAW' || phase === 'DEALING'
                  ? dealStatusMsg
                  : lastTrickWinnerMsg ||
                    (trumpSuit
                      ? `دست ${toFa(trickIndex)} از ۱۲ · حکم ${SUIT_NAMES_FA[trumpSuit]}`
                      : turnSeat === 0
                      ? 'برگ اول را به وسط میز بکشید تا حکم تعیین شود'
                      : `در انتظار اولین برگ ${SEAT_INFO[turnSeat].name} برای تعیین حکم...`)}
              </span>
            </div>
          )}

          {/* Turn Badge */}
          {turnSeat === 0 && phase === 'PLAYING' && !aiTakeover && (
            <div className="sitbadge" aria-label="نوبت شماست" />
          )}

          {/* 1-by-1 Kitty Swap Prompt & تمام Button */}
          {phase === 'KITTY_DISCARD' && (
            <div
              className="absolute left-1/2 -translate-x-1/2 z-40 royal-panel rounded-2xl p-2.5 space-y-1.5 text-center shadow-2xl"
              style={{ top: 'calc(var(--W) * 0.66)', width: 'calc(var(--W) * 0.84)' }}
              dir="rtl"
            >
              <div className="text-xs font-extrabold text-[#f5d87d]">
                حاکم شدید ({toFa(currentBid)}) · تعویض یکی‌یکی با {toFa(kittySize)} برگ زمین
              </div>
              <div className="text-[10px] text-[#d9c79b]">
                {pickedHandCardId
                  ? 'حالا روی یکی از برگ‌های زمین بین دو حریف بزنید تا تعویض شود.'
                  : pickedKittyCardId
                  ? 'حالا روی یکی از برگ‌های دست خود بزنید تا با آن تعویض شود.'
                  : `یک برگ از دست و یک برگ از زمین را یکی‌یکی انتخاب و جابه‌جا کنید (${toFa(swapCount)} تعویض)`}
              </div>
              <button
                type="button"
                onClick={confirmKittySwapDone}
                className="w-full py-2 rounded-xl royal-btn-emerald text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>تمام (ثبت زمین و شروع بازی)</span>
              </button>
            </div>
          )}

          {/* Player Seat (.myavatar Bottom-Center) */}
          <div
            className={`myavatar cursor-pointer ${turnSeat === 0 && phase !== 'HAND_OVER' ? 'turn' : ''} ${
              bidderSeat === 0 ? 'hakem' : ''
            }`}
            onClick={() => handleInspectSeat(0)}
            role="button"
            tabIndex={0}
            aria-label="مشاهده پروفایل شما"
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
            {bidderSeat === 0 && <div className="crown" aria-label="حاکم" />}
            {dealerSeat === 0 && bidderSeat !== 0 && (phase === 'DEALING' || phase === 'BIDDING') && (
              <div className="dealer-tag" dir="rtl">
                پخش‌کننده
              </div>
            )}
            <div className="level">{toFa(user.level)}</div>
            <div className="myrib" dir="rtl">
              {user.displayName}
            </div>
          </div>

          {/* Arched Fanned Player Hand with Pointer Drag-and-Drop + Cancel */}
          <div className="hand">
            {(() => {
              const handCards = hands[0];
              const total = handCards.length;
              if (total === 0) return null;

              const cardW = 0.180;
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
                const canClickSwap = phase === 'KITTY_DISCARD';
                const canDragPlay =
                  phase === 'PLAYING' &&
                  turnSeat === 0 &&
                  !aiTakeover &&
                  !resolvingTrick &&
                  isCardPlayable(card, handCards, currentLeadSuit, trumpSuit);

                const isBeingDragged = dragState?.card.id === card.id && dragState.moved;
                const dragDx = isBeingDragged ? dragState.curX - dragState.startX : 0;
                const dragDy = isBeingDragged ? dragState.curY - dragState.startY : 0;

                const selectedInSwap = pickedHandCardId === card.id;
                const disabledCard = phase === 'PLAYING' && turnSeat === 0 && !canDragPlay;

                return (
                  <button
                    key={card.id}
                    type="button"
                    disabled={!canClickSwap && !canDragPlay}
                    onClick={() => {
                      if (canClickSwap) {
                        handleTapHandInSwap(card.id);
                      }
                    }}
                    onPointerDown={(e) => {
                      if (!canDragPlay) return;
                      e.preventDefault();
                      setDragState({
                        card,
                        startX: e.clientX,
                        startY: e.clientY,
                        curX: e.clientX,
                        curY: e.clientY,
                        moved: false,
                      });
                    }}
                    aria-label={getCardLabelFa(card)}
                    className={`slot ${selectedInSwap ? 'picked' : ''} ${
                      isBeingDragged ? 'dragging' : ''
                    } ${canClickSwap || canDragPlay ? 'playable' : disabledCard ? 'illegal' : ''}`}
                    style={
                      {
                        '--card-x': cardX,
                        '--card-y': cardY,
                        '--a': rot,
                        zIndex: isBeingDragged ? 95 : idx + 1,
                        transform: isBeingDragged
                          ? `translate(${dragDx}px, ${dragDy}px) rotate(0deg) scale(1.04)`
                          : undefined,
                      } as React.CSSProperties
                    }
                  >
                    <PlayingCardView card={card} size="fill" playable />
                  </button>
                );
              });
            })()}
          </div>

          {/* Bottom Chat Tray */}
          <form
            className="chattray"
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              playUiTone('click', soundEnabled);
              showBubble(0, chatInput.trim());
              setChatInput('');
            }}
          >
            <input
              type="text"
              dir="rtl"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="پیام به میز..."
              className="ct-input"
            />
            <button
              id="dshChatMic"
              type="button"
              onClick={toggleMic}
              className={`ct-btn ${micOn ? '' : 'off'}`}
              aria-label="میکروفون"
            />
            <button
              id="dshChatCam"
              type="button"
              onClick={toggleCam}
              className={`ct-btn ${camOn ? '' : 'off'}`}
              aria-label="دوربین"
            />
            <button
              id="dshChatEmoji"
              type="button"
              onClick={() => {
                setGiftOpen(false);
                setEmoteOpen((p) => !p);
              }}
              className="ct-btn"
              aria-label="جملات سریع"
            />
            <button
              id="dshChatGift"
              type="button"
              onClick={() => {
                setEmoteOpen(false);
                setGiftOpen((p) => !p);
              }}
              className="ct-btn"
              aria-label="ارسال هدیه"
            />
          </form>

          {/* Bidding Modal */}
          {phase === 'BIDDING' && turnSeat === 0 && !aiTakeover && (
            <div id="bidModal" className="modal" dir="ltr">
              <div className="bid-card" dir="rtl">
                <div className="bid-meta">
                  <span>
                    آخرین امتیاز:{' '}
                    <b>{currentBid < 100 ? 'شروع از ۱۰۰' : toFa(currentBid)}</b>
                  </span>
                  <span>
                    سقف بازی: <b>{toFa(maxPoints)}</b> · پیشنهاد:{' '}
                    <b>{toFa(Math.max(100, evaluateHandStrength(hands[0], tier.jokerMode).maxBid))}</b>
                  </span>
                </div>

                <div className="bid-stepper">
                  <button
                    type="button"
                    disabled={!canBidMore}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      const suggested = evaluateHandStrength(hands[0], tier.jokerMode).maxBid;
                      setUserBidInput(Math.max(minValidBid, Math.min(maxPoints, suggested)));
                    }}
                    className="bid-side-btn"
                    title="پیشنهاد هوشمند"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>هوشمند</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canBidMore || effectiveBid <= minValidBid}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setUserBidInput(Math.max(minValidBid, effectiveBid - 5));
                    }}
                    className="bid-circle-btn minus"
                    aria-label="کاهش ۵ امتیازی"
                  >
                    <Minus className="w-4 h-4 stroke-[3]" />
                  </button>

                  <div className="bid-val-box">
                    <span className="bid-val-num tabular-nums">
                      {canBidMore ? toFa(effectiveBid) : toFa(maxPoints)}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!canBidMore || effectiveBid >= maxPoints}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setUserBidInput(Math.min(maxPoints, effectiveBid + 5));
                    }}
                    className="bid-circle-btn plus"
                    aria-label="افزایش ۵ امتیازی"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                  </button>

                  <button
                    type="button"
                    disabled={!canBidMore}
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setUserBidInput(maxPoints);
                    }}
                    className={`bid-side-btn ${effectiveBid === maxPoints ? 'active' : ''}`}
                    title={`خواندن شلم ${toFa(maxPoints)}`}
                  >
                    <Crown className="w-3.5 h-3.5" />
                    <span>شلم {toFa(maxPoints)}</span>
                  </button>
                </div>

                <div className="bid-actions">
                  <button
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      const nextPassed = [...passedSeats, 0];
                      setPassedSeats(nextPassed);
                      setSeatBids((p) => ({ ...p, 0: 'پاس' }));
                      advanceBidding(nextPassed, bidderSeat, currentBid, 0);
                    }}
                    className="bid-act-btn pass"
                  >
                    <X className="w-4 h-4 stroke-[2.75]" />
                    <span>پاس</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canBidMore}
                    onClick={() => {
                      playUiTone('tick', soundEnabled);
                      setCurrentBid(effectiveBid);
                      setBidderSeat(0);
                      setSeatBids((p) => ({ ...p, 0: toFa(effectiveBid) }));
                      advanceBidding(passedSeats, 0, effectiveBid, 0);
                    }}
                    className="bid-act-btn ok"
                  >
                    <Check className="w-4 h-4 stroke-[2.75]" />
                    <span>{canBidMore ? `تایید ${toFa(effectiveBid)}` : `سقف ${toFa(maxPoints)}`}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Animated Flying Gift Overlay */}
          {flyingGift && (
            <div key={flyingGift.id} className="fly-gift" dir="rtl">
              <span className="fly-gift-icon">{flyingGift.icon}</span>
              <span className="fly-gift-label">{flyingGift.label}</span>
            </div>
          )}

          {/* Quick Emote & Voice Presets Sheet */}
          {emoteOpen && (
            <div className="modal" onClick={() => setEmoteOpen(false)}>
              <div className="std-sheet" onClick={(e) => e.stopPropagation()} dir="rtl">
                <div className="std-head">پیام سریع و ویس آماده</div>
                <div className="std-body">
                  <div className="std-grid">
                    {QUICK_EMOTES.map((msg) => (
                      <button
                        key={msg}
                        type="button"
                        onClick={() => {
                          playUiTone('click', soundEnabled);
                          showBubble(0, msg);
                          setEmoteOpen(false);
                        }}
                        className="std-chip"
                      >
                        {msg}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-bold text-[#f5d87d] flex items-center gap-1 pt-1">
                    <Mic className="w-3.5 h-3.5 text-[#2dd4bf]" />
                    <span>ویس‌های کوتاه آماده (پخش صوتی):</span>
                  </div>
                  <div className="std-grid">
                    {VOICE_PRESETS.map((voiceMsg) => (
                      <button
                        key={voiceMsg}
                        type="button"
                        onClick={() => {
                          playUiTone('win', soundEnabled);
                          showBubble(0, voiceMsg);
                          setEmoteOpen(false);
                        }}
                        className="std-chip border-[#2dd4bf]/45 text-[#d7fff2]"
                      >
                        {voiceMsg}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Quick Gift Sheet */}
          {giftOpen && (
            <div className="modal" onClick={() => setGiftOpen(false)}>
              <div className="std-sheet" onClick={(e) => e.stopPropagation()} dir="rtl">
                <div className="std-head">ارسال هدیه سر میز</div>
                <div className="std-body">
                  <div className="std-grid">
                    {QUICK_GIFTS.map((gift) => (
                      <button
                        key={gift.label}
                        type="button"
                        onClick={() => {
                          playUiTone('coin', soundEnabled);
                          const id = `gift_${Date.now()}`;
                          setFlyingGift({ id, icon: gift.icon, label: gift.label });
                          setTimeout(() => {
                            setFlyingGift((cur) => (cur?.id === id ? null : cur));
                          }, 1400);
                          showBubble(2, `ممنون بابت ${gift.icon} ${gift.label}!`);
                          setGiftOpen(false);
                        }}
                        className="std-chip"
                      >
                        {gift.icon} {gift.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Scoreboard / جدول بازی و گزارش تقلب Modal */}
          {tableScoreOpen && (
            <div className="hsheet open" onClick={() => setTableScoreOpen(false)} dir="rtl">
              <div
                className="hcard p-4 space-y-3 max-w-md w-full max-h-[86dvh] flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Table2 className="w-4 h-4 text-[#f5d87d]" />
                    <h3 className="text-sm font-extrabold text-[#f5d87d]">جدول امتیازات میز</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTableScoreOpen(false)}
                    className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs tabular-nums">
                  <div className="rounded-xl bg-[#041812] border border-emerald-500/35 p-2">
                    <div className="text-[10px] text-[#a9c2dc]">مجموع تیم ما</div>
                    <div className="font-black text-[#2dd4bf] text-base">{toFa(cumulativeA)}</div>
                  </div>
                  <div className="rounded-xl bg-[#041812] border border-[#d4af37]/35 p-2">
                    <div className="text-[10px] text-[#a9c2dc]">شرط پیروزی</div>
                    <div className="font-black text-[#f5d87d] text-base">{toFa(targetScore)}</div>
                  </div>
                  <div className="rounded-xl bg-[#041812] border border-rose-500/35 p-2">
                    <div className="text-[10px] text-[#a9c2dc]">مجموع حریف</div>
                    <div className="font-black text-rose-300 text-base">{toFa(cumulativeB)}</div>
                  </div>
                </div>

                <div className="overflow-y-auto space-y-1.5 max-h-48">
                  {roundHistory.length === 0 ? (
                    <div className="text-center py-5 text-xs text-[#a9c2dc] bg-[#041812]/60 rounded-xl border border-white/10">
                      هنوز دست اول به پایان نرسیده است (دور {toFa(roundNumber)} در حال انجام).
                    </div>
                  ) : (
                    roundHistory.map((r) => (
                      <div
                        key={r.round}
                        className="rounded-xl bg-[#07211b] border border-[#d4af37]/20 px-3 py-2 flex items-center justify-between text-xs tabular-nums"
                      >
                        <div>
                          <span className="font-extrabold text-[#f5d87d]">دور {toFa(r.round)}</span>
                          <span className="text-[10px] text-[#a9c2dc] mr-2">
                            تعهد {toFa(r.contractBid)} ({r.bidderName})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-black">
                          <span className="text-[#2dd4bf]">{toFa(r.teamAScore)}</span>
                          <span className="text-white/40">-</span>
                          <span className="text-rose-300">{toFa(r.teamBScore)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-xl bg-[#041812] border border-[#2dd4bf]/30 px-3 py-2 text-[10px] text-[#cfe8e0] flex items-center justify-between">
                  <span>
                    وضعیت ممیزی: {tier.antiCheat ? 'آنتی‌چیت فعال (ضبط فیلم)' : 'استاندارد'}
                  </span>
                  <span className="font-mono text-[#2dd4bf]">{videoAuditId}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTableScoreOpen(false);
                      setCheatModalOpen(true);
                    }}
                    className="py-2 rounded-xl bg-rose-950/90 border border-rose-500/50 text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>گزارش تقلب</span>
                  </button>
                  {onOpenRules && (
                    <button
                      type="button"
                      onClick={() => {
                        setTableScoreOpen(false);
                        onOpenRules();
                      }}
                      className="py-2 rounded-xl bg-[#08241d] border border-[#d4af37]/45 text-xs font-bold text-[#f5d87d] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#2dd4bf]" />
                      <span>قوانین و آنتی‌چیت</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Settings & AI Assistant Drawer */}
          {drawerOpen && (
            <div className="modal" onClick={() => setDrawerOpen(false)}>
              <div className="std-sheet" onClick={(e) => e.stopPropagation()} dir="rtl">
                <div className="std-head">تنظیمات میز و عینک دوربین</div>
                <div className="std-body space-y-2.5">
                  <div className="rounded-xl bg-[#061c15] border border-[#d4af37]/30 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#f5d87d]">
                      <span className="flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-[#2dd4bf]" />
                        عینک زنده دوربین
                      </span>
                      <span className="text-[10px] text-[#2dd4bf]">
                        {VIP_SKINS.find((s) => s.id === activeSkin)?.name || 'بدون عینک'}
                      </span>
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                      {VIP_SKINS.filter(
                        (s) => s.priceCoins === 0 || user.ownedSkins.includes(s.id)
                      ).map((skin) => {
                        const selected = activeSkin === skin.id;
                        return (
                          <button
                            key={skin.id}
                            type="button"
                            onClick={() => {
                              playUiTone('click', soundEnabled);
                              setActiveSkin(skin.id);
                              onSelectSkin?.(skin.id);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold whitespace-nowrap shrink-0 border cursor-pointer ${
                              selected
                                ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                                : 'bg-[#08241d] border-white/10 text-[#d9c79b]'
                            }`}
                          >
                            {skin.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !aiTakeover;
                      setAiTakeover(next);
                      if (next) setAiEverUsed(true);
                      setDrawerOpen(false);
                    }}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 cursor-pointer ${
                      aiTakeover
                        ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                        : 'bg-[#08241d] border-[#d4af37]/40 text-[#f5d87d]'
                    }`}
                  >
                    <Bot className="w-4 h-4" />
                    {aiTakeover ? 'غیرفعال‌سازی دستیار AI' : 'فعال‌سازی بازی خودکار دستیار AI'}
                  </button>

                  {onOpenRules && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onOpenRules();
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-[#08241d] border border-[#d4af37]/40 text-xs font-bold text-[#f5d87d] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <BookOpen className="w-4 h-4 text-[#2dd4bf]" />
                      قوانین بازی و آنتی‌چیت
                    </button>
                  )}

                  {!isPractice && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        setCheatModalOpen(true);
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-rose-950/90 border border-rose-500/50 text-xs font-bold text-rose-200 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                      <span>گزارش تخلف یا تبانی</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      onExitTable();
                    }}
                    className="w-full py-2.5 px-3 rounded-xl royal-btn-ruby text-xs font-bold text-white cursor-pointer"
                  >
                    خروج از میز
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Hand Over Result Modal — Automatic 30s Transition + 4-Player "برو دست بعد" Ticks (No Back-to-Lobby Button) */}
          {phase === 'HAND_OVER' && handSummary && (
            <div className="hsheet open" dir="rtl">
              <div className="hcard p-5 text-center space-y-3.5">
                <div className="flex justify-center">
                  <div className="w-14 h-14 rounded-full bg-[#092b21] border-2 border-[#f5d87d] flex items-center justify-center">
                    {handSummary.won ? (
                      <Trophy className="w-7 h-7 text-[#f5d87d]" />
                    ) : (
                      <ShieldCheck className="w-7 h-7 text-rose-400" />
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <h2 className="text-lg font-extrabold text-[#f5d87d]">
                    {handSummary.matchFinished
                      ? handSummary.nextCumulativeA >= targetScore
                        ? 'قهرمان نهایی میز شدید!'
                        : 'پایان مسابقه (تیم حریف به امتیاز هدف رسید)'
                      : handSummary.wasShelem
                      ? 'شلم طلایی!'
                      : handSummary.won
                      ? 'برنده این دست شدید!'
                      : 'این دست را واگذار کردید'}
                  </h2>
                  <p className="text-xs text-[#d9c79b]">
                    تعهد حاکم: {toFa(currentBid)} · حکم:{' '}
                    {trumpSuit ? SUIT_NAMES_FA[trumpSuit] : 'تعیین‌نشده'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                  <div className="royal-emerald-panel rounded-xl p-2.5">
                    <div className="text-[#d9c79b]/75">امتیاز این دست شما</div>
                    <div className="text-lg font-extrabold text-[#2dd4bf] mt-0.5">
                      {toFa(handSummary.myTeamFinal)}
                    </div>
                    <div className="text-[10px] text-[#a9c2dc]">
                      مجموع: {toFa(handSummary.nextCumulativeA)} / {toFa(targetScore)}
                    </div>
                  </div>
                  <div className="royal-emerald-panel rounded-xl p-2.5">
                    <div className="text-[#d9c79b]/75">امتیاز این دست حریف</div>
                    <div className="text-lg font-extrabold text-rose-300 mt-0.5">
                      {toFa(handSummary.oppTeamFinal)}
                    </div>
                    <div className="text-[10px] text-[#a9c2dc]">
                      مجموع: {toFa(handSummary.nextCumulativeB)} / {toFa(targetScore)}
                    </div>
                  </div>
                </div>

                {!isPractice && handSummary.matchFinished && (
                  <div className="rounded-xl bg-[#041812] border border-[#d4af37]/30 py-2 px-3 text-xs font-bold tabular-nums flex items-center justify-center gap-1.5">
                    <Coins className="w-4 h-4 text-[#f5d87d]" />
                    <span className={handSummary.potDelta >= 0 ? 'text-[#f5d87d]' : 'text-rose-400'}>
                      {handSummary.potDelta >= 0 ? '+' : ''}
                      {tier.currency === 'USDT'
                        ? `${formatUsdt(handSummary.potDelta)} توکر به حساب واریز شد`
                        : `${formatCoins(handSummary.potDelta)} سکه به حساب واریز شد`}
                    </span>
                  </div>
                )}

                {!handSummary.matchFinished ? (
                  <>
                    {/* 4-Player Ready Ticks for Next Hand */}
                    <div className="rounded-xl bg-[#041812]/80 border border-[#d4af37]/25 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#a9c2dc]">شروع خودکار دست بعدی در:</span>
                        <span className="font-black text-[#f5d87d] tabular-nums">
                          {toFa(handOverSeconds)} ثانیه
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1 text-[10px]">
                        {SEAT_INFO.map((s) => {
                          const ready = nextHandReadySeats[s.seat];
                          return (
                            <div
                              key={s.seat}
                              className={`rounded-lg py-1 px-1 border truncate ${
                                ready
                                  ? 'bg-emerald-900/70 border-emerald-400/60 text-emerald-200 font-bold'
                                  : 'bg-black/30 border-white/10 text-white/55'
                              }`}
                            >
                              {ready ? '✓ ' : ''}
                              {s.seat === 0 ? 'شما' : s.name.split(' ')[0]}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          playUiTone('win', soundEnabled);
                          setNextHandReadySeats((prev) => [!prev[0], prev[1], prev[2], prev[3]]);
                        }}
                        className={`flex-1 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                          nextHandReadySeats[0]
                            ? 'royal-btn-emerald text-white'
                            : 'royal-btn-gold text-[#211404]'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        <span>
                          {nextHandReadySeats[0]
                            ? 'تیک «برو دست بعد» ثبت شد'
                            : 'برو دست بعد ✓'}
                        </span>
                      </button>

                      {!isPractice && (
                        <button
                          type="button"
                          onClick={() => setCheatModalOpen(true)}
                          className="px-3 py-2.5 rounded-xl bg-rose-950/90 border border-rose-500/50 text-xs font-bold text-rose-200 flex items-center gap-1 cursor-pointer shrink-0"
                          title="گزارش تبانی یا تقلب"
                        >
                          <Flag className="w-3.5 h-3.5" />
                          <span>گزارش تبانی</span>
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playUiTone('click', soundEnabled);
                        onExitTable();
                      }}
                      className="flex-1 py-2.5 rounded-xl royal-btn-gold text-[#211404] text-xs font-extrabold cursor-pointer"
                    >
                      برگشت به لابی
                    </button>
                    {isPractice && (
                      <button
                        type="button"
                        onClick={() => {
                          playUiTone('win', soundEnabled);
                          startNewHand(false);
                        }}
                        className="flex-1 py-2.5 rounded-xl royal-btn-emerald text-white text-xs font-extrabold cursor-pointer"
                      >
                        بازی جدید
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Cheat Report Modal */}
          <CheatReportModal
            open={cheatModalOpen}
            matchId={lastMatchId}
            videoAuditId={videoAuditId}
            tableName={tier.title}
            antiCheatMatch={Boolean(tier.antiCheat)}
            suspectOptions={['حریف ۱', 'حریف ۲', 'یار شما']}
            soundEnabled={soundEnabled}
            onClose={() => setCheatModalOpen(false)}
          />

          {/* Universal Player Profile Modal */}
          {inspectPlayer && (
            <UserProfileModal
              player={inspectPlayer}
              currentUser={user}
              soundEnabled={soundEnabled}
              onClose={() => setInspectPlayer(null)}
              onSendDirectMessage={(p) => {
                onSendDirectMessage?.(p);
                showBubble(0, `گفتگو با ${p.displayName} در بخش دوستان ثبت شد.`);
                setInspectPlayer(null);
              }}
              onSendFriendRequest={(p) => {
                onSendFriendRequest?.(p);
                showBubble(0, `درخواست دوستی به ${p.displayName} فرستاده شد.`);
              }}
              onInviteToGame={(p) => {
                showBubble(0, `دعوت به بازی برای ${p.displayName} ارسال شد.`);
                setInspectPlayer(null);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Full-screen read-only spectator view using the EXACT same board, HUD,
 * seats, opponent fans, trick area, and felt CSS as GameTableScreen.
 */
export function LiveSpectatorTable({
  open,
  loading,
  error,
  snapshot,
  cardBack = 'saltanat',
  tableTheme = 'emerald',
  onRefresh,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  error: string | null;
  snapshot: LiveSpectateSnapshot | null;
  cardBack?: CardBackId;
  tableTheme?: TableThemeId;
  onRefresh?: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  const backOption = CARD_BACK_OPTIONS.find((b) => b.id === cardBack) || CARD_BACK_OPTIONS[0];
  const trumpSuit = snapshot?.trumpSuit ?? null;
  const trumpIsRed = trumpSuit === 'hearts' || trumpSuit === 'diamonds';
  const remainingCardsCount = snapshot ? Math.max(2, 12 - snapshot.trickNumber + 1) : 6;

  const spectatorContent = (
    <div className="fixed inset-0 z-[220] sl-viewport sl-modal-viewport sl-viewport--table" dir="ltr">
      <div className="app" dir="ltr" data-theme={tableTheme}>
        <div className="board">
          {/* Fullscreen live spectator: ONLY the top back button is active */}
          <div className="topbar">
            <button type="button" onClick={onClose} className="tb-btn a" aria-label="خروج از تماشا" />
          </div>

          {/* Center Scoreboard HUD (.hud > .sboard) */}
          <div className="hud" dir="rtl">
            <div className="sboard">
              <div className="sb-title">{snapshot?.tableTitle || 'تماشای میز زنده'}</div>
              <div className="sb-hokm">
                {snapshot ? (
                  <>
                    تعهد <b>{toFa(snapshot.currentBid)}</b> · {snapshot.bidderName} · کل{' '}
                    <b>
                      {toFa(snapshot.cumulativeA)}-{toFa(snapshot.cumulativeB)}
                    </b>
                  </>
                ) : loading ? (
                  'در حال اتصال به میز...'
                ) : (
                  'عدم دسترسی'
                )}
              </div>

              <div className="sb-row">
                <div className="sb-cell">
                  <span className="sb-cap">تیم {snapshot?.friendName || 'دوست'}</span>
                  <span className="sb-num text-[#7ef3cf]">{toFa(snapshot?.scoreTeamA ?? 0)}</span>
                </div>
                <div className="sb-cell" aria-hidden="true" />
                <div className="sb-cell">
                  <span className="sb-cap">تیم حریف</span>
                  <span className="sb-num text-rose-200">{toFa(snapshot?.scoreTeamB ?? 0)}</span>
                </div>
              </div>

              <div className={`sb-trump ${!trumpSuit ? 'dim' : trumpIsRed ? 'red' : ''}`}>
                {trumpSuit ? SUIT_SYMBOLS[trumpSuit] : '؟'}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="feltsay" dir="rtl">
              <span>در حال دریافت تصویر زنده میز بازی...</span>
            </div>
          ) : error ? (
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-40 royal-panel rounded-2xl p-5 max-w-[82%] text-center space-y-3 border border-rose-400/50"
              dir="rtl"
            >
              <div className="text-sm font-extrabold text-rose-200">{error}</div>
              <button
                type="button"
                onClick={onClose}
                className="royal-btn-gold px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                بازگشت به دوستان
              </button>
            </div>
          ) : snapshot ? (
            <>
              {/* Opponent & Partner Seats (identical .seat s2/s1/s3 layout) */}
              {[2, 1, 3].map((seatIdx) => {
                const seat = snapshot.seats[seatIdx];
                if (!seat) return null;
                const seatCls = seatIdx === 2 ? 's2' : seatIdx === 1 ? 's1' : 's3';
                const isBidder = seat.name === snapshot.bidderName;
                return (
                  <div key={seatIdx} className={`seat ${seatCls}`}>
                    <div className="avwrap">
                      <div className="av">
                        <img src={seat.avatar} alt={seat.name} referrerPolicy="no-referrer" />
                      </div>
                      {isBidder && <div className="crown" aria-label="حاکم" />}
                      <div className="level">{toFa(seat.level)}</div>
                      <div className="nameribbon" dir="rtl">
                        {seat.name}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Face-down card fans matching real table */}
              <div className="opp-fan top" aria-hidden="true">
                {Array.from({ length: remainingCardsCount }).map((_, idx) => {
                  const mid = (remainingCardsCount - 1) / 2;
                  const offset = idx - mid;
                  const spread = remainingCardsCount > 1 ? Math.min(28, 252 / (remainingCardsCount - 1)) : 0;
                  return (
                    <div
                      key={`t_${idx}`}
                      className="opp-card"
                      style={
                        {
                          '--x': Number((offset * spread).toFixed(1)),
                          '--y': Number((Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1)),
                          '--a': Number((-offset * 2.5).toFixed(2)),
                          zIndex: idx + 1,
                        } as React.CSSProperties
                      }
                    >
                      <img src={backOption.src} alt="" draggable={false} />
                    </div>
                  );
                })}
              </div>

              <div className="opp-fan left" aria-hidden="true">
                {Array.from({ length: remainingCardsCount }).map((_, idx) => {
                  const mid = (remainingCardsCount - 1) / 2;
                  const offset = idx - mid;
                  const spread = remainingCardsCount > 1 ? Math.min(22, 196 / (remainingCardsCount - 1)) : 0;
                  return (
                    <div
                      key={`l_${idx}`}
                      className="opp-card"
                      style={
                        {
                          '--x': Number((10 - Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1)),
                          '--y': Number((offset * spread).toFixed(1)),
                          '--a': Number((90 + offset * 2.7).toFixed(2)),
                          zIndex: idx + 1,
                        } as React.CSSProperties
                      }
                    >
                      <img src={backOption.src} alt="" draggable={false} />
                    </div>
                  );
                })}
              </div>

              <div className="opp-fan right" aria-hidden="true">
                {Array.from({ length: remainingCardsCount }).map((_, idx) => {
                  const mid = (remainingCardsCount - 1) / 2;
                  const offset = idx - mid;
                  const spread = remainingCardsCount > 1 ? Math.min(22, 196 / (remainingCardsCount - 1)) : 0;
                  return (
                    <div
                      key={`r_${idx}`}
                      className="opp-card"
                      style={
                        {
                          '--x': Number((-10 + Math.abs(offset) * Math.abs(offset) * 0.42).toFixed(1)),
                          '--y': Number((offset * spread).toFixed(1)),
                          '--a': Number((-90 - offset * 2.7).toFixed(2)),
                          zIndex: idx + 1,
                        } as React.CSSProperties
                      }
                    >
                      <img src={backOption.src} alt="" draggable={false} />
                    </div>
                  );
                })}
              </div>

              {/* Center Trick Cards */}
              {snapshot.trickCards.length > 0 && (
                <div className="trick">
                  {snapshot.trickCards.map((play) => {
                    const slotCls =
                      play.seat === 0
                        ? 'tslot s0'
                        : play.seat === 1
                        ? 'tslot s1'
                        : play.seat === 2
                        ? 'tslot s2'
                        : 'tslot s3';
                    return (
                      <div key={`${play.seat}_${play.card.id}`} className={slotCls}>
                        <PlayingCardView card={play.card} size="fill" playable={false} />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Felt Status Plaque */}
              <div className="feltsay" dir="rtl">
                <span>
                  دست {toFa(snapshot.trickNumber)} از ۱۲ · حکم {snapshot.trumpSuit ? SUIT_NAMES_FA[snapshot.trumpSuit] : 'نامشخص'}
                  {snapshot.antiCheat ? ' · آنتی‌چیت فعال' : ''}
                </span>
              </div>

              {/* Bottom Friend Seat (.myavatar) */}
              <div className="myavatar hakem">
                <div className="av">
                  <img
                    src={snapshot.seats[0]?.avatar || '/assets/av-1.jpg'}
                    alt={snapshot.friendName}
                    referrerPolicy="no-referrer"
                  />
                </div>
                {snapshot.seats[0]?.name === snapshot.bidderName && (
                  <div className="crown" aria-label="حاکم" />
                )}
                <div className="level">{toFa(snapshot.seats[0]?.level ?? 20)}</div>
                <div className="myrib" dir="rtl">
                  {snapshot.friendName} (دوست شما)
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(spectatorContent, document.body)
    : spectatorContent;
}


