import { formatDigits, useI18n } from "../i18n";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ImageBackground, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { fetchRandomKhayyam, type KhayyamRubai } from '../api/client';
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

/** Immediate graceful fallback while the first /api/khayyam/random request completes. */
const FALLBACK_RUBAI: KhayyamRubai = {
  id: 1,
  fitzNumber: 1,
  fa: [
    'خورشید کمندِ صبح بر بام افکند',
    'کیخسروِ روز، باده در جام افکند',
    'می خور که منادیِ سحرگه خیزان',
    'آوازهٔ اشربوا در ایام افکند',
  ],
  en: [
    'Awake! for Morning in the Bowl of Night',
    'Has flung the Stone that puts the Stars to Flight:',
    'And Lo! the Hunter of the East has caught',
    "The Sultán's Turret in a Noose of Light.",
  ],
  ar: [
    'لاحَ الصَّباحُ فَحُلَّ قَيدَ نُجومِنا',
    'وَرَمىٰ بِحَجرِ النّورِ كَأسَ هُمومِنا',
    'صَيّادُ شَرقٍ صادَ بِالشَّمسِ الذُّرىٰ',
    'فَانهَضْ وَدَعْ طَيفَ الكَرىٰ لِخُصومِنا',
  ],
};

/** Exact geometry of Lobby plate & card art assets so every vertical gold border aligns flush. */
const PLATE_RATIO = 178 / 606; // h-p1..h-p3
const PLATE_OVERHANG = 606 / 584; // side diamond ears protrude slightly beyond main body
const RESUME_RATIO = 215 / 900; // h-plate-resume
const RESUME_OVERHANG = 900 / 864;
const KHAYYAM_OVERHANG = 1656 / 1594;
const KHAYYAM_RATIO = 0.272; // slightly taller frame so 2 Nastaliq lines breathe comfortably
const CARD_BOX_RATIO = 208 / 416; // canonical solid gold box ratio (0.5)

type CardArtworkOffset = {
  leftScale: number;
  topScale: number;
  widthScale: number;
  heightScale: number;
};

