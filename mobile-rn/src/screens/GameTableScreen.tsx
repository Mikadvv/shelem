import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  ImageBackground,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  bidLiveMatch,
  discardLiveMatch,
  fetchLiveMatch,
  nextHandLiveMatch,
  playLiveMatchCard,
  requestServerBotBid,
  requestServerBotKittyDiscard,
  requestServerBotPlayCard,
  sendLiveMatchChat,
} from '../api/client';
import { CardView } from '../components/CardView';
import {
  CardBackId,
  getAbsoluteAssetUri,
  getCardBackUri,
  TABLE_THEME_OPTIONS,
  TableThemeId,
  uiAsset,
} from '../data/tables';
import { useLiveSeatMedia, SeatMediaSlot, stopSharedRawStream } from '../media/LiveMediaBridge';
import {
  BASE_SUITS,
  calculateShelemHandScore,
  chooseAiCard,
  chooseBotKittyDiscards,
  dealShelemHands,
  evaluateHandStrength,
  generateAceDrawSequence,
  getCardImpactKind,
  getCardLabelFa,
  getKittySize,
  getLegalCards,
  getMaxDeckPoints,
  getTrickLeadSuit,
  isCardPlayable,
  resolveTrickWinner,
  sortHand,
  SUIT_NAMES_FA,
  SUIT_SYMBOLS,
  type CardImpactKind,
  type PlayedCardRecord,
} from '../game/shelemEngine';
import { formatCoins, formatUsdt, toFa } from '../theme';
import type { BaseSuit, Card, LiveMatchView, UserAccount } from '../types';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const HAND_OVER_TIMEOUT_SECONDS = 30;
const TURN_SECONDS_BID = 15;
const TURN_SECONDS_KITTY = 20;
const TURN_SECONDS_PLAY = 15;

export interface RoundHistoryEntry {
  round: number;
  teamAScore: number;
  teamBScore: number;
  deltaA: number;
  deltaB: number;
  contractBid: number;
  bidderName: string;
  won: boolean;
  wasShelem: boolean;
}

export interface TrickMoveLogItem {
  trickNumber: number;
  winnerSeat: number;
  winnerName: string;
  pointsEarned: number;
  cards: Array<{ seat: number; playerName: string; cardLabel: string; card: Card }>;
}

interface GameTableScreenProps {
  user: UserAccount;
  mode: 'live' | 'practice';
  practiceMode?: 'online' | 'offline';
  roomId?: string | null;
  jokerMode?: boolean;
  targetScore?: number;
  cardBack?: CardBackId;
  tableTheme?: TableThemeId;
  onOpenSettings: () => void;
  onOpenWallet: () => void;
  onOpenRules?: () => void;
  onInspectPlayer?: (player: {
    id: string;
    displayName: string;
    handle: string;
    avatarUrl: string;
    level: number;
    isVip: boolean;
    gamesPlayed?: number;
    wins?: number;
    shelemCount?: number;
    bio?: string;
  }) => void;
  onOpenReplay?: (payload: {
    title: string;
    trumpSuit?: BaseSuit;
    contractBid: number;
    moves: TrickMoveLogItem[];
  }) => void;
  onOpenCheatReport?: (tableLabel: string) => void;
  onAccountUpdated?: (partial: Partial<UserAccount>) => void;
  onExit: () => void;
}

type LocalPhase = 'ACE_DRAW' | 'DEALING' | 'BIDDING' | 'KITTY_DISCARD' | 'PLAYING' | 'HAND_OVER';

const SEAT_META = [
  { seat: 0, name: 'شما', avatar: '/assets/av-me.jpg', team: 'A' as const },
  { seat: 1, name: 'حریف ۱', avatar: '/assets/av-1.jpg', team: 'B' as const },
  { seat: 2, name: 'یار شما', avatar: '/assets/av-2.jpg', team: 'A' as const },
  { seat: 3, name: 'حریف ۲', avatar: '/assets/av-3.jpg', team: 'B' as const },
];

const QUICK_EMOTES = ['شلم بزنیم!', 'آفرین یار 👏', 'عجب دستی!', 'حواس‌جمع باش 🔥', 'حکم دست ماست 💪', 'سریع‌تر بازی کن ⏱'];
const VOICE_PRESETS = ['🎤 سلام رفقا، بزن بریم!', '🎤 حاکم کیه؟', '🎤 برگ برنده رو بیار یار!', '🎤 دست‌مریزاد!'];
const QUICK_GIFTS = [
  { icon: '☕', label: 'چای تازه‌دم' },
  { icon: '🌹', label: 'گل سرخ' },
  { icon: '👑', label: 'تاج شاهی' },
  { icon: '🔥', label: 'آتش‌بازی' },
  { icon: '💎', label: 'الماس VIP' },
  { icon: '🎉', label: 'تبریک' },
];

const SEAT_TRICK_ROT: Record<number, number> = { 0: 3, 1: -7, 2: -2, 3: 6 };

function MarqueeName({
  text,
  fontSize,
}: {
  text: string;
  fontSize: number;
}) {
  const scrollX = useRef(new Animated.Value(0)).current;
  const [boxW, setBoxW] = useState(0);
  const [txtW, setTxtW] = useState(0);
  const overflow = boxW > 0 && txtW > boxW + 1 ? Math.ceil(txtW - boxW + 6) : 0;

  useEffect(() => {
    setTxtW(0);
  }, [text, fontSize]);

  useEffect(() => {
    scrollX.stopAnimation();
    scrollX.setValue(0);
    if (overflow <= 0) return;
    const duration = Math.max(1500, overflow * 46);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(900),
        Animated.timing(scrollX, {
          toValue: -overflow,
          duration,
          easing: Easing.linear,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.delay(900),
        Animated.timing(scrollX, {
          toValue: 0,
          duration: Math.round(duration * 0.6),
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop?.();
      scrollX.stopAnimation();
    };
  }, [overflow, scrollX, text]);

  const textStyle = {
    color: '#eef2f6',
    fontSize,
    fontWeight: '700' as const,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    ...(Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as Record<string, unknown>) : {}),
  };

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - boxW) > 0.5) setBoxW(w);
      }}
      style={{
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        justifyContent: 'center',
      }}
    >
      {/* Hidden unconstrained single-line measurer */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, top: 0, width: 1200, height: 0, opacity: 0, flexDirection: 'row' }}
      >
        <Text
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0 && Math.abs(w - txtW) > 0.5) setTxtW(w);
          }}
          style={textStyle}
        >
          {text}
        </Text>
      </View>

      {overflow > 0 ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: txtW + 14,
            justifyContent: 'center',
            transform: [{ translateX: scrollX }],
          }}
        >
          <Text style={textStyle}>{text}</Text>
        </Animated.View>
      ) : (
        <Text numberOfLines={1} style={[textStyle, { width: '100%', textAlign: 'center' }]}>
          {text}
        </Text>
      )}
    </View>
  );
}

function SeatFrame({
  seatIdx,
  name,
  level = 0,
  avatarUri,
  tricksCount,
  isTurn,
  isHakem,
  isDealer,
  bidTag,
  bubble,
  W,
  onPress,
  stream,
  camOn,
}: {
  seatIdx: number;
  name: string;
  level?: number;
  avatarUri: string;
  tricksCount?: number;
  isTurn: boolean;
  isHakem?: boolean;
  isDealer?: boolean;
  bidTag?: string;
  bubble?: string;
  W: number;
  onPress?: () => void;
  stream?: MediaStream | null;
  camOn?: boolean;
}) {
  const width = W * 0.28932;
  const height = W * 0.32836;
  const isPassed = bidTag === 'پاس';
  const showLivePill = Boolean(bidTag || (isTurn && seatIdx !== 0));
  const pillText = bidTag ? bidTag : 'نوبت';
  const starCoinSize = width * 0.205;

  const inner = (
    <View style={{ width, height, position: 'relative' }}>
      {bubble ? (
        <View style={[styles.seatBubble, { bottom: height + W * 0.01 }]}>
          <Text style={[styles.seatBubbleText, { fontSize: Math.max(9.5, W * 0.025) }]} numberOfLines={2}>
            {bubble}
          </Text>
        </View>
      ) : null}

      {/* Avatar portrait clipped inside baked-in frame window */}
      <View
        style={{
          position: 'absolute',
          left: width * 0.06,
          top: height * 0.138,
          width: width * 0.864,
          height: height * 0.76,
          borderRadius: Math.round(W * 0.032),
          overflow: 'hidden',
          backgroundColor: '#0d2b22',
          zIndex: 1,
        }}
      >
        <SeatMediaSlot
          stream={stream}
          camOn={camOn}
          fallbackAvatarUri={avatarUri}
          fallbackAlt={name}
          shape="roundedSquare"
          borderRadius={Math.round(W * 0.032)}
          muted={seatIdx === 0}
        />
      </View>

      {/* Ornate Silver / Gold Frame Overlay */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, zIndex: 3 }}>
        <Image
          source={{
            uri: uiAsset(isTurn ? '/ui-t/sf-gold.png' : '/ui-t/sf-silver.png'),
            cache: 'force-cache',
          }}
          style={{ width, height }}
          resizeMode="stretch"
        />
      </View>

      {/* Hakem Crown (mz-crown.svg) at top-left corner tilted -45deg, or Dealer Tag */}
      {isHakem ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            zIndex: 14,
            left: -width * 0.01,
            top: height * 0.022,
            width: W * 0.082,
            height: W * 0.056,
            transform: [{ rotate: '-45deg' }],
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Image
            source={{ uri: uiAsset('/ui-miz/mz-crown.svg'), cache: 'force-cache' }}
            style={{ width: W * 0.082, height: W * 0.056 }}
            resizeMode="contain"
          />
        </View>
      ) : isDealer ? (
        <View style={styles.dealerBadge}>
          <Text style={[styles.dealerBadgeTxt, { fontSize: Math.max(7.5, W * 0.019) }]}>پخش‌کننده</Text>
        </View>
      ) : null}

      {/* Top Live Turn / Bid Pill (.livepill: green active, gold pass) */}
      {showLivePill ? (
        <View
          pointerEvents="none"
          style={[
            styles.livePill,
            {
              left: width * 0.294,
              top: height * 0.0825,
              width: width * 0.4096,
              height: height * 0.094,
              backgroundColor: isPassed ? '#e0a52f' : '#37a844',
              borderColor: isPassed ? '#f6cf74' : '#63d46b',
            },
          ]}
        >
          <Text
            style={[
              styles.livePillTxt,
              {
                fontSize: Math.max(8, W * 0.024),
                color: isPassed ? '#3a2606' : '#f4fff2',
              },
            ]}
            numberOfLines={1}
          >
            {pillText}
          </Text>
        </View>
      ) : null}

      {/* Polished Name Capsule anchored identically on Silver & Gold frames (zero pixel shift) */}
      <View
        pointerEvents="none"
        style={[
          styles.seatNameCapsule,
          {
            left: width * 0.245,
            top: height * 0.872,
            width: width * 0.625,
            height: height * 0.118,
            borderRadius: height * 0.059,
            paddingLeft: width * 0.12,
            paddingRight: width * 0.036,
            borderColor: isTurn ? '#f5cf63' : '#aeb9c7',
            backgroundColor: isTurn ? '#142419' : '#0b201b',
            shadowColor: isTurn ? '#fbbf24' : '#000000',
            shadowOpacity: isTurn ? 0.45 : 0.65,
          },
        ]}
      >
        <MarqueeName text={name} fontSize={Math.max(8.2, W * 0.0235)} />
      </View>

      {/* Unified Star / Level Medallion anchored identically on Silver & Gold frames */}
      <View
        pointerEvents="none"
        style={[
          styles.seatLevelCoin,
          {
            left: width * 0.158,
            top: height * 0.834,
            width: starCoinSize,
            height: starCoinSize,
            borderRadius: starCoinSize / 2,
            borderColor: isTurn ? '#fff5c4' : '#f0cf7b',
            backgroundColor: isTurn ? '#f4c752' : '#dcae42',
          },
        ]}
      >
        <View
          style={{
            width: starCoinSize * 0.78,
            height: starCoinSize * 0.78,
            borderRadius: (starCoinSize * 0.78) / 2,
            borderWidth: 1,
            borderColor: 'rgba(109, 74, 18, 0.48)',
            backgroundColor: isTurn ? '#f9d976' : '#e6be58',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              fontSize: Math.max(8.5, W * 0.0245),
              fontWeight: '900',
              color: '#422804',
              lineHeight: Math.max(10, W * 0.027),
            }}
          >
            {toFa(level)}
          </Text>
        </View>
      </View>

      {/* Tricks Won Pill (.hw) for s2 (left of partner) & s1 (below right opponent) */}
      {typeof tricksCount === 'number' && seatIdx === 2 ? (
        <View
          pointerEvents="none"
          style={[
            styles.hwPill,
            {
              right: width + W * 0.016,
              bottom: W * 0.022,
              borderRadius: Math.max(4, W * 0.01),
            },
          ]}
        >
          <Text style={[styles.hwPillTxt, { fontSize: Math.max(8, W * 0.022) }]}>
            {toFa(tricksCount)} دست
          </Text>
        </View>
      ) : null}
      {typeof tricksCount === 'number' && seatIdx === 1 ? (
        <View
          pointerEvents="none"
          style={[
            styles.hwPill,
            {
              right: 0,
              top: W * 0.339,
              borderRadius: Math.max(4, W * 0.01),
            },
          ]}
        >
          <Text style={[styles.hwPillTxt, { fontSize: Math.max(8, W * 0.022) }]}>
            {toFa(tricksCount)} دست
          </Text>
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return inner;
  return (
    <TouchableOpacity activeOpacity={0.88} onPress={onPress} style={{ width, height }}>
      {inner}
    </TouchableOpacity>
  );
}

/** Full parabolic curved face-down card fans matching web .opp-fan (top s2, left s3, right s1) */
function OpponentCardFan({
  count,
  cardBack,
  side,
  W,
}: {
  count: number;
  cardBack: CardBackId;
  side: 'top' | 'left' | 'right';
  W: number;
}) {
  const total = Math.min(Math.max(0, count), 12);
  if (total === 0) return null;
  const backUri = getCardBackUri(cardBack);
  const P = W / 756; // Exact web CSS --P: calc(var(--W) / 756)
  const cardW = side === 'top' ? W * 0.088 : W * 0.086;
  const cardH = side === 'top' ? W * 0.126 : W * 0.124;
  const mid = (total - 1) / 2;

  return (
    <View
      pointerEvents="none"
      style={
        side === 'top'
          ? { position: 'absolute', left: W * 0.5, top: W * 0.244, width: 0, height: 0, zIndex: 21 }
          : side === 'left'
          ? { position: 'absolute', left: -W * 0.022, top: W * 1.35, width: 0, height: 0, zIndex: 22 }
          : { position: 'absolute', right: -W * 0.022, top: W * 1.35, width: 0, height: 0, zIndex: 22 }
      }
    >
      {Array.from({ length: total }).map((_, idx) => {
        const offset = idx - mid;
        let tx = 0;
        let ty = 0;
        let rot = 0;
        if (side === 'top') {
          const spread = total > 1 ? Math.min(28, 252 / (total - 1)) : 0;
          const x = offset * spread;
          const y = Math.abs(offset) * Math.abs(offset) * 0.42;
          tx = -cardW / 2 + P * 1.65 * x;
          ty = P * 1.65 * y;
          rot = -offset * 2.5;
        } else if (side === 'left') {
          const spread = total > 1 ? Math.min(22, 196 / (total - 1)) : 0;
          const x = 10 - Math.abs(offset) * Math.abs(offset) * 0.42;
          const y = offset * spread;
          tx = -cardW * 0.15 + P * 1.55 * x;
          ty = -cardH / 2 + P * 1.62 * y;
          rot = 90 + offset * 2.7;
        } else {
          const spread = total > 1 ? Math.min(22, 196 / (total - 1)) : 0;
          const x = -10 + Math.abs(offset) * Math.abs(offset) * 0.42;
          const y = offset * spread;
          // Parent width=0, height=0 at right edge: left=0 shifted by -cardW puts right edge at 0
          tx = -cardW * 0.85 + P * 1.55 * x;
          ty = -cardH / 2 + P * 1.62 * y;
          rot = -90 - offset * 2.7;
        }
        return (
          <View
            key={idx}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: cardW,
              height: cardH,
              borderRadius: Math.max(3, W * 0.011),
              overflow: 'hidden',
              borderWidth: 1,
              borderColor: 'rgba(255, 250, 236, 0.88)',
              backgroundColor: '#fffdf6',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 3 },
              shadowOpacity: 0.56,
              shadowRadius: 5,
              zIndex: idx + 1,
              transform: [{ translateX: tx }, { translateY: ty }, { rotate: `${rot.toFixed(2)}deg` }],
            }}
          >
            <Image source={{ uri: backUri, cache: 'force-cache' }} style={{ width: cardW, height: cardH }} resizeMode="cover" />
          </View>
        );
      })}
    </View>
  );
}

