import React, { useState } from 'react';
import {
  Award,
  CalendarDays,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Gift,
  Loader2,
  PlayCircle,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  AD_REWARD_COINS,
  getDailyRewardForDay,
  REFERRAL_BONUS_COINS,
  REFERRAL_INSTALL_COINS,
  REFERRAL_LOYAL_FRIEND_BONUS_COINS,
  REFERRAL_LOYAL_FRIEND_TARGET,
  REFERRAL_VERIFIED_REMAINING_COINS,
} from '../data/mockData';
import { useI18n } from '../i18n/I18nContext';
import { UserProfile } from '../types/shelem';
import { formatCoins, playUiTone } from '../utils/formatters';

interface RewardsScreenProps {
  user: UserProfile;
  dailyClaimed: boolean;
  canSpin: boolean;
  soundEnabled: boolean;
  onOpenDailyTable: () => void;
  onOpenWheel: () => void;
  onReferralStage: (stage: 'INSTALL' | 'VERIFY_LEVEL_1', originRect?: DOMRect) => void;
  onWatchAdReward: (originRect?: DOMRect) => Promise<boolean>;
  onGoToMarket: () => void;
  onRequestAuth: () => void;
}

const AD_UNAVAILABLE_MSG =
  'تبلیغی فعلاً برای دیدن وجود ندارد. لطفاً بعداً امتحان کنید یا از مارکت سکه بخرید.';

