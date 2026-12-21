import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { uiAsset } from '../data/tables';

interface LoginScreenProps {
  onLogin: (displayName: string, handle: string) => Promise<void>;
  onGuest: () => void;
}

const FRAME_NAT_W = 648;
const FRAME_NAT_H = 1152;
const FRAME_RATIO = FRAME_NAT_W / FRAME_NAT_H; // 0.5625 (9:16)

export function LoginScreen({ onLogin, onGuest }: LoginScreenProps) {
  const win = useWindowDimensions();
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({
    w: win.width,
    h: win.height,
  });

  const W = boxSize.w > 0 ? boxSize.w : win.width;
  const H = boxSize.h > 0 ? boxSize.h : win.height;

  // Background palace arch (g-frame.png 648x1152):
  // - On tall/narrow portrait screens (W < H * 9/16): cover screen edge-to-edge using height so no black gaps appear.
  // - On wider screens (tablet/desktop): fill 100% height cleanly centered inside psd-bg.png backdrop.
  const bgFrameH = W < H * FRAME_RATIO ? Math.max(H, W / FRAME_RATIO) : H;
  const bgFrameW = bgFrameH * FRAME_RATIO;
  const bgFrameLeft = (W - bgFrameW) / 2;
  const bgFrameTop = (H - bgFrameH) / 2;

  // Foreground item width scale: clamps cleanly inside viewport width so g-cast/g-logo/g-panel never clip or distort
  const uiScaleW = Math.min(bgFrameW, W / 0.88);
  const logoW = uiScaleW * 0.771605;
  const logoH = logoW * (374 / 500);
  const castW = uiScaleW * 0.851852;
  const castH = castW * (237 / 552);
  const panelW = uiScaleW * 0.759259;
  const panelH = panelW * (381 / 492);

  // Proportional vertical placement preserving web layering (cast tucks smoothly behind panel top)
  const panelTop = bgFrameTop + bgFrameH * 0.6172;
  const castTop = panelTop - castH * 0.86;
  const logoTop = Math.max(bgFrameTop + bgFrameH * 0.068, castTop - logoH * 1.07);
  const ruleBoxSize = Math.max(13, Math.round(panelW * 0.052));

  const [rulesAccepted, setRulesAccepted] = useState(true);
  const [pulseTarget, setPulseTarget] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cleanHandle = handle.replace(/^@/, '').trim();
  const handleValid = /^[A-Za-z0-9_]{5,24}$/.test(cleanHandle);

  const triggerRulesWarning = () => {
    setToastMsg('لطفاً ابتدا تیک قوانین بازی عادلانه را فعال کنید.');
    setPulseTarget(true);
    setTimeout(() => setPulseTarget(false), 1100);
    setTimeout(() => setToastMsg(null), 2400);
  };

  const handleGooglePress = () => {
    if (!rulesAccepted) {
      triggerRulesWarning();
      return;
    }
    setError(null);
    setAuthModalOpen(true);
  };

  const handleGuestPress = () => {
    if (!rulesAccepted) {
      triggerRulesWarning();
      return;
    }
    onGuest();
  };

  const submit = async () => {
    const cleanName = displayName.trim();
    if (!cleanName) {
      setError('نام نمایشی را وارد کنید.');
      return;
    }
    if (!handleValid) {
      setError('شناسه کاربری باید ۵ تا ۲۴ کاراکتر انگلیسی، عدد یا _ باشد.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onLogin(cleanName, `@${cleanHandle}`);
      setAuthModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ورود به سرور ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) setBoxSize({ w: width, h: height });
      }}
    >
      {/* Deep royal navy backdrop for ultra-wide viewports */}
      <Image
        source={{ uri: uiAsset('/ui-g/psd-bg.png'), cache: 'force-cache' }}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        resizeMode="cover"
      />

      {/* Full-fit ornate palace arch background (g-frame.png 648x1152, true 9:16 aspect ratio) */}
      <Image
        source={{ uri: uiAsset('/ui-g/g-frame.png'), cache: 'force-cache' }}
        style={[
          styles.abs,
          {
            left: bgFrameLeft,
            top: bgFrameTop,
            width: bgFrameW,
            height: bgFrameH,
          },
        ]}
        resizeMode="cover"
      />

      {/* Brand logo (.gate-logo, true 500x374 aspect ratio) */}
      <Image
        source={{ uri: uiAsset('/ui-g/g-logo.png'), cache: 'force-cache' }}
        style={[
          styles.abs,
          {
            left: (W - logoW) / 2,
            top: logoTop,
            width: logoW,
            height: logoH,
            zIndex: 4,
          },
        ]}
        resizeMode="contain"
      />

      {/* Characters / Cast artwork (.gate-cast, true 552x237 aspect ratio) */}
      <Image
        source={{ uri: uiAsset('/ui-g/g-cast.png'), cache: 'force-cache' }}
        style={[
          styles.abs,
          {
            left: (W - castW) / 2,
            top: castTop,
            width: castW,
            height: castH,
            zIndex: 2,
          },
        ]}
        resizeMode="contain"
      />

      {/* Bottom Panel (.gate-panel, true 492x381 aspect ratio) */}
      <View
        style={[
          styles.abs,
          {
            left: (W - panelW) / 2,
            top: panelTop,
            width: panelW,
            height: panelH,
            zIndex: 3,
          },
        ]}
      >
        <Image
          source={{ uri: uiAsset('/ui-g/g-panel.png'), cache: 'force-cache' }}
          style={{ position: 'absolute', left: 0, top: 0, width: panelW, height: panelH }}
          resizeMode="contain"
        />

        <TouchableOpacity
          activeOpacity={rulesAccepted ? 0.85 : 0.65}
          onPress={handleGooglePress}
          style={[
            styles.abs,
            {
              left: '7.52%',
              top: '22.05%',
              width: '84.96%',
              height: '24.41%',
              opacity: rulesAccepted ? 1 : 0.58,
            },
          ]}
        >
          <Image
            source={{ uri: uiAsset('/ui-g/g-btn-google.png'), cache: 'force-cache' }}
            style={styles.full}
            resizeMode="contain"
          />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={rulesAccepted ? 0.85 : 0.65}
          onPress={handleGuestPress}
          style={[
            styles.abs,
            {
              left: '10.77%',
              top: '49.61%',
              width: '78.46%',
              height: '16.54%',
              opacity: rulesAccepted ? 1 : 0.58,
            },
          ]}
        >
          <Image
            source={{ uri: uiAsset('/ui-g/g-btn-guest.png'), cache: 'force-cache' }}
            style={styles.full}
            resizeMode="contain"
          />
        </TouchableOpacity>

        {/* Exact web-matched rules acceptance checkbox hit area */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => setRulesAccepted((v) => !v)}
          style={[
            styles.abs,
            {
              left: '39.6%',
              top: '66.6%',
              width: '38.6%',
              height: '14.2%',
              zIndex: 4,
            },
          ]}
        />
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setRulesAccepted((v) => !v)}
          style={[
            styles.abs,
            styles.rulesBox,
            rulesAccepted && styles.rulesBoxChecked,
            pulseTarget && styles.rulesBoxPulse,
            {
              left: panelW * 0.706,
              top: panelH * 0.706,
              width: ruleBoxSize,
              height: ruleBoxSize,
              zIndex: 6,
            },
          ]}
        >
          {rulesAccepted ? (
            <Text style={[styles.rulesCheck, { fontSize: Math.max(8, ruleBoxSize * 0.68) }]}>✔</Text>
          ) : null}
        </TouchableOpacity>
      </View>

      {/* Warning Toast matching web .gate-toast */}
      {toastMsg ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View>
      ) : null}

      {/* Account Login / Registration Modal matching web .hsheet .hcard */}
      <Modal
        visible={authModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAuthModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <TouchableOpacity
                onPress={() => setAuthModalOpen(false)}
                style={styles.closeBtn}
              >
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text style={styles.modalTitle}>ورود / ثبت‌نام در شاه شلم</Text>
                <Text style={styles.modalSub}>اطلاعات شما به‌صورت واقعی روی سرور ذخیره می‌شود</Text>
              </View>
            </View>

            <Text style={styles.label}>نام نمایشی</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="مثلاً: میلاد"
              placeholderTextColor="rgba(255,255,255,0.32)"
              style={styles.input}
              textAlign="right"
            />

            <Text style={styles.label}>شناسه یکتا (@handle)</Text>
            <View style={styles.handleInputWrap}>
              <Text style={styles.handleAt}>@</Text>
              <TextInput
                value={cleanHandle}
                onChangeText={(t) => setHandle(t.replace(/^@/, ''))}
                placeholder="milad_sh"
                placeholderTextColor="rgba(255,255,255,0.32)"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.handleInput}
              />
            </View>
            <View style={styles.hintRow}>
              <Text style={[styles.hintText, handleValid && styles.hintTextOk]}>
                {handleValid
                  ? 'شناسه معتبر است و آماده ثبت در سرور می‌باشد'
                  : '۵ تا ۲۴ کاراکتر انگلیسی، عدد یا زیرخط (_)'}
              </Text>
              <Text style={[styles.hintIcon, handleValid && styles.hintIconOk]}>
                {handleValid ? '✓' : '○'}
              </Text>
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setAuthModalOpen(false)}
                style={styles.backBtn}
              >
                <Text style={styles.backBtnText}>‹ بازگشت</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={loading || !handleValid}
                onPress={() => void submit()}
                style={[
                  styles.primaryBtn,
                  (!handleValid || loading) && styles.primaryBtnDisabled,
                ]}
              >
                {loading ? (
                  <ActivityIndicator color="#2b1803" />
                ) : (
                  <Text
                    style={[
                      styles.primaryBtnText,
                      !handleValid && { color: 'rgba(255,255,255,0.45)' },
                    ]}
                  >
                    ورود به باشگاه
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000a14',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  abs: { position: 'absolute' },
  full: { width: '100%', height: '100%' },
  rulesBox: {
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  rulesBoxChecked: {
    backgroundColor: '#f0cb72',
    borderWidth: 1,
    borderColor: '#fff5d6',
    shadowColor: '#ffc962',
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  rulesBoxPulse: {
    borderWidth: 2,
    borderColor: '#ffcf66',
    backgroundColor: 'rgba(255, 207, 102, 0.28)',
  },
  rulesCheck: { color: '#3a2606', fontSize: 10, fontWeight: '900', lineHeight: 11 },
  toast: {
    position: 'absolute',
    bottom: 24,
    left: 20,
    right: 20,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(255, 206, 116, 0.65)',
    backgroundColor: 'rgba(7, 19, 34, 0.96)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  toastText: { color: '#ffe7b4', fontSize: 12.5, fontWeight: '800', textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 6, 12, 0.8)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#07241d',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.6)',
    padding: 18,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.25)',
    paddingBottom: 10,
    marginBottom: 4,
    gap: 10,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#08241d',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { color: '#d9c79b', fontSize: 13, fontWeight: '900' },
  modalTitle: { color: '#f5d87d', fontSize: 16, fontWeight: '900', textAlign: 'right' },
  modalSub: { color: 'rgba(217, 199, 155, 0.82)', fontSize: 10.5, textAlign: 'right', marginTop: 2 },
  label: { color: '#d9c79b', fontSize: 12, fontWeight: '700', textAlign: 'right', marginTop: 4 },
  input: {
    backgroundColor: '#041812',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 14,
  },
  handleInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#041812',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 6,
  },
  handleAt: { color: '#d4af37', fontSize: 15, fontWeight: '900' },
  handleInput: {
    flex: 1,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 14,
    textAlign: 'left',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    marginTop: 2,
  },
  hintText: { color: 'rgba(217, 199, 155, 0.72)', fontSize: 10.5 },
  hintTextOk: { color: '#6ee7b7' },
  hintIcon: { color: 'rgba(255,255,255,0.3)', fontSize: 12, fontWeight: '900' },
  hintIconOk: { color: '#34d399' },
  error: { color: '#ff7b70', fontSize: 11.5, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  backBtn: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.32)',
    backgroundColor: '#08241d',
  },
  backBtnText: { color: '#d9c79b', fontSize: 12, fontWeight: '800' },
  primaryBtn: {
    flex: 1,
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2',
  },
  primaryBtnDisabled: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: 'rgba(255,255,255,0.15)',
  },
  primaryBtnText: { color: '#2b1803', fontSize: 13.5, fontWeight: '900' },
});
