import { t } from "../i18n";
import React, { useState } from 'react';
import { ActivityIndicator, Image, ImageBackground, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { updateProfile } from '../api/client';
import { HonorDetailModal, type HonorDetailPayload } from '../components/ExtraModals';
import { AvatarCropModal } from '../components/AvatarCropModal';
import { TwoPieceHeaderFrame } from '../components/TwoPieceHeaderFrame';
import { getAbsoluteAssetUri, uiAsset } from '../data/tables';
import { formatCoins, formatUsdt, toFa } from '../theme';
import type { TransactionItem, UserAccount } from '../types';
interface ProfileScreenProps {
  user: UserAccount;
  transactions: TransactionItem[];
  onAccountUpdated: (account: UserAccount) => void;
  onOpenWallet: (tab: 'fiat' | 'deposit' | 'exchange' | 'transfer') => void;
  onOpenSettings: () => void;
  onOpenFriends?: () => void;
  onRequestAuth?: () => void;
  onBack: () => void;
  onLogout: () => Promise<void>;
}
function getMedals() {
  return [{
    id: 'm1',
    img: '/ui-p/pf-medal-1.webp',
    title: t('k1bypm7u'),
    desc: t('k9xqen3'),
    unit: t('k1sf8t7u'),
    target: 5,
    metric: 'shelem' as const,
    rewardCoins: 2500
  }, {
    id: 'm2',
    img: '/ui-p/pf-medal-2.webp',
    title: t('kpqr5xa'),
    desc: t('k1abc4fn'),
    unit: t('ky3lq1n'),
    target: 10,
    metric: 'wins' as const,
    rewardCoins: 5000
  }, {
    id: 'm3',
    img: '/ui-p/pf-medal-3.webp',
    title: t('k1ue8fq0'),
    desc: t('klbdq2t'),
    unit: t('ky3lq1n'),
    target: 50,
    metric: 'wins' as const,
    rewardCoins: 12000
  }, {
    id: 'm4',
    img: '/ui-p/pf-medal-4.webp',
    title: t('k1ru9vg0'),
    desc: t('k4rji1x'),
    unit: t('k1enmrcc'),
    target: 100,
    metric: 'games' as const,
    rewardCoins: 25000
  }, {
    id: 'm5',
    img: '/ui-p/pf-medal-5.webp',
    title: t('k1xzsblw'),
    desc: t('ki75bq8'),
    unit: t('k1qtkn7m'),
    target: 10,
    metric: 'level' as const,
    rewardCoins: 4000
  }, {
    id: 'm6',
    img: '/ui-p/pf-medal-1.webp',
    title: t('kn0640o'),
    desc: t('kzsq8j'),
    unit: t('k1sf8t7u'),
    target: 10,
    metric: 'shelem' as const,
    rewardCoins: 6000
  }, {
    id: 'm7',
    img: '/ui-p/pf-medal-2.webp',
    title: t('k146qio3'),
    desc: t('k47qbv4'),
    unit: t('ky3lq1n'),
    target: 100,
    metric: 'wins' as const,
    rewardCoins: 30000
  }, {
    id: 'm8',
    img: '/ui-p/pf-medal-3.webp',
    title: t('kp3whan'),
    desc: t('k1dqq6nb'),
    unit: t('k1enmrcc'),
    target: 300,
    metric: 'games' as const,
    rewardCoins: 50000
  }, {
    id: 'm9',
    img: '/ui-p/pf-medal-4.webp',
    title: t('kzliza2'),
    desc: t('k147yqsh'),
    unit: t('k1qtkn7m'),
    target: 20,
    metric: 'level' as const,
    rewardCoins: 15000
  }, {
    id: 'm10',
    img: '/ui-p/pf-medal-5.webp',
    title: t('k1akgor4'),
    desc: t('k1q8s5uq'),
    unit: t('k1qtkn7m'),
    target: 30,
    metric: 'level' as const,
    rewardCoins: 40000
  }];
}
export function ProfileScreen({
  user,
  transactions,
  onAccountUpdated,
  onOpenWallet,
  onOpenSettings,
  onOpenFriends,
  onRequestAuth,
  onBack,
  onLogout
}: ProfileScreenProps) {
  const {
    width
  } = useWindowDimensions();
  const W = Math.min(width, 460);
  const hdrH = Math.max(52, Math.round(W * 0.142));
  const [editOpen, setEditOpen] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '/assets/av-me.webp');
  const [displayName, setDisplayName] = useState(user.displayName);
  const [handle, setHandle] = useState(user.handle);
  const [bio, setBio] = useState(user.bio || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [viewSection, setViewSection] = useState<'MATCHES' | 'LEDGER'>('MATCHES');
  const [ledgerFilter, setLedgerFilter] = useState<'ALL' | 'COINS' | 'USDT'>('ALL');
  const [selectedHonor, setSelectedHonor] = useState<HonorDetailPayload | null>(null);
  const openEdit = () => {
    setDisplayName(user.displayName);
    setHandle(user.handle);
    setBio(user.bio || '');
    setAvatarUrl(user.avatarUrl || '/assets/av-me.webp');
    setError(null);
    setEditOpen(true);
  };
  const saveEdit = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await updateProfile({
        displayName: displayName.trim() || user.displayName,
        handle: handle.trim(),
        bio: bio.trim(),
        avatarUrl
      });
      onAccountUpdated(res.account);
      setEditOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("kkcrpd2"));
    } finally {
      setSaving(false);
    }
  };
  const winRate = user.gamesPlayed > 0 ? Math.round(user.wins / user.gamesPlayed * 100) : 0;
  const xpMax = Math.max(100, user.xpNext || 100);
  const currentXp = Math.min(xpMax, Math.max(0, user.xp || 0));
  const xpPct = Math.min(100, Math.max(currentXp > 0 ? 5 : 0, Math.round(currentXp / xpMax * 100)));
  const refCode = user.handle.replace(/^@/, '').toUpperCase().slice(0, 8) || 'SHAH1405';
  const filteredTxs = transactions.filter(t => ledgerFilter === 'ALL' ? true : t.currency === ledgerFilter);
  const renderHeader = () => <View style={styles.topBarOuter}>
      <TwoPieceHeaderFrame width={W} height={hdrH} zIndex={12}>
        <View style={[styles.topBarRow, {
        height: hdrH
      }]}>
          <TouchableOpacity onPress={openEdit} style={styles.hdrIcBtn} accessibilityLabel={t('kav_edit_title')}>
            <Image source={{
            uri: uiAsset('/ui-p/pf-gear.webp'),
            cache: 'force-cache'
          }} style={styles.full} resizeMode="contain" />
          </TouchableOpacity>
          <Text style={styles.heading}>{t("karbz7e")}</Text>
          <TouchableOpacity onPress={onBack} style={styles.hdrIcBtn}>
            <Image source={{
            uri: uiAsset('/ui-p/pf-back.webp'),
            cache: 'force-cache'
          }} style={styles.full} resizeMode="contain" />
          </TouchableOpacity>
        </View>
      </TwoPieceHeaderFrame>
    </View>;
  if (user.isGuest) {
    return <ImageBackground source={{
      uri: uiAsset('/ui-p/pf-bg.webp'),
      cache: 'force-cache'
    }} style={styles.root} resizeMode="cover">
        {renderHeader()}
        <View style={styles.guestWrap}>
          <View style={styles.ornateCard}>
            <Text style={styles.guestTitle}>{t("karbz7e")}</Text>
            <Text style={styles.guestSub}>{t("k1an3tst")}</Text>
            <TouchableOpacity onPress={onRequestAuth} style={styles.goldBtn}>
              <Text style={styles.goldBtnText}>{t("k1x4zkhl")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ImageBackground>;
  }
  return <ImageBackground source={{
    uri: uiAsset('/ui-p/pf-bg.webp'),
    cache: 'force-cache'
  }} style={styles.root} resizeMode="cover">
      {/* Two-Piece Header matching Waiting Room's left/right gold split */}
      {renderHeader()}

      <ScrollView contentContainerStyle={styles.content}>
        {/* 1. PERSONAL HERO CARD */}
        <View style={styles.heroCard}>
          <View style={styles.heroTab}>
            <Text style={styles.heroTabText}>{t("kaemnp8")}</Text>
          </View>

          <View style={styles.heroRow}>
            {/* Left Avatar Medallion */}
            <View style={styles.avatarWrap}>
              <Image source={{
              uri: getAbsoluteAssetUri(user.avatarUrl),
              cache: 'force-cache'
            }} style={styles.avatar} />
              <View style={styles.levelBadge}>
                {user.isVip ? <Text style={styles.vipMini}>VIP</Text> : null}
                <Text style={styles.levelBadgeNum}>{toFa(user.level)}</Text>
              </View>
              <TouchableOpacity onPress={openEdit} style={styles.camBtn}>
                <Image source={{
                uri: uiAsset('/ui-p/pf-cam.webp'),
                cache: 'force-cache'
              }} style={{
                width: 16,
                height: 16
              }} resizeMode="contain" />
              </TouchableOpacity>
            </View>

            {/* Right Identity Column */}
            <View style={styles.idCol}>
              <View style={styles.nameRow}>
                <Text style={styles.displayName}>{user.displayName}</Text>
                <Image source={{
                uri: uiAsset('/ui-p/pf-verified.webp'),
                cache: 'force-cache'
              }} style={{
                width: 16,
                height: 16
              }} resizeMode="contain" />
              </View>
              <Text style={styles.handle}>ID: {user.handle}</Text>

              <View style={styles.lineRow}>
                <TouchableOpacity onPress={() => {
                setCopiedRef(true);
                setTimeout(() => setCopiedRef(false), 1600);
              }} style={styles.copyBtn}>
                  <Text style={styles.copyBtnText}>{copiedRef ? t("k2ufie3") : t("k389qzc")}</Text>
                </TouchableOpacity>
                <Text style={styles.refCode}>{refCode}</Text>
                <Text style={styles.lineK}>{t("k1g1n58x")}</Text>
              </View>

              <View style={styles.lineRow}>
                <Text style={styles.countryTxt}>{t("k1lry336")}</Text>
                <View style={styles.dialChip}>
                  <Text style={styles.dialChipTxt}>+98</Text>
                </View>
                <Image source={{
                uri: uiAsset('/ui-p/pf-flag.webp'),
                cache: 'force-cache'
              }} style={{
                width: 18,
                height: 12,
                borderRadius: 2
              }} resizeMode="cover" />
              </View>

              <View style={[styles.phonePill, user.phoneVerified && styles.phonePillOk]}>
                <Text style={[styles.phoneTxt, user.phoneVerified && {
                color: '#6ee7b7'
              }]}>
                  {user.phoneVerified && user.phone ? `✓ ${user.phone}` : t("k1y8ha71")}
                </Text>
              </View>
            </View>
          </View>

          {/* Bottom Level XP Strip */}
          <View style={styles.levelStrip}>
            <Image source={{
            uri: uiAsset('/ui-p/pf-crown.webp'),
            cache: 'force-cache'
          }} style={{
            width: 20,
            height: 20
          }} resizeMode="contain" />
            <View style={styles.xpWrap}>
              <View style={styles.xpTrack}>
                <View style={[styles.xpFill, {
                width: `${xpPct}%`
              }]} />
              </View>
              <Text style={styles.xpLabel}>
                {toFa(currentXp)}/{toFa(xpMax)}
              </Text>
            </View>
            <Text style={styles.lvTxt}>{t("k386xwc")}{toFa(user.level)}</Text>
          </View>
        </View>

        {/* 2. WALLET CARD */}
        <View style={styles.ornateCard}>
          <View style={styles.barsRow}>
            <TouchableOpacity style={styles.barWrap} onPress={() => onOpenWallet('deposit')}>
              <ImageBackground source={{
              uri: uiAsset('/ui-p/pf-bar-usdt.webp'),
              cache: 'force-cache'
            }} style={styles.barBg} resizeMode="stretch">
                <Text style={styles.barVal}>{formatUsdt(user.usdt)} توکر</Text>
              </ImageBackground>
            </TouchableOpacity>
            <TouchableOpacity style={styles.barWrap} onPress={() => onOpenWallet('exchange')}>
              <ImageBackground source={{
              uri: uiAsset('/ui-p/pf-bar-coin.webp'),
              cache: 'force-cache'
            }} style={styles.barBg} resizeMode="stretch">
                <Text style={styles.barVal}>{formatCoins(user.coins)}{t("k3870tk")}</Text>
              </ImageBackground>
            </TouchableOpacity>
          </View>

          <View style={styles.wBtnsRow}>
            <TouchableOpacity style={[styles.wBtn, styles.wBtnGreen]} onPress={() => onOpenWallet('exchange')}>
              <Text style={styles.wBtnGreenText}>{t("kwpkm4a")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.wBtn, styles.wBtnGold]} onPress={() => onOpenWallet('transfer')}>
              <Text style={styles.wBtnGoldText}>{t("k1a7vl7w")}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. ORNAMENTAL STATS 4-CELL CARD */}
        <View style={styles.ornateCard}>
          <View style={styles.cTitleRow}>
            <View style={styles.cRule} />
            <Text style={styles.cDia}>◆</Text>
            <Text style={styles.cTitle}>{t("kk7npfg")}</Text>
            <Text style={styles.cDia}>◆</Text>
            <View style={styles.cRule} />
          </View>

          <View style={styles.statsGrid}>
            <View style={styles.statCell}>
              <Text style={styles.statLbl}>{t("kzh77e7")}</Text>
              <Text style={styles.statVal}>{t("k3hnso")}</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLbl}>{t("k386z36")}</Text>
              <Text style={styles.statVal}>{toFa(user.shelemCount)}</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLbl}>{t("k1jwof1k")}</Text>
              <Text style={[styles.statVal, {
              color: '#6ee7b7'
            }]}>
                {toFa(user.wins)} ({toFa(winRate)}{t("k3irdk")}</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLbl}>{t("knrvev3")}</Text>
              <Text style={styles.statVal}>{toFa(user.gamesPlayed)}</Text>
            </View>
          </View>
        </View>

        {/* 4. MEDALS CARD */}
        <View style={styles.ornateCard}>
          <View style={styles.cTitleRow}>
            <View style={styles.cRule} />
            <Text style={styles.cDia}>◆</Text>
            <Text style={styles.cTitle}>{t("kcyc7fz")}</Text>
            <Text style={styles.cDia}>◆</Text>
            <View style={styles.cRule} />
          </View>
          <View style={styles.medalRow}>
            {getMedals().map(m => {
            const currentValue = m.metric === 'shelem' ? user.shelemCount : m.metric === 'wins' ? user.wins : m.metric === 'games' ? user.gamesPlayed : user.level;
            const earned = currentValue >= m.target;
            return <TouchableOpacity key={m.id} style={styles.medalItem} activeOpacity={0.8} onPress={() => setSelectedHonor({
              id: m.id,
              title: m.title,
              img: m.img,
              description: m.desc,
              unitLabel: m.unit,
              target: m.target,
              currentValue,
              earned,
              rewardCoins: m.rewardCoins
            })}>
                  <Image source={{
                uri: uiAsset(m.img),
                cache: 'force-cache'
              }} style={[styles.medalImg, !earned && {
                opacity: 0.55
              }]} resizeMode="contain" />
                  <Text style={styles.medalTitle}>{m.title}</Text>
                </TouchableOpacity>;
          })}
          </View>
        </View>

        {/* 5. FRIENDS & CONDUCT CARD */}
        <View style={styles.ornateCard}>
          <View style={styles.friendsTop}>
            <TouchableOpacity onPress={onOpenFriends} style={styles.friendsPillBtn}>
              <Text style={styles.friendsPillText}>{t("k1stmrja")}</Text>
            </TouchableOpacity>

            <View style={styles.fMid}>
              <View style={styles.stackedAvs}>
                <Image source={{
                uri: uiAsset('/av-1.webp'),
                cache: 'force-cache'
              }} style={[styles.miniAv, {
                zIndex: 3
              }]} />
                <Image source={{
                uri: uiAsset('/av-2.webp'),
                cache: 'force-cache'
              }} style={[styles.miniAv, {
                marginLeft: -8,
                zIndex: 2
              }]} />
                <Image source={{
                uri: uiAsset('/av-3.webp'),
                cache: 'force-cache'
              }} style={[styles.miniAv, {
                marginLeft: -8,
                zIndex: 1
              }]} />
              </View>
              <View style={{
              alignItems: 'flex-end'
            }}>
                <Text style={styles.fLbl}>{t("k1stmrja")}</Text>
                <Text style={styles.fVal}>—</Text>
              </View>
            </View>

            <View style={styles.conductBox}>
              <View style={{
              alignItems: 'flex-end'
            }}>
                <Text style={styles.fLbl}>{t("ky2ugnb")}</Text>
                <Text style={[styles.fVal, {
                color: '#f5d87d'
              }]}>{t("kzlfuw0")}</Text>
              </View>
              <Image source={{
              uri: uiAsset('/ui-p/pf-star.webp'),
              cache: 'force-cache'
            }} style={{
              width: 22,
              height: 22
            }} resizeMode="contain" />
            </View>
          </View>
          <View style={styles.bioBar}>
            <Text style={styles.bioText}>
              {user.bio || t("kgr7qsk")}
            </Text>
          </View>
        </View>

        {/* 6. MATCH HISTORY & FINANCIAL LEDGER SWITCHER */}
        <View style={styles.ornateCard}>
          <View style={styles.switcherHead}>
            <TouchableOpacity onPress={() => setViewSection('LEDGER')} style={[styles.swTab, viewSection === 'LEDGER' && styles.swTabOn]}>
              <Text style={[styles.swTabText, viewSection === 'LEDGER' && {
              color: '#f5d87d'
            }]}>{t("k1768wfw")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setViewSection('MATCHES')} style={[styles.swTab, viewSection === 'MATCHES' && styles.swTabOn]}>
              <Text style={[styles.swTabText, viewSection === 'MATCHES' && {
              color: '#f5d87d'
            }]}>{t("k1c1lilx")}</Text>
            </TouchableOpacity>
          </View>

          {viewSection === 'LEDGER' ? <>
              <View style={styles.filterRow}>
                {(['USDT', 'COINS', 'ALL'] as const).map(f => <TouchableOpacity key={f} onPress={() => setLedgerFilter(f)} style={[styles.filterPill, ledgerFilter === f && styles.filterPillOn]}>
                    <Text style={[styles.filterTxt, ledgerFilter === f && {
                color: '#f5d87d'
              }]}>
                      {f === 'ALL' ? t("k387f2w") : f === 'COINS' ? t("k3870tk") : t("k386q0a")}
                    </Text>
                  </TouchableOpacity>)}
              </View>
              {filteredTxs.length === 0 ? <Text style={styles.emptyTx}>{t("ksk1f41")}</Text> : filteredTxs.slice(0, 18).map(tx => <View key={tx.id} style={styles.txRow}>
                    <Text style={[styles.txAmount, {
              color: tx.direction === 'IN' ? '#6ee7b7' : '#f87171'
            }]}>
                      {tx.direction === 'IN' ? '+' : '-'}
                      {tx.currency === 'USDT' ? `${formatUsdt(tx.amountDelta)} توکر` : t("k199eqa9", {
                a0: formatCoins(tx.amountDelta)
              })}
                    </Text>
                    <View style={{
              flex: 1,
              alignItems: 'flex-end'
            }}>
                      <Text style={styles.txTitle}>{tx.titleFa}</Text>
                      <Text style={styles.txDate}>{tx.dateFa}</Text>
                    </View>
                  </View>)}
            </> : <Text style={styles.emptyTx}>
              {user.gamesPlayed > 0 ? t("k12us5mw", {
            a0: toFa(user.gamesPlayed)
          }) : t("k7hu3ij")}
            </Text>}
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={() => void onLogout()}>
          <Text style={styles.logoutText}>{t("k8yxafa")}</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Profile Modal (same as the web "settings & edit profile" sheet) */}
      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <View style={styles.modalOverlay}>
          <View testID="kb-lift" style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('kav_edit_title')}</Text>

            {/* Avatar row: pick a preset or upload + crop a custom photo */}
            <View style={styles.avatarEditRow}>
              <View style={styles.avatarEditPreviewWrap}>
                <Image source={{ uri: getAbsoluteAssetUri(avatarUrl), cache: 'force-cache' }} style={styles.avatarEditPreview} resizeMode="cover" />
              </View>
              <TouchableOpacity activeOpacity={0.86} style={styles.avatarEditBtn} onPress={() => setCropOpen(true)}>
                <Text style={styles.avatarEditBtnTxt}>{t('kav_avatar_row')}</Text>
                <Text style={styles.avatarEditHint}>{t('kav_edit_avatar_hint')}</Text>
              </TouchableOpacity>
            </View>

            <TextInput value={displayName} onChangeText={setDisplayName} placeholder={t("kbb836d")} placeholderTextColor="#8ba49b" style={styles.input} />
            <TextInput value={handle} onChangeText={setHandle} placeholder="@handle" placeholderTextColor="#8ba49b" autoCapitalize="none" style={[styles.input, {
            textAlign: 'left'
          }]} />
            <TextInput value={bio} onChangeText={setBio} placeholder={t("k161ilbc")} placeholderTextColor="#8ba49b" multiline style={[styles.input, {
            minHeight: 68
          }]} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.wBtnsRow}>
              <TouchableOpacity style={[styles.wBtn, styles.wBtnGreen]} onPress={() => setEditOpen(false)}>
                <Text style={styles.wBtnGreenText}>{t("k1nlv68w")}</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={saving} style={[styles.wBtn, styles.wBtnGold]} onPress={() => void saveEdit()}>
                {saving ? <ActivityIndicator size="small" color="#2b1803" /> : <Text style={styles.wBtnGoldText}>{t("ky9aeqv")}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <AvatarCropModal
        visible={cropOpen}
        currentAvatar={avatarUrl}
        onClose={() => setCropOpen(false)}
        onSaveAvatar={url => setAvatarUrl(url)}
      />

      <HonorDetailModal honor={selectedHonor} onClose={() => setSelectedHonor(null)} />
    </ImageBackground>;
}
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#051a24'
  },
  full: {
    width: '100%',
    height: '100%'
  },
  topBarOuter: {
    width: '100%',
    alignItems: 'center',
    zIndex: 12
  },
  topBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12
  },
  hdrIcBtn: {
    width: 32,
    height: 32
  },
  heading: {
    color: '#f5d87d',
    fontSize: 16,
    fontWeight: '900'
  },
  guestWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 18
  },
  guestTitle: {
    color: '#f4dda6',
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center'
  },
  guestSub: {
    color: '#c9dcf3',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 19
  },
  content: {
    padding: 12,
    gap: 11,
    paddingBottom: 28
  },
  heroCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#d2b47c',
    backgroundColor: 'rgba(7, 29, 36, 0.9)',
    padding: 12,
    gap: 10
  },
  heroTab: {
    alignSelf: 'center',
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    paddingHorizontal: 12,
    paddingVertical: 2.5
  },
  heroTabText: {
    color: '#f5d87d',
    fontSize: 10,
    fontWeight: '900'
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  avatarWrap: {
    width: 84,
    height: 84,
    position: 'relative'
  },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2.5,
    borderColor: '#e2b85c'
  },
  levelBadge: {
    position: 'absolute',
    bottom: -4,
    left: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#07241d',
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: '#f5d87d',
    paddingHorizontal: 7,
    paddingVertical: 1.5
  },
  vipMini: {
    color: '#f5d87d',
    fontSize: 8.5,
    fontWeight: '900'
  },
  levelBadgeNum: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '900'
  },
  camBtn: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#0e3f32',
    borderWidth: 1.5,
    borderColor: '#f5d87d',
    alignItems: 'center',
    justifyContent: 'center'
  },
  idCol: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 3
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  displayName: {
    color: '#fff6e5',
    fontSize: 17,
    fontWeight: '900'
  },
  handle: {
    color: '#a9c2dc',
    fontSize: 11.5,
    fontWeight: '700'
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1
  },
  lineK: {
    color: '#d9c79b',
    fontSize: 10.5
  },
  refCode: {
    color: '#f5d87d',
    fontSize: 11,
    fontWeight: '900'
  },
  copyBtn: {
    backgroundColor: 'rgba(212, 175, 55, 0.2)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.5)',
    paddingHorizontal: 7,
    paddingVertical: 1.5
  },
  copyBtnText: {
    color: '#ffe6ac',
    fontSize: 9.5,
    fontWeight: '800'
  },
  dialChip: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1
  },
  dialChipTxt: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '800'
  },
  countryTxt: {
    color: '#d6cbb3',
    fontSize: 10.5
  },
  phonePill: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    backgroundColor: 'rgba(120, 53, 15, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 2.5,
    marginTop: 2
  },
  phonePillOk: {
    borderColor: 'rgba(52, 211, 153, 0.5)',
    backgroundColor: 'rgba(6, 78, 59, 0.45)'
  },
  phoneTxt: {
    color: '#fde68a',
    fontSize: 9.5,
    fontWeight: '800'
  },
  levelStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(4, 20, 16, 0.72)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.32)',
    paddingHorizontal: 10,
    paddingVertical: 7
  },
  lvTxt: {
    color: '#f5d87d',
    fontSize: 11,
    fontWeight: '900'
  },
  xpWrap: {
    flex: 1,
    gap: 2
  },
  xpTrack: {
    height: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    overflow: 'hidden'
  },
  xpFill: {
    height: '100%',
    backgroundColor: '#2dd4bf',
    borderRadius: 99
  },
  xpLabel: {
    color: '#a9c2dc',
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'center'
  },
  ornateCard: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#d2b47c',
    backgroundColor: 'rgba(7, 29, 36, 0.88)',
    padding: 12,
    gap: 10
  },
  barsRow: {
    flexDirection: 'row',
    gap: 8
  },
  barWrap: {
    flex: 1
  },
  barBg: {
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 26
  },
  barVal: {
    color: '#fff6e5',
    fontSize: 12.5,
    fontWeight: '900'
  },
  wBtnsRow: {
    flexDirection: 'row',
    gap: 8
  },
  wBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center'
  },
  wBtnGold: {
    backgroundColor: '#e2b85c',
    borderWidth: 1.5,
    borderColor: '#fff0d2'
  },
  wBtnGoldText: {
    color: '#2b1803',
    fontSize: 12.5,
    fontWeight: '900'
  },
  wBtnGreen: {
    backgroundColor: '#0e4432',
    borderWidth: 1.5,
    borderColor: '#58b38b'
  },
  wBtnGreenText: {
    color: '#f3f7f4',
    fontSize: 12.5,
    fontWeight: '900'
  },
  goldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2',
    marginTop: 6
  },
  goldBtnText: {
    color: '#2b1803',
    fontSize: 13.5,
    fontWeight: '900'
  },
  cTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  cRule: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(212, 175, 55, 0.35)'
  },
  cDia: {
    color: '#f5d87d',
    fontSize: 9
  },
  cTitle: {
    color: '#f5d87d',
    fontSize: 13.5,
    fontWeight: '900'
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 6
  },
  statCell: {
    flex: 1,
    backgroundColor: 'rgba(3, 18, 26, 0.72)',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
    paddingVertical: 9,
    alignItems: 'center'
  },
  statLbl: {
    color: '#a9c2dc',
    fontSize: 10
  },
  statVal: {
    color: '#f5d87d',
    fontSize: 12.5,
    fontWeight: '900',
    marginTop: 2
  },
  medalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  medalItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3
  },
  medalImg: {
    width: 42,
    height: 42
  },
  medalTitle: {
    color: '#d9c79b',
    fontSize: 8.5,
    fontWeight: '700',
    textAlign: 'center'
  },
  friendsTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  friendsPillBtn: {
    backgroundColor: '#145340',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#f5d87d',
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  friendsPillText: {
    color: '#ffe6ac',
    fontSize: 11.5,
    fontWeight: '900'
  },
  fMid: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  stackedAvs: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  miniAv: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#f5d87d'
  },
  conductBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  fLbl: {
    color: '#a9c2dc',
    fontSize: 9.5
  },
  fVal: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '900'
  },
  bioBar: {
    borderRadius: 10,
    backgroundColor: 'rgba(3, 18, 26, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
    paddingVertical: 8,
    paddingHorizontal: 10
  },
  bioText: {
    color: '#e5e7eb',
    fontSize: 11.5,
    textAlign: 'right'
  },
  switcherHead: {
    flexDirection: 'row',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.28)',
    paddingBottom: 8
  },
  swTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    alignItems: 'center'
  },
  swTabOn: {
    backgroundColor: '#145340',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.55)'
  },
  swTabText: {
    color: 'rgba(217, 199, 155, 0.78)',
    fontSize: 11.5,
    fontWeight: '900'
  },
  filterRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(3,18,26,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)'
  },
  filterPillOn: {
    backgroundColor: '#145340',
    borderColor: '#f5d87d'
  },
  filterTxt: {
    color: '#d9c79b',
    fontSize: 10.5,
    fontWeight: '800'
  },
  emptyTx: {
    color: '#a9c2dc',
    fontSize: 11.5,
    textAlign: 'center',
    paddingVertical: 10
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)'
  },
  txAmount: {
    fontSize: 12,
    fontWeight: '900'
  },
  txTitle: {
    color: '#f5efe2',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'right'
  },
  txDate: {
    color: '#a9c2dc',
    fontSize: 10,
    textAlign: 'right'
  },
  logoutBtn: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#f87171',
    backgroundColor: 'rgba(127, 29, 29, 0.45)',
    paddingVertical: 12,
    alignItems: 'center'
  },
  logoutText: {
    color: '#fecaca',
    fontWeight: '900',
    fontSize: 13.5
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 20
  },
  modalCard: {
    backgroundColor: '#07241d',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#d2b47c',
    padding: 18,
    gap: 10
  },
  modalTitle: {
    color: '#f5d87d',
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center'
  },
  input: {
    backgroundColor: '#031712',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#fff6e5',
    textAlign: 'right'
  },
  avatarEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(6, 34, 28, 0.85)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.32)',
    padding: 10
  },
  avatarEditPreviewWrap: {
    width: 62,
    height: 62,
    borderRadius: 31,
    padding: 2.5,
    borderWidth: 2,
    borderColor: '#e2b85c',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#041a14'
  },
  avatarEditPreview: {
    width: '100%',
    height: '100%',
    borderRadius: 999
  },
  avatarEditBtn: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 3
  },
  avatarEditBtnTxt: {
    color: '#f5d87d',
    fontSize: 12.5,
    fontWeight: '900'
  },
  avatarEditHint: {
    color: '#9cb4cf',
    fontSize: 10,
    textAlign: 'right'
  },
  error: {
    color: '#ff7b70',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center'
  }
});
