import { APP_CONFIG } from '../config/env';
import type { BaseSuit, Card, TableTier } from '../types';

export const OFFICIAL_TABLES: TableTier[] = [
  {
    id: 'starter_joker',
    title: 'میز مبتدی - دشت اول',
    subtitle: '۴ نفره · با جوکر',
    currency: 'COINS',
    entryFee: 5,
    prizePool: 18,
    jokerMode: true,
    targetScore: 400,
  },
  {
    id: 'classic_no_joker',
    title: 'میز برنز - کلوپ دوستان',
    subtitle: '۴ نفره · بدون جوکر',
    currency: 'COINS',
    entryFee: 15,
    prizePool: 54,
    jokerMode: false,
    targetScore: 650,
  },
  {
    id: 'pro_joker',
    title: 'میز نقره‌ای - حرفه‌ای',
    subtitle: '۴ نفره · با جوکر · ضدتقلب',
    currency: 'COINS',
    entryFee: 50,
    prizePool: 180,
    jokerMode: true,
    targetScore: 900,
  },
  {
    id: 'shah_heavy',
    title: 'میز طلایی - شاه شلم',
    subtitle: '۴ نفره · با جوکر · دوربین زنده',
    currency: 'COINS',
    entryFee: 100,
    prizePool: 360,
    jokerMode: true,
    targetScore: 1100,
  },
  {
    id: 'vip_usdt',
    title: 'میز VIP تتر',
    subtitle: '۴ نفره · با جوکر · جایزه تتری',
    currency: 'USDT',
    entryFee: 1,
    prizePool: 3.6,
    jokerMode: true,
    targetScore: 1200,
  },
];

const SUIT_FILE: Record<BaseSuit, string> = {
  spades: 'spade',
  hearts: 'heart',
  diamonds: 'diamond',
  clubs: 'club',
};

export function getCardImageUri(card: Card): string {
  if (card.suit === 'joker' || card.rank === 'JOKER_RED' || card.rank === 'JOKER_BLACK') {
    const file = card.rank === 'JOKER_RED' ? 'joker-red.png' : 'joker-black.png';
    return `${APP_CONFIG.API_BASE_URL}/assets/cards/${file}`;
  }
  const s = SUIT_FILE[card.suit] || 'spade';
  const r = String(card.rank).toLowerCase();
  return `${APP_CONFIG.API_BASE_URL}/assets/cards/${s}-${r}.png`;
}

export type CardBackId = 'saltanat' | 'tazhib' | 'kashan' | 'islami';
export type TableThemeId = 'emerald' | 'sapphire' | 'obsidian';

export const CARD_BACK_OPTIONS: Array<{ id: CardBackId; label: string; relPath: string }> = [
  { id: 'saltanat', label: 'طرح سلطنت', relPath: '/gem/back-saltanat.png' },
  { id: 'tazhib', label: 'تذهیب فیروزه‌ای', relPath: '/gem/back-tazhib.png' },
  { id: 'kashan', label: 'کاشان زرین', relPath: '/gem/back-kashan.png' },
  { id: 'islami', label: 'اسلیمی یاقوتی', relPath: '/gem/back-islami.png' },
];

export const TABLE_THEME_OPTIONS: Array<{ id: TableThemeId; label: string; overlay: string; swatch: string }> = [
  { id: 'emerald', label: 'زمرد سلطنتی', overlay: 'rgba(6, 40, 29, 0.16)', swatch: '#0e4432' },
  { id: 'sapphire', label: 'لاجورد شاهانه', overlay: 'rgba(10, 28, 72, 0.42)', swatch: '#102d56' },
  { id: 'obsidian', label: 'عقیق شب', overlay: 'rgba(46, 14, 30, 0.44)', swatch: '#2e1624' },
];

export const FIAT_COIN_PACKAGES = [
  { id: 'fiat_1', coins: 500, priceToman: 150000, label: 'بسته برنزی', bonus: '' },
  { id: 'fiat_2', coins: 1000, priceToman: 300000, label: 'بسته نقره‌ای (۱ دلار)', bonus: '' },
  { id: 'fiat_3', coins: 2500, priceToman: 720000, label: 'بسته طلایی', bonus: '+۴٪ تخفیف' },
  { id: 'fiat_4', coins: 5000, priceToman: 1380000, label: 'بسته شاهانه VIP', bonus: '+۸٪ تخفیف' },
];

