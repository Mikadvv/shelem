import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Camera,
  Check,
  Copy,
  History,
  Lock,
  Phone,
  Play,
  QrCode,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import { HonorDefinition, MatchHistoryItem, ServerTransaction, UserProfile } from '../types/shelem';
import { getXpRequiredForLevel, HONORS_CATALOG } from '../data/mockData';
import { useI18n } from '../i18n/I18nContext';
import { formatCoins, formatUsdt, playUiTone } from '../utils/formatters';
import { AvatarCropModal } from './AvatarCropModal';
import { HonorDetailModal } from './HonorDetailModal';
import { MatchReplayModal } from './MatchReplayModal';
import { QrCodeBox } from './QrCodeBox';

interface ProfileScreenProps {
  user: UserProfile;
  walletAddress?: string;
  transactions: ServerTransaction[];
  matchHistory: MatchHistoryItem[];
  soundEnabled: boolean;
  onVerifyPhone: (phone: string) => void;
  onUpdateProfile: (updates: Partial<UserProfile>) => Promise<void> | void;
  onOpenWallet: (tab: 'exchange' | 'transfer' | 'deposit') => void;
  onOpenFriends: () => void;
  onOpenSettings: () => void;
  onOpenMarket: () => void;
  onOpenTables: () => void;
  onOpenReferral?: () => void;
  onBack: () => void;
  onRequestAuth: () => void;
}

function getUserHonorValue(user: UserProfile, metric: HonorDefinition['metric']): number {
  switch (metric) {
    case 'verifiedReferrals':
      return user.verifiedReferrals ?? 0;
    case 'defaultWins':
      return user.defaultWins ?? user.wins;
    case 'champWeekly':
      return user.unlockedHonors?.includes('champ_weekly') ? 1 : 0;
    case 'champMonthly':
      return user.unlockedHonors?.includes('champ_monthly') ? 1 : 0;
    case 'champSeasonal':
      return user.unlockedHonors?.includes('champ_seasonal') ? 1 : 0;
    default:
      return 0;
  }
}

