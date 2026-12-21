import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native';
import {
  claimServerReward,
  exchangeWalletAsset,
  fiatCheckout,
  submitCryptoDeposit,
  transferWalletAsset,
  triggerReferralStage,
  updateActiveSkin,
  updateProfile,
  watchAdReward,
} from '../api/client';
import {
  CARD_BACK_OPTIONS,
  CardBackId,
  COINS_PER_USDT,
  DAILY_STREAK_TABLE,
  FIAT_COIN_PACKAGES,
  REFERRAL_LOYAL_FRIEND_TARGET,
  TABLE_THEME_OPTIONS,
  TableThemeId,
  TRC20_WALLET_OFFICIAL,
  uiAsset,
  VIP_SKINS,
  WHEEL_PRIZES,
} from '../data/tables';
import { formatCoins, formatUsdt, toFa } from '../theme';
import type { TransactionItem, UserAccount, VipSkinId } from '../types';

function ModalHeader({
  title,
  onClose,
}: {
  title: string;
  onClose: () => void;
}) {
  return (
    <View style={styles.header}>
      <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
        <Text style={styles.closeText}>✕</Text>
      </TouchableOpacity>
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}

/* -------------------- 1. WALLET MODAL (4 TABS) -------------------- */
export function WalletModal({
  visible,
  initialTab = 'exchange',
  user,
  onClose,
  onWalletUpdated,
}: {
  visible: boolean;
  initialTab?: 'fiat' | 'deposit' | 'exchange' | 'transfer';
  user: UserAccount;
  onClose: () => void;
  onWalletUpdated: (coins: number, usdt: number, txs: TransactionItem[]) => void;
}) {
  const [tab, setTab] = useState<'fiat' | 'deposit' | 'exchange' | 'transfer'>(initialTab);
  const [usdtToSpend, setUsdtToSpend] = useState('1');
  const [coinsToSell, setCoinsToSell] = useState('1000');
  const [targetHandle, setTargetHandle] = useState('');
  const [transferAsset, setTransferAsset] = useState<'COINS' | 'USDT'>('COINS');
  const [transferAmount, setTransferAmount] = useState('100');
  const [txHash, setTxHash] = useState('');
  const [cryptoUsdt, setCryptoUsdt] = useState('5');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const flashCopy = (text: string, label: string) => {
    try {
      const nav = (globalThis as { navigator?: { clipboard?: { writeText: (t: string) => Promise<void> } } }).navigator;
      nav?.clipboard?.writeText(text).catch(() => {});
    } catch {
      // native fallback notice only
    }
    setCopiedMsg(label);
    setTimeout(() => setCopiedMsg(null), 1800);
  };

  const runExchange = async (direction: 'USDT_TO_COINS' | 'COINS_TO_USDT') => {
    setErr(null);
    setMsg(null);
    const amount = Number(direction === 'USDT_TO_COINS' ? usdtToSpend : coinsToSell);
    if (!Number.isFinite(amount) || amount <= 0) {
      setErr('مبلغ معتبر وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const res = await exchangeWalletAsset({ direction, amount });
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      setMsg('تبدیل دارایی با موفقیت در دفتر کل سرور ثبت شد.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'خطا در تبدیل دارایی.');
    } finally {
      setBusy(false);
    }
  };

  const runTransfer = async () => {
    setErr(null);
    setMsg(null);
    const amount = Number(transferAmount);
    if (!targetHandle.trim() || !Number.isFinite(amount) || amount <= 0) {
      setErr('مقصد (@handle یا آدرس کیف‌پول) و مبلغ معتبر وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const res = await transferWalletAsset({
        target: targetHandle.trim(),
        amount,
        asset: transferAsset,
      });
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      setMsg(`انتقال به ${targetHandle.trim()} با موفقیت ثبت شد.`);
      setTargetHandle('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'انتقال انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const runFiat = async (packId: string, label: string) => {
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const res = await fiatCheckout(packId);
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      setMsg(`${label} با موفقیت شارژ شد (رسید: ${res.refId}).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'پرداخت ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const runDeposit = async () => {
    setErr(null);
    setMsg(null);
    const amount = Number(cryptoUsdt);
    if (txHash.trim().length < 12 || !Number.isFinite(amount) || amount <= 0) {
      setErr('هش تراکنش معتبر (حداقل ۱۲ کاراکتر) و مبلغ تتر را وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      const res = await submitCryptoDeposit({ txHash: txHash.trim(), amountUsdt: amount });
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      setMsg(`${formatUsdt(amount)} تتر در دفتر کل سرور شارژ شد.`);
      setTxHash('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'تایید واریز انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="کیف‌پول سلطنتی شاه شلم" onClose={onClose} />

          {/* Balance Strip */}
          <View style={styles.balStrip}>
            <View style={styles.balBox}>
              <Text style={styles.balLabel}>تتر (USDT)</Text>
              <Text style={[styles.balNum, { color: '#2dd4bf' }]}>{formatUsdt(user.usdt)} ₮</Text>
            </View>
            <View style={styles.balBox}>
              <Text style={styles.balLabel}>سکه بازی</Text>
              <Text style={styles.balNum}>{formatCoins(user.coins)}</Text>
            </View>
          </View>

          {/* 4 Tabs */}
          <View style={styles.tabRow}>
            {([
              ['transfer', 'انتقال P2P'],
              ['exchange', 'تبدیل'],
              ['deposit', 'تتر TRC20'],
              ['fiat', 'شتاب'],
            ] as const).map(([id, label]) => (
              <TouchableOpacity
                key={id}
                style={[styles.tabPill, tab === id && styles.tabPillActive]}
                onPress={() => {
                  setTab(id);
                  setErr(null);
                  setMsg(null);
                }}
              >
                <Text style={[styles.tabPillText, tab === id && styles.tabPillTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={styles.bodyPad}>
            {copiedMsg ? <Text style={styles.okBox}>{copiedMsg}</Text> : null}
            {msg ? <Text style={styles.okBox}>{msg}</Text> : null}
            {err ? <Text style={styles.errBox}>{err}</Text> : null}

            {user.isGuest ? (
              <Text style={styles.infoText}>برای استفاده از کیف‌پول و ذخیره واقعی تراکنش‌ها ابتدا وارد حساب کاربری شوید.</Text>
            ) : null}

            {tab === 'fiat' && (
              <View style={styles.stack}>
                <Text style={styles.hintText}>
                  هر {toFa(COINS_PER_USDT)} سکه = ۱ تتر · شارژ آنی در دفتر کل سرور
                </Text>
                {FIAT_COIN_PACKAGES.map((pack) => (
                  <View key={pack.id} style={styles.packRow}>
                    <TouchableOpacity
                      disabled={busy || Boolean(user.isGuest)}
                      style={[styles.goldSmBtn, (busy || user.isGuest) && styles.disabled]}
                      onPress={() => void runFiat(pack.id, pack.label)}
                    >
                      <Text style={styles.goldSmText}>
                        {pack.priceToman.toLocaleString('fa-IR')} ت
                      </Text>
                    </TouchableOpacity>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      <Text style={styles.packName}>
                        {pack.label} {pack.bonus ? `(${pack.bonus})` : ''}
                      </Text>
                      <Text style={styles.packCoins}>{formatCoins(pack.coins)} سکه</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {tab === 'deposit' && (
              <View style={styles.stack}>
                <Text style={styles.fieldLabel}>آدرس رسمی واریز تتر (شبکه TRC-20):</Text>
                <View style={styles.copyBox}>
                  <TouchableOpacity
                    style={styles.copyBtn}
                    onPress={() => flashCopy(TRC20_WALLET_OFFICIAL, 'آدرس TRC-20 کپی شد.')}
                  >
                    <Text style={styles.copyBtnText}>کپی</Text>
                  </TouchableOpacity>
                  <Text style={styles.monoText} numberOfLines={1}>
                    {TRC20_WALLET_OFFICIAL}
                  </Text>
                </View>

                <Text style={styles.fieldLabel}>مبلغ واریز (USDT):</Text>
                <TextInput
                  value={cryptoUsdt}
                  onChangeText={setCryptoUsdt}
                  keyboardType="numeric"
                  style={styles.input}
                  textAlign="center"
                />
                <Text style={styles.fieldLabel}>شناسه تراکنش (TXID):</Text>
                <TextInput
                  value={txHash}
                  onChangeText={setTxHash}
                  placeholder="حداقل ۱۲ کاراکتر هگز..."
                  placeholderTextColor="#7c968d"
                  autoCapitalize="none"
                  style={styles.input}
                  textAlign="left"
                />
                <TouchableOpacity
                  disabled={busy || Boolean(user.isGuest)}
                  style={[styles.goldBtn, (busy || user.isGuest) && styles.disabled]}
                  onPress={() => void runDeposit()}
                >
                  {busy ? <ActivityIndicator color="#2b1803" /> : <Text style={styles.goldBtnText}>ثبت و تایید واریز</Text>}
                </TouchableOpacity>
              </View>
            )}

            {tab === 'exchange' && (
              <View style={styles.stack}>
                <Text style={styles.hintText}>نرخ تبدیل رسمی: ۱ تتر = {toFa(COINS_PER_USDT)} سکه</Text>
                <View style={styles.subPanel}>
                  <Text style={styles.fieldLabel}>خرید سکه با تتر (USDT → COINS)</Text>
                  <TextInput
                    value={usdtToSpend}
                    onChangeText={setUsdtToSpend}
                    keyboardType="numeric"
                    style={styles.input}
                    textAlign="center"
                  />
                  <TouchableOpacity
                    disabled={busy || Boolean(user.isGuest)}
                    style={[styles.goldBtn, (busy || user.isGuest) && styles.disabled]}
                    onPress={() => void runExchange('USDT_TO_COINS')}
                  >
                    <Text style={styles.goldBtnText}>
                      دریافت {formatCoins(Math.max(0, Math.round((Number(usdtToSpend) || 0) * COINS_PER_USDT)))} سکه
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.subPanel}>
                  <Text style={styles.fieldLabel}>تبدیل سکه به تتر (COINS → USDT)</Text>
                  <TextInput
                    value={coinsToSell}
                    onChangeText={setCoinsToSell}
                    keyboardType="numeric"
                    style={styles.input}
                    textAlign="center"
                  />
                  <TouchableOpacity
                    disabled={busy || Boolean(user.isGuest)}
                    style={[styles.emeraldBtn, (busy || user.isGuest) && styles.disabled]}
                    onPress={() => void runExchange('COINS_TO_USDT')}
                  >
                    <Text style={styles.emeraldBtnText}>
                      دریافت {formatUsdt(Math.max(0, (Number(coinsToSell) || 0) / COINS_PER_USDT))} ₮
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {tab === 'transfer' && (
              <View style={styles.stack}>
                {user.walletAddress ? (
                  <View style={styles.copyBox}>
                    <TouchableOpacity
                      style={styles.copyBtn}
                      onPress={() => flashCopy(user.walletAddress, 'آدرس کیف‌پول شما کپی شد.')}
                    >
                      <Text style={styles.copyBtnText}>کپی</Text>
                    </TouchableOpacity>
                    <Text style={styles.monoText} numberOfLines={1}>
                      {user.walletAddress}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.twoRow}>
                  <TouchableOpacity
                    style={[styles.choiceBtn, transferAsset === 'USDT' && styles.choiceActive]}
                    onPress={() => setTransferAsset('USDT')}
                  >
                    <Text style={styles.choiceText}>تتر (USDT)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.choiceBtn, transferAsset === 'COINS' && styles.choiceActive]}
                    onPress={() => setTransferAsset('COINS')}
                  >
                    <Text style={styles.choiceText}>سکه</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.fieldLabel}>مقصد (@handle یا آدرس SHLM):</Text>
                <TextInput
                  value={targetHandle}
                  onChangeText={setTargetHandle}
                  placeholder="@Ali_Shah"
                  placeholderTextColor="#7c968d"
                  autoCapitalize="none"
                  style={styles.input}
                  textAlign="left"
                />

                <Text style={styles.fieldLabel}>مبلغ انتقال:</Text>
                <TextInput
                  value={transferAmount}
                  onChangeText={setTransferAmount}
                  keyboardType="numeric"
                  style={styles.input}
                  textAlign="center"
                />

                <TouchableOpacity
                  disabled={busy || Boolean(user.isGuest)}
                  style={[styles.goldBtn, (busy || user.isGuest) && styles.disabled]}
                  onPress={() => void runTransfer()}
                >
                  {busy ? <ActivityIndicator color="#2b1803" /> : <Text style={styles.goldBtnText}>انتقال آنی روی دفتر کل سرور</Text>}
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------- 2. SETTINGS MODAL -------------------- */
export function SettingsModal({
  visible,
  user,
  soundEnabled,
  cardBack,
  tableTheme,
  onClose,
  onToggleSound,
  onSelectCardBack,
  onSelectTableTheme,
  onOpenRules,
  onAccountUpdated,
  onLogout,
}: {
  visible: boolean;
  user: UserAccount;
  soundEnabled: boolean;
  cardBack: CardBackId;
  tableTheme: TableThemeId;
  onClose: () => void;
  onToggleSound: () => void;
  onSelectCardBack: (id: CardBackId) => void;
  onSelectTableTheme: (theme: TableThemeId) => void;
  onOpenRules: () => void;
  onAccountUpdated: (account: UserAccount) => void;
  onLogout: () => Promise<void>;
}) {
  const [handleInput, setHandleInput] = useState(user.handle);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const saveHandle = async () => {
    const clean = handleInput.trim().startsWith('@') ? handleInput.trim() : `@${handleInput.trim()}`;
    if (!/^@[A-Za-z0-9_]{5,24}$/.test(clean)) {
      setSavedMsg('شناسه باید ۵ تا ۲۴ کاراکتر انگلیسی، عدد یا _ باشد.');
      return;
    }
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await updateProfile({ handle: clean });
      onAccountUpdated(res.account);
      setSavedMsg('شناسه جدید روی سرور ذخیره شد.');
    } catch (e) {
      setSavedMsg(e instanceof Error ? e.message : 'خطا در ذخیره شناسه.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="تنظیمات بازی و حریم خصوصی" onClose={onClose} />
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={styles.bodyPad}>
            {/* Sound */}
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.togglePill, soundEnabled && styles.togglePillOn]}
                onPress={onToggleSound}
              >
                <Text style={styles.toggleText}>{soundEnabled ? 'روشن' : 'خاموش'}</Text>
              </TouchableOpacity>
              <Text style={styles.toggleLabel}>🔊 جلوه‌های صوتی بازی</Text>
            </View>

            {/* Rules Shortcut */}
            <TouchableOpacity
              style={styles.rulesLink}
              onPress={() => {
                onClose();
                onOpenRules();
              }}
            >
              <Text style={styles.rulesLinkAction}>مشاهده</Text>
              <Text style={styles.rulesLinkText}>📖 قوانین شلم، جوکرها و آنتی‌چیت</Text>
            </TouchableOpacity>

            {/* Table Felt Theme */}
            <Text style={styles.sectionLab}>پس‌زمینه و مخمل میز بازی</Text>
            <View style={styles.threeRow}>
              {TABLE_THEME_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.themeCard, tableTheme === opt.id && styles.themeCardOn]}
                  onPress={() => onSelectTableTheme(opt.id)}
                >
                  <View style={[styles.themeSwatch, { backgroundColor: opt.swatch }]} />
                  <Text style={styles.themeLabel} numberOfLines={1}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Card Back Skins */}
            <Text style={styles.sectionLab}>طرح پشت ورق شلم</Text>
            <View style={styles.fourRow}>
              {CARD_BACK_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.backCard, cardBack === opt.id && styles.themeCardOn]}
                  onPress={() => onSelectCardBack(opt.id)}
                >
                  <Image
                    source={{ uri: uiAsset(opt.relPath), cache: 'force-cache' }}
                    style={styles.backThumb}
                    resizeMode="cover"
                  />
                  <Text style={styles.backLabel} numberOfLines={1}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Handle Edit */}
            {!user.isGuest && (
              <View style={styles.subPanel}>
                <Text style={styles.fieldLabel}>ویرایش شناسه یکتا (@handle):</Text>
                <View style={styles.twoRow}>
                  <TouchableOpacity
                    disabled={saving}
                    style={[styles.goldSmBtn, saving && styles.disabled]}
                    onPress={() => void saveHandle()}
                  >
                    <Text style={styles.goldSmText}>{saving ? '...' : 'ذخیره'}</Text>
                  </TouchableOpacity>
                  <TextInput
                    value={handleInput}
                    onChangeText={setHandleInput}
                    autoCapitalize="none"
                    style={[styles.input, { flex: 1 }]}
                    textAlign="left"
                  />
                </View>
                {savedMsg ? <Text style={styles.okTiny}>{savedMsg}</Text> : null}
              </View>
            )}

            <TouchableOpacity
              style={styles.logoutBtn}
              onPress={() => {
                onClose();
                void onLogout();
              }}
            >
              <Text style={styles.logoutBtnText}>خروج از حساب کاربری</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------- 3. RULES MODAL -------------------- */
export function RulesModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="قوانین شلم و مقررات آنتی‌چیت" onClose={onClose} />
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.bodyPad}>
            <View style={styles.subPanel}>
              <Text style={styles.ruleTitle}>✨ قوانین جوکرها و ترتیب حکم</Text>
              <Text style={styles.ruleItem}>• اولین برگی که حاکم بازی می‌کند، حکم دست را تعیین می‌کند (شروع حکم با جوکر مجاز نیست).</Text>
              <Text style={styles.ruleItem}>• پس از تعیین حکم، هر دو جوکر جزو خال حکم محسوب می‌شوند.</Text>
              <Text style={styles.ruleItem}>• اگر خال حکم یا جوکر بازی شود، همه باید در صورت داشتن، حکم یا جوکر بازی کنند.</Text>
              <Text style={styles.ruleItem}>• ترتیب قدرت حکم: ۲ تا ۱۰ → سرباز → بی‌بی → شاه → آس → جوکر سیاه (۱۵) → جوکر قرمز (۲۰).</Text>
            </View>
            <View style={[styles.subPanel, { borderColor: 'rgba(45,212,191,0.45)' }]}>
              <Text style={[styles.ruleTitle, { color: '#7ef3cf' }]}>🛡️ سیستم ضدتقلب (آنتی‌چیت)</Text>
              <Text style={styles.ruleItem}>• در میزهای ضدتقلب، تمام دست‌ها و دوربین‌ها سمت سرور ثبت و قابل بازپخش هستند.</Text>
              <Text style={styles.ruleItem}>• امتیازدهی، دوبل منفی (≤۸۰ کلاسیک / ≤۱۰۰ با جوکر) و شلم (۲۰۰/۲۵۰) به‌صورت سروری محاسبه می‌شود.</Text>
              <Text style={styles.ruleItem}>• در صورت احراز تقلب، حساب متخلف برای همیشه مسدود می‌شود.</Text>
            </View>
            <View style={styles.subPanel}>
              <Text style={styles.ruleTitle}>🃏 تعویض برگ زمین</Text>
              <Text style={styles.ruleItem}>• در بازی با جوکر ۶ برگ و در بازی کلاسیک ۴ برگ زمین در اختیار حاکم قرار می‌گیرد تا قبل از شروع دست با برگ‌های خود تعویض کند.</Text>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------- 4. LUCKY WHEEL MODAL -------------------- */
const WHEEL_SIZE = 224;
const AD_UNAVAILABLE_MSG =
  'تبلیغی فعلاً برای دیدن وجود ندارد. لطفاً بعداً امتحان کنید یا از مارکت سکه بخرید.';

export function LuckyWheelModal({
  visible,
  user,
  onClose,
  onWalletUpdated,
  onAccountUpdated,
  onGoToMarket,
}: {
  visible: boolean;
  user: UserAccount;
  onClose: () => void;
  onWalletUpdated: (coins: number, usdt: number, txs: TransactionItem[]) => void;
  onAccountUpdated?: (partial: Partial<UserAccount>) => void;
  onGoToMarket?: () => void;
}) {
  const spinAnim = useRef(new Animated.Value(0)).current;
  const currentDegRef = useRef(0);
  const [spinning, setSpinning] = useState(false);
  const [wonPrize, setWonPrize] = useState<(typeof WHEEL_PRIZES)[number] | null>(null);
  const [adUnlocked, setAdUnlocked] = useState(false);
  const [checkingAd, setCheckingAd] = useState(false);
  const [adNotice, setAdNotice] = useState<string | null>(null);
  const [skinPickPending, setSkinPickPending] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const canSpinToday = user.canSpinToday ?? true;
  const canSpinNow = canSpinToday || adUnlocked || (user.adRespinCredits || 0) > 0;
  const pickableSkins = VIP_SKINS.filter((s) => s.id !== 'none');

  const rotate = spinAnim.interpolate({
    inputRange: [0, 36000],
    outputRange: ['0deg', '36000deg'],
  });

  const handleSpin = () => {
    if (spinning || !canSpinNow || skinPickPending) return;
    if (user.isGuest) {
      setErrMsg('برای چرخاندن گردونه ابتدا وارد حساب کاربری شوید.');
      return;
    }
    const viaAd = !canSpinToday;
    setErrMsg(null);
    setAdNotice(null);
    setWonPrize(null);
    setSpinning(true);

    const prizeIdx = Math.floor(Math.random() * WHEEL_PRIZES.length);
    const picked = WHEEL_PRIZES[prizeIdx];
    const sliceDeg = 360 / WHEEL_PRIZES.length;
    const base = currentDegRef.current - (currentDegRef.current % 360);
    const targetDeg = base + 360 * 5 + (360 - prizeIdx * sliceDeg - sliceDeg / 2);
    currentDegRef.current = targetDeg;

    Animated.timing(spinAnim, {
      toValue: targetDeg,
      duration: 3200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(async () => {
      try {
        const res = await claimServerReward({
          rewardType: 'WHEEL_SPIN',
          amount: picked.value,
          asset: picked.type === 'USDT' ? 'USDT' : 'COINS',
          label: picked.label,
          prizeId: picked.id,
          viaAd,
        });
        const actualPrize =
          (res.prize
            ? WHEEL_PRIZES.find((w) => w.id === res.prize?.id || w.label === res.prize?.label)
            : undefined) || picked;
        setWonPrize(actualPrize);
        if (viaAd) setAdUnlocked(false);
        onWalletUpdated(res.coins, res.usdt, res.transactions || []);
        onAccountUpdated?.({
          canSpinToday: res.canSpinToday ?? false,
          adRespinCredits: res.adRespinCredits ?? 0,
          isVip: res.isVip ?? user.isVip,
          vipExpiresAt: res.vipExpiresAt ?? user.vipExpiresAt,
          trialSkinExpiresAt: res.trialSkinExpiresAt ?? user.trialSkinExpiresAt,
        });
        if (actualPrize.type === 'SKIN_7D') {
          setSkinPickPending(true);
        }
      } catch (e) {
        setErrMsg(e instanceof Error ? e.message : 'شانس امروز استفاده شده است.');
      } finally {
        setSpinning(false);
      }
    });
  };

  const handleWatchAdRespin = async () => {
    if (checkingAd || spinning) return;
    if (user.isGuest) {
      setErrMsg('برای تماشای تبلیغ و چرخش مجدد ابتدا وارد حساب شوید.');
      return;
    }
    setAdNotice(null);
    setErrMsg(null);
    setCheckingAd(true);
    try {
      const res = await watchAdReward('WHEEL_RESPIN');
      if (res.available) {
        setAdUnlocked(true);
        setWonPrize(null);
        setAdNotice('تبلیغ دیده شد! یک بار دیگر می‌توانید گردونه را بچرخانید.');
      } else {
        setAdNotice(res.message || AD_UNAVAILABLE_MSG);
      }
    } catch {
      setAdNotice(AD_UNAVAILABLE_MSG);
    } finally {
      setCheckingAd(false);
    }
  };

  const handleSelectTrialSkin = async (skinId: VipSkinId, skinName: string) => {
    try {
      const res = await updateActiveSkin({ activeSkin: skinId, setAsTrial: true });
      onAccountUpdated?.({
        activeSkin: res.activeSkin,
        trialSkinId: res.trialSkinId,
        trialSkinExpiresAt: res.trialSkinExpiresAt,
      });
      setAdNotice(`اسکین «${skinName}» برای ۷ روز روی دوربین شما فعال شد.`);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'خطا در فعال‌سازی اسکین آزمایشی');
    } finally {
      setSkinPickPending(false);
    }
  };

  const conicStops = WHEEL_PRIZES.map(
    (p, i) => `${p.color} ${(i * 100) / WHEEL_PRIZES.length}% ${((i + 1) * 100) / WHEEL_PRIZES.length}%`
  ).join(', ');
  const webConicStyle =
    Platform.OS === 'web' ? ({ backgroundImage: `conic-gradient(${conicStops})` } as unknown as ViewStyle) : undefined;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="گردونه شانس روزانه" onClose={onClose} />
          <View style={styles.bodyPad}>
            {/* Radial 8-Slice Segmented Wheel matching Web */}
            <View style={styles.wheelWrap}>
              <View style={styles.wheelPointerBadge}>
                <Text style={styles.wheelPointer}>▼</Text>
              </View>
              <Animated.View
                style={[
                  styles.wheelDisc,
                  webConicStyle,
                  { transform: [{ rotate }] },
                ]}
              >
                {/* Radial divider spokes */}
                {WHEEL_PRIZES.map((p, i) => (
                  <View
                    key={`spoke_${p.id}`}
                    pointerEvents="none"
                    style={[
                      styles.wheelSpokeWrap,
                      { transform: [{ rotate: `${i * 45}deg` }] },
                    ]}
                  >
                    <View style={styles.wheelSpokeLine} />
                  </View>
                ))}

                {/* Slice labels */}
                {WHEEL_PRIZES.map((p, i) => {
                  const angle = (i + 0.5) * (360 / WHEEL_PRIZES.length);
                  return (
                    <View
                      key={p.id}
                      pointerEvents="none"
                      style={[
                        styles.wheelSliceLabelWrap,
                        { transform: [{ rotate: `${angle}deg` }] },
                      ]}
                    >
                      <View
                        style={[
                          styles.wheelSliceLabelPill,
                          Platform.OS !== 'web' && { backgroundColor: p.color },
                        ]}
                      >
                        <Text style={styles.wheelSliceLabel}>{p.label}</Text>
                      </View>
                    </View>
                  );
                })}

                {/* Center emerald medallion */}
                <View style={styles.wheelHub}>
                  <Text style={styles.wheelHubIcon}>✨</Text>
                </View>
              </Animated.View>
            </View>

            {skinPickPending ? (
              <View style={styles.skinPickerBox}>
                <Text style={styles.skinPickerTitle}>
                  یک اسکین عینک برای ۷ روز به انتخاب خودتان بردید!
                </Text>
                <View style={styles.skinPickerGrid}>
                  {pickableSkins.map((skin) => (
                    <TouchableOpacity
                      key={skin.id}
                      onPress={() => void handleSelectTrialSkin(skin.id, skin.name)}
                      style={styles.skinPickBtn}
                    >
                      <Text style={styles.skinPickBtnText}>{skin.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            {wonPrize && !skinPickPending ? (
              <View style={styles.wheelWonBox}>
                <Text style={styles.wheelWonSub}>تبریک! جایزه شما اضافه شد:</Text>
                <Text style={styles.wheelWonTitle}>{wonPrize.label}</Text>
              </View>
            ) : null}

            {!wonPrize && !skinPickPending ? (
              <Text style={styles.hintText}>
                {canSpinNow
                  ? adUnlocked
                    ? 'چرخش جایزه تبلیغاتی فعال شد!'
                    : 'شانس چرخش رایگان امروز شما آماده است.'
                  : 'چرخش رایگان امروز انجام شد.'}
              </Text>
            ) : null}

            {adNotice ? (
              <View style={styles.adNoticeBox}>
                <Text style={styles.adNoticeText}>{adNotice}</Text>
                {adNotice === AD_UNAVAILABLE_MSG && onGoToMarket ? (
                  <TouchableOpacity
                    onPress={() => {
                      onClose();
                      onGoToMarket();
                    }}
                    style={styles.goMarketBtn}
                  >
                    <Text style={styles.goMarketBtnText}>رفتن به مارکت و خرید سکه</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {errMsg ? <Text style={styles.errBox}>{errMsg}</Text> : null}

            {canSpinNow ? (
              <TouchableOpacity
                disabled={spinning || skinPickPending}
                style={[styles.goldBtn, (spinning || skinPickPending) && styles.disabled]}
                onPress={handleSpin}
              >
                <Text style={styles.goldBtnText}>
                  {spinning ? 'در حال چرخش...' : 'بچرخان و جایزه بگیر'}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                disabled={checkingAd || spinning}
                style={[styles.emeraldBtn, (checkingAd || spinning) && styles.disabled]}
                onPress={() => void handleWatchAdRespin()}
              >
                <Text style={styles.emeraldBtnText}>
                  {checkingAd ? 'در حال بررسی تبلیغ...' : '▶ دوباره بچرخون (با دیدن تبلیغ)'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------- 5. 15-DAY DAILY REWARD MODAL -------------------- */
export function DailyRewardModal({
  visible,
  user,
  onClose,
  onWalletUpdated,
  onAccountUpdated,
}: {
  visible: boolean;
  user: UserAccount;
  onClose: () => void;
  onWalletUpdated: (coins: number, usdt: number, txs: TransactionItem[]) => void;
  onAccountUpdated?: (partial: Partial<UserAccount>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const todayKey = new Date().toISOString().slice(0, 10);
  const currentDay = Math.min(15, Math.max(1, user.dailyStreakDay || 1));
  const claimedSet = new Set<number>(user.dailyClaimedDays || []);
  const dailyClaimed = Boolean(user.dailyClaimedToday) || user.lastDailyClaimDate === todayKey;
  const playedToday = user.lastPlayedDate === todayKey;
  const todayReward = DAILY_STREAK_TABLE[currentDay - 1]?.coins ?? 5;

  const handleClaim = async () => {
    if (dailyClaimed || busy) return;
    if (user.isGuest) {
      setErr('برای دریافت هدیه روزانه وارد حساب شوید.');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await claimServerReward({ rewardType: 'DAILY_GIFT' });
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      onAccountUpdated?.({
        dailyStreakDay: res.streakDay ?? currentDay,
        dailyClaimedDays: res.claimedDays ?? Array.from(new Set([...claimedSet, currentDay])),
        lastDailyClaimDate: res.lastClaimDate ?? todayKey,
        lastPlayedDate: res.lastPlayedDate ?? user.lastPlayedDate,
        dailyClaimedToday: true,
      });
      setMsg(`+${formatCoins(res.awardedCoins || todayReward)} سکه هدیه روز ${toFa(res.streakDay || currentDay)} واریز شد!`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'هدیه امروز قبلاً دریافت شده است.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="جدول هدیه ورود روزانه (۱۵ روزه)" onClose={onClose} />
          <ScrollView style={{ maxHeight: 500 }} contentContainerStyle={styles.bodyPad}>
            {/* Summary Banner matching Web */}
            <View style={styles.streakSummary}>
              <View style={{ alignItems: 'flex-start' }}>
                <Text style={styles.streakRuleLab}>شرط بازی امروز:</Text>
                <Text style={[styles.streakRuleVal, { color: playedToday ? '#6ee7b7' : '#fcd34d' }]}>
                  {playedToday ? '✓ انجام شده' : 'حداقل ۱ دست بازی کنید'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.streakSummaryLab}>روز فعلی زنجیره:</Text>
                <Text style={styles.streakSummaryVal}>روز {toFa(currentDay)} از ۱۵</Text>
              </View>
            </View>

            {/* 5x3 Grid matching Web */}
            <View style={styles.daysGrid}>
              {DAILY_STREAK_TABLE.map((entry) => {
                const isClaimed = claimedSet.has(entry.day) || (dailyClaimed && entry.day === currentDay);
                const isToday = entry.day === currentDay && !dailyClaimed;
                return (
                  <View
                    key={entry.day}
                    style={[
                      styles.dayTile,
                      entry.tier === 'royal' && styles.dayRoyal,
                      entry.tier === 'gold' && styles.dayGold,
                      entry.tier === 'silver' && styles.daySilver,
                      isToday && styles.dayTodayRing,
                      isClaimed && { opacity: 0.65 },
                    ]}
                  >
                    <Text style={styles.dayNum}>روز {toFa(entry.day)}</Text>
                    <View style={styles.dayCoinRow}>
                      <Text style={styles.dayCoins}>{toFa(entry.coins)}</Text>
                      <Text style={{ fontSize: 10 }}>🪙</Text>
                    </View>
                    <Text style={[styles.dayCheck, isToday && !isClaimed && { color: '#f5d87d' }]}>
                      {isClaimed ? '✓ گرفتید' : isToday ? 'امروز' : ' '}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.dailyRulesBox}>
              <Text style={styles.dailyRulesText}>
                • روزهای ۱ تا ۵: ۵ سکه · روزهای ۶ تا ۱۰: ۱۵ سکه · روزهای ۱۱ تا ۱۴: ۵۰ سکه · روز ۱۵: ۱۰۰ سکه
                {'\n'}• اگر یک روز سر نزنید یا در آن روز هیچ دست بازی نکنید، زنجیره از فردا دوباره از روز ۱ شروع می‌شود.
              </Text>
            </View>

            {msg ? <Text style={styles.okBox}>{msg}</Text> : null}
            {err ? <Text style={styles.errBox}>{err}</Text> : null}

            <TouchableOpacity
              disabled={busy || dailyClaimed}
              style={[
                dailyClaimed ? styles.claimedDisabledBtn : styles.goldBtn,
                busy && styles.disabled,
              ]}
              onPress={() => void handleClaim()}
            >
              {busy ? (
                <ActivityIndicator color="#2b1803" />
              ) : (
                <Text style={dailyClaimed ? styles.claimedDisabledText : styles.goldBtnText}>
                  {dailyClaimed
                    ? 'هدیه امروز دریافت شد (فردا برگردید)'
                    : `دریافت هدیه روز ${toFa(currentDay)} (+${formatCoins(todayReward)} سکه)`}
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------- 6. REFERRAL MODAL -------------------- */
export function ReferralModal({
  visible,
  user,
  onClose,
  onWalletUpdated,
  onAccountUpdated,
}: {
  visible: boolean;
  user: UserAccount;
  onClose: () => void;
  onWalletUpdated: (coins: number, usdt: number, txs: TransactionItem[]) => void;
  onAccountUpdated?: (partial: Partial<UserAccount>) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<'INSTALL' | 'VERIFY_LEVEL_1' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const code = user.referralCode || user.handle.replace(/^@/, '').toUpperCase().slice(0, 8) || 'SHAH1405';
  const link = `https://shelem.live/invite/${code}`;
  const verifiedCount = user.verifiedReferrals ?? 0;
  const pendingCount = user.pendingReferrals ?? 0;
  const loyalProgress = Math.min(100, Math.round((verifiedCount / REFERRAL_LOYAL_FRIEND_TARGET) * 100));

  const copyLink = () => {
    try {
      const nav = (globalThis as { navigator?: { clipboard?: { writeText: (t: string) => Promise<void> } } }).navigator;
      nav?.clipboard?.writeText(link).catch(() => {});
    } catch {
      // ignore
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleStage = async (stage: 'INSTALL' | 'VERIFY_LEVEL_1') => {
    if (busy) return;
    setErr(null);
    setMsg(null);
    setBusy(stage);
    try {
      const res = await triggerReferralStage(stage);
      onWalletUpdated(res.coins, res.usdt, res.transactions || []);
      if (res.progression) {
        onAccountUpdated?.({
          verifiedReferrals: res.progression.verifiedReferrals,
          pendingReferrals: res.progression.pendingReferrals,
          referralEarnings:
            res.progression.verifiedReferrals * 150 + res.progression.pendingReferrals * 50,
          level: res.progression.level,
          xp: res.progression.xp,
          xpNext: res.progression.xpNext,
        });
      }
      setMsg(
        res.loyalFriendUnlocked
          ? `+${formatCoins(res.awardedCoins)} سکه واریز شد و مدال رفیق باوفا (+۱,۰۰۰ سکه) آزاد شد!`
          : `+${formatCoins(res.awardedCoins)} سکه پاداش دعوت ۲ مرحله‌ای واریز شد!`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'خطا در پردازش پاداش دعوت');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="دعوت از دوستان (پاداش ۲ مرحله‌ای)" onClose={onClose} />
          <View style={styles.bodyPad}>
            <Text style={styles.ruleItem}>
              • مرحله اول: ۵۰ سکه هنگام نصب و ثبت‌نام دوست با کد شما{'\n'}
              • مرحله دوم: ۱۰۰ سکه هنگام رسیدن دوست به سطح ۱ در میز رسمی{'\n'}
              • مدال رفیق باوفا: ۱,۰۰۰ سکه پاداش ویژه برای ۲۵ دعوت تاییدشده
            </Text>

            <View style={styles.twoRow}>
              <View style={styles.balBox}>
                <Text style={styles.balLabel}>در انتظار تایید</Text>
                <Text style={styles.balNum}>{toFa(pendingCount)} نفر</Text>
              </View>
              <View style={styles.balBox}>
                <Text style={styles.balLabel}>دعوت تاییدشده</Text>
                <Text style={[styles.balNum, { color: '#6ee7b7' }]}>{toFa(verifiedCount)} نفر</Text>
              </View>
            </View>

            <View style={styles.dailyRulesBox}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text style={{ color: '#f5d87d', fontSize: 10.5, fontWeight: '900' }}>
                  {toFa(verifiedCount)} / {toFa(REFERRAL_LOYAL_FRIEND_TARGET)}
                </Text>
                <Text style={{ color: '#ffe6ac', fontSize: 10.5, fontWeight: '900' }}>
                  🏅 مدال رفیق باوفا (+۱,۰۰۰ سکه)
                </Text>
              </View>
              <View style={{ height: 6, borderRadius: 99, backgroundColor: 'rgba(0,0,0,0.45)', overflow: 'hidden' }}>
                <View style={{ height: '100%', width: `${Math.max(4, loyalProgress)}%`, backgroundColor: '#f5d87d' }} />
              </View>
            </View>

            <View style={styles.copyBox}>
              <TouchableOpacity style={styles.copyBtn} onPress={copyLink}>
                <Text style={styles.copyBtnText}>{copied ? 'کپی شد' : 'کپی لینک'}</Text>
              </TouchableOpacity>
              <Text style={styles.monoText} numberOfLines={1}>
                {link}
              </Text>
            </View>

            {msg ? <Text style={styles.okBox}>{msg}</Text> : null}
            {err ? <Text style={styles.errBox}>{err}</Text> : null}

            {!user.isGuest ? (
              <View style={styles.twoRow}>
                <TouchableOpacity
                  disabled={Boolean(busy)}
                  style={[styles.emeraldBtn, { flex: 1 }, Boolean(busy) && styles.disabled]}
                  onPress={() => void handleStage('VERIFY_LEVEL_1')}
                >
                  <Text style={styles.emeraldBtnText}>+۱۰۰ سکه تایید سطح ۱</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={Boolean(busy)}
                  style={[styles.goldBtn, { flex: 1 }, Boolean(busy) && styles.disabled]}
                  onPress={() => void handleStage('INSTALL')}
                >
                  <Text style={styles.goldBtnText}>+۵۰ سکه نصب</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------- 7. PRACTICE MODE CONFIG MODAL -------------------- */
export function PracticeModeModal({
  visible,
  onClose,
  onStart,
}: {
  visible: boolean;
  onClose: () => void;
  onStart: (opts: { jokerMode: boolean; targetScore: number; practiceMode: 'online' | 'offline' }) => void;
}) {
  const [jokerMode, setJokerMode] = useState(true);
  const [targetScore, setTargetScore] = useState(500);
  const [practiceMode, setPracticeMode] = useState<'online' | 'offline'>('online');
  const presets = jokerMode ? [400, 500, 700, 900, 1100] : [300, 500, 700, 900, 1000];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ModalHeader title="تنظیمات بازی تمرینی رایگان" onClose={onClose} />
          <View style={styles.bodyPad}>
            <Text style={styles.fieldLabel}>حالت اجرای هوش مصنوعی:</Text>
            <View style={styles.twoRow}>
              <TouchableOpacity
                style={[styles.choiceBtn, practiceMode === 'offline' && styles.choiceActive]}
                onPress={() => setPracticeMode('offline')}
              >
                <Text style={styles.choiceText}>آفلاین (بدون اینترنت)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.choiceBtn, practiceMode === 'online' && styles.choiceActive]}
                onPress={() => setPracticeMode('online')}
              >
                <Text style={styles.choiceText}>آنلاین (ربات حرفه‌ای سرور)</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.hintText}>
              {practiceMode === 'online'
                ? 'تصمیمات ربات‌ها از موتور حرفه‌ای سرور دریافت می‌شود و در صورت قطع اینترنت به‌طور خودکار آفلاین ادامه می‌یابد.'
                : 'تمام محاسبات حریف و یار هوش مصنوعی مستقیماً روی دستگاه بدون نیاز به اینترنت انجام می‌شود.'}
            </Text>

            <Text style={styles.fieldLabel}>نوع بازی:</Text>
            <View style={styles.twoRow}>
              <TouchableOpacity
                style={[styles.choiceBtn, !jokerMode && styles.choiceActive]}
                onPress={() => {
                  setJokerMode(false);
                  setTargetScore(500);
                }}
              >
                <Text style={styles.choiceText}>بدون جوکر (۱۶۵)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.choiceBtn, jokerMode && styles.choiceActive]}
                onPress={() => {
                  setJokerMode(true);
                  setTargetScore(500);
                }}
              >
                <Text style={styles.choiceText}>با جوکر (۲۰۰)</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>شرط پیروزی (تا {toFa(targetScore)} امتیاز):</Text>
            <View style={styles.fiveRow}>
              {presets.map((score) => (
                <TouchableOpacity
                  key={score}
                  style={[styles.scorePill, targetScore === score && styles.scorePillActive]}
                  onPress={() => setTargetScore(score)}
                >
                  <Text style={[styles.scorePillText, targetScore === score && { color: '#211404' }]}>
                    {toFa(score)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={styles.emeraldBtn}
              onPress={() => {
                onClose();
                onStart({ jokerMode, targetScore, practiceMode });
              }}
            >
              <Text style={styles.emeraldBtnText}>
                شروع تمرین ({practiceMode === 'online' ? 'آنلاین' : 'آفلاین'} ·{' '}
                {jokerMode ? 'با جوکر' : 'بدون جوکر'} · تا {toFa(targetScore)})
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#06221b',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#d2b47c',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#092e25',
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(212,175,55,0.32)',
  },
  headerTitle: { color: '#f5d87d', fontSize: 15, fontWeight: '900', flex: 1, textAlign: 'right', marginLeft: 8 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#f5d87d', fontSize: 14, fontWeight: '900' },
  balStrip: { flexDirection: 'row', gap: 8, padding: 12, paddingBottom: 6 },
  balBox: {
    flex: 1,
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    paddingVertical: 8,
    alignItems: 'center',
  },
  balLabel: { color: '#b7c9c2', fontSize: 10, fontWeight: '700' },
  balNum: { color: '#f5d87d', fontSize: 15, fontWeight: '900', marginTop: 2 },
  tabRow: { flexDirection: 'row', gap: 5, paddingHorizontal: 12, paddingBottom: 10 },
  tabPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  tabPillActive: { backgroundColor: '#e2b85c', borderWidth: 1, borderColor: '#fff0d2' },
  tabPillText: { color: '#d9c79b', fontSize: 10.5, fontWeight: '800' },
  tabPillTextActive: { color: '#2b1803', fontWeight: '900' },
  bodyPad: { padding: 14, gap: 10 },
  stack: { gap: 9 },
  subPanel: {
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    padding: 11,
    gap: 8,
  },
  fieldLabel: { color: '#d9c79b', fontSize: 11, fontWeight: '800', textAlign: 'right' },
  hintText: { color: '#a3b8af', fontSize: 10.5, textAlign: 'center', lineHeight: 16 },
  infoText: { color: '#fde68a', fontSize: 11.5, textAlign: 'center', backgroundColor: 'rgba(180,83,9,0.25)', padding: 8, borderRadius: 10 },
  input: {
    backgroundColor: '#03120e',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.42)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: '#fff6e5',
    fontSize: 13,
  },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    padding: 10,
    gap: 10,
  },
  packName: { color: '#fff6e5', fontSize: 12.5, fontWeight: '800' },
  packCoins: { color: '#f5d87d', fontSize: 11.5, fontWeight: '900', marginTop: 1 },
  goldSmBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#fff0d2',
  },
  goldSmText: { color: '#2b1803', fontSize: 11, fontWeight: '900' },
  goldBtn: {
    backgroundColor: '#e2b85c',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#fff0d2',
  },
  goldBtnText: { color: '#2b1803', fontSize: 12.5, fontWeight: '900' },
  emeraldBtn: {
    backgroundColor: '#167963',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#2dd4bf',
  },
  emeraldBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '900' },
  copyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#03120e',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.35)',
    padding: 6,
    gap: 8,
  },
  copyBtn: { backgroundColor: '#e2b85c', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  copyBtnText: { color: '#2b1803', fontSize: 11, fontWeight: '900' },
  monoText: { flex: 1, color: '#f5d87d', fontSize: 11, fontWeight: '700' },
  twoRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  threeRow: { flexDirection: 'row', gap: 7 },
  fourRow: { flexDirection: 'row', gap: 6 },
  fiveRow: { flexDirection: 'row', gap: 5 },
  choiceBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
    alignItems: 'center',
  },
  choiceActive: { backgroundColor: '#145340', borderColor: '#2dd4bf' },
  choiceText: { color: '#fff6e5', fontSize: 11.5, fontWeight: '800' },
  scorePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: '#041812',
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.3)',
    alignItems: 'center',
  },
  scorePillActive: { backgroundColor: '#f5d87d', borderColor: '#fff2bd' },
  scorePillText: { color: '#f5eedc', fontSize: 11, fontWeight: '900' },
  okBox: {
    color: '#6ee7b7',
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.45)',
    borderRadius: 10,
    padding: 8,
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  okTiny: { color: '#6ee7b7', fontSize: 11, textAlign: 'center', fontWeight: '700' },
  errBox: {
    color: '#fecaca',
    backgroundColor: 'rgba(185,28,28,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.45)',
    borderRadius: 10,
    padding: 8,
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.28)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  toggleLabel: { color: '#f5eedc', fontSize: 12.5, fontWeight: '800' },
  togglePill: { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 5 },
  togglePillOn: { backgroundColor: '#167963', borderWidth: 1, borderColor: '#2dd4bf' },
  toggleText: { color: '#fff', fontSize: 11.5, fontWeight: '800' },
  rulesLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#08291f',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.4)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rulesLinkText: { color: '#f5d87d', fontSize: 12, fontWeight: '800' },
  rulesLinkAction: { color: '#2dd4bf', fontSize: 11, fontWeight: '800' },
  sectionLab: { color: '#d9c79b', fontSize: 11.5, fontWeight: '800', textAlign: 'right', marginTop: 4 },
  themeCard: {
    flex: 1,
    backgroundColor: '#041812',
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 7,
    alignItems: 'center',
    gap: 5,
  },
  themeCardOn: { borderColor: '#f5d87d', backgroundColor: 'rgba(212,175,55,0.16)' },
  themeSwatch: { width: '100%', height: 22, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  themeLabel: { color: '#f5eedc', fontSize: 10, fontWeight: '800' },
  backCard: {
    flex: 1,
    backgroundColor: '#041812',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 5,
    alignItems: 'center',
    gap: 4,
  },
  backThumb: { width: 42, height: 58, borderRadius: 5 },
  backLabel: { color: '#f5eedc', fontSize: 9, fontWeight: '700' },
  logoutBtn: {
    backgroundColor: 'rgba(127,29,29,0.45)',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.48)',
    marginTop: 4,
  },
  logoutBtnText: { color: '#fecaca', fontSize: 12.5, fontWeight: '900' },
  ruleTitle: { color: '#f5d87d', fontSize: 13, fontWeight: '900', textAlign: 'right' },
  ruleItem: { color: '#dfd6bc', fontSize: 11.5, lineHeight: 19, textAlign: 'right' },
  wheelWrap: { alignItems: 'center', justifyContent: 'center', paddingTop: 14, paddingBottom: 6, position: 'relative' },
  wheelPointerBadge: { position: 'absolute', top: 0, zIndex: 20, alignItems: 'center' },
  wheelPointer: { color: '#f5d87d', fontSize: 22, lineHeight: 24 },
  wheelDisc: {
    width: WHEEL_SIZE,
    height: WHEEL_SIZE,
    borderRadius: WHEEL_SIZE / 2,
    borderWidth: 4,
    borderColor: '#f5d87d',
    backgroundColor: '#0c4435',
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelSpokeWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
  },
  wheelSpokeLine: {
    width: 1.5,
    height: WHEEL_SIZE / 2,
    backgroundColor: 'rgba(245, 216, 125, 0.45)',
  },
  wheelSliceLabelWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    paddingTop: 14,
  },
  wheelSliceLabelPill: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  wheelSliceLabel: { color: '#ffffff', fontSize: 10, fontWeight: '900', textAlign: 'center' },
  wheelHub: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#06221b',
    borderWidth: 2,
    borderColor: '#f5d87d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelHubIcon: { color: '#f5d87d', fontSize: 17 },
  wheelWonBox: {
    backgroundColor: 'rgba(6, 78, 59, 0.72)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    padding: 11,
    alignItems: 'center',
  },
  wheelWonSub: { color: '#d9c79b', fontSize: 11, fontWeight: '700' },
  wheelWonTitle: { color: '#f5d87d', fontSize: 16, fontWeight: '900', marginTop: 2 },
  skinPickerBox: {
    backgroundColor: '#191130',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.5)',
    padding: 11,
    gap: 8,
  },
  skinPickerTitle: { color: '#e9d5ff', fontSize: 11.5, fontWeight: '900', textAlign: 'center' },
  skinPickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skinPickBtn: {
    width: '48.5%',
    backgroundColor: 'rgba(88, 28, 135, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.45)',
    borderRadius: 9,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  skinPickBtnText: { color: '#ffffff', fontSize: 10.5, fontWeight: '800', textAlign: 'center' },
  adNoticeBox: {
    backgroundColor: 'rgba(120, 53, 15, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.5)',
    borderRadius: 11,
    padding: 10,
    alignItems: 'center',
    gap: 8,
  },
  adNoticeText: { color: '#fef3c7', fontSize: 11, textAlign: 'center', fontWeight: '700' },
  goMarketBtn: { backgroundColor: '#e2b85c', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  goMarketBtnText: { color: '#211404', fontSize: 10.5, fontWeight: '900' },
  streakSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#041812',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,175,55,0.32)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  streakSummaryLab: { color: '#d9c79b', fontSize: 10.5, fontWeight: '700' },
  streakSummaryVal: { color: '#f5d87d', fontSize: 15, fontWeight: '900', marginTop: 2 },
  streakRuleLab: { color: '#a9c2dc', fontSize: 10, fontWeight: '700' },
  streakRuleVal: { fontSize: 11.5, fontWeight: '900', marginTop: 2 },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, justifyContent: 'space-between' },
  dayTile: {
    width: '18.5%',
    backgroundColor: '#06221b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingVertical: 7,
    paddingHorizontal: 2,
    alignItems: 'center',
    gap: 2,
  },
  daySilver: { borderColor: 'rgba(45,212,191,0.45)', backgroundColor: '#092b27' },
  dayGold: { borderColor: 'rgba(251,191,36,0.5)', backgroundColor: '#2a2007' },
  dayRoyal: { borderColor: '#f5d87d', backgroundColor: '#4a3209' },
  dayTodayRing: { borderWidth: 2, borderColor: '#f5d87d' },
  dayNum: { color: '#d9c79b', fontSize: 8.5, fontWeight: '700' },
  dayCoinRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  dayCoins: { color: '#f5d87d', fontSize: 11.5, fontWeight: '900' },
  dayCheck: { color: '#6ee7b7', fontSize: 8.5, fontWeight: '800' },
  dailyRulesBox: {
    backgroundColor: '#07211b',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 9,
  },
  dailyRulesText: { color: '#d9c79b', fontSize: 10, lineHeight: 16, textAlign: 'right' },
  claimedDisabledBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  claimedDisabledText: { color: 'rgba(255,255,255,0.55)', fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.5 },
});
