import { useI18n } from "../i18n";
import React, { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { APP_CONFIG } from '../config/env';
import { uiAsset } from '../data/tables';
import { PressFX } from '../components/PressFX';
import type { AssetPrepProgress } from '../data/assetCache';

// Exact aspect ratios of the sliced clean PNG layers (public/assets/ui-g/g-*-clean.png)
const PANEL_CLEAN_RATIO = 589 / 391;
const CREST_CLEAN_RATIO = 352 / 94;
const GOOGLE_BTN_RATIO = 503 / 143;
const GUEST_BTN_RATIO = 464 / 89;
const CHECKBOX_CLEAN_RATIO = 41 / 42;
const VERSION_CLEAN_RATIO = 123 / 54;
export interface LoginAssetSyncState extends AssetPrepProgress {
  ready: boolean;
  error?: string | null;
}
interface LoginScreenProps {
  onLogin: (displayName: string, handle: string) => Promise<void>;
  onGuest: () => void;
  onOpenRules?: () => void;
  assetSync?: LoginAssetSyncState | null;
  onRetryAssets?: () => void;
}
const FRAME_NAT_W = 648;
const FRAME_NAT_H = 1152;
const FRAME_RATIO = FRAME_NAT_W / FRAME_NAT_H; // 0.5625 (9:16)

const LANG_OPTIONS = [
  { code: 'fa', labelKey: 'klang_fa', short: 'FA' },
  { code: 'en', labelKey: 'klang_en', short: 'EN' },
  { code: 'ar', labelKey: 'klang_ar', short: 'AR' },
] as const;

export function LoginScreen({
  onLogin,
  onGuest,
  onOpenRules,
  assetSync = null,
  onRetryAssets
}: LoginScreenProps) {
  const { lang, langLoading, switchLanguage, formatDigits, t } = useI18n();
  const [langModalOpen, setLangModalOpen] = useState(false);
  const win = useWindowDimensions();
  const [boxSize, setBoxSize] = useState<{
    w: number;
    h: number;
  }>({
    w: win.width,
    h: win.height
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
  const logoH = logoW * (600 / 747);
  // Tjoker lockup per language (fa/ar share the Persian lockup, en has its own ribbon)
  const logoAsset = lang === 'en' ? '/ui-g/g-logo-en.webp' : lang === 'ar' ? '/ui-g/g-logo-ar.webp' : '/ui-g/g-logo.webp';
  const castW = uiScaleW * 0.851852;
  const castH = castW * (237 / 552);
  const panelW = uiScaleW * 0.785;
  const panelH = panelW / PANEL_CLEAN_RATIO;
  const crestW = panelW * 0.56;
  const crestH = crestW / CREST_CLEAN_RATIO;
  const gBtnW = panelW * 0.75;
  const gBtnH = gBtnW / GOOGLE_BTN_RATIO;
  const guestBtnW = panelW * 0.715;
  const guestBtnH = guestBtnW / GUEST_BTN_RATIO;
  const verW = Math.max(66, Math.round(panelW * 0.21));
  const verH = verW / VERSION_CLEAN_RATIO;

  // Proportional vertical placement preserving web layering (cast tucks smoothly behind panel top)
  const panelTop = bgFrameTop + bgFrameH * 0.6172;
  const castTop = panelTop - castH * 0.86;
  const logoTop = Math.max(bgFrameTop + bgFrameH * 0.068, castTop - logoH * 1.07);
  const ruleBoxSize = Math.max(18, Math.round(panelW * 0.06));
  const langTop = Math.max(10, Math.min(26, Math.round(logoTop * 0.34)));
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
    setToastMsg(t("k1xxljoz"));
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
      setError(t("kvbmkwk"));
      return;
    }
    if (!handleValid) {
      setError(t("k1rf236w"));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await onLogin(cleanName, `@${cleanHandle}`);
      setAuthModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("kshdlqj"));
    } finally {
      setLoading(false);
    }
  };
  return <View style={styles.root} onLayout={e => {
    const {
      width,
      height
    } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setBoxSize({
      w: width,
      h: height
    });
  }}>
      {/* Deep royal navy backdrop for ultra-wide viewports */}
      <Image source={{
      uri: uiAsset('/ui-g/psd-bg.webp'),
      cache: 'force-cache'
    }} style={{
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0
    }} resizeMode="cover" />

      {/* Full-fit ornate palace arch background (g-frame.png 648x1152, true 9:16 aspect ratio) */}
      <Image source={{
      uri: uiAsset('/ui-g/g-frame.webp'),
      cache: 'force-cache'
    }} style={[styles.abs, {
      left: bgFrameLeft,
      top: bgFrameTop,
      width: bgFrameW,
      height: bgFrameH
    }]} resizeMode="cover" />

      {/* Brand logo (Tjoker lockup, 747x600) */}
      <Image source={{
      uri: uiAsset(logoAsset),
      cache: 'force-cache'
    }} style={[styles.abs, {
      left: (W - logoW) / 2,
      top: logoTop,
      width: logoW,
      height: logoH,
      zIndex: 4
    }]} resizeMode="contain" />

      {/* Characters / Cast artwork (.gate-cast, true 552x237 aspect ratio) */}
      <Image source={{
      uri: uiAsset('/ui-g/g-cast.webp'),
      cache: 'force-cache'
    }} style={[styles.abs, {
      left: (W - castW) / 2,
      top: castTop,
      width: castW,
      height: castH,
      zIndex: 2
    }]} resizeMode="contain" />

      {/* Top-center language switcher pill (centered above logo, never stuck on screen edge) */}
      <View pointerEvents="box-none" style={[styles.langCenterWrap, { top: langTop }]}>
        <TouchableOpacity
          activeOpacity={0.84}
          onPress={() => setLangModalOpen(true)}
          style={styles.langPill}
          accessibilityLabel={t('klang_select_title')}
        >
          {langLoading ? (
            <ActivityIndicator size="small" color="#f5d87d" />
          ) : (
            <Text style={styles.langPillIcon}>🌐</Text>
          )}
          <Text style={styles.langPillText}>
            {t(`klang_${lang}`)}
          </Text>
          <Text style={styles.langPillCaret}>▾</Text>
        </TouchableOpacity>
      </View>

      {/* Layered Blank PNG Login Panel + Real Translatable Texts (logo untouched) */}
      <View style={[styles.abs, {
        left: (W - panelW) / 2,
        top: panelTop,
        width: panelW,
        zIndex: 3,
        alignItems: 'center',
      }]}>
        {/* Main ornate blank panel frame */}
        <View style={{ width: panelW, height: panelH, position: 'relative', alignItems: 'center' }}>
          <Image
            source={{ uri: uiAsset('/ui-g/g-panel-clean.webp'), cache: 'force-cache' }}
            style={styles.full}
            resizeMode="contain"
          />

          {/* Top title crest plaque centered vertically on the panel's top gold border (0.0524 * panelH) */}
          <View
            pointerEvents="none"
            style={[
              styles.crestOverlay,
              {
                width: crestW,
                height: crestH,
                top: Math.round(panelH * 0.0524 - crestH * 0.495),
                left: (panelW - crestW) / 2,
              },
            ]}
          >
            <Image
              source={{ uri: uiAsset('/ui-g/g-crest-clean.webp'), cache: 'force-cache' }}
              style={styles.full}
              resizeMode="contain"
            />
            <View style={styles.crestTextWrap}>
              <Text
                numberOfLines={1}
                style={[styles.topCrestTxt, { fontSize: Math.max(13.5, Math.min(20, panelW * 0.058)) }]}
              >
                {t('klogin_panel_title')}
              </Text>
            </View>
          </View>

          {/* Controls stack inside the blank panel */}
          <View style={[styles.panelInnerStack, { paddingTop: Math.max(20, Math.round(panelH * 0.155)) }]}>
            {/* Google Sign-In Button (sliced rainbow PNG with baked crisp G emblem) */}
            <PressFX
              onPress={handleGooglePress}
              hoverGlow
              hoverScale={1.016}
              hoverInset={{ left: '5%', right: '5%', top: '13%', bottom: '14%' }}
              accessibilityLabel={t('klogin_btn_google')}
              radius={10}
              style={{
                width: gBtnW,
                height: gBtnH,
                opacity: rulesAccepted ? 1 : 0.58,
              }}
            >
              <Image
                source={{ uri: uiAsset('/ui-g/g-btn-google-clean.webp'), cache: 'force-cache' }}
                style={styles.full}
                resizeMode="contain"
              />
              {/* Label centered strictly inside the rainbow span (right of white G cap) */}
              <View pointerEvents="none" style={styles.googleTxtZone}>
                <Text
                  numberOfLines={1}
                  style={[styles.googleBtnTxt, { fontSize: Math.max(12, Math.min(17.5, gBtnW * 0.068)) }]}
                >
                  {t('klogin_btn_google')}
                </Text>
              </View>
            </PressFX>

            {/* Guest Sign-In Button (sliced slate-blue PNG) */}
            <PressFX
              onPress={handleGuestPress}
              hoverGlow
              hoverScale={1.016}
              hoverInset={{ left: '2%', right: '2%', top: '7%', bottom: '15%' }}
              accessibilityLabel={t('klogin_btn_guest')}
              radius={8}
              style={{
                width: guestBtnW,
                height: guestBtnH,
                marginTop: Math.max(2, panelH * 0.014),
                opacity: rulesAccepted ? 1 : 0.58,
              }}
            >
              <Image
                source={{ uri: uiAsset('/ui-g/g-btn-guest-clean.webp'), cache: 'force-cache' }}
                style={styles.full}
                resizeMode="contain"
              />
              <View pointerEvents="none" style={styles.guestTxtZone}>
                <Text
                  numberOfLines={1}
                  style={[styles.guestBtnTxt, { fontSize: Math.max(11.5, Math.min(16, guestBtnW * 0.066)) }]}
                >
                  {t('klogin_btn_guest')}
                </Text>
              </View>
            </PressFX>

            {/* Checkbox PNG + inline sentence where ONLY the orange word opens RulesModal */}
            <View
              style={[
                styles.rulesRow,
                {
                  flexDirection: lang === 'en' ? 'row' : 'row-reverse',
                  marginTop: Math.max(5, Math.round(panelH * 0.036)),
                  maxWidth: panelW * 0.9,
                },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setRulesAccepted(v => !v)}
                style={[
                  styles.rulesBoxImgWrap,
                  pulseTarget && styles.rulesBoxPulse,
                  {
                    width: ruleBoxSize,
                    height: Math.round(ruleBoxSize / CHECKBOX_CLEAN_RATIO),
                  },
                ]}
                accessibilityLabel={t('klogin_rules_link')}
              >
                <Image
                  source={{ uri: uiAsset('/ui-g/g-checkbox-clean.webp'), cache: 'force-cache' }}
                  style={styles.full}
                  resizeMode="contain"
                />
                {rulesAccepted ? (
                  <View pointerEvents="none" style={styles.rulesCheckInnerFill}>
                    <Text style={[styles.rulesCheckOverlay, { fontSize: Math.max(12, ruleBoxSize * 0.72) }]}>✔</Text>
                  </View>
                ) : null}
              </TouchableOpacity>

              <View
                style={[
                  styles.rulesSentenceWrap,
                  { flexDirection: lang === 'en' ? 'row' : 'row-reverse' },
                ]}
              >
                {t('klogin_rules_prefix').trim() ? (
                  <Text
                    style={[
                      styles.rulesSentence,
                      { fontSize: Math.max(11.8, Math.min(14.8, panelW * 0.041)) },
                    ]}
                  >
                    {t('klogin_rules_prefix').trim()}
                  </Text>
                ) : null}
                <TouchableOpacity
                  activeOpacity={0.72}
                  onPress={() => {
                    if (onOpenRules) onOpenRules();
                  }}
                  accessibilityLabel={t('klogin_rules_link')}
                  style={styles.rulesOrangeBtn}
                >
                  <Text
                    style={[
                      styles.rulesOrangeLink,
                      { fontSize: Math.max(11.8, Math.min(14.8, panelW * 0.041)) },
                    ]}
                  >
                    {t('klogin_rules_link')}
                  </Text>
                </TouchableOpacity>
                {t('klogin_rules_suffix').trim() ? (
                  <Text
                    style={[
                      styles.rulesSentence,
                      { fontSize: Math.max(11.8, Math.min(14.8, panelW * 0.041)) },
                    ]}
                  >
                    {t('klogin_rules_suffix').trim()}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>

          {/* Bottom-right version badge plaque centered vertically on the panel's bottom gold border (0.9092 * panelH) */}
          <View
            style={[
              styles.versionBadgeImgWrap,
              {
                width: verW,
                height: verH,
                right: Math.round(panelW * 0.085),
                top: Math.round(panelH * 0.9092 - verH * 0.454),
              },
            ]}
            pointerEvents="none"
          >
            <Image
              source={{ uri: uiAsset('/ui-g/g-version-clean.webp'), cache: 'force-cache' }}
              style={styles.full}
              resizeMode="contain"
            />
            <View style={styles.versionBadgeTextWrap}>
              <Text style={[styles.versionBadgeTxt, { fontSize: Math.max(9.5, verH * 0.37) }]}>
                {t('klogin_version_badge', { a0: APP_CONFIG.APP_VERSION_NAME })}
              </Text>
            </View>
          </View>
        </View>

        {/* Bottom gold tagline directly beneath the panel */}
        <Text
          numberOfLines={2}
          style={[
            styles.taglineTxt,
            {
              fontSize: Math.max(12, Math.min(15, panelW * 0.042)),
              marginTop: Math.max(12, Math.round(panelH * 0.062)),
            },
          ]}
        >
          {t('klogin_tagline')}
        </Text>
      </View>

      {/* Subtle background asset download indicator — disappears automatically when complete */}
      {assetSync && !assetSync.ready ? (
        <View style={styles.bgSyncWrap} pointerEvents={assetSync.error ? 'auto' : 'none'}>
          {assetSync.error ? (
            <View style={styles.bgSyncRow}>
              <Text style={styles.bgSyncErrTxt} numberOfLines={1}>{t('klogin_sync_err')}</Text>
              {onRetryAssets ? (
                <TouchableOpacity activeOpacity={0.8} onPress={onRetryAssets} style={styles.bgSyncRetryBtn}>
                  <Text style={styles.bgSyncRetryTxt}>{t('kboot_retry')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (() => {
            const pct = assetSync.total > 0 ? Math.min(100, Math.round((assetSync.done / assetSync.total) * 100)) : 0;
            return (
              <View style={styles.bgSyncInner}>
                <View style={styles.bgSyncRow}>
                  <Text style={styles.bgSyncPct}>
                    {assetSync.total > 0 ? `${formatDigits(pct)}%` : '...'}
                  </Text>
                  <Text style={styles.bgSyncTxt} numberOfLines={1}>
                    {assetSync.total > 0
                      ? t('klogin_sync_prog', { a0: formatDigits(assetSync.done), a1: formatDigits(assetSync.total) })
                      : t('klogin_sync_check')}
                  </Text>
                </View>
                <View style={styles.bgSyncTrack}>
                  <View style={[styles.bgSyncFill, { width: `${Math.max(assetSync.total > 0 ? 4 : 18, pct)}%` }]} />
                </View>
              </View>
            );
          })()}
        </View>
      ) : null}

      {/* Language Picker Modal */}
      <Modal visible={langModalOpen} transparent animationType="fade" onRequestClose={() => setLangModalOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setLangModalOpen(false)} style={styles.langBackdrop}>
          <View style={styles.langCard}>
            <Text style={styles.langCardTitle}>{t('klang_select_title')}</Text>
            {LANG_OPTIONS.map((opt) => {
              const active = lang === opt.code;
              return (
                <TouchableOpacity
                  key={opt.code}
                  activeOpacity={0.85}
                  onPress={async () => {
                    setLangModalOpen(false);
                    await switchLanguage(opt.code);
                  }}
                  style={[styles.langOptionRow, active && styles.langOptionRowActive]}
                >
                  <Text style={[styles.langOptionShort, active && { color: '#1b1102' }]}>{opt.short}</Text>
                  <Text style={[styles.langOptionLabel, active && { color: '#1b1102' }]}>{t(opt.labelKey)}</Text>
                  <Text style={[styles.langOptionCheck, active && { color: '#1b1102' }]}>{active ? '✓' : ''}</Text>
                </TouchableOpacity>
              );
            })}
            {langLoading ? (
              <Text style={styles.langSyncHint}>{t('klang_syncing')}</Text>
            ) : null}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Warning Toast matching web .gate-toast */}
      {toastMsg ? <View style={styles.toast}>
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View> : null}

      {/* Account Login / Registration Modal matching web .hsheet .hcard */}
      <Modal visible={authModalOpen} transparent animationType="fade" onRequestClose={() => setAuthModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <ScrollView
            contentContainerStyle={styles.modalScrollContent}
            showsVerticalScrollIndicator={false}
            {...({ keyboardShouldPersistTaps: 'handled' } as Record<string, unknown>)}
          >
            <View testID="kb-lift" style={styles.modalCard}>
              <View style={[styles.modalHeader, { flexDirection: lang === 'en' ? 'row-reverse' : 'row' }]}>
                <TouchableOpacity onPress={() => setAuthModalOpen(false)} style={styles.closeBtn} activeOpacity={0.8}>
                  <Text style={styles.closeBtnText}>✕</Text>
                </TouchableOpacity>
                <View style={{ flex: 1, alignItems: lang === 'en' ? 'flex-start' : 'flex-end' }}>
                  <Text style={[styles.modalTitle, { textAlign: lang === 'en' ? 'left' : 'right' }]}>{t("kkg25ej")}</Text>
                  <Text style={[styles.modalSub, { textAlign: lang === 'en' ? 'left' : 'right' }]}>{t("k3yuzvx")}</Text>
                </View>
              </View>

              <Text style={[styles.label, { textAlign: lang === 'en' ? 'left' : 'right' }]}>{t("kbb836d")}</Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                placeholder={t("k1h9dtxs")}
                placeholderTextColor="rgba(255,255,255,0.34)"
                style={[styles.input, { textAlign: lang === 'en' ? 'left' : 'right' }]}
              />

              <Text style={[styles.label, { textAlign: lang === 'en' ? 'left' : 'right' }]}>{t("kgij55v")}</Text>
              <View style={styles.handleInputWrap}>
                <Text style={styles.handleAt}>@</Text>
                <TextInput
                  value={cleanHandle}
                  onChangeText={val => setHandle(val.replace(/^@/, ''))}
                  placeholder="milad_sh"
                  placeholderTextColor="rgba(255,255,255,0.34)"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.handleInput}
                />
              </View>
              <View style={[styles.hintRow, { flexDirection: lang === 'en' ? 'row-reverse' : 'row', justifyContent: 'flex-end' }]}>
                <Text style={[styles.hintText, { textAlign: lang === 'en' ? 'left' : 'right' }, handleValid && styles.hintTextOk]}>
                  {handleValid ? t("k1j518je") : t("ksg4ftu")}
                </Text>
                <Text style={[styles.hintIcon, handleValid && styles.hintIconOk]}>
                  {handleValid ? '✓' : '○'}
                </Text>
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <View style={[styles.modalActions, { flexDirection: lang === 'en' ? 'row-reverse' : 'row' }]}>
                <PressFX onPress={() => setAuthModalOpen(false)} hoverGlow hoverScale={1.015} style={styles.backBtn} radius={12}>
                  <View style={styles.modalBtnInner} pointerEvents="none">
                    <Text numberOfLines={1} style={styles.backBtnText}>{t("k1h3bscs")}</Text>
                  </View>
                </PressFX>
                <PressFX
                  disabled={loading || !handleValid}
                  onPress={() => void submit()}
                  hoverGlow={handleValid && !loading}
                  hoverScale={1.015}
                  style={[styles.primaryBtn, (!handleValid || loading) && styles.primaryBtnDisabled]}
                  radius={12}
                >
                  <View style={styles.modalBtnInner} pointerEvents="none">
                    {loading ? (
                      <ActivityIndicator color="#2b1803" />
                    ) : (
                      <Text
                        numberOfLines={1}
                        style={[styles.primaryBtnText, !handleValid && { color: 'rgba(255,255,255,0.48)' }]}
                      >
                        {t("k1r16qdg")}
                      </Text>
                    )}
                  </View>
                </PressFX>
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000a14',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  abs: {
    position: 'absolute'
  },
  full: {
    width: '100%',
    height: '100%'
  },
  langCenterWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 12,
    alignItems: 'center',
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(5, 22, 18, 0.86)',
    borderWidth: 1.2,
    borderColor: 'rgba(240, 203, 114, 0.58)',
  },
  langPillIcon: {
    fontSize: 12,
  },
  langPillText: {
    color: '#f6df9d',
    fontSize: 11.5,
    fontWeight: '800',
  },
  langPillCaret: {
    color: '#e8c65a',
    fontSize: 10,
    fontWeight: '900',
  },
  langBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 6, 12, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  langCard: {
    width: '100%',
    maxWidth: 280,
    backgroundColor: '#07241d',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(232, 198, 90, 0.6)',
    padding: 16,
    gap: 8,
  },
  langCardTitle: {
    color: '#f5d87d',
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: 4,
  },
  langOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
  },
  langOptionRowActive: {
    backgroundColor: '#e8c65a',
    borderColor: '#fff5d6',
  },
  langOptionShort: {
    color: '#d4af37',
    fontSize: 11,
    fontWeight: '900',
    width: 28,
  },
  langOptionLabel: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: '800',
    flex: 1,
    textAlign: 'center',
  },
  langOptionCheck: {
    color: '#f5d87d',
    fontSize: 14,
    fontWeight: '900',
    width: 20,
    textAlign: 'center',
  },
  langSyncHint: {
    color: '#a7f3d0',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },
  crestOverlay: {
    position: 'absolute',
    zIndex: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crestTextWrap: {
    position: 'absolute',
    left: '13%',
    right: '13%',
    top: '8%',
    bottom: '8%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCrestTxt: {
    color: '#f6d88b',
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  panelInnerStack: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
  },
  googleTxtZone: {
    position: 'absolute',
    left: '23.5%',
    right: '7.5%',
    top: '13%',
    bottom: '14%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnTxt: {
    color: '#ffffff',
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1.5 },
    textShadowRadius: 3,
  },
  guestTxtZone: {
    position: 'absolute',
    left: '6%',
    right: '6%',
    top: '8%',
    bottom: '15%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestBtnTxt: {
    color: '#f8fafc',
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.72)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  rulesRow: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  rulesBoxImgWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesCheckInnerFill: {
    position: 'absolute',
    left: '17%',
    right: '17%',
    top: '14%',
    bottom: '20%',
    borderRadius: 4,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesCheckOverlay: {
    color: '#ffffff',
    fontWeight: '900',
    textShadowColor: 'rgba(0, 40, 24, 0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    lineHeight: 16,
  },
  rulesSentenceWrap: {
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    gap: 4,
  },
  rulesSentence: {
    color: '#f1f5f9',
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 20,
  },
  rulesOrangeBtn: {
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  rulesOrangeLink: {
    color: '#f5a623',
    fontWeight: '900',
    textDecorationLine: 'underline',
    lineHeight: 20,
  },
  versionBadgeImgWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 7,
  },
  versionBadgeTextWrap: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    top: '8%',
    bottom: '16%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  versionBadgeTxt: {
    color: '#f5e1ab',
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  taglineTxt: {
    color: '#e5be6d',
    fontWeight: '800',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    paddingHorizontal: 10,
  },
  rulesBox: {
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent'
  },
  rulesBoxChecked: {
    backgroundColor: '#f0cb72',
    borderWidth: 1,
    borderColor: '#fff5d6',
    shadowColor: '#ffc962',
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: {
      width: 0,
      height: 0
    }
  },
  rulesBoxPulse: {
    borderWidth: 2,
    borderColor: '#ffcf66',
    backgroundColor: 'rgba(255, 207, 102, 0.28)'
  },
  rulesCheck: {
    color: '#3a2606',
    fontSize: 10,
    fontWeight: '900',
    lineHeight: 11
  },
  bgSyncWrap: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(2, 16, 13, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(232, 198, 90, 0.28)',
    zIndex: 10,
  },
  bgSyncInner: {
    gap: 4,
  },
  bgSyncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bgSyncTxt: {
    color: 'rgba(226, 240, 233, 0.88)',
    fontSize: 10,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  bgSyncPct: {
    color: '#f5d87d',
    fontSize: 10,
    fontWeight: '900',
  },
  bgSyncTrack: {
    width: '100%',
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  bgSyncFill: {
    height: '100%',
    backgroundColor: '#e8c65a',
    borderRadius: 2,
  },
  bgSyncErrTxt: {
    color: '#fca5a5',
    fontSize: 10,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  bgSyncRetryBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: 'rgba(232, 198, 90, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.55)',
  },
  bgSyncRetryTxt: {
    color: '#fef08a',
    fontSize: 9.5,
    fontWeight: '800',
  },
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
    alignItems: 'center'
  },
  toastText: {
    color: '#ffe7b4',
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center'
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 6, 12, 0.8)',
    paddingHorizontal: 18,
    paddingVertical: 16
  },
  modalScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#07241d',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.6)',
    padding: 18,
    gap: 8
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.25)',
    paddingBottom: 10,
    marginBottom: 4,
    gap: 10
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#08241d',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  closeBtnText: {
    color: '#d9c79b',
    fontSize: 13.5,
    fontWeight: '900'
  },
  modalTitle: {
    color: '#f5d87d',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'right'
  },
  modalSub: {
    color: 'rgba(217, 199, 155, 0.82)',
    fontSize: 11,
    textAlign: 'right',
    marginTop: 2
  },
  label: {
    color: '#d9c79b',
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'right',
    marginTop: 4
  },
  input: {
    backgroundColor: '#041812',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 14
  },
  handleInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#041812',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 6
  },
  handleAt: {
    color: '#d4af37',
    fontSize: 15,
    fontWeight: '900'
  },
  handleInput: {
    flex: 1,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 14,
    textAlign: 'left'
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
    marginTop: 2
  },
  hintText: {
    color: 'rgba(217, 199, 155, 0.72)',
    fontSize: 11,
    flexShrink: 1
  },
  hintTextOk: {
    color: '#6ee7b7'
  },
  hintIcon: {
    color: 'rgba(255,255,255,0.3)',
    fontSize: 12,
    fontWeight: '900'
  },
  hintIconOk: {
    color: '#34d399'
  },
  error: {
    color: '#ff7b70',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12
  },
  modalBtnInner: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14
  },
  backBtn: {
    minWidth: 96,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    backgroundColor: '#08241d',
    overflow: 'hidden'
  },
  backBtnText: {
    color: '#d9c79b',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center'
  },
  primaryBtn: {
    flex: 1,
    height: 46,
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#fff0d2',
    overflow: 'hidden'
  },
  primaryBtnDisabled: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: 'rgba(255,255,255,0.18)'
  },
  primaryBtnText: {
    color: '#2b1803',
    fontSize: 14.5,
    fontWeight: '900',
    textAlign: 'center'
  }
});
