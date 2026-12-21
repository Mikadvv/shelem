import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  acceptP2POrder,
  buyMarketSkin,
  buyVipPackage,
  cancelP2POrder,
  createP2POrder,
  fetchMarketConfig,
  fetchP2POrders,
  type MarketConfigResponse,
  type P2POrderItem,
  updateActiveSkin,
} from '../api/client';
import { CARD_BACK_OPTIONS, uiAsset, VIP_SKINS, type CardBackId } from '../data/tables';
import { formatCoins, formatUsdt, toFa } from '../theme';
import type { TransactionItem, UserAccount, VipSkinId } from '../types';

interface MarketScreenProps {
  user: UserAccount;
  cardBack: CardBackId;
  onSelectCardBack: (id: CardBackId) => void;
  onOpenWallet: (tab: 'fiat' | 'deposit' | 'exchange' | 'transfer') => void;
  onAccountUpdated: (partial: Partial<UserAccount>) => void;
  onWalletUpdated: (coins: number, usdt: number, txs: TransactionItem[]) => void;
}

const FALLBACK_VIP = [
  { id: 'vip_7d', title: 'بسته VIP هفتگی (۷ روزه)', days: 7, priceCoins: 500, priceUsdt: 0.5, badge: '' },
  { id: 'vip_30d', title: 'بسته VIP ماهانه (۳۰ روزه)', days: 30, priceCoins: 1500, priceUsdt: 1.5, badge: 'پرفروش' },
  { id: 'vip_90d', title: 'بسته VIP فصلی (۹۰ روزه)', days: 90, priceCoins: 3500, priceUsdt: 3.5, badge: 'به‌صرفه‌ترین' },
];

const FALLBACK_COINS = [
  { id: 'pack_sm', title: 'کیسه ۵۰۰ سکه', coins: 500, usdtCost: 0.5, badge: '' },
  { id: 'pack_md', title: 'صندوق ۱,۰۰۰ سکه (۱ دلار)', coins: 1000, usdtCost: 1, badge: 'محبوب' },
  { id: 'pack_lg', title: 'خزانه ۲,۵۰۰ سکه', coins: 2500, usdtCost: 2.5, badge: '' },
  { id: 'pack_xl', title: 'گنجینه ۵,۰۰۰ سکه', coins: 5000, usdtCost: 5, badge: 'VIP' },
];

const FALLBACK_SKINS = VIP_SKINS;