export function RewardsScreen({
  user,
  dailyClaimed,
  canSpin,
  soundEnabled,
  onOpenDailyTable,
  onOpenWheel,
  onReferralStage,
  onWatchAdReward,
  onGoToMarket,
  onRequestAuth,
}: RewardsScreenProps) {
  const { s, num, dir, lang } = useI18n();
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adUnavailable, setAdUnavailable] = useState(false);
  const [checkingAd, setCheckingAd] = useState(false);

  if (user.isGuest) {
    return (
      <div className="royal-panel rounded-2xl p-6 text-center space-y-4 my-6" dir={dir}>
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0e3f32] border border-[#f5d87d]/45 flex items-center justify-center">
          <Gift className="w-7 h-7 text-[#f5d87d]" />
        </div>
        <h1 className="text-lg font-extrabold text-[#f5d87d]">{s.rewards.title}</h1>
        <p className="text-xs text-[#d9c79b] leading-relaxed">
          {lang === 'en'
            ? 'Sign in to claim daily gifts, spin the lucky wheel, watch rewarded ads, and earn referral coins.'
            : 'برای دریافت هدیه روزانه، چرخاندن گردونه شانس، تماشای تبلیغ و کسب سکه از دعوت دوستان وارد حساب کاربری شوید.'}
        </p>
        <button
          type="button"
          onClick={onRequestAuth}
          className="royal-btn-gold px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
        >
          {s.common.loginWithAccount}
        </button>
      </div>
    );
  }

  const streakDay = user.dailyStreakDay || 1;
  const todayReward = getDailyRewardForDay(streakDay);
  const verifiedCount = user.verifiedReferrals ?? 0;
  const pendingCount = user.pendingReferrals ?? 0;
  const totalInvited = verifiedCount + pendingCount;
  const verifiedRatio = totalInvited > 0 ? Math.round((verifiedCount / totalInvited) * 100) : 0;
  const loyalProgress = Math.min(
    100,
    Math.round((verifiedCount / REFERRAL_LOYAL_FRIEND_TARGET) * 100)
  );
  const loyalDone = verifiedCount >= REFERRAL_LOYAL_FRIEND_TARGET;
  const inviteLink = `https://shelem.live/invite/${user.referralCode}`;

  const handleCopyInvite = () => {
    navigator.clipboard?.writeText(inviteLink).catch(() => {});
    playUiTone('click', soundEnabled);
    setCopied(true);
    setAdUnavailable(false);
    setNotice('لینک دعوت اختصاصی شما کپی شد.');
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-3.5 pb-4" dir={dir}>
      {/* Redesigned Royal Hero Header */}
      <section className="relative overflow-hidden rounded-2xl border border-[#f5d87d]/45 bg-[linear-gradient(135deg,#0d4032_0%,#06211a_58%,#1a2c38_100%)] p-4 shadow-xl">
        <div className="absolute -left-6 -top-6 w-28 h-28 rounded-full bg-[#f5d87d]/10 blur-2xl pointer-events-none" />
        <div className="relative flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Gift className="w-5 h-5 text-[#f5d87d] shrink-0" />
              <h1 className="text-lg font-black text-[#ffe6ac] truncate">{s.rewards.title}</h1>
            </div>
            <p className="text-[11px] text-[#d9c79b]/85">{s.rewards.subtitle}</p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-[#f5d87d]/15 border border-[#f5d87d]/45 flex items-center justify-center shrink-0">
            <Coins className="w-6 h-6 text-[#f5d87d]" />
          </div>
        </div>

        <div className="relative grid grid-cols-3 gap-2 mt-3.5">
          <div className="rounded-xl bg-black/30 border border-white/10 px-2.5 py-2 text-center">
            <div className="text-[9.5px] text-[#d9c79b]/75">
              {lang === 'en' ? 'Streak' : 'روز پیوسته'}
            </div>
            <div className="text-sm font-black text-[#f5d87d] tabular-nums mt-0.5">
              {num(streakDay)} / {num(15)}
            </div>
          </div>
          <div className="rounded-xl bg-black/30 border border-white/10 px-2.5 py-2 text-center">
            <div className="text-[9.5px] text-[#d9c79b]/75">{s.rewards.verifiedReferrals}</div>
            <div className="text-sm font-black text-[#7ef3cf] tabular-nums mt-0.5">
              {num(verifiedCount)} {s.common.players}
            </div>
          </div>
          <div className="rounded-xl bg-black/30 border border-white/10 px-2.5 py-2 text-center">
            <div className="text-[9.5px] text-[#d9c79b]/75">{s.rewards.pendingReferrals}</div>
            <div className="text-sm font-black text-[#ffe6ac] tabular-nums mt-0.5">
              {num(pendingCount)} {s.common.players}
            </div>
          </div>
        </div>
      </section>

      {notice && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs space-y-1.5 border ${
            adUnavailable
              ? 'bg-amber-950/85 border-amber-400/50 text-amber-100'
              : 'bg-emerald-950/85 border-[#f5d87d]/45 text-emerald-200'
          }`}
        >
          <div>{notice}</div>
          {adUnavailable && (
            <button
              type="button"
              onClick={onGoToMarket}
              className="px-2.5 py-1 rounded-lg royal-btn-gold text-[10px] font-bold text-[#211404] cursor-pointer"
            >
              {s.rewards.goToMarket}
            </button>
          )}
        </div>
      )}

      {/* Daily Gift & Lucky Wheel Side-by-Side Cards */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => {
            playUiTone('click', soundEnabled);
            onOpenDailyTable();
          }}
          className={`rounded-2xl p-3.5 border ${lang === 'en' ? 'text-left' : 'text-right'} space-y-2.5 cursor-pointer transition-transform active:scale-[0.98] ${
            dailyClaimed
              ? 'bg-[#06221b] border-white/15'
              : 'bg-[linear-gradient(160deg,#104736,#07241c)] border-[#f5d87d]/55 shadow-lg'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-xl bg-[#f5d87d]/15 border border-[#f5d87d]/35 flex items-center justify-center">
              <CalendarDays className="w-5 h-5 text-[#f5d87d]" />
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-extrabold ${
                dailyClaimed
                  ? 'bg-white/10 text-[#d9c79b]/75'
                  : 'bg-[#f5d87d] text-[#211404]'
              }`}
            >
              {dailyClaimed ? s.home.dailyClaimed : `+${num(todayReward)}`}
            </span>
          </div>
          <div>
            <div className="text-xs font-extrabold text-[#f5eedc]">{s.rewards.dailyTitle}</div>
            <div className="text-[10px] text-[#d9c79b]/80 mt-0.5">
              {lang === 'en' ? `Day ${streakDay} / 15` : `روز ${num(streakDay)} از ۱۵ · مشاهده جدول`}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            playUiTone('click', soundEnabled);
            onOpenWheel();
          }}
          className={`rounded-2xl p-3.5 border ${lang === 'en' ? 'text-left' : 'text-right'} space-y-2.5 cursor-pointer transition-transform active:scale-[0.98] ${
            canSpin
              ? 'bg-[linear-gradient(160deg,#0f3c4c,#072028)] border-[#2dd4bf]/60 shadow-lg'
              : 'bg-[#06221b] border-white/15'
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-xl bg-[#2dd4bf]/15 border border-[#2dd4bf]/35 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-[#2dd4bf]" />
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-extrabold ${
                canSpin
                  ? 'bg-[#2dd4bf] text-[#041812]'
                  : 'bg-white/10 text-[#d9c79b]/75'
              }`}
            >
              {canSpin ? s.common.ready : lang === 'en' ? 'Via Ad' : 'با تبلیغ'}
            </span>
          </div>
          <div>
            <div className="text-xs font-extrabold text-[#f5eedc]">{s.rewards.wheelTitle}</div>
            <div className="text-[10px] text-[#d9c79b]/80 mt-0.5">
              {canSpin
                ? lang === 'en'
                  ? "Today's free spin"
                  : 'شانس رایگان امروز'
                : lang === 'en'
                ? 'Extra spin via ad'
                : 'چرخش مجدد با تبلیغ'}
            </div>
          </div>
        </button>
      </section>

      {/* Featured 2-Stage Referral Hub */}
      <section className="royal-panel rounded-2xl p-4 space-y-3 border border-[#d4af37]/45">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#f5d87d]" />
              <h2 className="text-sm font-black text-[#ffe6ac]">{s.rewards.referralTitle}</h2>
            </div>
            <p className="text-[11px] text-[#d9c79b]/85 leading-relaxed">
              {s.rewards.referralRule}
            </p>
          </div>
          <span className="shrink-0 px-2.5 py-1 rounded-xl bg-[#f5d87d]/15 border border-[#f5d87d]/40 text-[10px] font-black text-[#f5d87d] tabular-nums">
            +{num(REFERRAL_BONUS_COINS)}
          </span>
        </div>

        {/* Referral Status Breakdown */}
        <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-bold text-[#f5eedc]">{s.rewards.referralTitle}</span>
            <span className="text-[#d9c79b]/80 tabular-nums">
              {num(totalInvited)} · {num(user.referralEarnings)} {s.common.coin}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-emerald-950/75 border border-emerald-400/35 px-3 py-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] text-emerald-200/80">{s.rewards.verifiedReferrals}</div>
                <div className="text-base font-black text-[#7ef3cf] tabular-nums mt-0.5">
                  {num(verifiedCount)} {s.common.players}
                </div>
              </div>
              <CheckCircle2 className="w-5 h-5 text-[#7ef3cf] shrink-0" />
            </div>

            <div className="rounded-xl bg-amber-950/60 border border-amber-400/35 px-3 py-2 flex items-center justify-between">
              <div>
                <div className="text-[10px] text-amber-100/80">{s.rewards.pendingReferrals}</div>
                <div className="text-base font-black text-[#f5d87d] tabular-nums mt-0.5">
                  {num(pendingCount)} {s.common.players}
                </div>
              </div>
              <Loader2 className="w-5 h-5 text-[#f5d87d] shrink-0" />
            </div>
          </div>

          <div className="space-y-1">
            <div className="h-1.5 rounded-full bg-amber-500/25 overflow-hidden">
              <div
                className="h-full bg-gradient-to-l from-[#2dd4bf] to-emerald-400 transition-all"
                style={{ width: `${verifiedRatio}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9.5px] text-[#d9c79b]/75">
              <span>{num(verifiedRatio)}%</span>
              <span>
                {lang === 'en' ? 'Code:' : 'کد دعوت شما:'}{' '}
                <b className="font-mono text-[#f5d87d]">{user.referralCode}</b>
              </span>
            </div>
          </div>
        </div>

        {/* Loyal Friend Medal Milestone */}
        <div className="rounded-xl bg-[#06221b] border border-[#d4af37]/30 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-extrabold text-[#ffe6ac] flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#f5d87d]" />
              {lang === 'en'
                ? `Loyal Friend Medal (+${REFERRAL_LOYAL_FRIEND_BONUS_COINS} coins)`
                : `مدال رفیق باوفا (+${formatCoins(REFERRAL_LOYAL_FRIEND_BONUS_COINS)} سکه)`}
            </span>
            <span className="font-bold text-[#f5d87d] tabular-nums" dir="ltr">
              {num(Math.min(verifiedCount, REFERRAL_LOYAL_FRIEND_TARGET))}/{num(REFERRAL_LOYAL_FRIEND_TARGET)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-black/50 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#2dd4bf] to-[#f5d87d] transition-all"
              style={{ width: `${loyalProgress}%` }}
            />
          </div>
          <div className="text-[10px] text-[#d9c79b]/75">
            {loyalDone
              ? lang === 'en'
                ? 'Congrats! Loyal Friend medal & 1,000 bonus coins unlocked.'
                : 'تبریک! مدال رفیق باوفا و پاداش ویژه ۱,۰۰۰ سکه برای شما فعال شده است.'
              : lang === 'en'
              ? `${Math.max(0, REFERRAL_LOYAL_FRIEND_TARGET - verifiedCount)} more verified invites to unlock Loyal Friend medal`
              : `${num(Math.max(0, REFERRAL_LOYAL_FRIEND_TARGET - verifiedCount))} دعوت تاییدشده دیگر تا دریافت مدال رفیق باوفا`}
          </div>
        </div>

        {/* Invite Link Row */}
        <div className="rounded-xl bg-[#041812] border border-[#d4af37]/30 p-2.5 flex items-center justify-between gap-2">
          <div className="truncate text-[11px] font-mono text-[#f5d87d]" dir="ltr">
            {inviteLink}
          </div>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="px-3 py-1.5 rounded-lg royal-btn-gold text-[11px] font-bold shrink-0 flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? s.common.copied : s.common.copy}
          </button>
        </div>

        {/* Interactive Stage Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) => {
              playUiTone('coin', soundEnabled);
              onReferralStage('INSTALL', e.currentTarget.getBoundingClientRect());
            }}
            className="royal-btn-gold py-2.5 rounded-xl text-[11px] font-extrabold text-[#211404] cursor-pointer"
          >
            +{num(REFERRAL_INSTALL_COINS)} {s.common.coin}
          </button>
          <button
            type="button"
            disabled={pendingCount <= 0}
            onClick={(e) => {
              playUiTone('win', soundEnabled);
              onReferralStage('VERIFY_LEVEL_1', e.currentTarget.getBoundingClientRect());
            }}
            className={`py-2.5 rounded-xl text-[11px] font-bold ${
              pendingCount > 0
                ? 'royal-btn-emerald text-white cursor-pointer'
                : 'bg-white/10 text-white/40 cursor-not-allowed'
            }`}
          >
            +{num(REFERRAL_VERIFIED_REMAINING_COINS)} {s.common.coin}
          </button>
        </div>
      </section>

      {/* Watch Ad Reward Card */}
      <button
        type="button"
        disabled={checkingAd}
        onClick={async (e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setCheckingAd(true);
          setAdUnavailable(false);
          try {
            const ok = await onWatchAdReward(rect);
            if (ok) {
              playUiTone('coin', soundEnabled);
              setNotice(
                lang === 'en'
                  ? `+${AD_REWARD_COINS} coins awarded.`
                  : `${formatCoins(AD_REWARD_COINS)} سکه پاداش تماشای تبلیغ اضافه شد.`
              );
            } else {
              setAdUnavailable(true);
              setNotice(
                lang === 'en'
                  ? 'No rewarded ad is available right now. Please try again later.'
                  : AD_UNAVAILABLE_MSG
              );
            }
          } catch {
            setAdUnavailable(true);
            setNotice(
              lang === 'en'
                ? 'No rewarded ad is available right now. Please try again later.'
                : AD_UNAVAILABLE_MSG
            );
          } finally {
            setCheckingAd(false);
          }
        }}
        className={`w-full royal-emerald-panel rounded-2xl p-3.5 border border-[#2dd4bf]/40 flex items-center justify-between ${lang === 'en' ? 'text-left' : 'text-right'} cursor-pointer disabled:opacity-60`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2dd4bf]/15 border border-[#2dd4bf]/35 flex items-center justify-center shrink-0">
            <PlayCircle className="w-5 h-5 text-[#2dd4bf]" />
          </div>
          <div>
            <div className="text-xs font-extrabold text-[#f5eedc]">{s.rewards.watchAdTitle}</div>
            <div className="text-[10.5px] text-[#2dd4bf]">
              {checkingAd ? s.common.loading : `+${num(AD_REWARD_COINS)} ${s.common.coin}`}
            </div>
          </div>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-[#2dd4bf]/20 border border-[#2dd4bf]/45 text-[11px] font-bold text-[#7ef3cf]">
          {s.market.watchAd}
        </span>
      </button>
    </div>
  );
}
