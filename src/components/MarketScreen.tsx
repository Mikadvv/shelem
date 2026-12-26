import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  CameraOff,
  Check,
  Coins,
  CreditCard,
  Crown,
  PlayCircle,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import {
  AD_REWARD_COINS,
  COINS_PER_USDT,
  DEFAULT_TOMAN_PER_USDT,
  VIP_SKINS,
} from '../data/mockData';
import {
  MarketSduiSectionId,
  MarketSduiVipPack,
  P2POrder,
  PricingRateInfo,
  ServerDrivenMarketConfig,
  UserProfile,
  VipSkin,
  VipSkinId,
} from '../types/shelem';
import {
  acceptP2POrderOnServer,
  cancelP2POrderOnServer,
  createP2POrderOnServer,
  fetchMarketSduiConfig,
  fetchP2POrders,
  fetchPricingRate,
  WalletResponse,
} from '../utils/apiClient';
import { stopStreamSafely } from '../utils/audioProcessor';
import { useFaceFramedVideo } from '../utils/faceTracker';
import { formatCoins, formatUsdt, playUiTone, toFa } from '../utils/formatters';
import { AvatarPortrait, CARD_BACK_OPTIONS, CardBackId, ResilientImg } from './ShelemAssets';

interface MarketScreenProps {
  user: UserProfile;
  cardBack: CardBackId;
  soundEnabled: boolean;
  onSelectCardBack: (id: CardBackId) => void;
  onBuySkin: (skin: VipSkin) => void;
  onEquipSkin: (skinId: VipSkinId) => void;
  onBuyCoinPack: (coins: number, usdtCost: number, originRect?: DOMRect) => void;
  onBuyVipPack: (
    pack: MarketSduiVipPack,
    currency: 'COINS' | 'USDT',
    originRect?: DOMRect
  ) => Promise<void> | void;
  onWatchAdReward: (originRect?: DOMRect) => Promise<boolean>;
  onOpenFiatBuy: () => void;
  onEnsureSession: () => Promise<void>;
  onApplyWalletResponse: (res: WalletResponse) => void;
  onFlyCoins?: (originRect?: DOMRect, asset?: 'COINS' | 'USDT') => void;
  onRequestAuth: () => void;
}

const AD_UNAVAILABLE_MSG =
  'تبلیغی فعلاً برای دیدن وجود ندارد. لطفاً بعداً امتحان کنید یا از مارکت سکه بخرید.';

function buildFallbackMarketConfig(): ServerDrivenMarketConfig {
  return {
    schemaVersion: '1.0.0',
    updatedAt: Date.now(),
    title: 'مارکت و خرید سکه / توکر',
    subtitle: `هر ${formatCoins(COINS_PER_USDT)} سکه = ۱ توکر = ${toFa(DEFAULT_TOMAN_PER_USDT.toLocaleString())} تومان`,
    defaultTab: 'store',
    adRewardCoins: AD_REWARD_COINS,
    theme: {
      accentColor: '#f5d87d',
      highlightBg: 'rgba(20, 83, 64, 0.92)',
      bannerBorder: 'rgba(212, 175, 55, 0.45)',
    },
    tabs: {
      storeLabel: 'فروشگاه رسمی بازی',
      p2pLabel: 'بازار کاربران (P2P)',
      p2pEnabled: true,
    },
    banner: {
      visible: true,
      badge: 'پیشنهاد ویژه',
      title: 'شارژ مستقیم با درگاه شتاب یا توکر بدون کارمزد',
      subtitle: 'بسته‌های سکه و آیتم‌های عینک زنده از سرور مدیریت و به‌روزرسانی می‌شوند.',
      ctaLabel: 'شارژ ریالی شتاب',
      ctaAction: 'FIAT',
    },
    sections: [
      { id: 'banner', visible: true, order: 1 },
      { id: 'vip_packs', visible: true, order: 2, title: 'بسته‌های عضویت VIP (کارمزد ۱٪ میزها)' },
      { id: 'coin_packs', visible: true, order: 3, title: 'خرید سکه و توکر (نرخ رسمی)' },
      { id: 'ar_preview', visible: true, order: 4, title: 'تست زنده عینک روی دوربین' },
      { id: 'eyewear', visible: true, order: 5, title: 'عینک‌های زنده دوربین' },
      { id: 'card_backs', visible: true, order: 6, title: 'طرح‌های پشت ورق شلم' },
    ],
    vipPacks: [
      {
        id: 'vip_7d',
        title: 'بسته VIP هفتگی (۷ روزه)',
        days: 7,
        priceCoins: 500,
        priceUsdt: 0.5,
        perks: 'کارمزد میزها فقط ۱٪ به جای ۱۰٪ + نشان طلایی VIP',
      },
      {
        id: 'vip_30d',
        title: 'بسته VIP ماهانه (۳۰ روزه)',
        days: 30,
        priceCoins: 1500,
        priceUsdt: 1.5,
        badge: 'پرفروش',
        highlight: true,
        perks: 'کارمزد ۱٪ تمام میزهای سکه و توکر + نشان VIP طلایی',
      },
      {
        id: 'vip_90d',
        title: 'بسته VIP فصلی (۹۰ روزه)',
        days: 90,
        priceCoins: 3500,
        priceUsdt: 3.5,
        badge: 'به‌صرفه‌ترین',
        perks: '۹۰ روز کامل کارمزد ۱٪ + حداکثر صرفه‌جویی در میزها',
      },
    ],
    coinPacks: [
      { id: 'pack_sm', title: 'کیسه ۵۰۰ سکه', coins: 500, usdtCost: 0.5 },
      { id: 'pack_md', title: 'صندوق ۱,۰۰۰ سکه (۱ دلار)', coins: 1000, usdtCost: 1, badge: 'محبوب', highlight: true },
      { id: 'pack_lg', title: 'خزانه ۲,۵۰۰ سکه', coins: 2500, usdtCost: 2.5 },
      { id: 'pack_xl', title: 'گنجینه ۵,۰۰۰ سکه', coins: 5000, usdtCost: 5, badge: 'VIP' },
    ],
    skins: VIP_SKINS,
  };
}

