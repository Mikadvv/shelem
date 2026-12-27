import { t } from "../i18n";
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { createCustomTable, fetchPublicTables, fetchRoomsSummary, joinCustomTable, type ServerTablePayload } from '../api/client';
import { OFFICIAL_HOKM_TABLES, OFFICIAL_TABLES, uiAsset } from '../data/tables';
import { formatCoins, formatUsdt, toFa } from '../theme';
import { TwoPieceHeaderFrame } from '../components/TwoPieceHeaderFrame';
import type { GameType, TableTier, TierSummary, TransactionItem, UserAccount } from '../types';
interface TablesScreenProps {
  user: UserAccount;
  onEnterTier: (tier: TableTier) => Promise<void>;
  onJoinCode: (code: string, password?: string) => Promise<void>;
  onStartPractice: () => void;
  onOpenWallet: () => void;
  onOpenSettings?: () => void;
  onWalletUpdated?: (coins: number, usdt: number, txs: TransactionItem[]) => void;
  onRequestAuth: () => void;
  onBack: () => void;
}
const ROW_BADGES = ['مبتدی', 'برنز', 'نقره‌ای', 'طلایی', 'VIP توکر'];
const JOKER_TARGET_SCORES = [400, 650, 700, 900, 1100, 1200];
const CLASSIC_TARGET_SCORES = [300, 500, 700, 900, 1000];
const MEDIA_OPTIONS: Array<{
  id: 'REQUIRED' | 'OPTIONAL' | 'OFF';
  label: string;
}> = [{
  id: 'REQUIRED',
  label: 'دوربین و صوت روشن (الزامی)'
}, {
  id: 'OPTIONAL',
  label: 'دوربین و صوت اختیاری'
}, {
  id: 'OFF',
  label: 'دوربین و صوت خاموش'
}];
const CURRENCY_OPTIONS: Array<{
  id: 'EITHER' | 'COINS' | 'USDT';
  label: string;
}> = [{
  id: 'EITHER',
  label: 'اختیاری (سکه یا توکر)'
}, {
  id: 'COINS',
  label: 'فقط سکه (۱۰٪ / ۱٪ VIP)'
}, {
  id: 'USDT',
  label: 'فقط توکر (۱۰٪ / ۱٪ VIP)'
}];

/** Exact match to web getTableTargetScore in src/data/mockData.ts */
function getTableTargetScore(tierId: string, jokerOnly: boolean): number {
  const tableTargets: Record<string, [number, number]> = {
    starter_joker: [300, 400],
    classic_no_joker: [500, 650],
    pro_joker: [700, 900],
    shah_heavy: [900, 1100],
    vip_usdt: [1000, 1200]
  };
  const pair = tableTargets[tierId];
  if (!pair) return jokerOnly ? 700 : 500;
  return jokerOnly ? pair[1] : pair[0];
}

