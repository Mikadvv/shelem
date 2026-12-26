import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Flag,
  Gift,
  KeyRound,
  Loader2,
  LogOut,
  PlayCircle,
  QrCode,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Volume2,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AD_REWARD_COINS,
  COINS_PER_USDT,
  DAILY_STREAK_TABLE,
  DEFAULT_TOMAN_PER_USDT,
  getDailyRewardForDay,
  REFERRAL_BONUS_COINS,
  REFERRAL_INSTALL_COINS,
  REFERRAL_LOYAL_FRIEND_BONUS_COINS,
  REFERRAL_LOYAL_FRIEND_TARGET,
  REFERRAL_VERIFIED_REMAINING_COINS,
  SPIN_PRIZES,
  VIP_SKINS,
} from '../data/mockData';
import {
  AppLanguage,
  CameraQuality,
  SpinPrize,
  TableThemeId,
  UserProfile,
  VipSkinId,
} from '../types/shelem';
import { LiveSpectateSnapshot, submitCheatReportOnServer } from '../utils/apiClient';
import { formatCoins, formatUsdt, playUiTone, toFa } from '../utils/formatters';
import { useI18n } from '../i18n/I18nContext';
import { SUIT_NAMES_FA, SUIT_SYMBOLS } from '../utils/shelemEngine';
import { QrCodeBox } from './QrCodeBox';
import { CARD_BACK_OPTIONS, CardBackId, PlayingCardView, ResilientImg } from './ShelemAssets';

const FIAT_COIN_PACKAGES = [
  { id: 'fiat_1', coins: 500, priceToman: 150000, label: 'بسته برنزی', bonus: '' },
  { id: 'fiat_2', coins: 1000, priceToman: 300000, label: 'بسته نقره‌ای (۱ دلار)', bonus: '' },
  { id: 'fiat_3', coins: 2500, priceToman: 720000, label: 'بسته طلایی', bonus: '+۴٪ تخفیف' },
  { id: 'fiat_4', coins: 5000, priceToman: 1380000, label: 'بسته شاهانه VIP', bonus: '+۸٪ تخفیف' },
];

const AD_UNAVAILABLE_MSG =
  'تبلیغی فعلاً برای دیدن وجود ندارد. لطفاً بعداً امتحان کنید یا از مارکت سکه بخرید.';

const TRC20_WALLET_OFFICIAL = 'TLsV52sRKhNpQv8bQ7d4Z1mK92wE8pXjAa';

