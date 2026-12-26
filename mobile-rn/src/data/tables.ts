import { t } from "../i18n";
import { APP_CONFIG } from '../config/env';
import { resolveAssetUri } from './assetCache';
import type { BaseSuit, Card, TableTier } from '../types';
export const OFFICIAL_TABLES: TableTier[] = [{
  id: 'starter_joker',
  gameType: 'shelem',
  title: t("k1kh485j"),
  subtitle: t("k1tr21m4"),
  currency: 'COINS',
  entryFee: 5,
  prizePool: 18,
  jokerMode: true,
  targetScore: 400
}, {
  id: 'classic_no_joker',
  gameType: 'shelem',
  title: t("kafkkfu"),
  subtitle: t("k9qr0ci"),
  currency: 'COINS',
  entryFee: 15,
  prizePool: 54,
  jokerMode: false,
  targetScore: 650
}, {
  id: 'pro_joker',
  gameType: 'shelem',
  title: t("k5uzhvd"),
  subtitle: t("k6fcx34"),
  currency: 'COINS',
  entryFee: 50,
  prizePool: 180,
  jokerMode: true,
  targetScore: 900
}, {
  id: 'shah_heavy',
  gameType: 'shelem',
  title: t("k1jhj71n"),
  subtitle: t("k10r646r"),
  currency: 'COINS',
  entryFee: 100,
  prizePool: 360,
  jokerMode: true,
  targetScore: 1100
}, {
  id: 'vip_usdt',
  gameType: 'shelem',
  title: t("khzkjgc"),
  subtitle: t("k17nqn0s"),
  currency: 'USDT',
  entryFee: 1,
  prizePool: 3.6,
  jokerMode: true,
  targetScore: 1200
}];