export function MarketScreen({
  user,
  cardBack,
  onSelectCardBack,
  onOpenWallet,
  onAccountUpdated,
  onWalletUpdated,
}: MarketScreenProps) {
  const [activeTab, setActiveTab] = useState<'store' | 'p2p'>('store');
  const [config, setConfig] = useState<MarketConfigResponse | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgErr, setMsgErr] = useState(false);

  // P2P Order Book state
  const [orders, setOrders] = useState<P2POrderItem[]>([]);
  const [p2pFilter, setP2pFilter] = useState<'ALL' | 'SELL' | 'BUY'>('ALL');
  const [loadingP2P, setLoadingP2P] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [orderSide, setOrderSide] = useState<'SELL' | 'BUY'>('SELL');
  const [orderAsset, setOrderAsset] = useState<'COINS' | 'USDT'>('COINS');
  const [orderAmount, setOrderAmount] = useState('500');
  const [orderUnitPrice, setOrderUnitPrice] = useState('275');
  const [orderNote, setOrderNote] = useState('');

  const showNotice = (text: string, isErr = false) => {
    setMsg(text);
    setMsgErr(isErr);
  };

  useEffect(() => {
    fetchMarketConfig().then(setConfig).catch(() => {});
  }, []);

  const loadP2P = async () => {
    setLoadingP2P(true);
    try {
      const res = await fetchP2POrders();
      setOrders(res.orders || []);
    } catch {
      // keep existing
    } finally {
      setLoadingP2P(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'p2p') void loadP2P();
  }, [activeTab]);

  const vipPacks = config?.vipPacks?.length ? config.vipPacks : FALLBACK_VIP;
  const coinPacks = config?.coinPacks?.length ? config.coinPacks : FALLBACK_COINS;
  const skins = config?.skins?.length ? config.skins : FALLBACK_SKINS;

  const buyVip = async (packageId: string, currency: 'COINS' | 'USDT') => {
    setBusyKey(`vip_${packageId}_${currency}`);
    setMsg(null);
    try {
      const res = await buyVipPackage({ packageId, currency });
      onAccountUpdated({ isVip: res.isVip, vipExpiresAt: res.vipExpiresAt });
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      showNotice('عضویت VIP با موفقیت فعال شد! کارمزد میزها فقط ۱٪.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'خطا در خرید VIP', true);
    } finally {
      setBusyKey(null);
    }
  };

  const buyOrEquipSkin = async (skinId: VipSkinId, skinName: string, isUnlocked: boolean) => {
    setBusyKey(`skin_${skinId}`);
    setMsg(null);
    try {
      if (isUnlocked) {
        const res = await updateActiveSkin({ activeSkin: skinId });
        onAccountUpdated({
          activeSkin: res.activeSkin,
          ownedSkins: res.ownedSkins,
        });
        showNotice(`عینک «${skinName}» روی دوربین شما فعال شد و برای همه دیده می‌شود.`);
      } else {
        const res = await buyMarketSkin({ skinId, skinName });
        onAccountUpdated({
          activeSkin: res.activeSkin || skinId,
          ownedSkins: res.ownedSkins,
        });
        onWalletUpdated(res.coins, res.usdt, res.transactions || []);
        showNotice(`آیتم «${skinName}» خریداری و روی دوربین فعال شد.`);
      }
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'خطا در فعال‌سازی اسکین', true);
    } finally {
      setBusyKey(null);
    }
  };

  const submitP2POrder = async () => {
    const amount = Number(orderAmount);
    const price = Number(orderUnitPrice);
    if (!amount || amount <= 0 || !price || price <= 0) {
      showNotice('مقدار و قیمت واحد را صحیح وارد کنید.', true);
      return;
    }
    setBusyKey('p2p_create');
    try {
      const res = await createP2POrder({
        side: orderSide,
        asset: orderAsset,
        amount,
        pricePerUnitToman: price,
        note: orderNote.trim() || undefined,
      });
      setOrders(res.orders || []);
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      setShowOrderForm(false);
      setOrderNote('');
      showNotice('آگهی شما با موفقیت در بازار P2P ثبت شد.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'خطا در ثبت سفارش', true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAcceptOrder = async (orderId: string) => {
    setBusyKey(`p2p_acc_${orderId}`);
    try {
      const res = await acceptP2POrder(orderId);
      setOrders(res.orders || []);
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      showNotice('معامله P2P با موفقیت انجام شد.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'خطا در انجام معامله', true);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setBusyKey(`p2p_can_${orderId}`);
    try {
      const res = await cancelP2POrder(orderId);
      setOrders(res.orders || []);
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      showNotice('سفارش لغو و موجودی امانت آزاد شد.');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'خطا در لغو سفارش', true);
    } finally {
      setBusyKey(null);
    }
  };

  const filteredOrders = orders.filter((o) => (p2pFilter === 'ALL' ? true : o.side === p2pFilter));

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {/* Title */}
      <View style={styles.titleRow}>
        <Text style={styles.rateTag}>هر ۱,۰۰۰ سکه = ۱ تتر</Text>
        <Text style={styles.pageTitle}>مارکت و خرید سکه / تتر</Text>
      </View>

      {/* 2 Top Tabs matching web MarketScreen */}
      <View style={styles.topTabs}>
        <TouchableOpacity
          onPress={() => setActiveTab('p2p')}
          style={[styles.topTab, activeTab === 'p2p' && styles.topTabOn]}
        >
          <Text style={[styles.topTabText, activeTab === 'p2p' && { color: '#7ef3cf' }]}>
            بازار کاربران (P2P)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab('store')}
          style={[styles.topTab, activeTab === 'store' && styles.topTabOnGold]}
        >
          <Text style={[styles.topTabText, activeTab === 'store' && { color: '#f5d87d' }]}>
            فروشگاه رسمی بازی
          </Text>
        </TouchableOpacity>
      </View>

      {msg ? (
        <View style={[styles.notice, msgErr && styles.noticeErr]}>
          <Text style={[styles.noticeText, msgErr && { color: '#fca5a5' }]}>{msg}</Text>
        </View>
      ) : null}

      {activeTab === 'store' ? (
        <>
          {/* Promo Banner */}
          <View style={styles.promoBanner}>
            <TouchableOpacity onPress={() => onOpenWallet('fiat')} style={styles.promoCta}>
              <Text style={styles.promoCtaText}>شارژ ریالی شتاب</Text>
            </TouchableOpacity>
            <View style={{ flex: 1, alignItems: 'flex-end', gap: 3 }}>
              <View style={styles.promoBadge}>
                <Text style={styles.promoBadgeText}>پیشنهاد ویژه</Text>
              </View>
              <Text style={styles.promoTitle}>شارژ مستقیم با درگاه شتاب یا تتر بدون کارمزد</Text>
              <Text style={styles.promoSub}>بسته‌های سکه و آیتم‌های عینک زنده از سرور مدیریت می‌شوند.</Text>
            </View>
          </View>

          {/* VIP Packs */}
          <Text style={styles.sectionTitle}>👑 بسته‌های عضویت VIP (کارمزد ۱٪ میزها)</Text>
          {vipPacks.map((pack) => (
            <View key={pack.id} style={[styles.card, pack.badge === 'پرفروش' && styles.cardHighlight]}>
              <View style={styles.cardHead}>
                {pack.badge ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{pack.badge}</Text>
                  </View>
                ) : (
                  <View />
                )}
                <Text style={styles.cardTitle}>{pack.title}</Text>
              </View>
              <Text style={styles.cardSub}>کارمزد ۱٪ تمام میزها + نشان طلایی VIP در پروفایل و سر میز</Text>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  disabled={Boolean(busyKey)}
                  onPress={() => void buyVip(pack.id, 'USDT')}
                  style={styles.tealBtn}
                >
                  {busyKey === `vip_${pack.id}_USDT` ? (
                    <ActivityIndicator size="small" color="#041812" />
                  ) : (
                    <Text style={styles.tealBtnText}>{formatUsdt(pack.priceUsdt)} تتر</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={Boolean(busyKey)}
                  onPress={() => void buyVip(pack.id, 'COINS')}
                  style={styles.goldBtn}
                >
                  {busyKey === `vip_${pack.id}_COINS` ? (
                    <ActivityIndicator size="small" color="#2b1803" />
                  ) : (
                    <Text style={styles.goldBtnText}>{formatCoins(pack.priceCoins)} سکه</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ))}

          {/* Coin Packs */}
          <Text style={styles.sectionTitle}>🪙 خرید سکه و تتر (نرخ رسمی)</Text>
          <View style={styles.grid2}>
            {coinPacks.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => onOpenWallet('exchange')}
                style={[styles.packCard, p.badge === 'محبوب' && styles.cardHighlight]}
              >
                {p.badge ? (
                  <View style={styles.packBadge}>
                    <Text style={styles.badgeText}>{p.badge}</Text>
                  </View>
                ) : null}
                <Image source={{ uri: uiAsset('/ui-s/s-chip-gold.png'), cache: 'force-cache' }} style={styles.packCoin} resizeMode="contain" />
                <Text style={styles.packTitle}>{p.title}</Text>
                <Text style={styles.packCoins}>{formatCoins(p.coins)} سکه</Text>
                <View style={styles.packPriceBtn}>
                  <Text style={styles.packPriceText}>{formatUsdt(p.usdtCost)} تتر</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Eyewear Skins */}
          <Text style={styles.sectionTitle}>🕶 عینک‌های زنده دوربین (ارسال در چت تصویری)</Text>
          {skins.map((s) => {
            const skinId = s.id as VipSkinId;
            const ownedList = user.ownedSkins || ['none', 'gold_shades', 'thug_glasses', 'heart_glasses'];
            const trialValid =
              Boolean(user.trialSkinExpiresAt && user.trialSkinExpiresAt > Date.now()) &&
              (!user.trialSkinId || user.trialSkinId === skinId);
            const isUnlocked = s.priceCoins === 0 || ownedList.includes(skinId) || Boolean(user.isVip) || trialValid;
            const isActive = (user.activeSkin || 'none') === skinId;
            return (
              <View key={s.id} style={[styles.card, isActive && styles.cardHighlight]}>
                <View style={styles.skinRow}>
                  <TouchableOpacity
                    disabled={Boolean(busyKey) || isActive}
                    onPress={() => void buyOrEquipSkin(skinId, s.name, isUnlocked)}
                    style={
                      isActive
                        ? styles.tealBtnCompact
                        : isUnlocked
                        ? styles.tealBtnCompact
                        : styles.goldBtnCompact
                    }
                  >
                    {busyKey === `skin_${s.id}` ? (
                      <ActivityIndicator size="small" color="#2b1803" />
                    ) : (
                      <Text style={isUnlocked ? styles.tealBtnText : styles.goldBtnText}>
                        {isActive ? '✓ فعال' : isUnlocked ? 'فعال‌سازی' : `${formatCoins(s.priceCoins)} سکه`}
                      </Text>
                    )}
                  </TouchableOpacity>
                  <View style={{ flex: 1, alignItems: 'flex-end' }}>
                    <Text style={styles.cardTitle}>
                      {s.name} {s.vipOnly ? '· VIP' : ''}
                    </Text>
                    <Text style={styles.cardSub}>{s.description}</Text>
                  </View>
                </View>
              </View>
            );
          })}

          {/* Card Backs */}
          <Text style={styles.sectionTitle}>🂠 طرح‌های پشت ورق شلم</Text>
          <View style={styles.backGrid}>
            {CARD_BACK_OPTIONS.map((b) => {
              const active = cardBack === b.id;
              return (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => {
                    onSelectCardBack(b.id);
                    showNotice(`طرح پشت ورق «${b.label}» فعال شد.`);
                  }}
                  style={[styles.backCard, active && styles.backCardActive]}
                >
                  <Image source={{ uri: uiAsset(b.relPath), cache: 'force-cache' }} style={styles.backImg} resizeMode="cover" />
                  <Text style={[styles.backLbl, active && { color: '#f5d87d' }]}>
                    {active ? `✓ ${b.label}` : b.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : (
        /* P2P User Order Book Tab */
        <View style={{ gap: 10 }}>
          <View style={styles.p2pTopBar}>
            <TouchableOpacity
              onPress={() => setShowOrderForm((v) => !v)}
              style={styles.p2pNewBtn}
            >
              <Text style={styles.p2pNewBtnText}>{showOrderForm ? 'بستن فرم' : '+ ثبت آگهی جدید'}</Text>
            </TouchableOpacity>

            <View style={styles.filterPills}>
              {(['BUY', 'SELL', 'ALL'] as const).map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => setP2pFilter(f)}
                  style={[styles.filterPill, p2pFilter === f && styles.filterPillOn]}
                >
                  <Text style={[styles.filterPillText, p2pFilter === f && { color: '#f5d87d' }]}>
                    {f === 'ALL' ? 'همه' : f === 'SELL' ? 'فروش' : 'خرید'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {showOrderForm ? (
            <View style={styles.orderFormCard}>
              <Text style={styles.cardTitle}>ثبت آگهی در بازار کاربران (P2P)</Text>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={() => setOrderSide('BUY')}
                  style={[styles.segBtn, orderSide === 'BUY' && styles.segBtnOn]}
                >
                  <Text style={styles.segText}>درخواست خرید</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setOrderSide('SELL')}
                  style={[styles.segBtn, orderSide === 'SELL' && styles.segBtnOn]}
                >
                  <Text style={styles.segText}>آگهی فروش (امانی)</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.btnRow}>
                <TouchableOpacity
                  onPress={() => setOrderAsset('USDT')}
                  style={[styles.segBtn, orderAsset === 'USDT' && styles.segBtnOn]}
                >
                  <Text style={styles.segText}>تتر (USDT)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setOrderAsset('COINS')}
                  style={[styles.segBtn, orderAsset === 'COINS' && styles.segBtnOn]}
                >
                  <Text style={styles.segText}>سکه</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.btnRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.mLbl}>قیمت هر واحد (تومان)</Text>
                  <TextInput
                    value={orderUnitPrice}
                    onChangeText={setOrderUnitPrice}
                    keyboardType="number-pad"
                    style={styles.mInput}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.mLbl}>مقدار ({orderAsset === 'COINS' ? 'سکه' : 'تتر'})</Text>
                  <TextInput
                    value={orderAmount}
                    onChangeText={setOrderAmount}
                    keyboardType="decimal-pad"
                    style={styles.mInput}
                  />
                </View>
              </View>
              <TextInput
                value={orderNote}
                onChangeText={setOrderNote}
                placeholder="توضیح کوتاه (اختیاری)"
                placeholderTextColor="#7a9a90"
                style={styles.mInput}
              />
              <TouchableOpacity
                disabled={busyKey === 'p2p_create'}
                onPress={() => void submitP2POrder()}
                style={styles.goldBtn}
              >
                {busyKey === 'p2p_create' ? (
                  <ActivityIndicator size="small" color="#2b1803" />
                ) : (
                  <Text style={styles.goldBtnText}>انتشار آگهی</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          {loadingP2P ? (
            <ActivityIndicator color="#f5d87d" style={{ marginVertical: 20 }} />
          ) : filteredOrders.length === 0 ? (
            <View style={styles.emptyP2P}>
              <Text style={styles.cardTitle}>سفارش فعالی در این فیلتر وجود ندارد</Text>
              <Text style={styles.cardSub}>می‌توانید اولین آگهی خرید یا فروش خود را ثبت کنید.</Text>
            </View>
          ) : (
            filteredOrders.map((o) => {
              const isMine = o.sellerUserId === user.userId;
              return (
                <View key={o.id} style={styles.card}>
                  <View style={styles.cardHead}>
                    <View style={[styles.sideTag, o.side === 'SELL' ? styles.sideSell : styles.sideBuy]}>
                      <Text style={styles.sideTagText}>{o.side === 'SELL' ? 'فروش' : 'خرید'}</Text>
                    </View>
                    <Text style={styles.cardTitle}>
                      {o.asset === 'COINS' ? `${formatCoins(o.amount)} سکه` : `${formatUsdt(o.amount)} تتر`}
                    </Text>
                  </View>
                  <Text style={styles.cardSub}>
                    فروشنده/خریدار: {o.sellerName} ({o.sellerHandle}) · قیمت واحد: {toFa(o.pricePerUnitToman.toLocaleString('en-US'))} تومان
                  </Text>
                  <View style={styles.p2pFooter}>
                    {isMine ? (
                      <TouchableOpacity
                        disabled={Boolean(busyKey)}
                        onPress={() => void handleCancelOrder(o.id)}
                        style={styles.cancelBtn}
                      >
                        <Text style={styles.cancelBtnText}>لغو آگهی</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        disabled={Boolean(busyKey)}
                        onPress={() => void handleAcceptOrder(o.id)}
                        style={o.side === 'SELL' ? styles.goldBtnCompact : styles.tealBtnCompact}
                      >
                        <Text style={o.side === 'SELL' ? styles.goldBtnText : styles.tealBtnText}>
                          {o.side === 'SELL' ? 'خرید فوری' : 'فروش فوری'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    <Text style={styles.totalPrice}>
                      مجموع: {toFa(o.totalPriceToman.toLocaleString('en-US'))} تومان
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 12, gap: 10, paddingBottom: 26 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pageTitle: { color: '#ffe6ac', fontSize: 16.5, fontWeight: '900' },
  rateTag: { color: '#2dd4bf', fontSize: 10.5, fontWeight: '800' },
  topTabs: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(4, 24, 18, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
  },
  topTab: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  topTabOn: { backgroundColor: '#145340', borderWidth: 1, borderColor: 'rgba(45, 212, 191, 0.6)' },
  topTabOnGold: { backgroundColor: '#145340', borderWidth: 1, borderColor: 'rgba(245, 216, 125, 0.6)' },
  topTabText: { color: 'rgba(217, 199, 155, 0.8)', fontSize: 12, fontWeight: '900' },
  promoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    padding: 12,
    backgroundColor: '#123e31',
    borderWidth: 1.5,
    borderColor: 'rgba(245, 216, 125, 0.5)',
  },
  promoBadge: {
    backgroundColor: 'rgba(245, 216, 125, 0.2)',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  promoBadgeText: { color: '#f5d87d', fontSize: 9.5, fontWeight: '900' },
  promoTitle: { color: '#ffffff', fontSize: 12.5, fontWeight: '900', textAlign: 'right' },
  promoSub: { color: '#d9c79b', fontSize: 10, textAlign: 'right' },
  promoCta: {
    backgroundColor: '#e2b85c',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#fff0d2',
  },
  promoCtaText: { color: '#2b1803', fontSize: 11, fontWeight: '900' },
  notice: {
    borderRadius: 12,
    padding: 10,
    backgroundColor: 'rgba(13, 78, 61, 0.85)',
    borderWidth: 1,
    borderColor: '#2dd4bf',
  },
  noticeErr: { backgroundColor: 'rgba(127, 29, 29, 0.85)', borderColor: '#f87171' },
  noticeText: { color: '#e6fffa', fontSize: 11.5, fontWeight: '800', textAlign: 'center' },
  sectionTitle: { color: '#f5d87d', fontSize: 13.5, fontWeight: '900', textAlign: 'right', marginTop: 4 },
  card: {
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.38)',
    padding: 12,
    gap: 6,
  },
  cardHighlight: { borderColor: '#f5d87d', borderWidth: 1.5 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: {
    backgroundColor: 'rgba(245, 216, 125, 0.2)',
    borderWidth: 1,
    borderColor: '#f5d87d',
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { color: '#ffe6ac', fontSize: 9.5, fontWeight: '900' },
  cardTitle: { color: '#fff6e5', fontSize: 13.5, fontWeight: '900', textAlign: 'right' },
  cardSub: { color: '#d6cbb3', fontSize: 10.5, textAlign: 'right' },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  goldBtn: {
    flex: 1,
    backgroundColor: '#e2b85c',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#fff0d2',
  },
  goldBtnCompact: {
    backgroundColor: '#e2b85c',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 8,
    alignItems: 'center',
  },
  goldBtnText: { color: '#2b1803', fontSize: 11.5, fontWeight: '900' },
  tealBtn: {
    flex: 1,
    backgroundColor: '#2dd4bf',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  tealBtnCompact: {
    backgroundColor: '#2dd4bf',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 8,
    alignItems: 'center',
  },
  tealBtnText: { color: '#041812', fontSize: 11.5, fontWeight: '900' },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  packCard: {
    width: '48.5%',
    borderRadius: 15,
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    padding: 12,
    alignItems: 'center',
    gap: 5,
    position: 'relative',
  },
  packBadge: {
    position: 'absolute',
    top: 7,
    left: 7,
    backgroundColor: 'rgba(245, 216, 125, 0.2)',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: '#f5d87d',
  },
  packCoin: { width: 32, height: 32 },
  packTitle: { color: '#fff6e5', fontSize: 11.5, fontWeight: '800', textAlign: 'center' },
  packCoins: { color: '#f5d87d', fontSize: 14, fontWeight: '900' },
  packPriceBtn: {
    backgroundColor: '#145340',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#2dd4bf',
    marginTop: 2,
  },
  packPriceText: { color: '#7ef3cf', fontSize: 11, fontWeight: '900' },
  skinRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  backGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  backCard: {
    width: '48.5%',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    backgroundColor: 'rgba(4, 20, 16, 0.9)',
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  backCardActive: { borderColor: '#f5d87d', backgroundColor: 'rgba(20, 83, 64, 0.85)' },
  backImg: { width: 72, height: 102, borderRadius: 8 },
  backLbl: { color: '#d9c79b', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  p2pTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  p2pNewBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  p2pNewBtnText: { color: '#2b1803', fontSize: 11, fontWeight: '900' },
  filterPills: { flexDirection: 'row', gap: 5 },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.3)',
  },
  filterPillOn: { backgroundColor: '#145340', borderColor: '#f5d87d' },
  filterPillText: { color: '#d9c79b', fontSize: 11, fontWeight: '800' },
  orderFormCard: {
    borderRadius: 16,
    backgroundColor: '#07241d',
    borderWidth: 1.5,
    borderColor: 'rgba(45, 212, 191, 0.5)',
    padding: 13,
    gap: 8,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
    alignItems: 'center',
  },
  segBtnOn: { backgroundColor: '#145340', borderColor: '#2dd4bf' },
  segText: { color: '#fff6e5', fontSize: 11, fontWeight: '800' },
  mLbl: { color: '#d9c79b', fontSize: 10, textAlign: 'right', marginBottom: 3 },
  mInput: {
    backgroundColor: '#031712',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.38)',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: '#fff6e5',
    fontSize: 12.5,
    textAlign: 'right',
  },
  emptyP2P: {
    borderRadius: 16,
    backgroundColor: 'rgba(6, 28, 22, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.32)',
    padding: 20,
    alignItems: 'center',
    gap: 4,
  },
  sideTag: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  sideSell: { backgroundColor: 'rgba(245, 216, 125, 0.2)' },
  sideBuy: { backgroundColor: 'rgba(45, 212, 191, 0.2)' },
  sideTagText: { color: '#fff6e5', fontSize: 10, fontWeight: '900' },
  p2pFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  totalPrice: { color: '#f5d87d', fontSize: 11.5, fontWeight: '900' },
  cancelBtn: {
    borderRadius: 9,
    backgroundColor: 'rgba(127, 29, 29, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.5)',
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  cancelBtnText: { color: '#fca5a5', fontSize: 11, fontWeight: '800' },
});