export function MarketScreen({
  user,
  cardBack,
  soundEnabled,
  onSelectCardBack,
  onBuySkin,
  onEquipSkin,
  onBuyCoinPack,
  onBuyVipPack,
  onWatchAdReward,
  onOpenFiatBuy,
  onEnsureSession,
  onApplyWalletResponse,
  onFlyCoins,
  onRequestAuth,
}: MarketScreenProps) {
  const [sduiConfig, setSduiConfig] = useState<ServerDrivenMarketConfig>(() =>
    buildFallbackMarketConfig()
  );
  const [activeTab, setActiveTab] = useState<'store' | 'p2p'>('store');
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'ok' | 'warn'>('ok');
  const [checkingAd, setCheckingAd] = useState(false);

  // Live Exchange Rate (defaults to 1,000 coins = 1 USDT = 300,000 Toman)
  const [rateInfo, setRateInfo] = useState<PricingRateInfo>({
    coinsPerUsdt: COINS_PER_USDT,
    tomanPerUsdt: DEFAULT_TOMAN_PER_USDT,
    tomanPerCoin: DEFAULT_TOMAN_PER_USDT / COINS_PER_USDT,
    updatedAt: Date.now(),
    source: 'FIXED_CONFIG',
  });

  // P2P Order Book state
  const [orders, setOrders] = useState<P2POrder[]>([]);
  const [p2pFilter, setP2pFilter] = useState<'ALL' | 'SELL' | 'BUY'>('ALL');
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderSide, setOrderSide] = useState<'SELL' | 'BUY'>('SELL');
  const [orderAsset, setOrderAsset] = useState<'COINS' | 'USDT'>('COINS');
  const [orderAmount, setOrderAmount] = useState(500);
  const [orderUnitPrice, setOrderUnitPrice] = useState(275);
  const [orderNote, setOrderNote] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Eyewear-Only AR Live Camera Preview
  const [previewSkin, setPreviewSkin] = useState<VipSkinId>(user.activeSkin || 'gold_shades');
  const [previewCamOn, setPreviewCamOn] = useState(false);
  const [previewCamBusy, setPreviewCamBusy] = useState(false);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);

  const { transform: faceTransform, objectPosition: faceObjectPosition } = useFaceFramedVideo(
    previewVideoRef,
    previewCamOn,
    previewCanvasRef,
    previewSkin
  );

  const showNotice = (msg: string, tone: 'ok' | 'warn' = 'ok') => {
    setNotice(msg);
    setNoticeTone(tone);
  };

  useEffect(() => {
    setPreviewSkin(user.activeSkin || 'gold_shades');
  }, [user.activeSkin]);

  useEffect(() => {
    void fetchPricingRate()
      .then((data) => setRateInfo(data))
      .catch(() => {});
    void fetchMarketSduiConfig()
      .then((cfg) => {
        if (cfg && Array.isArray(cfg.sections)) {
          setSduiConfig(cfg);
          if (cfg.defaultTab === 'p2p' && cfg.tabs?.p2pEnabled) setActiveTab('p2p');
          else setActiveTab('store');
        }
      })
      .catch(() => {});
  }, []);

  const loadP2P = async () => {
    setLoadingOrders(true);
    try {
      const data = await fetchP2POrders();
      setOrders(data.orders || []);
    } catch {
      // keep existing list
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'p2p') {
      void loadP2P();
    }
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (previewStreamRef.current) {
        stopStreamSafely(previewStreamRef.current);
        previewStreamRef.current = null;
      }
    };
  }, []);

  const stopPreviewCamera = () => {
    if (previewStreamRef.current) {
      stopStreamSafely(previewStreamRef.current);
      previewStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setPreviewCamOn(false);
  };

  const startPreviewCamera = async () => {
    if (previewCamBusy) return;
    setPreviewCamBusy(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        showNotice('مرورگر در این حالت به دوربین دسترسی ندارد.', 'warn');
        return;
      }
      let stream: MediaStream | null = null;
      for (const c of [
        { video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } }, audio: false },
        { video: true, audio: false },
      ]) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(c);
          break;
        } catch (err) {
          const errName = (err as { name?: string })?.name;
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
            throw err;
          }
        }
      }
      if (!stream) {
        showNotice('دوربین روی این دستگاه شناسایی نشد.', 'warn');
        return;
      }
      if (previewStreamRef.current) stopStreamSafely(previewStreamRef.current);
      previewStreamRef.current = stream;
      setPreviewCamOn(true);
    } catch {
      showNotice('برای تست زنده فیلترها، مجوز دوربین را در مرورگر تایید کنید.', 'warn');
    } finally {
      setPreviewCamBusy(false);
    }
  };

  useEffect(() => {
    if (previewCamOn && previewStreamRef.current && previewVideoRef.current) {
      const vid = previewVideoRef.current;
      if (vid.srcObject !== previewStreamRef.current) {
        vid.srcObject = previewStreamRef.current;
      }
      vid.muted = true;
      vid.playsInline = true;
      void vid.play().catch(() => {});
    }
  }, [previewCamOn]);

  const handleSkinAction = (skin: VipSkin) => {
    setPreviewSkin(skin.id);
    const hasTrial =
      user.trialSkinId === skin.id &&
      typeof user.trialSkinExpiresAt === 'number' &&
      user.trialSkinExpiresAt > Date.now();
    const isOwned = user.ownedSkins.includes(skin.id) || skin.priceCoins === 0 || hasTrial;
    if (isOwned) {
      playUiTone('click', soundEnabled);
      onEquipSkin(skin.id);
      showNotice(`عینک «${skin.name}» روی دوربین و میز بازی فعال شد.`);
      return;
    }
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    if (user.coins < skin.priceCoins) {
      showNotice(`برای خرید «${skin.name}» به ${formatCoins(skin.priceCoins)} سکه نیاز دارید.`, 'warn');
      return;
    }
    playUiTone('coin', soundEnabled);
    onBuySkin(skin);
    showNotice(`عینک «${skin.name}» خریداری و روی دوربین فعال شد.`);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    setSubmittingOrder(true);
    try {
      await onEnsureSession();
      const res = await createP2POrderOnServer({
        side: orderSide,
        asset: orderAsset,
        amount: orderAmount,
        pricePerUnitToman: orderUnitPrice,
        note: orderNote.trim() || undefined,
      });
      if (typeof res.coins === 'number' && typeof res.usdt === 'number' && Array.isArray(res.transactions)) {
        onApplyWalletResponse({
          coins: res.coins,
          usdt: res.usdt,
          transactions: res.transactions,
        });
      }
      setOrders(res.orders || []);
      setShowOrderForm(false);
      setOrderNote('');
      playUiTone('win', soundEnabled);
      showNotice(
        orderSide === 'SELL'
          ? 'آگهی فروش با قفل موجودی در امانت سرور ثبت شد.'
          : 'سفارش شما با موفقیت در بازار کاربران ثبت شد.'
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'خطا در ثبت سفارش', 'warn');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleAcceptOrder = async (order: P2POrder, originRect?: DOMRect) => {
    if (user.isGuest) {
      onRequestAuth();
      return;
    }
    try {
      await onEnsureSession();
      const res = await acceptP2POrderOnServer(order.id);
      onApplyWalletResponse(res);
      setOrders(res.orders || []);
      playUiTone('coin', soundEnabled);
      onFlyCoins?.(originRect, order.asset);
      showNotice(
        `معامله ${formatCoins(order.amount)} ${order.asset === 'COINS' ? 'سکه' : 'توکر'} با موفقیت انجام شد.`
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'خطا در انجام معامله', 'warn');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await onEnsureSession();
      const res = await cancelP2POrderOnServer(orderId);
      if (typeof res.coins === 'number' && typeof res.usdt === 'number' && Array.isArray(res.transactions)) {
        onApplyWalletResponse({
          coins: res.coins,
          usdt: res.usdt,
          transactions: res.transactions,
        });
      }
      setOrders(res.orders || []);
      showNotice('آگهی شما لغو شد و موجودی قفل‌شده آزاد گردید.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'خطا در لغو آگهی', 'warn');
    }
  };

  const serverSkins = sduiConfig.skins?.length ? sduiConfig.skins : VIP_SKINS;
  const activePreviewMeta = serverSkins.find((s) => s.id === previewSkin) || serverSkins[0];
  const filteredOrders = orders.filter((o) => (p2pFilter === 'ALL' ? true : o.side === p2pFilter));
  const officialCoinToman = Math.round(rateInfo.tomanPerCoin);
  const orderedSections = [...(sduiConfig.sections || [])]
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);
  const adCoinsAmount = sduiConfig.adRewardCoins || AD_REWARD_COINS;

  return (
    <div className="space-y-3.5">
      {/* Header + Ad Button (Server-Driven) */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1
            className="text-lg font-extrabold"
            style={{ color: sduiConfig.theme?.accentColor || '#f5d87d' }}
          >
            {sduiConfig.title}
          </h1>
          <p className="text-[11px] text-[#d9c79b]/85 tabular-nums">
            هر {formatCoins(rateInfo.coinsPerUsdt)} سکه = ۱ توکر = {toFa(rateInfo.tomanPerUsdt.toLocaleString())} تومان
          </p>
        </div>

        <button
          type="button"
          disabled={checkingAd}
          onClick={async (e) => {
            if (user.isGuest) {
              onRequestAuth();
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            setCheckingAd(true);
            try {
              const ok = await onWatchAdReward(rect);
              if (ok) {
                playUiTone('coin', soundEnabled);
                showNotice(`${formatCoins(adCoinsAmount)} سکه پاداش تماشای تبلیغ به حساب شما اضافه شد.`);
              } else {
                showNotice(AD_UNAVAILABLE_MSG, 'warn');
              }
            } catch {
              showNotice(AD_UNAVAILABLE_MSG, 'warn');
            } finally {
              setCheckingAd(false);
            }
          }}
          className="royal-btn-emerald px-2.5 py-2 rounded-xl text-[10px] font-bold text-white flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
        >
          <PlayCircle className="w-3.5 h-3.5" />
          <span>{checkingAd ? '...' : `+${formatCoins(adCoinsAmount)} سکه`}</span>
        </button>
      </div>

      {/* Main Mode Tabs: Official Store vs User P2P Order Book */}
      <div
        className={`grid gap-1.5 p-1 rounded-2xl bg-[#041812] border border-[#d4af37]/30 ${
          sduiConfig.tabs?.p2pEnabled ? 'grid-cols-2' : 'grid-cols-1'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            playUiTone('click', soundEnabled);
            setActiveTab('store');
          }}
          className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            activeTab === 'store'
              ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/45'
              : 'text-[#d9c79b]/75'
          }`}
        >
          <Store className="w-3.5 h-3.5" />
          <span>{sduiConfig.tabs?.storeLabel || 'فروشگاه رسمی بازی'}</span>
        </button>

        {sduiConfig.tabs?.p2pEnabled && (
          <button
            type="button"
            onClick={() => {
              playUiTone('click', soundEnabled);
              setActiveTab('p2p');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'p2p'
                ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/45'
                : 'text-[#d9c79b]/75'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{sduiConfig.tabs?.p2pLabel || 'بازار کاربران (P2P)'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs border ${
            noticeTone === 'warn'
              ? 'bg-amber-950/90 border-amber-400/50 text-amber-100'
              : 'bg-emerald-950/90 border-[#f5d87d]/45 text-emerald-200'
          }`}
        >
          {notice}
        </div>
      )}

      {activeTab === 'store' ? (
        <>
          {orderedSections.map((sec) => {
            const renderSection = (id: MarketSduiSectionId) => {
              if (id === 'banner') {
                if (!sduiConfig.banner?.visible) return null;
                return (
                  <section
                    key="banner"
                    className="rounded-2xl p-3.5 space-y-2 shadow-lg"
                    style={{
                      background: sduiConfig.theme?.highlightBg || 'rgba(20, 83, 64, 0.92)',
                      border: `1px solid ${sduiConfig.theme?.bannerBorder || 'rgba(212, 175, 55, 0.45)'}`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        {sduiConfig.banner.badge && (
                          <span className="inline-block px-2 py-0.5 rounded-full bg-[#f5d87d]/20 border border-[#f5d87d]/45 text-[9.5px] font-black text-[#f5d87d]">
                            {sduiConfig.banner.badge}
                          </span>
                        )}
                        <div className="text-xs font-extrabold text-[#ffe6ac]">
                          {sduiConfig.banner.title}
                        </div>
                        <div className="text-[10.5px] text-[#d9c79b]/85 leading-relaxed">
                          {sduiConfig.banner.subtitle}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (sduiConfig.banner.ctaAction === 'P2P' && sduiConfig.tabs?.p2pEnabled) {
                            setActiveTab('p2p');
                          } else {
                            onOpenFiatBuy();
                          }
                        }}
                        className="royal-btn-gold px-3 py-1.5 rounded-xl text-[10.5px] font-extrabold text-[#211404] shrink-0 cursor-pointer"
                      >
                        {sduiConfig.banner.ctaLabel}
                      </button>
                    </div>
                  </section>
                );
              }

              if (id === 'vip_packs') {
                const vipList = sduiConfig.vipPacks?.length
                  ? sduiConfig.vipPacks
                  : buildFallbackMarketConfig().vipPacks || [];
                const vipDaysLeft =
                  user.isVip && user.vipExpiresAt && user.vipExpiresAt > Date.now()
                    ? Math.max(1, Math.ceil((user.vipExpiresAt - Date.now()) / 86400_000))
                    : 0;
                return (
                  <section key="vip_packs" className="royal-panel rounded-2xl p-3.5 space-y-2.5 border border-[#f5d87d]/45">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Crown className="w-4 h-4 text-[#f5d87d]" />
                        <h2 className="text-sm font-extrabold text-[#f5eedc]">
                          {sec.title || 'بسته‌های عضویت VIP'}
                        </h2>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-black ${
                          user.isVip
                            ? 'bg-emerald-500/20 text-[#7ef3cf] border border-[#2dd4bf]/45'
                            : 'bg-[#f5d87d]/15 text-[#f5d87d] border border-[#f5d87d]/40'
                        }`}
                      >
                        {user.isVip
                          ? vipDaysLeft > 0
                            ? `VIP فعال · ${toFa(vipDaysLeft)} روز`
                            : 'VIP فعال'
                          : 'کارمزد ۱٪ میزها'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {vipList.map((pack) => (
                        <div
                          key={pack.id}
                          className={`rounded-xl bg-[#06221b] p-3 space-y-2 border ${
                            pack.highlight ? 'border-[#f5d87d]/65' : 'border-[#d4af37]/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-extrabold text-[#fff3cc] truncate">
                                  {pack.title}
                                </span>
                                {pack.badge && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#f5d87d]/20 text-[#f5d87d] text-[9px] font-black shrink-0">
                                    {pack.badge}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#7ef3cf]/90 mt-0.5">
                                {pack.perks || `کارمزد ۱٪ در تمام میزها به مدت ${toFa(pack.days)} روز`}
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={async (e) => {
                                if (user.isGuest) {
                                  onRequestAuth();
                                  return;
                                }
                                if (user.coins < pack.priceCoins) {
                                  showNotice(
                                    `برای خرید با سکه به ${formatCoins(pack.priceCoins)} سکه نیاز دارید.`,
                                    'warn'
                                  );
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                try {
                                  await onBuyVipPack(pack, 'COINS', rect);
                                  playUiTone('win', soundEnabled);
                                  showNotice(`${pack.title} با موفقیت فعال شد! کارمزد میزهای شما ۱٪ شد.`);
                                } catch (err) {
                                  showNotice(err instanceof Error ? err.message : 'خطا در خرید بسته VIP', 'warn');
                                }
                              }}
                              className="royal-btn-gold py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold text-[#211404] cursor-pointer flex items-center justify-center gap-1 tabular-nums"
                            >
                              <Coins className="w-3.5 h-3.5" />
                              <span>{formatCoins(pack.priceCoins)} سکه</span>
                            </button>
                            <button
                              type="button"
                              onClick={async (e) => {
                                if (user.isGuest) {
                                  onRequestAuth();
                                  return;
                                }
                                if (user.usdt < pack.priceUsdt) {
                                  showNotice(
                                    `برای خرید با توکر به ${formatUsdt(pack.priceUsdt)} توکر نیاز دارید.`,
                                    'warn'
                                  );
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                try {
                                  await onBuyVipPack(pack, 'USDT', rect);
                                  playUiTone('win', soundEnabled);
                                  showNotice(`${pack.title} با موفقیت فعال شد! کارمزد میزهای شما ۱٪ شد.`);
                                } catch (err) {
                                  showNotice(err instanceof Error ? err.message : 'خطا در خرید بسته VIP', 'warn');
                                }
                              }}
                              className="royal-btn-emerald py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold text-white cursor-pointer flex items-center justify-center gap-1 tabular-nums"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>{formatUsdt(pack.priceUsdt)} توکر</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              }

              if (id === 'coin_packs') {
                return (
                  <section key="coin_packs" className="royal-panel rounded-2xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Coins className="w-4 h-4 text-[#f5d87d]" />
                        <h2 className="text-sm font-extrabold text-[#f5eedc]">
                          {sec.title || 'خرید سکه و توکر (نرخ رسمی)'}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenFiatBuy}
                        className="px-2.5 py-1 rounded-lg bg-[#0d352a] border border-[#d4af37]/40 text-[10px] font-bold text-[#f5d87d] flex items-center gap-1 cursor-pointer"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>درگاه شتاب</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {sduiConfig.coinPacks.map((pack) => {
                        const tomanCost = Math.round(pack.coins * rateInfo.tomanPerCoin);
                        return (
                          <div
                            key={pack.id}
                            className={`rounded-xl bg-[#06221b] p-3 flex items-center justify-between gap-2 border ${
                              pack.highlight ? 'border-[#f5d87d]/60' : 'border-[#d4af37]/25'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <div className="text-xs font-bold text-[#f5eedc] truncate">
                                  {pack.title}
                                </div>
                                {pack.badge && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#f5d87d]/20 text-[#f5d87d] text-[9px] font-black shrink-0">
                                    {pack.badge}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#d9c79b]/80 tabular-nums mt-0.5">
                                معادل {toFa(tomanCost.toLocaleString())} تومان
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                if (user.isGuest) {
                                  onRequestAuth();
                                  return;
                                }
                                if (user.usdt < pack.usdtCost) {
                                  showNotice(
                                    'موجودی توکر کافی نیست. از درگاه شتاب یا بازار P2P تهیه کنید.',
                                    'warn'
                                  );
                                  return;
                                }
                                playUiTone('coin', soundEnabled);
                                onBuyCoinPack(
                                  pack.coins,
                                  pack.usdtCost,
                                  e.currentTarget.getBoundingClientRect()
                                );
                                showNotice(`${formatCoins(pack.coins)} سکه به کیف پول اضافه شد.`);
                              }}
                              className="royal-btn-gold px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer flex items-center gap-1 tabular-nums"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>{formatUsdt(pack.usdtCost)} توکر</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              }

              if (id === 'ar_preview') {
                return (
                  <section key="ar_preview" className="royal-panel rounded-2xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-[#2dd4bf]" />
                        <h2 className="text-sm font-extrabold text-[#f5eedc]">
                          {sec.title || 'تست زنده عینک روی دوربین'}
                        </h2>
                      </div>
                      <button
                        type="button"
                        disabled={previewCamBusy}
                        onClick={() => {
                          playUiTone('click', soundEnabled);
                          if (previewCamOn) stopPreviewCamera();
                          else void startPreviewCamera();
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                          previewCamOn ? 'royal-btn-ruby text-white' : 'royal-btn-emerald text-white'
                        }`}
                      >
                        {previewCamOn ? (
                          <>
                            <CameraOff className="w-3.5 h-3.5" />
                            <span>بستن دوربین</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-3.5 h-3.5" />
                            <span>{previewCamBusy ? 'در حال اتصال...' : 'تست با دوربین من'}</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-col items-center gap-2.5">
                      <div className="relative w-40 h-40 rounded-full overflow-hidden border-2 border-[#f5d87d]/80 bg-[#041812] shadow-[0_6px_22px_rgba(0,0,0,0.55)] ar-preview-stage">
                        {previewCamOn ? (
                          <>
                            <video
                              ref={previewVideoRef}
                              autoPlay
                              playsInline
                              muted
                              style={{ transform: faceTransform, objectPosition: faceObjectPosition }}
                              onLoadedMetadata={(e) => {
                                void e.currentTarget.play().catch(() => {});
                              }}
                            />
                            <canvas
                              ref={previewCanvasRef}
                              className="ar-overlay-canvas"
                              style={{ transform: faceTransform }}
                            />
                          </>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center gap-2">
                            <AvatarPortrait
                              src={user.avatarUrl || '/assets/av-me.jpg'}
                              name={user.displayName}
                              isVip={user.isVip}
                              skin={previewSkin}
                              size="lg"
                            />
                            <span className="text-[10px] text-[#d9c79b]/85 leading-tight">
                              برای دیدن عینک روی صورت خودتان دوربین را روشن کنید
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="text-center">
                        <div className="text-xs font-extrabold text-[#f5d87d]">
                          {activePreviewMeta.name}
                        </div>
                        <div className="text-[10px] text-[#d9c79b]/75 mt-0.5">
                          {activePreviewMeta.description}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              }

              if (id === 'eyewear') {
                return (
                  <section key="eyewear" className="space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      <Crown className="w-4 h-4 text-[#f5d87d]" />
                      <h2 className="text-sm font-extrabold text-[#f5eedc]">
                        {sec.title || 'عینک‌های زنده دوربین'}
                      </h2>
                    </div>

                    <div className="space-y-2">
                      {serverSkins.map((skin) => {
                        const hasTrial =
                          user.trialSkinId === skin.id &&
                          typeof user.trialSkinExpiresAt === 'number' &&
                          user.trialSkinExpiresAt > Date.now();
                        const owned =
                          user.ownedSkins.includes(skin.id) || skin.priceCoins === 0 || hasTrial;
                        const active = user.activeSkin === skin.id;

                        return (
                          <div
                            key={skin.id}
                            onClick={() => setPreviewSkin(skin.id)}
                            className={`royal-panel rounded-2xl p-3 flex items-center justify-between gap-3 cursor-pointer ${
                              active
                                ? 'border-[#2dd4bf]'
                                : previewSkin === skin.id
                                ? 'border-[#f5d87d]/70'
                                : ''
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <AvatarPortrait
                                src={user.avatarUrl || '/assets/av-me.jpg'}
                                name={skin.name}
                                isVip={skin.vipOnly}
                                skin={skin.id}
                                size="md"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <h3 className="text-xs font-bold text-[#f5eedc] truncate">
                                    {skin.name}
                                  </h3>
                                  {skin.vipOnly && (
                                    <Sparkles className="w-3 h-3 text-[#f5d87d] shrink-0" />
                                  )}
                                  {skin.badge && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#2dd4bf]/20 text-[#7ef3cf] text-[9px] font-bold shrink-0">
                                      {skin.badge}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#d9c79b]/75 line-clamp-1">
                                  {skin.description}
                                </p>
                                <div className="text-[11px] font-bold text-[#f5d87d] tabular-nums mt-0.5">
                                  {hasTrial
                                    ? 'هدیه گردونه (۷ روزه)'
                                    : skin.priceCoins === 0
                                    ? 'رایگان'
                                    : `${formatCoins(skin.priceCoins)} سکه (${formatUsdt(
                                        skin.priceCoins / COINS_PER_USDT
                                      )} توکر)`}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSkinAction(skin);
                              }}
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer flex items-center gap-1 shrink-0 ${
                                active
                                  ? 'bg-[#2dd4bf]/20 border border-[#2dd4bf] text-[#2dd4bf]'
                                  : owned
                                  ? 'royal-btn-navy text-white'
                                  : 'royal-btn-gold'
                              }`}
                            >
                              {active ? (
                                <>
                                  <Check className="w-3 h-3" /> فعال
                                </>
                              ) : owned ? (
                                'انتخاب'
                              ) : (
                                'خرید'
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              }

              return (
                <section key="card_backs" className="royal-panel rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center gap-1.5">
                    <ShoppingBag className="w-4 h-4 text-[#f5d87d]" />
                    <h2 className="text-sm font-extrabold text-[#f5eedc]">
                      {sec.title || 'طرح‌های پشت ورق شلم'}
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {CARD_BACK_OPTIONS.map((opt) => {
                      const selected = cardBack === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            playUiTone('click', soundEnabled);
                            onSelectCardBack(opt.id);
                            showNotice(`طرح پشت کارت «${opt.label}» انتخاب شد.`);
                          }}
                          className={`rounded-xl p-2 border flex items-center gap-2.5 cursor-pointer transition-all text-right ${
                            selected
                              ? 'border-[#f5d87d] bg-[#d4af37]/15'
                              : 'border-white/10 bg-[#06221b] hover:border-[#d4af37]/50'
                          }`}
                        >
                          <ResilientImg
                            src={opt.src}
                            alt={opt.label}
                            className="w-10 h-14 object-cover rounded-md shrink-0 shadow"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#f5eedc] truncate">
                              {opt.label}
                            </div>
                            <div className="text-[10px] text-[#2dd4bf] font-bold mt-0.5">
                              {selected ? 'انتخاب‌شده' : 'استفاده'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            };
            return renderSection(sec.id);
          })}
        </>
      ) : (
        /* TAB 2: P2P USER ORDER BOOK */
        <section className="space-y-3">
          <div className="royal-emerald-panel rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-[#f5d87d] flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[#2dd4bf]" />
                  <span>درخواست‌های خرید و فروش کاربران</span>
                </div>
                <div className="text-[10px] text-[#d9c79b]/85 mt-0.5 tabular-nums">
                  نرخ مرجع بازی: هر سکه {toFa(officialCoinToman)} تومان · هر توکر{' '}
                  {toFa(rateInfo.tomanPerUsdt.toLocaleString())} تومان
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  playUiTone('click', soundEnabled);
                  setShowOrderForm((p) => !p);
                }}
                className="royal-btn-gold px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-[#211404] flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ثبت آگهی</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'همه آگهی‌ها' },
                  { id: 'SELL', label: 'فروشندگان' },
                  { id: 'BUY', label: 'خریداران' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setP2pFilter(f.id)}
                  className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                    p2pFilter === f.id
                      ? 'bg-[#2dd4bf]/20 border-[#2dd4bf] text-[#2dd4bf]'
                      : 'bg-[#041812] border-white/10 text-[#d9c79b]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {showOrderForm && (
            <form onSubmit={handleCreateOrder} className="royal-panel rounded-2xl p-3.5 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-1.5">
                {(['SELL', 'BUY'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setOrderSide(s)}
                    className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                      orderSide === s
                        ? s === 'SELL'
                          ? 'bg-amber-500/25 border border-amber-400 text-amber-200'
                          : 'bg-emerald-500/25 border border-emerald-400 text-emerald-200'
                        : 'bg-[#041812] border border-white/10 text-[#d9c79b]'
                    }`}
                  >
                    {s === 'SELL' ? 'آگهی فروش' : 'درخواست خرید'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {(['COINS', 'USDT'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => {
                      setOrderAsset(a);
                      setOrderAmount(a === 'COINS' ? 500 : 2);
                      setOrderUnitPrice(
                        a === 'COINS' ? Math.max(100, officialCoinToman - 25) : Math.max(100000, rateInfo.tomanPerUsdt - 12000)
                      );
                    }}
                    className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                      orderAsset === a
                        ? 'bg-[#145340] text-[#f5d87d] border border-[#d4af37]/40'
                        : 'bg-[#041812] text-[#d9c79b]'
                    }`}
                  >
                    {a === 'COINS' ? 'سکه' : 'توکر (TJOKER)'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-[#d9c79b] mb-1">
                    تعداد ({orderAsset === 'COINS' ? 'سکه' : 'توکر'})
                  </label>
                  <input
                    type="number"
                    min={orderAsset === 'COINS' ? 50 : 1}
                    step={orderAsset === 'COINS' ? 50 : 0.5}
                    value={orderAmount}
                    onChange={(e) => setOrderAmount(Number(e.target.value))}
                    className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-2.5 py-1.5 text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#d9c79b] mb-1">
                    قیمت هر واحد (تومان)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={orderUnitPrice}
                    onChange={(e) => setOrderUnitPrice(Number(e.target.value))}
                    className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-2.5 py-1.5 text-white tabular-nums"
                  />
                </div>
              </div>

              <input
                type="text"
                value={orderNote}
                onChange={(e) => setOrderNote(e.target.value)}
                placeholder="توضیح کوتاه (اختیاری)"
                className="w-full rounded-xl bg-[#041812] border border-[#d4af37]/30 px-3 py-1.5 text-white"
              />

              <div className="flex items-center justify-between text-[11px] text-[#f5d87d]">
                <span>مبلغ کل معامله:</span>
                <b className="tabular-nums">
                  {toFa(Math.round(orderAmount * orderUnitPrice).toLocaleString())} تومان
                </b>
              </div>

              <button
                type="submit"
                disabled={submittingOrder}
                className="w-full royal-btn-emerald py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {submittingOrder ? 'در حال ثبت...' : 'انتشار آگهی در بازار کاربران'}
              </button>
            </form>
          )}

          {loadingOrders ? (
            <div className="royal-panel rounded-2xl p-6 text-center text-xs text-[#d9c79b]">
              در حال دریافت لیست آگهی‌های فعال...
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="royal-panel rounded-2xl p-6 text-center text-xs text-[#d9c79b]">
              آگهی فعالی در این دسته وجود ندارد.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredOrders.map((order) => {
                const isMine = order.sellerUserId === user.id || order.sellerHandle === user.handle;
                return (
                  <div
                    key={order.id}
                    className="royal-panel rounded-2xl p-3 space-y-2 border border-[#d4af37]/25"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                              order.side === 'SELL'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {order.side === 'SELL' ? 'فروش' : 'خرید'}
                          </span>
                          <span className="text-xs font-extrabold text-[#f5eedc]">
                            {order.asset === 'COINS'
                              ? `${formatCoins(order.amount)} سکه`
                              : `${formatUsdt(order.amount)} توکر`}
                          </span>
                          {order.discountPercent > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#2dd4bf]/20 text-[#2dd4bf] text-[9px] font-bold">
                              {toFa(order.discountPercent)}٪ ارزان‌تر
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#a9c2dc] mt-0.5">
                          توسط {order.sellerName} ·{' '}
                          <span className="font-mono" dir="ltr">
                            {order.sellerHandle}
                          </span>
                        </div>
                      </div>

                      <div className="text-left shrink-0 tabular-nums">
                        <div className="text-xs font-black text-[#f5d87d]">
                          {toFa(order.totalPriceToman.toLocaleString())} ت
                        </div>
                        <div className="text-[9px] text-[#d9c79b]/75">
                          هر واحد: {toFa(order.pricePerUnitToman.toLocaleString())} ت
                        </div>
                      </div>
                    </div>

                    {order.note && (
                      <div className="text-[10px] text-[#d9c79b]/85 bg-black/25 rounded-lg px-2.5 py-1">
                        {order.note}
                      </div>
                    )}

                    <div className="flex justify-end">
                      {isMine ? (
                        <button
                          type="button"
                          onClick={() => void handleCancelOrder(order.id)}
                          className="px-3 py-1.5 rounded-xl bg-rose-950/70 border border-rose-400/40 text-[10px] font-bold text-rose-200 flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>لغو آگهی من</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) =>
                            void handleAcceptOrder(order, e.currentTarget.getBoundingClientRect())
                          }
                          className="royal-btn-gold px-3.5 py-1.5 rounded-xl text-[11px] font-extrabold text-[#211404] cursor-pointer"
                        >
                          {order.side === 'SELL' ? 'خرید فوری' : 'فروش به این کاربر'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
