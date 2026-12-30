import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { uiAsset } from '../data/tables';
import { ShelemNative } from '../native/ShelemNative';
import { useI18n } from '../i18n';
import { toFa } from '../theme';
import { TwoPieceHeaderFrame } from '../components/TwoPieceHeaderFrame';
import { JokerJumpMiniGame } from '../components/BootSyncScreen';
import { FLAPPY_BEST_SCORE_KEY, FlappyTjokerMiniGame } from '../components/FlappyTjokerMiniGame';
import { CardSpeedDuelGame } from '../components/CardSpeedDuelGame';
import { PinWheelDuelGame } from '../components/PinWheelDuelGame';
import { BackgammonDuelGame } from '../components/BackgammonDuelGame';
import type { PublicPlayerInspectPayload } from '../components/ExtraModals';
import type { FriendItem, UserAccount } from '../types';

const JUMP_BEST_SCORE_KEY = 'shelem_joker_jump_best';

type MiniCategory = 'solo' | 'duo';
type ActiveMiniGameId = 'jump' | 'flappy' | 'duel' | 'pinwheel' | 'backgammon' | null;

interface MiniGamesScreenProps {
  user: UserAccount;
  friends?: FriendItem[];
  initialDuelCode?: string | null;
  initialDuelRoomId?: string | null;
  initialPinCode?: string | null;
  initialPinRoomId?: string | null;
  initialBgCode?: string | null;
  initialBgRoomId?: string | null;
  onDuelLinkConsumed?: () => void;
  onPinLinkConsumed?: () => void;
  onBgLinkConsumed?: () => void;
  onInspectPlayer?: (player: PublicPlayerInspectPayload) => void;
  onRequestAuth?: () => void;
  onOpenWallet: () => void;
  onOpenSettings?: () => void;
  onBack: () => void;
}

function PlayerCountTabIcon({ duo, active, size }: { duo: boolean; active: boolean; size: number }) {
  const fill = active ? '#fffdf3' : '#e6d8b5';
  const stroke = 'rgba(18, 12, 4, 0.72)';
  if (Platform.OS !== 'web') {
    return (
      <Text style={{ fontSize: size * 0.8, opacity: active ? 1 : 0.72 }}>
        {duo ? '👥' : '👤'}
      </Text>
    );
  }
  if (!duo) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        style={{
          opacity: active ? 1 : 0.72,
          filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.55))',
        }}
      >
        <circle cx="12" cy="7.5" r="4.1" fill={fill} stroke={stroke} strokeWidth="1.2" />
        <path
          d="M4.5 20.5c0-3.9 3.35-6.6 7.5-6.6s7.5 2.7 7.5 6.6a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width={Math.round(size * 1.18)}
      height={size}
      viewBox="0 0 28 24"
      fill="none"
      style={{
        opacity: active ? 1 : 0.72,
        filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.55))',
      }}
    >
      <circle cx="19" cy="8.2" r="3.2" fill={fill} fillOpacity="0.88" stroke={stroke} strokeWidth="1.1" />
      <path
        d="M13.8 20.2c0-3.1 2.3-5.3 5.2-5.3 2.9 0 5.2 2.2 5.2 5.3a.9.9 0 0 1-.9.9h-8.6a.9.9 0 0 1-.9-.9z"
        fill={fill}
        fillOpacity="0.88"
        stroke={stroke}
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="7.5" r="3.8" fill={fill} stroke={stroke} strokeWidth="1.2" />
      <path
        d="M3.4 20.5c0-3.65 2.95-6.3 6.6-6.3s6.6 2.65 6.6 6.3a1 1 0 0 1-1 1H4.4a1 1 0 0 1-1-1z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Mini Games Hub styled to match TablesScreen pixel-for-pixel:
 * - TwoPieceHeaderFrame (back, gear, title, coin/Tjoker balance chips)
 * - s-ground.webp fixed royal backdrop
 * - s-tog-blank.webp top toggle with 1-player ("یک‌نفره" Left) & 2-player ("دونفره" Right, default)
 */
