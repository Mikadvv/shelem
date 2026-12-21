import React, { useState } from 'react';
import { X } from 'lucide-react';
import { getDailyRewardForDay } from '../data/mockData';
import { useI18n } from '../i18n/I18nContext';
import { AppScreen, LeaguePeriod, MatchHistoryItem, TableTier, UserProfile } from '../types/shelem';
import { playUiTone } from '../utils/formatters';

interface HomeScreenProps {
  user: UserProfile;
  soundEnabled: boolean;
  dailyClaimed: boolean;
  lastMatch?: MatchHistoryItem;
  onNavigate: (screen: AppScreen) => void;
  onOpenLeaguePeriod?: (period: LeaguePeriod) => void;
  onQuickPlayTable: (tier: TableTier) => void;
  onStartPractice: () => void;
  onOpenDailyReward: () => void;
  onJoinPrivateCode: (code: string) => void;
  onOpenWheel: () => void;
  onOpenReferral: () => void;
  onRequestAuth: () => void;
}

export function HomeScreen({
  user,
  soundEnabled,
  dailyClaimed,
  onNavigate,
  onOpenLeaguePeriod,
  onStartPractice,
  onOpenDailyReward,
  onJoinPrivateCode,
  onOpenWheel,
  onOpenReferral,
  onRequestAuth,
}: HomeScreenProps) {
  const { s, fmt, num, dir } = useI18n();
  const [slideIdx, setSlideIdx] = useState(0);
  const [privateOpen, setPrivateOpen] = useState(false);
  const [privateCode, setPrivateCode] = useState('');
  const [privateErr, setPrivateErr] = useState<string | null>(null);
  const [notice] = useState<string | null>(null);

  const bannerSlides: Array<{ id: LeaguePeriod; title: string; prize: string }> = [
    { id: 'weekly', title: s.home.weeklyLeagueTitle, prize: s.home.prize50 },
    { id: 'monthly', title: s.home.monthlyLeagueTitle, prize: s.home.prize100 },
    { id: 'seasonal', title: s.home.seasonalLeagueTitle, prize: s.home.prize200 },
  ];

  const slide = bannerSlides[slideIdx];
  const nextStreakDay = Math.min(15, Math.max(1, (user.dailyStreakDay || 1)));
  const todayGiftCoins = getDailyRewardForDay(nextStreakDay);

  const handleJoinPrivateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (user.isGuest) {
      setPrivateOpen(false);
      onRequestAuth();
      return;
    }
    const clean = privateCode.trim().toUpperCase();
    if (clean.length < 4) {
      setPrivateErr(s.home.codeMinErr);
      return;
    }
    setPrivateErr(null);
    setPrivateOpen(false);
    onJoinPrivateCode(clean);
  };

  return (
    <>
      {/* Top Carousel League Banner */}
      <div className="hban">
        <div className="hb-mid">
          <div className="hb-t">{slide.title}</div>
          <div className="hb-s">{user.isGuest ? s.home.clubMembersOnly : slide.prize}</div>
        </div>

        <button
          type="button"
          className="hb-go"
          aria-label={s.home.leagueTitle}
          onClick={() => {
            playUiTone('click', soundEnabled);
            if (onOpenLeaguePeriod) onOpenLeaguePeriod(slide.id);
            else onNavigate('LEAGUES');
          }}
        />

        <button
          type="button"
          className="hb-ar hb-prev"
          aria-label="Prev"
          onClick={() => {
            playUiTone('click', soundEnabled);
            setSlideIdx((prev) => (prev - 1 + bannerSlides.length) % bannerSlides.length);
          }}
        >
          ›
        </button>

        <button
          type="button"
          className="hb-ar hb-next"
          aria-label="Next"
          onClick={() => {
            playUiTone('click', soundEnabled);
            setSlideIdx((prev) => (prev + 1) % bannerSlides.length);
          }}
        >
          ‹
        </button>

        <div className="hb-dots">
          {bannerSlides.map((sl, idx) => (
            <i
              key={sl.id}
              className={idx === slideIdx ? 'on' : ''}
              onClick={() => setSlideIdx(idx)}
            />
          ))}
        </div>
      </div>

      {/* Main 3 Lobby Plates + Wheel + Daily Gift */}
      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          onNavigate('TABLES');
        }}
        className="hl hlp lp1"
        aria-label={s.home.online4Title}
      >
        <span className="lp-t">{s.home.online4Title}</span>
        <span className="lp-s">{s.home.online4Sub}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          onNavigate('LEAGUES');
        }}
        className="hl hlp lp2"
        aria-label={s.home.champLeagueTitle}
      >
        <span className="lp-t">{s.home.champLeagueTitle}</span>
        <span className="lp-s">{s.home.champLeagueSub}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          setPrivateOpen(true);
        }}
        className="hl hlp lp3"
        aria-label={s.home.privateFriendsTitle}
      >
        <span className="lp-t">{s.home.privateFriendsTitle}</span>
        <span className="lp-s">{s.home.privateFriendsSub}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          if (user.isGuest) onRequestAuth();
          else onOpenWheel();
        }}
        className="hl hwheel"
        aria-label={s.home.luckyWheel}
      />
      <div className="hwcap">{s.home.luckyWheel}</div>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          if (user.isGuest) {
            onStartPractice();
            return;
          }
          if (!dailyClaimed) {
            onOpenDailyReward();
          } else {
            onStartPractice();
          }
        }}
        className="hl hlp lp4"
        aria-label={s.home.dailyReward}
      >
        <span className="lp-t">
          {user.isGuest || dailyClaimed
            ? s.home.freePracticeTitle
            : fmt(s.home.dayGiftLabel, { day: num(nextStreakDay) })}
        </span>
        <span className="lp-s">
          {user.isGuest || dailyClaimed
            ? s.home.freePracticeSub
            : `+${num(todayGiftCoins.toLocaleString('en-US'))} ${s.common.coin}`}
        </span>
      </button>

      {/* Bottom Quick Actions Row */}
      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          onNavigate('MARKET');
        }}
        className="hl hq1"
        aria-label={s.home.marketTitle}
      />
      <div className="hqc q1">
        {s.home.marketTitle}
        <b>{s.home.marketSub}</b>
      </div>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          if (user.isGuest) onRequestAuth();
          else onOpenReferral();
        }}
        className="hl hq2"
        aria-label={s.home.referral}
      />
      <div className="hqc q2">
        {s.home.inviteTop}
        <b>{s.home.inviteSub}</b>
      </div>

      <button
        type="button"
        onClick={() => {
          playUiTone('click', soundEnabled);
          onNavigate('FRIENDS');
        }}
        className="hl hq3"
        aria-label={s.nav.friends}
      />
      <div className="hqc q3">
        {s.home.friendsTop}
        <b>{s.home.friendsSub}</b>
      </div>

      {notice && <div className="hnotice show">{notice}</div>}

      {/* Private Room Modal */}
      {privateOpen && (
        <div className="hsheet" onClick={() => setPrivateOpen(false)} dir={dir}>
          <div className="hcard p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-3">
              <h3 className="text-base font-extrabold text-[#f5d87d]">{s.home.privateModalTitle}</h3>
              <button
                type="button"
                onClick={() => setPrivateOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                aria-label={s.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleJoinPrivateSubmit} className="space-y-3">
              <label className="block text-xs text-[#d9c79b]">{s.home.privateCodeLabel}</label>
              <input
                type="text"
                dir="ltr"
                value={privateCode}
                onChange={(e) => setPrivateCode(e.target.value)}
                placeholder="SH402"
                className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/35 px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-[#f5d87d]"
              />
              {privateErr && <div className="text-xs text-amber-300">{privateErr}</div>}

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 royal-btn-gold py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {s.home.enterWithCodeBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrivateOpen(false);
                    if (user.isGuest) onRequestAuth();
                    else onJoinPrivateCode(`SH-${Math.floor(1000 + Math.random() * 9000)}`);
                  }}
                  className="flex-1 royal-btn-emerald py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer"
                >
                  {s.home.createNewTableBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