export function ProfileScreen({
  user,
  walletAddress,
  transactions,
  matchHistory,
  soundEnabled,
  onVerifyPhone,
  onUpdateProfile,
  onOpenWallet,
  onOpenFriends,
  onOpenTables,
  onOpenReferral,
  onBack,
  onRequestAuth,
}: ProfileScreenProps) {
  const { s, fmt, num, dir } = useI18n();
  const [copiedId, setCopiedId] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'WIN' | 'LOSS' | 'SHELEM'>('ALL');
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(5);
  const [replayMatch, setReplayMatch] = useState<MatchHistoryItem | null>(null);
  const [viewSection, setViewSection] = useState<'MATCHES' | 'LEDGER'>('MATCHES');
  const [ledgerFilter, setLedgerFilter] = useState<'ALL' | 'COINS' | 'USDT'>('ALL');
  const [copiedLedgerHash, setCopiedLedgerHash] = useState<string | null>(null);
  const [copiedWalletAddr, setCopiedWalletAddr] = useState(false);
  const [showWalletQr, setShowWalletQr] = useState(false);

  // Avatar Picker & Circular Crop Modal
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  // Phone Verification Modal
  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState(user.phone || '');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [phoneError, setPhoneError] = useState('');

  // Edit User Info Modal (also opened by Profile Settings gear)
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(user.displayName);
  const [editHandle, setEditHandle] = useState(user.handle);
  const [editBio, setEditBio] = useState(user.bio);
  const [editPhone, setEditPhone] = useState(user.phone || '');
  const [editOtpSent, setEditOtpSent] = useState(false);
  const [editOtpCode, setEditOtpCode] = useState('');
  const [editPhoneError, setEditPhoneError] = useState('');
  const [editSaveError, setEditSaveError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [selectedHonor, setSelectedHonor] = useState<HonorDefinition | null>(null);

  // XP threshold scales +10% per level (rounded down) from server-synced level
  const xpMax = Math.max(100, user.xpNext || getXpRequiredForLevel(user.level));
  const currentXp = Math.min(xpMax, Math.max(0, user.xp));
  const xpPercent = Math.min(100, Math.max(currentXp > 0 ? 5 : 0, Math.round((currentXp / xpMax) * 100)));
  const winPct = user.gamesPlayed > 0 ? Math.round((user.wins / user.gamesPlayed) * 100) : 0;

  const trimmedPhone = (user.phone || '').trim();
  const hasPhone = trimmedPhone.length >= 7;
  const maskedPhone = hasPhone
    ? trimmedPhone.replace(/(\+?\d{2,3}\s?\d{3})\s?\d{3}(\s?\d{4})/, '$1 ***$2')
    : '';

  const filteredHistory = matchHistory.filter((m) => {
    if (historyFilter === 'WIN') return m.result === 'WIN';
    if (historyFilter === 'LOSS') return m.result === 'LOSS';
    if (historyFilter === 'SHELEM') return m.wasShelem;
    return true;
  });

  const openEditModal = () => {
    setEditName(user.displayName);
    setEditHandle(user.handle);
    setEditBio(user.bio);
    setEditPhone(user.phone || '');
    setEditOtpSent(false);
    setEditOtpCode('');
    setEditPhoneError('');
    setEditSaveError('');
    setEditOpen(true);
  };

  const openPhoneVerifyModal = () => {
    setPhoneInput(user.phone || '');
    setOtpInput('');
    setOtpSent(false);
    setPhoneError('');
    setPhoneModalOpen(true);
  };

  const handleCopyReferral = () => {
    navigator.clipboard?.writeText(user.referralCode).catch(() => {});
    playUiTone('click', soundEnabled);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSendOtp = () => {
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 10) {
      setPhoneError('لطفاً شماره تماس معتبر وارد کنید (مثلاً 09123456789)');
      return;
    }
    setPhoneError('');
    setOtpSent(true);
    playUiTone('click', soundEnabled);
  };

  const handleConfirmPhoneOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otpInput.trim().length < 4) {
      setPhoneError('کد تایید ۴ رقمی (۱۲۳۴) را وارد کنید.');
      return;
    }
    const cleanPhone = phoneInput.trim();
    playUiTone('win', soundEnabled);
    onVerifyPhone(cleanPhone);
    setPhoneModalOpen(false);
  };

  const handleEditSendOtp = () => {
    const digits = editPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setEditPhoneError('شماره تماس معتبر نیست (حداقل ۱۰ رقم).');
      return;
    }
    setEditPhoneError('');
    setEditOtpSent(true);
    playUiTone('click', soundEnabled);
  };

  const handleEditVerifyOtp = () => {
    if (editOtpCode.trim().length < 4) {
      setEditPhoneError('کد تایید ۴ رقمی (۱۲۳۴) را وارد کنید.');
      return;
    }
    setEditPhoneError('');
    onVerifyPhone(editPhone.trim());
    setEditOtpSent(false);
    setEditOtpCode('');
    playUiTone('win', soundEnabled);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditSaveError('');
    const rawHandle = editHandle.trim();
    if (!rawHandle) {
      setEditSaveError('شناسه کاربری (@handle) نمی‌تواند خالی باشد.');
      return;
    }
    const cleanHandle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
    if (!/^@[A-Za-z0-9_]{5,24}$/.test(cleanHandle)) {
      setEditSaveError('شناسه باید ۵ تا ۲۴ کاراکتر انگلیسی، عدد یا _ باشد.');
      return;
    }
    const cleanPhone = editPhone.trim();
    const phoneChanged = cleanPhone !== (user.phone || '').trim();
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        displayName: editName.trim() || user.displayName,
        handle: cleanHandle,
        bio: editBio.trim(),
        phone: cleanPhone,
        phoneVerified: phoneChanged ? false : user.phoneVerified,
      });
      setEditOpen(false);
      playUiTone('win', soundEnabled);
    } catch (err) {
      setEditSaveError(
        err instanceof Error ? err.message : 'ذخیره اطلاعات روی سرور ناموفق بود. دوباره تلاش کنید.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  if (user.isGuest) {
    return (
      <div className="pfs" dir={dir}>
        <header className="pf-top">
          <button type="button" onClick={onRequestAuth} className="pf-ic pf-gearb" aria-label={s.nav.settings} />
          <span className="pf-title">{s.profile.title}</span>
          <button type="button" onClick={onBack} className="pf-ic pf-back" aria-label={s.common.back} />
        </header>

        <div className="pf-scroll">
          <div className="pf-stage">
            <section className="pf-card fr-ornate text-center space-y-4 py-8 px-5">
              <h1 className="text-lg font-extrabold text-[#f4dda6]">{s.profile.title}</h1>
              <p className="text-xs text-[#c9dcf3] leading-relaxed">
                در حالت مهمان، پروفایل، مدال‌ها، کیف پول و تاریخچه دست‌ها ذخیره نمی‌شوند. برای ذخیره پیشرفت وارد حساب کاربری شوید.
              </p>
              <button
                type="button"
                onClick={onRequestAuth}
                className="royal-btn-gold px-6 py-3 rounded-xl text-sm font-extrabold cursor-pointer"
              >
                {s.common.loginWithAccount}
              </button>
            </section>
          </div>
        </div>
      </div>
    );
  }

  const editPhoneUnverified = !editPhone.trim() || editPhone.trim() !== (user.phone || '').trim() || !user.phoneVerified;

  return (
    <div className="pfs" data-mode={editOpen ? 'edit' : 'view'} dir={dir}>
      <header className="pf-top">
        <button
          type="button"
          onClick={openEditModal}
          className="pf-ic pf-gearb"
          aria-label={s.profile.editProfile}
        />
        <span className="pf-title">{s.profile.title}</span>
        <button type="button" onClick={onBack} className="pf-ic pf-back" aria-label={s.common.back} />
      </header>

      <div className="pf-scroll">
        <div className="pf-stage">
          {/* 1. PERSONAL HERO CARD (No extra inner background, no LIVE label, safe from frame/Tazhib) */}
          <section className="pf-card fr-hero">
            <span className="pf-herotab">توکر - Tjoker</span>

            <div className="pf-hero-row">
              {/* Identity Column (Right in RTL) */}
              <div className="pf-idcol">
                <div className="pf-namerow">
                  <i className="pf-verified" aria-hidden="true" />
                  <b className="pf-name">{user.displayName}</b>
                </div>

                <div className="pf-idline">ID: {user.handle}</div>

                <div className="pf-linerow">
                  <span className="pf-k">کد دعوت:</span>
                  <span className="pf-code">{user.referralCode}</span>
                  <button
                    type="button"
                    onClick={handleCopyReferral}
                    className="pf-copybtn"
                    aria-label="کپی کد دعوت"
                  >
                    {copiedId ? 'کپی شد' : 'کپی'}
                  </button>
                </div>

                <div className="pf-linerow">
                  <i className="pf-flag" aria-hidden="true" />
                  <span className="pf-chip" dir="ltr">
                    +98
                  </span>
                  <span className="pf-country">ایران ({user.countryCode})</span>
                </div>

                <div className="pf-linerow">
                  <button
                    type="button"
                    onClick={openPhoneVerifyModal}
                    className={`pf-phonepill ${user.phoneVerified && hasPhone ? 'verified' : 'unverified'}`}
                  >
                    <Phone className="pf-ph-ic" />
                    <span dir="ltr">{hasPhone ? maskedPhone : 'شماره تماس ثبت نشده'}</span>
                    {user.phoneVerified && hasPhone ? (
                      <ShieldCheck className="pf-lock-ic ok" />
                    ) : (
                      <>
                        <Lock className="pf-lock-ic" />
                        <em className="pf-phone-tag">{hasPhone ? 'تایید نشده · تایید' : 'ثبت و تایید'}</em>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Avatar Medallion (Left in RTL, no LIVE label) */}
              <div className="pf-av">
                <span className="pf-av-ring" />
                <img
                  className="pf-av-img"
                  src={user.avatarUrl || '/assets/av-me.jpg'}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                />
                <span className="pf-lvbadge">
                  {user.isVip && <em>VIP</em>}
                  <b>{num(user.level)}</b>
                </span>
                <button
                  type="button"
                  onClick={() => setAvatarModalOpen(true)}
                  className="pf-avbtn"
                  aria-label={s.profile.editProfile}
                />
              </div>
            </div>

            {/* Level XP Progress Strip (dynamic +10% per level from server) */}
            <div className="pf-level-in">
              <div className="pf-level">
                <span className="pf-lvtxt">{s.common.level} {num(user.level)}</span>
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

          {/* 2. WALLET CARD (Transparent inner frame matching bg, fuller height for bars & buttons) */}
          <section className="pf-card fr-wide">
            <div className="pf-bars">
              <button
                type="button"
                onClick={() => onOpenWallet('deposit')}
                className="pf-bar pf-bar-usdt"
              >
                <span className="pf-bar-val">
                  <b>{formatUsdt(user.usdt)}</b>
                  <em className="usdt">TJOKER</em>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenWallet('exchange')}
                className="pf-bar pf-bar-coin"
              >
                <span className="pf-bar-val">
                  <em className="coin">سکه</em>
                  <b>{formatCoins(user.coins)}</b>
                </span>
              </button>
            </div>

            <div className="pf-wbtns">
              <button
                type="button"
                onClick={() => onOpenWallet('transfer')}
                className="pf-btn pf-bcoins"
              >
                انتقال سکه
              </button>

              <button
                type="button"
                onClick={() => onOpenWallet('exchange')}
                className="pf-btn pf-bswap"
              >
                خرید و فروش توکر
              </button>
            </div>
          </section>

          {/* 3. STATS 4-CELL CARD (Clean gold frame without 4-corner Tazhib) */}
          <section className="pf-card fr-ornate">
            <div className="pf-ctitle">
              <i className="pf-rule l" aria-hidden="true" />
              <span className="pf-dia" aria-hidden="true">◆</span>
              <b>کارت آمار بازی</b>
              <span className="pf-dia" aria-hidden="true">◆</span>
              <i className="pf-rule r" aria-hidden="true" />
            </div>

            <div className="pf-cells">
              <div className="pf-cell">
                <span>{s.leagues.rank}</span>
                <b>#{num(user.leagueRank)}</b>
              </div>
              <div className="pf-cell">
                <span>{s.profile.shelems}</span>
                <b>{num(user.shelemCount)}</b>
              </div>
              <div className="pf-cell">
                <span>{s.profile.wins}</span>
                <b>
                  {num(user.wins)} <em>({num(winPct)}%)</em>
                </b>
              </div>
              <div className="pf-cell">
                <span>{s.profile.gamesPlayed}</span>
                <b>{num(user.gamesPlayed)}</b>
              </div>
            </div>
          </section>

          {/* 4. MEDALS CARD (Clean gold frame without 4-corner Tazhib) */}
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
                const value = getUserHonorValue(user, honor.metric);
                const earned =
                  Boolean(user.unlockedHonors?.includes(honor.id)) || value >= honor.target;
                return (
                  <button
                    key={honor.id}
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setSelectedHonor(honor);
                    }}
                    className={`pf-medal ${earned ? 'got' : ''}`}
                    title="برای مشاهده جزئیات ضربه بزنید"
                  >
                    <i style={{ backgroundImage: `url("${honor.medalImg}")` }} />
                    <b>{honor.title}</b>
                  </button>
                );
              })}
            </div>
            <div className="text-center text-[10px] text-[#c7d9ea]/70 mt-2">
              برای مشاهده شرایط و پاداش هر افتخار روی آن ضربه بزنید
            </div>
          </section>

          {/* 5. FRIENDS & CONDUCT CARD (Clean gold frame without 4-corner Tazhib) */}
          <section className="pf-card fr-ornate">
            <div className="pf-friends-top">
              <div className="pf-conduct">
                <i className="pf-rate-star" aria-hidden="true" />
                <div className="pf-ctext">
                  <span>{s.profile.conductScore}</span>
                  <b>{num(user.conductScore)}%</b>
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
                  <b>{num(user.friendsCount)}</b>
                </div>
              </div>

              <button type="button" onClick={onOpenFriends} className="pf-btn pf-pill">
                {s.nav.friends}
              </button>
            </div>

            <div className="pf-bio-bar">
              {user.bio || 'عشق شلم ۴ نفره واقعی! بیا روی میز خصوصی رقابت کنیم.'}
            </div>
          </section>

          {/* 6. MATCH HISTORY & FINANCIAL LEDGER SWITCHER */}
          <section className="pf-card fr-ornate">
            <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-2.5 mb-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewSection('MATCHES')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${
                    viewSection === 'MATCHES'
                      ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/60 shadow-md'
                      : 'text-[#d9c79b]/70 hover:text-white'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>تاریخچه دست‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewSection('LEDGER')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${
                    viewSection === 'LEDGER'
                      ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/60 shadow-md'
                      : 'text-[#d9c79b]/70 hover:text-white'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>تاریخچه تراکنش‌ها</span>
                </button>
              </div>
            </div>

            {/* TAB A: MATCH HISTORY */}
            {viewSection === 'MATCHES' && (
              <>
                <div className="flex items-center justify-center gap-1.5 mb-2.5">
                  {[
                    { id: 'ALL' as const, label: 'همه' },
                    { id: 'WIN' as const, label: 'برد' },
                    { id: 'LOSS' as const, label: 'باخت' },
                    { id: 'SHELEM' as const, label: 'شلم' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setHistoryFilter(tab.id);
                        setVisibleHistoryCount(5);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer border ${
                        historyFilter === tab.id
                          ? 'bg-[#145340] border-[#d4af37]/60 text-[#ffe6ac]'
                          : 'bg-[#041812]/70 border-white/10 text-[#a9c2dc]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <ul className="pf-hist">
                  {filteredHistory.slice(0, visibleHistoryCount).map((item) => {
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            playUiTone('click', soundEnabled);
                            setReplayMatch(item);
                          }}
                          className={`pf-hrow ${item.result === 'WIN' ? 'win' : 'loss'}`}
                        >
                          <span className="pf-hres">{item.result === 'WIN' ? 'برد' : 'باخت'}</span>
                          <div className="pf-hmid">
                            <b>
                              {item.tableName} {item.wasShelem ? '· شلم' : ''}
                            </b>
                            <span className="flex items-center gap-1">
                              <span>{item.dateLabel} · {item.modeLabel}</span>
                              <em className="inline-flex items-center gap-0.5 text-[#2dd4bf] not-italic font-bold">
                                <Play className="w-2.5 h-2.5" />
                                بازبینی میز
                              </em>
                            </span>
                          </div>
                          <div className="pf-hnum tabular-nums">
                            <b>
                              {item.potDelta >= 0 ? '+' : ''}
                              {item.currency === 'USDT' ? `${formatUsdt(item.potDelta)} توکر` : formatCoins(item.potDelta)}
                            </b>
                            <span>
                              {num(item.myScore)} - {num(item.opponentScore)}
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {filteredHistory.length > visibleHistoryCount && (
                  <div className="mt-2.5 flex flex-col items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        playUiTone('click', soundEnabled);
                        setVisibleHistoryCount((c) => c + 5);
                      }}
                      className="w-full py-2 rounded-xl bg-[#07261f] border border-[#d4af37]/45 text-xs font-extrabold text-[#f5d87d] hover:bg-[#0b352c] transition-colors cursor-pointer"
                    >
                      {s.profile.showMore} ({num(Math.min(5, filteredHistory.length - visibleHistoryCount))}+)
                    </button>
                    <span className="text-[10px] text-[#a9c2dc]">
                      {fmt(s.profile.showingCount, {
                        shown: num(Math.min(visibleHistoryCount, filteredHistory.length)),
                        total: num(filteredHistory.length),
                      })}
                    </span>
                  </div>
                )}
              </>
            )}

            {/* TAB B: SERVER TRANSACTION HISTORY */}
            {viewSection === 'LEDGER' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-[#d9c79b]">
                  <span className="flex items-center gap-1 font-bold text-[#f5d87d]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#2dd4bf]" />
                    تراکنش‌های تاییدشده روی سرور
                  </span>
                  <div className="flex gap-1">
                    {(['ALL', 'COINS', 'USDT'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setLedgerFilter(mode)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                          ledgerFilter === mode
                            ? 'bg-[#145340] border-[#d4af37]/60 text-[#f5d87d]'
                            : 'bg-black/20 border-white/10 text-[#d9c79b]/70'
                        }`}
                      >
                        {mode === 'ALL' ? 'همه' : mode === 'COINS' ? 'سکه' : 'توکر'}
                      </button>
                    ))}
                  </div>
                </div>

                {walletAddress && (
                  <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 px-3 py-2 space-y-2 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#a9c2dc] shrink-0">آدرس کیف پول:</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[#2dd4bf] dir-ltr truncate max-w-[145px]">
                          {walletAddress}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(walletAddress).catch(() => {});
                            setCopiedWalletAddr(true);
                            playUiTone('click', soundEnabled);
                            setTimeout(() => setCopiedWalletAddr(false), 1600);
                          }}
                          className="p-1 rounded-md bg-[#0b2e26] border border-[#d4af37]/30 text-[#f5d87d] cursor-pointer shrink-0"
                          aria-label="کپی آدرس کیف پول"
                          title="کپی آدرس کیف پول"
                        >
                          {copiedWalletAddr ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playUiTone('click', soundEnabled);
                            setShowWalletQr((v) => !v);
                          }}
                          className={`p-1 rounded-md border cursor-pointer shrink-0 ${
                            showWalletQr
                              ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                              : 'bg-[#0b2e26] border-[#d4af37]/30 text-[#f5d87d]'
                          }`}
                          aria-label="نمایش QR کد کیف پول"
                          title="نمایش QR کد کیف پول"
                        >
                          <QrCode className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {showWalletQr && (
                      <div className="flex justify-center pt-1.5 border-t border-white/10">
                        <QrCodeBox
                          value={walletAddress}
                          size={132}
                          label="کد QR اختصاصی کیف پول شما"
                        />
                      </div>
                    )}
                  </div>
                )}

                {(() => {
                  const records = transactions.filter((l) => {
                    if (ledgerFilter === 'COINS') return l.currency === 'COINS';
                    if (ledgerFilter === 'USDT') return l.currency === 'USDT';
                    return true;
                  });

                  if (records.length === 0) {
                    return (
                      <div className="text-center py-6 text-xs text-[#a9c2dc] bg-[#041812]/50 rounded-xl border border-white/10">
                        هنوز تراکنشی برای این حساب در سرور ثبت نشده است.
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
                      {records.map((entry) => {
                        const isCredit = entry.amountDelta > 0;
                        const copied = copiedLedgerHash === entry.id;
                        return (
                          <div
                            key={entry.id}
                            className="rounded-xl bg-[#041812] border border-[#d4af37]/20 p-2.5 flex items-center justify-between text-xs gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                  isCredit ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                                }`}
                              >
                                {isCredit ? (
                                  <ArrowDownLeft className="w-4 h-4" />
                                ) : (
                                  <ArrowUpRight className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-white text-[11px] truncate">{entry.titleFa}</div>
                                <div className="text-[10px] text-[#a9c2dc] flex flex-wrap items-center gap-1 mt-0.5">
                                  <span>#{num(entry.blockHeight)}</span>
                                  <span>· {entry.dateFa}</span>
                                  {entry.counterparty && <span className="truncate">· {entry.counterparty}</span>}
                                </div>
                              </div>
                            </div>

                            <div className="text-left font-mono tabular-nums shrink-0">
                              <div
                                className={`font-black text-xs ${
                                  isCredit ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {isCredit ? '+' : ''}
                                {entry.currency === 'USDT'
                                  ? `${formatUsdt(entry.amountDelta)} توکر`
                                  : formatCoins(entry.amountDelta)}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(entry.txHash).catch(() => {});
                                  setCopiedLedgerHash(entry.id);
                                  setTimeout(() => setCopiedLedgerHash(null), 1800);
                                }}
                                className="text-[9px] text-[#d4af37] flex items-center justify-end gap-0.5 mt-0.5 cursor-pointer hover:underline"
                                title="کپی هش تراکنش"
                              >
                                {copied ? (
                                  <>
                                    <Check className="w-2.5 h-2.5 text-emerald-400" />
                                    <span>کپی شد</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-2.5 h-2.5" />
                                    <span>{entry.txHash.slice(0, 10)}...</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Bottom Profile Dock (Gift Referral + Edit Profile) */}
      <div className="pf-dock">
        <div className="pf-dockin">
          <button
            type="button"
            onClick={() => {
              playUiTone('click', soundEnabled);
              if (onOpenReferral) onOpenReferral();
              else onOpenTables();
            }}
            className="pf-btn pf-bgift"
          >
            دعوت از دوستان و دریافت سکه
          </button>
          <button type="button" onClick={openEditModal} className="pf-btn pf-bpill">
            ویرایش پروفایل
          </button>
        </div>
      </div>

      {/* Dedicated Phone Registration & Verification Sheet */}
      {phoneModalOpen && (
        <div className="hsheet open" onClick={() => setPhoneModalOpen(false)}>
          <div className="hcard p-5 space-y-3.5" onClick={(e) => e.stopPropagation()} dir="rtl">
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
              <h3 className="text-sm font-extrabold text-[#f5d87d]">
                {hasPhone ? 'تایید یا تغییر شماره تماس' : 'ثبت و تایید شماره تماس'}
              </h3>
              <button
                type="button"
                onClick={() => setPhoneModalOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmPhoneOtp} className="space-y-3">
              <div className="pf-field">
                <label>شماره موبایل</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    setOtpSent(false);
                    setPhoneError('');
                  }}
                  placeholder="+98 912 345 6789"
                  className="pf-inp font-mono"
                />
              </div>

              {phoneError && (
                <div className="text-[11px] font-bold text-[#ff9f95] bg-[#3b1214]/70 border border-[#ff7c70]/35 rounded-lg px-3 py-1.5">
                  {phoneError}
                </div>
              )}

              {!otpSent ? (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="w-full royal-btn-gold py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  ارسال کد تایید (کد آزمایشی: ۱۲۳۴)
                </button>
              ) : (
                <div className="space-y-2.5">
                  <div className="pf-field">
                    <label>کد تایید ارسال‌شده (۱۲۳۴)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      placeholder="1234"
                      maxLength={6}
                      className="pf-inp font-mono text-center tracking-widest"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      className="px-3 py-2.5 rounded-xl bg-[#08241d] border border-[#d4af37]/30 text-xs font-bold text-[#c7d9ea] cursor-pointer"
                    >
                      اصلاح شماره
                    </button>
                    <button
                      type="submit"
                      className="flex-1 royal-btn-emerald py-2.5 rounded-xl text-xs font-extrabold text-white cursor-pointer"
                    >
                      تایید نهایی شماره
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Edit User Info Sheet (Opened via Settings Gear or Edit Profile Button) */}
      {editOpen && (
        <div className="hsheet open" onClick={() => setEditOpen(false)}>
          <div className="hcard p-5 space-y-3.5 max-h-[88vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} dir="rtl">
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
              <h3 className="text-sm font-extrabold text-[#f5d87d]">تنظیمات و ویرایش اطلاعات کاربر</h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={saveEdit} className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 sl-gold-ring p-[2.5px] shrink-0">
                  <img
                    src={user.avatarUrl || '/assets/av-me.jpg'}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-full object-cover border border-[#2e1f0a]/80"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setAvatarModalOpen(true)}
                  className="royal-btn-emerald px-3.5 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  انتخاب آواتار یا بارگذاری عکس
                </button>
              </div>

              <div className="pf-field">
                <label>نام نمایشی</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="pf-inp"
                />
              </div>

              <div className="pf-field">
                <label>شناسه یکتا</label>
                <input
                  type="text"
                  dir="ltr"
                  value={editHandle}
                  onChange={(e) => setEditHandle(e.target.value)}
                  className="pf-inp font-mono"
                />
              </div>

              <div className="pf-field">
                <label>
                  <span>شماره تماس</span>
                  {!editPhoneUnverified ? (
                    <em className="pf-req !bg-[#0f4739] !text-[#7ef3cf] !border-[#5eead4]/40">تایید شده ✓</em>
                  ) : (
                    <em className="pf-req">نیاز به تایید</em>
                  )}
                </label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    dir="ltr"
                    value={editPhone}
                    onChange={(e) => {
                      setEditPhone(e.target.value);
                      setEditOtpSent(false);
                      setEditPhoneError('');
                    }}
                    placeholder="+98 912 345 6789"
                    className="pf-inp font-mono flex-1"
                  />
                  {editPhoneUnverified && (
                    <button
                      type="button"
                      onClick={handleEditSendOtp}
                      className="royal-btn-gold px-3 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer"
                    >
                      تایید شماره
                    </button>
                  )}
                </div>

                {editPhoneError && (
                  <div className="text-[11px] font-bold text-[#ff9f95] mt-1">{editPhoneError}</div>
                )}

                {editOtpSent && editPhoneUnverified && (
                  <div className="mt-1.5 flex items-center gap-2 bg-[#041812]/80 border border-[#d4af37]/30 rounded-xl p-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={editOtpCode}
                      onChange={(e) => setEditOtpCode(e.target.value)}
                      placeholder="کد: ۱۲۳۴"
                      maxLength={6}
                      className="pf-inp font-mono !py-1.5 flex-1"
                    />
                    <button
                      type="button"
                      onClick={handleEditVerifyOtp}
                      className="royal-btn-emerald px-3 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                    >
                      ثبت کد
                    </button>
                  </div>
                )}
              </div>

              <div className="pf-field">
                <label>معرفی کوتاه</label>
                <input
                  type="text"
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="pf-inp"
                />
              </div>

              {editSaveError && (
                <div className="text-[11px] font-bold text-[#ff9f95] bg-[#3b1214]/75 border border-[#ff7c70]/40 rounded-xl px-3 py-2">
                  {editSaveError}
                </div>
              )}

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full royal-btn-gold py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? 'در حال ذخیره در سرور...' : 'ذخیره اطلاعات کاربر'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Ready-made Avatars First + Custom Photo Circular Crop Modal */}
      <AvatarCropModal
        open={avatarModalOpen}
        currentAvatar={user.avatarUrl || '/assets/av-me.jpg'}
        onClose={() => setAvatarModalOpen(false)}
        onSaveAvatar={(avatarUrl) => {
          onUpdateProfile({ avatarUrl });
          playUiTone('win', soundEnabled);
        }}
      />

      <MatchReplayModal
        match={replayMatch}
        user={user}
        soundEnabled={soundEnabled}
        onClose={() => setReplayMatch(null)}
      />

      <HonorDetailModal
        honor={selectedHonor}
        currentValue={selectedHonor ? getUserHonorValue(user, selectedHonor.metric) : 0}
        earned={
          selectedHonor
            ? Boolean(user.unlockedHonors?.includes(selectedHonor.id)) ||
              getUserHonorValue(user, selectedHonor.metric) >= selectedHonor.target
            : false
        }
        onClose={() => setSelectedHonor(null)}
      />
    </div>
  );
}
