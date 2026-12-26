import { t } from "../i18n";
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { claimLeagueReward, fetchLeaguesConfig, type ServerLeagueConfigResponse } from '../api/client';
import { uiAsset } from '../data/tables';
import { formatUsdt, toFa } from '../theme';
import type { TransactionItem, UserAccount } from '../types';
interface LeaguesScreenProps {
  user: UserAccount;
  onOpenTables: () => void;
  onWalletUpdated?: (coins: number, usdt: number, txs: TransactionItem[]) => void;
}
type Period = 'weekly' | 'monthly' | 'seasonal';
const PERIOD_TABS: Array<{
  id: Period;
  label: string;
  prizeUsdt: number;
  defaultSecs: number;
}> = [{
  id: 'weekly',
  label: 'هفتگی',
  prizeUsdt: 50,
  defaultSecs: 3 * 86400 + 14 * 3600 + 27 * 60 + 45
}, {
  id: 'monthly',
  label: 'ماهانه',
  prizeUsdt: 100,
  defaultSecs: 18 * 86400 + 6 * 3600 + 12 * 60
}, {
  id: 'seasonal',
  label: 'فصلی',
  prizeUsdt: 200,
  defaultSecs: 64 * 86400 + 11 * 3600 + 5 * 60
}];
const DEFAULT_TIERS = [{
  name: 'تازه‌کار',
  img: '/league-rookie-cut.webp',
  range: '۰ - ۱۰۰ امتیاز'
}, {
  name: 'نقره‌ای',
  img: '/league-silver-cut.webp',
  range: '۱۰۰ - ۳۰۰ امتیاز'
}, {
  name: 'طلایی',
  img: '/league-gold-cut.webp',
  range: '۳۰۰ - ۷۰۰ امتیاز'
}, {
  name: 'پلاتینیوم',
  img: '/league-platinum-cut.webp',
  range: '+۷۰۰ امتیاز'
}, {
  name: 'افسانه‌ای',
  img: '/league-legend-cut.webp',
  range: '+۱,۵۰۰ امتیاز'
}];
function formatCountdown(totalSec: number): string {
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor(totalSec % 86400 / 3600);
  const mins = Math.floor(totalSec % 3600 / 60);
  const secs = totalSec % 60;
  return t("kzzcm6d", {
    a0: toFa(days),
    a1: toFa(String(hours).padStart(2, '0')),
    a2: toFa(String(mins).padStart(2, '0')),
    a3: toFa(String(secs).padStart(2, '0'))
  });
}
export function LeaguesScreen({
  user,
  onOpenTables,
  onWalletUpdated
}: LeaguesScreenProps) {
  const [period, setPeriod] = useState<Period>('weekly');
  const [config, setConfig] = useState<ServerLeagueConfigResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(PERIOD_TABS[0].defaultSecs);
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [claimMsg, setClaimMsg] = useState<string | null>(null);
  const handleClaim = async () => {
    if (claiming || claimed || !config?.seasonId || user.isGuest) return;
    setClaiming(true);
    setClaimMsg(null);
    try {
      const res = await claimLeagueReward({
        seasonId: config.seasonId,
        prizeUsdt: Math.min(50, config.prizeUsdt ?? 0),
        bonusCoins: 250
      });
      onWalletUpdated?.(res.coins, res.usdt, res.transactions || []);
      setClaimed(true);
      setClaimMsg(t("k1fhvc3t"));
    } catch (e) {
      setClaimMsg(e instanceof Error ? e.message : t("k1ii4zh"));
    } finally {
      setClaiming(false);
    }
  };
  useEffect(() => {
    let active = true;
    const fallback = PERIOD_TABS.find(t => t.id === period) || PERIOD_TABS[0];
    setLoading(true);
    fetchLeaguesConfig(period).then(res => {
      if (!active) return;
      setConfig(res);
      setSecondsLeft(res.secondsLeft || fallback.defaultSecs);
    }).catch(() => {
      if (!active) return;
      setSecondsLeft(fallback.defaultSecs);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [period]);
  useEffect(() => {
    const t = setInterval(() => {
      setSecondsLeft(prev => prev > 1 ? prev - 1 : 7 * 86400);
    }, 1000);
    return () => clearInterval(t);
  }, []);
  const currentTab = PERIOD_TABS.find(t => t.id === period) || PERIOD_TABS[0];
  const announcement = config?.announcement ?? {
    visible: true,
    title: t("k66s0py"),
    body: t("k1g2xxfy")
  };
  const milestone = config?.milestone ?? {
    visible: true,
    label: t("k1n5fifl"),
    currentInstalls: 0,
    targetInstalls: 10000
  };
  const installPct = Math.min(100, Math.max(4, Math.round(milestone.currentInstalls / Math.max(1, milestone.targetInstalls) * 100)));
  const prizeUsdt = config?.prizeUsdt ?? currentTab.prizeUsdt;
  const leagueTitle = config?.title || (period === 'weekly' ? t("k1pskmbx") : period === 'monthly' ? t("k1udxf9j") : t("kk8eqcm"));
  const leagueSub = config?.subtitle || (period === 'weekly' ? t("kn6d4kl") : period === 'monthly' ? t("k5jj8z6") : t("k1ep02z3"));
  const myRank = config?.myStats?.rank ?? 0;
  const myPoints = config?.myStats?.points ?? user.wins * 3;
  const myWins = config?.myStats?.defaultWins ?? user.wins;
  const myLosses = config?.myStats?.defaultLosses ?? user.losses;
  const tiers = config?.tiers && config.tiers.length > 0 ? config.tiers.map((t, idx) => ({
    name: t.name || t.titleFa || DEFAULT_TIERS[idx % DEFAULT_TIERS.length].name,
    img: t.img ? t.img.replace(/^\/assets/, '') : DEFAULT_TIERS[idx % DEFAULT_TIERS.length].img,
    range: t.range || t.prizeText || DEFAULT_TIERS[idx % DEFAULT_TIERS.length].range
  })) : DEFAULT_TIERS;
  const leaderboard = config?.leaderboard || [];
  const tabs = config?.tabs && config.tabs.length > 0 ? config.tabs : PERIOD_TABS;
  return <ScrollView contentContainerStyle={styles.content}>
      {/* Page Title Bar */}
      <View style={styles.titleBar}>
        <TouchableOpacity onPress={onOpenTables} style={styles.enterBtn}>
          <Text style={styles.enterBtnText}>{t("k1dxia8l")}</Text>
        </TouchableOpacity>
        <Text style={styles.pageTitle}>{t("k19ea60y")}</Text>
      </View>

      {/* 1. Announcement Banner */}
      {announcement.visible ? <View style={styles.announcement}>
          <View style={{
        flex: 1,
        gap: 4
      }}>
            <Text style={styles.annTitle}>{announcement.title}</Text>
            <Text style={styles.annBody}>{announcement.body}</Text>
          </View>
          <View style={styles.annIcon}>
            <Text style={{
          color: '#f5d87d',
          fontSize: 16,
          fontWeight: '900'
        }}>ℹ</Text>
          </View>
        </View> : null}

      {/* 2. Milestone Progress Bar */}
      {milestone.visible ? <View style={styles.panel}>
          <View style={styles.milestoneHead}>
            <Text style={styles.milestoneNums}>
              {toFa(milestone.currentInstalls.toLocaleString('en-US'))} /{' '}
              {toFa(milestone.targetInstalls.toLocaleString('en-US'))}
            </Text>
            <Text style={styles.milestoneLabel}>🚀 {milestone.label}</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, {
          width: `${installPct}%`
        }]} />
          </View>
          <View style={styles.milestoneFoot}>
            <Text style={styles.footMuted}>{t("ke25opl")}</Text>
            <Text style={styles.footMuted}>{toFa(installPct)}{t("kiwg7vl")}</Text>
          </View>
        </View> : null}

      {/* 3. Hero Prize Card with 3 Period Tabs + Live Countdown */}
      <View style={styles.goldPanel}>
        <View style={styles.tabsRow}>
          {[...tabs].reverse().map(tab => {
          const active = tab.id === period;
          return <TouchableOpacity key={tab.id} onPress={() => setPeriod(tab.id)} style={[styles.tabCell, active && styles.tabCellOn]}>
                <Text style={[styles.tabLabel, active && {
              color: '#f5d87d'
            }]}>{tab.label}</Text>
                <Text style={styles.tabPrize}>{toFa(tab.prizeUsdt)}{t("k386q0a")}</Text>
              </TouchableOpacity>;
        })}
        </View>

        <View style={styles.heroInfoRow}>
          <View style={styles.countdownPill}>
            <Text style={styles.countdownText}>⏱ {formatCountdown(secondsLeft)}</Text>
          </View>
          <View style={{
          flex: 1,
          alignItems: 'flex-end'
        }}>
            <Text style={styles.heroTitle}>{leagueTitle}</Text>
            <Text style={styles.heroSub}>{leagueSub}</Text>
          </View>
        </View>

        <View style={styles.prizeStrip}>
          <Text style={styles.prizeStripVal}>{formatUsdt(prizeUsdt)} توکر</Text>
          <Text style={styles.prizeStripLabel}>{t("kyk1ukm")}</Text>
        </View>
      </View>

      {/* Season reward claim (server-enforced, same rule as web) */}
      {!user.isGuest && config && (config.milestone?.currentInstalls ?? 0) >= (config.milestone?.targetInstalls ?? 10000) ? <View style={styles.panel}>
          <Text style={styles.statusTitle}>{t("k99w054")}</Text>
          <TouchableOpacity disabled={claiming || claimed} onPress={() => void handleClaim()} style={[styles.claimBtn, (claiming || claimed) && {
        opacity: 0.6
      }]}>
            <Text style={styles.claimTxt}>
              {claimed ? t("k1cpwiop") : claiming ? t("k1ixbrhd") : t("k1tr3t7j", {
            a0: toFa(Math.min(50, config.prizeUsdt ?? 0))
          })}
            </Text>
          </TouchableOpacity>
          {claimMsg ? <Text style={styles.claimMsg}>{claimMsg}</Text> : null}
        </View> : null}

      {/* 4. My Status 3-cell Card */}
      <View style={styles.panel}>
        <View style={styles.statusHeader}>
          <Text style={styles.rankBadge}>{t("k1tiswmq")}{toFa(myRank)}</Text>
          <Text style={styles.statusTitle}>{t("kbkz9zc")}</Text>
        </View>
        <View style={styles.statsRow}>
          <View style={styles.statCell}>
            <Text style={styles.statLbl}>{t("k1dgys8x")}</Text>
            <Text style={[styles.statVal, {
            color: '#fda4af'
          }]}>{toFa(myLosses)}</Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLbl}>{t("k1y3mbk2")}</Text>
            <Text style={[styles.statVal, {
            color: '#6ee7b7'
          }]}>{toFa(myWins)}</Text>
          </View>
          <View style={styles.statCell}>
            <Text style={styles.statLbl}>{t("k1cr4xun")}</Text>
            <Text style={[styles.statVal, {
            color: '#f5d87d'
          }]}>{toFa(myPoints)}</Text>
          </View>
        </View>
        <Text style={styles.pointsHint}>{t("kd5uae3")}</Text>
      </View>

      {/* 5. Horizontal Scrollable Tiers Strip */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiersStrip}>
        {tiers.map((tier, idx) => <View key={`${tier.name}-${idx}`} style={[styles.tierCard, idx === 2 && styles.tierCardHighlight]}>
            <Image source={{
          uri: uiAsset(tier.img),
          cache: 'force-cache'
        }} style={styles.tierCrest} resizeMode="contain" />
            <Text style={styles.tierName}>{tier.name}</Text>
            <Text style={styles.tierRange}>{tier.range}</Text>
          </View>)}
      </ScrollView>

      {/* 6. Leaderboard */}
      <View style={styles.leaderboardPanel}>
        <View style={styles.lbHeader}>
          {loading ? <ActivityIndicator size="small" color="#f5d87d" /> : <View />}
          <Text style={styles.lbTitle}>{t("k9o0ybk")}{currentTab.label})</Text>
        </View>

        {leaderboard.length === 0 ? <View style={styles.emptyLb}>
            <Text style={styles.emptyLbText}>{t("kvhlk0o")}</Text>
          </View> : leaderboard.map((row, idx) => {
        const rank = row.rank || idx + 1;
        const pts = row.points ?? row.score ?? 0;
        const isMe = row.isMe || row.handle === user.handle;
        return <View key={`${row.handle}-${idx}`} style={[styles.lbRow, isMe && styles.lbRowMe]}>
                <View style={{
            alignItems: 'flex-start'
          }}>
                  <Text style={styles.lbPts}>{toFa(pts.toLocaleString('en-US'))}{t("k1nl0we8")}</Text>
                  {row.prizeUsdt && row.prizeUsdt > 0 ? <Text style={styles.lbPrize}>{formatUsdt(row.prizeUsdt)} توکر</Text> : null}
                </View>

                <View style={styles.lbPlayer}>
                  <View style={{
              alignItems: 'flex-end'
            }}>
                    <Text style={[styles.lbName, isMe && {
                color: '#f5d87d'
              }]}>
                      {row.name} {row.isVip ? '👑' : ''}
                    </Text>
                    <Text style={styles.lbSub}>
                      {row.winRate !== undefined ? t("k8mczr3", {
                  a0: toFa(row.winRate)
                }) : row.handle}
                    </Text>
                  </View>
                  <Text style={styles.lbRank}>#{toFa(rank)}</Text>
                </View>
              </View>;
      })}
      </View>
    </ScrollView>;
}
const styles = StyleSheet.create({
  claimBtn: {
    marginTop: 10,
    backgroundColor: '#f5d87d',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center'
  },
  claimTxt: {
    color: '#211404',
    fontWeight: '900',
    fontSize: 13
  },
  claimMsg: {
    color: '#d9c79b',
    fontSize: 12,
    textAlign: 'right',
    marginTop: 6
  },
  content: {
    padding: 12,
    gap: 11,
    paddingBottom: 24
  },
  titleBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  pageTitle: {
    color: '#ffe6ac',
    fontSize: 17,
    fontWeight: '900'
  },
  enterBtn: {
    backgroundColor: '#145340',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#d4af37'
  },
  enterBtnText: {
    color: '#f5d87d',
    fontSize: 11,
    fontWeight: '900'
  },
  announcement: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 16,
    padding: 12,
    backgroundColor: '#0c2d25',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)'
  },
  annIcon: {
    width: 26,
    height: 26,
    borderRadius: 99,
    backgroundColor: 'rgba(245, 216, 125, 0.14)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  annTitle: {
    color: '#f5d87d',
    fontSize: 12.5,
    fontWeight: '900',
    textAlign: 'right'
  },
  annBody: {
    color: 'rgba(245, 238, 220, 0.9)',
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'right'
  },
  panel: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    gap: 8
  },
  milestoneHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  milestoneLabel: {
    color: '#f5eedc',
    fontSize: 11.5,
    fontWeight: '800'
  },
  milestoneNums: {
    color: '#f5d87d',
    fontSize: 12,
    fontWeight: '900'
  },
  progressTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
    overflow: 'hidden'
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#2dd4bf',
    borderRadius: 99
  },
  milestoneFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  footMuted: {
    color: 'rgba(217, 199, 155, 0.78)',
    fontSize: 9.5
  },
  goldPanel: {
    borderRadius: 18,
    padding: 13,
    backgroundColor: '#163829',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.65)',
    gap: 10
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.32)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.25)'
  },
  tabCell: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent'
  },
  tabCellOn: {
    backgroundColor: '#145340',
    borderColor: 'rgba(245, 216, 125, 0.65)'
  },
  tabLabel: {
    color: 'rgba(217, 199, 155, 0.78)',
    fontSize: 12,
    fontWeight: '900'
  },
  tabPrize: {
    color: '#2dd4bf',
    fontSize: 10,
    fontWeight: '800',
    marginTop: 1
  },
  heroInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  heroTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'right'
  },
  heroSub: {
    color: 'rgba(255, 243, 196, 0.84)',
    fontSize: 10.5,
    textAlign: 'right',
    marginTop: 2
  },
  countdownPill: {
    backgroundColor: 'rgba(0,0,0,0.38)',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 5
  },
  countdownText: {
    color: '#ffeaa8',
    fontSize: 10,
    fontWeight: '900'
  },
  prizeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.32)',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.35)',
    paddingHorizontal: 11,
    paddingVertical: 8
  },
  prizeStripLabel: {
    color: 'rgba(255,243,196,0.9)',
    fontSize: 10.5,
    fontWeight: '700'
  },
  prizeStripVal: {
    color: '#2dd4bf',
    fontSize: 15,
    fontWeight: '900'
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  statusTitle: {
    color: '#f5d87d',
    fontSize: 12.5,
    fontWeight: '900'
  },
  rankBadge: {
    color: '#2dd4bf',
    fontSize: 11,
    fontWeight: '800'
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8
  },
  statCell: {
    flex: 1,
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.28)',
    paddingVertical: 8,
    alignItems: 'center'
  },
  statLbl: {
    color: 'rgba(217, 199, 155, 0.72)',
    fontSize: 10
  },
  statVal: {
    fontSize: 15,
    fontWeight: '900',
    marginTop: 2
  },
  pointsHint: {
    color: 'rgba(217, 199, 155, 0.75)',
    fontSize: 9.5,
    textAlign: 'center'
  },
  tiersStrip: {
    flexDirection: 'row',
    gap: 9,
    paddingVertical: 2
  },
  tierCard: {
    width: 96,
    borderRadius: 14,
    padding: 9,
    alignItems: 'center',
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    gap: 4
  },
  tierCardHighlight: {
    borderColor: '#f5d87d',
    borderWidth: 1.5
  },
  tierCrest: {
    width: 46,
    height: 46
  },
  tierName: {
    color: '#f5eedc',
    fontSize: 11.5,
    fontWeight: '900'
  },
  tierRange: {
    color: 'rgba(217, 199, 155, 0.78)',
    fontSize: 9.5,
    textAlign: 'center'
  },
  leaderboardPanel: {
    borderRadius: 16,
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    overflow: 'hidden'
  },
  lbHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.25)'
  },
  lbTitle: {
    color: '#f5d87d',
    fontSize: 13.5,
    fontWeight: '900'
  },
  emptyLb: {
    padding: 18,
    alignItems: 'center'
  },
  emptyLbText: {
    color: 'rgba(217, 199, 155, 0.72)',
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 18
  },
  lbRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)'
  },
  lbRowMe: {
    backgroundColor: 'rgba(20, 83, 64, 0.65)'
  },
  lbPlayer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9
  },
  lbRank: {
    color: '#f5d87d',
    fontSize: 12.5,
    fontWeight: '900',
    width: 28,
    textAlign: 'center'
  },
  lbName: {
    color: '#f5eedc',
    fontSize: 12.5,
    fontWeight: '800'
  },
  lbSub: {
    color: 'rgba(217, 199, 155, 0.72)',
    fontSize: 10
  },
  lbPts: {
    color: '#fff6e5',
    fontSize: 12,
    fontWeight: '900'
  },
  lbPrize: {
    color: '#2dd4bf',
    fontSize: 10.5,
    fontWeight: '800'
  }
});