export const COINS_PER_USDT = 1000;
export const TRC20_WALLET_OFFICIAL = 'TLsV52sRKhNpQv8bQ7d4Z1mK92wE8pXjAa';

export const DAILY_STREAK_TABLE: Array<{ day: number; coins: number; tier: 'bronze' | 'silver' | 'gold' | 'royal' }> = [
  { day: 1, coins: 5, tier: 'bronze' },
  { day: 2, coins: 5, tier: 'bronze' },
  { day: 3, coins: 5, tier: 'bronze' },
  { day: 4, coins: 5, tier: 'bronze' },
  { day: 5, coins: 5, tier: 'bronze' },
  { day: 6, coins: 15, tier: 'silver' },
  { day: 7, coins: 15, tier: 'silver' },
  { day: 8, coins: 15, tier: 'silver' },
  { day: 9, coins: 15, tier: 'silver' },
  { day: 10, coins: 15, tier: 'silver' },
  { day: 11, coins: 50, tier: 'gold' },
  { day: 12, coins: 50, tier: 'gold' },
  { day: 13, coins: 50, tier: 'gold' },
  { day: 14, coins: 50, tier: 'gold' },
  { day: 15, coins: 100, tier: 'royal' },
];

export const REFERRAL_LOYAL_FRIEND_TARGET = 25;

export const VIP_SKINS: Array<{
  id: 'none' | 'gold_shades' | 'thug_glasses' | 'heart_glasses' | 'cyber_visor';
  name: string;
  description: string;
  priceCoins: number;
  vipOnly: boolean;
  badge?: string;
}> = [
  {
    id: 'none',
    name: 'بدون عینک',
    description: 'نمایش تصویر خام و طبیعی دوربین شما',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'gold_shades',
    name: 'عینک طلایی شاه',
    description: 'فریم طلایی کلاسیک هماهنگ با حرکت سر و چشم',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'thug_glasses',
    name: 'عینک پیکسلی مشکی',
    description: 'استایل باحال و پیکسلی برای میزهای رقابتی',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'heart_glasses',
    name: 'عینک قلبی قرمز',
    description: 'عینک شیک و فانتزی ویژه چت تصویری',
    priceCoins: 0,
    vipOnly: false,
  },
  {
    id: 'cyber_visor',
    name: 'ویزور نئونی آینده',
    description: 'عینک فیروزه‌ای درخشان با افکت لیزری زنده',
    priceCoins: 250,
    vipOnly: true,
    badge: 'جدید',
  },
];

export const WHEEL_PRIZES: Array<{
  id: string;
  label: string;
  type: 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D';
  value: number;
  color: string;
}> = [
  { id: 'p1', label: '۵ سکه', type: 'COINS', value: 5, color: '#0d4f40' },
  { id: 'p2', label: 'اسکین ۷ روزه', type: 'SKIN_7D', value: 7, color: '#3e276b' },
  { id: 'p3', label: '۱۰ سکه', type: 'COINS', value: 10, color: '#145340' },
  { id: 'p4', label: '۳ روز VIP', type: 'VIP_3D', value: 3, color: '#785113' },
  { id: 'p5', label: '۲۰ سکه', type: 'COINS', value: 20, color: '#0b4437' },
  { id: 'p6', label: '۱ تتر', type: 'USDT', value: 1, color: '#10625b' },
  { id: 'p7', label: '۳۰ سکه', type: 'COINS', value: 30, color: '#5f3b0c' },
  { id: 'p8', label: '۵۰ سکه', type: 'COINS', value: 50, color: '#845916' },
];

export function getCardBackUri(cardBack: CardBackId = 'saltanat'): string {
  const opt = CARD_BACK_OPTIONS.find((b) => b.id === cardBack) || CARD_BACK_OPTIONS[0];
  return `${APP_CONFIG.API_BASE_URL}/assets${opt.relPath}`;
}

export function uiAsset(relativePath: string): string {
  const clean = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  return `${APP_CONFIG.API_BASE_URL}/assets${clean}`;
}

export function getAbsoluteAssetUri(path?: string): string {
  if (!path) return `${APP_CONFIG.API_BASE_URL}/assets/av-me.jpg`;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${APP_CONFIG.API_BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}