const CARD_ARTWORK_OFFSETS: Record<'mini' | 'practice' | 'wheel' | 'daily', CardArtworkOffset> = {
  // h-card-mini (420x204): gold box is X:16..417 (402), Y:2..202 (201) — flying heart pokes left
  mini: { leftScale: -16 / 402, topScale: -2 / 201, widthScale: 420 / 402, heightScale: 204 / 201 },
  // h-card-practice (420x212): gold box is X:2..417 (416), Y:2..209 (208)
  practice: { leftScale: -2 / 416, topScale: -2 / 208, widthScale: 420 / 416, heightScale: 212 / 208 },
  // h-card-wheel (420x216): gold box is X:2..417 (416), Y:6..213 (208) — top arrow pokes up 4px
  wheel: { leftScale: -2 / 416, topScale: -6 / 208, widthScale: 420 / 416, heightScale: 216 / 208 },
  // h-card-daily (420x212): gold box is X:2..417 (416), Y:2..209 (208)
  daily: { leftScale: -2 / 416, topScale: -2 / 208, widthScale: 420 / 416, heightScale: 212 / 208 },
};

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
  const { lang, t } = useI18n();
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

  // Khayyam Rubaiyat served randomly from backend whenever player enters the lobby / logs in
  const [rubai, setRubai] = useState<KhayyamRubai>(FALLBACK_RUBAI);
  const [khayyamOpen, setKhayyamOpen] = useState(false);
  const [khayyamLoading, setKhayyamLoading] = useState(false);
  const rubaiIdRef = useRef<number | undefined>(undefined);

  const loadRandomRubai = useCallback(async (excludeId?: number) => {
    setKhayyamLoading(true);
    try {
      const res = await fetchRandomKhayyam(excludeId);
      if (res?.rubai) {
        rubaiIdRef.current = res.rubai.id;
        setRubai(res.rubai);
      }
    } catch {
      // keep fallback if offline
    } finally {
      setKhayyamLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRandomRubai(rubaiIdRef.current);
  }, [user.userId, loadRandomRubai]);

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

  const hasActiveMatch = Boolean(activeMatch && onResumeActiveMatch);

  // Integer pixel sizing so plates, Khayyam banner, and all 4 bottom cards align with zero drift
  const baseBannerW = W * 0.74;
  const baseBannerH = baseBannerW * (315 / 1150);
  const baseBodyW = W * 0.815;
  const basePlateH = baseBodyW * PLATE_OVERHANG * PLATE_RATIO;
  const baseMiddleBannerH = hasActiveMatch
    ? baseBodyW * RESUME_OVERHANG * RESUME_RATIO
    : baseBodyW * KHAYYAM_OVERHANG * KHAYYAM_RATIO;
  const baseCardGap = Math.max(6, W * 0.02);
  const baseCardW = (baseBodyW - baseCardGap) / 2;
  const baseCardH = baseCardW * CARD_BOX_RATIO;
  const dotsH = 22;
  const baseGap = Math.max(5, Math.min(13, H * 0.013));
  const rawItemsH = baseBannerH + dotsH + basePlateH * 3 + baseMiddleBannerH + baseCardH * 2 + baseGap * 6;
  const k = Math.max(0.55, Math.min(1.06, (H * 0.94) / rawItemsH));

  const bannerW = Math.round(baseBannerW * k);
  const bannerH = Math.round(baseBannerH * k);
  const cardGap = Math.max(6, Math.round(baseCardGap * k));
  const rawBodyW = Math.round(baseBodyW * k);
  const cardW = Math.floor((rawBodyW - cardGap) / 2);
  const cardH = Math.round(cardW * CARD_BOX_RATIO);
  const alignedBodyW = cardW * 2 + cardGap;

  const plateVisualW = Math.round(alignedBodyW * PLATE_OVERHANG);
  const plateH = Math.round(plateVisualW * PLATE_RATIO);
  const resumeVisualW = Math.round(alignedBodyW * RESUME_OVERHANG);
  const resumeH = Math.round(resumeVisualW * RESUME_RATIO);
  const khayyamVisualW = Math.round(alignedBodyW * KHAYYAM_OVERHANG);
  const khayyamH = Math.round(khayyamVisualW * KHAYYAM_RATIO);

  const cardRadius = Math.max(7, Math.round(cardH * 0.11));
  const platesGap = baseGap;
  const plateTitleFs = Math.max(11.5, W * 0.044 * k);
  const plateSubFs = Math.max(8.5, W * 0.026 * k);
  const resumeTitleFs = Math.max(11.5, W * 0.043 * k);
  const resumeSubFs = Math.max(8.5, W * 0.025 * k);
  const cardTitleFs = Math.max(9.2, cardW * 0.072);
  const cardSubFs = Math.max(7.6, cardW * 0.054);
  const usedLabelFs = Math.max(8, cardW * 0.058);
  const usedTimerFs = Math.max(11, cardW * 0.082);
  const usedNextFs = Math.max(7, cardW * 0.05);

  const activePoetryLines =
    lang === 'en' ? rubai.en : lang === 'ar' ? rubai.ar : rubai.fa;
  const isEnglishPoetry = lang === 'en';
  const poetryFontFamily = Platform.OS === 'web'
    ? isEnglishPoetry
      ? 'KhayyamSerif, Georgia, "Times New Roman", serif'
      : 'KhayyamNastaliq, "Noto Nastaliq Urdu", Vazirmatn, serif'
    : undefined;
  const khayyamBannerFs = isEnglishPoetry
    ? Math.max(10.5, Math.min(13.5, alignedBodyW * 0.036))
    : Math.max(11.5, Math.min(14.5, alignedBodyW * 0.038));
  const khayyamBannerLh = isEnglishPoetry
    ? Math.round(khayyamBannerFs * 1.32)
    : Math.round(khayyamBannerFs * 1.9);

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
  const cards: Array<{
    id: 'mini' | 'practice' | 'wheel' | 'daily';
    asset: string;
    title: string;
    sub: string;
    left: string;
    used: boolean;
    onPress: () => void;
  }> = [{
    id: 'mini',
    asset: '/ui-h/h-card-mini.webp',
    title: t('kmini_title'),
    sub: t('kmini_sub'),
    left: '44%',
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
    left: '40%',
    used: dailyClaimed,
    onPress: onOpenDaily
  }];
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

      {/* Main stacked plates + either Resume Game OR Khayyam Rubaiyat Poetry Banner */}
      <View style={[styles.platesStack, {
      gap: platesGap
    }]}>
        {plates.map(p => <TouchableOpacity key={p.id} activeOpacity={0.88} onPress={p.onPress}>
            <ImageBackground source={{
          uri: uiAsset(p.asset),
          cache: 'force-cache'
        }} style={{
          width: plateVisualW,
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

        {hasActiveMatch ? (
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => {
              if (activeMatch && onResumeActiveMatch) onResumeActiveMatch(activeMatch);
            }}
          >
            <ImageBackground
              source={{
                uri: uiAsset('/ui-h/h-plate-resume.webp'),
                cache: 'force-cache'
              }}
              style={{
                width: resumeVisualW,
                height: resumeH
              }}
              resizeMode="stretch"
            >
              <View style={[styles.resumeTextBox, { left: '35%', right: '5%' }]}>
                <Text numberOfLines={1} style={[styles.resumeTitle, { fontSize: resumeTitleFs }]}>
                  {t('klobby_resume_title')}
                </Text>
                <Text numberOfLines={1} style={[styles.resumeSub, { fontSize: resumeSubFs }]}>
                  {t('klobby_resume_caption')}
                </Text>
              </View>
            </ImageBackground>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity activeOpacity={0.9} onPress={() => setKhayyamOpen(true)}>
            <ImageBackground
              source={{
                uri: uiAsset('/brand/khayyam-frame.webp'),
                cache: 'force-cache'
              }}
              style={{
                width: khayyamVisualW,
                height: khayyamH
              }}
              resizeMode="stretch"
            >
              <View style={styles.khayyamTextBox}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.khayyamVerseLine,
                    {
                      fontSize: khayyamBannerFs,
                      lineHeight: khayyamBannerLh,
                      fontStyle: isEnglishPoetry ? 'italic' : 'normal',
                      ...(poetryFontFamily ? { fontFamily: poetryFontFamily } : {})
                    }
                  ]}
                >
                  {activePoetryLines[0]}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.khayyamVerseLine,
                    {
                      fontSize: khayyamBannerFs,
                      lineHeight: khayyamBannerLh,
                      fontStyle: isEnglishPoetry ? 'italic' : 'normal',
                      ...(poetryFontFamily ? { fontFamily: poetryFontFamily } : {})
                    }
                  ]}
                >
                  {activePoetryLines[1]}
                </Text>
              </View>
            </ImageBackground>
          </TouchableOpacity>
        )}
      </View>

      {/* 2x2 grid: identically sized boxes aligned strictly to alignedBodyW */}
      <View style={[styles.grid, {
      width: alignedBodyW,
      gap: cardGap
    }]}>
        {cards.map(c => {
          const off = CARD_ARTWORK_OFFSETS[c.id];
          return (
            <TouchableOpacity
              key={c.id}
              activeOpacity={0.88}
              onPress={c.onPress}
              style={{
                width: cardW,
                height: cardH,
                overflow: 'visible'
              }}
            >
              <ImageBackground
                source={{
                  uri: uiAsset(c.asset),
                  cache: 'force-cache'
                }}
                style={{
                  position: 'absolute',
                  left: Math.round(cardW * off.leftScale),
                  top: Math.round(cardH * off.topScale),
                  width: Math.round(cardW * off.widthScale),
                  height: Math.round(cardH * off.heightScale)
                }}
                resizeMode="stretch"
              />
              {c.used ? (
                <View style={[styles.usedOverlay, { borderRadius: cardRadius }]}>
                  <View style={[styles.usedTextBox, { left: c.left, right: '6%' }]}>
                    <Text numberOfLines={1} style={[styles.usedLabel, { fontSize: usedLabelFs }]}>
                      {t('kused_label')}
                    </Text>
                    <Text numberOfLines={1} style={[styles.usedTimer, { fontSize: usedTimerFs }]}>
                      {formatDigits(countdown)}
                    </Text>
                    <Text numberOfLines={1} style={[styles.usedNext, { fontSize: usedNextFs }]}>
                      {t('kused_next')}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={[styles.cardTextBox, { left: c.left, right: '6%' }]}>
                  <Text
                    numberOfLines={2}
                    style={[styles.cardTitle, { fontSize: cardTitleFs, lineHeight: cardTitleFs * 1.24 }]}
                  >
                    {c.title}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={[styles.cardSub, { fontSize: cardSubFs, lineHeight: cardSubFs * 1.3 }]}
                  >
                    {c.sub}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Khayyam Full Quatrain Reader Modal */}
      <Modal visible={khayyamOpen} transparent animationType="fade" onRequestClose={() => setKhayyamOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.khayyamModalCard}>
            <View style={styles.khayyamModalHeader}>
              <Text style={styles.khayyamModalPoet}>{t('k_khayyam_poet')}</Text>
              <Text style={styles.khayyamModalSub}>
                {t('k_khayyam_fitzgerald', { a0: formatDigits(rubai.fitzNumber) })}
              </Text>
            </View>

            <View style={styles.khayyamModalBody}>
              {activePoetryLines.map((line, idx) => (
                <Text
                  key={idx}
                  style={[
                    styles.khayyamModalLine,
                    {
                      fontSize: isEnglishPoetry ? 15.5 : 17.5,
                      lineHeight: isEnglishPoetry ? 25 : 35,
                      fontStyle: isEnglishPoetry ? 'italic' : 'normal',
                      ...(poetryFontFamily ? { fontFamily: poetryFontFamily } : {})
                    }
                  ]}
                >
                  {line}
                </Text>
              ))}
            </View>

            <View style={styles.khayyamModalActions}>
              <TouchableOpacity
                style={[styles.emeraldBtn, { flex: 1, opacity: khayyamLoading ? 0.65 : 1 }]}
                disabled={khayyamLoading}
                onPress={() => void loadRandomRubai(rubai.id)}
              >
                <Text style={styles.emeraldBtnText}>{t('k_khayyam_next')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.goldBtn, { minWidth: 96, paddingHorizontal: 14 }]} onPress={() => setKhayyamOpen(false)}>
                <Text style={styles.goldBtnText}>{t('k_khayyam_close')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Private Room Code Modal */}
      <Modal visible={privateOpen} transparent animationType="fade" onRequestClose={() => setPrivateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View testID="kb-lift" style={styles.modalCard}>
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
  khayyamTextBox: {
    position: 'absolute',
    left: '8.5%',
    right: '8.5%',
    top: '12%',
    bottom: '12%',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 1
  },
  khayyamVerseLine: {
    color: '#fff9ea',
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
    textShadowColor: 'rgba(54, 18, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3
  },
  khayyamModalCard: {
    backgroundColor: '#160d05',
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#e2b85c',
    padding: 20,
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.7,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 }
  },
  khayyamModalHeader: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 184, 92, 0.3)',
    paddingBottom: 10,
    gap: 4
  },
  khayyamModalPoet: {
    color: '#fae09e',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center'
  },
  khayyamModalSub: {
    color: 'rgba(244, 214, 150, 0.78)',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center'
  },
  khayyamModalBody: {
    backgroundColor: 'rgba(130, 56, 8, 0.24)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(226, 184, 92, 0.35)',
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 6,
    alignItems: 'center'
  },
  khayyamModalLine: {
    color: '#fff6e1',
    textAlign: 'center',
    width: '100%',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2
  },
  khayyamModalActions: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center'
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between'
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