/* -------------------- WALLET MODAL -------------------- */
export function WalletModal({
  open,
  initialTab = 'exchange',
  user,
  walletAddress,
  soundEnabled,
  onClose,
  onBuyCoinsWithUsdt,
  onConvertCoinsToUsdt,
  onTransferAsset,
  onVerifyCryptoDeposit,
  onFiatCheckout,
}: {
  open: boolean;
  initialTab?: 'exchange' | 'transfer' | 'deposit' | 'fiat';
  user: UserProfile;
  walletAddress?: string;
  soundEnabled: boolean;
  onClose: () => void;
  onBuyCoinsWithUsdt: (usdtAmount: number) => Promise<void>;
  onConvertCoinsToUsdt: (coinsAmount: number) => Promise<void>;
  onTransferAsset: (target: string, amount: number, asset: 'COINS' | 'USDT') => Promise<void>;
  onVerifyCryptoDeposit: (txHash: string, amountUsdt: number) => Promise<void>;
  onFiatCheckout: (pack: { id: string; coins: number; priceToman: number; label: string }) => Promise<string>;
}) {
  const [tab, setTab] = useState<'fiat' | 'deposit' | 'exchange' | 'transfer'>(
    initialTab === 'deposit'
      ? 'deposit'
      : initialTab === 'transfer'
      ? 'transfer'
      : initialTab === 'fiat'
      ? 'fiat'
      : 'exchange'
  );
  const [usdtToSpend, setUsdtToSpend] = useState(1);
  const [coinsToSell, setCoinsToSell] = useState(1000);
  const [targetHandle, setTargetHandle] = useState('');
  const [transferAsset, setTransferAsset] = useState<'COINS' | 'USDT'>('COINS');
  const [transferAmount, setTransferAmount] = useState(100);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [copiedMyWallet, setCopiedMyWallet] = useState(false);
  const [showMyWalletQr, setShowMyWalletQr] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Crypto TRC20 Deposit State
  const [cryptoUsdtAmount, setCryptoUsdtAmount] = useState(5);
  const [txHashInput, setTxHashInput] = useState('');
  const [verifyingTx, setVerifyingTx] = useState(false);

  // Fiat Shetab Gateway State
  const [selectedFiatPack, setSelectedFiatPack] = useState<(typeof FIAT_COIN_PACKAGES)[0] | null>(null);
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [cardNumber, setCardNumber] = useState('6037-9918-4402-1290');
  const [cvv2, setCvv2] = useState('472');
  const [expMonth, setExpMonth] = useState('08');
  const [expYear, setExpYear] = useState('06');
  const [otpCode, setOtpCode] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [payingGateway, setPayingGateway] = useState(false);

  if (!open) return null;

  const rateCoinsPerUsdt = COINS_PER_USDT;

  const handleCopyTrc = () => {
    navigator.clipboard?.writeText(TRC20_WALLET_OFFICIAL).catch(() => {});
    playUiTone('click', soundEnabled);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 2000);
  };

  const handleVerifyCryptoTx = async () => {
    const cleanHash = txHashInput.trim();
    setErrorMsg(null);
    if (cleanHash.length < 12) {
      setErrorMsg('هش تراکنش ترون نامعتبر است. حداقل ۱۲ کاراکتر وارد کنید.');
      return;
    }
    setVerifyingTx(true);
    setFeedback('در حال استعلام و ثبت در دفتر کل سرور...');
    try {
      await onVerifyCryptoDeposit(cleanHash, cryptoUsdtAmount);
      playUiTone('win', soundEnabled);
      setFeedback(`تراکنش تایید شد! ${formatUsdt(cryptoUsdtAmount)} توکر در دفتر کل سرور به کیف پول شما واریز شد.`);
      setTxHashInput('');
    } catch (err) {
      setFeedback(null);
      setErrorMsg(err instanceof Error ? err.message : 'خطا در تایید تراکنش');
    } finally {
      setVerifyingTx(false);
    }
  };

  const handleRequestOtp = () => {
    playUiTone('click', soundEnabled);
    setOtpCode('7492');
    setOtpCountdown(120);
    setErrorMsg(null);
    setFeedback('رمز پویا (۷۴۹۲) از طریق پیامک برای شماره شما ارسال شد.');
  };

  const handlePayGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFiatPack) return;
    setErrorMsg(null);
    setPayingGateway(true);
    try {
      const refId = await onFiatCheckout(selectedFiatPack);
      setGatewayOpen(false);
      playUiTone('win', soundEnabled);
      setFeedback(
        `پرداخت موفق (کد پیگیری ${refId})! ${formatCoins(selectedFiatPack.coins)} سکه در دفتر کل سرور شارژ شد.`
      );
      setSelectedFiatPack(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در تایید پرداخت');
    } finally {
      setPayingGateway(false);
    }
  };

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard max-h-[88dvh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-base font-extrabold text-[#f5d87d]">کیف پول رویال و درگاه پرداخت</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3.5">
          {/* Balance Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="royal-emerald-panel rounded-xl p-3">
              <div className="text-[11px] text-[#d9c79b]/75">موجودی سکه</div>
              <div className="text-sm font-extrabold text-[#f5d87d] mt-1 tabular-nums flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" />
                {formatCoins(user.coins)}
              </div>
            </div>
            <div className="royal-emerald-panel rounded-xl p-3">
              <div className="text-[11px] text-[#d9c79b]/75">موجودی توکر</div>
              <div className="text-sm font-extrabold text-[#2dd4bf] mt-1 tabular-nums">
                {formatUsdt(user.usdt)} توکر
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#041812] border border-[#d4af37]/25">
            {[
              { id: 'fiat' as const, label: 'خرید شتاب' },
              { id: 'deposit' as const, label: 'واریز توکر' },
              { id: 'exchange' as const, label: 'تبدیل' },
              { id: 'transfer' as const, label: 'انتقال' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setErrorMsg(null);
                  setTab(item.id);
                }}
                className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer text-center ${
                  tab === item.id
                    ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/40 shadow-sm'
                    : 'text-[#d9c79b]/75 hover:text-[#f5eedc]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {walletAddress && (
            <div className="rounded-xl bg-[#041812] border border-[#d4af37]/25 px-3 py-2 space-y-2 text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#d9c79b]/80 shrink-0">آدرس کیف پول شما:</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-[#2dd4bf] truncate dir-ltr">{walletAddress}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(walletAddress).catch(() => {});
                      setCopiedMyWallet(true);
                      playUiTone('click', soundEnabled);
                      setTimeout(() => setCopiedMyWallet(false), 1600);
                    }}
                    className="p-1 rounded-md bg-[#0b2e26] border border-[#d4af37]/30 text-[#f5d87d] cursor-pointer shrink-0"
                    title="کپی آدرس کیف پول"
                    aria-label="کپی آدرس کیف پول"
                  >
                    {copiedMyWallet ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playUiTone('click', soundEnabled);
                      setShowMyWalletQr((v) => !v);
                    }}
                    className={`p-1 rounded-md border cursor-pointer shrink-0 ${
                      showMyWalletQr
                        ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                        : 'bg-[#0b2e26] border-[#d4af37]/30 text-[#f5d87d]'
                    }`}
                    title="نمایش کد QR کیف پول"
                    aria-label="نمایش کد QR کیف پول"
                  >
                    <QrCode className="w-3 h-3" />
                  </button>
                </div>
              </div>
              {showMyWalletQr && (
                <div className="flex flex-col items-center justify-center pt-1 pb-1.5 border-t border-white/10">
                  <QrCodeBox
                    value={walletAddress}
                    size={136}
                    label="اسکن برای انتقال سریع داخل برنامه (بدون کارمزد)"
                  />
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-950/80 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {feedback && (
            <div className="rounded-xl bg-emerald-950/80 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200">
              {feedback}
            </div>
          )}

          {/* TAB 1: FIAT SHETAB PACKAGES */}
          {tab === 'fiat' && (
            <div className="space-y-2.5">
              <div className="text-[11px] text-[#d9c79b] flex items-center justify-between">
                <span>بسته‌های سکه با کارت شتاب بانکی (درگاه زرین‌پال / شاپرک):</span>
                <span className="text-[#2dd4bf] font-bold">تسویه آنی</span>
              </div>
              <div className="space-y-2">
                {FIAT_COIN_PACKAGES.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="rounded-xl border border-[#d4af37]/30 bg-[#07211b] p-3 flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white">{pkg.label}</span>
                        {pkg.bonus && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#d4af37]/25 text-[#f5d87d] border border-[#d4af37]/40">
                            {pkg.bonus}
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-black text-[#f5d87d] mt-0.5 flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5" />
                        {formatCoins(pkg.coins)} سکه
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFiatPack(pkg);
                        setGatewayOpen(true);
                      }}
                      className="px-3.5 py-2 rounded-xl royal-btn-gold text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{toFa(pkg.priceToman.toLocaleString())} تومان</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: CRYPTO TRC-20 DEPOSIT WITH REAL QR & TXID VERIFICATION */}
          {tab === 'deposit' && (
            <div className="rounded-xl border border-[#d4af37]/25 bg-[#07211b] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-[#d9c79b]">
                  آدرس واریز رسمی شبکه <b className="text-[#2dd4bf]">TRON (TRC-20)</b>
                </span>
                <span className="text-[10px] text-amber-300 font-bold">کارمزد ۱ توکر</span>
              </div>

              {/* Offline Local QR Code Container (zero external API leak) */}
              <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-black/40 border border-[#d4af37]/20">
                <QrCodeBox
                  value={`tron:${TRC20_WALLET_OFFICIAL}`}
                  size={136}
                />
                <div className="text-[10px] text-[#a9c2dc] mt-2 text-center font-mono select-all break-all px-2">
                  {TRC20_WALLET_OFFICIAL}
                </div>
              </div>

              {/* Copy Address Button */}
              <button
                type="button"
                onClick={handleCopyTrc}
                className="w-full py-2 rounded-xl bg-[#0c352a] border border-[#d4af37]/40 text-xs text-[#f5d87d] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedAddr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedAddr ? 'آدرس کپی شد!' : 'کپی آدرس کیف پول TRC-20'}
              </button>

              {/* TXID Verification Form */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="text-[11px] font-bold text-[#f5eedc]">ثبت شناسه تراکنش (TXID):</div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[#d9c79b] block mb-1">مبلغ واریزی (توکر):</label>
                    <input
                      type="number"
                      min={1}
                      value={cryptoUsdtAmount}
                      onChange={(e) => setCryptoUsdtAmount(Number(e.target.value))}
                      className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-1.5 text-xs text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#d9c79b] block mb-1">سکه معادل:</label>
                    <div className="w-full rounded-xl bg-[#041812]/50 border border-white/10 px-3 py-1.5 text-xs text-[#f5d87d] tabular-nums">
                      {formatCoins(cryptoUsdtAmount * rateCoinsPerUsdt)}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] text-[#d9c79b] block mb-1">هش تراکنش ترون‌اسکن (TXID):</label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="مثال: 9f8e4b2a1c0d..."
                    value={txHashInput}
                    onChange={(e) => setTxHashInput(e.target.value)}
                    className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-[11px] text-white font-mono placeholder-white/30"
                  />
                </div>

                <button
                  type="button"
                  disabled={verifyingTx}
                  onClick={handleVerifyCryptoTx}
                  className="w-full royal-btn-emerald py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {verifyingTx ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>در حال استعلام بلاک‌چین...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>استعلام و تایید واریز</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: EXCHANGE USDT <-> COINS */}
          {tab === 'exchange' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#d4af37]/25 bg-[#07211b] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#f5eedc]">خرید سکه با توکر</span>
                  <span className="text-[#d9c79b]/75 tabular-nums">
                    ۱توکر = {formatCoins(rateCoinsPerUsdt)} سکه ({toFa(DEFAULT_TOMAN_PER_USDT.toLocaleString())} ت)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 5, 10].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setUsdtToSpend(amt)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold border cursor-pointer tabular-nums ${
                        usdtToSpend === amt
                          ? 'border-[#f5d87d] bg-[#d4af37]/20 text-[#f5d87d]'
                          : 'border-white/10 bg-black/20 text-[#d9c79b]'
                      }`}
                    >
                      {toFa(amt)} توکر
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setErrorMsg(null);
                    if (user.usdt < usdtToSpend) {
                      setErrorMsg('موجودی توکر کافی نیست.');
                      return;
                    }
                    setSubmitting(true);
                    try {
                      await onBuyCoinsWithUsdt(usdtToSpend);
                      playUiTone('coin', soundEnabled);
                      setFeedback(`${formatCoins(usdtToSpend * rateCoinsPerUsdt)} سکه در دفتر کل سرور اضافه شد.`);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'خطا در تبدیل');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="w-full royal-btn-emerald py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  دریافت {formatCoins(usdtToSpend * rateCoinsPerUsdt)} سکه
                </button>
              </div>

              <div className="rounded-xl border border-[#d4af37]/25 bg-[#07211b] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#f5eedc]">تبدیل سکه به توکر</span>
                  <span className="text-[#2dd4bf]">تسویه فوری</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {[500, 1000, 2500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCoinsToSell(amt)}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer tabular-nums ${
                        coinsToSell === amt
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#2dd4bf]'
                          : 'border-white/10 bg-black/20 text-[#d9c79b]'
                      }`}
                    >
                      {formatCoins(amt)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setErrorMsg(null);
                    if (user.coins < coinsToSell) {
                      setErrorMsg('موجودی سکه کافی نیست.');
                      return;
                    }
                    setSubmitting(true);
                    try {
                      await onConvertCoinsToUsdt(coinsToSell);
                      playUiTone('coin', soundEnabled);
                      setFeedback(`${formatUsdt(coinsToSell / rateCoinsPerUsdt)} توکر در دفتر کل سرور واریز شد.`);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'خطا در تبدیل');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="w-full royal-btn-gold py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  تبدیل به {formatUsdt(coinsToSell / rateCoinsPerUsdt)} توکر
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: P2P CRYPTO-STYLE ASSET TRANSFER */}
          {tab === 'transfer' && (
            <div className="rounded-xl border border-[#d4af37]/25 bg-[#07211b] p-3.5 space-y-3">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#041812] border border-[#d4af37]/20">
                {(['COINS', 'USDT'] as const).map((assetOpt) => (
                  <button
                    key={assetOpt}
                    type="button"
                    onClick={() => {
                      setTransferAsset(assetOpt);
                      setTransferAmount(assetOpt === 'COINS' ? 100 : 1);
                    }}
                    className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      transferAsset === assetOpt
                        ? 'bg-[#145340] text-[#f5d87d]'
                        : 'text-[#d9c79b]/70 hover:text-white'
                    }`}
                  >
                    {assetOpt === 'COINS' ? 'انتقال سکه (SHLM)' : 'انتقال توکر (TJOKER)'}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-[11px] text-[#d9c79b] mb-1">آیدی یا آدرس کیف پول مقصد (SHLM...)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={targetHandle}
                  onChange={(e) => setTargetHandle(e.target.value)}
                  placeholder="@username یا SHLM..."
                  className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#d9c79b] mb-1">
                  مبلغ ({transferAsset === 'COINS' ? 'سکه' : 'توکر'})
                </label>
                <input
                  type="number"
                  min={transferAsset === 'COINS' ? 10 : 0.5}
                  step={transferAsset === 'COINS' ? 50 : 1}
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white tabular-nums"
                />
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setErrorMsg(null);
                  if (!targetHandle.trim() || transferAmount <= 0) {
                    setErrorMsg('آیدی/آدرس مقصد و مبلغ معتبر وارد کنید.');
                    return;
                  }
                  if (transferAsset === 'COINS' && user.coins < transferAmount) {
                    setErrorMsg('موجودی سکه کافی نیست.');
                    return;
                  }
                  if (transferAsset === 'USDT' && user.usdt < transferAmount) {
                    setErrorMsg('موجودی توکر کافی نیست.');
                    return;
                  }
                  setSubmitting(true);
                  try {
                    await onTransferAsset(targetHandle.trim(), transferAmount, transferAsset);
                    playUiTone('coin', soundEnabled);
                    setFeedback(
                      `${
                        transferAsset === 'COINS'
                          ? `${formatCoins(transferAmount)} سکه`
                          : `${formatUsdt(transferAmount)} توکر`
                      } به ${targetHandle.trim()} منتقل و در دفتر کل سرور ثبت شد.`
                    );
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'خطا در انتقال دارایی');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="w-full royal-btn-gold py-2.5 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'در حال ثبت در دفتر کل...' : 'انتقال آنی روی دفتر کل سرور'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* SHETAB / ZARINPAL REALISTIC BANKING GATEWAY MODAL */}
      {gatewayOpen && selectedFiatPack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={() => setGatewayOpen(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#0a1815] border-2 border-[#d4af37]/60 p-4 shadow-2xl space-y-3.5 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Gateway Brand Header */}
            <div className="flex items-center justify-between border-b border-[#d4af37]/30 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 font-black text-xs">
                  زرین
                </div>
                <div>
                  <div className="text-xs font-black text-white">درگاه پرداخت امن شاپرک</div>
                  <div className="text-[10px] text-[#a9c2dc]">پذیرنده: توکر رویال</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGatewayOpen(false)}
                className="text-[#d9c79b] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Order Details */}
            <div className="rounded-xl bg-[#041812] border border-white/10 p-2.5 space-y-1 text-xs">
              <div className="flex justify-between text-[#d9c79b]">
                <span>بسته انتخابی:</span>
                <b className="text-white">{selectedFiatPack.label} ({formatCoins(selectedFiatPack.coins)} سکه)</b>
              </div>
              <div className="flex justify-between text-[#f5d87d] font-bold">
                <span>مبلغ قابل پرداخت:</span>
                <span className="tabular-nums font-mono text-sm">
                  {selectedFiatPack.priceToman.toLocaleString('fa-IR')} تومان
                </span>
              </div>
            </div>

            {/* Bank Card Form */}
            <form onSubmit={handlePayGateway} className="space-y-2.5 text-xs">
              <div>
                <label className="text-[11px] text-[#d9c79b] block mb-1">شماره کارت بانکی (۱۶ رقمی):</label>
                <input
                  type="text"
                  dir="ltr"
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/40 px-3 py-2 text-xs font-mono text-center text-[#f5d87d] tracking-widest"
                  placeholder="xxxx-xxxx-xxxx-xxxx"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-[#d9c79b] block mb-1">کد CVV2:</label>
                  <input
                    type="password"
                    maxLength={4}
                    dir="ltr"
                    value={cvv2}
                    onChange={(e) => setCvv2(e.target.value)}
                    className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/40 px-3 py-1.5 text-xs font-mono text-center text-white tracking-widest"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#d9c79b] block mb-1">انقضا (ماه / سال):</label>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      maxLength={2}
                      placeholder="ماه"
                      value={expMonth}
                      onChange={(e) => setExpMonth(e.target.value)}
                      className="w-1/2 rounded-xl bg-[#041812] border border-[#d4af37]/40 px-2 py-1.5 text-xs font-mono text-center text-white"
                      required
                    />
                    <span className="text-white/40">/</span>
                    <input
                      type="text"
                      maxLength={2}
                      placeholder="سال"
                      value={expYear}
                      onChange={(e) => setExpYear(e.target.value)}
                      className="w-1/2 rounded-xl bg-[#041812] border border-[#d4af37]/40 px-2 py-1.5 text-xs font-mono text-center text-white"
                      required
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-[#d9c79b] block mb-1">رمز اینترنتی (پویا):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="password"
                    maxLength={6}
                    dir="ltr"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="رمز دریافتی پیامک"
                    className="flex-1 rounded-xl bg-[#041812] border border-[#d4af37]/40 px-3 py-2 text-xs font-mono text-center text-white"
                    required
                  />
                  <button
                    type="button"
                    onClick={handleRequestOtp}
                    className="px-2.5 py-2 rounded-xl bg-amber-500/20 border border-amber-400/40 text-[11px] font-bold text-[#f5d87d] whitespace-nowrap cursor-pointer hover:bg-amber-500/30"
                  >
                    {otpCountdown > 0 ? `ارسال مجدد (${toFa(otpCountdown)})` : 'درخواست رمز پویا'}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="submit"
                  disabled={payingGateway}
                  className="flex-1 royal-btn-gold py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {payingGateway ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>اتصال به شاپرک...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>پرداخت و شارژ فوری</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setGatewayOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 text-xs font-bold text-[#d9c79b] cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------- LUCKY WHEEL MODAL -------------------- */
export function LuckyWheelModal({
  open,
  canSpin,
  soundEnabled,
  onClose,
  onClaimPrize,
  onSelectTrialSkin,
  onWatchAdForRespin,
  onGoToMarket,
}: {
  open: boolean;
  canSpin: boolean;
  soundEnabled: boolean;
  onClose: () => void;
  onClaimPrize: (prize: SpinPrize, viaAd: boolean, originRect?: DOMRect) => void;
  onSelectTrialSkin?: (skinId: VipSkinId) => void;
  onWatchAdForRespin?: () => Promise<boolean>;
  onGoToMarket?: () => void;
}) {
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [wonPrize, setWonPrize] = useState<SpinPrize | null>(null);
  const [adUnlocked, setAdUnlocked] = useState(false);
  const [checkingAd, setCheckingAd] = useState(false);
  const [adNotice, setAdNotice] = useState<string | null>(null);
  const [skinPickPending, setSkinPickPending] = useState(false);
  const wheelRef = React.useRef<HTMLDivElement | null>(null);

  if (!open) return null;

  const canSpinNow = canSpin || adUnlocked;
  const pickableSkins = VIP_SKINS.filter((s) => s.id !== 'none');

  const spin = () => {
    if (spinning || !canSpinNow || skinPickPending) return;
    const usedAd = !canSpin && adUnlocked;
    setWonPrize(null);
    setAdNotice(null);
    setSpinning(true);
    playUiTone('click', soundEnabled);

    const prizeIdx = Math.floor(Math.random() * SPIN_PRIZES.length);
    const sliceDeg = 360 / SPIN_PRIZES.length;
    const targetAngle = 360 * 5 + (360 - prizeIdx * sliceDeg - sliceDeg / 2);
    setRotation((prev) => prev - (prev % 360) + targetAngle);

    setTimeout(() => {
      setSpinning(false);
      const prize = SPIN_PRIZES[prizeIdx];
      setWonPrize(prize);
      if (usedAd) setAdUnlocked(false);
      playUiTone('win', soundEnabled);
      const rect = wheelRef.current?.getBoundingClientRect();
      if (prize.type === 'SKIN_7D') {
        setSkinPickPending(true);
      }
      onClaimPrize(prize, usedAd, rect);
    }, 3200);
  };

  const handleWatchAdRespin = async () => {
    if (checkingAd || spinning) return;
    setAdNotice(null);
    setCheckingAd(true);
    try {
      const ok = onWatchAdForRespin ? await onWatchAdForRespin() : false;
      if (ok) {
        playUiTone('coin', soundEnabled);
        setAdUnlocked(true);
        setWonPrize(null);
        setAdNotice('تبلیغ دیده شد! یک بار دیگر می‌توانید گردونه را بچرخانید.');
      } else {
        setAdNotice(AD_UNAVAILABLE_MSG);
      }
    } catch {
      setAdNotice(AD_UNAVAILABLE_MSG);
    } finally {
      setCheckingAd(false);
    }
  };

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-base font-extrabold text-[#f5d87d]">گردونه شانس روزانه</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-3.5">
          <div className="relative w-56 h-56" ref={wheelRef}>
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[10px] border-r-[10px] border-t-[18px] border-l-transparent border-r-transparent border-t-[#f5d87d] drop-shadow" />
            <div
              className="w-full h-full rounded-full border-4 border-[#f5d87d] shadow-[0_0_26px_rgba(212,175,55,0.35)] overflow-hidden relative transition-transform duration-[3200ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{
                transform: `rotate(${rotation}deg)`,
                background: `conic-gradient(${SPIN_PRIZES.map(
                  (p, i) =>
                    `${p.color} ${(i * 100) / SPIN_PRIZES.length}% ${((i + 1) * 100) / SPIN_PRIZES.length}%`
                ).join(', ')})`,
              }}
            >
              {SPIN_PRIZES.map((p, i) => {
                const angle = (i + 0.5) * (360 / SPIN_PRIZES.length);
                return (
                  <div
                    key={p.id}
                    className="absolute inset-0 flex justify-center pt-3 pointer-events-none"
                    style={{ transform: `rotate(${angle}deg)` }}
                  >
                    <span className="text-[9.5px] font-bold text-white drop-shadow whitespace-nowrap">
                      {p.label}
                    </span>
                  </div>
                );
              })}
              <div className="absolute inset-0 m-auto w-11 h-11 rounded-full bg-[#06221b] border-2 border-[#f5d87d] flex items-center justify-center shadow-lg">
                <Sparkles className="w-4 h-4 text-[#f5d87d]" />
              </div>
            </div>
          </div>

          {skinPickPending && (
            <div className="w-full rounded-xl bg-[#191130] border border-purple-400/50 p-3 space-y-2 text-center">
              <div className="text-xs font-extrabold text-purple-200">
                یک اسکین عینک برای ۷ روز به انتخاب خودتان بردید!
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {pickableSkins.map((skin) => (
                  <button
                    key={skin.id}
                    type="button"
                    onClick={() => {
                      playUiTone('win', soundEnabled);
                      onSelectTrialSkin?.(skin.id);
                      setSkinPickPending(false);
                    }}
                    className="px-2 py-1.5 rounded-lg bg-purple-900/60 border border-purple-400/40 text-[10px] font-bold text-white hover:bg-purple-800/80 cursor-pointer"
                  >
                    {skin.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {wonPrize && !skinPickPending && (
            <div className="w-full rounded-xl bg-emerald-950/80 border border-[#f5d87d]/50 p-3 text-center">
              <div className="text-[11px] text-[#d9c79b]">تبریک! جایزه شما اضافه شد:</div>
              <div className="text-base font-extrabold text-[#f5d87d] mt-0.5">{wonPrize.label}</div>
            </div>
          )}

          {!wonPrize && !skinPickPending && (
            <div className="text-xs text-[#d9c79b]/80 text-center">
              {canSpinNow
                ? adUnlocked
                  ? 'چرخش جایزه تبلیغاتی فعال شد!'
                  : 'شانس چرخش رایگان امروز شما آماده است.'
                : 'چرخش رایگان امروز انجام شد.'}
            </div>
          )}

          {adNotice && (
            <div className="w-full rounded-xl bg-amber-950/80 border border-amber-400/45 p-2.5 text-[11px] text-amber-100 text-center space-y-2">
              <div>{adNotice}</div>
              {adNotice === AD_UNAVAILABLE_MSG && onGoToMarket && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToMarket();
                  }}
                  className="px-3 py-1 rounded-lg royal-btn-gold text-[10px] font-bold text-[#211404] cursor-pointer"
                >
                  رفتن به مارکت و خرید سکه
                </button>
              )}
            </div>
          )}

          {canSpinNow ? (
            <button
              type="button"
              disabled={spinning || skinPickPending}
              onClick={spin}
              className="w-full py-2.5 rounded-xl royal-btn-gold font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              {spinning ? 'در حال چرخش...' : 'بچرخان و جایزه بگیر'}
            </button>
          ) : (
            <button
              type="button"
              disabled={checkingAd || spinning}
              onClick={handleWatchAdRespin}
              className="w-full py-2.5 rounded-xl royal-btn-emerald text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <PlayCircle className="w-4 h-4" />
              <span>{checkingAd ? 'در حال بررسی تبلیغ...' : 'دوباره بچرخون (با دیدن تبلیغ)'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------- 15-DAY DAILY REWARD TABLE MODAL -------------------- */
export function DailyRewardModal({
  open,
  user,
  dailyClaimed,
  soundEnabled,
  onClose,
  onClaimDailyGift,
}: {
  open: boolean;
  user: UserProfile;
  dailyClaimed: boolean;
  soundEnabled: boolean;
  onClose: () => void;
  onClaimDailyGift: (originRect?: DOMRect) => void;
}) {
  const claimBtnRef = React.useRef<HTMLButtonElement | null>(null);
  if (!open) return null;

  const todayKey = new Date().toISOString().slice(0, 10);
  const currentDay = Math.min(15, Math.max(1, user.dailyStreakDay || 1));
  const claimedDays = new Set<number>(user.dailyClaimedDays || []);
  const playedToday = user.lastPlayedDate === todayKey;
  const todayReward = getDailyRewardForDay(currentDay);

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard max-h-[88dvh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-base font-extrabold text-[#f5d87d]">جدول هدیه ورود روزانه (۱۵ روزه)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3">
          {/* Summary Banner */}
          <div className="rounded-xl bg-[#041812] border border-[#d4af37]/30 p-3 flex items-center justify-between text-xs">
            <div>
              <div className="text-[#d9c79b]/80">روز فعلی زنجیره:</div>
              <div className="text-base font-black text-[#f5d87d] mt-0.5">
                روز {toFa(currentDay)} از ۱۵
              </div>
            </div>
            <div className="text-left">
              <div className="text-[10px] text-[#a9c2dc]">شرط بازی امروز:</div>
              <div
                className={`text-xs font-extrabold mt-0.5 ${
                  playedToday ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {playedToday ? '✓ انجام شده' : 'حداقل ۱ دست بازی کنید'}
              </div>
            </div>
          </div>

          {/* 15-Day Grid Table */}
          <div className="grid grid-cols-5 gap-1.5">
            {DAILY_STREAK_TABLE.map((entry) => {
              const isClaimed = claimedDays.has(entry.day) || (dailyClaimed && entry.day === currentDay);
              const isToday = entry.day === currentDay && !dailyClaimed;
              const tierCls =
                entry.tier === 'royal'
                  ? 'border-[#f5d87d] bg-gradient-to-b from-[#4a3209] to-[#1f1503]'
                  : entry.tier === 'gold'
                  ? 'border-amber-400/50 bg-[#2a2007]'
                  : entry.tier === 'silver'
                  ? 'border-[#2dd4bf]/45 bg-[#092b27]'
                  : 'border-white/15 bg-[#06221b]';
              return (
                <div
                  key={entry.day}
                  className={`rounded-xl border p-2 text-center flex flex-col items-center justify-between gap-1 ${tierCls} ${
                    isToday ? 'ring-2 ring-[#f5d87d] scale-[1.03]' : ''
                  } ${isClaimed ? 'opacity-65' : ''}`}
                >
                  <span className="text-[9px] font-bold text-[#d9c79b]/85">
                    روز {toFa(entry.day)}
                  </span>
                  <div className="flex items-center justify-center gap-0.5 text-xs font-black text-[#f5d87d] tabular-nums">
                    <Coins className="w-3 h-3 shrink-0" />
                    <span>{toFa(entry.coins)}</span>
                  </div>
                  <span className="text-[9px] font-bold text-emerald-300">
                    {isClaimed ? '✓ گرفتید' : isToday ? 'امروز' : ''}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl bg-[#07211b] border border-white/10 p-2.5 text-[10px] text-[#d9c79b] leading-relaxed">
            • روزهای ۱ تا ۵: <b>۵ سکه</b> · روزهای ۶ تا ۱۰: <b>۱۵ سکه</b> · روزهای ۱۱ تا ۱۴: <b>۵۰ سکه</b> · روز ۱۵: <b>۱۰۰ سکه</b>
            <br />• اگر یک روز سر نزنید یا در آن روز هیچ دست بازی نکنید، زنجیره از فردا دوباره از <b>روز ۱</b> شروع می‌شود.
          </div>

          <button
            ref={claimBtnRef}
            type="button"
            disabled={dailyClaimed}
            onClick={() => {
              if (dailyClaimed) return;
              playUiTone('coin', soundEnabled);
              onClaimDailyGift(claimBtnRef.current?.getBoundingClientRect());
            }}
            className={`w-full py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 ${
              dailyClaimed
                ? 'bg-white/10 text-white/50 cursor-default'
                : 'royal-btn-gold text-[#211404] cursor-pointer'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>
              {dailyClaimed
                ? 'هدیه امروز دریافت شد (فردا برگردید)'
                : `دریافت هدیه روز ${toFa(currentDay)} (+${formatCoins(todayReward)} سکه)`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------- REFERRAL MODAL -------------------- */
export function ReferralModal({
  open,
  user,
  soundEnabled,
  onClose,
  onReferralStage,
}: {
  open: boolean;
  user: UserProfile;
  soundEnabled: boolean;
  onClose: () => void;
  onReferralStage: (stage: 'INSTALL' | 'VERIFY_LEVEL_1', originRect?: DOMRect) => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const inviteLink = `https://shelem.live/invite/${user.referralCode}`;
  const verifiedCount = user.verifiedReferrals ?? 0;
  const pendingCount = user.pendingReferrals ?? 0;
  const totalInvited = verifiedCount + pendingCount;
  const verifiedRatio = totalInvited > 0 ? Math.round((verifiedCount / totalInvited) * 100) : 0;
  const loyalProgress = Math.min(100, Math.round((verifiedCount / REFERRAL_LOYAL_FRIEND_TARGET) * 100));

  const copyCode = () => {
    navigator.clipboard?.writeText(inviteLink).catch(() => {});
    playUiTone('click', soundEnabled);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-base font-extrabold text-[#f5d87d]">دعوت از دوستان (۲ مرحله‌ای)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-xs text-[#d9c79b] leading-relaxed">
            با نصب و ثبت‌نام هر دوست،{' '}
            <b className="text-[#f5d87d]">{formatCoins(REFERRAL_INSTALL_COINS)} سکه فوری</b> واریز
            می‌شود و پس از رسیدن او به <b className="text-[#7ef3cf]">سطح ۱</b>،{' '}
            <b className="text-[#f5d87d]">
              {formatCoins(REFERRAL_VERIFIED_REMAINING_COINS)} سکه دیگر
            </b>{' '}
            (مجموع {formatCoins(REFERRAL_BONUS_COINS)} سکه) دریافت می‌کنید.
          </p>

          {/* Dedicated Referral Status Section */}
          <div className="rounded-xl bg-[#041812] border border-[#d4af37]/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold text-[#ffe6ac] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#f5d87d]" />
                وضعیت دعوت‌های شما
              </span>
              <span className="text-[#d9c79b]/80 tabular-nums">
                کل: {toFa(totalInvited)} نفر · پاداش: {formatCoins(user.referralEarnings)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-emerald-950/70 border border-emerald-400/35 px-2.5 py-2 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-[10px] text-emerald-200/80">تاییدشده (سطح ۱+)</div>
                  <div className="text-sm font-black text-[#7ef3cf] tabular-nums">
                    {toFa(verifiedCount)} نفر
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-[#7ef3cf] shrink-0" />
              </div>

              <div className="rounded-lg bg-amber-950/55 border border-amber-400/35 px-2.5 py-2 flex items-center justify-between">
                <div className="min-w-0">
                  <div className="text-[10px] text-amber-100/80">منتظر رسیدن به سطح ۱</div>
                  <div className="text-sm font-black text-[#f5d87d] tabular-nums">
                    {toFa(pendingCount)} نفر
                  </div>
                </div>
                <Loader2 className="w-4 h-4 text-[#f5d87d] shrink-0" />
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-1.5 rounded-full bg-amber-500/25 overflow-hidden flex">
                <div
                  className="h-full bg-gradient-to-l from-[#2dd4bf] to-emerald-400 transition-all"
                  style={{ width: `${verifiedRatio}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[9.5px] text-[#d9c79b]/70">
                <span>{toFa(verifiedRatio)}٪ دعوت‌ها به سطح ۱ رسیده‌اند</span>
                <span>هر دعوت تاییدشده: {formatCoins(REFERRAL_BONUS_COINS)} سکه</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#041812] border border-[#d4af37]/30 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold text-[#ffe6ac]">
                مدال رفیق باوفا (+{formatCoins(REFERRAL_LOYAL_FRIEND_BONUS_COINS)} سکه)
              </span>
              <span className="font-bold text-[#f5d87d] tabular-nums" dir="ltr">
                {toFa(Math.min(verifiedCount, REFERRAL_LOYAL_FRIEND_TARGET))}/{toFa(REFERRAL_LOYAL_FRIEND_TARGET)}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-black/50 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#2dd4bf] to-[#f5d87d]"
                style={{ width: `${loyalProgress}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#041812] border border-[#d4af37]/30 p-2.5 flex items-center justify-between gap-2">
            <div className="truncate text-[11px] font-mono text-[#f5d87d]" dir="ltr">
              {inviteLink}
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="px-2.5 py-1.5 rounded-lg royal-btn-gold text-[11px] font-bold shrink-0 flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copied ? 'کپی شد' : 'کپی لینک'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={(e) => {
                playUiTone('coin', soundEnabled);
                onReferralStage('INSTALL', e.currentTarget.getBoundingClientRect());
              }}
              className="royal-btn-gold py-2.5 rounded-xl text-[11px] font-extrabold text-[#211404] cursor-pointer"
            >
              نصب جدید (+{formatCoins(REFERRAL_INSTALL_COINS)} سکه)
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
              تایید سطح ۱ (+{formatCoins(REFERRAL_VERIFIED_REMAINING_COINS)} سکه)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------- REWARDS CHEST MODAL (5th Nav Tab) -------------------- */
export function RewardsModal({
  open,
  dailyClaimed,
  streakDay = 1,
  canSpin,
  soundEnabled,
  onClose,
  onOpenDailyTable,
  onOpenWheel,
  onOpenReferral,
  onWatchAdReward,
  onGoToMarket,
}: {
  open: boolean;
  dailyClaimed: boolean;
  streakDay?: number;
  canSpin: boolean;
  soundEnabled: boolean;
  onClose: () => void;
  onOpenDailyTable: () => void;
  onOpenWheel: () => void;
  onOpenReferral: () => void;
  onWatchAdReward: (originRect?: DOMRect) => Promise<boolean>;
  onGoToMarket?: () => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const [adUnavailable, setAdUnavailable] = useState(false);
  const [checkingAd, setCheckingAd] = useState(false);

  if (!open) return null;

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2">
            <Gift className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-base font-extrabold text-[#f5d87d]">صندوق جوایز و هدایا</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          {notice && (
            <div
              className={`rounded-xl px-3 py-2 text-xs space-y-1.5 ${
                adUnavailable
                  ? 'bg-amber-950/80 border border-amber-400/45 text-amber-100'
                  : 'bg-emerald-950/80 border border-[#f5d87d]/45 text-emerald-200'
              }`}
            >
              <div>{notice}</div>
              {adUnavailable && onGoToMarket && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToMarket();
                  }}
                  className="px-2.5 py-1 rounded-lg royal-btn-gold text-[10px] font-bold text-[#211404] cursor-pointer"
                >
                  رفتن به مارکت و خرید سکه
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenDailyTable}
            className={`w-full rounded-xl p-3 border flex items-center justify-between text-right cursor-pointer ${
              dailyClaimed
                ? 'bg-[#06221b] border-white/15'
                : 'bg-[#08291f] border-[#f5d87d]/50'
            }`}
          >
            <div>
              <div className="text-xs font-extrabold text-[#f5eedc]">
                جدول هدیه روزانه (روز {toFa(streakDay)} از ۱۵)
              </div>
              <div className="text-[11px] text-[#f5d87d]">
                {dailyClaimed
                  ? 'امروز دریافت شد · مشاهده جدول ۱۵ روزه'
                  : `+${formatCoins(getDailyRewardForDay(streakDay))} سکه امروز آماده دریافت`}
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-lg royal-btn-gold text-[11px] font-bold">
              {dailyClaimed ? 'جدول' : 'دریافت'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenWheel}
            className="w-full rounded-xl p-3 bg-[#08291f] border border-[#f5d87d]/40 flex items-center justify-between text-right cursor-pointer"
          >
            <div>
              <div className="text-xs font-extrabold text-[#f5eedc]">گردونه شانس</div>
              <div className="text-[11px] text-[#2dd4bf]">
                {canSpin ? 'شانس امروز آماده چرخش است' : 'با دیدن تبلیغ دوباره بچرخانید'}
              </div>
            </div>
            <Sparkles className="w-5 h-5 text-[#f5d87d]" />
          </button>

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
                  setNotice(`${formatCoins(AD_REWARD_COINS)} سکه پاداش تماشای تبلیغ اضافه شد.`);
                } else {
                  setAdUnavailable(true);
                  setNotice(AD_UNAVAILABLE_MSG);
                }
              } catch {
                setAdUnavailable(true);
                setNotice(AD_UNAVAILABLE_MSG);
              } finally {
                setCheckingAd(false);
              }
            }}
            className="w-full rounded-xl p-3 bg-[#08291f] border border-[#2dd4bf]/35 flex items-center justify-between text-right cursor-pointer disabled:opacity-60"
          >
            <div>
              <div className="text-xs font-extrabold text-[#f5eedc]">پاداش تماشای تبلیغ</div>
              <div className="text-[11px] text-[#2dd4bf]">
                {checkingAd ? 'در حال بررسی...' : `+${formatCoins(AD_REWARD_COINS)} سکه فوری`}
              </div>
            </div>
            <PlayCircle className="w-5 h-5 text-[#2dd4bf]" />
          </button>

          <button
            type="button"
            onClick={onOpenReferral}
            className="w-full rounded-xl p-3 bg-[#08291f] border border-[#d4af37]/35 flex items-center justify-between text-right cursor-pointer"
          >
            <div>
              <div className="text-xs font-extrabold text-[#f5eedc]">دعوت از دوستان</div>
              <div className="text-[11px] text-[#f5d87d]">
                +{formatCoins(REFERRAL_BONUS_COINS)} سکه به ازای هر دوست
              </div>
            </div>
            <Users className="w-5 h-5 text-[#f5d87d]" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------- SETTINGS MODAL -------------------- */
export function SettingsModal({
  open,
  user,
  soundEnabled,
  cardBack,
  tableTheme,
  cameraQuality,
  language,
  onClose,
  onToggleSound,
  onToggleAllowSpectate,
  onUpdateInvitePolicy,
  onUpdateInviteNotifyPolicy,
  onOpenRules,
  onSelectCardBack,
  onSelectTableTheme,
  onSelectCameraQuality,
  onSelectLanguage,
  onUpdateHandle,
  onSignOut,
  onResetDemo,
}: {
  open: boolean;
  user: UserProfile;
  soundEnabled: boolean;
  cardBack: CardBackId;
  tableTheme: TableThemeId;
  cameraQuality: CameraQuality;
  language: AppLanguage;
  onClose: () => void;
  onToggleSound: () => void;
  onToggleAllowSpectate?: () => void;
  onUpdateInvitePolicy?: (policy: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NOBODY') => void;
  onUpdateInviteNotifyPolicy?: (policy: 'EVERYONE' | 'CONTACTS' | 'FRIENDS' | 'NEVER') => void;
  onOpenRules?: () => void;
  onSelectCardBack: (id: CardBackId) => void;
  onSelectTableTheme: (theme: TableThemeId) => void;
  onSelectCameraQuality: (q: CameraQuality) => void;
  onSelectLanguage: (lang: AppLanguage) => void;
  onUpdateHandle: (newHandle: string) => void;
  onSignOut: () => void;
  onResetDemo: () => void;
}) {
  const { s, dir } = useI18n();
  const [handleInput, setHandleInput] = useState(user.handle);
  const [savedMsg, setSavedMsg] = useState(false);

  if (!open) return null;

  const allowSpectate = user.allowFriendSpectate ?? true;

  return (
    <div className="hsheet open" onClick={onClose} dir={dir}>
      <div className="hcard max-h-[86dvh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <h2 className="text-base font-extrabold text-[#f5d87d]">{s.settings.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3.5">
          {/* Audio Toggle */}
          <div className="flex items-center justify-between rounded-xl bg-[#07211b] border border-[#d4af37]/25 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#f5d87d]" />
              <span className="text-xs font-bold">{s.settings.sound}</span>
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                soundEnabled ? 'royal-btn-emerald text-white' : 'bg-white/10 text-white/60'
              }`}
            >
              {soundEnabled ? s.common.yes : s.common.no}
            </button>
          </div>

          {/* Friend Live Spectate Privacy Toggle */}
          {!user.isGuest && onToggleAllowSpectate && (
            <div className="flex items-center justify-between rounded-xl bg-[#07211b] border border-[#d4af37]/25 px-3.5 py-2.5 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {allowSpectate ? (
                  <Eye className="w-4 h-4 text-[#2dd4bf] shrink-0" />
                ) : (
                  <EyeOff className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{s.settings.allowSpectate}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleAllowSpectate}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer shrink-0 ${
                  allowSpectate ? 'royal-btn-emerald text-white' : 'bg-rose-900/70 border border-rose-400/40 text-rose-200'
                }`}
              >
                {allowSpectate ? s.common.yes : s.common.no}
              </button>
            </div>
          )}

          {/* Invite-to-table privacy: who may add me to a table seat */}
          {!user.isGuest && onUpdateInvitePolicy && (
            <div className="rounded-xl bg-[#07211b] border border-[#d4af37]/25 px-3.5 py-2.5 space-y-2">
              <div className="text-xs font-bold text-white">{s.settings.invitePolicyTitle}</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['EVERYONE', s.settings.policyEveryone],
                    ['CONTACTS', s.settings.policyContacts],
                    ['FRIENDS', s.settings.policyFriends],
                    ['NOBODY', s.settings.policyNobody],
                  ] as const
                ).map(([value, label]) => {
                  const active = (user.invitePolicy || 'EVERYONE') === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => onUpdateInvitePolicy(value)}
                      className={`py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                        active ? 'royal-btn-emerald text-white' : 'bg-white/10 text-white/60'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Invite notification privacy: whose invitations notify me */}
          {!user.isGuest && onUpdateInviteNotifyPolicy && (
            <div className="rounded-xl bg-[#07211b] border border-[#d4af37]/25 px-3.5 py-2.5 space-y-2">
              <div className="text-xs font-bold text-white">{s.settings.inviteNotifyTitle}</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['EVERYONE', s.settings.policyEveryone],
                    ['CONTACTS', s.settings.policyContacts],
                    ['FRIENDS', s.settings.policyFriends],
                    ['NEVER', s.settings.notifyNever],
                  ] as const
                ).map(([value, label]) => {
                  const active = (user.inviteNotifyPolicy || 'EVERYONE') === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => onUpdateInviteNotifyPolicy(value)}
                      className={`py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                        active ? 'royal-btn-emerald text-white' : 'bg-white/10 text-white/60'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Rules & Anti-Cheat Guide Link */}
          {onOpenRules && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRules();
              }}
              className="w-full flex items-center justify-between rounded-xl bg-[#08291f] border border-[#d4af37]/40 px-3.5 py-2.5 text-xs font-bold text-[#f5d87d] cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#2dd4bf]" />
                <span>قوانین شلم، جوکرها و مقررات آنتی‌چیت</span>
              </span>
              <span className="text-[10px] text-[#2dd4bf]">مشاهده</span>
            </button>
          )}

          {/* Table Felt Background Theme */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#d9c79b]">پس‌زمینه و مخمل میز بازی</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'emerald', label: 'زمرد سلطنتی', swatch: 'from-[#0e4432] to-[#051b14]' },
                  { id: 'sapphire', label: 'لاجورد شاهانه', swatch: 'from-[#102d56] to-[#061326]' },
                  { id: 'obsidian', label: 'عقیق شب', swatch: 'from-[#2e1624] to-[#12070d]' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    playUiTone('click', soundEnabled);
                    onSelectTableTheme(opt.id);
                  }}
                  className={`rounded-xl p-2 border transition-all cursor-pointer flex flex-col items-center gap-1.5 ${
                    tableTheme === opt.id
                      ? 'border-[#f5d87d] bg-[#d4af37]/15'
                      : 'border-white/10 bg-[#07211b] opacity-80'
                  }`}
                >
                  <span className={`w-full h-5 rounded-md bg-gradient-to-b ${opt.swatch} border border-white/15`} />
                  <span className="text-[10px] font-bold text-[#f5eedc]">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Card Back Skin */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#d9c79b]">طرح پشت کارت‌ها</div>
            <div className="grid grid-cols-4 gap-2">
              {CARD_BACK_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectCardBack(opt.id)}
                  className={`rounded-xl p-1.5 border transition-all cursor-pointer flex flex-col items-center gap-1 ${
                    cardBack === opt.id
                      ? 'border-[#f5d87d] bg-[#d4af37]/15'
                      : 'border-white/10 bg-[#07211b] opacity-80'
                  }`}
                >
                  <ResilientImg src={opt.src} alt={opt.label} className="w-10 h-14 object-cover rounded-md" />
                  <span className="text-[9px] text-[#f5eedc] truncate w-full text-center">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Camera Quality & Language */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#07211b] border border-[#d4af37]/25 p-2.5 space-y-1.5">
              <div className="text-[11px] font-bold text-[#d9c79b]">{s.settings.cameraQuality}</div>
              <div className="grid grid-cols-2 gap-1">
                {(['480p', '720p'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSelectCameraQuality(q)}
                    className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      cameraQuality === q
                        ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/40'
                        : 'bg-black/25 text-[#d9c79b]/70'
                    }`}
                  >
                    {q === '480p' ? s.settings.qualityStandard : s.settings.qualityHd}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#07211b] border border-[#d4af37]/25 p-2.5 space-y-1.5">
              <div className="text-[11px] font-bold text-[#d9c79b]">{s.settings.language}</div>
              <div className="grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'fa', label: s.settings.langFa },
                    { id: 'en', label: s.settings.langEn },
                  ] as const
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onSelectLanguage(l.id)}
                    className={`py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                      language === l.id
                        ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/40'
                        : 'bg-black/25 text-[#d9c79b]/70'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!user.isGuest && (() => {
            const cleanSettingsHandle = handleInput.replace(/^@/, '').trim();
            const settingsHandleValid = /^[A-Za-z0-9_]{5,24}$/.test(cleanSettingsHandle);
            return (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#d9c79b]">{s.settings.handleLabel}</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    className="flex-1 rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={!settingsHandleValid}
                    onClick={() => {
                      if (!settingsHandleValid) return;
                      onUpdateHandle(`@${cleanSettingsHandle}`);
                      setSavedMsg(true);
                      setTimeout(() => setSavedMsg(false), 1500);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
                      settingsHandleValid
                        ? 'royal-btn-gold cursor-pointer'
                        : 'bg-white/10 text-white/40 cursor-not-allowed'
                    }`}
                  >
                    {savedMsg ? s.common.saved : s.settings.submitHandle}
                  </button>
                </div>
                <p className={`text-[10px] ${settingsHandleValid ? 'text-emerald-300/80' : 'text-[#d9c79b]/70'}`}>
                  {s.settings.handleHint}
                </p>
              </div>
            );
          })()}

          <div className="pt-2 border-t border-[#d4af37]/20 flex gap-2">
            <button
              type="button"
              onClick={onResetDemo}
              className="flex-1 py-2 rounded-xl border border-[#d4af37]/35 bg-[#08241d] text-xs font-bold text-[#d9c79b] flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              بازنشانی
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="flex-1 py-2 rounded-xl royal-btn-ruby text-xs font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              خروج از حساب
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------- PRACTICE MODE PICKER MODAL -------------------- */
export function PracticeModeModal({
  open,
  soundEnabled,
  onClose,
  onSelectMode,
}: {
  open: boolean;
  soundEnabled: boolean;
  onClose: () => void;
  onSelectMode: (opts: { mode: 'offline' | 'online'; jokerMode: boolean; targetScore: number }) => void;
}) {
  const [jokerMode, setJokerMode] = useState(true);
  const [targetScore, setTargetScore] = useState(500);
  const [mode, setMode] = useState<'online' | 'offline'>('online');

  if (!open) return null;

  const targetPresets = jokerMode ? [400, 500, 700, 900, 1100] : [300, 500, 700, 900, 1000];

  const handleJokerChange = (nextJoker: boolean) => {
    playUiTone('click', soundEnabled);
    setJokerMode(nextJoker);
    const nextList = nextJoker ? [400, 500, 700, 900, 1100] : [300, 500, 700, 900, 1000];
    if (!nextList.includes(targetScore)) {
      setTargetScore(500);
    }
  };

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard p-4 space-y-3.5 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-sm font-extrabold text-[#f5d87d]">تنظیمات بازی تمرینی رایگان</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 1. Joker / Classic mode */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-[#d9c79b] block">نوع بازی</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleJokerChange(true)}
              className={`py-2 px-2.5 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                jokerMode
                  ? 'bg-[#145340] border-[#2dd4bf] text-[#7ef3cf] shadow'
                  : 'bg-[#07211b] border-[#d4af37]/25 text-[#d9c79b]'
              }`}
            >
              با جوکر (۲۰۰ امتیازی)
            </button>
            <button
              type="button"
              onClick={() => handleJokerChange(false)}
              className={`py-2 px-2.5 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                !jokerMode
                  ? 'bg-[#145340] border-[#2dd4bf] text-[#7ef3cf] shadow'
                  : 'bg-[#07211b] border-[#d4af37]/25 text-[#d9c79b]'
              }`}
            >
              بدون جوکر (۱۶۵ امتیازی)
            </button>
          </div>
        </div>

        {/* 2. Target Win Score */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold text-[#d9c79b]">شرط پیروزی (امتیاز نهایی)</label>
            <span className="text-[11px] font-black text-[#f5d87d] tabular-nums">
              تا {toFa(targetScore)} امتیاز
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {targetPresets.map((score) => {
              const active = targetScore === score;
              return (
                <button
                  key={score}
                  type="button"
                  onClick={() => {
                    playUiTone('click', soundEnabled);
                    setTargetScore(score);
                  }}
                  className={`py-2 rounded-xl border text-[11px] font-black tabular-nums transition-all cursor-pointer ${
                    active
                      ? 'bg-[#f5d87d] border-[#fff2bd] text-[#211404] shadow'
                      : 'bg-[#06221b] border-[#d4af37]/30 text-[#f5eedc]'
                  }`}
                >
                  {toFa(score)}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Online vs Offline AI */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold text-[#d9c79b] block">حالت ربات و اتصال</label>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setMode('online');
              }}
              className={`w-full rounded-xl p-2.5 border text-right space-y-1 transition-all cursor-pointer ${
                mode === 'online'
                  ? 'bg-[#092b21] border-[#2dd4bf] ring-1 ring-[#2dd4bf]/40'
                  : 'bg-[#061f18] border-[#d4af37]/25 opacity-80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#7ef3cf] flex items-center gap-1.5">
                  <Wifi className="w-4 h-4" />
                  آنلاین (ربات حرفه‌ای سرور)
                </span>
                <span className="text-[9px] px-2 py-0.5 rounded-full bg-[#2dd4bf]/20 text-[#2dd4bf] font-bold">
                  هوش مصنوعی پیشرفته
                </span>
              </div>
              <p className="text-[10px] text-[#d9c79b]/85 leading-relaxed">
                با فال‌بک خودکار ربات آفلاین در صورت قطع شدن اینترنت حین بازی.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                playUiTone('click', soundEnabled);
                setMode('offline');
              }}
              className={`w-full rounded-xl p-2.5 border text-right space-y-1 transition-all cursor-pointer ${
                mode === 'offline'
                  ? 'bg-[#0c2c22] border-[#f5d87d] ring-1 ring-[#f5d87d]/40'
                  : 'bg-[#061f18] border-[#d4af37]/25 opacity-80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#f5d87d] flex items-center gap-1.5">
                  <WifiOff className="w-4 h-4" />
                  آفلاین (کاملاً بدون اینترنت)
                </span>
                <span className="text-[9px] px-2 py-0.5 rounded-full bg-[#d4af37]/20 text-[#f5d87d] font-bold">
                  اجرای سریع روی گوشی
                </span>
              </div>
              <p className="text-[10px] text-[#d9c79b]/85 leading-relaxed">
                ربات استاندارد محلی روی دستگاه بدون مصرف اینترنت.
              </p>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            playUiTone('win', soundEnabled);
            onSelectMode({ mode, jokerMode, targetScore });
          }}
          className="w-full py-2.5 rounded-xl royal-btn-emerald text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-lg"
        >
          <Check className="w-4 h-4" />
          <span>
            شروع تمرین ({jokerMode ? 'با جوکر' : 'بدون جوکر'} · تا {toFa(targetScore)})
          </span>
        </button>
      </div>
    </div>
  );
}

/* -------------------- RULES & ANTI-CHEAT HELP MODAL -------------------- */
export function RulesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard max-h-[86dvh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#d4af37]/25">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#f5d87d]" />
            <h2 className="text-base font-extrabold text-[#f5d87d]">قوانین شلم و مقررات آنتی‌چیت</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 text-xs leading-relaxed text-[#e6dec8]">
          <div className="rounded-xl bg-[#07211b] border border-[#d4af37]/35 p-3 space-y-1.5">
            <div className="font-black text-[#f5d87d] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>قوانین جوکرها و ترتیب حکم</span>
            </div>
            <ul className="list-disc pr-4 space-y-1 text-[11px] text-[#d9c79b]">
              <li>اولین برگی که حاکم بازی می‌کند، <b>حکم دست</b> را تعیین می‌کند (حکم نمی‌تواند با جوکر آغاز شود).</li>
              <li>پس از تعیین حکم، هر دو جوکر جزو خال حکم محسوب می‌شوند.</li>
              <li>اگر <b>حکم</b> یا <b>جوکر</b> بازی شود، همه بازیکنان موظف به بازی کردن حکم یا جوکر هستند؛ و اگر فقط جوکر در دست دارید اجباراً باید جوکر بزنید.</li>
              <li>تنها زمانی می‌توانید با جوکر ببرید که هیچ برگی از خال زمین (خال اول) در دست نداشته باشید.</li>
              <li>ترتیب قدرت حکم از کم به زیاد: <b>۲ تا ۱۰ → سرباز → بی‌بی → شاه → آس → جوکر سیاه (۱۵ امتیاز) → جوکر قرمز (۲۰ امتیاز)</b>.</li>
            </ul>
          </div>

          <div className="rounded-xl bg-[#10261f] border border-[#2dd4bf]/50 p-3 space-y-1.5">
            <div className="font-black text-[#7ef3cf] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#2dd4bf]" />
              <span>سیستم آنتی‌چیت، ذخیره فیلم و جریمه تقلب</span>
            </div>
            <ul className="list-disc pr-4 space-y-1 text-[11px] text-[#cfe8e0]">
              <li>در ساخت میز خصوصی، با فعال کردن تیک <b>آنتی‌چیت</b> هزینه <b>۱ توکر (TJOKER)</b> از کیف پول میزبان کسر می‌شود.</li>
              <li>در میزهای آنتی‌چیت، <b>فیلم کامل بازی و دوربین‌ها</b> روی سرور ذخیره می‌شود تا در صورت شکایت قابل بازبینی باشد.</li>
              <li>هر بازیکن می‌تواند پس از بازی یا سر میز <b>گزارش تقلب</b> ثبت کند تا کارشناسان پشتیبانی فیلم و دست‌ها را بررسی کنند.</li>
              <li>
                در صورت احراز تقلب یا تبانی: حساب متقلبین <b>برای همیشه بن (مسدود)</b> می‌شود، <b>۲۵٪ کل پات</b> بابت هزینه بررسی به پشتیبانی تعلق می‌گیرد و <b>۷۵٪ پات بین دو بازیکن غیرمتخلف</b> تقسیم خواهد شد.
              </li>
            </ul>
          </div>

          <div className="rounded-xl bg-[#07211b] border border-white/10 p-3 space-y-1">
            <div className="font-black text-[#f5d87d]">نحوه تعویض زمین و کشیدن برگ</div>
            <p className="text-[11px] text-[#d9c79b]">
              هنگام حاکم شدن، ۴ یا ۶ برگ زمین روی میز رو می‌شوند و می‌توانید برگ‌های دست خود را یکی‌یکی با برگ‌های زمین جابه‌جا کنید و سپس دکمه <b>تمام</b> را بزنید. برای بازی کردن نیز برگ را به وسط میز بکشید؛ تا قبل از رسیدن به وسط یا با برگرداندن روی برگ‌های دست، حرکت لغو می‌شود.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------- CHEAT REPORT MODAL -------------------- */
export function CheatReportModal({
  open,
  matchId,
  videoAuditId,
  tableName,
  antiCheatMatch,
  suspectOptions,
  soundEnabled,
  onClose,
}: {
  open: boolean;
  matchId: string;
  videoAuditId: string;
  tableName: string;
  antiCheatMatch: boolean;
  suspectOptions: string[];
  soundEnabled: boolean;
  onClose: () => void;
}) {
  const [suspect, setSuspect] = useState(suspectOptions[0] || 'حریف سر میز');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{ id: string; policy: string } | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (reason.trim().length < 6) {
      setErrorMsg('لطفاً توضیح تخلف یا نشانه تبانی را حداقل در ۶ نویسه بنویسید.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitCheatReportOnServer({
        matchId,
        videoAuditId,
        tableName,
        suspectName: suspect,
        reason: reason.trim(),
        antiCheatMatch,
      });
      playUiTone('win', soundEnabled);
      setSuccessInfo({ id: res.report.id, policy: res.report.penaltyPolicy });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'برای ثبت گزارش تقلب ابتدا وارد حساب کاربری شوید.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard p-4 space-y-3 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-400" />
            <h2 className="text-sm font-extrabold text-[#f5d87d]">گزارش تبانی یا تقلب</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="rounded-xl bg-[#041812] border border-[#2dd4bf]/30 p-2.5 text-[10px] text-[#cfe8e0] space-y-1">
          <div>
            شناسه میز و ممیزی: <span className="font-mono text-[#2dd4bf]">{videoAuditId}</span>
          </div>
          <div className="text-amber-300/90">
            {antiCheatMatch
              ? 'قانون آنتی‌چیت: در صورت تایید تقلب، متخلف بن شده و ۲۵٪ پات برای پشتیبانی کسر و ۷۵٪ بین دو بازیکن سالم تقسیم می‌شود.'
              : 'ممیزی میز عمومی: لاگ کارت‌ها و گزارش تبانی توسط پشتیبانی بررسی می‌شود و در صورت احراز تبانی، متخلف مسدود خواهد شد.'}
          </div>
        </div>

        {successInfo ? (
          <div className="rounded-xl bg-emerald-950/80 border border-emerald-400/50 p-3 space-y-2 text-xs text-emerald-100">
            <div className="font-extrabold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>گزارش با شماره {successInfo.id} ثبت شد</span>
            </div>
            <p className="text-[11px] leading-relaxed text-emerald-200/90">{successInfo.policy}</p>
            <button
              type="button"
              onClick={onClose}
              className="w-full royal-btn-gold py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              بستن
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5">
            <div>
              <label className="text-[11px] text-[#d9c79b] block mb-1">بازیکن مشکوک:</label>
              <select
                value={suspect}
                onChange={(e) => setSuspect(e.target.value)}
                className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white"
              >
                {suspectOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#d9c79b] block mb-1">شرح تخلف (تبانی، علامت‌دادن در دوربین یا تاخیر مشکوک):</label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: در دست ۴ با وجود خال زمین از روی اشاره کارت دیگر بازی کرد..."
                className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#f5d87d]"
              />
            </div>

            {errorMsg && (
              <div className="text-[11px] text-rose-300 bg-rose-950/70 border border-rose-500/40 rounded-lg px-2.5 py-1.5">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full royal-btn-ruby py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'در حال ارسال به پشتیبانی...' : 'ارسال گزارش و بازبینی فیلم'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

/* -------------------- LIVE FRIEND SPECTATE MODAL -------------------- */
export function LiveSpectateModal({
  open,
  loading,
  error,
  snapshot,
  onRefresh,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  error: string | null;
  snapshot: LiveSpectateSnapshot | null;
  onRefresh?: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="hsheet open" onClick={onClose} dir="rtl">
      <div className="hcard p-4 space-y-3 max-w-md w-full" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[#d4af37]/25 pb-2.5">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-[#2dd4bf]" />
            <h2 className="text-sm font-extrabold text-[#f5d87d]">تماشای زنده بازی دوست</h2>
          </div>
          <div className="flex items-center gap-1.5">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="px-2 py-1 rounded-lg bg-[#08241d] border border-[#d4af37]/30 text-[10px] font-bold text-[#2dd4bf] cursor-pointer"
              >
                به‌روزرسانی
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-[#08241d] border border-[#d4af37]/30 flex items-center justify-center text-[#d9c79b] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-10 flex flex-col items-center gap-2 text-xs text-[#d9c79b]">
            <Loader2 className="w-6 h-6 animate-spin text-[#2dd4bf]" />
            <span>در حال اتصال به میز بازی زنده...</span>
          </div>
        ) : error ? (
          <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 p-4 text-center space-y-2">
            <EyeOff className="w-7 h-7 text-rose-400 mx-auto" />
            <div className="text-xs font-bold text-rose-200">{error}</div>
          </div>
        ) : snapshot ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] bg-[#041812] border border-[#d4af37]/25 rounded-xl px-3 py-2">
              <div>
                <div className="font-extrabold text-[#f5d87d]">{snapshot.tableTitle}</div>
                <div className="text-[#a9c2dc]">
                  حاکم: {snapshot.bidderName} ({toFa(snapshot.currentBid)}) · حکم:{' '}
                  <b className="text-white">
                    {snapshot.trumpSuit ? `${SUIT_SYMBOLS[snapshot.trumpSuit]} ${SUIT_NAMES_FA[snapshot.trumpSuit]}` : 'بدون حکم'}
                  </b>
                </div>
              </div>
              <div className="text-left">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                  دست {toFa(snapshot.trickNumber)} / ۱۲
                </span>
                {snapshot.antiCheat && (
                  <div className="text-[9px] text-[#2dd4bf] mt-0.5">آنتی‌چیت فعال</div>
                )}
              </div>
            </div>

            {/* Miniature Live Felt Board */}
            <div className="relative rounded-2xl border-2 border-[#d4af37]/45 bg-[radial-gradient(circle_at_50%_48%,#14543c,#07241a_85%)] p-3 h-64 flex flex-col justify-between overflow-hidden">
              {/* Top Seat (seat 2) */}
              <div className="flex justify-center">
                <div className="flex items-center gap-1.5 bg-black/50 border border-white/15 rounded-full px-2.5 py-0.5 text-[10px]">
                  <img src={snapshot.seats[2]?.avatar} alt="" className="w-5 h-5 rounded-full object-cover" />
                  <span className="text-white font-bold">{snapshot.seats[2]?.name}</span>
                </div>
              </div>

              {/* Middle Row: Right, Trick Cards, Left */}
              <div className="flex items-center justify-between gap-2 my-auto">
                <div className="flex flex-col items-center gap-1 bg-black/45 border border-white/10 rounded-xl px-2 py-1 text-[9px] w-16 text-center">
                  <img src={snapshot.seats[1]?.avatar} alt="" className="w-6 h-6 rounded-full object-cover" />
                  <span className="text-white truncate w-full">{snapshot.seats[1]?.name}</span>
                </div>

                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {snapshot.trickCards.map((tc) => (
                    <div key={`${tc.seat}_${tc.card.id}`} className="w-11 h-16">
                      <PlayingCardView card={tc.card} size="fill" playable={false} />
                    </div>
                  ))}
                </div>

                <div className="flex flex-col items-center gap-1 bg-black/45 border border-white/10 rounded-xl px-2 py-1 text-[9px] w-16 text-center">
                  <img src={snapshot.seats[3]?.avatar} alt="" className="w-6 h-6 rounded-full object-cover" />
                  <span className="text-white truncate w-full">{snapshot.seats[3]?.name}</span>
                </div>
              </div>

              {/* Bottom Seat (Friend) */}
              <div className="flex justify-center">
                <div className="flex items-center gap-1.5 bg-[#124937]/90 border border-[#f5d87d]/60 rounded-full px-2.5 py-0.5 text-[10px]">
                  <img src={snapshot.seats[0]?.avatar} alt="" className="w-5 h-5 rounded-full object-cover" />
                  <span className="text-[#f5d87d] font-extrabold">{snapshot.friendName} (دوست شما)</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center text-xs tabular-nums">
              <div className="rounded-xl bg-[#041812] border border-emerald-500/30 p-2">
                <div className="text-[10px] text-[#a9c2dc]">امتیاز تیم {snapshot.friendName}</div>
                <div className="font-black text-[#2dd4bf]">
                  {toFa(snapshot.scoreTeamA)} <span className="text-[10px] text-white/60">(کل: {toFa(snapshot.cumulativeA)})</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#041812] border border-rose-500/30 p-2">
                <div className="text-[10px] text-[#a9c2dc]">امتیاز تیم حریف</div>
                <div className="font-black text-rose-300">
                  {toFa(snapshot.scoreTeamB)} <span className="text-[10px] text-white/60">(کل: {toFa(snapshot.cumulativeB)})</span>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

