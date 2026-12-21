import React, { useState } from 'react';
import {
  Check,
  Eye,
  Lock,
  MessageSquare,
  UserPlus,
  Zap,
} from 'lucide-react';
import { getXpRequiredForLevel, HONORS_CATALOG } from '../data/mockData';
import { useI18n } from '../i18n/I18nContext';
import { HonorDefinition, UserProfile } from '../types/shelem';
import { playUiTone, toFa } from '../utils/formatters';
import { HonorDetailModal } from './HonorDetailModal';

export interface PublicPlayerProfile {
  id: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  level: number;
  isVip: boolean;
  vipTierTitle?: string;
  phoneVerified?: boolean;
  gamesPlayed: number;
  wins: number;
  shelemCount: number;
  leagueRank: number;
  conductScore?: number;
  friendsCount?: number;
  bio?: string;
  isFriend?: boolean;
  /** Privacy flags controlled by that player — never expose private identity fields */
  privacyHidePhone?: boolean;
  privacyHideEmail?: boolean;
  privacyHideFullName?: boolean;
}

function getPublicHonorValue(
  player: PublicPlayerProfile,
  metric: HonorDefinition['metric']
): number {
  switch (metric) {
    case 'defaultWins':
      return player.wins;
    case 'verifiedReferrals':
      return Math.min(25, Math.floor((player.friendsCount ?? 0) / 3));
    case 'champWeekly':
      return player.leagueRank === 1 ? 1 : 0;
    case 'champMonthly':
      return player.leagueRank === 1 && player.wins >= 100 ? 1 : 0;
    case 'champSeasonal':
      return player.leagueRank === 1 && player.wins >= 250 ? 1 : 0;
    default:
      return 0;
  }
}

interface UserProfileModalProps {
  player: PublicPlayerProfile | null;
  currentUser: UserProfile;
  soundEnabled: boolean;
  isLiveInGame?: boolean;
  onClose: () => void;
  onSendDirectMessage?: (player: PublicPlayerProfile) => void;
  onSendFriendRequest?: (player: PublicPlayerProfile) => void;
  onInviteToGame?: (player: PublicPlayerProfile) => void;
  onWatchLive?: (player: PublicPlayerProfile) => void;
}

/**
 * Full-screen profile view visually identical to ProfileScreen (.pfs / .pf-top / .pf-card / .fr-hero),
 * while strictly omitting private identity fields (phone, email, full name, referral code, wallet/balances).
 */