/** Exact match to web getRowSpriteClass in src/components/TablesScreen.tsx */
function getRowSpritePath(tier: TableTier, idx: number): string {
  if (tier.currency === 'USDT') return '/ui-s/s-row3.webp';
  if (tier.entryFee <= 5) return '/ui-s/s-row1.webp';
  if (tier.entryFee <= 15) return '/ui-s/s-row4.webp';
  if (tier.entryFee <= 50) return '/ui-s/s-row1.webp';
  if (tier.entryFee >= 100) return '/ui-s/s-row2.webp';
  return idx % 2 === 0 ? '/ui-s/s-row1.webp' : '/ui-s/s-row4.webp';
}
function serverTableToTier(srv: ServerTablePayload, isHost: boolean, isVip = false): TableTier {
  const defaultCurrency: 'COINS' | 'USDT' = srv.currencyMode === 'USDT' ? 'USDT' : 'COINS';
  const entryFee = defaultCurrency === 'USDT' ? srv.entryUsdt : srv.entryCoins;
  const feeMul = isVip ? 3.96 : 3.6;
  const mediaLabel = srv.mediaMode === 'REQUIRED' ? t("k1d31qh7") : srv.mediaMode === 'OFF' ? t("kmwzp6l") : t("kks513q");
  const gType: GameType = srv.gameType === 'hokm' ? 'hokm' : 'shelem';
  return {
    id: srv.id,
    gameType: gType,
    targetRounds: gType === 'hokm' ? srv.targetRounds || 7 : undefined,
    title: srv.title,
    subtitle: gType === 'hokm'
      ? `حکم · ۷ دست / ۷ دور · ${mediaLabel}`
      : t("k1l2ke6a", {
          a0: srv.jokerMode ? t("k1uapk85") : t("k1hwjs0e"),
          a1: toFa(srv.targetScore),
          a2: mediaLabel
        }),
    currency: defaultCurrency,
    currencyMode: srv.currencyMode,
    entryFee,
    equivalentCoins: srv.entryCoins,
    equivalentUsdt: srv.entryUsdt,
    prizePool: defaultCurrency === 'USDT' ? Number((srv.entryUsdt * feeMul).toFixed(2)) : Math.round(srv.entryCoins * feeMul),
    jokerMode: gType === 'hokm' ? false : srv.jokerMode,
    requiresCameraMic: srv.mediaMode === 'REQUIRED',
    mediaMode: srv.mediaMode,
    targetScore: gType === 'hokm' ? 7 : srv.targetScore,
    antiCheat: srv.antiCheat,
    inviteCode: srv.inviteCode,
    isHost,
    isCustom: true,
    isPublic: Boolean(srv.isPublic),
    playersOnline: srv.playersOnline ?? 0,
    maxPlayers: srv.maxPlayers ?? 4,
    theme: srv.antiCheat ? 'gold' : 'emerald'
  };
}
export function TablesScreen({
  user,
  onEnterTier,
  onJoinCode,
  onStartPractice,
  onOpenWallet,
  onOpenSettings,
  onWalletUpdated,
  onRequestAuth,
  onBack
}: TablesScreenProps) {
  const win = useWindowDimensions();
  const [boxWidth, setBoxWidth] = useState(0);
  const rawW = boxWidth > 40 ? boxWidth : win.width > 40 ? win.width : 390;
  const W = Math.min(rawW, 460);
  const [selectedGame, setSelectedGame] = useState<GameType>('shelem');
  const [joinOpen, setJoinOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [joiningServer, setJoiningServer] = useState(false);
  const [enteringId, setEnteringId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Custom table form (exact defaults from web)
  const [customGameType, setCustomGameType] = useState<GameType>('shelem');
  const [customTitle, setCustomTitle] = useState(t("k13t4hq5"));
  const [customMediaMode, setCustomMediaMode] = useState<'OPTIONAL' | 'REQUIRED' | 'OFF'>('OPTIONAL');
  const [customJoker, setCustomJoker] = useState(true);
  const [customTargetScore, setCustomTargetScore] = useState(700);
  const [customCurrencyMode, setCustomCurrencyMode] = useState<'COINS' | 'USDT' | 'EITHER'>('EITHER');
  const [customEntryCoins, setCustomEntryCoins] = useState('50');
  const [customEntryUsdt, setCustomEntryUsdt] = useState('1');
  const [customAntiCheat, setCustomAntiCheat] = useState(false);
  const [customIsPublic, setCustomIsPublic] = useState(true);
  const [customPassword, setCustomPassword] = useState('');
  const [creatingTable, setCreatingTable] = useState(false);
  const [createdTableBanner, setCreatedTableBanner] = useState<TableTier | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [tableScope, setTableScope] = useState<'OFFICIAL' | 'PUBLIC'>('OFFICIAL');
  const [publicTables, setPublicTables] = useState<ServerTablePayload[]>([]);
  const [roomSummary, setRoomSummary] = useState<Record<string, TierSummary>>({});

  // Currency choice modal for EITHER-currency tables
  const [pendingCurrencyTier, setPendingCurrencyTier] = useState<TableTier | null>(null);
  const loadAll = async () => {
    const [summaryRes, publicRes] = await Promise.allSettled([fetchRoomsSummary(), fetchPublicTables()]);
    if (summaryRes.status === 'fulfilled') setRoomSummary(summaryRes.value.byTier || {});
    if (publicRes.status === 'fulfilled') setPublicTables(publicRes.value.tables || []);
  };
  useEffect(() => {
    void loadAll();
    const timer = setInterval(() => void loadAll(), 5000);
    return () => clearInterval(timer);
  }, []);
  const feeMul = user.isVip ? 3.96 : 3.6;
  const visibleTiers = (selectedGame === 'hokm' ? OFFICIAL_HOKM_TABLES : OFFICIAL_TABLES).map(tItem => {
    const targetScore = selectedGame === 'hokm' ? 7 : getTableTargetScore(tItem.id, tItem.jokerMode);
    const live = roomSummary[tItem.id];
    const prizePool = tItem.currency === 'USDT' ? Number((tItem.entryFee * feeMul).toFixed(2)) : Math.round(tItem.entryFee * feeMul);
    return {
      ...tItem,
      gameType: selectedGame,
      targetScore,
      targetRounds: selectedGame === 'hokm' ? 7 : undefined,
      playersOnline: live ? live.players : 0,
      maxPlayers: tItem.maxPlayers ?? 4,
      prizePool
    };
  });
  const filteredPublicTables = publicTables.filter(pt => (pt.gameType === 'hokm' ? 'hokm' : 'shelem') === selectedGame);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(cur => cur === msg ? null : cur), 2800);
  };
  const enterSelectedTier = async (tier: TableTier) => {
    setEnteringId(tier.id);
    try {
      await onEnterTier(tier);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("k10wy7bl"));
    } finally {
      setEnteringId(null);
    }
  };
  const launchTableWithCurrencyCheck = (tier: TableTier) => {
    if (tier.currencyMode === 'EITHER') {
      setPendingCurrencyTier(tier);
      return;
    }
    if (tier.currency === 'COINS' && user.coins < tier.entryFee) {
      showToast(t("k1s26fv4", {
        a0: tier.title,
        a1: formatCoins(tier.entryFee)
      }));
      return;
    }
    if (tier.currency === 'USDT' && user.usdt < tier.entryFee) {
      showToast(t("k1v8ncpe", {
        a0: tier.title,
        a1: formatUsdt(tier.entryFee)
      }));
      return;
    }
    void enterSelectedTier(tier);
  };
  const handleRowSelect = (tier: TableTier) => {
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    launchTableWithCurrencyCheck(tier);
  };
  const handleJoinSubmit = async () => {
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    const clean = codeInput.trim().toUpperCase();
    if (clean.length < 4) {
      showToast(t("kl99tpu"));
      return;
    }
    setJoiningServer(true);
    try {
      const res = await joinCustomTable({
        code: clean,
        password: joinPasswordInput.trim() || undefined
      });
      setJoinOpen(false);
      const tier = serverTableToTier(res.table, res.table.hostHandle === user.handle, user.isVip);
      launchTableWithCurrencyCheck(tier);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes(t("knqagh3"))) {
        showToast(msg);
      } else if (msg.includes(t("k1sn9f2k"))) {
        setJoinOpen(false);
        try {
          await onJoinCode(clean, joinPasswordInput.trim() || undefined);
        } catch (joinErr) {
          showToast(joinErr instanceof Error ? joinErr.message : t("kc7elod"));
        }
      } else {
        showToast(msg || t("k1me9ce8"));
      }
    } finally {
      setJoiningServer(false);
    }
  };
  const handleCreatePrivateTable = async () => {
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    const entryCoins = Math.max(1, Math.round(Number(customEntryCoins) || 0));
    const entryUsdt = Math.max(0.5, Number(customEntryUsdt) || 0);
    if (customAntiCheat && user.usdt < 1) {
      showToast(t("k1wk28eb"));
      return;
    }
    if (customCurrencyMode === 'COINS' && user.coins < entryCoins) {
      showToast(t("kcnd96a", {
        a0: formatCoins(user.coins)
      }));
      return;
    }
    if (customCurrencyMode === 'USDT' && user.usdt < entryUsdt) {
      showToast(t("k42qzuc", {
        a0: formatUsdt(user.usdt)
      }));
      return;
    }
    if (customCurrencyMode === 'EITHER' && user.coins < entryCoins && user.usdt < entryUsdt) {
      showToast(t("k13wzn0e"));
      return;
    }
    setCreatingTable(true);
    try {
      const res = await createCustomTable({
        title: customTitle.trim() || (customGameType === 'hokm' ? (customIsPublic ? 'میز عمومی حکم' : 'میز خصوصی حکم') : (customIsPublic ? t("kcnb8os") : t("kdh5d6n"))),
        gameType: customGameType,
        targetRounds: customGameType === 'hokm' ? 7 : undefined,
        mediaMode: customMediaMode,
        jokerMode: customGameType === 'hokm' ? false : customJoker,
        targetScore: customGameType === 'hokm' ? 7 : customTargetScore,
        currencyMode: customCurrencyMode,
        entryCoins,
        entryUsdt,
        antiCheat: customAntiCheat,
        isPublic: customIsPublic,
        password: !customIsPublic && customPassword.trim() ? customPassword.trim() : undefined
      });
      onWalletUpdated?.(res.coins, res.usdt, res.transactions || []);
      const tier = serverTableToTier(res.table, true, user.isVip);
      setCreateOpen(false);
      setCreatedTableBanner(tier);
      if (customIsPublic) {
        setTableScope('PUBLIC');
        void loadAll();
      }
      showToast(t("k24a7fb", {
        a0: customIsPublic ? t("kyg1trw") : t("ky7xw0h"),
        a1: res.table.inviteCode,
        a2: customAntiCheat ? t("k1yosoex") : ''
      }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("kl9e29v"));
    } finally {
      setCreatingTable(false);
    }
  };
  const handleCopyInvite = (code: string) => {
    if (Platform.OS === 'web') {
      const nav = (globalThis as {
        navigator?: {
          clipboard?: {
            writeText?: (s: string) => Promise<void>;
          };
        };
      }).navigator;
      nav?.clipboard?.writeText?.(code).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  // Exact geometry constants derived from src/index.css (--W / --S proportions)
  const hdrH = W * 0.175;
  const hdrBtnSize = W * 0.086;
  const walletW = W * 0.355;
  const chipH = walletW * (43 / 222);
  const controlsH = W * 0.325;
  const togLeft = W * 0.12434;
  const togTop = W * 0.088;
  const togW = W * 0.75529;
  const togH = W * 0.10185;
  const pillW = W * 0.39021;
  const pillH = W * 0.09259;
  const pillTop = W * 0.252 - pillH / 2;
  const pillKeyLeft = W * 0.09788;
  const pillLockLeft = W * 0.51058;
  const rowW = W * 0.84;
  const rowH = rowW * (207 / 609);
  const groundH = W * (1800 / 756);
  const targetChoices = customJoker ? JOKER_TARGET_SCORES : CLASSIC_TARGET_SCORES;
  return <View style={styles.root} onLayout={e => {
    const nextW = e.nativeEvent.layout.width;
    if (nextW > 40 && Math.abs(nextW - boxWidth) > 0.5) setBoxWidth(nextW);
  }}>
      {/* Header using Waiting Room upper frame (m2-header-top.png) */}
      <View style={styles.hdrOuter}>
        <TwoPieceHeaderFrame width={W} height={hdrH} zIndex={12}>
          <View style={[styles.hdrLeft, {
          position: 'absolute',
          left: W * 0.03,
          top: (hdrH - hdrBtnSize) / 2,
          gap: W * 0.02
        }]}>
            <TouchableOpacity onPress={onBack} activeOpacity={0.85} style={{
            width: hdrBtnSize,
            height: hdrBtnSize
          }} accessibilityLabel={t("k1tcjp8k")}>
              <Image source={{
              uri: uiAsset('/ui-miz/mz-ic-back.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="contain" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onOpenSettings?.()} activeOpacity={0.85} style={{
            width: hdrBtnSize,
            height: hdrBtnSize
          }} accessibilityLabel={t("k16elgzz")}>
              <Image source={{
              uri: uiAsset('/ui-miz/mz-ic-gear.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="contain" />
            </TouchableOpacity>
          </View>

          <View style={[styles.hdrTitleWrap, {
          position: 'absolute',
          left: W * 0.37,
          right: user.isGuest ? W * 0.06 : W * 0.39,
          top: 0,
          height: hdrH
        }]} pointerEvents="none">
            <Text style={[styles.hdrTitle, {
            fontSize: W * 0.042
          }]} numberOfLines={1}>{t("k18onu2k")}</Text>
          </View>

          {!user.isGuest && <View style={[styles.hdrWallet, {
          position: 'absolute',
          right: W * 0.03,
          top: 0,
          height: hdrH,
          width: walletW,
          gap: W * 0.011
        }]}>
              <TouchableOpacity onPress={onOpenWallet} activeOpacity={0.85} style={{
            width: walletW,
            height: chipH
          }} accessibilityLabel={t("k1kg3rvo")}>
                <Image source={{
              uri: uiAsset('/ui-s/s-chip-gold.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="stretch" />
                <View style={styles.chipTextWrap}>
                  <Text style={[styles.chipCoinText, {
                fontSize: W * 0.0265
              }]} numberOfLines={1}>
                    {toFa(Math.round(user.coins).toLocaleString('en-US'))}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity onPress={onOpenWallet} activeOpacity={0.85} style={{
            width: walletW,
            height: chipH
          }} accessibilityLabel={t("k1kg3h2e")}>
                <Image source={{
              uri: uiAsset('/ui-s/s-chip-teal.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="stretch" />
                <View style={styles.chipTextWrap}>
                  <Text style={[styles.chipUsdtText, {
                fontSize: W * 0.0265
              }]} numberOfLines={1}>
                    {toFa(user.usdt.toFixed(2))}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>}
        </TwoPieceHeaderFrame>
      </View>

      {/* Body .s-rail: fixed ground backdrop starting at -0.155 * W matching CSS background-attachment: scroll */}
      <View style={styles.rail}>
        <View style={styles.railBgClip} pointerEvents="none">
          <Image source={{
          uri: uiAsset('/ui-s/s-ground.webp'),
          cache: 'force-cache'
        }} style={{
          position: 'absolute',
          left: 0,
          top: -W * 0.155,
          width: W,
          height: groundH
        }} resizeMode="cover" />
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={{
        width: W,
        alignSelf: 'center',
        paddingBottom: W * 0.06
      }} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} tintColor="#f5d87d" onRefresh={async () => {
        setRefreshing(true);
        await loadAll();
        setRefreshing(false);
      }} />}>
          {/* .s-controls exact sprite coordinates */}
          <View style={{
          width: W,
          height: controlsH,
          position: 'relative'
        }}>
            {/* .s-tog: Shelem / Hokm Toggle over s-tog.png */}
            <View style={{
            position: 'absolute',
            left: togLeft,
            top: togTop,
            width: togW,
            height: togH
          }}>
              <Image source={{
              uri: uiAsset('/ui-s/s-tog.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="stretch" />

              {/* Left Side: حکم */}
              <TouchableOpacity activeOpacity={0.9} onPress={() => setSelectedGame('hokm')} style={styles.togPubHit}>
                <View style={styles.togPubLabelBox}>
                  <Text style={[styles.togText, {
                  fontSize: W * 0.039
                }, selectedGame === 'hokm' ? styles.togTextOn : styles.togTextOff]} numberOfLines={1}>حکم</Text>
                </View>
                {selectedGame === 'hokm' && <View style={[styles.togUnderline, styles.togUnderlinePub]} />}
              </TouchableOpacity>

              {/* Right Side: شلم */}
              <TouchableOpacity activeOpacity={0.9} onPress={() => setSelectedGame('shelem')} style={styles.togPrivHit}>
                <View style={styles.togPrivLabelBox}>
                  <Text style={[styles.togText, {
                  fontSize: W * 0.039
                }, selectedGame === 'shelem' ? styles.togTextOn : styles.togTextOff]} numberOfLines={1}>شلم</Text>
                </View>
                {selectedGame === 'shelem' && <View style={[styles.togUnderline, styles.togUnderlinePriv]} />}
              </TouchableOpacity>
            </View>

            {/* .s-pill-key: کد دعوت */}
            <TouchableOpacity activeOpacity={0.86} onPress={() => {
            setCreateOpen(false);
            setJoinOpen(true);
          }} style={{
            position: 'absolute',
            left: pillKeyLeft,
            top: pillTop,
            width: pillW,
            height: pillH
          }}>
              <Image source={{
              uri: uiAsset('/ui-s/s-pill-key.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="stretch" />
              <View style={styles.pillLabelBox} pointerEvents="none">
                <Text style={[styles.pillText, {
                fontSize: W * 0.034
              }]} numberOfLines={1}>{t("ka6qa7r")}</Text>
              </View>
            </TouchableOpacity>

            {/* .s-pill-lock: ساخت میز */}
            <TouchableOpacity activeOpacity={0.86} onPress={() => {
            setJoinOpen(false);
            setCreateOpen(true);
          }} style={{
            position: 'absolute',
            left: pillLockLeft,
            top: pillTop,
            width: pillW,
            height: pillH
          }}>
              <Image source={{
              uri: uiAsset('/ui-s/s-pill-lock.webp'),
              cache: 'force-cache'
            }} style={styles.full} resizeMode="stretch" />
              <View style={styles.pillLabelBox} pointerEvents="none">
                <Text style={[styles.pillText, {
                fontSize: W * 0.034
              }]} numberOfLines={1}>{t("k123oxve")}</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Created Server Table Invite Banner */}
          {createdTableBanner && <View style={[styles.createdBanner, {
          width: rowW,
          marginBottom: W * 0.02
        }]}>
              <View style={styles.createdHeaderRow}>
                <TouchableOpacity onPress={() => setCreatedTableBanner(null)} accessibilityLabel={t("kzh0hg0")}>
                  <Text style={styles.bannerCloseX}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.createdTitle} numberOfLines={1}>
                  {createdTableBanner.title}
                </Text>
              </View>

              <View style={styles.createdCodeRow}>
                <TouchableOpacity onPress={() => handleCopyInvite(createdTableBanner.inviteCode || '')} style={styles.copyCodeBtn}>
                  <Text style={styles.copyCodeText}>
                    {copiedInvite ? t("k1c6ucq6") : t("khqgxw8")}
                  </Text>
                </TouchableOpacity>

                <View style={styles.createdCodeRight}>
                  <Text style={styles.createdCodeLabel}>{t("kixtnpi")}</Text>
                  <Text style={styles.createdCodeValue}>{createdTableBanner.inviteCode}</Text>
                </View>
              </View>

              <TouchableOpacity onPress={() => launchTableWithCurrencyCheck(createdTableBanner)} style={styles.enterCreatedBtn}>
                <Text style={styles.enterCreatedBtnText}>{t("k1g3tspi")}</Text>
              </TouchableOpacity>
            </View>}

          {/* Official vs Player-Created Public Tables Switcher */}
          <View style={[styles.scopeSwitch, {
          width: rowW
        }]}>
            <TouchableOpacity onPress={() => setTableScope('OFFICIAL')} style={[styles.scopeTab, tableScope === 'OFFICIAL' && styles.scopeTabOfficialOn]}>
              <Text style={[styles.scopeTabText, {
              color: tableScope === 'OFFICIAL' ? '#f5d87d' : 'rgba(217, 199, 155, 0.8)'
            }]}>{t("knuh4db")}{toFa(visibleTiers.length)})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => {
            setTableScope('PUBLIC');
            void loadAll();
          }} style={[styles.scopeTab, tableScope === 'PUBLIC' && styles.scopeTabPublicOn]}>
              <Text style={styles.scopeGlobe}>🌐</Text>
              <Text style={[styles.scopeTabText, {
              color: tableScope === 'PUBLIC' ? '#7ef3cf' : 'rgba(217, 199, 155, 0.8)'
            }]}>{t("k9cqx5u")}</Text>
              <View style={styles.scopeCountPill}>
                <Text style={styles.scopeCountText}>{toFa(filteredPublicTables.length)}</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* .s-list */}
          <View style={{
          width: W,
          paddingTop: W * 0.015,
          alignItems: 'center',
          gap: W * 0.025
        }}>
            {tableScope === 'OFFICIAL' && filteredPublicTables.length > 0 && <TouchableOpacity onPress={() => setTableScope('PUBLIC')} style={[styles.livePublicBanner, {
            width: rowW
          }]}>
                <Text style={styles.livePublicCta}>{t("k1ocnn30")}</Text>
                <Text style={styles.livePublicText} numberOfLines={1}>
                  🌐 {toFa(filteredPublicTables.length)}{t("kc44xz2")}</Text>
              </TouchableOpacity>}

            {tableScope === 'OFFICIAL' ? visibleTiers.map((tier, idx) => {
            const isUsdt = tier.currency === 'USDT';
            const live = roomSummary[tier.id];
            const feeNote = user.isVip ? t("k1p3p60m") : t("k3trmzb");
            const playingNote = live && live.playing > 0 ? t("k6bmpyl", {
              a0: toFa(live.playing)
            }) : '';
            const isEntering = enteringId === tier.id;
            const spritePath = getRowSpritePath(tier, idx);
            return <View key={tier.id} style={[styles.rowCard, {
              width: rowW,
              height: rowH
            }]}>
                    <Image source={{
                uri: uiAsset(spritePath),
                cache: 'force-cache'
              }} style={[styles.full, tier.entryFee === 50 ? styles.rowMidTint : undefined]} resizeMode="stretch" />

                    {/* .s-mode-tag */}
                    <View style={styles.rowModeTagBox} pointerEvents="none">
                      <Text style={[styles.rowModeTagText, {
                  fontSize: W * 0.0265
                }]} numberOfLines={1}>
                        {selectedGame === 'hokm'
                          ? `حکم · ۷ دست / ۷ دور · ${feeNote}${playingNote}`
                          : `شلم · رای‌گیری جوکر/کلاسیک · ${feeNote}${playingNote}`}
                      </Text>
                    </View>

                    {/* .s-tier */}
                    <View style={styles.rowTierBox} pointerEvents="none">
                      <Text style={[styles.rowTierText, {
                  fontSize: W * 0.031
                }]} numberOfLines={1}>
                        {ROW_BADGES[idx] || tier.title}
                      </Text>
                    </View>

                    {/* .s-tray.s-t1 */}
                    <View style={[styles.rowTrayBox, styles.rowTray1]} pointerEvents="none">
                      <Text style={[styles.rowTrayText, {
                  fontSize: W * 0.0315
                }]} numberOfLines={1}>{t("k9j8n7f")}{' '}
                        {isUsdt ? t("k199efgz", {
                    a0: toFa(tier.entryFee.toFixed(2))
                  }) : t("k199eqa9", {
                    a0: toFa(Math.round(tier.entryFee).toLocaleString('en-US'))
                  })}
                      </Text>
                    </View>

                    {/* .s-tray.s-t2 */}
                    <View style={[styles.rowTrayBox, styles.rowTray2]} pointerEvents="none">
                      <Text style={[styles.rowTrayText, {
                  fontSize: W * 0.0315
                }]} numberOfLines={1}>{t("k1qbpk6v")}{' '}
                        {isUsdt ? t("k199efgz", {
                    a0: toFa(tier.prizePool.toFixed(2))
                  }) : t("k199eqa9", {
                    a0: toFa(Math.round(tier.prizePool).toLocaleString('en-US'))
                  })}
                      </Text>
                    </View>

                    {/* .s-people */}
                    <View style={styles.rowPeopleBox} pointerEvents="none">
                      <Text style={[styles.rowPeopleText, {
                  fontSize: W * 0.027
                }]} numberOfLines={1}>
                        {toFa(tier.playersOnline || 0)}/{toFa(tier.maxPlayers || 4)}
                      </Text>
                    </View>

                    {/* .s-act button */}
                    <TouchableOpacity activeOpacity={0.82} disabled={Boolean(enteringId)} onPress={() => handleRowSelect(tier)} style={styles.rowActBtn}>
                      {isEntering ? <ActivityIndicator size="small" color="#fffdf0" /> : <Text style={[styles.rowActText, {
                  fontSize: W * 0.041
                }]} numberOfLines={1}>
                          {user.isGuest ? t("kzhp3ud") : t("kyounr6")}
                        </Text>}
                    </TouchableOpacity>
                  </View>;
          }) : (/* Public Player-Created Tables Tab */
          <View style={{
            width: rowW,
            gap: 8,
            paddingTop: 4
          }}>
                {filteredPublicTables.length === 0 ? <View style={styles.emptyPublicCard}>
                    <Text style={styles.emptyPublicText}>{t("kht1y5z")}</Text>
                    <TouchableOpacity onPress={() => {
                setCustomGameType(selectedGame);
                setCustomIsPublic(true);
                setCreateOpen(true);
              }} style={styles.createFirstPublicBtn}>
                      <Text style={styles.createFirstPublicText}>{t("k25itoh")}</Text>
                    </TouchableOpacity>
                  </View> : filteredPublicTables.map(srv => {
              const tier = serverTableToTier(srv, srv.hostHandle === user.handle, user.isVip);
              const isUsdt = srv.currencyMode === 'USDT';
              const feeLabel = srv.currencyMode === 'EITHER' ? t("k1p10eqg", {
                a0: toFa(srv.entryCoins),
                a1: toFa(srv.entryUsdt.toFixed(2))
              }) : isUsdt ? t("k199efgz", {
                a0: toFa(srv.entryUsdt.toFixed(2))
              }) : t("k199eqa9", {
                a0: toFa(srv.entryCoins)
              });
              const prizeLabel = srv.currencyMode === 'USDT' ? t("k199efgz", {
                a0: toFa((srv.entryUsdt * feeMul).toFixed(2))
              }) : t("k199eqa9", {
                a0: toFa(Math.round(srv.entryCoins * feeMul))
              });
              const busy = enteringId === tier.id;
              return <View key={srv.id} style={styles.publicCard}>
                        <TouchableOpacity disabled={Boolean(enteringId)} onPress={() => handleRowSelect(tier)} style={styles.publicSeatBtn}>
                          {busy ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={styles.publicSeatText}>{t("kyuqflw")}</Text>}
                        </TouchableOpacity>

                        <View style={styles.publicCardInfo}>
                          <Text style={styles.publicCardTitle} numberOfLines={1}>
                            🌐 {srv.title} {srv.antiCheat ? '🛡️' : ''}
                          </Text>
                          <Text style={styles.publicCardSub} numberOfLines={1}>
                            {srv.gameType === 'hokm'
                              ? `حکم · ۷ دور ${t("k7w3edw")} ${srv.hostHandle}`
                              : `${srv.jokerMode ? t("kjypfky") : t("k1myk1t")}${t("k5uu85v")}${toFa(srv.targetScore)}${t("k7w3edw")} ${srv.hostHandle}`}
                          </Text>
                          <Text style={styles.publicCardFee} numberOfLines={1}>{t("k9j8n7f")}{feeLabel}{t("k1nli2su")}{prizeLabel} (
                            {user.isVip ? t("k1p3p60m") : t("k3trmzb")}) ·{' '}
                            {toFa(srv.playersOnline ?? 0)}/{toFa(srv.maxPlayers ?? 4)}
                          </Text>
                        </View>
                      </View>;
            })}
              </View>)}

            {/* Bottom Utility Bar: Practice matching web */}
            <View style={{
            width: rowW,
            paddingTop: 4,
            paddingBottom: 8
          }}>
              <TouchableOpacity activeOpacity={0.86} onPress={onStartPractice} style={styles.practiceBtn}>
                <Text style={styles.practiceBtnText}>{t("ka4ebij")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        {/* .hnotice toast */}
        {toastMsg && <View style={styles.toastWrap} pointerEvents="none">
            <View style={styles.toastCard}>
              <Text style={styles.toastText}>{toastMsg}</Text>
            </View>
          </View>}
      </View>

      {/* Join by Invite Code Modal matching web */}
      <Modal visible={joinOpen} transparent animationType="fade" onRequestClose={() => setJoinOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View testID="kb-lift" style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setJoinOpen(false)} style={styles.modalCloseBox} accessibilityLabel={t("kzh0hg0")}>
                <Text style={styles.modalCloseX}>✕</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{t("ka6qa7r")}</Text>
            </View>

            <Text style={styles.joinPromptText}>{t("k1qaqqr6")}</Text>

            <View style={styles.joinInputRow}>
              <TouchableOpacity disabled={joiningServer} onPress={() => void handleJoinSubmit()} style={styles.joinGoBtn}>
                {joiningServer ? <ActivityIndicator size="small" color="#2b1803" /> : <Text style={styles.joinGoText}>{t("kzhp3ud")}</Text>}
              </TouchableOpacity>

              <TextInput value={codeInput} onChangeText={setCodeInput} placeholder="SHLM-4020" placeholderTextColor="#7a9a90" autoCapitalize="characters" style={styles.joinCodeInput} onSubmitEditing={() => void handleJoinSubmit()} />
            </View>

            <TextInput value={joinPasswordInput} onChangeText={setJoinPasswordInput} placeholder={t("k2g1txx")} placeholderTextColor="#7a9a90" secureTextEntry style={styles.passwordInput} />
          </View>
        </View>
      </Modal>

      {/* Create Custom Table Modal matching web line-by-line */}
      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={styles.modalScrollCenter} showsVerticalScrollIndicator={false}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <TouchableOpacity onPress={() => setCreateOpen(false)} style={styles.modalCloseBox} accessibilityLabel={t("kzh0hg0")}>
                  <Text style={styles.modalCloseX}>✕</Text>
                </TouchableOpacity>
                <Text style={styles.modalTitle}>{t("k3e45rm")}</Text>
              </View>

              {/* Public / Private toggle */}
              <View style={styles.modalSegBox}>
                <TouchableOpacity onPress={() => setCustomIsPublic(false)} style={[styles.modalSegBtn, !customIsPublic && styles.modalSegPrivOn]}>
                  <Text style={[styles.modalSegText, {
                  color: !customIsPublic ? '#f5d87d' : '#a9c2dc'
                }]}>{t("k24cyxv")}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setCustomIsPublic(true)} style={[styles.modalSegBtn, customIsPublic && styles.modalSegPubOn]}>
                  <Text style={[styles.modalSegText, {
                  color: customIsPublic ? '#7ef3cf' : '#a9c2dc'
                }]}>{t("k118gnmz")}</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.fieldLabel}>{t("k1fdewm2")}</Text>
              <TextInput value={customTitle} onChangeText={setCustomTitle} placeholder={t("kdackkk")} placeholderTextColor="#7a9a90" style={styles.fieldInput} />

              <Text style={styles.fieldLabel}>{t("k1cbjdw9")}</Text>
              <View style={styles.segRow}>
                <TouchableOpacity onPress={() => setCustomGameType('hokm')} style={[styles.choiceBtn, customGameType === 'hokm' && styles.choiceBtnOn]}>
                  <Text style={[styles.choiceText, customGameType === 'hokm' && styles.choiceTextOn]}>حکم (۷ دور)</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setCustomGameType('shelem')} style={[styles.choiceBtn, customGameType === 'shelem' && styles.choiceBtnOn]}>
                  <Text style={[styles.choiceText, customGameType === 'shelem' && styles.choiceTextOn]}>شلم</Text>
                </TouchableOpacity>
              </View>

              {customGameType === 'shelem' ? (
                <>
                  <Text style={styles.fieldLabel}>قوانین پیش‌فرض شلم (میزبان قابل تغییر):</Text>
                  <View style={styles.segRow}>
                    <TouchableOpacity onPress={() => {
                    setCustomJoker(false);
                    setCustomTargetScore(prev => Math.min(prev, 700));
                  }} style={[styles.choiceBtn, !customJoker && styles.choiceBtnOn]}>
                      <Text style={[styles.choiceText, !customJoker && styles.choiceTextOn]}>{t("k119r685")}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => {
                    setCustomJoker(true);
                    setCustomTargetScore(prev => Math.max(prev, 700));
                  }} style={[styles.choiceBtn, customJoker && styles.choiceBtnOn]}>
                      <Text style={[styles.choiceText, customJoker && styles.choiceTextOn]}>{t("k1uapk85")}</Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.fieldLabel}>{t("k1hzdnz1")}</Text>
                  <View style={styles.chipWrap}>
                    {targetChoices.map(score => {
                    const active = customTargetScore === score;
                    return <TouchableOpacity key={score} onPress={() => setCustomTargetScore(score)} style={[styles.scoreChip, active && styles.scoreChipOn]}>
                          <Text style={[styles.scoreChipText, active && styles.scoreChipTextOn]}>
                            {toFa(score)}
                          </Text>
                        </TouchableOpacity>;
                  })}
                  </View>
                </>
              ) : (
                <View style={{ backgroundColor: 'rgba(212,175,55,0.1)', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: 'rgba(212,175,55,0.28)', marginBottom: 8 }}>
                  <Text style={{ color: '#f5d87d', fontSize: 11, fontWeight: '800', textAlign: 'right' }}>
                    هدف: ۷ دست / ۷ دور · کوت (+۲) و سپر کوت (+۳)
                  </Text>
                </View>
              )}

              <Text style={styles.fieldLabel}>{t("k1iaowhg")}</Text>
              <View style={styles.segRow}>
                {MEDIA_OPTIONS.map(opt => {
                const active = customMediaMode === opt.id;
                return <TouchableOpacity key={opt.id} onPress={() => setCustomMediaMode(opt.id)} style={[styles.choiceBtn, active && styles.choiceBtnOn]}>
                      <Text style={[styles.choiceText, {
                    fontSize: 10
                  }, active && styles.choiceTextOn]} numberOfLines={2}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>;
              })}
              </View>

              <Text style={styles.fieldLabel}>{t("k4e6anf")}</Text>
              <View style={styles.segRow}>
                {CURRENCY_OPTIONS.map(opt => {
                const active = customCurrencyMode === opt.id;
                return <TouchableOpacity key={opt.id} onPress={() => setCustomCurrencyMode(opt.id)} style={[styles.choiceBtn, active && styles.choiceBtnOn]}>
                      <Text style={[styles.choiceText, {
                    fontSize: 10
                  }, active && styles.choiceTextOn]} numberOfLines={2}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>;
              })}
              </View>

              <View style={styles.segRow}>
                {(customCurrencyMode === 'USDT' || customCurrencyMode === 'EITHER') && <View style={{
                flex: 1
              }}>
                    <Text style={styles.fieldLabel}>
                      {customCurrencyMode === 'EITHER' ? t("kr5tm2u") : t("k29909x")}
                    </Text>
                    <TextInput value={customEntryUsdt} onChangeText={setCustomEntryUsdt} keyboardType="decimal-pad" style={styles.usdtInput} />
                  </View>}

                {(customCurrencyMode === 'COINS' || customCurrencyMode === 'EITHER') && <View style={{
                flex: 1
              }}>
                    <Text style={styles.fieldLabel}>{t("k6czdoy")}</Text>
                    <TextInput value={customEntryCoins} onChangeText={setCustomEntryCoins} keyboardType="number-pad" style={styles.coinInput} />
                  </View>}
              </View>

              {!customIsPublic && <View>
                  <Text style={styles.fieldLabel}>{t("k1ldq3ek")}</Text>
                  <TextInput value={customPassword} onChangeText={setCustomPassword} placeholder={t("k5cnswl")} placeholderTextColor="#7a9a90" secureTextEntry style={[styles.fieldInput, {
                textAlign: 'center'
              }]} />
                </View>}

              <TouchableOpacity onPress={() => setCustomAntiCheat(v => !v)} style={[styles.antiCheatBox, customAntiCheat && styles.antiCheatBoxOn]}>
                <Text style={styles.antiCheatTitle}>
                  {customAntiCheat ? '☑' : '☐'}{t("kjptxy5")}</Text>
                <Text style={styles.antiCheatDesc}>{t("k17pi5o7")}</Text>
              </TouchableOpacity>

              <TouchableOpacity disabled={creatingTable} onPress={() => void handleCreatePrivateTable()} style={[styles.submitCreateBtn, creatingTable && {
              opacity: 0.5
            }]}>
                {creatingTable ? <Text style={styles.submitCreateText}>{t("k1fyqcbl")}</Text> : <Text style={styles.submitCreateText}>{t("kj3tu20")}</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Entry Currency Choice Modal for EITHER tables (exact match to web) */}
      <Modal visible={Boolean(pendingCurrencyTier)} transparent animationType="fade" onRequestClose={() => setPendingCurrencyTier(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setPendingCurrencyTier(null)} style={styles.modalCloseBox} accessibilityLabel={t("kzh0hg0")}>
                <Text style={styles.modalCloseX}>✕</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>{t("kht3888")}</Text>
            </View>

            <Text style={styles.currencyPromptText}>{t("kyrd67n")}{pendingCurrencyTier?.title || ''}{t("k1mfqan3")}</Text>

            <View style={styles.segRow}>
              <TouchableOpacity onPress={() => {
              if (!pendingCurrencyTier) return;
              const fee = pendingCurrencyTier.equivalentUsdt ?? 1;
              if (user.usdt < fee) {
                showToast(t("k2as82s", {
                  a0: formatUsdt(fee)
                }));
                return;
              }
              const chosen: TableTier = {
                ...pendingCurrencyTier,
                currency: 'USDT',
                currencyMode: 'USDT',
                entryFee: fee,
                prizePool: Number((fee * feeMul).toFixed(2))
              };
              setPendingCurrencyTier(null);
              void enterSelectedTier(chosen);
            }} style={styles.chooseUsdtBtn}>
                <Text style={styles.chooseUsdtTitle}>{t("k1xadw62")}</Text>
                <Text style={styles.chooseUsdtSub}>
                  {formatUsdt(pendingCurrencyTier?.equivalentUsdt ?? 1)} توکر
                </Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => {
              if (!pendingCurrencyTier) return;
              const fee = pendingCurrencyTier.equivalentCoins ?? pendingCurrencyTier.entryFee;
              if (user.coins < fee) {
                showToast(t("k1uls7p9", {
                  a0: formatCoins(fee)
                }));
                return;
              }
              const chosen: TableTier = {
                ...pendingCurrencyTier,
                currency: 'COINS',
                currencyMode: 'COINS',
                entryFee: fee,
                prizePool: Math.round(fee * feeMul)
              };
              setPendingCurrencyTier(null);
              void enterSelectedTier(chosen);
            }} style={styles.chooseCoinsBtn}>
                <Text style={styles.chooseCoinsTitle}>{t("kjkqbem")}</Text>
                <Text style={styles.chooseCoinsSub}>
                  {formatCoins(pendingCurrencyTier?.equivalentCoins ?? pendingCurrencyTier?.entryFee ?? 0)}{' '}{t("k3870tk")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0a1b2a',
    overflow: 'hidden'
  },
  full: {
    width: '100%',
    height: '100%'
  },
  /* Header (.s-mzhdr two-piece) */
  hdrOuter: {
    width: '100%',
    alignItems: 'center',
    zIndex: 14
  },
  hdrLeft: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  hdrTitleWrap: {
    alignItems: 'center',
    justifyContent: 'center'
  },
  hdrTitle: {
    fontWeight: '800',
    color: '#f8e5b0',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: {
      width: 0,
      height: 2
    },
    textShadowRadius: 5
  },
  hdrWallet: {
    flexDirection: 'column',
    justifyContent: 'center'
  },
  chipTextWrap: {
    position: 'absolute',
    left: '19%',
    right: '21%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  chipCoinText: {
    fontWeight: '800',
    color: '#f5e9c2',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  chipUsdtText: {
    fontWeight: '800',
    color: '#e2f5ec',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  /* Body (.s-rail) */
  rail: {
    flex: 1,
    width: '100%',
    backgroundColor: '#0a1b2a',
    position: 'relative',
    overflow: 'hidden'
  },
  railBgClip: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    overflow: 'hidden'
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent'
  },
  /* Toggle (.s-tog) */
  togPubHit: {
    position: 'absolute',
    left: 0,
    width: '49.5%',
    top: 0,
    bottom: 0
  },
  togPrivHit: {
    position: 'absolute',
    left: '51.5%',
    right: 0,
    top: 0,
    bottom: 0
  },
  togPubLabelBox: {
    position: 'absolute',
    left: '40%',
    width: '54%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  togPrivLabelBox: {
    position: 'absolute',
    left: '33%',
    width: '58%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  togText: {
    fontWeight: '800',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 3
  },
  togTextOn: {
    color: '#fffdf3'
  },
  togTextOff: {
    color: '#d9cfb3',
    opacity: 0.62
  },
  togUnderline: {
    position: 'absolute',
    bottom: '12%',
    height: 3,
    borderRadius: 999,
    backgroundColor: '#fff1b8'
  },
  togUnderlinePub: {
    left: '42%',
    right: '8%'
  },
  togUnderlinePriv: {
    left: '35%',
    right: '12%'
  },
  /* Action Pills (.s-pill-key / .s-pill-lock) */
  pillLabelBox: {
    position: 'absolute',
    left: '3%',
    right: '26%',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pillText: {
    fontWeight: '800',
    color: '#ffeec2',
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 3
  },
  /* Created Server Banner */
  createdBanner: {
    alignSelf: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(7, 38, 31, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.6)',
    gap: 8
  },
  createdHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  bannerCloseX: {
    color: '#d9c79b',
    fontSize: 14,
    fontWeight: '900'
  },
  createdTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: '#7ef3cf',
    textAlign: 'right'
  },
  createdCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.4)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  createdCodeRight: {
    alignItems: 'flex-end'
  },
  createdCodeLabel: {
    fontSize: 10,
    color: '#a9c2dc'
  },
  createdCodeValue: {
    fontSize: 14,
    fontWeight: '900',
    color: '#f5d87d'
  },
  copyCodeBtn: {
    backgroundColor: '#d4af37',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  copyCodeText: {
    color: '#2b1803',
    fontSize: 11,
    fontWeight: '800'
  },
  enterCreatedBtn: {
    width: '100%',
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: '#2dd4bf',
    alignItems: 'center'
  },
  enterCreatedBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800'
  },
  /* Scope Switcher (Official vs Public) */
  scopeSwitch: {
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    gap: 6,
    padding: 4,
    borderRadius: 16,
    backgroundColor: 'rgba(4, 24, 18, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    marginBottom: 8
  },
  scopeTab: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 12
  },
  scopeTabOfficialOn: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.5)'
  },
  scopeTabPublicOn: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.55)'
  },
  scopeTabText: {
    fontSize: 11,
    fontWeight: '800'
  },
  scopeGlobe: {
    fontSize: 11
  },
  scopeCountPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
    backgroundColor: 'rgba(45, 212, 191, 0.2)'
  },
  scopeCountText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#7ef3cf'
  },
  /* Live public jump banner */
  livePublicBanner: {
    borderRadius: 12,
    backgroundColor: 'rgba(7, 41, 34, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.5)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  livePublicText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
    color: '#7ef3cf',
    textAlign: 'right'
  },
  livePublicCta: {
    fontSize: 10,
    fontWeight: '900',
    color: '#f5d87d'
  },
  /* Official Sprite Row (.s-row) */
  rowCard: {
    position: 'relative'
  },
  rowMidTint: {
    opacity: 0.97
  },
  rowModeTagBox: {
    position: 'absolute',
    left: '6.5%',
    width: '54%',
    top: '11%',
    height: '18%',
    justifyContent: 'center',
    alignItems: 'flex-end'
  },
  rowModeTagText: {
    fontWeight: '700',
    color: '#e6f5ea',
    opacity: 0.92,
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  rowTierBox: {
    position: 'absolute',
    left: '66.5%',
    width: '30%',
    top: '5%',
    height: '16%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  rowTierText: {
    fontWeight: '800',
    color: '#ffe9ab',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 3
  },
  rowTrayBox: {
    position: 'absolute',
    left: '14.4%',
    width: '44%',
    paddingRight: '1.2%',
    paddingLeft: '1%',
    justifyContent: 'center',
    alignItems: 'flex-end'
  },
  rowTray1: {
    top: '37.8%',
    height: '22%'
  },
  rowTray2: {
    top: '64.5%',
    height: '22%'
  },
  rowTrayText: {
    fontWeight: '800',
    color: '#fff0cc',
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.8)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  rowPeopleBox: {
    position: 'absolute',
    left: '80.5%',
    width: '10%',
    top: '38.6%',
    height: '18%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  rowPeopleText: {
    fontWeight: '800',
    color: '#f0dcb4',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 2
  },
  rowActBtn: {
    position: 'absolute',
    left: '66%',
    top: '61.4%',
    width: '27.3%',
    height: '24.6%',
    alignItems: 'center',
    justifyContent: 'center'
  },
  rowActText: {
    fontWeight: '800',
    color: '#fffdf0',
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: {
      width: 0,
      height: 1
    },
    textShadowRadius: 3
  },
  /* Public Tables Cards */
  emptyPublicCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(7, 38, 32, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    padding: 20,
    alignItems: 'center',
    gap: 10
  },
  emptyPublicText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#f5d87d',
    textAlign: 'center'
  },
  createFirstPublicBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: '#2dd4bf'
  },
  createFirstPublicText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ffffff'
  },
  publicCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(7, 38, 32, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  publicCardInfo: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    gap: 2
  },
  publicCardTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: '#fff3cc',
    textAlign: 'right'
  },
  publicCardSub: {
    fontSize: 10,
    color: '#a9c2dc',
    textAlign: 'right'
  },
  publicCardFee: {
    fontSize: 10,
    fontWeight: '700',
    color: '#f5d87d',
    textAlign: 'right'
  },
  publicSeatBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: '#2dd4bf'
  },
  publicSeatText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#ffffff'
  },
  /* Bottom Practice Bar */
  practiceBtn: {
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(9, 43, 33, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.5)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  practiceBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7ef3cf'
  },
  /* Toast (.hnotice) */
  toastWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 18,
    alignItems: 'center',
    zIndex: 80
  },
  toastCard: {
    borderRadius: 12,
    backgroundColor: 'rgba(13, 32, 53, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.65)',
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  toastText: {
    color: '#ffe6ac',
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center'
  },
  /* Modals (.hsheet / .hcard) */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 6, 12, 0.82)',
    justifyContent: 'center',
    padding: 16
  },
  modalScrollCenter: {
    flexGrow: 1,
    justifyContent: 'center'
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    backgroundColor: '#07241d',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.58)',
    padding: 16,
    gap: 10
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.25)',
    paddingBottom: 8
  },
  modalCloseBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#08241d',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalCloseX: {
    color: '#d9c79b',
    fontSize: 13,
    fontWeight: '900'
  },
  modalTitle: {
    color: '#f5d87d',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'right'
  },
  /* Join Modal */
  joinPromptText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#f2e4c6',
    textAlign: 'right'
  },
  joinInputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'stretch'
  },
  joinCodeInput: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    borderRadius: 8,
    borderBottomWidth: 2,
    borderBottomColor: 'rgba(233, 196, 137, 0.55)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#fff6e5',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center'
  },
  joinGoBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center'
  },
  joinGoText: {
    color: '#2b1803',
    fontSize: 12,
    fontWeight: '800'
  },
  passwordInput: {
    width: '100%',
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#ffffff',
    fontSize: 12,
    textAlign: 'center'
  },
  /* Create Custom Modal */
  modalSegBox: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 12,
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)'
  },
  modalSegBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalSegPubOn: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.5)'
  },
  modalSegPrivOn: {
    backgroundColor: '#3b2d12',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.5)'
  },
  modalSegText: {
    fontSize: 11,
    fontWeight: '700'
  },
  fieldLabel: {
    fontSize: 10.5,
    color: '#a9c2dc',
    textAlign: 'right',
    marginBottom: -4
  },
  fieldInput: {
    width: '100%',
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: '#ffffff',
    fontSize: 12,
    textAlign: 'right'
  },
  segRow: {
    flexDirection: 'row',
    gap: 6
  },
  choiceBtn: {
    flex: 1,
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center'
  },
  choiceBtnOn: {
    backgroundColor: '#145340',
    borderColor: '#f5d87d'
  },
  choiceText: {
    color: '#d9c79b',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center'
  },
  choiceTextOn: {
    color: '#ffe6ac',
    fontWeight: '800'
  },
  chipWrap: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 6
  },
  scoreChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)'
  },
  scoreChipOn: {
    backgroundColor: '#145340',
    borderColor: '#f5d87d'
  },
  scoreChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#d9c79b'
  },
  scoreChipTextOn: {
    color: '#f5d87d',
    fontWeight: '900'
  },
  coinInput: {
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#fde68a',
    fontSize: 12,
    textAlign: 'center'
  },
  usdtInput: {
    backgroundColor: '#041412',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.45)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#7ef3cf',
    fontSize: 12,
    textAlign: 'center'
  },
  antiCheatBox: {
    borderRadius: 12,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.4)',
    padding: 9,
    gap: 4
  },
  antiCheatBoxOn: {
    borderColor: '#2dd4bf',
    backgroundColor: 'rgba(13, 78, 61, 0.55)'
  },
  antiCheatTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7ef3cf',
    textAlign: 'right'
  },
  antiCheatDesc: {
    fontSize: 10,
    color: '#a9c2dc',
    textAlign: 'right',
    lineHeight: 16
  },
  submitCreateBtn: {
    width: '100%',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#145340',
    borderWidth: 1.5,
    borderColor: '#2dd4bf',
    alignItems: 'center',
    marginTop: 2
  },
  submitCreateText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800'
  },
  /* EITHER currency modal */
  currencyPromptText: {
    fontSize: 12,
    color: '#d9c79b',
    textAlign: 'right',
    lineHeight: 18
  },
  chooseCoinsBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#e2b85c',
    borderWidth: 1,
    borderColor: '#fff0d2',
    alignItems: 'center',
    gap: 2
  },
  chooseCoinsTitle: {
    color: '#2b1803',
    fontSize: 12,
    fontWeight: '800'
  },
  chooseCoinsSub: {
    color: '#2b1803',
    fontSize: 11,
    fontWeight: '700'
  },
  chooseUsdtBtn: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: '#2dd4bf',
    alignItems: 'center',
    gap: 2
  },
  chooseUsdtTitle: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800'
  },
  chooseUsdtSub: {
    color: '#7ef3cf',
    fontSize: 11,
    fontWeight: '700'
  }
});
