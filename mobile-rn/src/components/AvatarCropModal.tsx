import { t } from "../i18n";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, PixelRatio, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getAbsoluteAssetUri } from '../data/tables';
import { ShelemNative } from '../native/ShelemNative';
import { toFa } from '../theme';

export const AVATAR_PRESETS: Array<{ id: string; src: string; labelKey: string }> = [
  { id: 'av-me', src: '/assets/av-me.webp', labelKey: 'kav_preset_1' },
  { id: 'av-1', src: '/assets/av-1.webp', labelKey: 'kav_preset_2' },
  { id: 'av-2', src: '/assets/av-2.webp', labelKey: 'kav_preset_3' },
  { id: 'av-3', src: '/assets/av-3.webp', labelKey: 'kav_preset_4' }
];

// Diameter of the circular crop window, in dp. The native crop uses the same
// number multiplied by the screen density, so the preview and the saved image
// match exactly.
export const AVATAR_VIEWPORT = 240;

interface AvatarCropModalProps {
  visible: boolean;
  currentAvatar?: string;
  onClose: () => void;
  onSaveAvatar: (avatarUrl: string) => void;
}

/**
 * RN counterpart of the web AvatarCropModal: pick one of the ready-made avatars
 * or upload a photo and pan / zoom / rotate it inside the golden circle before
 * saving. The actual pixel export happens in ShelemNative.cropAvatar so the
 * saved avatar matches the on-screen preview.
 */