export function MiniGamesScreen({
  user,
  friends = [],
  initialDuelCode = null,
  initialDuelRoomId = null,
  initialPinCode = null,
  initialPinRoomId = null,
  initialBgCode = null,
  initialBgRoomId = null,
  onDuelLinkConsumed,
  onPinLinkConsumed,
  onBgLinkConsumed,
  onInspectPlayer,
  onRequestAuth,
  onOpenWallet,
  onOpenSettings,
  onBack,
}: MiniGamesScreenProps) {
  const { t, formatDigits } = useI18n();
  const win = useWindowDimensions();
  const [boxWidth, setBoxWidth] = useState(0);
  const rawW = boxWidth > 40 ? boxWidth : win.width > 40 ? win.width : 390;
  const W = Math.min(rawW, 460);

  const [category, setCategory] = useState<MiniCategory>('duo');
  const [activeGame, setActiveGame] = useState<ActiveMiniGameId>(
    initialBgCode || initialBgRoomId
      ? 'backgammon'
      : initialPinCode || initialPinRoomId
      ? 'pinwheel'
      : initialDuelCode || initialDuelRoomId
      ? 'duel'
      : null
  );
  const [duelCode, setDuelCode] = useState<string | null>(initialDuelCode);
  const [duelRoomId, setDuelRoomId] = useState<string | null>(initialDuelRoomId);
  const [pinCode, setPinCode] = useState<string | null>(initialPinCode);
  const [pinRoomId, setPinRoomId] = useState<string | null>(initialPinRoomId);
  const [bgCode, setBgCode] = useState<string | null>(initialBgCode);
  const [bgRoomId, setBgRoomId] = useState<string | null>(initialBgRoomId);
  const [jumpBest, setJumpBest] = useState(0);
  const [flappyBest, setFlappyBest] = useState(0);

  useEffect(() => {
    if (initialDuelCode || initialDuelRoomId) {
      setCategory('duo');
      setDuelCode(initialDuelCode || null);
      setDuelRoomId(initialDuelRoomId || null);
      setActiveGame('duel');
      onDuelLinkConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDuelCode, initialDuelRoomId]);

  useEffect(() => {
    if (initialPinCode || initialPinRoomId) {
      setCategory('duo');
      setPinCode(initialPinCode || null);
      setPinRoomId(initialPinRoomId || null);
      setActiveGame('pinwheel');
      onPinLinkConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPinCode, initialPinRoomId]);

  useEffect(() => {
    if (initialBgCode || initialBgRoomId) {
      setCategory('duo');
      setBgCode(initialBgCode || null);
      setBgRoomId(initialBgRoomId || null);
      setActiveGame('backgammon');
      onBgLinkConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBgCode, initialBgRoomId]);

  const refreshRecords = useCallback(() => {
    void ShelemNative.getPref(JUMP_BEST_SCORE_KEY).then((val) => {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) setJumpBest(Math.floor(n));
    }).catch(() => {});
    void ShelemNative.getPref(FLAPPY_BEST_SCORE_KEY).then((val) => {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) setFlappyBest(Math.floor(n));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    refreshRecords();
  }, [refreshRecords]);

  // Exact geometry constants matching TablesScreen.tsx
  const hdrH = W * 0.175;
  const hdrBtnSize = W * 0.086;
  const walletW = W * 0.355;
  const chipH = walletW * (43 / 222);
  const controlsH = W * 0.23;
  const togLeft = W * 0.12434;
  const togTop = W * 0.072;
  const togW = W * 0.75529;
  const togH = W * 0.10185;
  const rowW = W * 0.88;
  const groundH = W * (1800 / 756);

  const soloGames = [
    {
      id: 'jump' as const,
      title: t('kmg_jump_title'),
      desc: t('kmg_jump_desc'),
      icon: uiAsset('/brand/tjoker-player.webp'),
      iconRatio: 512 / 488,
      best: jumpBest,
      badge: t('kmg_badge_solo'),
      accent: 'emerald' as const,
      isNew: false,
    },
    {
      id: 'flappy' as const,
      title: t('kmg_flappy_title'),
      desc: t('kmg_flappy_desc'),
      icon: uiAsset('/brand/tjoker-flappy.webp'),
      iconRatio: 512 / 512,
      best: flappyBest,
      badge: t('kmg_badge_solo'),
      accent: 'gold' as const,
      isNew: true,
    },
  ];

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const nextW = e.nativeEvent.layout.width;
        if (nextW > 40 && Math.abs(nextW - boxWidth) > 0.5) setBoxWidth(nextW);
      }}
    >
      {/* Header matching TablesScreen (TwoPieceHeaderFrame) */}
      <View style={styles.hdrOuter}>
        <TwoPieceHeaderFrame width={W} height={hdrH} zIndex={12}>
          <View
            style={[
              styles.hdrLeft,
              {
                position: 'absolute',
                left: W * 0.03,
                top: (hdrH - hdrBtnSize) / 2,
                gap: W * 0.02,
              },
            ]}
          >
            <TouchableOpacity
              onPress={onBack}
              activeOpacity={0.85}
              style={{ width: hdrBtnSize, height: hdrBtnSize }}
              accessibilityLabel={t('k1tcjp8k')}
            >
              <Image
                source={{ uri: uiAsset('/ui-miz/mz-ic-back.webp'), cache: 'force-cache' }}
                style={styles.full}
                resizeMode="contain"
              />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onOpenSettings?.()}
              activeOpacity={0.85}
              style={{ width: hdrBtnSize, height: hdrBtnSize }}
              accessibilityLabel={t('k16elgzz')}
            >
              <Image
                source={{ uri: uiAsset('/ui-miz/mz-ic-gear.webp'), cache: 'force-cache' }}
                style={styles.full}
                resizeMode="contain"
              />
            </TouchableOpacity>
          </View>

          <View
            pointerEvents="none"
            style={[
              styles.hdrTitleWrap,
              {
                position: 'absolute',
                left: W * 0.34,
                right: user.isGuest ? W * 0.06 : W * 0.39,
                top: 0,
                height: hdrH,
              },
            ]}
          >
            <Text style={[styles.hdrTitle, { fontSize: W * 0.042 }]} numberOfLines={1}>
              {t('kmg_screen_title')}
            </Text>
          </View>

          {!user.isGuest ? (
            <View
              style={[
                styles.hdrWallet,
                {
                  position: 'absolute',
                  right: W * 0.03,
                  top: 0,
                  height: hdrH,
                  width: walletW,
                  gap: W * 0.011,
                },
              ]}
            >
              <TouchableOpacity
                onPress={onOpenWallet}
                activeOpacity={0.85}
                style={{ width: walletW, height: chipH }}
                accessibilityLabel={t('k1kg3rvo')}
              >
                <Image
                  source={{ uri: uiAsset('/ui-s/s-chip-gold.webp'), cache: 'force-cache' }}
                  style={styles.full}
                  resizeMode="stretch"
                />
                <View style={styles.chipTextWrap}>
                  <Text style={[styles.chipCoinText, { fontSize: W * 0.0265 }]} numberOfLines={1}>
                    {toFa(Math.round(user.coins).toLocaleString('en-US'))}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onOpenWallet}
                activeOpacity={0.85}
                style={{ width: walletW, height: chipH }}
                accessibilityLabel={t('k1kg3h2e')}
              >
                <Image
                  source={{ uri: uiAsset('/ui-s/s-chip-teal.webp'), cache: 'force-cache' }}
                  style={styles.full}
                  resizeMode="stretch"
                />
                <View style={styles.chipTextWrap}>
                  <Text style={[styles.chipUsdtText, { fontSize: W * 0.0265 }]} numberOfLines={1}>
                    {toFa(user.usdt.toFixed(2))}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          ) : null}
        </TwoPieceHeaderFrame>
      </View>

      {/* Body with exact same fixed s-ground.webp backdrop */}
      <View style={styles.rail}>
        <View style={styles.railBgClip} pointerEvents="none">
          <Image
            source={{ uri: uiAsset('/ui-s/s-ground.webp'), cache: 'force-cache' }}
            style={{
              position: 'absolute',
              left: 0,
              top: -W * 0.155,
              width: W,
              height: groundH,
            }}
            resizeMode="cover"
          />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{
            width: W,
            alignSelf: 'center',
            alignItems: 'center',
            paddingBottom: W * 0.09,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Toggle Bar: یک‌نفره (Left) / دونفره (Right, Default) over s-tog-blank.webp */}
          <View style={{ width: W, height: controlsH, position: 'relative' }}>
            <View
              style={{
                position: 'absolute',
                left: togLeft,
                top: togTop,
                width: togW,
                height: togH,
              }}
            >
              <Image
                source={{ uri: uiAsset('/ui-s/s-tog-blank.webp'), cache: 'force-cache' }}
                style={styles.full}
                resizeMode="stretch"
              />

              {/* Left Side: یک‌نفره (1-Player Icon + Label) */}
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setCategory('solo')}
                style={styles.togLeftHit}
              >
                <View style={styles.togLeftIconBox}>
                  <PlayerCountTabIcon duo={false} active={category === 'solo'} size={Math.round(togH * 0.52)} />
                </View>
                <View style={styles.togLeftLabelBox}>
                  <Text
                    style={[
                      styles.togText,
                      { fontSize: W * 0.037 },
                      category === 'solo' ? styles.togTextOn : styles.togTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    {t('kmg_tab_solo')}
                  </Text>
                </View>
                {category === 'solo' ? (
                  <View style={[styles.togUnderline, styles.togUnderlineLeft]} />
                ) : null}
              </TouchableOpacity>

              {/* Right Side: دونفره (2-Player Icon + Label, Default) */}
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setCategory('duo')}
                style={styles.togRightHit}
              >
                <View style={styles.togRightIconBox}>
                  <PlayerCountTabIcon duo active={category === 'duo'} size={Math.round(togH * 0.52)} />
                </View>
                <View style={styles.togRightLabelBox}>
                  <Text
                    style={[
                      styles.togText,
                      { fontSize: W * 0.037 },
                      category === 'duo' ? styles.togTextOn : styles.togTextOff,
                    ]}
                    numberOfLines={1}
                  >
                    {t('kmg_tab_duo')}
                  </Text>
                </View>
                {category === 'duo' ? (
                  <View style={[styles.togUnderline, styles.togUnderlineRight]} />
                ) : null}
              </TouchableOpacity>
            </View>
          </View>

          {/* Game List */}
          <View style={{ width: rowW, gap: 18, paddingTop: 8 }}>
            {category === 'solo' ? (
              <>
                {soloGames.map((game) => (
                  <TouchableOpacity
                    key={game.id}
                    activeOpacity={0.9}
                    onPress={() => setActiveGame(game.id)}
                    style={[
                      styles.gameCard,
                      game.accent === 'gold' && styles.gameCardGold,
                    ]}
                  >
                    {/* Right-side 3D pop-out icon medallion */}
                    <View
                      style={[
                        styles.iconFrame,
                        game.accent === 'gold' && styles.iconFrameGold,
                      ]}
                    >
                      <View
                        pointerEvents="none"
                        style={[
                          styles.iconBackHalo,
                          game.accent === 'gold' && styles.iconBackHaloGold,
                        ]}
                      />
                      <Image
                        source={{ uri: game.icon, cache: 'force-cache' }}
                        style={[
                          styles.popCharImg,
                          game.iconRatio >= 1
                            ? { width: 120, height: Math.round(120 / game.iconRatio) }
                            : { height: 120, width: Math.round(120 * game.iconRatio) },
                        ]}
                        resizeMode="contain"
                      />
                    </View>

                    {/* Center info */}
                    <View style={styles.cardInfo}>
                      <View style={styles.titleRow}>
                        {game.isNew ? (
                          <View style={styles.newTag}>
                            <Text style={styles.newTagTxt}>{t('kmg_badge_new')}</Text>
                          </View>
                        ) : null}
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {game.title}
                        </Text>
                      </View>
                      <Text style={styles.cardDesc} numberOfLines={2}>
                        {game.desc}
                      </Text>
                      <View style={styles.metaRow}>
                        <View style={styles.recordChip}>
                          <Text style={styles.recordChipTxt}>
                            {game.best > 0
                              ? t('kmg_best_label', { a0: formatDigits(game.best) })
                              : t('kmg_no_best')}
                          </Text>
                        </View>
                        <Text style={styles.soloBadgeTxt}>{game.badge}</Text>
                      </View>
                      <View
                        style={[
                          styles.playBtn,
                          game.accent === 'gold' && styles.playBtnGold,
                        ]}
                      >
                        <Text
                          style={[
                            styles.playBtnTxt,
                            game.accent === 'gold' && styles.playBtnTxtGold,
                          ]}
                        >
                          {t('kmg_play_btn')}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}

                <View style={styles.footerHintBox}>
                  <Text style={styles.footerHintTxt}>{t('kmg_footer_hint')}</Text>
                </View>
              </>
            ) : (
              <>
                {/* Live 2-Player Game: Card Speed Duel */}
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => {
                    setDuelCode(null);
                    setDuelRoomId(null);
                    setActiveGame('duel');
                  }}
                  style={[styles.gameCard, styles.gameCardGold]}
                >
                  <View style={[styles.iconFrame, styles.iconFrameGold]}>
                    <View pointerEvents="none" style={[styles.iconBackHalo, styles.iconBackHaloGold]} />
                    <Image
                      source={{ uri: uiAsset('/brand/tjoker-card-duel.webp'), cache: 'force-cache' }}
                      style={{ zIndex: 4, width: 88, height: 78, marginTop: -2 }}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={styles.cardInfo}>
                    <View style={styles.titleRow}>
                      <View style={styles.newTag}>
                        <Text style={styles.newTagTxt}>{t('kmg_badge_new')}</Text>
                      </View>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {t('kmg_duo_duel_title')}
                      </Text>
                    </View>
                    <Text style={styles.cardDesc} numberOfLines={2}>
                      {t('kmg_duo_duel_desc')}
                    </Text>
                    <View style={styles.metaRow}>
                      <View style={styles.recordChip}>
                        <Text style={styles.recordChipTxt}>{t('kduel_badge_live')}</Text>
                      </View>
                    </View>
                    <View style={[styles.playBtn, styles.playBtnGold]}>
                      <Text style={[styles.playBtnTxt, styles.playBtnTxtGold]}>
                        {t('kmg_play_btn')}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Live 2-Player Game: Spinning Pin Wheel Duel */}
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => {
                    setPinCode(null);
                    setPinRoomId(null);
                    setActiveGame('pinwheel');
                  }}
                  style={styles.gameCard}
                >
                  <View style={[styles.iconFrame, styles.iconFrameGold]}>
                    <View pointerEvents="none" style={[styles.iconBackHalo, styles.iconBackHaloGold]} />
                    <Image
                      source={{ uri: uiAsset('/brand/tjoker-archer.webp'), cache: 'force-cache' }}
                      style={[styles.popCharImg, { width: 112, height: 95 }]}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={styles.cardInfo}>
                    <View style={styles.titleRow}>
                      <View style={styles.newTag}>
                        <Text style={styles.newTagTxt}>{t('kmg_badge_new')}</Text>
                      </View>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {t('kmg_duo_pin_title')}
                      </Text>
                    </View>
                    <Text style={styles.cardDesc} numberOfLines={2}>
                      {t('kmg_duo_pin_desc')}
                    </Text>
                    <View style={styles.metaRow}>
                      <View style={styles.recordChip}>
                        <Text style={styles.recordChipTxt}>{t('kpin_badge_live')}</Text>
                      </View>
                    </View>
                    <View style={styles.playBtn}>
                      <Text style={styles.playBtnTxt}>{t('kmg_play_btn')}</Text>
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Live 2-Player Game: Online Backgammon (تخته نرد آنلاین) */}
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => {
                    setBgCode(null);
                    setBgRoomId(null);
                    setActiveGame('backgammon');
                  }}
                  style={[styles.gameCard, styles.gameCardGold]}
                >
                  <View style={[styles.iconFrame, styles.iconFrameGold]}>
                    <View pointerEvents="none" style={[styles.iconBackHalo, styles.iconBackHaloGold]} />
                    <Image
                      source={{ uri: uiAsset('/brand/tjoker-backgammon.webp'), cache: 'force-cache' }}
                      style={[styles.popCharImg, { width: 108, height: 84 }]}
                      resizeMode="contain"
                    />
                  </View>

                  <View style={styles.cardInfo}>
                    <View style={styles.titleRow}>
                      <View style={styles.newTag}>
                        <Text style={styles.newTagTxt}>{t('kmg_badge_new')}</Text>
                      </View>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {t('kbg_title')}
                      </Text>
                    </View>
                    <Text style={styles.cardDesc} numberOfLines={2}>
                      {t('kbg_card_desc')}
                    </Text>
                    <View style={styles.metaRow}>
                      <View style={styles.recordChip}>
                        <Text style={styles.recordChipTxt}>{t('kbg_badge_live')}</Text>
                      </View>
                    </View>
                    <View style={[styles.playBtn, styles.playBtnGold]}>
                      <Text style={[styles.playBtnTxt, styles.playBtnTxtGold]}>
                        {t('kmg_play_btn')}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </>
            )}
          </View>
        </ScrollView>
      </View>

      {/* Active Mini-Game Modal: Jump */}
      {/* Active Mini-Game Modal: Jump (Tjoker Runner) */}
      <Modal
        visible={activeGame === 'jump'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setActiveGame(null);
          refreshRecords();
        }}
      >
        <View style={styles.flappyBackdrop}>
          <View style={styles.flappyFrame}>
            <JokerJumpMiniGame
              onClose={() => {
                setActiveGame(null);
                refreshRecords();
              }}
              onBestUpdated={(best) => setJumpBest(best)}
            />
          </View>
        </View>
      </Modal>

      {/* Active Mini-Game Modal: Flappy Tjoker */}
      <Modal
        visible={activeGame === 'flappy'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setActiveGame(null);
          refreshRecords();
        }}
      >
        <View style={styles.flappyBackdrop}>
          <View style={styles.flappyFrame}>
            <FlappyTjokerMiniGame
              onClose={() => {
                setActiveGame(null);
                refreshRecords();
              }}
              onBestUpdated={(best) => setFlappyBest(best)}
            />
          </View>
        </View>
      </Modal>

      {/* Active Mini-Game Modal: Card Speed Duel (2-Player Real-Time) */}
      <Modal
        visible={activeGame === 'duel'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setActiveGame(null);
          setDuelCode(null);
          setDuelRoomId(null);
        }}
      >
        <View style={styles.flappyBackdrop}>
          <View style={styles.flappyFrame}>
            <CardSpeedDuelGame
              user={user}
              friends={friends}
              initialInviteCode={duelCode}
              initialRoomId={duelRoomId}
              onInspectPlayer={onInspectPlayer}
              onRequestAuth={() => {
                setActiveGame(null);
                onRequestAuth?.();
              }}
              onClose={() => {
                setActiveGame(null);
                setDuelCode(null);
                setDuelRoomId(null);
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Active Mini-Game Modal: Spinning Pin Wheel Duel (2-Player Turn-Based) */}
      <Modal
        visible={activeGame === 'pinwheel'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setActiveGame(null);
          setPinCode(null);
          setPinRoomId(null);
        }}
      >
        <View style={styles.flappyBackdrop}>
          <View style={styles.flappyFrame}>
            <PinWheelDuelGame
              user={user}
              friends={friends}
              initialInviteCode={pinCode}
              initialRoomId={pinRoomId}
              onInspectPlayer={onInspectPlayer}
              onRequestAuth={() => {
                setActiveGame(null);
                onRequestAuth?.();
              }}
              onClose={() => {
                setActiveGame(null);
                setPinCode(null);
                setPinRoomId(null);
              }}
            />
          </View>
        </View>
      </Modal>
      {/* Active Mini-Game Modal: Online Backgammon (2-Player Turn-Based) */}
      <Modal
        visible={activeGame === 'backgammon'}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setActiveGame(null);
          setBgCode(null);
          setBgRoomId(null);
        }}
      >
        <View style={styles.flappyBackdrop}>
          <View style={styles.backgammonFrame}>
            <BackgammonDuelGame
              user={user}
              friends={friends}
              initialInviteCode={bgCode}
              initialRoomId={bgRoomId}
              onInspectPlayer={onInspectPlayer}
              onRequestAuth={() => {
                setActiveGame(null);
                onRequestAuth?.();
              }}
              onClose={() => {
                setActiveGame(null);
                setBgCode(null);
                setBgRoomId(null);
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a1b2a',
    overflow: 'hidden',
  },
  full: {
    width: '100%',
    height: '100%',
  },
  hdrOuter: {
    width: '100%',
    alignItems: 'center',
    zIndex: 14,
  },
  hdrLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hdrTitleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrTitle: {
    fontWeight: '800',
    color: '#f8e5b0',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 5,
  },
  hdrWallet: {
    flexDirection: 'column',
    justifyContent: 'center',
  },
  chipTextWrap: {
    position: 'absolute',
    left: '19%',
    right: '21%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipCoinText: {
    fontWeight: '800',
    color: '#f5e9c2',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  chipUsdtText: {
    fontWeight: '800',
    color: '#e2f5ec',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  rail: {
    flex: 1,
    width: '100%',
    backgroundColor: '#0a1b2a',
    position: 'relative',
    overflow: 'hidden',
  },
  railBgClip: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    overflow: 'hidden',
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  togLeftHit: {
    position: 'absolute',
    left: 0,
    width: '49.5%',
    top: 0,
    bottom: 0,
  },
  togRightHit: {
    position: 'absolute',
    left: '51.5%',
    right: 0,
    top: 0,
    bottom: 0,
  },
  togLeftIconBox: {
    position: 'absolute',
    left: '14%',
    width: '24%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togLeftLabelBox: {
    position: 'absolute',
    left: '38%',
    width: '56%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togRightIconBox: {
    position: 'absolute',
    left: '7%',
    width: '24%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togRightLabelBox: {
    position: 'absolute',
    left: '31%',
    width: '60%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togText: {
    fontWeight: '800',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  togTextOn: {
    color: '#fffdf3',
  },
  togTextOff: {
    color: '#d9cfb3',
    opacity: 0.62,
  },
  togUnderline: {
    position: 'absolute',
    bottom: '12%',
    height: 3,
    borderRadius: 999,
    backgroundColor: '#fff1b8',
  },
  togUnderlineLeft: {
    left: '40%',
    right: '8%',
  },
  togUnderlineRight: {
    left: '33%',
    right: '12%',
  },
  gameCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(6, 46, 36, 0.94)',
    borderWidth: 1.8,
    borderColor: '#d4af37',
    overflow: 'visible',
  },
  gameCardGold: {
    backgroundColor: 'rgba(10, 52, 39, 0.95)',
    borderColor: '#f5d87d',
  },
  iconFrame: {
    width: 82,
    height: 82,
    borderRadius: 16,
    backgroundColor: 'rgba(3, 22, 17, 0.88)',
    borderWidth: 1.8,
    borderColor: 'rgba(212, 175, 55, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
    position: 'relative',
    shadowColor: '#f5d87d',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.65,
    shadowRadius: 11,
    elevation: 9,
  },
  iconFrameGold: {
    backgroundColor: 'rgba(20, 48, 36, 0.94)',
    borderColor: '#fde68a',
  },
  iconBackHalo: {
    position: 'absolute',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.38)',
    shadowColor: '#34d399',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
  },
  iconBackHaloGold: {
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderColor: 'rgba(253, 230, 138, 0.45)',
    shadowColor: '#fbbf24',
  },
  popCharImg: {
    zIndex: 4,
    marginTop: -12,
    marginBottom: -4,
  },
  cardInfo: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    color: '#ffe9ab',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'right',
  },
  newTag: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: '#f59e0b',
  },
  newTagTxt: {
    color: '#201102',
    fontSize: 9.5,
    fontWeight: '900',
  },
  soonTag: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: 'rgba(148, 163, 184, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.35)',
  },
  soonTagTxt: {
    color: '#e2e8f0',
    fontSize: 9.5,
    fontWeight: '800',
  },
  cardDesc: {
    color: '#d8ebe2',
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 17,
    textAlign: 'right',
  },
  metaRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    marginTop: 1,
  },
  recordChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(4, 22, 17, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.4)',
  },
  recordChipTxt: {
    color: '#fde68a',
    fontSize: 10.5,
    fontWeight: '800',
  },
  soloBadgeTxt: {
    color: '#86efac',
    fontSize: 10,
    fontWeight: '700',
  },
  playBtn: {
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: 11,
    backgroundColor: '#136b54',
    borderWidth: 1.2,
    borderColor: '#5eead4',
    alignSelf: 'flex-start',
  },
  playBtnGold: {
    backgroundColor: '#e5bd52',
    borderColor: '#fef08a',
  },
  playBtnTxt: {
    color: '#ffffff',
    fontSize: 12.5,
    fontWeight: '900',
  },
  playBtnTxtGold: {
    color: '#221303',
  },
  footerHintBox: {
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 28, 22, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)',
    alignItems: 'center',
  },
  footerHintTxt: {
    color: '#c4dbd1',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  duoEmptyBanner: {
    padding: 18,
    borderRadius: 18,
    backgroundColor: 'rgba(6, 36, 29, 0.92)',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.5)',
    alignItems: 'center',
    gap: 6,
  },
  duoEmptyEmoji: {
    fontSize: 30,
  },
  duoEmptyTitle: {
    color: '#f8e3a1',
    fontSize: 14.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  duoEmptyDesc: {
    color: '#cfe3da',
    fontSize: 11.5,
    lineHeight: 18,
    textAlign: 'center',
    fontWeight: '600',
  },
  duoPreviewCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(7, 30, 26, 0.78)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    opacity: 0.85,
  },
  duoIconBox: {
    width: 60,
    height: 60,
    borderRadius: 14,
    backgroundColor: 'rgba(3, 18, 15, 0.85)',
    borderWidth: 1.2,
    borderColor: 'rgba(212, 175, 55, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duoIconEmoji: {
    fontSize: 26,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 430,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#d2b47c',
    backgroundColor: '#07241d',
    padding: 10,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingTop: 2,
  },
  modalTitle: {
    color: '#f5d87d',
    fontSize: 15,
    fontWeight: '900',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 216, 125, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
  },
  closeTxt: {
    color: '#f5d87d',
    fontSize: 14,
    fontWeight: '900',
  },
  flappyBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 10, 8, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  flappyFrame: {
    width: '100%',
    maxWidth: 436,
    height: '100%',
    maxHeight: 740,
  },
  backgammonFrame: {
    width: '100%',
    maxWidth: 436,
    height: '100%',
    maxHeight: 920,
  },
});

export default MiniGamesScreen;
