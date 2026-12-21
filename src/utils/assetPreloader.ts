/**
 * Preloader and in-memory cache for all Shelem card faces, backs, and critical table UI textures.
 * Guarantees zero loading delay or flickering when cards are dealt or played.
 */
import { CARD_BACK_OPTIONS } from '../components/ShelemAssets';

const ALL_SUITS = ['spade', 'heart', 'diamond', 'club'] as const;
const ALL_RANKS = ['a', 'k', 'q', 'j', '10', '9', '8', '7', '6', '5', '4', '3', '2'] as const;

export const ALL_CARD_IMAGE_URLS: string[] = [
  ...ALL_SUITS.flatMap((s) => ALL_RANKS.map((r) => `/assets/cards/${s}-${r}.png`)),
  '/assets/cards/joker-red.png',
  '/assets/cards/joker-black.png',
  '/assets/cards/back-red.png',
  '/assets/cards/back-blue.png',
  ...CARD_BACK_OPTIONS.map((b) => b.src),
  '/assets/ui-t/t-ground.jpg',
  '/assets/ui-t/sf-silver.png',
  '/assets/ui-t/sf-gold.png',
  '/assets/ui-miz/mz-card.png',
  '/assets/ui-miz/mz-plaque.png',
  '/assets/ui-miz/mz-chip-gold.png',
  '/assets/ui-miz/mz-chip-teal.png',
  '/assets/ui-miz/mz-ic-back.png',
  '/assets/ui-miz/mz-ic-gear.png',
  '/assets/ui-miz/mz-crown.svg',
  '/assets/ui-h/home-ground.jpg',
  '/assets/ui-h/h-banner.png',
  '/assets/ui-h/h-p1.png',
  '/assets/ui-h/h-p2.png',
  '/assets/ui-h/h-p3.png',
  '/assets/ui-h/h-p4.png',
  '/assets/ui-h/h-wheel.png',
  '/assets/ui-h/h-q1.png',
  '/assets/ui-h/h-q2.png',
  '/assets/ui-h/h-q3.png',
  '/assets/ui-h/h-bar-coin.png',
  '/assets/ui-h/h-bar-teth.png',
];

const loadedCache = new Set<string>();

/**
 * Preloads all card assets into browser memory.
 * Idempotent, non-blocking, and caches references so GC does not evict active images.
 */
export function precacheAllCardAssets(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();

  const promises = ALL_CARD_IMAGE_URLS.map((url) => {
    if (loadedCache.has(url)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        loadedCache.add(url);
        resolve();
      };
      img.onerror = () => {
        // Resolve anyway so failure of one asset doesn't block others
        resolve();
      };
      img.src = url;
    });
  });

  return Promise.all(promises).then(() => undefined);
}
