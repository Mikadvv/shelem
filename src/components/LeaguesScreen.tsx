import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Crown,
  Gift,
  Info,
  Loader2,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { LEAGUE_PRIZES_USDT } from '../data/mockData';
import {
  LeaguePeriod,
  LeagueSduiSectionId,
  ServerDrivenLeagueConfig,
  UserProfile,
} from '../types/shelem';
import { fetchLeagueSduiConfig } from '../utils/apiClient';
import { formatCoins, formatUsdt, playUiTone, toFa } from '../utils/formatters';
import { ResilientImg } from './ShelemAssets';
import { PublicPlayerProfile, UserProfileModal } from './UserProfileModal';

interface LeaguesScreenProps {
  user: UserProfile;
  soundEnabled: boolean;
  initialPeriod?: LeaguePeriod;
  seasonClaimed?: boolean;
  onBack?: () => void;
  onClaimSeasonReward?: (seasonId: string, prizeUsdt: number, bonusCoins: number) => Promise<void>;
  onSendFriendRequest?: (player: PublicPlayerProfile) => void;
  onSendDirectMessage?: (player: PublicPlayerProfile) => void;
  onInviteToGame?: (player: PublicPlayerProfile) => void;
}

function buildFallbackSduiConfig(period: LeaguePeriod, user: UserProfile): ServerDrivenLeagueConfig {
  const prize = LEAGUE_PRIZES_USDT[period];
  const points =
    period === 'weekly'
      ? user.leaguePointsWeekly ?? 0
      : period === 'monthly'
      ? user.leaguePointsMonthly ?? 0
      : user.leaguePointsSeasonal ?? 0;

  const titleMap: Record<LeaguePeriod, string> = {
    weekly: 'لیگ هفتگی لایو شلم',
    monthly: 'لیگ ماهانه لایو شلم',
    seasonal: 'لیگ فصلی لایو شلم',
  };
  const subtitleMap: Record<LeaguePeriod, string> = {
    weekly: 'امتیاز برد و باخت در میزهای رسمی طول هفته',
    monthly: 'مجموع امتیاز رسمی در طول ماه جاری',
    seasonal: 'رقابت بزرگ فصل با جایزه اصلی ۲۰۰ تتر',
  };
  const secondsMap: Record<LeaguePeriod, number> = {
    weekly: 3 * 86400 + 14 * 3600 + 27 * 60 + 45,
    monthly: 18 * 86400 + 6 * 3600 + 12 * 60,
    seasonal: 64 * 86400 + 11 * 3600 + 5 * 60,
  };

  return {
    schemaVersion: '1.0.0',
    updatedAt: Date.now(),
    period,
    seasonId: `winter_1405_${period}`,
    title: titleMap[period],
    subtitle: subtitleMap[period],
    prizeUsdt: prize,
    secondsLeft: secondsMap[period],
    theme: {
      accentColor: period === 'seasonal' ? '#2dd4bf' : period === 'monthly' ? '#fbbf24' : '#f5d87d',
      highlightColor: '#145340',
      badgeBg: 'rgba(212, 175, 55, 0.16)',
    },
    announcement: {
      visible: true,
      title: 'اطلاعیه شروع لیگ‌های واقعی جایزه‌دار',
      body: 'پس از رسیدن به ۱۰,۰۰۰ نصب بازی، لیگ‌های واقعی جایزه‌دار (۵۰، ۱۰۰ و ۲۰۰ تتر) شروع می‌شوند. هم‌اکنون با افزایش امتیاز در میزهای رسمی می‌توانید شانس خود را برای بردن در لیگ‌ها بالا ببرید.',
    },
    milestone: {
      visible: true,
      label: 'پیشرفت تا شروع جوایز نقدی لیگ',
      currentInstalls: 0,
      targetInstalls: 10000,
    },
    tabs: [
      { id: 'weekly', label: 'هفتگی', prizeUsdt: 50 },
      { id: 'monthly', label: 'ماهانه', prizeUsdt: 100 },
      { id: 'seasonal', label: 'فصلی', prizeUsdt: 200 },
    ],
    sections: [
      { id: 'announcement', visible: true, order: 1 },
      { id: 'milestone', visible: true, order: 2 },
      { id: 'hero_prize', visible: true, order: 3 },
      { id: 'my_status', visible: true, order: 4 },
      { id: 'tiers', visible: true, order: 5 },
      { id: 'leaderboard', visible: true, order: 6 },
    ],
    tiers: [
      { name: 'تازه‌کار', img: '/assets/league-rookie-cut.png', range: '۰ - ۱۰۰ امتیاز' },
      { name: 'نقره‌ای', img: '/assets/league-silver-cut.png', range: '۱۰۰ - ۳۰۰ امتیاز' },
      { name: 'طلایی', img: '/assets/league-gold-cut.png', range: '۳۰۰ - ۷۰۰ امتیاز' },
      { name: 'پلاتینیوم', img: '/assets/league-platinum-cut.png', range: '+۷۰۰ امتیاز' },
      { name: 'افسانه‌ای', img: '/assets/league-legend-cut.png', range: '+۱,۵۰۰ امتیاز' },
    ],
    myStats: {
      rank: user.leagueRank || 0,
      points,
      defaultWins: user.defaultWins ?? user.wins,
      defaultLosses: user.defaultLosses ?? Math.max(0, user.gamesPlayed - user.wins),
    },
    leaderboard: user.isGuest
      ? []
      : [
          {
            rank: 1,
            name: `${user.displayName} (شما)`,
            handle: user.handle,
            points,
            shelems: user.shelemCount,
            winRate:
              (user.defaultWins ?? 0) + (user.defaultLosses ?? 0) > 0
                ? Math.round(
                    ((user.defaultWins ?? 0) /
                      ((user.defaultWins ?? 0) + (user.defaultLosses ?? 0))) *
                      100
                  )
                : 0,
            prizeUsdt: prize,
            isVip: user.isVip,
            isMe: true,
          },
        ],
  };
}

