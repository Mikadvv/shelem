export const COLORS = {
  bgDeep: '#041410',
  bgSurface: '#08251d',
  bgCard: '#0c3329',
  bgInput: '#031712',
  bgBlue: '#0b2538',
  bgRed: '#3a1418',
  gold: '#f5d87d',
  goldMid: '#d4af37',
  goldDark: '#8c6b1a',
  emerald: '#167963',
  emeraldBright: '#2dd4bf',
  textPrimary: '#fdf6e6',
  textSecondary: '#d9c79b',
  textMuted: '#8ba49b',
  danger: '#ff7b70',
  success: '#4ade80',
  borderGold: 'rgba(212, 175, 55, 0.35)',
  borderSubtle: 'rgba(255, 255, 255, 0.12)',
} as const;

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFa(value: number | string): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

export function formatCoins(value: number): string {
  const safe = Number.isFinite(value) ? Math.floor(value) : 0;
  return toFa(safe.toLocaleString('en-US'));
}

/**
 * Coin balance for the status-bar wallet chips.
 * Rendered with Latin digits (same as the USDT chip) so both chips of the
 * status bar read consistently: 1,250  ·  0.00 توکر
 */
export function formatCoinsEn(value: number): string {
  const safe = Number.isFinite(value) ? Math.floor(value) : 0;
  return safe.toLocaleString('en-US');
}

export function formatUsdt(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(2);
}

export function formatTimeFa(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