export function UserProfileModal({
  player,
  currentUser,
  soundEnabled,
  isLiveInGame,
  onClose,
  onSendDirectMessage,
  onSendFriendRequest,
  onInviteToGame,
  onWatchLive,
}: UserProfileModalProps) {
  const { s, num, dir } = useI18n();
  const [friendReqSent, setFriendReqSent] = useState(false);
  const [selectedHonor, setSelectedHonor] = useState<HonorDefinition | null>(null);

  if (!player) return null;

  const isSelf = player.id === currentUser.id || player.handle === currentUser.handle;
  const winRate =
    player.gamesPlayed > 0 ? Math.round((player.wins / player.gamesPlayed) * 100) : 55;
  const conduct = player.conductScore ?? 96;
  const friendsNum = player.friendsCount ?? 48 + player.level * 2;
  const xpMax = getXpRequiredForLevel(player.level);
  const currentXp = player.level === 0 ? 0 : Math.min(xpMax - 1, Math.max(8, Math.floor(((player.level * 29) % 100) / 100 * xpMax)));
  const xpPercent = currentXp === 0 ? 0 : Math.min(100, Math.max(5, Math.round((currentXp / xpMax) * 100)));

  return (
    <div className="fixed inset-0 z-[80] bg-[#041612] overflow-hidden" dir={dir}>
      <div className="pfs" dir={dir}>
        {/* Top Header — matches ProfileScreen */}
        <header className="pf-top">
          <button
            type="button"
            className="pf-sq pf-back"
            onClick={() => {
              playUiTone('click', soundEnabled);
              onClose();
            }}
            aria-label={s.common.back}
          />
          <h1 className="pf-title">{s.profile.title}</h1>
          <div className="w-10 h-10 flex items-center justify-center">
            <Lock className="w-4 h-4 text-[#f5d87d]/70" />
          </div>
        </header>

        <main className="pf-scroll">
          <div className="pf-content">
            {/* 1. HERO CARD — identical layout to ProfileScreen, private fields hidden */}
            <section className="pf-card fr-hero">
              <div className="pf-hero-in">
                <div className="pf-info">
                  <div className="pf-namerow">
                    {player.phoneVerified && <i className="pf-verified" aria-hidden="true" />}
                    <b className="pf-name">{player.displayName}</b>
                  </div>

                  <div className="pf-idline" dir="ltr">
                    ID: {player.handle}
                  </div>

                  <div className="pf-linerow">
                    <i className="pf-flag" aria-hidden="true" />
                    <span className="pf-country">
                      {player.vipTierTitle || (player.isVip ? 'عضو ویژه VIP' : 'بازیکن کلوپ شلم')}
                    </span>
                  </div>

                  <div className="pf-linerow">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/35 border border-[#d4af37]/30 px-2.5 py-1 text-[10px] text-[#d9c79b]">
                      <Lock className="w-3 h-3 text-[#2dd4bf]" />
                      <span>اطلاعات هویتی طبق حریم خصوصی پنهان است</span>
                    </span>
                  </div>
                </div>

                <div className="pf-av">
                  <span className="pf-av-ring" />
                  <img
                    className="pf-av-img"
                    src={player.avatarUrl || '/assets/av-1.jpg'}
                    alt={player.displayName}
                    referrerPolicy="no-referrer"
                  />
                  <span className="pf-lvbadge">
                    {player.isVip && <em>VIP</em>}
                    <b>{num(player.level)}</b>
                  </span>
                </div>
              </div>

              <div className="pf-level-in">
                <div className="pf-level">
                  <span className="pf-lvtxt">{s.common.level} {num(player.level)}</span>
                  <div className="pf-xp-wrap">
                    <div className="pf-xp">
                      <i style={{ width: `${xpPercent}%` }} />
                    </div>
                    <span className="pf-xp-lbl" dir="ltr">
                      {num(currentXp)}/{num(xpMax)}
                    </span>
                  </div>
                  <i className="pf-crown" aria-hidden="true" />
                </div>
              </div>
            </section>

            {/* 2. ACTION CARD (instead of private Wallet) */}
            {!isSelf && (
              <section className="pf-card fr-ornate space-y-2.5">
                {isLiveInGame && onWatchLive && (
                  <button
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      onWatchLive(player);
                      onClose();
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#0e3f32] border border-[#2dd4bf]/65 text-xs font-extrabold text-[#7ef3cf] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>تماشای زنده میز بازی</span>
                  </button>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      onSendDirectMessage?.(player);
                      onClose();
                    }}
                    className="royal-btn-emerald py-2.5 rounded-xl text-[11px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>پیام</span>
                  </button>

                  <button
                    type="button"
                    disabled={friendReqSent || player.isFriend}
                    onClick={() => {
                      playUiTone('win', soundEnabled);
                      setFriendReqSent(true);
                      onSendFriendRequest?.(player);
                    }}
                    className={`py-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 ${
                      friendReqSent || player.isFriend
                        ? 'bg-white/10 text-white/60 cursor-default'
                        : 'royal-btn-gold text-[#211404] cursor-pointer'
                    }`}
                  >
                    {friendReqSent || player.isFriend ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{player.isFriend ? 'دوست شما' : 'ارسال شد'}</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>درخواست</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      onInviteToGame?.(player);
                      onClose();
                    }}
                    className="royal-btn-navy py-2.5 rounded-xl text-[11px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-300" />
                    <span>دعوت به بازی</span>
                  </button>
                </div>
              </section>
            )}

            {/* 3. STATS 4-CELL CARD — identical to ProfileScreen */}
            <section className="pf-card fr-ornate">
              <div className="pf-ctitle">
                <i className="pf-rule l" aria-hidden="true" />
                <span className="pf-dia" aria-hidden="true">◆</span>
                <b>{s.profile.title}</b>
                <span className="pf-dia" aria-hidden="true">◆</span>
                <i className="pf-rule r" aria-hidden="true" />
              </div>

              <div className="pf-cells">
                <div className="pf-cell">
                  <span>{s.leagues.rank}</span>
                  <b>#{num(player.leagueRank)}</b>
                </div>
                <div className="pf-cell">
                  <span>{s.profile.shelems}</span>
                  <b>{num(player.shelemCount)}</b>
                </div>
                <div className="pf-cell">
                  <span>{s.profile.wins}</span>
                  <b>
                    {num(player.wins)} <em>({num(winRate)}%)</em>
                  </b>
                </div>
                <div className="pf-cell">
                  <span>{s.profile.gamesPlayed}</span>
                  <b>{num(player.gamesPlayed)}</b>
                </div>
              </div>
            </section>

            {/* 4. MEDALS CARD — identical to ProfileScreen */}
            <section className="pf-card fr-ornate">
              <div className="pf-ctitle">
                <i className="pf-rule l" aria-hidden="true" />
                <span className="pf-dia" aria-hidden="true">◆</span>
                <b>{s.profile.honors}</b>
                <span className="pf-dia" aria-hidden="true">◆</span>
                <i className="pf-rule r" aria-hidden="true" />
              </div>

              <div className="pf-medals">
                {HONORS_CATALOG.map((honor) => {
                  const val = getPublicHonorValue(player, honor.metric);
                  const earned = val >= honor.target;
                  return (
                    <button
                      key={honor.id}
                      type="button"
                      onClick={() => {
                        playUiTone('click', soundEnabled);
                        setSelectedHonor(honor);
                      }}
                      className={`pf-medal ${earned ? 'got' : ''}`}
                    >
                      <i style={{ backgroundImage: `url("${honor.medalImg}")` }} />
                      <b>{honor.title}</b>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 5. CONDUCT & BIO CARD — identical to ProfileScreen */}
            <section className="pf-card fr-ornate">
              <div className="pf-friends-top">
                <div className="pf-conduct">
                  <i className="pf-rate-star" aria-hidden="true" />
                  <div className="pf-ctext">
                    <span>{s.profile.conductScore}</span>
                    <b>{num(conduct)}%</b>
                  </div>
                </div>

                <div className="pf-fmid">
                  <div className="pf-favs" aria-hidden="true">
                    <img src="/assets/av-1.jpg" alt="" />
                    <img src="/assets/av-2.jpg" alt="" />
                    <img src="/assets/av-3.jpg" alt="" />
                  </div>
                  <div className="pf-ctext">
                    <span>{s.nav.friends}</span>
                    <b>{num(friendsNum)}</b>
                  </div>
                </div>
              </div>

              <div className="pf-bio-bar">
                {player.bio || 'بازیکن فعال و حرفه‌ای در میزهای رویال شلم.'}
              </div>
            </section>
          </div>
        </main>
      </div>

      <HonorDetailModal
        honor={selectedHonor}
        currentValue={selectedHonor ? getPublicHonorValue(player, selectedHonor.metric) : 0}
        earned={
          selectedHonor
            ? getPublicHonorValue(player, selectedHonor.metric) >= selectedHonor.target
            : false
        }
        onClose={() => setSelectedHonor(null)}
      />
    </div>
  );
}