function formatCountdown(totalSec: number) {
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${toFa(days)} روز · ${toFa(String(hours).padStart(2, '0'))}:${toFa(
    String(mins).padStart(2, '0')
  )}:${toFa(String(secs).padStart(2, '0'))}`;
}

/**
 * Server-Driven UI (SDUI) Leagues Fragment:
 * Layout order, visibility, theme tokens, announcement copy, milestone progress,
 * prize pools, tabs, tiers, and leaderboard rows are driven by GET /api/leagues/config
 * so future Android/iOS native & WebView wrappers can update the League UI without an app update.
 */
export function LeaguesScreen({
  user,
  soundEnabled,
  initialPeriod = 'weekly',
  seasonClaimed = false,
  onBack,
  onClaimSeasonReward,
  onSendFriendRequest,
  onSendDirectMessage,
  onInviteToGame,
}: LeaguesScreenProps) {
  const [period, setPeriod] = useState<LeaguePeriod>(initialPeriod);
  const [config, setConfig] = useState<ServerDrivenLeagueConfig>(() =>
    buildFallbackSduiConfig(initialPeriod, user)
  );
  const [loading, setLoading] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(config.secondsLeft);
  const [inspectedPlayer, setInspectedPlayer] = useState<PublicPlayerProfile | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [rewardModalOpen, setRewardModalOpen] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    setPeriod(initialPeriod);
  }, [initialPeriod]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLeagueSduiConfig(period)
      .then((srv) => {
        if (!cancelled) {
          setConfig(srv);
          setSecondsLeft(srv.secondsLeft);
        }
      })
      .catch(() => {
        if (!cancelled) {
          const fallback = buildFallbackSduiConfig(period, user);
          setConfig(fallback);
          setSecondsLeft(fallback.secondsLeft);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, user.leaguePointsWeekly, user.leaguePointsMonthly, user.leaguePointsSeasonal, user.defaultWins]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 7 * 86400));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const orderedSections = useMemo(
    () => [...config.sections].filter((s) => s.visible).sort((a, b) => a.order - b.order),
    [config.sections]
  );

  const installPct = Math.min(
    100,
    Math.max(4, Math.round((config.milestone.currentInstalls / Math.max(1, config.milestone.targetInstalls)) * 100))
  );

  const handleClaimReward = async () => {
    if (user.isGuest || seasonClaimed || claiming || !onClaimSeasonReward) return;
    setClaimError(null);
    setClaiming(true);
    try {
      await onClaimSeasonReward(config.seasonId, Math.min(50, config.prizeUsdt), 250);
      playUiTone('win', soundEnabled);
      setRewardModalOpen(true);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'خطا در دریافت پاداش لیگ');
    } finally {
      setClaiming(false);
    }
  };

  const renderSection = (sectionId: LeagueSduiSectionId) => {
    switch (sectionId) {
      case 'announcement':
        if (!config.announcement.visible) return null;
        return (
          <section
            key="announcement"
            className="rounded-2xl p-3.5 bg-[#0c2d25] border border-[#f5d87d]/45 flex items-start gap-2.5"
          >
            <Info className="w-4 h-4 text-[#f5d87d] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-extrabold text-[#f5d87d]">{config.announcement.title}</div>
              <p className="text-[11px] leading-relaxed text-[#f5eedc]/90">
                {config.announcement.body}
              </p>
            </div>
          </section>
        );

      case 'milestone':
        if (!config.milestone.visible) return null;
        return (
          <section key="milestone" className="royal-panel rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#f5eedc]">
                <Rocket className="w-3.5 h-3.5 text-[#2dd4bf]" />
                <span>{config.milestone.label}</span>
              </div>
              <span className="font-extrabold text-[#f5d87d] tabular-nums" dir="ltr">
                {toFa(config.milestone.currentInstalls.toLocaleString('en-US'))} /{' '}
                {toFa(config.milestone.targetInstalls.toLocaleString('en-US'))}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#041812] border border-[#d4af37]/30 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#2dd4bf] via-[#f5d87d] to-[#d4af37] transition-all duration-500"
                style={{ width: `${installPct}%` }}
              />
            </div>
            <div className="text-[10px] text-[#d9c79b]/80 flex items-center justify-between">
              <span>{toFa(installPct)}٪ تکمیل شده</span>
              <span>فقط برد و باخت میزهای رسمی امتیاز دارد</span>
            </div>
          </section>
        );

      case 'hero_prize':
        return (
          <section key="hero_prize" className="royal-gold-panel rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-3 gap-1.5 bg-black/30 p-1 rounded-xl border border-[#f5d87d]/25">
              {config.tabs.map((tab) => {
                const active = tab.id === period;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setPeriod(tab.id);
                    }}
                    className={`py-2 px-1 rounded-lg text-center transition-all cursor-pointer ${
                      active
                        ? 'bg-[#145340] text-[#f5d87d] border border-[#f5d87d]/60'
                        : 'text-[#d9c79b]/75 hover:text-white border border-transparent'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{tab.label}</div>
                    <div className="text-[10px] text-[#2dd4bf] font-bold tabular-nums">
                      {toFa(tab.prizeUsdt)} تتر
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-black text-white">{config.title}</div>
                <div className="text-[11px] text-[#fff3c4]/85 mt-0.5">{config.subtitle}</div>
              </div>
              <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-black/35 border border-[#f5d87d]/35 text-[10px] font-extrabold text-[#ffeaa8] tabular-nums shrink-0">
                <Clock className="w-3 h-3 text-[#2dd4bf]" />
                <span>{formatCountdown(secondsLeft)}</span>
              </div>
            </div>

            <div className="rounded-xl bg-black/30 border border-[#f5d87d]/35 px-3 py-2 flex items-center justify-between">
              <span className="text-xs text-[#fff3c4]/90">جایزه اصلی این دوره (پس از ۱۰,۰۰۰ نصب):</span>
              <span className="text-base font-black text-[#2dd4bf] tabular-nums">
                {formatUsdt(config.prizeUsdt)} ₮
              </span>
            </div>

            {!user.isGuest && onClaimSeasonReward && config.milestone.currentInstalls >= config.milestone.targetInstalls && (
              <button
                type="button"
                disabled={seasonClaimed || claiming}
                onClick={handleClaimReward}
                className={`w-full py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 ${
                  seasonClaimed
                    ? 'bg-black/35 border border-white/15 text-white/50 cursor-default'
                    : 'royal-btn-emerald text-white cursor-pointer'
                }`}
              >
                {claiming ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>در حال ثبت پاداش...</span>
                  </>
                ) : seasonClaimed ? (
                  <>
                    <Gift className="w-3.5 h-3.5" />
                    <span>پاداش دریافت شد</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#f5d87d]" />
                    <span>دریافت پاداش دوره</span>
                  </>
                )}
              </button>
            )}
            {claimError && (
              <div className="text-[11px] text-rose-300 bg-rose-950/60 border border-rose-500/35 rounded-lg px-2.5 py-1.5">
                {claimError}
              </div>
            )}
          </section>
        );

      case 'my_status':
        return (
          <section key="my_status" className="royal-panel rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-extrabold text-[#f5d87d]">
                <ShieldCheck className="w-4 h-4 text-[#2dd4bf]" />
                <span>وضعیت شما در این لیگ</span>
              </div>
              <span className="text-[11px] text-[#2dd4bf] font-bold tabular-nums">
                رتبه #{toFa(config.myStats.rank)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 p-2">
                <div className="text-[10px] text-[#d9c79b]/70">امتیاز لیگ</div>
                <div className="text-sm font-black text-[#f5d87d] tabular-nums">
                  {toFa(config.myStats.points)}
                </div>
              </div>
              <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 p-2">
                <div className="text-[10px] text-[#d9c79b]/70">برد رسمی</div>
                <div className="text-sm font-black text-emerald-300 tabular-nums">
                  {toFa(config.myStats.defaultWins)}
                </div>
              </div>
              <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 p-2">
                <div className="text-[10px] text-[#d9c79b]/70">باخت رسمی</div>
                <div className="text-sm font-black text-rose-300 tabular-nums">
                  {toFa(config.myStats.defaultLosses)}
                </div>
              </div>
            </div>
            <div className="text-[10px] text-[#d9c79b]/75 text-center">
              مبتدی (۱/۳) · برنز (۲/۶) · نقره‌ای (۳/۹) · طلایی (۴/۱۲) · VIP تتر (۵/۱۵)
            </div>
          </section>
        );

      case 'tiers':
        return (
          <div key="tiers" className="flex gap-2.5 overflow-x-auto pb-1">
            {config.tiers.map((tier, idx) => (
              <div
                key={tier.name}
                className={`royal-panel rounded-2xl p-2.5 min-w-[96px] shrink-0 flex flex-col items-center text-center gap-1.5 ${
                  idx === 2 ? 'border-[#f5d87d]' : ''
                }`}
              >
                <ResilientImg
                  src={tier.img}
                  alt={tier.name}
                  className="w-12 h-12 object-contain"
                  fallback={<Crown className="w-7 h-7 text-[#f5d87d]" />}
                />
                <div className="text-xs font-bold text-[#f5eedc]">{tier.name}</div>
                <div className="text-[10px] text-[#d9c79b]/75 tabular-nums">{tier.range}</div>
              </div>
            ))}
          </div>
        );

      case 'leaderboard':
        return (
          <section key="leaderboard" className="royal-panel rounded-2xl overflow-hidden">
            <div className="px-3.5 py-3 border-b border-[#d4af37]/25 flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-[#f5d87d]">
                جدول امتیازات ({config.tabs.find((t) => t.id === period)?.label})
              </span>
              {loading && <Loader2 className="w-3.5 h-3.5 text-[#f5d87d] animate-spin" />}
            </div>

            <div className="divide-y divide-white/5">
              {config.leaderboard.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-[#d9c79b]/70">
                  هنوز بازیکنی در این لیگ امتیاز رسمی ثبت نکرده است. با بازی در میزهای رسمی اولین نفر جدول شوید.
                </div>
              )}
              {config.leaderboard.map((entry, idx) => {
                const displayRank = entry.rank || idx + 1;
                return (
                  <button
                    key={`${entry.handle}-${idx}`}
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setInspectedPlayer({
                        id: entry.isMe ? user.id : `league_${entry.handle}`,
                        displayName: entry.isMe ? user.displayName : entry.name.replace(' (شما)', ''),
                        handle: entry.isMe ? user.handle : entry.handle,
                        avatarUrl: entry.isMe
                          ? user.avatarUrl || '/assets/av-me.jpg'
                          : `/assets/av-${(idx % 3) + 1}.jpg`,
                        level: entry.isMe ? user.level : 5 + (6 - idx) * 2,
                        isVip: entry.isVip,
                        vipTierTitle: entry.isVip ? 'مدعی لیگ لایو شلم' : 'بازیکن لیگ',
                        phoneVerified: true,
                        gamesPlayed: entry.isMe ? user.gamesPlayed : 80 + (6 - idx) * 18,
                        wins: entry.isMe
                          ? user.defaultWins ?? user.wins
                          : Math.round(((80 + (6 - idx) * 18) * entry.winRate) / 100),
                        shelemCount: entry.isMe ? user.shelemCount : entry.shelems,
                        leagueRank: displayRank,
                        bio: entry.isMe ? user.bio : 'در حال جمع‌آوری امتیاز در میزهای رسمی!',
                      });
                    }}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-right cursor-pointer transition-colors hover:bg-white/5 ${
                      entry.isMe ? 'bg-[#145340]/60 text-[#f5d87d]' : 'text-[#f5eedc]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 font-extrabold tabular-nums text-[#f5d87d]">
                        #{toFa(displayRank)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold truncate">
                          <span className="truncate">{entry.name}</span>
                          {entry.isVip && <Crown className="w-3 h-3 text-[#f5d87d] shrink-0" />}
                        </div>
                        <div className="text-[10px] text-[#d9c79b]/70 tabular-nums">
                          نرخ برد: {toFa(entry.winRate)}٪
                        </div>
                      </div>
                    </div>

                    <div className="text-left shrink-0 tabular-nums">
                      <div className="font-extrabold">{toFa(entry.points.toLocaleString('en-US'))} امتیاز</div>
                      {entry.prizeUsdt > 0 && (
                        <div className="text-[11px] font-bold text-[#2dd4bf]">
                          {formatUsdt(entry.prizeUsdt)} ₮
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-3.5 pb-4" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/35 flex items-center justify-center text-[#f5d87d] cursor-pointer"
              aria-label="بازگشت"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
          <h1 className="text-lg font-extrabold text-[#f5d87d]">لیگ‌های لایو شلم</h1>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#06221b] border border-[#f5d87d]/35 text-xs font-bold text-[#f5d87d] tabular-nums">
          <Trophy className="w-3.5 h-3.5" />
          <span>{user.isGuest ? 'مهمان' : `رتبه #${toFa(config.myStats.rank)}`}</span>
        </div>
      </div>

      {orderedSections.map((sec) => renderSection(sec.id))}

      {inspectedPlayer && (
        <UserProfileModal
          player={inspectedPlayer}
          currentUser={user}
          soundEnabled={soundEnabled}
          onClose={() => setInspectedPlayer(null)}
          onSendFriendRequest={(p) => onSendFriendRequest?.(p)}
          onSendDirectMessage={(p) => onSendDirectMessage?.(p)}
          onInviteToGame={(p) => onInviteToGame?.(p)}
        />
      )}

      {rewardModalOpen && (
        <div className="hsheet open" onClick={() => setRewardModalOpen(false)} dir="rtl">
          <div className="hcard p-5 space-y-4 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#f5d87d]">
                <Trophy className="w-4 h-4" />
                <span>جایزه لیگ واریز شد</span>
              </div>
              <button
                type="button"
                onClick={() => setRewardModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="royal-emerald-panel rounded-xl p-3">
                <div className="text-[10px] text-[#d9c79b]">جایزه تتر</div>
                <div className="text-base font-black text-[#2dd4bf] mt-0.5 tabular-nums">
                  +{formatUsdt(Math.min(50, config.prizeUsdt))} ₮
                </div>
              </div>
              <div className="royal-emerald-panel rounded-xl p-3">
                <div className="text-[10px] text-[#d9c79b]">پاداش سکه</div>
                <div className="text-base font-black text-[#f5d87d] mt-0.5 tabular-nums">
                  +{formatCoins(250)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRewardModalOpen(false)}
              className="w-full royal-btn-gold py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
            >
              تایید
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
