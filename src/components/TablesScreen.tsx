import React, { useEffect, useState } from 'react';
import { Bot, Check, Coins, Copy, Globe, Lock, ShieldCheck, Users, X } from 'lucide-react';
import { getTableTargetScore, TABLE_TIERS } from '../data/mockData';
import { useI18n } from '../i18n/I18nContext';
import { MediaRuleMode, TableCurrencyMode, TableTier, UserProfile } from '../types/shelem';
import {
  createCustomTableOnServer,
  fetchPublicTables,
  fetchRoomsSummary,
  joinCustomTableOnServer,
  ServerTablePayload,
  WalletResponse,
} from '../utils/apiClient';
import { formatCoins, formatUsdt, playUiTone, toFa } from '../utils/formatters';

interface TablesScreenProps {
  user: UserProfile;
  soundEnabled: boolean;
  onSelectTable: (tier: TableTier) => void;
  onJoinPrivateCode: (code: string, password?: string) => void;
  onStartPractice: () => void;
  onOpenRules: () => void;
  onEnsureSession: () => Promise<void>;
  onApplyWalletResponse: (res: WalletResponse) => void;
  onRequestAuth: () => void;
  onOpenWallet: () => void;
  onOpenSettings: () => void;
  onBack: () => void;
}

const ROW_BADGES = ['مبتدی', 'برنز', 'نقره‌ای', 'طلایی', 'VIP توکر'];

function getRowSpriteClass(tier: TableTier, idx: number): string {
  if (tier.currency === 'USDT') return 's-row3';
  if (tier.entryFee <= 5) return 's-row1';
  if (tier.entryFee <= 15) return 's-row4';
  if (tier.entryFee <= 50) return 's-row-mid';
  if (tier.entryFee >= 100) return 's-row2';
  return idx % 2 === 0 ? 's-row1' : 's-row4';
}

const MEDIA_LABELS: Record<MediaRuleMode, string> = {
  REQUIRED: 'دوربین و صوت روشن (الزامی)',
  OFF: 'دوربین و صوت خاموش',
  OPTIONAL: 'دوربین و صوت اختیاری',
};

function serverTableToTier(srv: ServerTablePayload, isHost: boolean, isVip = false): TableTier {
  const defaultCurrency: 'COINS' | 'USDT' = srv.currencyMode === 'USDT' ? 'USDT' : 'COINS';
  const entryFee = defaultCurrency === 'USDT' ? srv.entryUsdt : srv.entryCoins;
  const feeMul = isVip ? 3.96 : 3.6;
  const mediaLabel =
    srv.mediaMode === 'REQUIRED'
      ? 'دوربین و صوت الزامی'
      : srv.mediaMode === 'OFF'
      ? 'دوربین خاموش'
      : 'دوربین اختیاری';
  return {
    id: srv.id,
    title: srv.title,
    subtitle: `${srv.jokerMode ? 'با جوکر (۲۰۰)' : 'کلاسیک (۱۶۵)'} · تا ${toFa(srv.targetScore)} · ${mediaLabel}`,
    currency: defaultCurrency,
    currencyMode: srv.currencyMode,
    entryFee,
    equivalentCoins: srv.entryCoins,
    equivalentUsdt: srv.entryUsdt,
    prizePool:
      defaultCurrency === 'USDT'
        ? Number((srv.entryUsdt * feeMul).toFixed(2))
        : Math.round(srv.entryCoins * feeMul),
    jokerMode: srv.jokerMode,
    requiresCameraMic: srv.mediaMode === 'REQUIRED',
    mediaMode: srv.mediaMode,
    targetScore: srv.targetScore,
    antiCheat: srv.antiCheat,
    inviteCode: srv.inviteCode,
    isHost,
    isPublic: Boolean(srv.isPublic),
    playersOnline: srv.playersOnline ?? 0,
    maxPlayers: srv.maxPlayers ?? 4,
    theme: srv.antiCheat ? 'gold' : 'emerald',
  };
}

