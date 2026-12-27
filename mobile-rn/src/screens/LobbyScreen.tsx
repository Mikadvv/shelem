import { t } from "../i18n";
import React, { useState } from 'react';
import { Image, ImageBackground, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { uiAsset } from '../data/tables';
import { toFa } from '../theme';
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
  onOpenReferral: () => void;
  onOpenPractice: () => void;
  onJoinPrivateCode: (code: string) => Promise<void>;
  onRequestAuth: () => void;
}
function getSLides(): any[] {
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
export function LobbyScreen({
  user,
  activeMatch = null,
  onResumeActiveMatch,
  onOpenTables,
  onOpenLeagues,
  onOpenWheel,
  onOpenReferral,
  onOpenPractice,
  onJoinPrivateCode,
  onRequestAuth
}: LobbyScreenProps) {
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

  // Base item sizes proportional to width; clamp softly if container height is compact
  const baseBannerW = W * 0.74;
  const baseBannerH = baseBannerW * (315 / 1150);
  const basePlateW = W * 0.82;
  const basePlateH = basePlateW * (178 / 606);
  const baseWheelH = W * 0.208;
  const baseQImgH = W * 0.158;
  // Minimum content height of all items + text labels (~86px for dots + captions)
  const rawItemsH = baseBannerH + basePlateH * 3 + baseWheelH + baseQImgH + 86;
  const k = Math.max(0.58, Math.min(1, H * 0.88 / rawItemsH));
  const bannerW = baseBannerW * k;
  const bannerH = baseBannerH * k;
  const plateW = basePlateW * k;
  const plateH = basePlateH * k;
  const platesGap = Math.max(4, Math.min(16, H * 0.018));
  const [slideIdx, setSlideIdx] = useState(0);
  const [privateOpen, setPrivateOpen] = useState(false);
  const [privateCode, setPrivateCode] = useState('');
  const [privateErr, setPrivateErr] = useState<string | null>(null);
  const slide = getSLides()[slideIdx];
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
  return <View style={[styles.root, {
    paddingTop: Math.max(4, H * 0.016),
    paddingBottom: Math.max(6, H * 0.024)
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
      {/* Top Carousel League Banner (h-banner.png) + Dots */}
      <View style={styles.topGroup}>
        <View style={styles.centerRow}>
          <TouchableOpacity onPress={() => setSlideIdx(p => (p - 1 + getSLides().length) % getSLides().length)} style={styles.arrowBtn}>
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

          <TouchableOpacity onPress={() => setSlideIdx(p => (p + 1) % getSLides().length)} style={styles.arrowBtn}>
            <Text style={styles.arrowText}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.dotsRow}>
          {getSLides().map((s, idx) => <TouchableOpacity key={s.id} onPress={() => setSlideIdx(idx)}>
              <View style={[styles.dot, idx === slideIdx && styles.dotActive]} />
            </TouchableOpacity>)}
        </View>
      </View>

      {/* Main 3 Lobby Plates (h-p1, h-p2, h-p3) */}
      <View style={[styles.platesStack, {
      gap: platesGap
    }]}>
        <TouchableOpacity activeOpacity={0.88} onPress={onOpenTables}>
          <ImageBackground source={{
          uri: uiAsset('/ui-h/h-p1.webp'),
          cache: 'force-cache'
        }} style={{
          width: plateW,
          height: plateH
        }} resizeMode="stretch">
            <View style={[styles.plateTextBox, {
            left: '36%',
            right: '11%'
          }]}>
              <Text style={[styles.plateTitle, {
              fontSize: Math.max(11.5, W * 0.044 * k)
            }]}>{t("k1wnefd6")}</Text>
              <Text style={[styles.plateSub, {
              fontSize: Math.max(8.5, W * 0.026 * k)
            }]}>{t("k10mwymf")}</Text>
            </View>
          </ImageBackground>
        </TouchableOpacity>

        <TouchableOpacity activeOpacity={0.88} onPress={onOpenLeagues}>
          <ImageBackground source={{
          uri: uiAsset('/ui-h/h-p2.webp'),
          cache: 'force-cache'
        }} style={{
          width: plateW,
          height: plateH
        }} resizeMode="stretch">
            <View style={[styles.plateTextBox, {
            left: '38%',
            right: '9%'
          }]}>
              <Text style={[styles.plateTitle, {
              fontSize: Math.max(11.5, W * 0.044 * k)
            }]}>{t("k195m7jx")}</Text>
              <Text style={[styles.plateSub, {
              fontSize: Math.max(8.5, W * 0.026 * k)
            }]}>{t("k1e5vs6i")}</Text>
            </View>
          </ImageBackground>
        </TouchableOpacity>

        <TouchableOpacity activeOpacity={0.88} onPress={() => {
        if (user.isGuest) onRequestAuth();else {
          setPrivateErr(null);
          setPrivateOpen(true);
        }
      }}>
          <ImageBackground source={{
          uri: uiAsset('/ui-h/h-p3.webp'),
          cache: 'force-cache'
        }} style={{
          width: plateW,
          height: plateH
        }} resizeMode="stretch">
            <View style={[styles.plateTextBox, {
            left: '38%',
            right: '8%'
          }]}>
              <Text style={[styles.plateTitle, {
              fontSize: Math.max(11.5, W * 0.044 * k)
            }]}>{t("k5it2ph")}</Text>
              <Text style={[styles.plateSub, {
              fontSize: Math.max(8.5, W * 0.026 * k)
            }]}>{t("k1kza81e")}</Text>
            </View>
          </ImageBackground>
        </TouchableOpacity>
      </View>

      {/* Wheel + Free Practice Plate (h-wheel + h-p4) */}
      <View style={[styles.midRow, {
      width: Math.max(plateW, W * 0.82 * Math.max(0.75, k))
    }]}>
        <TouchableOpacity activeOpacity={0.88} onPress={onOpenWheel} style={styles.wheelBtn}>
          <Image source={{
          uri: uiAsset('/ui-h/h-wheel.webp'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.175 * k,
          height: baseWheelH * k
        }} resizeMode="contain" />
          <Text style={[styles.wheelCap, {
          fontSize: Math.max(9.5, 11 * k)
        }]}>{t("kaq1c3h")}</Text>
        </TouchableOpacity>

        <TouchableOpacity activeOpacity={0.88} onPress={onOpenPractice}>
          <ImageBackground source={{
          uri: uiAsset('/ui-h/h-p4.webp'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.51 * k,
          height: W * 0.20 * k
        }} resizeMode="stretch">
            <View style={styles.lp4Text}>
              <Text style={[styles.lp4Title, {
              fontSize: Math.max(9.5, W * 0.034 * k)
            }]}>{t("k183e4on")}</Text>
              <Text style={[styles.lp4Sub, {
              fontSize: Math.max(8, W * 0.025 * k)
            }]}>{t("k7a9rqj")}</Text>
            </View>
          </ImageBackground>
        </TouchableOpacity>
      </View>

      {/* Invite Friends (left, under Spin Wheel) + Resume Active Game (right, under Free Practice) */}
      <View style={[styles.midRow, {
      width: Math.max(plateW, W * 0.82 * Math.max(0.75, k)),
      alignItems: 'center'
    }]}>
        <TouchableOpacity activeOpacity={0.85} onPress={onOpenReferral} style={styles.inviteLeftItem}>
          <Image source={{
          uri: uiAsset('/ui-h/h-q2.webp'),
          cache: 'force-cache'
        }} style={{
          width: W * 0.195 * k,
          height: baseQImgH * 0.92 * k
        }} resizeMode="contain" />
          <Text style={[styles.qTitle, {
          fontSize: Math.max(9.5, 11 * k)
        }]}>{t("keyhc4g")}</Text>
          <Text style={[styles.qSub, {
          fontSize: Math.max(8, 9.8 * k)
        }]}>{t("k1cgvd80")}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={activeMatch ? 0.88 : 1}
          disabled={!activeMatch || !onResumeActiveMatch}
          onPress={() => {
            if (activeMatch && onResumeActiveMatch) onResumeActiveMatch(activeMatch);
          }}
          style={[
            styles.resumePlate,
            {
              width: W * 0.51 * k,
              height: W * 0.185 * k,
              borderRadius: Math.max(12, W * 0.035 * k),
            },
            !activeMatch && styles.resumePlateDisabled,
          ]}>
          <View
            style={[
              styles.resumeIconBadge,
              {
                width: Math.max(32, W * 0.11 * k),
                height: Math.max(32, W * 0.11 * k),
                borderRadius: Math.max(16, W * 0.055 * k),
              },
              !activeMatch && styles.resumeIconBadgeDisabled,
            ]}>
            <Text
              style={[
                styles.resumeIconText,
                { fontSize: Math.max(15, W * 0.052 * k) },
                !activeMatch && styles.resumeIconTextDisabled,
              ]}>
              ↺
            </Text>
          </View>
          <View style={styles.resumeTextCol}>
            <Text
              numberOfLines={1}
              style={[
                styles.lp4Title,
                { fontSize: Math.max(9.5, W * 0.033 * k) },
                !activeMatch && styles.resumeTextDisabled,
              ]}>
              {t('klobby_resume_title')}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.resumeSub,
                { fontSize: Math.max(7.8, W * 0.0235 * k) },
                !activeMatch && styles.resumeSubDisabled,
              ]}>
              {activeMatch
                ? t('klobby_resume_meta', {
                    a0: activeMatch.gameType === 'hokm' ? t('kgame_hokm') : t('kgame_shelem'),
                    a1: toFa(activeMatch.roundNumber || 1),
                    a2: activeMatch.isMyTurn ? t('klobby_resume_turn') : '',
                  })
                : t('klobby_resume_none')}
            </Text>
          </View>
        </TouchableOpacity>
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
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  wheelBtn: {
    alignItems: 'center'
  },
  wheelCap: {
    color: '#fdf8ef',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 2
  },
  lp4Text: {
    position: 'absolute',
    left: '47%',
    right: '5%',
    top: '18%',
    bottom: '16%',
    justifyContent: 'center',
    alignItems: 'center'
  },
  lp4Title: {
    color: '#fdf8ef',
    fontWeight: '900',
    textAlign: 'center'
  },
  lp4Sub: {
    color: '#f6ddb0',
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 2
  },
  inviteLeftItem: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '28%',
  },
  resumePlate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    gap: 10,
    backgroundColor: '#0c3b2e',
    borderWidth: 2,
    borderColor: '#e8bd63',
    shadowColor: '#e8bd63',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  resumePlateDisabled: {
    backgroundColor: 'rgba(10, 28, 24, 0.72)',
    borderColor: 'rgba(148, 163, 184, 0.32)',
    shadowOpacity: 0,
    elevation: 0,
  },
  resumeIconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(232, 189, 99, 0.2)',
    borderWidth: 1.5,
    borderColor: '#f5d87d',
  },
  resumeIconBadgeDisabled: {
    backgroundColor: 'rgba(148, 163, 184, 0.1)',
    borderColor: 'rgba(148, 163, 184, 0.28)',
  },
  resumeIconText: {
    color: '#ffe8a3',
    fontWeight: '900',
  },
  resumeIconTextDisabled: {
    color: '#64748b',
  },
  resumeTextCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeTextDisabled: {
    color: '#94a3b8',
  },
  resumeSub: {
    color: '#a7f3d0',
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 2,
  },
  resumeSubDisabled: {
    color: '#64748b',
  },
  qTitle: {
    color: '#fdf8ef',
    fontSize: 11.5,
    fontWeight: '800',
    marginTop: 2,
    textAlign: 'center'
  },
  qSub: {
    color: '#e8bd63',
    fontSize: 10.5,
    fontWeight: '800',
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