/** Animated trick card — zero duplicate transform keys, safe USE_NATIVE_DRIVER */
function AnimatedTrickCard({
  card,
  seat,
  cardBack,
  width,
  height,
  impact,
  sweepingToSeat,
  slotStyle,
  badge,
}: {
  card: Card;
  seat: number;
  cardBack: CardBackId;
  width: number;
  height: number;
  impact: CardImpactKind;
  sweepingToSeat: number | null;
  slotStyle: Record<string, unknown>;
  badge?: string;
}) {
  const startOffset =
    seat === 0 ? { x: 0, y: 155 } : seat === 2 ? { x: 0, y: -145 } : seat === 1 ? { x: 145, y: 0 } : { x: -145, y: 0 };
  const targetRot = SEAT_TRICK_ROT[seat] ?? 0;

  const progress = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(impact === 'normal' ? 0.78 : 1.36)).current;
  const sweepX = useRef(new Animated.Value(0)).current;
  const sweepY = useRef(new Animated.Value(0)).current;
  const sweepOp = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const fly = Animated.timing(progress, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    const bounce =
      impact === 'normal'
        ? Animated.timing(scale, {
            toValue: 1,
            duration: 220,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          })
        : Animated.sequence([
            Animated.timing(scale, {
              toValue: impact === 'trump' ? 0.94 : 0.88,
              duration: 165,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.spring(scale, {
              toValue: 1,
              friction: 4,
              tension: 120,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]);
    Animated.parallel([fly, bounce]).start();
  }, [progress, scale, impact]);

  useEffect(() => {
    if (sweepingToSeat === null) return;
    const dx = sweepingToSeat === 1 ? 150 : sweepingToSeat === 3 ? -150 : 0;
    const dy = sweepingToSeat === 0 ? 150 : sweepingToSeat === 2 ? -150 : 0;
    Animated.parallel([
      Animated.timing(sweepX, {
        toValue: dx,
        duration: 360,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sweepY, {
        toValue: dy,
        duration: 360,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(sweepOp, {
        toValue: 0,
        duration: 340,
        easing: Easing.in(Easing.ease),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start();
  }, [sweepingToSeat, sweepX, sweepY, sweepOp]);

  const tx = progress.interpolate({ inputRange: [0, 1], outputRange: [startOffset.x, 0] });
  const ty = progress.interpolate({ inputRange: [0, 1], outputRange: [startOffset.y, 0] });
  const rot = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${targetRot}deg`] });

  return (
    <Animated.View
      style={[
        { position: 'absolute' },
        slotStyle,
        {
          opacity: sweepOp,
          transform: [{ translateX: sweepX }, { translateY: sweepY }],
        },
      ]}
    >
      <Animated.View
        style={{
          transform: [{ translateX: tx }, { translateY: ty }, { rotate: rot }, { scale }],
        }}
      >
        <CardView card={card} cardBack={cardBack} width={width} height={height} slamGlow={impact} />
        {badge ? (
          <View style={styles.aceWinBadge}>
            <Text style={styles.aceWinBadgeTxt}>{badge}</Text>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

/** Flying deal sprite overlay during ACE_DRAW & 4-stage DEALING */
function DealingDeckOverlay({
  cardBack,
  visible,
  W,
  flyingPulse,
  targetSeat,
}: {
  cardBack: CardBackId;
  visible: boolean;
  W: number;
  flyingPulse: number;
  targetSeat: 's0' | 's1' | 's2' | 's3' | 'kitty';
}) {
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible || flyingPulse === 0) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [visible, flyingPulse, anim]);

  if (!visible) return null;
  const backUri = getCardBackUri(cardBack);
  const deckW = Math.round(W * 0.135);
  const deckH = Math.round(deckW * 1.45);
  const destX = targetSeat === 's1' ? W * 0.34 : targetSeat === 's3' ? -W * 0.34 : 0;
  const destY = targetSeat === 's0' ? W * 0.42 : targetSeat === 's2' ? -W * 0.38 : targetSeat === 'kitty' ? -W * 0.08 : 0;

  return (
    <View pointerEvents="none" style={styles.dealOverlay}>
      <View style={{ width: deckW, height: deckH, position: 'relative' }}>
        <Image source={{ uri: backUri, cache: 'force-cache' }} style={[styles.deckCard, { width: deckW, height: deckH, top: 6, left: -5, opacity: 0.7 }]} resizeMode="stretch" />
        <Image source={{ uri: backUri, cache: 'force-cache' }} style={[styles.deckCard, { width: deckW, height: deckH, top: 3, left: -2.5, opacity: 0.86 }]} resizeMode="stretch" />
        <Image source={{ uri: backUri, cache: 'force-cache' }} style={[styles.deckCard, { width: deckW, height: deckH, top: 0, left: 0 }]} resizeMode="stretch" />
        {flyingPulse > 0 ? (
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: deckW,
              height: deckH,
              opacity: anim.interpolate({ inputRange: [0, 0.15, 0.88, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [0, destX] }) },
                { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, destY] }) },
                {
                  rotate: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', targetSeat === 's1' ? '26deg' : targetSeat === 's3' ? '-26deg' : '10deg'],
                  }),
                },
              ],
            }}
          >
            <Image source={{ uri: backUri, cache: 'force-cache' }} style={[styles.full, { borderRadius: 5 }]} resizeMode="stretch" />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

/** Draggable / tappable card slot inside the arched player hand */
function HandCardSlot({
  card,
  cardBack,
  width,
  height,
  left,
  bottom,
  angle,
  zIndex,
  selected,
  disabled,
  canDragPlay,
  onPress,
  onTapWithoutDrag,
  onDragState,
  onDragReleasePlay,
}: {
  card: Card;
  cardBack: CardBackId;
  width: number;
  height: number;
  left: number;
  bottom: number;
  angle: number;
  zIndex: number;
  selected: boolean;
  disabled: boolean;
  canDragPlay: boolean;
  onPress: () => void;
  onTapWithoutDrag?: () => void;
  onDragState: (active: boolean, hot: boolean) => void;
  onDragReleasePlay: () => void;
}) {
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const liftAnim = useRef(new Animated.Value(0)).current;
  const [dragging, setDragging] = useState(false);

  const canDragRef = useRef(canDragPlay);
  const onPressRef = useRef(onPress);
  const onTapHintRef = useRef(onTapWithoutDrag);
  const onDragStateRef = useRef(onDragState);
  const onDragReleaseRef = useRef(onDragReleasePlay);
  const hotRef = useRef(false);
  canDragRef.current = canDragPlay;
  onPressRef.current = onPress;
  onTapHintRef.current = onTapWithoutDrag;
  onDragStateRef.current = onDragState;
  onDragReleaseRef.current = onDragReleasePlay;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => canDragRef.current,
      onMoveShouldSetPanResponder: () => canDragRef.current,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        if (!canDragRef.current) return;
        hotRef.current = false;
        setDragging(true);
        dragX.setValue(0);
        dragY.setValue(0);
        Animated.timing(liftAnim, {
          toValue: 1,
          duration: 85,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
        onDragStateRef.current(true, false);
      },
      onPanResponderMove: (_evt: unknown, gs: { dx: number; dy: number; vy?: number }) => {
        if (!canDragRef.current) return;
        dragX.setValue(gs.dx);
        dragY.setValue(gs.dy);
        const isHot = gs.dy < -28 || ((gs.vy ?? 0) < -0.38 && gs.dy < -12);
        if (isHot !== hotRef.current) {
          hotRef.current = isHot;
          onDragStateRef.current(true, isHot);
        }
      },
      onPanResponderRelease: (_evt: unknown, gs: { dx: number; dy: number; vy?: number }) => {
        const wasHot = gs.dy < -28 || ((gs.vy ?? 0) < -0.38 && gs.dy < -12);
        const moved = Math.abs(gs.dx) > 7 || Math.abs(gs.dy) > 7;
        hotRef.current = false;
        setDragging(false);
        onDragStateRef.current(false, false);

        if (wasHot && canDragRef.current) {
          dragX.setValue(0);
          dragY.setValue(0);
          liftAnim.setValue(0);
          onDragReleaseRef.current();
          return;
        }

        if (!moved) {
          onTapHintRef.current?.();
        }
        Animated.parallel([
          Animated.spring(dragX, { toValue: 0, friction: 7, tension: 150, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.spring(dragY, { toValue: 0, friction: 7, tension: 150, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(liftAnim, {
            toValue: 0,
            duration: 140,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]).start();
      },
      onPanResponderTerminate: () => {
        hotRef.current = false;
        setDragging(false);
        onDragStateRef.current(false, false);
        Animated.parallel([
          Animated.spring(dragX, { toValue: 0, friction: 7, tension: 150, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.spring(dragY, { toValue: 0, friction: 7, tension: 150, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(liftAnim, {
            toValue: 0,
            duration: 120,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]).start();
      },
    })
  ).current;

  // Bottom-left pivot rotation math matching web transform-origin: 0% 100%
  const rad = (angle * Math.PI) / 180;
  const px = -width / 2;
  const py = height / 2;
  const pivotDx = px * (1 - Math.cos(rad)) + py * Math.sin(rad);
  const pivotDy = py * (1 - Math.cos(rad)) - px * Math.sin(rad);

  // Lift card cleanly ABOVE user's finger/touch (~0.88 * card height upward) so card face stays 100% visible
  const liftAboveTouchY = pivotDy - Math.round(height * 0.88);
  const liftPivotX = liftAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [pivotDx, pivotDx * 0.35],
  });
  const liftPivotY = liftAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [pivotDy, liftAboveTouchY],
  });
  const liftRotate = liftAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [`${angle.toFixed(2)}deg`, '0deg'],
  });
  const liftScale = liftAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.14],
  });

  const webTouchStyle =
    Platform.OS === 'web'
      ? ({
          touchAction: 'none',
          userSelect: 'none',
          cursor: canDragPlay ? (dragging ? 'grabbing' : 'grab') : disabled ? 'not-allowed' : 'pointer',
        } as Record<string, unknown>)
      : {};

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left,
        bottom: bottom + (selected ? 18 : 0),
        width: 0,
        height: 0,
        overflow: 'visible',
        zIndex: dragging ? 999 : zIndex,
        transform: [{ translateX: dragX }, { translateY: dragY }],
      }}
    >
      <Animated.View
        {...(canDragPlay ? panResponder.panHandlers : {})}
        style={[
          {
            position: 'absolute',
            left: 0,
            bottom: 0,
            width,
            height,
            transform: [
              { translateX: liftPivotX },
              { translateY: liftPivotY },
              { rotate: liftRotate },
              { scale: liftScale },
            ],
          },
          webTouchStyle,
        ]}
      >
        <CardView
          card={card}
          cardBack={cardBack}
          width={width}
          height={height}
          selected={selected || dragging}
          disabled={disabled}
          onPress={!canDragPlay ? onPress : undefined}
        />
      </Animated.View>
    </Animated.View>
  );
}

export function GameTableScreen({
  user,
  mode,
  practiceMode = 'online',
  roomId,
  jokerMode = true,
  targetScore = 500,
  cardBack = 'saltanat',
  tableTheme = 'emerald',
  onOpenSettings,
  onOpenWallet,
  onOpenRules,
  onInspectPlayer,
  onOpenReplay,
  onOpenCheatReport,
  onAccountUpdated,
  onExit,
}: GameTableScreenProps) {
  const { width, height: winH } = useWindowDimensions();
  // Exact web CSS stage lock: --stage: 2.1674; --W: min(460px, 100vw, calc(100dvh / var(--stage))); --Y: calc(var(--W) * var(--stage))
  const STAGE = 2.1674;
  const W = Math.min(460, width, winH / STAGE);
  const H = W * STAGE;
  const themeTint = TABLE_THEME_OPTIONS.find((t) => t.id === tableTheme)?.overlay || 'rgba(6,40,29,0.16)';

  // General overlays / drawer / bubbles / animations
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [scoreModalOpen, setScoreModalOpen] = useState(false);
  const [aiTakeover, setAiTakeover] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [seatBubbles, setSeatBubbles] = useState<Record<number, string>>({});
  const [flyingGift, setFlyingGift] = useState<{ id: number; icon: string; label: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [dragHot, setDragHot] = useState(false);
  const [sweepingWinner, setSweepingWinner] = useState<number | null>(null);
  const [flyingPulse, setFlyingPulse] = useState(0);
  const [flyingTarget, setFlyingTarget] = useState<'s0' | 's1' | 's2' | 's3' | 'kitty'>('s0');

  const giftAnim = useRef(new Animated.Value(0)).current;
  const boardShakeX = useRef(new Animated.Value(0)).current;
  const boardShakeY = useRef(new Animated.Value(0)).current;
  const dealTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const trickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sweepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const clearDealTimers = () => {
    dealTimersRef.current.forEach((t) => clearTimeout(t));
    dealTimersRef.current = [];
  };

  const scheduleDealTimer = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    dealTimersRef.current.push(id);
    return id;
  };

  useEffect(() => {
    const timers = bubbleTimersRef.current;
    return () => {
      clearDealTimers();
      if (trickTimerRef.current) clearTimeout(trickTimerRef.current);
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  const showBubble = (seat: number, text: string) => {
    setSeatBubbles((prev) => ({ ...prev, [seat]: text }));
    if (bubbleTimersRef.current[seat]) clearTimeout(bubbleTimersRef.current[seat]);
    bubbleTimersRef.current[seat] = setTimeout(() => {
      setSeatBubbles((prev) => {
        if (prev[seat] !== text) return prev;
        const copy = { ...prev };
        delete copy[seat];
        return copy;
      });
    }, 2600);
  };

  const triggerGift = (icon: string, label: string) => {
    setGiftOpen(false);
    setFlyingGift({ id: Date.now(), icon, label });
    giftAnim.setValue(0);
    Animated.timing(giftAnim, {
      toValue: 1,
      duration: 1200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(() => setFlyingGift(null));
    showBubble(0, `${icon} ${label}`);
  };

  const triggerBoardShake = (kind: CardImpactKind) => {
    if (kind === 'normal') return;
    const amp = kind === 'trump' ? 3 : 6;
    Animated.sequence([
      Animated.parallel([
        Animated.timing(boardShakeX, { toValue: -amp, duration: 45, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(boardShakeY, { toValue: amp * 0.6, duration: 45, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
      Animated.parallel([
        Animated.timing(boardShakeX, { toValue: amp, duration: 45, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(boardShakeY, { toValue: -amp * 0.5, duration: 45, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
      Animated.parallel([
        Animated.timing(boardShakeX, { toValue: -amp * 0.5, duration: 45, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(boardShakeY, { toValue: amp * 0.3, duration: 45, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
      Animated.parallel([
        Animated.timing(boardShakeX, { toValue: 0, duration: 55, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(boardShakeY, { toValue: 0, duration: 55, useNativeDriver: USE_NATIVE_DRIVER }),
      ]),
    ]).start();
  };

  // ---------------- LIVE 4-PLAYER SERVER STATE ----------------
  const [liveMatch, setLiveMatch] = useState<LiveMatchView | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [selectedDiscardIds, setSelectedDiscardIds] = useState<string[]>([]);
  const [chosenLiveTrump, setChosenLiveTrump] = useState<BaseSuit>('spades');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [liveBidDraft, setLiveBidDraft] = useState(100);
  const lastLiveTrickLenRef = useRef(0);

  // ---------------- AUTHENTIC PRACTICE GAME STATE (100% Web Parity) ----------------
  const [phase, setPhase] = useState<LocalPhase>('ACE_DRAW');
  const [hands, setHands] = useState<[Card[], Card[], Card[], Card[]]>([[], [], [], []]);
  const [kitty, setKitty] = useState<Card[]>([]);
  const [kittyDealtCount, setKittyDealtCount] = useState(0);
  const [aceDraws, setAceDraws] = useState<Array<{ seat: number; card: Card; isAce: boolean }>>([]);
  const [aceWinnerSeat, setAceWinnerSeat] = useState<number | null>(null);
  const [tapHint, setTapHint] = useState<string | null>(null);
  const tapHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [firstReceiverSeat, setFirstReceiverSeat] = useState(0);
  const [dealerSeat, setDealerSeat] = useState(3);
  const [turnSeat, setTurnSeat] = useState(0);
  const [turnSeconds, setTurnSeconds] = useState(TURN_SECONDS_BID);

  // Bidding
  const [currentBid, setCurrentBid] = useState(95);
  const [bidderSeat, setBidderSeat] = useState<number | null>(null);
  const [passedSeats, setPassedSeats] = useState<number[]>([]);
  const [seatBids, setSeatBids] = useState<Record<number, string>>({});
  const [userBidInput, setUserBidInput] = useState(100);

  // Kitty 1-by-1 Swap & Trump (determined by Hakem's FIRST non-joker card!)
  const [pickedHandCardId, setPickedHandCardId] = useState<string | null>(null);
  const [pickedKittyCardId, setPickedKittyCardId] = useState<string | null>(null);
  const [swapCount, setSwapCount] = useState(0);
  const [discardedCards, setDiscardedCards] = useState<Card[]>([]);
  const [discardedPoints, setDiscardedPoints] = useState(0);
  const [trumpSuit, setTrumpSuit] = useState<BaseSuit | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const timeoutHandledRef = useRef<string | null>(null);

  // Tricks & Scoring
  const [trick, setTrick] = useState<Array<{ seat: number; card: Card }>>([]);
  const [trickIndex, setTrickIndex] = useState(1);
  const [resolvingTrick, setResolvingTrick] = useState(false);
  const [trickImpacts, setTrickImpacts] = useState<Record<string, CardImpactKind>>({});
  const [scoreTeamA, setScoreTeamA] = useState(0);
  const [scoreTeamB, setScoreTeamB] = useState(0);
  const [tricksTeamA, setTricksTeamA] = useState(0);
  const [tricksTeamB, setTricksTeamB] = useState(0);
  const [roundNumber, setRoundNumber] = useState(1);
  const [cumulativeA, setCumulativeA] = useState(0);
  const [cumulativeB, setCumulativeB] = useState(0);
  const [roundHistory, setRoundHistory] = useState<RoundHistoryEntry[]>([]);
  const [moveLogs, setMoveLogs] = useState<TrickMoveLogItem[]>([]);
  const [playedHistory, setPlayedHistory] = useState<PlayedCardRecord[]>([]);
  const [handOverSeconds, setHandOverSeconds] = useState(HAND_OVER_TIMEOUT_SECONDS);
  const [nextReadySeats, setNextReadySeats] = useState<boolean[]>([false, false, false, false]);
  const [handSummary, setHandSummary] = useState<{
    won: boolean;
    myTeamFinal: number;
    oppTeamFinal: number;
    deltaA: number;
    deltaB: number;
    wasShelem: boolean;
    matchFinished: boolean;
    overallWon: boolean;
  } | null>(null);

  const isLive = mode === 'live';
  const { localDisplayStream, remotePeerByUserId, requestMedia } = useLiveSeatMedia({
    userId: user.userId,
    roomId: isLive ? roomId || null : null,
    rtcEnabled: Boolean(isLive && roomId),
    camOn,
    micOn,
    displayName: user.displayName,
    activeSkin: user.activeSkin || 'none',
    autoRequest: false,
  });

  useEffect(() => {
    return () => {
      stopSharedRawStream(user.userId);
    };
  }, [user.userId]);

  const shouldUseServerBot = !isLive && practiceMode === 'online' && !offlineFallback;
  const effectiveJoker = isLive ? Boolean(liveMatch?.jokerMode ?? jokerMode) : jokerMode;
  const maxPoints = getMaxDeckPoints(effectiveJoker);
  const kittySize = getKittySize(effectiveJoker);

  const spawnFly = (target: 's0' | 's1' | 's2' | 's3' | 'kitty') => {
    setFlyingTarget(target);
    setFlyingPulse((p) => p + 1);
  };

  const showTapHint = (msg: string) => {
    setTapHint(msg);
    if (tapHintTimerRef.current) clearTimeout(tapHintTimerRef.current);
    tapHintTimerRef.current = setTimeout(() => setTapHint(null), 1800);
  };

  // Authentic 4-stage dealing: 12 -> 12 -> 12 -> kitty (4/6) -> 12 to dealer
  const beginDealingSequence = (
    plannedHands: [Card[], Card[], Card[], Card[]],
    plannedKitty: Card[],
    receiverSeat: number
  ) => {
    const dSeat = (receiverSeat + 3) % 4;
    setPhase('DEALING');
    setFirstReceiverSeat(receiverSeat);
    setDealerSeat(dSeat);
    setTurnSeat(receiverSeat);
    setHands([[], [], [], []]);
    setKitty(plannedKitty);
    setKittyDealtCount(0);

    const seatTarget = (seat: number): 's0' | 's1' | 's2' | 's3' =>
      seat === 0 ? 's0' : seat === 1 ? 's1' : seat === 2 ? 's2' : 's3';

    const order = [receiverSeat, (receiverSeat + 1) % 4, (receiverSeat + 2) % 4];
    let cursor = 140;
    const CARD_STEP = 44;
    const STAGE_GAP = 140;
    const KITTY_STEP = 78;

    const dealSeat = (seat: number) => {
      const target = seatTarget(seat);
      const cards = plannedHands[seat];
      scheduleDealTimer(() => {
        setTurnSeat(seat);
      }, cursor);

      cards.forEach((card, idx) => {
        scheduleDealTimer(() => {
          spawnFly(target);
          setHands((prev) => {
            const next: [Card[], Card[], Card[], Card[]] = [prev[0], prev[1], prev[2], prev[3]];
            next[seat] = seat === 0 ? sortHand([...prev[0], card]) : [...prev[seat], card];
            return next;
          });
        }, cursor + idx * CARD_STEP);
      });
      cursor += cards.length * CARD_STEP + STAGE_GAP;
    };

    dealSeat(order[0]);
    dealSeat(order[1]);
    dealSeat(order[2]);

    scheduleDealTimer(() => {
      setTurnSeat(dSeat);
    }, cursor);
    plannedKitty.forEach((_, idx) => {
      scheduleDealTimer(() => {
        spawnFly('kitty');
        setKittyDealtCount(idx + 1);
      }, cursor + idx * KITTY_STEP);
    });
    cursor += plannedKitty.length * KITTY_STEP + STAGE_GAP;

    dealSeat(dSeat);

    scheduleDealTimer(() => {
      setPhase('BIDDING');
      setTurnSeat(receiverSeat);
      setTurnSeconds(TURN_SECONDS_BID);
    }, cursor + 220);
  };

  const startNewHand = (isInitial = false) => {
    clearDealTimers();
    if (trickTimerRef.current) clearTimeout(trickTimerRef.current);
    if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);

    if (!isInitial && handSummary?.matchFinished) {
      setCumulativeA(0);
      setCumulativeB(0);
      setRoundHistory([]);
      setRoundNumber(1);
    } else if (!isInitial) {
      setRoundNumber((r) => r + 1);
    }

    const dealt = dealShelemHands(jokerMode);
    setHands([[], [], [], []]);
    setKitty(dealt.kitty);
    setKittyDealtCount(0);
    setAceDraws([]);
    setAceWinnerSeat(null);
    setCurrentBid(95);
    setBidderSeat(null);
    setPassedSeats([]);
    setSeatBids({});
    setUserBidInput(100);
    setPickedHandCardId(null);
    setPickedKittyCardId(null);
    setSwapCount(0);
    setDiscardedCards([]);
    setDiscardedPoints(0);
    setTrumpSuit(null);
    setTrick([]);
    setTrickIndex(1);
    setResolvingTrick(false);
    setSweepingWinner(null);
    setTapHint(null);
    setTrickImpacts({});
    setScoreTeamA(0);
    setScoreTeamB(0);
    setTricksTeamA(0);
    setTricksTeamB(0);
    setMoveLogs([]);
    setPlayedHistory([]);
    setHandSummary(null);
    setHandOverSeconds(HAND_OVER_TIMEOUT_SECONDS);
    setNextReadySeats([false, false, false, false]);

    if (isInitial) {
      const { draws, aceSeat } = generateAceDrawSequence();
      setPhase('ACE_DRAW');
      setTurnSeat(0);

      const FLIP_STEP = 310;
      draws.forEach((draw, idx) => {
        scheduleDealTimer(() => {
          setTurnSeat(draw.seat);
          spawnFly(draw.seat === 0 ? 's0' : draw.seat === 1 ? 's1' : draw.seat === 2 ? 's2' : 's3');
          setAceDraws((prev) => [...prev.filter((x) => x.seat !== draw.seat), draw]);
          if (draw.isAce) {
            setAceWinnerSeat(draw.seat);
            setFirstReceiverSeat(draw.seat);
            setDealerSeat((draw.seat + 3) % 4);
            showBubble(draw.seat, 'تک رسید! نفر اول');
          }
        }, 240 + idx * FLIP_STEP);
      });

      const finishDrawMs = 240 + draws.length * FLIP_STEP + 900;
      scheduleDealTimer(() => {
        setAceDraws([]);
        setAceWinnerSeat(null);
        beginDealingSequence(dealt.hands, dealt.kitty, aceSeat);
      }, finishDrawMs);
    } else {
      beginDealingSequence(dealt.hands, dealt.kitty, (firstReceiverSeat + 1) % 4);
    }
  };

  // Start practice hand OR poll live server room
  useEffect(() => {
    if (!isLive) {
      startNewHand(true);
      return;
    }
    if (!roomId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetchLiveMatch(roomId);
        if (cancelled) return;
        const m = res.match;
        const t = m.trickCards || [];
        if (t.length > lastLiveTrickLenRef.current && t.length > 0) {
          const newest = t[t.length - 1];
          const kind = getCardImpactKind(newest.card, t.slice(0, -1), m.trumpSuit);
          if (kind !== 'normal') triggerBoardShake(kind);
          setTrickImpacts((prev) => ({ ...prev, [newest.card.id]: kind }));
        }
        lastLiveTrickLenRef.current = t.length;
        setLiveMatch(m);
        setLiveBidDraft((cur) => Math.max(cur, Math.min(m.jokerMode ? 200 : 165, Math.max(100, (m.currentBid || 95) + 5))));
        setLiveError(null);
      } catch (err) {
        if (!cancelled) setLiveError(err instanceof Error ? err.message : 'خطا در همگام‌سازی میز');
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 1200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, roomId]);

  useEffect(() => {
    if (liveMatch?.phase !== 'KITTY_DISCARD' && selectedDiscardIds.length > 0) {
      setSelectedDiscardIds([]);
    }
  }, [liveMatch?.phase, selectedDiscardIds.length]);

  // Complete Bidding & transition to KITTY_DISCARD (for player) or bot auto-discard
  const finishBidding = async (winnerSeat: number, finalBid: number) => {
    setBidderSeat(winnerSeat);
    setCurrentBid(finalBid);
    setSeatBids({});
    if (winnerSeat === 0) {
      setPickedHandCardId(null);
      setPickedKittyCardId(null);
      setSwapCount(0);
      setPhase('KITTY_DISCARD');
      setTurnSeat(0);
      setTurnSeconds(TURN_SECONDS_KITTY);
      showBubble(0, `حاکم شدم (${toFa(finalBid)})`);
    } else {
      const merged = sortHand([...hands[winnerSeat], ...kitty]);
      let discards: Card[] = [];
      let kept: Card[] = [];
      if (shouldUseServerBot) {
        try {
          const res = await requestServerBotKittyDiscard({
            mergedHand: merged,
            jokerMode: effectiveJoker,
          });
          discards = res.discards;
          kept = res.kept;
        } catch {
          setOfflineFallback(true);
          showTapHint('اتصال سرور قطع شد — ربات آفلاین بازی را ادامه می‌دهد');
          const localRes = chooseBotKittyDiscards(merged, effectiveJoker);
          discards = localRes.discards;
          kept = localRes.kept;
        }
      } else {
        const localRes = chooseBotKittyDiscards(merged, effectiveJoker);
        discards = localRes.discards;
        kept = localRes.kept;
      }

      const dPts = discards.reduce((sum, c) => sum + c.points, 0) + 5;
      setHands((prev) => {
        const copy: [Card[], Card[], Card[], Card[]] = [prev[0], prev[1], prev[2], prev[3]];
        copy[winnerSeat] = kept;
        return copy;
      });
      setDiscardedCards(discards);
      setKitty([]);
      setDiscardedPoints(dPts);
      setTrumpSuit(null); // Trump will be determined by Hakem's FIRST non-joker card!
      if (SEAT_META[winnerSeat].team === 'A') {
        setTricksTeamA(1);
        setTricksTeamB(0);
      } else {
        setTricksTeamA(0);
        setTricksTeamB(1);
      }
      setPhase('PLAYING');
      setTurnSeat(winnerSeat);
      setTurnSeconds(TURN_SECONDS_PLAY);
      showBubble(winnerSeat, 'کارت زمین را گذاشتم');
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
    for (let i = 0; i < 4; i += 1) {
      if (!nextPassed.includes(next)) break;
      next = (next + 1) % 4;
    }
    setTurnSeat(next);
    setTurnSeconds(TURN_SECONDS_BID);
    setUserBidInput(Math.min(maxPoints, Math.max(100, nextBidVal + 5)));
  };

  // Bot Bidding Loop (Server pro bot when online, offline heuristic + automatic fallback)
  useEffect(() => {
    if (isLive || phase !== 'BIDDING') return;
    if (turnSeat === 0 && !aiTakeover) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      let maxBid = 100;
      let shouldBidOverPartner = false;

      if (shouldUseServerBot) {
        try {
          const res = await requestServerBotBid({
            hand: hands[turnSeat],
            jokerMode: effectiveJoker,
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
          showTapHint('اتصال سرور قطع شد — ربات آفلاین بازی را ادامه می‌دهد');
          const local = evaluateHandStrength(hands[turnSeat], effectiveJoker, {
            seat: turnSeat,
            bidderSeat,
            passedSeats,
            currentBid,
          });
          maxBid = local.maxBid;
          shouldBidOverPartner = local.shouldBidOverPartner;
        }
      } else {
        const local = evaluateHandStrength(hands[turnSeat], effectiveJoker, {
          seat: turnSeat,
          bidderSeat,
          passedSeats,
          currentBid,
        });
        maxBid = local.maxBid;
        shouldBidOverPartner = local.shouldBidOverPartner;
      }

      if (cancelled) return;
      const minReq = Math.max(100, currentBid + 5);
      if (shouldBidOverPartner && currentBid < maxPoints && maxBid >= minReq) {
        const nextVal = Math.min(maxPoints, minReq);
        setCurrentBid(nextVal);
        setBidderSeat(turnSeat);
        setSeatBids((prev) => ({ ...prev, [turnSeat]: toFa(nextVal) }));
        showBubble(turnSeat, `${toFa(nextVal)}`);
        advanceBidding(passedSeats, turnSeat, nextVal, turnSeat);
      } else {
        const nextPassed = [...passedSeats, turnSeat];
        setPassedSeats(nextPassed);
        setSeatBids((prev) => ({ ...prev, [turnSeat]: 'پاس' }));
        showBubble(turnSeat, 'پاس');
        advanceBidding(nextPassed, bidderSeat, currentBid, turnSeat);
      }
    }, 640);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, phase, turnSeat, aiTakeover, currentBid, passedSeats, hands, effectiveJoker, shouldUseServerBot]);

  // 1-by-1 Kitty Swap (Player as Hakem)
  const swapCards = (handCardId: string, kittyCardId: string) => {
    const hCard = hands[0].find((c) => c.id === handCardId);
    const kCard = kitty.find((c) => c.id === kittyCardId);
    if (!hCard || !kCard) return;
    setHands((prev) => {
      const next: [Card[], Card[], Card[], Card[]] = [prev[0], prev[1], prev[2], prev[3]];
      next[0] = sortHand([...prev[0].filter((c) => c.id !== handCardId), kCard]);
      return next;
    });
    setKitty((prev) => [...prev.filter((c) => c.id !== kittyCardId), hCard]);
    setPickedHandCardId(null);
    setPickedKittyCardId(null);
    setSwapCount((c) => c + 1);
  };

  const handleTapHandInSwap = (cardId: string) => {
    if (pickedHandCardId === cardId) {
      setPickedHandCardId(null);
      return;
    }
    if (pickedKittyCardId) {
      swapCards(cardId, pickedKittyCardId);
    } else {
      setPickedHandCardId(cardId);
    }
  };

  const handleTapKittyInSwap = (cardId: string) => {
    if (pickedKittyCardId === cardId) {
      setPickedKittyCardId(null);
      return;
    }
    if (pickedHandCardId) {
      swapCards(pickedHandCardId, cardId);
    } else {
      setPickedKittyCardId(cardId);
    }
  };

  const confirmKittySwapDone = () => {
    const dPts = kitty.reduce((sum, c) => sum + c.points, 0) + 5;
    setDiscardedCards(kitty);
    setDiscardedPoints(dPts);
    setKitty([]);
    setPickedHandCardId(null);
    setPickedKittyCardId(null);
    setTrumpSuit(null); // Trump will be chosen by Hakem's FIRST non-joker card!
    setTricksTeamA(1);
    setTricksTeamB(0);
    setPhase('PLAYING');
    setTurnSeat(0);
    setTurnSeconds(TURN_SECONDS_PLAY);
    showBubble(0, 'برگ اول من حکم را تعیین می‌کند');
  };

  // Play card from any seat (enforces pre-trump joker rule, sets trump on Hakem's first card!)
  const playCardFromSeat = (seat: number, card: Card) => {
    if (resolvingTrick || phase !== 'PLAYING' || turnSeat !== seat) return;
    const seatHand = hands[seat];
    if (!seatHand || !seatHand.some((c) => c.id === card.id)) return;
    const leadSuit = getTrickLeadSuit(trick, trumpSuit);
    if (!isCardPlayable(card, seatHand, leadSuit, trumpSuit)) {
      if (seat === 0) {
        showTapHint(
          trumpSuit === null ? 'برگ اول نباید جوکر باشد!' : 'باید خال سر دست را بازی کنید'
        );
      }
      return;
    }

    let activeTrump: BaseSuit | null = trumpSuit;
    const justSetTrump = activeTrump === null && trick.length === 0;
    if (justSetTrump) {
      const firstSuit: BaseSuit = card.suit === 'joker' ? 'spades' : card.suit;
      activeTrump = firstSuit;
      setTrumpSuit(firstSuit);
      showBubble(seat, `حکم: ${SUIT_NAMES_FA[firstSuit]}`);
    }

    const impact = getCardImpactKind(card, trick, activeTrump);
    if (impact !== 'normal') triggerBoardShake(impact);
    setTrickImpacts((prev) => ({ ...prev, [card.id]: impact }));

    const updatedTrick = [...trick, { seat, card }];
    setHands((prev) => {
      const next: [Card[], Card[], Card[], Card[]] = [prev[0], prev[1], prev[2], prev[3]];
      next[seat] = next[seat].filter((c) => c.id !== card.id);
      if (justSetTrump && activeTrump) {
        next[0] = sortHand(next[0], activeTrump);
        next[1] = sortHand(next[1], activeTrump);
        next[2] = sortHand(next[2], activeTrump);
        next[3] = sortHand(next[3], activeTrump);
      }
      return next;
    });
    setTrick(updatedTrick);

    if (updatedTrick.length < 4) {
      setTurnSeat((seat + 1) % 4);
      setTurnSeconds(TURN_SECONDS_PLAY);
      return;
    }

    setResolvingTrick(true);
    const resolvedTrump: BaseSuit =
      activeTrump ?? (updatedTrick[0].card.suit !== 'joker' ? updatedTrick[0].card.suit : 'spades');
    const { winnerSeat, points } = resolveTrickWinner(updatedTrick, resolvedTrump);
    const winnerTeam = SEAT_META[winnerSeat].team;
    const isLastTrick = trickIndex >= 12;

    const newLog: TrickMoveLogItem = {
      trickNumber: trickIndex,
      winnerSeat,
      winnerName: winnerSeat === 0 ? user.displayName : SEAT_META[winnerSeat].name,
      pointsEarned: points,
      cards: updatedTrick.map((t) => ({
        seat: t.seat,
        playerName: t.seat === 0 ? user.displayName : SEAT_META[t.seat].name,
        cardLabel: getCardLabelFa(t.card),
        card: t.card,
      })),
    };

    const nextScoreA = scoreTeamA + (winnerTeam === 'A' ? points : 0);
    const nextScoreB = scoreTeamB + (winnerTeam === 'B' ? points : 0);
    setMoveLogs((prev) => [...prev, newLog]);
    const leadSeat = updatedTrick[0].seat;
    setPlayedHistory((prev) => [
      ...prev,
      ...updatedTrick.map((t) => ({ trickNumber: trickIndex, leadSeat, seat: t.seat, card: t.card })),
    ]);

    sweepTimerRef.current = setTimeout(() => setSweepingWinner(winnerSeat), 820);
    trickTimerRef.current = setTimeout(() => {
      setSweepingWinner(null);
      setTrick([]);
      setTrickImpacts({});
      setResolvingTrick(false);

      const nextTricksA = tricksTeamA + (winnerTeam === 'A' ? 1 : 0);
      const nextTricksB = tricksTeamB + (winnerTeam === 'B' ? 1 : 0);
      setTricksTeamA(nextTricksA);
      setTricksTeamB(nextTricksB);

      if (isLastTrick) {
        const bidderTeam = bidderSeat !== null ? SEAT_META[bidderSeat].team : 'A';
        const finalA = nextScoreA + (bidderTeam === 'A' ? discardedPoints : 0);
        const finalB = nextScoreB + (bidderTeam === 'B' ? discardedPoints : 0);
        setScoreTeamA(finalA);
        setScoreTeamB(finalB);

        const bidderIsA = bidderTeam === 'A';
        const bidderScore = bidderIsA ? finalA : finalB;
        const oppScore = bidderIsA ? finalB : finalA;
        const wasShelem = nextTricksA >= 12 || nextTricksB >= 12 || finalA === 0 || finalB === 0;

        const scoreRes = calculateShelemHandScore({
          bidderIsA,
          bidderScore,
          oppScore,
          currentBid,
          jokerMode,
          wasShelem,
        });
        const teamAWon = bidderIsA ? scoreRes.made || wasShelem : !(scoreRes.made || wasShelem);
        const nextCumA = cumulativeA + scoreRes.deltaA;
        const nextCumB = cumulativeB + scoreRes.deltaB;
        const matchFinished = nextCumA >= targetScore || nextCumB >= targetScore;

        setCumulativeA(nextCumA);
        setCumulativeB(nextCumB);
        setRoundHistory((prev) => [
          ...prev,
          {
            round: roundNumber,
            teamAScore: finalA,
            teamBScore: finalB,
            deltaA: scoreRes.deltaA,
            deltaB: scoreRes.deltaB,
            contractBid: currentBid,
            bidderName: bidderSeat !== null ? SEAT_META[bidderSeat].name : 'حاکم',
            won: teamAWon,
            wasShelem,
          },
        ]);
        setHandSummary({
          won: teamAWon,
          myTeamFinal: finalA,
          oppTeamFinal: finalB,
          deltaA: scoreRes.deltaA,
          deltaB: scoreRes.deltaB,
          wasShelem,
          matchFinished,
          overallWon: nextCumA >= nextCumB,
        });
        setPhase('HAND_OVER');
        onAccountUpdated?.({ lastPlayedDate: new Date().toISOString().slice(0, 10) });
      } else {
        setScoreTeamA(nextScoreA);
        setScoreTeamB(nextScoreB);
        setTrickIndex((p) => p + 1);
        setTurnSeat(winnerSeat);
        setTurnSeconds(TURN_SECONDS_PLAY);
      }
    }, 1200);
  };

  // Bot Card Play Loop (Server Pro Bot with Automatic Offline Fallback)
  useEffect(() => {
    if (isLive || phase !== 'PLAYING' || resolvingTrick) return;
    if (turnSeat === 0 && !aiTakeover) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      const botHand = hands[turnSeat];
      if (!botHand || botHand.length === 0) return;

      const botContext = {
        playedHistory,
        discardedCards,
        bidderSeat,
        currentBid,
        scoreTeamA,
        scoreTeamB,
        trickIndex,
      };

      let chosen: Card;
      if (shouldUseServerBot) {
        try {
          const res = await requestServerBotPlayCard({
            hand: botHand,
            trick,
            trumpSuit,
            seat: turnSeat,
            jokerMode: effectiveJoker,
            context: botContext,
          });
          chosen = res.card;
        } catch {
          setOfflineFallback(true);
          showTapHint('اتصال سرور قطع شد — ربات آفلاین بازی را ادامه می‌دهد');
          chosen = chooseAiCard(botHand, trick, trumpSuit, turnSeat, effectiveJoker, botContext);
        }
      } else {
        chosen = chooseAiCard(botHand, trick, trumpSuit, turnSeat, effectiveJoker, botContext);
      }

      if (!cancelled) {
        playCardFromSeat(turnSeat, chosen);
      }
    }, 580);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, phase, turnSeat, resolvingTrick, aiTakeover, trick, hands, trumpSuit, shouldUseServerBot]);

  // Turn countdown timer + smart AI auto-action on timeout
  useEffect(() => {
    if (isLive || resolvingTrick) return;
    if (phase !== 'BIDDING' && phase !== 'KITTY_DISCARD' && phase !== 'PLAYING') return;
    timeoutHandledRef.current = null;
    const interval = setInterval(() => {
      setTurnSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [isLive, phase, turnSeat, resolvingTrick, trickIndex, currentBid, passedSeats.length]);

  useEffect(() => {
    if (isLive || resolvingTrick || turnSeconds > 0) return;
    if (phase !== 'BIDDING' && phase !== 'KITTY_DISCARD' && phase !== 'PLAYING') return;
    if (turnSeat !== 0 && phase !== 'KITTY_DISCARD') return;

    const turnKey = `${roundNumber}_${phase}_${trickIndex}_${turnSeat}_${currentBid}_${passedSeats.length}`;
    if (timeoutHandledRef.current === turnKey) return;
    timeoutHandledRef.current = turnKey;

    if (phase === 'BIDDING' && turnSeat === 0) {
      const minRequired = Math.max(100, currentBid + 5);
      const decision = evaluateHandStrength(hands[0], effectiveJoker, {
        seat: 0,
        bidderSeat,
        passedSeats,
        currentBid,
      });
      if (decision.shouldBidOverPartner && currentBid < maxPoints && decision.maxBid >= minRequired) {
        const newBid = Math.min(maxPoints, minRequired);
        setCurrentBid(newBid);
        setBidderSeat(0);
        setSeatBids((prev) => ({ ...prev, 0: toFa(newBid) }));
        showBubble(0, `زمان تمام شد — پیشنهاد ${toFa(newBid)}`);
        advanceBidding(passedSeats, 0, newBid, 0);
      } else {
        const nextPassed = [...passedSeats, 0];
        setPassedSeats(nextPassed);
        setSeatBids((prev) => ({ ...prev, 0: 'پاس' }));
        showBubble(0, 'زمان تمام شد — پاس');
        advanceBidding(nextPassed, bidderSeat, currentBid, 0);
      }
      return;
    }

    if (phase === 'KITTY_DISCARD') {
      const merged = sortHand([...hands[0], ...kitty]);
      const { discards, kept } = chooseBotKittyDiscards(merged, effectiveJoker);
      const dPts = discards.reduce((sum, c) => sum + c.points, 0) + 5;
      setHands((prev) => [kept, prev[1], prev[2], prev[3]]);
      setKitty([]);
      setDiscardedCards(discards);
      setDiscardedPoints(dPts);
      setPickedHandCardId(null);
      setPickedKittyCardId(null);
      setTricksTeamA(1);
      setTricksTeamB(0);
      setPhase('PLAYING');
      setTurnSeat(0);
      setTurnSeconds(TURN_SECONDS_PLAY);
      showBubble(0, 'زمان تمام شد — زمین توسط ربات ثبت شد');
      return;
    }

    if (phase === 'PLAYING' && turnSeat === 0 && hands[0].length > 0) {
      const chosen = chooseAiCard(hands[0], trick, trumpSuit, 0, effectiveJoker, {
        playedHistory,
        discardedCards,
        bidderSeat,
        currentBid,
        scoreTeamA,
        scoreTeamB,
        trickIndex,
      });
      showBubble(0, 'زمان تمام شد — برگ خودکار');
      playCardFromSeat(0, chosen);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnSeconds, phase, turnSeat, resolvingTrick]);

  // HAND_OVER 30-second countdown & bot ready ticks
  useEffect(() => {
    if (isLive || phase !== 'HAND_OVER' || handSummary?.matchFinished) return;
    setHandOverSeconds(HAND_OVER_TIMEOUT_SECONDS);
    setNextReadySeats([false, false, false, false]);
    const t1 = setTimeout(() => setNextReadySeats((p) => [p[0], true, p[2], p[3]]), 1200);
    const t2 = setTimeout(() => setNextReadySeats((p) => [p[0], p[1], true, p[3]]), 2300);
    const t3 = setTimeout(() => setNextReadySeats((p) => [p[0], p[1], p[2], true]), 3400);
    const interval = setInterval(() => {
      setHandOverSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearInterval(interval);
    };
  }, [isLive, phase, handSummary?.matchFinished]);

  useEffect(() => {
    if (isLive || phase !== 'HAND_OVER' || handSummary?.matchFinished) return;
    if (handOverSeconds <= 0 || nextReadySeats.every(Boolean)) {
      const t = setTimeout(() => startNewHand(false), 450);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, phase, handOverSeconds, nextReadySeats, handSummary?.matchFinished]);

  // Unified selectors (Live vs Practice)
  const activeTrump = isLive ? liveMatch?.trumpSuit || null : trumpSuit;
  const activeBid = isLive ? liveMatch?.currentBid || 0 : currentBid < 100 ? 0 : currentBid;
  const blueTotal = isLive
    ? (liveMatch?.myCumulative ?? 0) + (liveMatch?.myScore ?? 0)
    : cumulativeA + scoreTeamA;
  const redTotal = isLive
    ? (liveMatch?.oppCumulative ?? 0) + (liveMatch?.oppScore ?? 0)
    : cumulativeB + scoreTeamB;
  const rawMyHand = isLive ? liveMatch?.myHand || [] : hands[0];
  const myHand = useMemo(
    () => (activeTrump ? sortHand(rawMyHand, activeTrump) : rawMyHand),
    [rawMyHand, activeTrump]
  );
  const currentTrick = isLive ? liveMatch?.trickCards || [] : trick;
  const currentLeadSuit = getTrickLeadSuit(currentTrick, activeTrump);
  const legalIds = new Set(getLegalCards(myHand, currentLeadSuit, activeTrump).map((c) => c.id));
  const myTurn = isLive
    ? liveMatch?.phase === 'PLAYING' && liveMatch.turnSeat === 0
    : phase === 'PLAYING' && turnSeat === 0 && !aiTakeover && !resolvingTrick;
  const isMyLiveDiscard = Boolean(isLive && liveMatch?.phase === 'KITTY_DISCARD' && liveMatch.bidderSeat === 0);
  const isMyPracticeDiscard = !isLive && phase === 'KITTY_DISCARD';
  const neededDiscards = isLive ? liveMatch?.kittySize ?? kittySize : 0;

  const smartBid = useMemo(
    () => Math.max(100, evaluateHandStrength(myHand, effectiveJoker).maxBid),
    [myHand, effectiveJoker]
  );

  const showPracticeBid = !isLive && phase === 'BIDDING' && turnSeat === 0 && !aiTakeover;
  const showLiveBid = Boolean(isLive && liveMatch?.phase === 'BIDDING' && liveMatch.turnSeat === 0);
  const minValidBid = isLive ? Math.max(100, (liveMatch?.currentBid || 95) + 5) : Math.max(100, currentBid + 5);
  const canBidMore = isLive
    ? (liveMatch?.currentBid || 95) < maxPoints
    : currentBid < maxPoints;
  const effectiveBid = Math.max(minValidBid, Math.min(maxPoints, isLive ? liveBidDraft : userBidInput));

  const handleLiveCardPress = async (card: Card) => {
    if (!roomId || !liveMatch || submittingAction) return;
    if (isMyLiveDiscard) {
      setSelectedDiscardIds((prev) => {
        if (prev.includes(card.id)) return prev.filter((id) => id !== card.id);
        if (prev.length >= neededDiscards) return prev;
        return [...prev, card.id];
      });
      return;
    }
    if (!myTurn) return;
    if (!legalIds.has(card.id)) {
      setLiveError(activeTrump === null ? 'برگ اول نباید جوکر باشد.' : 'باید خال سر دست را بازی کنید.');
      return;
    }
    setLiveError(null);
    setSubmittingAction(true);
    try {
      const res = await playLiveMatchCard(roomId, card.id);
      setLiveMatch(res.match);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'حرکت مجاز نیست.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleLiveBid = async (payload: { action: 'BID' | 'PASS' | 'SHELEM'; amount?: number }) => {
    if (!roomId || submittingAction) return;
    setLiveError(null);
    setSubmittingAction(true);
    try {
      const res = await bidLiveMatch(roomId, payload);
      setLiveMatch(res.match);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'ثبت پیشنهاد ناموفق بود.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleChatSend = async (customText?: string) => {
    const clean = (customText ?? chatDraft).trim();
    if (!clean) return;
    if (!customText) setChatDraft('');
    showBubble(0, clean);
    if (isLive && roomId) {
      try {
        const res = await sendLiveMatchChat(roomId, clean);
        setLiveMatch(res.match);
      } catch {
        setLiveError('ارسال پیام به میز ناموفق بود.');
      }
    }
  };

  const inspectSeat = (seatIdx: number) => {
    if (!onInspectPlayer) return;
    if (seatIdx === 0) {
      onInspectPlayer({
        id: user.userId,
        displayName: user.displayName,
        handle: user.handle,
        avatarUrl: user.avatarUrl || '/assets/av-me.jpg',
        level: user.level,
        isVip: user.isVip,
        gamesPlayed: user.gamesPlayed,
        wins: user.wins,
        shelemCount: user.shelemCount,
        bio: user.bio,
      });
    } else if (isLive && liveMatch?.seats?.[seatIdx]) {
      const s = liveMatch.seats[seatIdx];
      onInspectPlayer({
        id: s.userId || `seat_${seatIdx}`,
        displayName: s.name,
        handle: s.handle || `@seat_${seatIdx}`,
        avatarUrl: s.avatarUrl || SEAT_META[seatIdx].avatar,
        level: 0,
        isVip: false,
      });
    } else {
      const meta = SEAT_META[seatIdx];
      onInspectPlayer({
        id: `bot_${seatIdx}`,
        displayName: meta.name,
        handle: `@bot_seat_${seatIdx}`,
        avatarUrl: meta.avatar,
        level: 0,
        isVip: false,
        bio: 'بازیکن خودکار در بازی تمرینی.',
      });
    }
  };

  const trickCardW = Math.round(W * 0.144);
  const trickCardH = Math.round(W * 0.209);
  const handCardW = W * 0.180;
  const handCardH = W * 0.261;

  const activeTurnSeat = isLive ? liveMatch?.turnSeat ?? -1 : turnSeat;
  const activeBidderSeat = isLive ? liveMatch?.bidderSeat ?? -1 : bidderSeat ?? -1;
  const activeClockSec = isLive ? liveMatch?.turnSecondsLeft ?? 0 : turnSeconds;
  const trumpIsRed = activeTrump === 'hearts' || activeTrump === 'diamonds';
  const isMatchEnded =
    (!isLive && phase === 'HAND_OVER' && Boolean(handSummary?.matchFinished)) ||
    Boolean(isLive && (liveMatch?.phase === 'MATCH_OVER' || liveMatch?.phase === 'FINISHED'));
  const isHandEnded =
    (!isLive && phase === 'HAND_OVER') || Boolean(isLive && liveMatch?.phase === 'HAND_OVER');

  // Exact web .tslot diamond coordinates
  const getTrickSlotStyle = (seat: number, isAceDraw = false): Record<string, unknown> => {
    const cx =
      seat === 3
        ? isAceDraw
          ? W * 0.32
          : W * 0.39
        : seat === 1
        ? isAceDraw
          ? W * 0.68
          : W * 0.61
        : W * 0.5;
    const cy =
      seat === 0
        ? isAceDraw
          ? H * 0.57
          : H * 0.54
        : seat === 2
        ? isAceDraw
          ? H * 0.345
          : H * 0.41
        : seat === 3
        ? H * 0.475
        : H * 0.48;
    return {
      left: Math.round(cx - trickCardW / 2),
      top: Math.round(cy - trickCardH / 2),
    };
  };

  // Exact web 4-corner auto-centered bottom-left pivot fan math (.hand + .slot)
  const fanTotal = myHand.length;
  const fanCardWFrac = 0.180;
  const fanCardHFrac = 0.261;
  const maxSpan = fanTotal > 14 ? 122 : 110;
  const fanStep = fanTotal > 1 ? Math.min(13, maxSpan / (fanTotal - 1)) : 0;
  const fanSpan = fanStep * Math.max(0, fanTotal - 1);
  const centerBias = fanTotal > 1 ? -Math.min(3, fanSpan * 0.03) : 0;
  const minAngle = -fanSpan / 2 + centerBias;
  const bottomSpreadMax = fanTotal > 14 ? 0.26 : 0.24;
  const bottomStep = fanTotal > 1 ? Math.min(0.022, bottomSpreadMax / (fanTotal - 1)) : 0;

  let leftMost = Infinity;
  let rightMost = -Infinity;
  const fanLayout = myHand.map((_, i) => {
    const angle = minAngle + i * fanStep;
    const rad = (angle * Math.PI) / 180;
    const offsetX = fanTotal > 1 ? (i - (fanTotal - 1) / 2) * bottomStep : 0;
    const normT = fanTotal > 1 ? i / (fanTotal - 1) - 0.5 : 0;
    const offsetY = fanTotal > 1 ? (0.25 - normT * normT) * 0.08 : 0.014;
    const xTl = offsetX + fanCardHFrac * Math.sin(rad);
    const xBr = offsetX + fanCardWFrac * Math.cos(rad);
    const xTr = xBr + fanCardHFrac * Math.sin(rad);
    leftMost = Math.min(leftMost, offsetX, xTl, xBr, xTr);
    rightMost = Math.max(rightMost, offsetX, xTl, xBr, xTr);
    return { angle, offsetX, offsetY };
  });
  const centerPivotX = fanTotal > 0 ? 0.5 - (leftMost + rightMost) / 2 : 0.5;
  const basePivotY = 0.104;

  const isAceDrawPhase = !isLive && phase === 'ACE_DRAW';
  const showKittyFaceDown =
    !isLive &&
    (phase === 'DEALING' || phase === 'BIDDING') &&
    (phase === 'BIDDING' ? kitty.length : kittyDealtCount) > 0;

  return (
    <View style={styles.outerRoot}>
      <ImageBackground
        source={{ uri: uiAsset('/ui-t/t-ground.jpg'), cache: 'force-cache' }}
        style={[styles.stage, { width: W, height: H }]}
        resizeMode="stretch"
      >
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: themeTint }}
        />

        <Animated.View
          style={{
            width: W,
            height: H,
            position: 'relative',
            transform: [{ translateX: boardShakeX }, { translateY: boardShakeY }],
          }}
        >
          {/* ---------------- TOP-LEFT CONTROLS: Back, Gear, جدول بازی ---------------- */}
          <TouchableOpacity
            onPress={() => setExitConfirmOpen(true)}
            style={[
              styles.absBtn,
              { left: W * 0.037, top: W * 0.0527, width: W * 0.0833, height: W * 0.0833, zIndex: 60 },
            ]}
            accessibilityLabel="خروج از میز"
          >
            <Image source={{ uri: uiAsset('/ui-miz/mz-ic-back.png'), cache: 'force-cache' }} style={styles.full} resizeMode="contain" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setDrawerOpen(true)}
            style={[
              styles.absBtn,
              { left: W * 0.1435, top: W * 0.0471, width: W * 0.0833, height: W * 0.0833, zIndex: 60 },
            ]}
            accessibilityLabel="تنظیمات و منوی میز"
          >
            <Image source={{ uri: uiAsset('/ui-miz/mz-ic-gear.png'), cache: 'force-cache' }} style={styles.full} resizeMode="contain" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setScoreModalOpen(true)}
            style={[
              styles.tblPillBtn,
              {
                left: W * 0.0386,
                top: W * 0.1777,
                width: W * 0.188,
                height: W * 0.072,
                zIndex: 60,
              },
            ]}
            accessibilityLabel="جدول بازی"
          >
            <Text style={[styles.tblPillTxt, { fontSize: Math.max(8.5, W * 0.023) }]}>▦ جدول بازی</Text>
          </TouchableOpacity>

          {/* ---------------- TURN CLOCK CIRCLE (.clock) ---------------- */}
          <View
            pointerEvents="none"
            style={[
              styles.clockCircle,
              {
                left: W * 0.244,
                top: W * 0.153,
                width: W * 0.062,
                height: W * 0.062,
                borderRadius: W * 0.031,
                borderColor: activeClockSec <= 5 ? '#f87171' : 'rgba(212,175,55,0.72)',
              },
            ]}
          >
            <Text
              style={[
                styles.clockTxt,
                {
                  fontSize: Math.max(8.5, W * 0.026),
                  color: activeClockSec <= 5 ? '#fecaca' : '#fff6e5',
                },
              ]}
            >
              {toFa(activeClockSec)}
            </Text>
          </View>

          {/* ---------------- CENTER SCOREBOARD HUD (mz-card.png) ---------------- */}
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setScoreModalOpen(true)}
            style={{
              position: 'absolute',
              zIndex: 30,
              left: W * 0.2577,
              top: W * 0.0226,
              width: W * 0.4846,
              height: W * 0.4846 * (140 / 314),
            }}
          >
            <ImageBackground
              source={{ uri: uiAsset('/ui-miz/mz-card.png'), cache: 'force-cache' }}
              style={styles.full}
              resizeMode="stretch"
            >
              <View style={styles.sbTitleWrap}>
                <Text style={[styles.sbTitleTxt, { fontSize: Math.max(8.5, W * 0.0255) }]} numberOfLines={1}>
                  {isLive
                    ? liveMatch?.title || 'میز زنده شاه شلم'
                    : practiceMode === 'online' && !offlineFallback
                    ? effectiveJoker
                      ? 'تمرین آنلاین · با جوکر'
                      : 'تمرین آنلاین · کلاسیک'
                    : effectiveJoker
                    ? 'تمرین آفلاین · با جوکر'
                    : 'تمرین آفلاین · کلاسیک'}
                </Text>
              </View>

              <View style={styles.sbHokmWrap}>
                <Text style={[styles.sbHokmTxt, { fontSize: Math.max(8, W * 0.0235) }]} numberOfLines={1}>
                  {activeBidderSeat >= 0
                    ? `تعهد ${toFa(activeBid)} · هدف ${toFa(targetScore)}`
                    : `تعهد — · هدف ${toFa(targetScore)}`}
                </Text>
              </View>

              <View style={styles.sbRow}>
                <View style={styles.sbCell}>
                  <Text style={[styles.sbCap, { fontSize: Math.max(6.8, W * 0.0175) }]}>تیم ما (کل)</Text>
                  <Text style={[styles.sbNum, { fontSize: Math.max(9.5, W * 0.025), color: '#7ef3cf' }]}>
                    {toFa(blueTotal)}
                  </Text>
                </View>
                <View style={styles.sbCell} />
                <View style={styles.sbCell}>
                  <Text style={[styles.sbCap, { fontSize: Math.max(6.8, W * 0.0175) }]}>تیم حریف (کل)</Text>
                  <Text style={[styles.sbNum, { fontSize: Math.max(9.5, W * 0.025), color: '#fecdd3' }]}>
                    {toFa(redTotal)}
                  </Text>
                </View>
              </View>

              <View pointerEvents="none" style={styles.sbTrumpWrap}>
                <Text
                  style={[
                    styles.sbTrumpTxt,
                    {
                      fontSize: Math.max(18, W * 0.082),
                      lineHeight: Math.round(Math.max(18, W * 0.082) * 1.05),
                    },
                    !activeTrump && { color: '#a8bdae', opacity: 0.78 },
                    activeTrump && trumpIsRed && { color: '#ff8873' },
                  ]}
                >
                  {activeTrump ? SUIT_SYMBOLS[activeTrump] : '؟'}
                </Text>
              </View>
            </ImageBackground>
          </TouchableOpacity>

          {/* ---------------- TOP-RIGHT WALLET CHIPS ---------------- */}
          <TouchableOpacity
            onPress={onOpenWallet}
            activeOpacity={0.88}
            style={{
              position: 'absolute',
              zIndex: 35,
              left: W * 0.7515,
              top: W * 0.0507,
              width: W * 0.2405,
              gap: W * 0.044,
            }}
          >
            <ImageBackground
              source={{ uri: uiAsset('/ui-miz/mz-chip-teal.png'), cache: 'force-cache' }}
              style={{ width: '100%', height: W * 0.2405 * (43 / 152), justifyContent: 'center' }}
              resizeMode="stretch"
            >
              <Text style={[styles.walletChipTxt, { color: '#e2f1e6', fontSize: Math.max(7.8, W * 0.022) }]} numberOfLines={1}>
                {formatUsdt(user.usdt)} ₮
              </Text>
            </ImageBackground>
            <ImageBackground
              source={{ uri: uiAsset('/ui-miz/mz-chip-gold.png'), cache: 'force-cache' }}
              style={{ width: '100%', height: W * 0.2405 * (43 / 152), justifyContent: 'center' }}
              resizeMode="stretch"
            >
              <Text style={[styles.walletChipTxt, { color: '#eadfb4', fontSize: Math.max(8, W * 0.0235) }]} numberOfLines={1}>
                {formatCoins(user.coins)}
              </Text>
            </ImageBackground>
          </TouchableOpacity>

          {liveError || tapHint ? (
            <View style={[styles.errBannerWrap, { top: W * 0.25 }]}>
              <Text style={styles.errBannerTxt}>{liveError || tapHint}</Text>
            </View>
          ) : null}

          {/* ---------------- OPPONENT PARABOLIC CARD-BACK FANS ---------------- */}
          <OpponentCardFan count={isLive ? liveMatch?.handCounts?.[2] ?? 0 : hands[2].length} cardBack={cardBack} side="top" W={W} />
          <OpponentCardFan count={isLive ? liveMatch?.handCounts?.[3] ?? 0 : hands[3].length} cardBack={cardBack} side="left" W={W} />
          <OpponentCardFan count={isLive ? liveMatch?.handCounts?.[1] ?? 0 : hands[1].length} cardBack={cardBack} side="right" W={W} />

          {/* ---------------- 3 OPPONENT / PARTNER SEATS (EXACT WEB POSITIONS) ---------------- */}
          <View style={{ position: 'absolute', zIndex: 25, left: W * 0.3553, top: W * 0.22 }}>
            <SeatFrame
              seatIdx={2}
              name={isLive ? liveMatch?.seats?.[2]?.name || 'یار' : 'یار شما'}
              level={2}
              avatarUri={getAbsoluteAssetUri(isLive ? liveMatch?.seats?.[2]?.avatarUrl : '/assets/av-2.jpg')}
              tricksCount={isLive ? liveMatch?.myTricks ?? 0 : tricksTeamA}
              isTurn={activeTurnSeat === 2 && phase !== 'HAND_OVER'}
              isHakem={activeBidderSeat === 2}
              isDealer={!isLive && dealerSeat === 2 && (phase === 'DEALING' || phase === 'BIDDING')}
              bidTag={!isLive && phase === 'BIDDING' ? seatBids[2] : undefined}
              bubble={seatBubbles[2]}
              W={W}
              onPress={() => inspectSeat(2)}
              stream={isLive && liveMatch?.seats?.[2]?.userId ? remotePeerByUserId.get(liveMatch.seats[2].userId)?.stream : undefined}
              camOn={isLive && liveMatch?.seats?.[2]?.userId ? remotePeerByUserId.get(liveMatch.seats[2].userId)?.camOn : false}
            />
          </View>

          <View style={{ position: 'absolute', zIndex: 25, left: W * 0.002, top: W * 0.65 }}>
            <SeatFrame
              seatIdx={3}
              name={isLive ? liveMatch?.seats?.[3]?.name || 'حریف ۲' : 'حریف ۲'}
              level={3}
              avatarUri={getAbsoluteAssetUri(isLive ? liveMatch?.seats?.[3]?.avatarUrl : '/assets/av-3.jpg')}
              isTurn={activeTurnSeat === 3 && phase !== 'HAND_OVER'}
              isHakem={activeBidderSeat === 3}
              isDealer={!isLive && dealerSeat === 3 && (phase === 'DEALING' || phase === 'BIDDING')}
              bidTag={!isLive && phase === 'BIDDING' ? seatBids[3] : undefined}
              bubble={seatBubbles[3]}
              W={W}
              onPress={() => inspectSeat(3)}
              stream={isLive && liveMatch?.seats?.[3]?.userId ? remotePeerByUserId.get(liveMatch.seats[3].userId)?.stream : undefined}
              camOn={isLive && liveMatch?.seats?.[3]?.userId ? remotePeerByUserId.get(liveMatch.seats[3].userId)?.camOn : false}
            />
          </View>

          <View style={{ position: 'absolute', zIndex: 25, right: W * 0.002, top: W * 0.65 }}>
            <SeatFrame
              seatIdx={1}
              name={isLive ? liveMatch?.seats?.[1]?.name || 'حریف ۱' : 'حریف ۱'}
              level={4}
              avatarUri={getAbsoluteAssetUri(isLive ? liveMatch?.seats?.[1]?.avatarUrl : '/assets/av-1.jpg')}
              tricksCount={isLive ? liveMatch?.oppTricks ?? 0 : tricksTeamB}
              isTurn={activeTurnSeat === 1 && phase !== 'HAND_OVER'}
              isHakem={activeBidderSeat === 1}
              isDealer={!isLive && dealerSeat === 1 && (phase === 'DEALING' || phase === 'BIDDING')}
              bidTag={!isLive && phase === 'BIDDING' ? seatBids[1] : undefined}
              bubble={seatBubbles[1]}
              W={W}
              onPress={() => inspectSeat(1)}
              stream={isLive && liveMatch?.seats?.[1]?.userId ? remotePeerByUserId.get(liveMatch.seats[1].userId)?.stream : undefined}
              camOn={isLive && liveMatch?.seats?.[1]?.userId ? remotePeerByUserId.get(liveMatch.seats[1].userId)?.camOn : false}
            />
          </View>

          {/* ---------------- FACE-DOWN KITTY (DEALING & BIDDING) ---------------- */}
          {showKittyFaceDown ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                zIndex: 28,
                top: W * 1.16,
                left: 0,
                right: 0,
                flexDirection: 'row',
                justifyContent: 'center',
                gap: kitty.length === 6 ? -W * 0.012 : W * 0.012,
              }}
            >
              {kitty.slice(0, phase === 'BIDDING' ? kitty.length : kittyDealtCount).map((c) => (
                <View
                  key={c.id}
                  style={{
                    width: kitty.length === 6 ? W * 0.082 : W * 0.088,
                    height: kitty.length === 6 ? W * 0.12 : W * 0.128,
                    borderRadius: W * 0.011,
                    borderWidth: 1,
                    borderColor: 'rgba(255,250,236,0.9)',
                    backgroundColor: '#fffdf6',
                    overflow: 'hidden',
                  }}
                >
                  <Image source={{ uri: getCardBackUri(cardBack), cache: 'force-cache' }} style={styles.full} resizeMode="cover" />
                </View>
              ))}
            </View>
          ) : null}

          {/* ---------------- KITTY SWAP PROMPT + SEPARATED FACE-UP FELT CARDS ---------------- */}
          {isMyPracticeDiscard ? (
            <>
              <View
                style={[
                  styles.kittyPromptCard,
                  {
                    top: W * 0.62,
                    left: W * 0.08,
                    width: W * 0.84,
                  },
                ]}
              >
                <Text style={[styles.kittySwapTitle, { fontSize: Math.max(10.5, W * 0.028) }]}>
                  حاکم شدید ({toFa(currentBid)}) · تعویض یکی‌یکی با {toFa(kittySize)} برگ زمین
                </Text>
                <Text style={[styles.kittySwapSub, { fontSize: Math.max(9, W * 0.023) }]}>
                  {pickedHandCardId
                    ? 'حالا روی یکی از برگ‌های زمین بین دو حریف بزنید تا تعویض شود.'
                    : pickedKittyCardId
                    ? 'حالا روی یکی از برگ‌های دست خود بزنید تا با آن تعویض شود.'
                    : `یک برگ از دست و یک برگ از زمین را یکی‌یکی جابه‌جا کنید (${toFa(swapCount)} تعویض)`}
                </Text>
                <TouchableOpacity onPress={confirmKittySwapDone} style={styles.kittyDoneBtn}>
                  <Text style={styles.kittyDoneBtnTxt}>✓ تمام (ثبت زمین و شروع بازی)</Text>
                </TouchableOpacity>
              </View>

              <View
                style={{
                  position: 'absolute',
                  zIndex: 42,
                  top: W * 1.12,
                  left: 0,
                  right: 0,
                  flexDirection: 'row',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: kitty.length === 6 ? W * 0.006 : W * 0.012,
                }}
              >
                {kitty.map((card) => {
                  const isPicked = pickedKittyCardId === card.id;
                  const kw = Math.round(kitty.length === 6 ? W * 0.090 : W * 0.102);
                  const kh = Math.round(kitty.length === 6 ? W * 0.130 : W * 0.148);
                  return (
                    <View
                      key={card.id}
                      style={{
                        transform: [{ translateY: isPicked ? -10 : 0 }, { scale: isPicked ? 1.06 : 1 }],
                      }}
                    >
                      <CardView
                        card={card}
                        cardBack={cardBack}
                        width={kw}
                        height={kh}
                        selected={isPicked}
                        onPress={() => handleTapKittyInSwap(card.id)}
                      />
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}

          {/* ---------------- DRAG DROPZONE TARGET ---------------- */}
          {!isMyPracticeDiscard && phase === 'PLAYING' && turnSeat === 0 && !aiTakeover ? (
            <View
              pointerEvents="none"
              style={[
                styles.dropZoneAbs,
                {
                  left: W * 0.13,
                  top: H * 0.485 - W * 0.29,
                  width: W * 0.74,
                  height: W * 0.58,
                  opacity: dragActive ? 1 : 0.22,
                },
                dragHot && styles.dropZoneHot,
              ]}
            />
          ) : null}

          {/* ---------------- DEALING DECK STACK & FLYING SPRITES ---------------- */}
          <DealingDeckOverlay
            cardBack={cardBack}
            visible={!isLive && (phase === 'ACE_DRAW' || phase === 'DEALING')}
            W={W}
            flyingPulse={flyingPulse}
            targetSeat={flyingTarget}
          />

          {/* ---------------- CENTER TRICK PILE / ACE DRAW ---------------- */}
          {!isMyPracticeDiscard ? (
            <View
              pointerEvents="none"
              style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 26 }}
            >
              {isAceDrawPhase
                ? aceDraws.map((d) => (
                    <AnimatedTrickCard
                      key={`${d.seat}_${d.card.id}`}
                      card={d.card}
                      seat={d.seat}
                      cardBack={cardBack}
                      width={trickCardW}
                      height={trickCardH}
                      impact={d.isAce ? 'trump' : 'normal'}
                      sweepingToSeat={null}
                      slotStyle={getTrickSlotStyle(d.seat, true)}
                      badge={aceWinnerSeat === d.seat && d.isAce ? 'تک · نفر اول' : undefined}
                    />
                  ))
                : currentTrick.map((t) => (
                    <AnimatedTrickCard
                      key={`${t.seat}_${t.card.id}`}
                      card={t.card}
                      seat={t.seat}
                      cardBack={cardBack}
                      width={trickCardW}
                      height={trickCardH}
                      impact={trickImpacts[t.card.id] || 'normal'}
                      sweepingToSeat={sweepingWinner}
                      slotStyle={getTrickSlotStyle(t.seat, false)}
                    />
                  ))}
            </View>
          ) : null}

          {/* ---------------- TURN BADGE (.sitbadge) ---------------- */}
          {myTurn && !isMyPracticeDiscard && !isMyLiveDiscard ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                zIndex: 44,
                left: W * 0.645,
                bottom: W * 0.56,
                width: W * 0.1984,
                height: W * 0.082,
              }}
            >
              <Image
                source={{ uri: uiAsset('/ui-t/t-gold-label.png'), cache: 'force-cache' }}
                style={styles.full}
                resizeMode="contain"
              />
            </View>
          ) : null}

          {/* ---------------- LIVE SERVER DISCARD BAR (ONLY MULTIPLAYER) ---------------- */}
          {isMyLiveDiscard ? (
            <View style={[styles.discardBar, { bottom: W * 0.43, left: 10, right: 10 }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {BASE_SUITS.map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[styles.suitChip, chosenLiveTrump === s && styles.suitChipActive]}
                    onPress={() => setChosenLiveTrump(s)}
                  >
                    <Text style={styles.suitText}>
                      {SUIT_SYMBOLS[s]} {SUIT_NAMES_FA[s]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity
                style={[styles.confirmBtn, (selectedDiscardIds.length !== neededDiscards || submittingAction) && styles.disabled]}
                disabled={selectedDiscardIds.length !== neededDiscards || submittingAction}
                onPress={async () => {
                  if (!roomId) return;
                  setLiveError(null);
                  setSubmittingAction(true);
                  try {
                    const res = await discardLiveMatch(roomId, {
                      cardIds: selectedDiscardIds,
                      trumpSuit: chosenLiveTrump,
                    });
                    setSelectedDiscardIds([]);
                    setLiveMatch(res.match);
                  } catch (err) {
                    setLiveError(err instanceof Error ? err.message : 'انتخاب برگ‌ها تکمیل نیست.');
                  } finally {
                    setSubmittingAction(false);
                  }
                }}
              >
                <Text style={styles.confirmText}>
                  تایید حکم و زمین ({toFa(selectedDiscardIds.length)}/{toFa(neededDiscards)})
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* ---------------- PLAYER SEAT (.myavatar BOTTOM-CENTER) ---------------- */}
          <View style={{ position: 'absolute', zIndex: 30, left: W * 0.3553, bottom: W * 0.422 }}>
            <SeatFrame
              seatIdx={0}
              name={user.displayName}
              level={user.level}
              avatarUri={getAbsoluteAssetUri(user.avatarUrl || '/assets/av-me.jpg')}
              isTurn={myTurn || isMyLiveDiscard || isMyPracticeDiscard || showPracticeBid || showLiveBid}
              isHakem={activeBidderSeat === 0}
              isDealer={!isLive && dealerSeat === 0 && (phase === 'DEALING' || phase === 'BIDDING')}
              bubble={seatBubbles[0]}
              W={W}
              onPress={() => inspectSeat(0)}
              stream={localDisplayStream}
              camOn={camOn}
            />
          </View>

          {/* ---------------- ARCHED FANNED PLAYER HAND (.hand + .slot) ---------------- */}
          <View
            pointerEvents="box-none"
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: dragActive ? 46 : 34 }}
          >
            {myHand.map((card, i) => {
              const item = fanLayout[i];
              const cardLeft = (centerPivotX + item.offsetX) * W;
              const cardBottom = (basePivotY + item.offsetY) * W;
              const isSelected = isMyPracticeDiscard
                ? pickedHandCardId === card.id
                : selectedDiscardIds.includes(card.id);
              const playable = isMyPracticeDiscard || isMyLiveDiscard || (myTurn && legalIds.has(card.id));
              const canDragPlay = !isMyPracticeDiscard && !isMyLiveDiscard && myTurn && legalIds.has(card.id);
              const isIllegalDim =
                !isMyPracticeDiscard && !isMyLiveDiscard && phase === 'PLAYING' && myTurn && !playable;

              return (
                <HandCardSlot
                  key={card.id}
                  card={card}
                  cardBack={cardBack}
                  width={handCardW}
                  height={handCardH}
                  left={cardLeft}
                  bottom={cardBottom}
                  angle={item.angle}
                  zIndex={isSelected ? 75 : i + 1}
                  selected={isSelected}
                  disabled={isIllegalDim}
                  canDragPlay={canDragPlay}
                  onDragState={(active, hot) => {
                    setDragActive(active);
                    setDragHot(hot);
                  }}
                  onTapWithoutDrag={() => showTapHint('برای بازی کردن، برگ را به وسط میز بکشید')}
                  onDragReleasePlay={() => {
                    if (isLive) void handleLiveCardPress(card);
                    else playCardFromSeat(0, card);
                  }}
                  onPress={() => {
                    if (isMyPracticeDiscard) handleTapHandInSwap(card.id);
                    else if (isLive) void handleLiveCardPress(card);
                    else playCardFromSeat(0, card);
                  }}
                />
              );
            })}
          </View>

          {/* ---------------- BOTTOM mz-bar.png TRAY (EXACT WEB HIT ZONES) ---------------- */}
          <View
            style={{
              position: 'absolute',
              zIndex: 50,
              left: 0,
              right: 0,
              bottom: 0,
              height: W * 0.1265,
            }}
          >
            <ImageBackground
              source={{ uri: uiAsset('/ui-miz/mz-bar.png'), cache: 'force-cache' }}
              style={styles.full}
              resizeMode="stretch"
            >
              <TextInput
                value={chatDraft}
                onChangeText={setChatDraft}
                placeholder="پیام به میز..."
                placeholderTextColor="#8ba79b"
                style={[styles.ctInput, { fontSize: Math.max(10.5, W * 0.025) }]}
                textAlign="right"
                onSubmitEditing={() => void handleChatSend()}
              />

              <TouchableOpacity
                onPress={async () => {
                  const next = !micOn;
                  setMicOn(next);
                  showBubble(0, next ? 'میکروفون روشن شد 🎤' : 'میکروفون خاموش شد');
                  if (next) {
                    await requestMedia({ wantAudio: true, wantVideo: camOn });
                  }
                }}
                style={[styles.ctBtn, { left: '59.877%' }]}
                accessibilityLabel="میکروفون"
              >
                {!micOn ? <View style={styles.ctSlash} /> : null}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={async () => {
                  const next = !camOn;
                  setCamOn(next);
                  showBubble(0, next ? 'دوربین روشن شد 📷' : 'دوربین خاموش شد');
                  if (next) {
                    await requestMedia({ wantVideo: true, wantAudio: micOn });
                  }
                }}
                style={[styles.ctBtn, { left: '69.599%' }]}
                accessibilityLabel="دوربین"
              >
                {!camOn ? <View style={styles.ctSlash} /> : null}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setGiftOpen(false);
                  setEmoteOpen((v) => !v);
                }}
                style={[styles.ctBtn, { left: '79.321%' }]}
                accessibilityLabel="جملات سریع"
              />

              <TouchableOpacity
                onPress={() => {
                  setEmoteOpen(false);
                  setGiftOpen((v) => !v);
                }}
                style={[styles.ctBtn, { left: '89.043%' }]}
                accessibilityLabel="ارسال هدیه"
              />
            </ImageBackground>
          </View>

          {/* ---------------- TRANSPARENT FLOATING #bidModal (NO TRUMP SELECTOR!) ---------------- */}
          {showPracticeBid || showLiveBid ? (
            <View
              pointerEvents="box-none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: W * 0.775,
                alignItems: 'center',
                zIndex: 80,
              }}
            >
              <View style={[styles.bidCard, { width: W * 0.90 }]}>
                <View style={styles.bidMeta}>
                  <Text style={[styles.bidMetaTxt, { fontSize: Math.max(9.5, W * 0.025) }]}>
                    سقف: <Text style={styles.bidMetaGold}>{toFa(maxPoints)}</Text> · پیشنهاد:{' '}
                    <Text style={styles.bidMetaGold}>{toFa(smartBid)}</Text>
                  </Text>
                  <Text style={[styles.bidMetaTxt, { fontSize: Math.max(9.5, W * 0.025) }]}>
                    آخرین:{' '}
                    <Text style={styles.bidMetaGold}>{activeBid < 100 ? '۱۰۰' : toFa(activeBid)}</Text>
                  </Text>
                </View>

                <View style={styles.bidStepper}>
                  <TouchableOpacity
                    disabled={!canBidMore}
                    onPress={() => {
                      const target = Math.max(minValidBid, Math.min(maxPoints, smartBid));
                      if (isLive) setLiveBidDraft(target);
                      else setUserBidInput(target);
                    }}
                    style={[styles.bidSideBtn, { height: W * 0.094 }]}
                  >
                    <Text style={[styles.bidSideBtnTxt, { fontSize: Math.max(9, W * 0.022) }]}>✨ هوشمند</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={!canBidMore || effectiveBid <= minValidBid}
                    onPress={() => {
                      const next = Math.max(minValidBid, effectiveBid - 5);
                      if (isLive) setLiveBidDraft(next);
                      else setUserBidInput(next);
                    }}
                    style={[
                      styles.bidCircleBtn,
                      styles.bidMinus,
                      { width: W * 0.094, height: W * 0.094, borderRadius: W * 0.047 },
                      (!canBidMore || effectiveBid <= minValidBid) && styles.disabledCtrl,
                    ]}
                  >
                    <Text style={styles.bidCircleMinusTxt}>−</Text>
                  </TouchableOpacity>

                  <View style={[styles.bidValBox, { height: W * 0.106 }]}>
                    <Text style={[styles.bidValNum, { fontSize: Math.max(19, W * 0.06) }]}>
                      {canBidMore ? toFa(effectiveBid) : toFa(maxPoints)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    disabled={!canBidMore || effectiveBid >= maxPoints}
                    onPress={() => {
                      const next = Math.min(maxPoints, effectiveBid + 5);
                      if (isLive) setLiveBidDraft(next);
                      else setUserBidInput(next);
                    }}
                    style={[
                      styles.bidCircleBtn,
                      styles.bidPlus,
                      { width: W * 0.094, height: W * 0.094, borderRadius: W * 0.047 },
                      (!canBidMore || effectiveBid >= maxPoints) && styles.disabledCtrl,
                    ]}
                  >
                    <Text style={styles.bidCirclePlusTxt}>+</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={!canBidMore}
                    onPress={() => {
                      if (isLive) setLiveBidDraft(maxPoints);
                      else setUserBidInput(maxPoints);
                    }}
                    style={[
                      styles.bidSideBtn,
                      { height: W * 0.094 },
                      effectiveBid === maxPoints && styles.bidSideBtnOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.bidSideBtnTxt,
                        { fontSize: Math.max(9, W * 0.022) },
                        effectiveBid === maxPoints && { color: '#211404' },
                      ]}
                    >
                      👑 شلم {toFa(maxPoints)}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.bidActionsRow}>
                  <TouchableOpacity
                    disabled={submittingAction || !canBidMore}
                    onPress={() => {
                      if (isLive) {
                        if (effectiveBid >= maxPoints) void handleLiveBid({ action: 'SHELEM' });
                        else void handleLiveBid({ action: 'BID', amount: effectiveBid });
                      } else {
                        setCurrentBid(effectiveBid);
                        setBidderSeat(0);
                        setSeatBids((prev) => ({ ...prev, 0: toFa(effectiveBid) }));
                        showBubble(0, toFa(effectiveBid));
                        advanceBidding(passedSeats, 0, effectiveBid, 0);
                      }
                    }}
                    style={[styles.bidActBtn, styles.bidActOk, { height: W * 0.106 }, !canBidMore && styles.disabledCtrl]}
                  >
                    <Text style={[styles.bidActOkTxt, { fontSize: Math.max(12, W * 0.034) }]}>
                      ✓ تایید {toFa(effectiveBid)}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={submittingAction}
                    onPress={() => {
                      if (isLive) void handleLiveBid({ action: 'PASS' });
                      else {
                        const nextPassed = [...passedSeats, 0];
                        setPassedSeats(nextPassed);
                        setSeatBids((prev) => ({ ...prev, 0: 'پاس' }));
                        showBubble(0, 'پاس');
                        advanceBidding(nextPassed, bidderSeat, currentBid, 0);
                      }
                    }}
                    style={[styles.bidActBtn, styles.bidActPass, { height: W * 0.106 }]}
                  >
                    <Text style={[styles.bidActPassTxt, { fontSize: Math.max(12, W * 0.034) }]}>✕ پاس</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ) : null}

          {/* ---------------- FLYING GIFT OVERLAY ---------------- */}
          {flyingGift ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.flyGift,
                {
                  opacity: giftAnim.interpolate({ inputRange: [0, 0.15, 0.85, 1], outputRange: [0, 1, 1, 0] }),
                  transform: [
                    { translateY: giftAnim.interpolate({ inputRange: [0, 1], outputRange: [90, -140] }) },
                    { scale: giftAnim.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.6, 1.35, 1.05] }) },
                  ],
                },
              ]}
            >
              <Text style={{ fontSize: 44 }}>{flyingGift.icon}</Text>
              <View style={styles.flyGiftLabelPill}>
                <Text style={styles.flyGiftLabel}>{flyingGift.label}</Text>
              </View>
            </Animated.View>
          ) : null}
        </Animated.View>

      {/* Side Table Drawer (Settings, Scores, Rules, AI, Cheat Report, Exit) */}
      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setDrawerOpen(false)} style={styles.drawerBackdrop}>
          <View style={styles.drawerPanel}>
            <Text style={styles.sheetHead}>منوی میز بازی</Text>
            <TouchableOpacity
              onPress={() => {
                setDrawerOpen(false);
                setScoreModalOpen(true);
              }}
              style={styles.drawerItem}
            >
              <Text style={styles.drawerItemTxt}>📊 جدول امتیاز دورها</Text>
            </TouchableOpacity>
            {!isLive ? (
              <TouchableOpacity
                onPress={() => {
                  setAiTakeover((v) => !v);
                  setDrawerOpen(false);
                  showBubble(0, !aiTakeover ? 'دستیار هوشمند فعال شد' : 'کنترل دست نزد شماست');
                }}
                style={styles.drawerItem}
              >
                <Text style={styles.drawerItemTxt}>
                  {aiTakeover ? '🤖 خاموش کردن بازی خودکار' : '🤖 فعال‌سازی بازی خودکار'}
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => {
                setDrawerOpen(false);
                onOpenSettings();
              }}
              style={styles.drawerItem}
            >
              <Text style={styles.drawerItemTxt}>⚙️ تنظیمات میز و پشت ورق</Text>
            </TouchableOpacity>
            {onOpenRules ? (
              <TouchableOpacity
                onPress={() => {
                  setDrawerOpen(false);
                  onOpenRules();
                }}
                style={styles.drawerItem}
              >
                <Text style={styles.drawerItemTxt}>📜 قوانین رسمی شلم</Text>
              </TouchableOpacity>
            ) : null}
            {onOpenCheatReport ? (
              <TouchableOpacity
                onPress={() => {
                  setDrawerOpen(false);
                  onOpenCheatReport(isLive ? liveMatch?.title || 'میز زنده' : 'میز تمرینی');
                }}
                style={styles.drawerItem}
              >
                <Text style={[styles.drawerItemTxt, { color: '#fca5a5' }]}>🚩 گزارش تخلف</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              onPress={() => {
                setDrawerOpen(false);
                setExitConfirmOpen(true);
              }}
              style={[styles.drawerItem, { borderColor: 'rgba(248,113,113,0.45)' }]}
            >
              <Text style={[styles.drawerItemTxt, { color: '#fca5a5' }]}>↩ خروج از میز</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Round-by-Round Table Score Modal */}
      <Modal visible={scoreModalOpen} transparent animationType="fade" onRequestClose={() => setScoreModalOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setScoreModalOpen(false)} style={styles.modalBackdrop}>
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>کارنامه امتیاز دورها</Text>
            <Text style={styles.resultSub}>
              تجمعی: آبی {toFa(blueTotal)} — قرمز {toFa(redTotal)}
            </Text>
            {roundHistory.length === 0 ? (
              <Text style={styles.resultDelta}>هنوز دستی تکمیل نشده است.</Text>
            ) : (
              <ScrollView style={{ maxHeight: 220, width: '100%' }}>
                {roundHistory.map((r) => (
                  <View key={r.round} style={styles.histRow}>
                    <Text style={styles.histPts}>
                      آبی {toFa(r.deltaA)} | قرمز {toFa(r.deltaB)}
                    </Text>
                    <Text style={styles.histMeta}>
                      دور {toFa(r.round)} ({r.bidderName} · {toFa(r.contractBid)}) {r.wasShelem ? '👑' : ''}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity onPress={() => setScoreModalOpen(false)} style={styles.confirmBtn}>
              <Text style={styles.confirmText}>بستن</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Quick Emotes & Voice Presets Bottom Sheet */}
      <Modal visible={emoteOpen} transparent animationType="fade" onRequestClose={() => setEmoteOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setEmoteOpen(false)} style={styles.sheetBackdrop}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetHead}>پیام سریع و ویس آماده</Text>
            <View style={styles.sheetGrid}>
              {QUICK_EMOTES.map((msg) => (
                <TouchableOpacity
                  key={msg}
                  onPress={() => {
                    void handleChatSend(msg);
                    setEmoteOpen(false);
                  }}
                  style={styles.sheetChip}
                >
                  <Text style={styles.sheetChipTxt}>{msg}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.sheetSub}>ویس‌های کوتاه آماده:</Text>
            <View style={styles.sheetGrid}>
              {VOICE_PRESETS.map((v) => (
                <TouchableOpacity
                  key={v}
                  onPress={() => {
                    void handleChatSend(v);
                    setEmoteOpen(false);
                  }}
                  style={[styles.sheetChip, styles.sheetChipTeal]}
                >
                  <Text style={styles.sheetChipTxt}>{v}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Quick Gifts Bottom Sheet */}
      <Modal visible={giftOpen} transparent animationType="fade" onRequestClose={() => setGiftOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setGiftOpen(false)} style={styles.sheetBackdrop}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetHead}>ارسال هدیه سر میز</Text>
            <View style={styles.sheetGrid}>
              {QUICK_GIFTS.map((g) => (
                <TouchableOpacity key={g.label} onPress={() => triggerGift(g.icon, g.label)} style={styles.sheetChip}>
                  <Text style={styles.sheetChipTxt}>
                    {g.icon} {g.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* HAND_OVER / MATCH_END Modal (with 30s countdown + ready checkmarks + replay trigger) */}
      <Modal visible={isHandEnded || isMatchEnded} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>
              {isMatchEnded
                ? isLive
                  ? liveMatch?.winnerIsMe
                    ? 'پیروزی شما!'
                    : 'پایان مسابقه'
                  : handSummary?.overallWon
                  ? 'پیروزی در مسابقه!'
                  : 'پایان مسابقه'
                : handSummary?.wasShelem
                ? '👑 شلم کامل!'
                : 'پایان دست'}
            </Text>
            <Text style={styles.resultSub}>
              تجمعی: آبی {toFa(blueTotal)} — قرمز {toFa(redTotal)}
            </Text>
            {!isLive && handSummary ? (
              <Text style={styles.resultDelta}>
                این دست: آبی {toFa(handSummary.deltaA)} | قرمز {toFa(handSummary.deltaB)}
              </Text>
            ) : isLive && liveMatch?.lastHandSummary ? (
              <Text style={styles.resultDelta}>
                دست اخیر: آبی {toFa(liveMatch.lastHandSummary.myDelta)} | قرمز {toFa(liveMatch.lastHandSummary.oppDelta)}
              </Text>
            ) : null}

            {!isLive && !isMatchEnded ? (
              <>
                <View style={styles.readyRow}>
                  {SEAT_META.map((s) => (
                    <View key={s.seat} style={[styles.readyDot, nextReadySeats[s.seat] && styles.readyDotOn]}>
                      <Text style={styles.readyDotTxt}>
                        {nextReadySeats[s.seat] ? '✓' : '·'} {s.seat === 0 ? 'شما' : s.name}
                      </Text>
                    </View>
                  ))}
                </View>
                <Text style={styles.resultDelta}>شروع خودکار تا {toFa(handOverSeconds)} ثانیه دیگر</Text>
              </>
            ) : null}

            {!isLive && onOpenReplay && moveLogs.length > 0 ? (
              <TouchableOpacity
                style={styles.replayBtn}
                onPress={() =>
                  onOpenReplay({
                    title: `دور ${toFa(roundNumber)}`,
                    trumpSuit: activeTrump || undefined,
                    contractBid: currentBid,
                    moves: moveLogs,
                  })
                }
              >
                <Text style={styles.replayBtnTxt}>🎬 بازپخش دست‌به‌دست</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.confirmBtn}
              disabled={submittingAction}
              onPress={async () => {
                if (isLive && roomId) {
                  if (isMatchEnded) onExit();
                  else {
                    setSubmittingAction(true);
                    try {
                      const res = await nextHandLiveMatch(roomId);
                      setLiveMatch(res.match);
                    } catch (err) {
                      setLiveError(err instanceof Error ? err.message : 'خطا در رفتن به دست بعد.');
                    } finally {
                      setSubmittingAction(false);
                    }
                  }
                } else if (isMatchEnded) {
                  onExit();
                } else {
                  startNewHand(false);
                }
              }}
            >
              <Text style={styles.confirmText}>
                {isMatchEnded ? 'بازگشت به لابی' : 'برو دست بعد'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Exit Table Confirmation Modal */}
      <Modal visible={exitConfirmOpen} transparent animationType="fade" onRequestClose={() => setExitConfirmOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>خروج از میز بازی؟</Text>
            <Text style={styles.resultDelta}>
              {isLive
                ? 'در صورت خروج از میز زنده، نوبت شما تا بازگشت توسط سیستم مدیریت می‌شود.'
                : 'آیا مطمئن هستید که می‌خواهید بازی تمرینی را ترک کنید؟'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <TouchableOpacity
                style={[styles.suitChip, { flex: 1, alignItems: 'center', paddingVertical: 10 }]}
                onPress={() => setExitConfirmOpen(false)}
              >
                <Text style={styles.suitText}>ادامه بازی</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, { flex: 1 }]}
                onPress={() => {
                  setExitConfirmOpen(false);
                  onExit();
                }}
              >
                <Text style={styles.confirmText}>خروج</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  outerRoot: { flex: 1, backgroundColor: '#000a14', alignItems: 'center', justifyContent: 'center' },
  stage: { position: 'relative', overflow: 'hidden', backgroundColor: '#042219' },
  full: { width: '100%', height: '100%' },
  absBtn: { position: 'absolute' },
  tblPillBtn: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.72)',
    backgroundColor: 'rgba(12, 52, 38, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.55,
    shadowRadius: 8,
  },
  tblPillTxt: { color: '#f6e4aa', fontWeight: '800' },
  clockCircle: {
    position: 'absolute',
    zIndex: 45,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 32, 26, 0.95)',
    borderWidth: 2,
  },
  clockTxt: { fontWeight: '800' },

  // Exact mz-card.png HUD layout
  sbTitleWrap: {
    position: 'absolute',
    left: '5%',
    right: '5%',
    top: '2.5%',
    height: '18%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sbTitleTxt: {
    color: '#f5e9cb',
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  sbHokmWrap: {
    position: 'absolute',
    left: '5%',
    right: '5%',
    top: '27%',
    height: '17%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sbHokmTxt: { color: '#ffeab9', fontWeight: '700' },
  sbRow: {
    position: 'absolute',
    left: '3%',
    right: '3%',
    top: '52%',
    height: '32%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sbCell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sbCap: { color: '#cfe0c5', fontWeight: '700' },
  sbNum: { fontWeight: '800', lineHeight: 16 },
  sbTrumpWrap: {
    position: 'absolute',
    left: '42.1%',
    top: '54.2%',
    width: '16.7%',
    height: '36.8%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sbTrumpTxt: {
    color: '#f6ecc9',
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  walletChipTxt: {
    paddingLeft: '28%',
    paddingRight: '37%',
    textAlign: 'center',
    fontWeight: '800',
  },
  errBannerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 70,
    backgroundColor: 'rgba(80,24,26,0.95)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#f87171',
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  errBannerTxt: { color: '#ffb4ad', textAlign: 'center', fontSize: 10.5, fontWeight: '800' },

  // Seat elements matching web sf-silver / sf-gold
  seatBubble: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(18, 62, 44, 0.96)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.68)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    zIndex: 65,
    maxWidth: 150,
  },
  seatBubbleText: { color: '#f3e9cd', fontWeight: '700', textAlign: 'center' },
  dealerBadge: {
    position: 'absolute',
    top: -10,
    alignSelf: 'center',
    backgroundColor: '#d9a430',
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#fff0bd',
    paddingHorizontal: 7,
    paddingVertical: 2,
    zIndex: 12,
  },
  dealerBadgeTxt: { color: '#241504', fontWeight: '800' },
  livePill: {
    position: 'absolute',
    zIndex: 11,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  livePillTxt: { fontWeight: '800' },
  hwPill: {
    position: 'absolute',
    zIndex: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.48)',
    backgroundColor: '#12432b',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  hwPillTxt: { color: '#f1e4c4', fontWeight: '800' },

  seatNameCapsule: {
    position: 'absolute',
    zIndex: 8,
    borderWidth: 1.5,
    justifyContent: 'center',
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
  },
  seatLevelCoin: {
    position: 'absolute',
    zIndex: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },

  // Kitty swap & dropzone
  kittyPromptCard: {
    position: 'absolute',
    zIndex: 44,
    backgroundColor: 'rgba(5, 24, 19, 0.9)',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(243,210,116,0.68)',
    padding: 10,
    gap: 6,
    alignItems: 'center',
  },
  kittySwapTitle: { color: '#f5d87d', fontWeight: '900', textAlign: 'center' },
  kittySwapSub: { color: '#d9c79b', textAlign: 'center' },
  kittyDoneBtn: {
    width: '100%',
    backgroundColor: '#167963',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#86efac',
  },
  kittyDoneBtnTxt: { color: '#ffffff', fontSize: 11.5, fontWeight: '900' },
  dropZoneAbs: {
    position: 'absolute',
    zIndex: 24,
    borderRadius: 18,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(45, 212, 191, 0.65)',
    backgroundColor: 'rgba(45, 212, 191, 0.1)',
  },
  dropZoneHot: {
    borderColor: '#f5d87d',
    backgroundColor: 'rgba(245, 216, 125, 0.2)',
  },
  aceWinBadge: {
    position: 'absolute',
    bottom: -10,
    alignSelf: 'center',
    backgroundColor: '#e5b543',
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#fff7d6',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  aceWinBadgeTxt: { color: '#241302', fontSize: 8.5, fontWeight: '900' },
  dealOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 28,
  },
  deckCard: {
    position: 'absolute',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,248,220,0.88)',
  },

  // Bottom mz-bar.png tray
  ctInput: {
    position: 'absolute',
    left: '4.63%',
    width: '53.79%',
    top: '16%',
    height: '68%',
    paddingHorizontal: 10,
    color: '#eae4d0',
  },
  ctBtn: {
    position: 'absolute',
    top: '19.5%',
    height: '61%',
    width: '7.562%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctSlash: {
    position: 'absolute',
    left: '0%',
    right: '0%',
    top: '48%',
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#ff5b4a',
    transform: [{ rotate: '-45deg' }],
  },

  // Transparent #bidModal matching web index.css (Gold Pass + Emerald Confirm!)
  bidCard: {
    borderRadius: 18,
    padding: 12,
    backgroundColor: 'rgba(4, 18, 15, 0.6)',
    borderWidth: 1.5,
    borderColor: 'rgba(243, 210, 116, 0.58)',
    gap: 10,
  },
  bidMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(3, 14, 12, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(233, 196, 137, 0.28)',
  },
  bidMetaTxt: { color: '#e4d8ba', fontWeight: '700' },
  bidMetaGold: { color: '#f7d97e', fontWeight: '800' },
  bidStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  bidSideBtn: {
    paddingHorizontal: 9,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(243, 210, 116, 0.52)',
    backgroundColor: 'rgba(4, 19, 16, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bidSideBtnOn: { backgroundColor: 'rgba(243, 210, 116, 0.94)', borderColor: '#fff0bd' },
  bidSideBtnTxt: { color: '#f5e2ac', fontWeight: '800' },
  bidCircleBtn: {
    borderWidth: 1.5,
    borderColor: 'rgba(255, 240, 189, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bidMinus: { backgroundColor: 'rgba(243, 198, 79, 0.92)' },
  bidPlus: { backgroundColor: 'rgba(40, 179, 127, 0.94)' },
  bidCircleMinusTxt: { color: '#291803', fontSize: 20, fontWeight: '900', lineHeight: 22 },
  bidCirclePlusTxt: { color: '#ffffff', fontSize: 20, fontWeight: '900', lineHeight: 22 },
  bidValBox: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: 'rgba(3, 14, 12, 0.74)',
    borderWidth: 1.5,
    borderColor: 'rgba(243, 210, 116, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bidValNum: { color: '#ffe28a', fontWeight: '900' },
  bidActionsRow: { flexDirection: 'row', gap: 9 },
  bidActBtn: {
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  bidActOk: {
    flex: 1.3,
    backgroundColor: 'rgba(20, 138, 98, 0.94)',
    borderColor: '#9df7d8',
  },
  bidActOkTxt: { color: '#ffffff', fontWeight: '800' },
  bidActPass: {
    flex: 1,
    backgroundColor: 'rgba(224, 165, 47, 0.94)',
    borderColor: '#fde9a9',
  },
  bidActPassTxt: { color: '#261603', fontWeight: '800' },

  // Gift / Drawer / Sheets / Modals
  flyGift: { position: 'absolute', top: '44%', alignSelf: 'center', alignItems: 'center', zIndex: 80 },
  flyGiftLabelPill: {
    marginTop: 4,
    backgroundColor: 'rgba(6, 28, 22, 0.92)',
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#f5d87d',
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  flyGiftLabel: { color: '#ffe6ac', fontSize: 11, fontWeight: '900' },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
    paddingTop: 64,
    paddingLeft: 10,
  },
  drawerPanel: {
    width: 240,
    backgroundColor: 'rgba(6, 28, 22, 0.97)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#d4af37',
    padding: 12,
    gap: 8,
  },
  drawerItem: {
    backgroundColor: '#0c3329',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  drawerItemTxt: { color: '#fff6e5', fontSize: 12.5, fontWeight: '800', textAlign: 'right' },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
    padding: 12,
    paddingBottom: 56,
  },
  sheetCard: {
    borderRadius: 18,
    backgroundColor: 'rgba(6, 28, 22, 0.96)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.55)',
    padding: 14,
    gap: 10,
  },
  sheetHead: { color: '#f5d87d', fontSize: 14, fontWeight: '900', textAlign: 'right' },
  sheetSub: { color: '#7ef3cf', fontSize: 11, fontWeight: '800', textAlign: 'right' },
  sheetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'flex-end' },
  sheetChip: {
    borderRadius: 10,
    backgroundColor: '#0c3329',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  sheetChipTeal: { borderColor: 'rgba(45, 212, 191, 0.5)', backgroundColor: '#0c333c' },
  sheetChipTxt: { color: '#fff6e5', fontSize: 11.5, fontWeight: '800' },
  discardBar: {
    position: 'absolute',
    zIndex: 75,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#f5d87d',
    backgroundColor: 'rgba(7,31,32,0.94)',
    gap: 6,
  },
  suitChip: {
    backgroundColor: '#0c3329',
    borderWidth: 1.5,
    borderColor: '#d2b47c',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  suitChipActive: { backgroundColor: '#e2b85c', borderColor: '#fff0d2' },
  suitText: { color: '#fff6e5', fontSize: 11.5, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.74)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  resultCard: {
    width: '92%',
    maxWidth: 356,
    backgroundColor: '#07241d',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#d2b47c',
    padding: 18,
    gap: 10,
    alignItems: 'center',
  },
  resultTitle: { color: '#f5d87d', fontSize: 19, fontWeight: '900' },
  resultSub: { color: '#fff6e5', fontSize: 13.5, fontWeight: '800' },
  resultDelta: { color: '#d6cbb3', fontSize: 11.5, textAlign: 'center' },
  histRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  histMeta: { color: '#f5eedc', fontSize: 11, fontWeight: '800' },
  histPts: { color: '#2dd4bf', fontSize: 11, fontWeight: '800' },
  readyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  readyDot: {
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#0c2d25',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  readyDotOn: { backgroundColor: '#145340', borderColor: '#6ee7b7' },
  readyDotTxt: { color: '#fff6e5', fontSize: 9.5, fontWeight: '800' },
  replayBtn: {
    width: '100%',
    backgroundColor: '#0d5b54',
    borderRadius: 11,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2dd4bf',
  },
  replayBtnTxt: { color: '#e6fffa', fontSize: 12, fontWeight: '900' },
  confirmBtn: {
    width: '100%',
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2',
  },
  confirmText: { color: '#2b1803', fontSize: 13, fontWeight: '900' },
  disabled: { opacity: 0.45 },
  disabledCtrl: { opacity: 0.36 },
});