export const OFFICIAL_HOKM_TABLES: TableTier[] = [{
  id: 'hokm_starter',
  gameType: 'hokm',
  title: 'میز مبتدی حکم',
  subtitle: '۴ نفره · ۷ دست / ۷ دور',
  currency: 'COINS',
  entryFee: 5,
  prizePool: 18,
  jokerMode: false,
  targetScore: 7,
  targetRounds: 7,
}, {
  id: 'hokm_classic',
  gameType: 'hokm',
  title: 'میز برنز حکم',
  subtitle: '۴ نفره · کوت و سپر کوت',
  currency: 'COINS',
  entryFee: 15,
  prizePool: 54,
  jokerMode: false,
  targetScore: 7,
  targetRounds: 7,
}, {
  id: 'hokm_pro',
  gameType: 'hokm',
  title: 'میز نقره‌ای حکم',
  subtitle: '۴ نفره · حرفه‌ای · ضدتقلب',
  currency: 'COINS',
  entryFee: 50,
  prizePool: 180,
  jokerMode: false,
  targetScore: 7,
  targetRounds: 7,
}, {
  id: 'hokm_shah',
  gameType: 'hokm',
  title: 'میز طلایی حکم',
  subtitle: '۴ نفره · دوربین زنده',
  currency: 'COINS',
  entryFee: 100,
  prizePool: 360,
  jokerMode: false,
  targetScore: 7,
  targetRounds: 7,
}, {
  id: 'hokm_vip_usdt',
  gameType: 'hokm',
  title: 'میز VIP توکر حکم',
  subtitle: '۴ نفره · جایزه توکری',
  currency: 'USDT',
  entryFee: 1,
  prizePool: 3.6,
  jokerMode: false,
  targetScore: 7,
  targetRounds: 7,
}];
const SUIT_FILE: Record<BaseSuit, string> = {
  spades: 'spade',
  hearts: 'heart',
  diamonds: 'diamond',
  clubs: 'club'
};
export function getCardImageUri(card: Card): string {
  if (card.suit === 'joker' || card.rank === 'JOKER_RED' || card.rank === 'JOKER_BLACK') {
    const file = card.rank === 'JOKER_RED' ? 'joker-red.webp' : 'joker-black.webp';
    return resolveAssetUri(`/cards/${file}`);
  }
  const s = SUIT_FILE[card.suit] || 'spade';
  const r = String(card.rank).toLowerCase();
  return resolveAssetUri(`/cards/${s}-${r}.webp`);
}
export type CardBackId = 'saltanat' | 'tazhib' | 'kashan' | 'islami';
export type TableThemeId = 'emerald' | 'sapphire' | 'obsidian';
export const CARD_BACK_OPTIONS: Array<{
  id: CardBackId;
  label: string;
  relPath: string;
}> = [{
  id: 'saltanat',
  label: t("k1kac8t4"),
  relPath: '/gem/back-saltanat.webp'
}, {
  id: 'tazhib',
  label: t("kapgcwo"),
  relPath: '/gem/back-tazhib.webp'
}, {
  id: 'kashan',
  label: t("k14e3ey3"),
  relPath: '/gem/back-kashan.webp'
}, {
  id: 'islami',
  label: t("kmdlmtv"),
  relPath: '/gem/back-islami.webp'
}];
export const TABLE_THEME_OPTIONS: Array<{
  id: TableThemeId;
  label: string;
  overlay: string;
  swatch: string;
}> = [{
  id: 'emerald',
  label: t("kag4bba"),
  overlay: 'rgba(6, 40, 29, 0.16)',
  swatch: '#0e4432'
}, {
  id: 'sapphire',
  label: t("k3e24sa"),
  overlay: 'rgba(10, 28, 72, 0.42)',
  swatch: '#102d56'
}, {
  id: 'obsidian',
  label: t("k7tyi0a"),
  overlay: 'rgba(46, 14, 30, 0.44)',
  swatch: '#2e1624'
}];
export const FIAT_COIN_PACKAGES = [{
  id: 'fiat_1',
  coins: 500,
  priceToman: 150000,
  label: t("kxe03ji"),
  bonus: ''
}, {
  id: 'fiat_2',
  coins: 1000,
  priceToman: 300000,
  label: t("k1939b8d"),
  bonus: ''
}, {
  id: 'fiat_3',
  coins: 2500,
  priceToman: 720000,
  label: t("kxoze7f"),
  bonus: t("k1ewmygk")
}, {
  id: 'fiat_4',
  coins: 5000,
  priceToman: 1380000,
  label: t("k1i3fy7q"),
  bonus: t("ksztbp4")
}];
export const COINS_PER_USDT = 1000;
export const TRC20_WALLET_OFFICIAL = 'TLsV52sRKhNpQv8bQ7d4Z1mK92wE8pXjAa';
export const DAILY_STREAK_TABLE: Array<{
  day: number;
  coins: number;
  tier: 'bronze' | 'silver' | 'gold' | 'royal';
}> = [{
  day: 1,
  coins: 5,
  tier: 'bronze'
}, {
  day: 2,
  coins: 5,
  tier: 'bronze'
}, {
  day: 3,
  coins: 5,
  tier: 'bronze'
}, {
  day: 4,
  coins: 5,
  tier: 'bronze'
}, {
  day: 5,
  coins: 5,
  tier: 'bronze'
}, {
  day: 6,
  coins: 15,
  tier: 'silver'
}, {
  day: 7,
  coins: 15,
  tier: 'silver'
}, {
  day: 8,
  coins: 15,
  tier: 'silver'
}, {
  day: 9,
  coins: 15,
  tier: 'silver'
}, {
  day: 10,
  coins: 15,
  tier: 'silver'
}, {
  day: 11,
  coins: 50,
  tier: 'gold'
}, {
  day: 12,
  coins: 50,
  tier: 'gold'
}, {
  day: 13,
  coins: 50,
  tier: 'gold'
}, {
  day: 14,
  coins: 50,
  tier: 'gold'
}, {
  day: 15,
  coins: 100,
  tier: 'royal'
}];
export const REFERRAL_LOYAL_FRIEND_TARGET = 25;
export const VIP_SKINS: Array<{
  id: 'none' | 'gold_shades' | 'thug_glasses' | 'heart_glasses' | 'cyber_visor';
  name: string;
  description: string;
  priceCoins: number;
  vipOnly: boolean;
  badge?: string;
}> = [{
  id: 'none',
  name: t("kauo2ou"),
  description: t("k1qkfdb"),
  priceCoins: 0,
  vipOnly: false
}, {
  id: 'gold_shades',
  name: t("ke4eadx"),
  description: t("k18lhspk"),
  priceCoins: 0,
  vipOnly: false
}, {
  id: 'thug_glasses',
  name: t("k1nhrzbx"),
  description: t("k13eztra"),
  priceCoins: 0,
  vipOnly: false
}, {
  id: 'heart_glasses',
  name: t("k3adycd"),
  description: t("kr1u31v"),
  priceCoins: 0,
  vipOnly: false
}, {
  id: 'cyber_visor',
  name: t("kqq23n8"),
  description: t("k1mwkyn1"),
  priceCoins: 250,
  vipOnly: true,
  badge: t("kzh3l3v")
}];
export const WHEEL_PRIZES: Array<{
  id: string;
  label: string;
  type: 'COINS' | 'USDT' | 'VIP_3D' | 'SKIN_7D';
  value: number;
  color: string;
}> = [{
  id: 'p1',
  label: t("k1174gcd"),
  type: 'COINS',
  value: 5,
  color: '#0d4f40'
}, {
  id: 'p2',
  label: t("k1uuv6v7"),
  type: 'SKIN_7D',
  value: 7,
  color: '#3e276b'
}, {
  id: 'p3',
  label: t("k1ep0489"),
  type: 'COINS',
  value: 10,
  color: '#145340'
}, {
  id: 'p4',
  label: t("k1ahah1u"),
  type: 'VIP_3D',
  value: 3,
  color: '#785113'
}, {
  id: 'p5',
  label: t("k1fcaxai"),
  type: 'COINS',
  value: 20,
  color: '#0b4437'
}, {
  id: 'p6',
  label: t("k114aha3"),
  type: 'USDT',
  value: 1,
  color: '#10625b'
}, {
  id: 'p7',
  label: t("k1fzlqcr"),
  type: 'COINS',
  value: 30,
  color: '#5f3b0c'
}, {
  id: 'p8',
  label: t("k1ha7ch9"),
  type: 'COINS',
  value: 50,
  color: '#845916'
}];
export function getCardBackUri(cardBack: CardBackId = 'saltanat'): string {
  const opt = CARD_BACK_OPTIONS.find(b => b.id === cardBack) || CARD_BACK_OPTIONS[0];
  return resolveAssetUri(opt.relPath);
}
export function uiAsset(relativePath: string): string {
  return resolveAssetUri(relativePath);
}
export function getAbsoluteAssetUri(path?: string): string {
  if (!path) return resolveAssetUri('/av-me.webp');
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const clean = path.startsWith('/') ? path : `/${path}`;
  // `/assets/...` artwork can come from the local cache; other server-relative
  // paths (e.g. uploaded avatars) are resolved against the API origin as before.
  if (clean.startsWith('/assets/')) return resolveAssetUri(clean);
  return `${APP_CONFIG.API_BASE_URL}${clean}`;
}
