import { t } from "../i18n";
import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { triggerReferralStage, watchAdReward } from '../api/client';
import { DAILY_STREAK_TABLE, REFERRAL_LOYAL_FRIEND_TARGET, uiAsset } from '../data/tables';
import { formatCoins, toFa } from '../theme';
import type { TransactionItem, UserAccount } from '../types';
interface RewardsScreenProps {
  user: UserAccount;
  onOpenWheel: () => void;
  onOpenDaily: () => void;
  onOpenReferral: () => void;
  onOpenTables: () => void;
  onOpenMarket?: () => void;
  onRequestAuth?: () => void;
  onWalletUpdated?: (coins: number, usdt: number, txs: TransactionItem[]) => void;
  onAccountUpdated?: (partial: Partial<UserAccount>) => void;
}
export function RewardsScreen({
  user,
  onOpenWheel,
  onOpenDaily,
  onOpenReferral,
  onOpenTables,
  onOpenMarket,
  onRequestAuth,
  onWalletUpdated,
  onAccountUpdated
}: RewardsScreenProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [adUnavailable, setAdUnavailable] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  if (user.isGuest) {
    return <View style={styles.guestWrap}>
        <View style={styles.guestCard}>
          <View style={styles.guestIconBox}>
            <Text style={{
            fontSize: 28
          }}>🎁</Text>
          </View>
          <Text style={styles.guestTitle}>{t("k1orgliy")}</Text>
          <Text style={styles.guestSub}>{t("kn60emr")}</Text>
          <TouchableOpacity onPress={onRequestAuth} style={styles.goldBtn}>
            <Text style={styles.goldBtnText}>{t("k1x4zkhl")}</Text>
          </TouchableOpacity>
        </View>
      </View>;
  }
  const todayKey = new Date().toISOString().slice(0, 10);
  const streakDay = Math.min(15, Math.max(1, user.dailyStreakDay || 1));
  const dailyClaimed = Boolean(user.dailyClaimedToday) || user.lastDailyClaimDate === todayKey;
  const canSpinToday = user.canSpinToday ?? true;
  const todayReward = DAILY_STREAK_TABLE[streakDay - 1]?.coins ?? 5;
  const verifiedCount = user.verifiedReferrals ?? 0;
  const pendingCount = user.pendingReferrals ?? 0;
  const loyalProgress = Math.min(100, Math.round(verifiedCount / REFERRAL_LOYAL_FRIEND_TARGET * 100));
  const refCode = user.referralCode || user.handle.replace(/^@/, '').toUpperCase().slice(0, 8) || 'SHAH1405';
  const inviteLink = `https://shelem.live/invite/${refCode}`;
  const handleCopyInvite = () => {
    try {
      const nav = (globalThis as {
        navigator?: {
          clipboard?: {
            writeText: (t: string) => Promise<void>;
          };
        };
      }).navigator;
      nav?.clipboard?.writeText(inviteLink).catch(() => {});
    } catch {
      // ignore
    }
    setCopied(true);
    setAdUnavailable(false);
    setNotice(t("kzowa1q"));
    setTimeout(() => setCopied(false), 1800);
  };
  const handleReferralStage = async (stage: 'INSTALL' | 'VERIFY_LEVEL_1') => {
    if (busyKey) return;
    setBusyKey(stage);
    setAdUnavailable(false);
    try {
      const res = await triggerReferralStage(stage);
      onWalletUpdated?.(res.coins, res.usdt, res.transactions || []);
      if (res.progression) {
        onAccountUpdated?.({
          verifiedReferrals: res.progression.verifiedReferrals,
          pendingReferrals: res.progression.pendingReferrals,
          referralEarnings: res.progression.verifiedReferrals * 150 + res.progression.pendingReferrals * 50,
          level: res.progression.level,
          xp: res.progression.xp,
          xpNext: res.progression.xpNext
        });
      }
      setNotice(res.loyalFriendUnlocked ? t("k1qvjdfh", {
        a0: formatCoins(res.awardedCoins)
      }) : t("k1jjvq12", {
        a0: formatCoins(res.awardedCoins)
      }));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : t("kkzvkaf"));
    } finally {
      setBusyKey(null);
    }
  };
  const handleWatchAdCoins = async () => {
    if (busyKey) return;
    setBusyKey('AD');
    setAdUnavailable(false);
    try {
      const res = await watchAdReward('COINS');
      if (res.available) {
        onWalletUpdated?.(res.coins, res.usdt, res.transactions || []);
        setNotice(t("k1yopbwm", {
          a0: formatCoins(res.awardedCoins || 15)
        }));
      } else {
        setAdUnavailable(true);
        setNotice(res.message || t("k1j3dpif"));
      }
    } catch {
      setAdUnavailable(true);
      setNotice(t("k1j3dpif"));
    } finally {
      setBusyKey(null);
    }
  };
  return <ScrollView contentContainerStyle={styles.content}>
      {/* 1. Royal Hero Header with 3 Stat Tiles */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.heroCoinBox}>
            <Image source={{
            uri: uiAsset('/ui-s/s-chip-gold.webp'),
            cache: 'force-cache'
          }} style={{
            width: 32,
            height: 32
          }} resizeMode="contain" />
          </View>
          <View style={{
          flex: 1,
          alignItems: 'flex-end'
        }}>
            <Text style={styles.heroTitle}>{t("k1wdt7st")}</Text>
            <Text style={styles.heroSub}>{t("kvjsydx")}</Text>
          </View>
        </View>

        <View style={styles.heroStats}>
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatLbl}>{t("kvgtve4")}</Text>
            <Text style={[styles.heroStatVal, {
            color: '#ffe6ac'
          }]}>{toFa(pendingCount)}{t("k387e4d")}</Text>
          </View>
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatLbl}>{t("k1fpazt3")}</Text>
            <Text style={[styles.heroStatVal, {
            color: '#7ef3cf'
          }]}>{toFa(verifiedCount)}{t("k387e4d")}</Text>
          </View>
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatLbl}>{t("k1ouexuu")}</Text>
            <Text style={[styles.heroStatVal, {
            color: '#f5d87d'
          }]}>
              {toFa(streakDay)} / {toFa(15)}
            </Text>
          </View>
        </View>
      </View>

      {notice ? <View style={styles.noticeBox}>
          <Text style={styles.noticeText}>{notice}</Text>
          {adUnavailable && onOpenMarket ? <TouchableOpacity onPress={onOpenMarket} style={[styles.goldBtn, {
        paddingVertical: 6,
        marginTop: 8
      }]}>
              <Text style={styles.goldBtnText}>{t("k1lq5kjv")}</Text>
            </TouchableOpacity> : null}
        </View> : null}

      {/* 2. Side-by-side 2-Column Daily Gift & Lucky Wheel Cards */}
      <View style={styles.twoCol}>
        <TouchableOpacity onPress={onOpenWheel} style={[styles.actionCard, styles.wheelCard]}>
          <View style={styles.actionHead}>
            <View style={[styles.statusBadge, {
            backgroundColor: canSpinToday ? '#2dd4bf' : 'rgba(255,255,255,0.2)'
          }]}>
              <Text style={[styles.statusBadgeText, {
              color: canSpinToday ? '#041812' : '#fff'
            }]}>
                {canSpinToday ? t("kxzsey1") : t("k1j722dp")}
              </Text>
            </View>
            <View style={[styles.actionIconBox, {
            borderColor: 'rgba(45,212,191,0.45)'
          }]}>
              <Image source={{
              uri: uiAsset('/ui-h/h-wheel.webp'),
              cache: 'force-cache'
            }} style={{
              width: 28,
              height: 28
            }} resizeMode="contain" />
            </View>
          </View>
          <Text style={styles.actionTitle}>{t("kaq1c3h")}</Text>
          <Text style={styles.actionSub}>
            {canSpinToday ? t("k1p9oew") : t("k1r1ck6t")}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={onOpenDaily} style={[styles.actionCard, styles.dailyCard]}>
          <View style={styles.actionHead}>
            <View style={[styles.statusBadge, {
            backgroundColor: dailyClaimed ? 'rgba(255,255,255,0.2)' : '#f5d87d'
          }]}>
              <Text style={[styles.statusBadgeText, {
              color: dailyClaimed ? '#fff' : '#211404'
            }]}>
                {dailyClaimed ? t("k1eib3vi") : `+${toFa(todayReward)}`}
              </Text>
            </View>
            <View style={[styles.actionIconBox, {
            borderColor: 'rgba(245,216,125,0.45)'
          }]}>
              <Text style={{
              fontSize: 18
            }}>📅</Text>
            </View>
          </View>
          <Text style={styles.actionTitle}>{t("k1lyaovo")}</Text>
          <Text style={styles.actionSub}>{t("k386wnk")}{toFa(streakDay)}{t("kb55svz")}</Text>
        </TouchableOpacity>
      </View>

      {/* 3. Featured 2-Stage Referral Hub */}
      <View style={styles.refCard}>
        <View style={styles.refHead}>
          <View style={styles.bonusBadge}>
            <Text style={styles.bonusBadgeText}>{t("kfilh2h")}</Text>
          </View>
          <View style={{
          flex: 1,
          alignItems: 'flex-end'
        }}>
            <Text style={styles.refTitle}>{t("k1ja6doh")}</Text>
            <Text style={styles.refRule}>{t("kfxofic")}</Text>
          </View>
        </View>

        <View style={styles.refBreakdown}>
          <View style={styles.refTwoCol}>
            <View style={styles.refPendingTile}>
              <Text style={{
              fontSize: 18
            }}>⏳</Text>
              <View style={{
              alignItems: 'flex-end'
            }}>
                <Text style={styles.refTileLbl}>{t("k2e004")}</Text>
                <Text style={[styles.refTileVal, {
                color: '#f5d87d'
              }]}>{toFa(pendingCount)}{t("k387e4d")}</Text>
              </View>
            </View>
            <View style={styles.refVerifiedTile}>
              <Text style={{
              fontSize: 18
            }}>✅</Text>
              <View style={{
              alignItems: 'flex-end'
            }}>
                <Text style={styles.refTileLbl}>{t("k1fpazt3")}</Text>
                <Text style={[styles.refTileVal, {
                color: '#7ef3cf'
              }]}>{toFa(verifiedCount)}{t("k387e4d")}</Text>
              </View>
            </View>
          </View>
          <View style={styles.trackBar}>
            <View style={[styles.trackFill, {
            width: `${Math.max(4, loyalProgress)}%`
          }]} />
          </View>
          <View style={styles.refCodeRow}>
            <Text style={styles.refCodeMono}>{t("k1g1n58x")}{refCode}</Text>
            <Text style={styles.footMuted}>
              {toFa(verifiedCount)} / {toFa(REFERRAL_LOYAL_FRIEND_TARGET)}
            </Text>
          </View>
        </View>

        {/* Loyal Friend Medal Bar */}
        <View style={styles.loyalBox}>
          <View style={styles.loyalHead}>
            <Text style={styles.loyalCount}>
              {toFa(verifiedCount)}/{toFa(REFERRAL_LOYAL_FRIEND_TARGET)}
            </Text>
            <Text style={styles.loyalTitle}>{t("k1sn8b8w")}</Text>
          </View>
          <View style={styles.trackBar}>
            <View style={[styles.trackFillGold, {
            width: `${Math.max(4, loyalProgress)}%`
          }]} />
          </View>
          <Text style={styles.loyalFoot}>
            {toFa(Math.max(0, REFERRAL_LOYAL_FRIEND_TARGET - verifiedCount))}{t("kkhefm1")}</Text>
        </View>

        {/* Copy Invite Link Box */}
        <View style={styles.linkBox}>
          <TouchableOpacity onPress={handleCopyInvite} style={styles.copyBtn}>
            <Text style={styles.copyBtnText}>{copied ? t("k2ufie3") : t("k389qzc")}</Text>
          </TouchableOpacity>
          <Text numberOfLines={1} style={styles.linkText}>
            {inviteLink}
          </Text>
        </View>

        <View style={styles.refActions}>
          <TouchableOpacity disabled={Boolean(busyKey)} onPress={() => void handleReferralStage('VERIFY_LEVEL_1')} style={styles.greenBtn}>
            <Text style={styles.greenBtnText}>{t("k1wufldw")}</Text>
          </TouchableOpacity>
          <TouchableOpacity disabled={Boolean(busyKey)} onPress={() => void handleReferralStage('INSTALL')} style={styles.goldBtnSmall}>
            <Text style={styles.goldBtnText}>{t("kj7s2xn")}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={onOpenReferral} style={{
        alignItems: 'center',
        paddingTop: 2
      }}>
          <Text style={{
          color: '#d9c79b',
          fontSize: 10.5,
          fontWeight: '700'
        }}>{t("k1ppo8dl")}</Text>
        </TouchableOpacity>
      </View>

      {/* 4. Watch Ad Reward Card */}
      <TouchableOpacity disabled={busyKey === 'AD'} onPress={() => void handleWatchAdCoins()} style={styles.adCard}>
        <View style={styles.adPill}>
          <Text style={styles.adPillText}>{busyKey === 'AD' ? '...' : t("ky5frjq")}</Text>
        </View>
        <View style={styles.adRight}>
          <View style={{
          alignItems: 'flex-end'
        }}>
            <Text style={styles.adTitle}>{t("k16m5idl")}</Text>
            <Text style={styles.adSub}>+{formatCoins(15)}{t("k1avglmw")}</Text>
          </View>
          <View style={styles.adIcon}>
            <Text style={{
            fontSize: 18
          }}>▶</Text>
          </View>
        </View>
      </TouchableOpacity>

      <TouchableOpacity onPress={onOpenTables} style={styles.playLinkBtn}>
        <Text style={styles.playLinkText}>{t("k1obk23n")}</Text>
      </TouchableOpacity>
    </ScrollView>;
}
const styles = StyleSheet.create({
  content: {
    padding: 12,
    gap: 11,
    paddingBottom: 24
  },
  guestWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 18
  },
  guestCard: {
    borderRadius: 20,
    backgroundColor: 'rgba(6, 28, 22, 0.95)',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    padding: 24,
    alignItems: 'center',
    gap: 12
  },
  guestIconBox: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: '#0e3f32',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  guestTitle: {
    color: '#f5d87d',
    fontSize: 17,
    fontWeight: '900'
  },
  guestSub: {
    color: '#d9c79b',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 19
  },
  heroCard: {
    borderRadius: 18,
    padding: 14,
    backgroundColor: '#0d3f31',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    gap: 12
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  heroCoinBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(245, 216, 125, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  heroTitle: {
    color: '#ffe6ac',
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'right'
  },
  heroSub: {
    color: 'rgba(217, 199, 155, 0.85)',
    fontSize: 11,
    textAlign: 'right',
    marginTop: 2
  },
  heroStats: {
    flexDirection: 'row',
    gap: 7
  },
  heroStatTile: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 8,
    alignItems: 'center'
  },
  heroStatLbl: {
    color: 'rgba(217, 199, 155, 0.78)',
    fontSize: 10
  },
  heroStatVal: {
    fontSize: 13.5,
    fontWeight: '900',
    marginTop: 2
  },
  noticeBox: {
    borderRadius: 12,
    padding: 10,
    backgroundColor: 'rgba(6, 56, 44, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)'
  },
  noticeText: {
    color: '#ffe6ac',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center'
  },
  twoCol: {
    flexDirection: 'row',
    gap: 9
  },
  actionCard: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1.5,
    gap: 8,
    alignItems: 'flex-end'
  },
  dailyCard: {
    backgroundColor: '#0e3c2e',
    borderColor: 'rgba(245, 216, 125, 0.58)'
  },
  wheelCard: {
    backgroundColor: '#0d3643',
    borderColor: 'rgba(45, 212, 191, 0.6)'
  },
  actionHead: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  actionIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  statusBadge: {
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 3
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '900'
  },
  actionTitle: {
    color: '#f5eedc',
    fontSize: 12.5,
    fontWeight: '900',
    textAlign: 'right'
  },
  actionSub: {
    color: 'rgba(217, 199, 155, 0.82)',
    fontSize: 10,
    textAlign: 'right'
  },
  refCard: {
    borderRadius: 18,
    padding: 13,
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    gap: 10
  },
  refHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8
  },
  bonusBadge: {
    borderRadius: 10,
    backgroundColor: 'rgba(245, 216, 125, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    paddingHorizontal: 9,
    paddingVertical: 4
  },
  bonusBadgeText: {
    color: '#f5d87d',
    fontSize: 10.5,
    fontWeight: '900'
  },
  refTitle: {
    color: '#ffe6ac',
    fontSize: 13.5,
    fontWeight: '900',
    textAlign: 'right'
  },
  refRule: {
    color: 'rgba(217, 199, 155, 0.82)',
    fontSize: 10.5,
    textAlign: 'right',
    lineHeight: 16,
    marginTop: 2
  },
  refBreakdown: {
    borderRadius: 12,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)',
    padding: 10,
    gap: 8
  },
  refTwoCol: {
    flexDirection: 'row',
    gap: 8
  },
  refVerifiedTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    backgroundColor: 'rgba(6, 78, 59, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    padding: 9
  },
  refPendingTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    backgroundColor: 'rgba(120, 53, 15, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    padding: 9
  },
  refTileLbl: {
    color: 'rgba(245,238,220,0.8)',
    fontSize: 9.5
  },
  refTileVal: {
    fontSize: 14,
    fontWeight: '900'
  },
  trackBar: {
    height: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(0,0,0,0.5)',
    overflow: 'hidden'
  },
  trackFill: {
    height: '100%',
    backgroundColor: '#2dd4bf',
    borderRadius: 99
  },
  trackFillGold: {
    height: '100%',
    backgroundColor: '#f5d87d',
    borderRadius: 99
  },
  refCodeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  refCodeMono: {
    color: '#f5d87d',
    fontSize: 10.5,
    fontWeight: '900'
  },
  footMuted: {
    color: 'rgba(217, 199, 155, 0.78)',
    fontSize: 10
  },
  loyalBox: {
    borderRadius: 12,
    backgroundColor: '#06221b',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    padding: 10,
    gap: 6
  },
  loyalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  loyalTitle: {
    color: '#ffe6ac',
    fontSize: 11,
    fontWeight: '900'
  },
  loyalCount: {
    color: '#f5d87d',
    fontSize: 11,
    fontWeight: '900'
  },
  loyalFoot: {
    color: 'rgba(217, 199, 155, 0.75)',
    fontSize: 10,
    textAlign: 'right'
  },
  linkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    padding: 8
  },
  linkText: {
    flex: 1,
    color: '#f5d87d',
    fontSize: 10.5,
    fontWeight: '700'
  },
  copyBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  copyBtnText: {
    color: '#2b1803',
    fontSize: 11,
    fontWeight: '900'
  },
  refActions: {
    flexDirection: 'row',
    gap: 8
  },
  goldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2'
  },
  goldBtnSmall: {
    flex: 1,
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2'
  },
  goldBtnText: {
    color: '#211404',
    fontSize: 11.5,
    fontWeight: '900'
  },
  greenBtn: {
    flex: 1,
    backgroundColor: '#145340',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2dd4bf'
  },
  greenBtnText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '900'
  },
  adCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    padding: 12,
    backgroundColor: '#0c352f',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.45)'
  },
  adRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  adIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: 'rgba(45, 212, 191, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.4)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  adTitle: {
    color: '#f5eedc',
    fontSize: 12.5,
    fontWeight: '900'
  },
  adSub: {
    color: '#2dd4bf',
    fontSize: 10.5,
    fontWeight: '800',
    marginTop: 1
  },
  adPill: {
    backgroundColor: 'rgba(45, 212, 191, 0.2)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.45)',
    paddingHorizontal: 13,
    paddingVertical: 7
  },
  adPillText: {
    color: '#7ef3cf',
    fontSize: 11,
    fontWeight: '900'
  },
  playLinkBtn: {
    alignItems: 'center',
    paddingVertical: 6
  },
  playLinkText: {
    color: '#f5d87d',
    fontSize: 11.5,
    fontWeight: '800'
  }
});