export function AvatarCropModal({ visible, currentAvatar, onClose, onSaveAvatar }: AvatarCropModalProps) {
  const [step, setStep] = useState<'select' | 'crop'>('select');
  const [selectedPreset, setSelectedPreset] = useState(currentAvatar || '/assets/av-me.webp');
  const [rawImage, setRawImage] = useState<{ dataUrl: string; width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const gestureStart = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!visible) return;
    setStep('select');
    setSelectedPreset(currentAvatar || '/assets/av-me.webp');
    setRawImage(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    setError(null);
    setBusy(false);
  }, [visible, currentAvatar]);

  const imgW = rawImage?.width || 1;
  const imgH = rawImage?.height || 1;
  const baseScale = Math.max(AVATAR_VIEWPORT / imgW, AVATAR_VIEWPORT / imgH);
  const renderedW = imgW * baseScale * zoom;
  const renderedH = imgH * baseScale * zoom;
  const maxOffsetX = Math.max(0, (renderedW - AVATAR_VIEWPORT) / 2);
  const maxOffsetY = Math.max(0, (renderedH - AVATAR_VIEWPORT) / 2);

  const clampOffset = (x: number, y: number, nextZoom = zoom) => {
    const s = baseScale * nextZoom;
    const mx = Math.max(0, (imgW * s - AVATAR_VIEWPORT) / 2);
    const my = Math.max(0, (imgH * s - AVATAR_VIEWPORT) / 2);
    return {
      x: Math.max(-mx, Math.min(mx, x)),
      y: Math.max(-my, Math.min(my, y))
    };
  };

  const changeZoom = (next: number) => {
    const clamped = Math.max(1, Math.min(3, next));
    setZoom(clamped);
    setOffset(prev => clampOffset(prev.x, prev.y, clamped));
  };

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      gestureStart.current = { x: offsetRef.current.x, y: offsetRef.current.y };
    },
    onPanResponderMove: (_evt, g) => {
      const next = clampOffset(gestureStart.current.x + g.dx, gestureStart.current.y + g.dy);
      setOffset(next);
    }
  }), [baseScale, imgW, imgH, zoom]);

  const pickPhoto = async () => {
    if (Platform.OS !== 'android') {
      setError(t('kav_pick_unsupported'));
      return;
    }
    setError(null);
    const picked = await ShelemNative.pickImage();
    if (!picked) return;
    setRawImage(picked);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setRotation(0);
    setStep('crop');
  };

  const confirmCrop = async () => {
    if (!rawImage || busy) return;
    setBusy(true);
    setError(null);
    try {
      const cropped = await ShelemNative.cropAvatar({
        dataUrl: rawImage.dataUrl,
        viewport: AVATAR_VIEWPORT,
        density: PixelRatio.get(),
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
        rotation
      });
      if (!cropped) {
        setError(t('kav_crop_failed'));
        return;
      }
      onSaveAvatar(cropped);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel={t('kav_close')}>
              <Text style={styles.closeTxt}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.title}>{step === 'select' ? t('kav_title_select') : t('kav_title_crop')}</Text>
          </View>

          {step === 'select' ? (
            <ScrollView contentContainerStyle={styles.body}>
              <Text style={styles.hint}>{t('kav_presets_hint')}</Text>
              <View style={styles.presetRow}>
                {AVATAR_PRESETS.map(av => {
                  const active = selectedPreset === av.src;
                  return (
                    <TouchableOpacity key={av.id} activeOpacity={0.85} onPress={() => setSelectedPreset(av.src)} style={[styles.presetBtn, active && styles.presetBtnActive]}>
                      <View style={styles.presetRing}>
                        <Image source={{ uri: getAbsoluteAssetUri(av.src), cache: 'force-cache' }} style={styles.presetImg} resizeMode="cover" />
                        {active ? <View style={styles.presetCheck}><Text style={styles.presetCheckTxt}>✓</Text></View> : null}
                      </View>
                      <Text style={styles.presetLabel}>{t(av.labelKey)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity activeOpacity={0.88} style={styles.goldBtn} onPress={() => {
                onSaveAvatar(selectedPreset);
                onClose();
              }}>
                <Text style={styles.goldBtnTxt}>{t('kav_confirm_preset')}</Text>
              </TouchableOpacity>

              <View style={styles.sepRow}>
                <View style={styles.sepLine} />
                <Text style={styles.sepTxt}>{t('kav_or')}</Text>
                <View style={styles.sepLine} />
              </View>

              <TouchableOpacity activeOpacity={0.88} style={styles.emeraldBtn} onPress={() => void pickPhoto()}>
                <Text style={styles.emeraldBtnTxt}>{t('kav_upload')}</Text>
              </TouchableOpacity>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>
          ) : (
            <ScrollView contentContainerStyle={styles.body}>
              <Text style={styles.hint}>{t('kav_crop_hint')}</Text>

              <View style={styles.stageWrap}>
                <View style={[styles.viewport, { width: AVATAR_VIEWPORT, height: AVATAR_VIEWPORT, borderRadius: AVATAR_VIEWPORT / 2 }]} {...panResponder.panHandlers}>
                  {rawImage ? (
                    <Image
                      source={{ uri: rawImage.dataUrl }}
                      style={{
                        position: 'absolute',
                        left: (AVATAR_VIEWPORT - renderedW) / 2,
                        top: (AVATAR_VIEWPORT - renderedH) / 2,
                        width: renderedW,
                        height: renderedH,
                        transform: [{ translateX: offset.x }, { translateY: offset.y }, { rotate: `${rotation}deg` }]
                      }}
                      resizeMode="stretch"
                    />
                  ) : null}
                  <View pointerEvents="none" style={[styles.circleFrame, { width: AVATAR_VIEWPORT, height: AVATAR_VIEWPORT, borderRadius: AVATAR_VIEWPORT / 2 }]} />
                </View>
              </View>

              <View style={styles.controlsRow}>
                <TouchableOpacity activeOpacity={0.85} style={styles.ctrlBtn} onPress={() => changeZoom(zoom - 0.15)} accessibilityLabel={t('kav_zoom_out')}>
                  <Text style={styles.ctrlTxt}>−</Text>
                </TouchableOpacity>
                <Text style={styles.zoomTxt}>{toFa(Math.round(zoom * 100))}%</Text>
                <TouchableOpacity activeOpacity={0.85} style={styles.ctrlBtn} onPress={() => changeZoom(zoom + 0.15)} accessibilityLabel={t('kav_zoom_in')}>
                  <Text style={styles.ctrlTxt}>+</Text>
                </TouchableOpacity>
                <View style={styles.ctrlGap} />
                <TouchableOpacity activeOpacity={0.85} style={styles.ctrlBtn} onPress={() => setRotation(r => r - 15)} accessibilityLabel={t('kav_rotate_left')}>
                  <Text style={styles.ctrlTxt}>↺</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.85} style={styles.ctrlBtn} onPress={() => setRotation(r => r + 15)} accessibilityLabel={t('kav_rotate_right')}>
                  <Text style={styles.ctrlTxt}>↻</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.85} style={styles.ctrlBtn} onPress={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                  setRotation(0);
                }} accessibilityLabel={t('kav_reset')}>
                  <Text style={styles.ctrlTxt}>⟲</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.footerRow}>
                <TouchableOpacity activeOpacity={0.85} style={styles.ghostBtn} onPress={() => setStep('select')}>
                  <Text style={styles.ghostBtnTxt}>{t('kav_presets_btn')}</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.85} style={styles.ghostBtn} onPress={() => void pickPhoto()}>
                  <Text style={styles.ghostBtnTxt}>{t('kav_other_photo')}</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.88} disabled={busy} style={[styles.goldBtn, styles.footerGold, busy && { opacity: 0.6 }]} onPress={() => void confirmCrop()}>
                  {busy ? <ActivityIndicator size="small" color="#2b1803" /> : <Text style={styles.goldBtnTxt}>{t('kav_save')}</Text>}
                </TouchableOpacity>
              </View>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#07261f',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.45)',
    overflow: 'hidden'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212,175,55,0.25)',
    backgroundColor: '#0a2f27'
  },
  title: {
    color: '#f5d87d',
    fontSize: 14,
    fontWeight: '900'
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#08241d',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  closeTxt: {
    color: '#d9c79b',
    fontSize: 13,
    fontWeight: '900'
  },
  body: {
    padding: 14,
    gap: 12
  },
  hint: {
    color: '#c7d9ea',
    fontSize: 11.5,
    lineHeight: 18,
    textAlign: 'center'
  },
  presetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8
  },
  presetBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.25)',
    backgroundColor: '#061d22'
  },
  presetBtnActive: {
    borderColor: '#f5d87d',
    backgroundColor: 'rgba(18,72,60,0.8)'
  },
  presetRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    padding: 2.5,
    borderWidth: 2,
    borderColor: '#d4af37',
    alignItems: 'center',
    justifyContent: 'center'
  },
  presetImg: {
    width: '100%',
    height: '100%',
    borderRadius: 999
  },
  presetCheck: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: 'rgba(11,42,34,0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  presetCheckTxt: {
    color: '#ffe6ac',
    fontSize: 18,
    fontWeight: '900'
  },
  presetLabel: {
    color: '#e8f1fb',
    fontSize: 10.5,
    fontWeight: '700'
  },
  goldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2'
  },
  goldBtnTxt: {
    color: '#2b1803',
    fontSize: 12.5,
    fontWeight: '900'
  },
  emeraldBtn: {
    backgroundColor: '#167963',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2dd4bf'
  },
  emeraldBtnTxt: {
    color: '#fff',
    fontSize: 12.5,
    fontWeight: '900'
  },
  sepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  sepLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(212,175,55,0.25)'
  },
  sepTxt: {
    color: '#9cb4cf',
    fontSize: 11
  },
  stageWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4
  },
  viewport: {
    overflow: 'hidden',
    backgroundColor: '#041216',
    alignItems: 'center',
    justifyContent: 'center'
  },
  circleFrame: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderWidth: 2.5,
    borderColor: '#f5d87d'
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(6,29,34,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.25)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  ctrlBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#0c2d31',
    alignItems: 'center',
    justifyContent: 'center'
  },
  ctrlTxt: {
    color: '#f4dda6',
    fontSize: 15,
    fontWeight: '900'
  },
  ctrlGap: {
    width: 6
  },
  zoomTxt: {
    color: '#c7d9ea',
    fontSize: 11,
    fontWeight: '800',
    minWidth: 42,
    textAlign: 'center'
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  ghostBtn: {
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: '#072226',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)'
  },
  ghostBtnTxt: {
    color: '#c7d9ea',
    fontSize: 11,
    fontWeight: '800'
  },
  footerGold: {
    flex: 1,
    paddingVertical: 10
  },
  error: {
    color: '#fca5a5',
    fontSize: 11.5,
    textAlign: 'center'
  }
});

export default AvatarCropModal;
