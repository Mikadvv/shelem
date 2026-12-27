import { formatDigits, useI18n } from "../i18n";
import React, { useEffect, useRef, useState } from 'react';
import { ImageBackground, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { uiAsset } from '../data/tables';
import type { ActiveMatchSummary, UserAccount } from '../types';
interface LobbyScreenProps {
  user: UserAccount;
  activeMatch?: ActiveMatchSummary | null;
  onResumeActiveMatch?: (match: ActiveMatchSummary) => void;
  onOpenTables: () => void;
  onOpenLeagues: () => void;
  onStartPractice: (jokerMode: boolean) => void;
  onOpenFriends?: () => void;
  onOpenMarket?: () => void;
  onOpenRewards: () => void;
  onOpenWheel: () => void;
  onOpenDaily: () => void;
  onOpenMiniGame: () => void;
  onOpenPractice: () => void;
  onJoinPrivateCode: (code: string) => Promise<void>;
  onRequestAuth: () => void;
  /** Called when the UTC day rolls over while the lobby is open (clears the daily overlays). */
  onRefreshAccount?: () => void;
}
type TFn = (key: string, vars?: Record<string, string | number>) => string;
function getSLides(t: TFn): { id: string; title: string; prize: string }[] {
  return [{
    id: 'weekly',
    title: t('k1pskmbx'),
    prize: t('kcj60tx')
  }, {
    id: 'monthly',
    title: t('km2prhg'),
    prize: t('k7zyda3')
  }, {
    id: 'seasonal',
    title: t('kndjs2b'),
    prize: t('k1vbla5a')
  }];
}
/** Aspect ratios of the lobby plates (width / height). */
const PLATE_RATIO = 178 / 606; // h-p1..h-p3
const RESUME_RATIO = 197 / 824; // h-plate-resume
const CARD_RATIO = 191 / 379; // h-card-*
const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));
export function LobbyScreen({
  user,
  activeMatch = null,
  onResumeActiveMatch,
  onOpenTables,
  onOpenLeagues,
  onOpenWheel,
  onOpenDaily,
  onOpenMiniGame,
  onOpenPractice,
  onJoinPrivateCode,
  onRequestAuth,
  onRefreshAccount
}: LobbyScreenProps) {
  const { t } = useI18n();
  const win = useWindowDimensions();
  const [boxSize, setBoxSize] = useState<{
    w: number;
    h: number;
  }>({
    w: 0,
    h: 0
  });
  const W = boxSize.w > 0 ? Math.min(boxSize.w, 460) : Math.min(win.width, 460);
  const estH = Math.max(340, win.height - Math.max(74, Math.round(Math.min(win.height, W * 2.1674) * 0.105)) - Math.max(60, Math.round(Math.min(win.height, W * 2.1674) * 0.0825)));
  const H = boxSize.h > 0 ? boxSize.h : estH;

  // Live UTC day (the server resets daily gift + wheel at UTC midnight) and the
  // reverse countdown to that reset, shown on the used daily / wheel cards.
  const [nowTs, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const nowDate = new Date(nowTs);
  const todayKey = nowDate.toISOString().slice(0, 10);
  const nextResetMs = Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate() + 1);
  const remainSec = Math.max(0, Math.floor((nextResetMs - nowTs) / 1000));
  const countdown = `${pad2(Math.floor(remainSec / 3600))}:${pad2(Math.floor((remainSec % 3600) / 60))}:${pad2(remainSec % 60)}`;
  const dayKeyRef = useRef(todayKey);
  useEffect(() => {
    if (dayKeyRef.current !== todayKey) {
      dayKeyRef.current = todayKey;
      onRefreshAccount?.();
    }
  }, [todayKey, onRefreshAccount]);
  const dailyClaimed = !user.isGuest && (Boolean(user.dailyClaimedToday) || user.lastDailyClaimDate === todayKey);
  const wheelUsed = !user.isGuest && user.canSpinToday === false;

  // Base item sizes proportional to width; clamp softly if container height is compact
  const baseBannerW = W * 0.74;
  const baseBannerH = baseBannerW * (315 / 1150);
  const basePlateW = W * 0.82;
  const basePlateH = basePlateW * PLATE_RATIO;
  const baseResumeH = basePlateW * RESUME_RATIO;
  const baseCardGap = Math.max(5, W * 0.02);
  const baseCardW = (basePlateW - baseCardGap) / 2;
  const baseCardH = baseCardW * CARD_RATIO;
  const dotsH = 22;
  const baseGap = Math.max(5, Math.min(14, H * 0.014));
  const rawItemsH = baseBannerH + dotsH + basePlateH * 3 + baseResumeH + baseCardH * 2 + baseGap * 6;
  const k = Math.max(0.55, Math.min(1.06, H * 0.94 / rawItemsH));
  const bannerW = baseBannerW * k;
  const bannerH = baseBannerH * k;
  const plateW = basePlateW * k;
  const plateH = basePlateH * k;
  const resumeH = baseResumeH * k;
  const cardGap = Math.max(4, Math.floor(baseCardGap * k));
  const cardW = (plateW - cardGap) / 2;
  const cardH = cardW * CARD_RATIO;
  const cardRadius = Math.max(6, Math.round(cardH * 0.11));
  const platesGap = baseGap;
  const plateTitleFs = Math.max(11.5, W * 0.044 * k);
  const plateSubFs = Math.max(8.5, W * 0.026 * k);
  const resumeTitleFs = Math.max(11.5, W * 0.043 * k);
  const resumeSubFs = Math.max(8.5, W * 0.025 * k);
  const cardTitleFs = Math.max(9, W * 0.028 * k);
  const cardSubFs = Math.max(7.4, W * 0.021 * k);
  const usedLabelFs = Math.max(8, W * 0.022 * k);
  const usedTimerFs = Math.max(11, W * 0.032 * k);
  const usedNextFs = Math.max(7, W * 0.019 * k);
  const [slideIdx, setSlideIdx] = useState(0);
  const [privateOpen, setPrivateOpen] = useState(false);
  const [privateCode, setPrivateCode] = useState('');
  const [privateErr, setPrivateErr] = useState<string | null>(null);
  const slides = getSLides(t);
  const slide = slides[slideIdx];
  const submitPrivate = async () => {
    const clean = privateCode.trim().toUpperCase();
    if (clean.length < 4) {
      setPrivateErr(t("k10yqes2"));
      return;
    }
    setPrivateErr(null);
    try {
      await onJoinPrivateCode(clean);
      setPrivateOpen(false);
      setPrivateCode('');
    } catch (err) {
      setPrivateErr(err instanceof Error ? err.message : t("k1ltoaek"));
    }
  };
  const plates = [{
    id: 'tables',
    asset: '/ui-h/h-p1.webp',
    title: t('k1wnefd6'),
    sub: t('k10mwymf'),
    left: '36%',
    right: '11%',
    onPress: onOpenTables
  }, {
    id: 'leagues',
    asset: '/ui-h/h-p2.webp',
    title: t('k195m7jx'),
    sub: t('k1e5vs6i'),
    left: '38%',
    right: '9%',
    onPress: onOpenLeagues
  }, {
    id: 'private',
    asset: '/ui-h/h-p3.webp',
    title: t('k5it2ph'),
    sub: t('k1kza81e'),
    left: '38%',
    right: '8%',
    onPress: () => {
      if (user.isGuest) onRequestAuth();else {
        setPrivateErr(null);
        setPrivateOpen(true);
      }
    }
  }];
  const cards = [{
    id: 'mini',
    asset: '/ui-h/h-card-mini.webp',
    title: t('kmini_title'),
    sub: t('kmini_sub'),
    left: '45%',
    used: false,
    onPress: onOpenMiniGame
  }, {
    id: 'practice',
    asset: '/ui-h/h-card-practice.webp',
    title: t('k183e4on'),
    sub: t('k7a9rqj'),
    left: '43%',
    used: false,
    onPress: onOpenPractice
  }, {
    id: 'wheel',
    asset: '/ui-h/h-card-wheel.webp',
    title: t('kaq1c3h'),
    sub: t('kwheel_sub'),
    left: '44%',
    used: wheelUsed,
    onPress: onOpenWheel
  }, {
    id: 'daily',
    asset: '/ui-h/h-card-daily.webp',
    title: t('kdaily_title'),
    sub: t('kdaily_sub'),
    left: '39%',
    used: dailyClaimed,
    onPress: onOpenDaily
  }];
  const resumeDisabled = !activeMatch || !onResumeActiveMatch;
  return <View style={[styles.root, {
    paddingTop: Math.max(4, H * 0.012),
    paddingBottom: Math.max(6, H * 0.02)
  }]} onLayout={e => {
    const {
      width,
      height
    } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setBoxSize({
      w: width,
      h: height
    });
  }}>
      {/* Top Carousel League Banner + Dots */}
      <View style={styles.topGroup}>
        <View style={styles.centerRow}>
          <TouchableOpacity onPress={() => setSlideIdx(p => (p - 1 + slides.length) % slides.length)} style={styles.arrowBtn}>
            <Text style={styles.arrowText}>‹</Text>
          </TouchableOpacity>

          <TouchableOpacity activeOpacity={0.88} onPress={onOpenLeagues}>
            <ImageBackground source={{
            uri: uiAsset('/ui-h/h-banner-lobby.webp'),
            cache: 'force-cache'
          }} style={{
            width: bannerW,
            height: bannerH,
            justifyContent: 'center',
            alignItems: 'center'
          }} resizeMode="stretch">
              <View style={{
              width: '50%',
              alignItems: 'center'
            }}>
                <Text style={[styles.bannerTitle, {
                fontSize: Math.max(9.5, W * 0.034 * k)
              }]} numberOfLines={1}>
                  {slide.title}
                </Text>
                <Text style={[styles.bannerSub, {
                fontSize: Math.max(8, W * 0.026 * k)
              }]} numberOfLines={1}>
                  {user.isGuest ? t("kply2ld") : slide.prize}
                </Text>
              </View>
            </ImageBackground>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setSlideIdx(p => (p + 1) % slides.length)} style={styles.arrowBtn}>
            <Text style={styles.arrowText}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.dotsRow}>
          {slides.map((s, idx) => <TouchableOpacity key={s.id} onPress={() => setSlideIdx(idx)}>
              <View style={[styles.dot, idx === slideIdx && styles.dotActive]} />
            </TouchableOpacity>)}
        </View>
      </View>

      {/* Four full-width plates: 4-player online / champions league / private table / resume game */}
      <View style={[styles.platesStack, {
      gap: platesGap
    }]}>
        {plates.map(p => <TouchableOpacity key={p.id} activeOpacity={0.88} onPress={p.onPress}>
            <ImageBackground source={{
          uri: uiAsset(p.asset),
          cache: 'force-cache'
        }} style={{
          width: plateW,
          height: plateH
        }} resizeMode="stretch">
              <View style={[styles.plateTextBox, {
            left: p.left,
            right: p.right
          }]}>
                <Text style={[styles.plateTitle, {
              fontSize: plateTitleFs
            }]}>{p.title}</Text>
                <Text style={[styles.plateSub, {
              fontSize: plateSubFs
            }]}>{p.sub}</Text>
              </View>
            </ImageBackground>
          </TouchableOpacity>)}

        <TouchableOpacity activeOpacity={resumeDisabled ? 1 : 0.88} disabled={resumeDisabled} onPress={() => {
        if (activeMatch && onResumeActiveMatch) onResumeActiveMatch(activeMatch);
      }}>
          <ImageBackground source={{
          uri: uiAsset('/ui-h/h-plate-resume.webp'),
          cache: 'force-cache'
        }} style={{
          width: plateW,
          height: resumeH
        }} imageStyle={{
          opacity: resumeDisabled ? 0.55 : 1
        }} resizeMode="stretch">
            <View style={[styles.resumeTextBox, {
            left: '35%',
            right: '5%'
          }]}>
              <Text numberOfLines={1} style={[styles.resumeTitle, {
              fontSize: resumeTitleFs
            }, resumeDisabled && styles.resumeTextDisabled]}>
                {t('klobby_resume_title')}
              </Text>
              <Text numberOfLines={1} style={[styles.resumeSub, {
              fontSize: resumeSubFs
            }, resumeDisabled && styles.resumeTextDisabled]}>
                {activeMatch ? t('klobby_resume_caption') : t('klobby_resume_none')}
              </Text>
            </View>
          </ImageBackground>
        </TouchableOpacity>
      </View>

      {/* 2x2 grid: mini game / free practice / lucky wheel / daily reward */}
      <View style={[styles.grid, {
      width: plateW,
      gap: cardGap
    }]}>
        {cards.map(c => <TouchableOpacity key={c.id} activeOpacity={0.88} onPress={c.onPress} style={{
        width: cardW,
        height: cardH
      }}>
            <ImageBackground source={{
          uri: uiAsset(c.asset),
          cache: 'force-cache'
        }} style={{
          width: cardW,
          height: cardH
        }} resizeMode="stretch">
              {c.used ? <View style={[styles.usedOverlay, {
            borderRadius: cardRadius
          }]}>
                  <View style={[styles.usedTextBox, {
              left: c.left,
              right: '6%'
            }]}>
                    <Text numberOfLines={1} style={[styles.usedLabel, {
                fontSize: usedLabelFs
              }]}>
                      {t('kused_label')}
                    </Text>
                    <Text numberOfLines={1} style={[styles.usedTimer, {
                fontSize: usedTimerFs
              }]}>
                      {formatDigits(countdown)}
                    </Text>
                    <Text numberOfLines={1} style={[styles.usedNext, {
                fontSize: usedNextFs
              }]}>
                      {t('kused_next')}
                    </Text>
                  </View>
                </View> : <View style={[styles.cardTextBox, {
            left: c.left,
            right: '6%'
          }]}>
                  <Text numberOfLines={2} style={[styles.cardTitle, {
              fontSize: cardTitleFs,
              lineHeight: cardTitleFs * 1.24
            }]}>{c.title}</Text>
                  <Text numberOfLines={2} style={[styles.cardSub, {
              fontSize: cardSubFs,
              lineHeight: cardSubFs * 1.3
            }]}>{c.sub}</Text>
                </View>}
            </ImageBackground>
          </TouchableOpacity>)}
      </View>

      {/* Private Room Code Modal */}
      <Modal visible={privateOpen} transparent animationType="fade" onRequestClose={() => setPrivateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("k9z9a6r")}</Text>
            <TextInput value={privateCode} onChangeText={setPrivateCode} placeholder={t("k84gmec")} placeholderTextColor="#8ba49b" autoCapitalize="characters" style={styles.modalInput} />
            {privateErr ? <Text style={styles.errText}>{privateErr}</Text> : null}
            <TouchableOpacity style={styles.goldBtn} onPress={() => void submitPrivate()}>
              <Text style={styles.goldBtnText}>{t("k19u1c93")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setPrivateOpen(false)}>
              <Text style={styles.cancelText}>{t("kzh0hg0")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-evenly'
  },
  topGroup: {
    alignItems: 'center'
  },
  centerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4
  },
  arrowBtn: {
    width: 28,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center'
  },
  arrowText: {
    color: '#e6c47c',
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 32
  },
  bannerTitle: {
    color: '#fdfaf3',
    fontWeight: '800',
    textAlign: 'center'
  },
  bannerSub: {
    color: '#f1d79b',
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 2
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 6
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#5f7488'
  },
  dotActive: {
    backgroundColor: '#e8bd63'
  },
  platesStack: {
    alignItems: 'center'
  },
  plateTextBox: {
    position: 'absolute',
    top: '14%',
    bottom: '12%',
    justifyContent: 'center',
    alignItems: 'center'
  },
  plateTitle: {
    color: '#f4dda2',
    fontWeight: '900',
    textAlign: 'center'
  },
  plateSub: {
    color: '#f7efe0',
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 2
  },
  resumeTextBox: {
    position: 'absolute',
    top: '12%',
    bottom: '12%',
    justifyContent: 'center',
    alignItems: 'center'
  },
  resumeTitle: {
    color: '#fff7e4',
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(70, 28, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2
  },
  resumeSub: {
    color: '#ffe9c4',
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 2,
    textShadowColor: 'rgba(70, 28, 0, 0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2
  },
  resumeTextDisabled: {
    color: 'rgba(255, 244, 224, 0.62)',
    textShadowColor: 'transparent'
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center'
  },
  cardTextBox: {
    position: 'absolute',
    top: '10%',
    bottom: '10%',
    justifyContent: 'center',
    alignItems: 'center'
  },
  cardTitle: {
    color: '#fffaf0',
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 16, 28, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2
  },
  cardSub: {
    color: '#e6d8b4',
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 1,
    textShadowColor: 'rgba(0, 16, 28, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2
  },
  usedOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(2, 10, 16, 0.68)'
  },
  usedTextBox: {
    position: 'absolute',
    top: '8%',
    bottom: '8%',
    justifyContent: 'center',
    alignItems: 'center'
  },
  usedLabel: {
    color: '#ffd98a',
    fontWeight: '800',
    textAlign: 'center'
  },
  usedTimer: {
    color: '#ffffff',
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.4
  },
  usedNext: {
    color: 'rgba(226, 232, 240, 0.82)',
    fontWeight: '700',
    textAlign: 'center'
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 22
  },
  modalCard: {
    backgroundColor: '#07241d',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#d2b47c',
    padding: 20,
    gap: 10
  },
  modalTitle: {
    color: '#f5d87d',
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center'
  },
  modalInput: {
    backgroundColor: '#031712',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.55)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#fff6e5',
    textAlign: 'center',
    fontSize: 15
  },
  errText: {
    color: '#ff7b70',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center'
  },
  goldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2'
  },
  goldBtnText: {
    color: '#2b1803',
    fontSize: 13,
    fontWeight: '900'
  },
  emeraldBtn: {
    backgroundColor: '#167963',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#2dd4bf'
  },
  emeraldBtnText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '900'
  },
  cancelBtn: {
    paddingVertical: 8,
    alignItems: 'center'
  },
  cancelText: {
    color: '#d6cbb3',
    fontSize: 12,
    fontWeight: '700'
  }
});