export function TablesScreen({
  user,
  soundEnabled,
  onSelectTable,
  onJoinPrivateCode,
  onStartPractice,
  onOpenRules,
  onEnsureSession,
  onApplyWalletResponse,
  onRequestAuth,
  onOpenWallet,
  onOpenSettings,
  onBack,
}: TablesScreenProps) {
  const { s, fmt, num, dir, lang } = useI18n();
  const [jokerOnly, setJokerOnly] = useState(true);
  const [joinOpen, setJoinOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [joinPasswordInput, setJoinPasswordInput] = useState('');
  const [joiningServer, setJoiningServer] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Custom table form
  const [customTitle, setCustomTitle] = useState('میز اختصاصی قهرمانان');
  const [customMediaMode, setCustomMediaMode] = useState<MediaRuleMode>('OPTIONAL');
  const [customJoker, setCustomJoker] = useState(true);
  const [customTargetScore, setCustomTargetScore] = useState(700);
  const [customCurrencyMode, setCustomCurrencyMode] = useState<TableCurrencyMode>('EITHER');
  const [customEntryCoins, setCustomEntryCoins] = useState(50);
  const [customEntryUsdt, setCustomEntryUsdt] = useState(1);
  const [customAntiCheat, setCustomAntiCheat] = useState(false);
  const [customIsPublic, setCustomIsPublic] = useState(true);
  const [customPassword, setCustomPassword] = useState('');
  const [creatingTable, setCreatingTable] = useState(false);
  const [createdTableBanner, setCreatedTableBanner] = useState<TableTier | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [tableScope, setTableScope] = useState<'OFFICIAL' | 'PUBLIC'>('OFFICIAL');
  const [publicTables, setPublicTables] = useState<ServerTablePayload[]>([]);
  const [roomSummary, setRoomSummary] = useState<
    Record<string, { waiting: number; players: number; playing: number }>
  >({});

  // Currency choice modal for EITHER-currency tables
  const [pendingCurrencyTier, setPendingCurrencyTier] = useState<TableTier | null>(null);

  const loadPublicTables = async () => {
    try {
      const res = await fetchPublicTables();
      setPublicTables(res.tables || []);
    } catch {
      // keep existing list
    }
  };

  // Live occupancy + public custom tables polling every 5s
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [summaryRes, publicRes] = await Promise.allSettled([
          fetchRoomsSummary(),
          fetchPublicTables(),
        ]);
        if (!cancelled && summaryRes.status === 'fulfilled') {
          setRoomSummary(summaryRes.value.byTier || {});
        }
        if (!cancelled && publicRes.status === 'fulfilled') {
          setPublicTables(publicRes.value.tables || []);
        }
      } catch {
        // keep previous counts
      }
    };
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const feeMul = user.isVip ? 3.96 : 3.6;

  // Render all 5 tiers in exact order with overflow room occupancy & 10% standard / 1% VIP fee prize pool
  const visibleTiers = [...TABLE_TIERS].map((t) => {
    const targetScore = getTableTargetScore(t.id, jokerOnly);
    const live = roomSummary[t.id];
    const prizePool =
      t.currency === 'USDT'
        ? Number((t.entryFee * feeMul).toFixed(2))
        : Math.round(t.entryFee * feeMul);
    return {
      ...t,
      jokerMode: jokerOnly,
      targetScore,
      playersOnline: live ? live.players : 0,
      prizePool,
      subtitle: jokerOnly
        ? `${s.tables.jokerOnly} · ${s.tables.targetScore} ${num(targetScore)}`
        : `${s.tables.classic} · ${s.tables.targetScore} ${num(targetScore)}`,
    };
  });

  const filteredPublicTables = publicTables;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2800);
  };

  const launchTableWithCurrencyCheck = (tier: TableTier) => {
    if (tier.currencyMode === 'EITHER') {
      setPendingCurrencyTier(tier);
      return;
    }
    if (tier.currency === 'COINS' && user.coins < tier.entryFee) {
      showToast(`برای ورود به ${tier.title} به ${formatCoins(tier.entryFee)} سکه نیاز دارید.`);
      return;
    }
    if (tier.currency === 'USDT' && user.usdt < tier.entryFee) {
      showToast(`برای ورود به ${tier.title} به ${formatUsdt(tier.entryFee)} توکر نیاز دارید.`);
      return;
    }
    onSelectTable(tier);
  };

  const handleRowSelect = (tier: TableTier) => {
    playUiTone('click', soundEnabled);
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    launchTableWithCurrencyCheck(tier);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    const clean = codeInput.trim().toUpperCase();
    if (clean.length < 4) {
      showToast('کد دعوت باید حداقل ۴ نویسه باشد.');
      return;
    }
    setJoiningServer(true);
    try {
      await onEnsureSession();
      const res = await joinCustomTableOnServer({
        code: clean,
        password: joinPasswordInput.trim() || undefined,
      });
      setJoinOpen(false);
      const tier = serverTableToTier(res.table, res.table.hostHandle === user.handle, user.isVip);
      launchTableWithCurrencyCheck(tier);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('رمز عبور')) {
        showToast(msg);
      } else if (msg.includes('یافت نشد')) {
        // Fallback for local invite demo codes (SH-XXXX)
        setJoinOpen(false);
        onJoinPrivateCode(clean, joinPasswordInput.trim() || undefined);
      } else {
        showToast(msg || 'خطا در اتصال به میز خصوصی');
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
    if (customAntiCheat && user.usdt < 1) {
      showToast('برای فعال‌سازی آنتی‌چیت میز حداقل ۱ توکر (TJOKER) موجودی لازم است.');
      return;
    }
    if (customCurrencyMode === 'COINS' && user.coins < customEntryCoins) {
      showToast(`موجودی سکه شما (${formatCoins(user.coins)}) برای ساخت این میز کافی نیست.`);
      return;
    }
    if (customCurrencyMode === 'USDT' && user.usdt < customEntryUsdt) {
      showToast(`موجودی توکر شما (${formatUsdt(user.usdt)}) برای ساخت این میز کافی نیست.`);
      return;
    }
    if (
      customCurrencyMode === 'EITHER' &&
      user.coins < customEntryCoins &&
      user.usdt < customEntryUsdt
    ) {
      showToast('برای ورود به میز، موجودی سکه یا توکر معادل لازم را ندارید.');
      return;
    }

    setCreatingTable(true);
    try {
      await onEnsureSession();
      const res = await createCustomTableOnServer({
        title: customTitle.trim() || (customIsPublic ? 'میز عمومی شلم' : 'میز خصوصی من'),
        mediaMode: customMediaMode,
        jokerMode: customJoker,
        targetScore: customTargetScore,
        currencyMode: customCurrencyMode,
        entryCoins: customEntryCoins,
        entryUsdt: customEntryUsdt,
        antiCheat: customAntiCheat,
        isPublic: customIsPublic,
        password: !customIsPublic && customPassword.trim() ? customPassword.trim() : undefined,
      });
      onApplyWalletResponse(res);
      const tier = serverTableToTier(res.table, true, user.isVip);
      setCreateOpen(false);
      setCreatedTableBanner(tier);
      if (customIsPublic) {
        setTableScope('PUBLIC');
        void loadPublicTables();
      }
      playUiTone('win', soundEnabled);
      showToast(
        `میز ${customIsPublic ? 'عمومی' : 'خصوصی'} با کد ${res.table.inviteCode} ساخته شد${
          customAntiCheat ? ' (۱ توکر کارمزد آنتی‌چیت ثبت شد)' : ''
        }.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'خطا در ساخت میز در سرور');
    } finally {
      setCreatingTable(false);
    }
  };

  return (
    <div className="stbl">
      {/* Header */}
      <header className="s-mzhdr" dir="ltr">
        <div className="s-mz-left">
          <button
            type="button"
            onClick={() => {
              playUiTone('click', soundEnabled);
              onBack();
            }}
            className="s-mz-btn back"
            aria-label="بازگشت به خانه"
          />
          <button
            type="button"
            onClick={() => {
              playUiTone('click', soundEnabled);
              onOpenSettings();
            }}
            className="s-mz-btn gear"
            aria-label="تنظیمات"
          />
        </div>

        <div className="s-mz-title" dir={dir}>
          <span>{s.tables.title}</span>
        </div>

        {!user.isGuest && (
          <div className="s-mz-wallet" dir={dir}>
            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                onOpenWallet();
              }}
              className="s-mz-chip coin"
              aria-label={s.nav.coinBalanceAria}
            >
              <b>{num(Math.round(user.coins).toLocaleString('en-US'))}</b>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                onOpenWallet();
              }}
              className="s-mz-chip usdt"
              aria-label={s.nav.usdtBalanceAria}
            >
              <b>{num(user.usdt.toFixed(2))} توکر</b>
            </button>
          </div>
        )}
      </header>

      <div className="s-rail">
        <div className="s-stage" dir="ltr">
          {/* Top Controls Layer (kept in flow above .s-list so nothing blocks clicks) */}
          <div className="s-controls">
            {/* Joker / Classic Toggle */}
            <div className="s-tog" role="tablist" aria-label={s.tables.gameTypeLabel}>
              <button
                type="button"
                role="tab"
                aria-selected={jokerOnly}
                onClick={() => {
                  playUiTone('click', soundEnabled);
                  setJokerOnly(true);
                }}
                className={`s-tog-side s-tog-pub ${jokerOnly ? 'on' : ''}`}
              >
                <span className="s-tog-t">{s.tables.jokerOnly}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!jokerOnly}
                onClick={() => {
                  playUiTone('click', soundEnabled);
                  setJokerOnly(false);
                }}
                className={`s-tog-side s-tog-priv ${!jokerOnly ? 'on' : ''}`}
              >
                <span className="s-tog-t">{s.tables.classic}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setCreateOpen(false);
                setJoinOpen(true);
              }}
              className="hl s-pill s-pill-key"
            >
              <span className="s-pill-t">{s.tables.joinByCode}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setJoinOpen(false);
                setCreateOpen(true);
              }}
              className="hl s-pill s-pill-lock"
            >
              <span className="s-pill-t">{s.tables.createTable}</span>
            </button>
          </div>

          {/* Created Server Table Invite Banner */}
          {createdTableBanner && (
            <div
              className="s-join space-y-2 p-3 rounded-2xl bg-[#07261f]/95 border border-[#2dd4bf]/60 text-right shadow-2xl"
              dir="rtl"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#7ef3cf] truncate">
                  {createdTableBanner.title}
                </span>
                <button
                  type="button"
                  onClick={() => setCreatedTableBanner(null)}
                  className="text-[#d9c79b] cursor-pointer"
                  aria-label="بستن"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 bg-[#041412] border border-[#d4af37]/40 rounded-xl px-3 py-1.5">
                <div>
                  <div className="text-[10px] text-[#a9c2dc]">کد ورود به میز (صادرشده از سرور):</div>
                  <div className="text-sm font-black font-mono text-[#f5d87d]" dir="ltr">
                    {createdTableBanner.inviteCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(createdTableBanner.inviteCode || '').catch(() => {});
                    setCopiedInvite(true);
                    playUiTone('click', soundEnabled);
                    setTimeout(() => setCopiedInvite(false), 1800);
                  }}
                  className="royal-btn-gold px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedInvite ? 'کپی شد' : 'کپی کد'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => launchTableWithCurrencyCheck(createdTableBanner)}
                className="w-full py-2 rounded-xl royal-btn-emerald text-xs font-extrabold text-white cursor-pointer"
              >
                ورود به میز ساخته‌شده
              </button>
            </div>
          )}

          {/* Official vs Player-Created Public Tables Switcher */}
          <div className="w-[84%] mx-auto grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#041812]/95 border border-[#d4af37]/35 mb-2" dir={dir}>
            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setTableScope('OFFICIAL');
              }}
              className={`py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tableScope === 'OFFICIAL'
                  ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/50'
                  : 'text-[#d9c79b]/80'
              }`}
            >
              <span>{s.tables.officialTablesTab}</span>
              <span className="text-[10px] opacity-80">({num(visibleTiers.length)})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setTableScope('PUBLIC');
                void loadPublicTables();
              }}
              className={`py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tableScope === 'PUBLIC'
                  ? 'bg-[#145340] text-[#7ef3cf] border border-[#2dd4bf]/55'
                  : 'text-[#d9c79b]/80'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-[#2dd4bf]" />
              <span>{s.tables.publicTablesTitle}</span>
              <span className="px-1.5 py-0.2 rounded-full bg-[#2dd4bf]/20 text-[#7ef3cf] text-[10px] font-black">
                {num(filteredPublicTables.length)}
              </span>
            </button>
          </div>

          <div className="s-list">
            {tableScope === 'OFFICIAL' && filteredPublicTables.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  playUiTone('click', soundEnabled);
                  setTableScope('PUBLIC');
                }}
                className="w-[84%] rounded-xl bg-[#072922]/95 border border-[#2dd4bf]/50 px-3 py-2 flex items-center justify-between gap-2 text-right cursor-pointer"
                dir={dir}
              >
                <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#7ef3cf]">
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {fmt(s.tables.activeTablesCount, { count: num(filteredPublicTables.length) })} — {s.tables.publicTablesTitle}
                  </span>
                </span>
                <span className="text-[10px] font-black text-[#f5d87d] shrink-0">
                  {s.tables.seatNow} ›
                </span>
              </button>
            )}

            {tableScope === 'OFFICIAL' ? (
              visibleTiers.map((tier, idx) => {
                const isUsdt = tier.currency === 'USDT';
                const live = roomSummary[tier.id];
                const feeNote = user.isVip ? s.tables.vipFeeBadge : s.tables.zeroFee;
                const playingNote =
                  live && live.playing > 0
                    ? ` · ${fmt(s.tables.playingNowCount, { count: num(live.playing) })}`
                    : '';
                return (
                  <div key={tier.id} className={`s-row ${getRowSpriteClass(tier, idx)}`}>
                    <span className="s-mode-tag" dir={dir}>
                      {jokerOnly ? s.tables.jokerOnly : s.tables.classic} · {s.tables.targetScore}{' '}
                      {num(tier.targetScore || 500)} {s.tables.pointsUnit} · {feeNote}
                      {playingNote}
                    </span>
                    <span className="s-tier" dir={dir}>
                      {s.tables.rowBadges[idx] || ROW_BADGES[idx] || tier.title}
                    </span>
                    <span className="s-tray s-t1" dir={dir}>
                      {s.tables.entryFee}:{' '}
                      {isUsdt
                        ? `${num(tier.entryFee.toFixed(2))} ${s.common.usdt}`
                        : `${num(Math.round(tier.entryFee).toLocaleString('en-US'))} ${s.common.coin}`}
                    </span>
                    <span className="s-tray s-t2" dir={dir}>
                      {s.tables.prizePool}:{' '}
                      {isUsdt
                        ? `${num(tier.prizePool.toFixed(2))} ${s.common.usdt}`
                        : `${num(Math.round(tier.prizePool).toLocaleString('en-US'))} ${s.common.coin}`}
                    </span>
                    <span className="s-people" dir={dir}>
                      {num(tier.playersOnline)}/{num(tier.maxPlayers)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRowSelect(tier)}
                      className="s-act"
                    >
                      <span>{user.isGuest ? s.common.login : s.tables.seatNow}</span>
                    </button>
                  </div>
                );
              })
            ) : (
              /* Public Player-Created Tables Tab */
              <div className="w-[84%] space-y-2 pt-1" dir={dir}>
                {filteredPublicTables.length === 0 ? (
                  <div className="rounded-2xl bg-[#072620]/95 border border-[#d4af37]/35 p-5 text-center space-y-2.5">
                    <div className="text-xs font-extrabold text-[#f5d87d]">
                      هنوز میز عمومی فعالی توسط بازیکنان ساخته نشده است.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playUiTone('click', soundEnabled);
                        setCustomIsPublic(true);
                        setCreateOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl royal-btn-emerald text-xs font-extrabold text-white cursor-pointer"
                    >
                      + ساخت اولین میز عمومی
                    </button>
                  </div>
                ) : (
                  filteredPublicTables.map((srv) => {
                    const tier = serverTableToTier(srv, srv.hostHandle === user.handle, user.isVip);
                    const isUsdt = srv.currencyMode === 'USDT';
                    const feeLabel =
                      srv.currencyMode === 'EITHER'
                        ? `${num(srv.entryCoins)} ${s.common.coin} / ${num(srv.entryUsdt.toFixed(2))} توکر`
                        : isUsdt
                        ? `${num(srv.entryUsdt.toFixed(2))} ${s.common.usdt}`
                        : `${num(srv.entryCoins)} ${s.common.coin}`;
                    const prizeLabel =
                      srv.currencyMode === 'USDT'
                        ? `${num((srv.entryUsdt * feeMul).toFixed(2))} ${s.common.usdt}`
                        : `${num(Math.round(srv.entryCoins * feeMul))} ${s.common.coin}`;
                    return (
                      <div
                        key={srv.id}
                        className="rounded-2xl bg-[#072620]/95 border border-[#d4af37]/45 p-3 flex items-center justify-between gap-2 shadow-lg"
                      >
                        <div className={`min-w-0 space-y-0.5 ${lang === 'en' ? 'text-left' : 'text-right'}`}>
                          <div className="text-xs font-black text-[#fff3cc] truncate flex items-center gap-1.5">
                            <Globe className="w-3 h-3 text-[#2dd4bf] shrink-0" />
                            <span className="truncate">{srv.title}</span>
                            {srv.antiCheat && (
                              <ShieldCheck className="w-3.5 h-3.5 text-[#2dd4bf] shrink-0" />
                            )}
                          </div>
                          <div className="text-[10px] text-[#a9c2dc]">
                            {srv.jokerMode ? s.tables.jokerOnly : s.tables.classic} · {s.tables.targetScore}{' '}
                            {num(srv.targetScore)} · {s.tables.hostLabel}{' '}
                            <span dir="ltr" className="font-mono text-[#7ef3cf]">{srv.hostHandle}</span>
                          </div>
                          <div className="text-[10px] text-[#f5d87d] font-bold">
                            {s.tables.entryFee}: {feeLabel} · {s.tables.prizePool}: {prizeLabel} (
                            {user.isVip ? s.tables.vipFeeBadge : s.tables.zeroFee}) ·{' '}
                            {num(srv.playersOnline ?? 0)}/{num(srv.maxPlayers ?? 4)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRowSelect(tier)}
                          className="shrink-0 px-3 py-2 rounded-xl royal-btn-emerald text-[11px] font-extrabold text-white cursor-pointer flex items-center gap-1"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>{s.tables.seatNow}</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Bottom Utility Bar: Practice */}
            <div className="w-[84%] flex items-center justify-center pt-1 pb-2" dir={dir}>
              <button
                type="button"
                onClick={() => {
                  playUiTone('click', soundEnabled);
                  onStartPractice();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-[#092b21]/90 border border-[#2dd4bf]/50 text-xs font-bold text-[#7ef3cf] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Bot className="w-4 h-4" />
                <span>{s.tables.practiceBtn}</span>
              </button>
            </div>
          </div>

          {toastMsg && (
            <div className="hnotice show" dir={dir}>
              {toastMsg}
            </div>
          )}
        </div>
      </div>

      {/* Join by Invite Code Modal */}
      {joinOpen && (
        <div className="hsheet open" onClick={() => setJoinOpen(false)} dir={dir}>
          <form
            onSubmit={handleJoinSubmit}
            className="hcard p-4 space-y-3 max-w-sm w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2">
              <h3 className="text-sm font-extrabold text-[#f5d87d]">{s.tables.joinByCode}</h3>
              <button
                type="button"
                onClick={() => setJoinOpen(false)}
                className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                aria-label={s.common.close}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="s-join-t">{s.tables.enterInviteCodePrompt}</div>
            <div className="s-join-in">
              <input
                type="text"
                autoFocus
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="SHLM-4020"
                className="s-join-inp"
              />
              <button type="submit" disabled={joiningServer} className="s-join-go">
                {joiningServer ? '...' : s.common.login}
              </button>
            </div>
            <input
              type="password"
              dir="ltr"
              value={joinPasswordInput}
              onChange={(e) => setJoinPasswordInput(e.target.value)}
              placeholder={s.tables.passwordOptionalPlaceholder}
              className="w-full bg-[#041412] border border-[#d4af37]/30 rounded-lg px-2.5 py-2 text-xs text-white text-center"
            />
          </form>
        </div>
      )}

      {/* Create Private Table Modal */}
      {createOpen && (
        <div className="hsheet open" onClick={() => setCreateOpen(false)} dir={dir}>
          <div
            className={`hcard p-4 space-y-2.5 max-w-sm w-full max-h-[82vh] overflow-y-auto ${lang === 'en' ? 'text-left' : 'text-right'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2">
              <h3 className="text-sm font-black text-[#f5d87d]">{s.tables.createCustomTitle}</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
                aria-label={s.common.close}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#041412] border border-[#d4af37]/30">
              <button
                type="button"
                onClick={() => setCustomIsPublic(true)}
                className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  customIsPublic ? 'bg-[#145340] text-[#7ef3cf] border border-[#2dd4bf]/50' : 'text-[#a9c2dc]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>میز عمومی</span>
              </button>
              <button
                type="button"
                onClick={() => setCustomIsPublic(false)}
                className={`py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  !customIsPublic ? 'bg-[#3b2d12] text-[#f5d87d] border border-[#d4af37]/50' : 'text-[#a9c2dc]'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>میز خصوصی</span>
              </button>
            </div>

            <div>
              <label className="text-[10px] text-[#a9c2dc] block mb-1">نام میز</label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="نام میز..."
                className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="text-[10px] text-[#a9c2dc] block mb-1">نوع بازی</label>
                <select
                  value={customJoker ? 'joker' : 'classic'}
                  onChange={(e) => {
                    const nextJoker = e.target.value === 'joker';
                    setCustomJoker(nextJoker);
                    setCustomTargetScore((prev) =>
                      nextJoker ? Math.max(prev, 700) : Math.min(prev, 700)
                    );
                  }}
                  className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  <option value="joker">با جوکر (۲۰۰ امتیازی)</option>
                  <option value="classic">بدون جوکر (۱۶۵ امتیازی)</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] text-[#a9c2dc] block mb-1">امتیاز شرط پیروزی</label>
                <select
                  value={customTargetScore}
                  onChange={(e) => setCustomTargetScore(Number(e.target.value))}
                  className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2 py-1.5 text-xs text-amber-200"
                >
                  {customJoker ? (
                    <>
                      <option value={400}>۴۰۰ امتیاز</option>
                      <option value={650}>۶۵۰ امتیاز</option>
                      <option value={700}>۷۰۰ امتیاز</option>
                      <option value={900}>۹۰۰ امتیاز</option>
                      <option value={1100}>۱۱۰۰ امتیاز</option>
                      <option value={1200}>۱۲۰۰ امتیاز</option>
                    </>
                  ) : (
                    <>
                      <option value={300}>۳۰۰ امتیاز</option>
                      <option value={500}>۵۰۰ امتیاز</option>
                      <option value={700}>۷۰۰ امتیاز</option>
                      <option value={900}>۹۰۰ امتیاز</option>
                      <option value={1000}>۱۰۰۰ امتیاز</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-[#a9c2dc] block mb-1">دوربین و میکروفون میز</label>
              <select
                value={customMediaMode}
                onChange={(e) => setCustomMediaMode(e.target.value as MediaRuleMode)}
                className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2 py-1.5 text-xs text-white"
              >
                <option value="REQUIRED">{MEDIA_LABELS.REQUIRED}</option>
                <option value="OPTIONAL">{MEDIA_LABELS.OPTIONAL}</option>
                <option value="OFF">{MEDIA_LABELS.OFF}</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] text-[#a9c2dc] block mb-1">نوع ورودی میز</label>
              <select
                value={customCurrencyMode}
                onChange={(e) => setCustomCurrencyMode(e.target.value as TableCurrencyMode)}
                className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2 py-1.5 text-xs text-white"
              >
                <option value="EITHER">اختیاری (سکه یا معادل توکر)</option>
                <option value="COINS">فقط سکه (کارمزد ۱۰٪ / ۱٪ VIP)</option>
                <option value="USDT">فقط توکر (TJOKER · کارمزد ۱۰٪ / ۱٪ VIP)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {(customCurrencyMode === 'COINS' || customCurrencyMode === 'EITHER') && (
                <div className={customCurrencyMode === 'COINS' ? 'col-span-2' : ''}>
                  <label className="text-[10px] text-[#a9c2dc] block mb-1">مقدار ورودی سکه</label>
                  <input
                    type="number"
                    min={1}
                    step={5}
                    dir="ltr"
                    value={customEntryCoins}
                    onChange={(e) => setCustomEntryCoins(Math.max(1, Number(e.target.value) || 0))}
                    className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2.5 py-1.5 text-xs text-amber-200 font-mono"
                  />
                </div>
              )}

              {(customCurrencyMode === 'USDT' || customCurrencyMode === 'EITHER') && (
                <div className={customCurrencyMode === 'USDT' ? 'col-span-2' : ''}>
                  <label className="text-[10px] text-[#a9c2dc] block mb-1">
                    {customCurrencyMode === 'EITHER' ? 'یا معادل توکر (TJOKER)' : 'مقدار ورودی توکر (TJOKER)'}
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    dir="ltr"
                    value={customEntryUsdt}
                    onChange={(e) => setCustomEntryUsdt(Math.max(0.5, Number(e.target.value) || 0))}
                    className="w-full bg-[#041412] border border-[#2dd4bf]/45 rounded-lg px-2.5 py-1.5 text-xs text-[#7ef3cf] font-mono"
                  />
                </div>
              )}
            </div>

            {!customIsPublic && (
              <div>
                <label className="text-[10px] text-[#a9c2dc] flex items-center gap-1 mb-1">
                  <Lock className="w-3 h-3 text-[#f5d87d]" />
                  <span>رمز عبور اتاق خصوصی (اختیاری)</span>
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={customPassword}
                  onChange={(e) => setCustomPassword(e.target.value)}
                  placeholder="مثلاً 1234 (خالی = بدون رمز)"
                  className="w-full bg-[#041412] border border-[#d4af37]/35 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                />
              </div>
            )}

            <div className="rounded-xl bg-[#041812] border border-[#2dd4bf]/40 p-2 space-y-1">
              <label className="text-[11px] font-bold text-[#7ef3cf] flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={customAntiCheat}
                  onChange={(e) => setCustomAntiCheat(e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <ShieldCheck className="w-3.5 h-3.5 text-[#2dd4bf] shrink-0" />
                <span>فعال‌سازی آنتی‌چیت میز (+۱ توکر کارمزد)</span>
              </label>
              <p className="text-[10px] text-[#a9c2dc] leading-relaxed">
                فیلم بازی ذخیره و گزارش تقلب فعال می‌شود؛ در صورت تقلب، متخلف بن و ۲۵٪ پات برای پشتیبانی کسر و ۷۵٪ بین دو بازیکن غیرمتقلب تقسیم می‌گردد.
              </p>
            </div>

            <button
              type="button"
              disabled={creatingTable}
              onClick={handleCreatePrivateTable}
              className="w-full py-2.5 royal-btn-emerald rounded-xl text-xs font-bold text-white mt-1 cursor-pointer disabled:opacity-50"
            >
              {creatingTable ? 'در حال ثبت در سرور...' : 'ایجاد میز و دریافت کد ورود سرور'}
            </button>
          </div>
        </div>
      )}

      {/* Entry Currency Choice Modal for EITHER tables */}
      {pendingCurrencyTier && (
        <div className="hsheet open" onClick={() => setPendingCurrencyTier(null)} dir="rtl">
          <div className="hcard p-4 space-y-3 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2">
              <h3 className="text-sm font-extrabold text-[#f5d87d]">انتخاب روش ورود به میز</h3>
              <button
                type="button"
                onClick={() => setPendingCurrencyTier(null)}
                className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-[#d9c79b]">
              میز «{pendingCurrencyTier.title}» هر دو ارز سکه و توکر را می‌پذیرد. مایلید با کدام وارد شوید؟
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const fee = pendingCurrencyTier.equivalentCoins ?? pendingCurrencyTier.entryFee;
                  if (user.coins < fee) {
                    showToast(`موجودی سکه کافی نیست (نیاز: ${formatCoins(fee)}).`);
                    return;
                  }
                  const chosen: TableTier = {
                    ...pendingCurrencyTier,
                    currency: 'COINS',
                    entryFee: fee,
                    prizePool: Math.round(fee * feeMul),
                  };
                  setPendingCurrencyTier(null);
                  onSelectTable(chosen);
                }}
                className="py-2.5 px-3 rounded-xl royal-btn-gold text-xs font-extrabold flex flex-col items-center gap-0.5 cursor-pointer"
              >
                <span className="flex items-center gap-1">
                  <Coins className="w-3.5 h-3.5" />
                  ورود با سکه
                </span>
                <span className="text-[11px]">
                  {formatCoins(pendingCurrencyTier.equivalentCoins ?? pendingCurrencyTier.entryFee)} سکه
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const fee = pendingCurrencyTier.equivalentUsdt ?? 1;
                  if (user.usdt < fee) {
                    showToast(`موجودی توکر کافی نیست (نیاز: ${formatUsdt(fee)} توکر).`);
                    return;
                  }
                  const chosen: TableTier = {
                    ...pendingCurrencyTier,
                    currency: 'USDT',
                    entryFee: fee,
                    prizePool: Number((fee * feeMul).toFixed(2)),
                  };
                  setPendingCurrencyTier(null);
                  onSelectTable(chosen);
                }}
                className="py-2.5 px-3 rounded-xl royal-btn-emerald text-xs font-extrabold text-white flex flex-col items-center gap-0.5 cursor-pointer"
              >
                <span>ورود با توکر (TJOKER)</span>
                <span className="text-[11px]">
                  {formatUsdt(pendingCurrencyTier.equivalentUsdt ?? 1)} توکر
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
