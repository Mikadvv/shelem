import React, { useState } from 'react';
import { Crown, Shield, Sparkles, User } from 'lucide-react';
import { Card, VipSkinId } from '../types/shelem';
import { toFa } from '../utils/formatters';
import { getCardAssetPath, getCardLabelFa, SUIT_SYMBOLS } from '../utils/shelemEngine';

export type CardBackId = 'saltanat' | 'tazhib' | 'kashan' | 'islami';

export function SeatPingBadge({
  pingMs,
  className = '',
}: {
  pingMs?: number | null;
  className?: string;
}) {
  const ms = typeof pingMs === 'number' && pingMs > 0 ? Math.round(pingMs) : null;
  const displayVal = ms ?? 42;

  let activeBars = 4;
  let barColor = '#4ade80';
  if (displayVal > 240) {
    activeBars = 1;
    barColor = '#f87171';
  } else if (displayVal > 130) {
    activeBars = 2;
    barColor = '#fbbf24';
  } else if (displayVal > 65) {
    activeBars = 3;
    barColor = '#4ade80';
  }

  const heights = [3.5, 6, 8.5, 11];

  return (
    <div
      className={`seat-ping ${className}`}
      title={`پینگ به سرور: ${toFa(displayVal)} میلی‌ثانیه`}
      aria-label={`پینگ ${toFa(displayVal)} میلی‌ثانیه`}
    >
      <div className="ping-bars" aria-hidden="true">
        {heights.map((h, i) => (
          <span
            key={i}
            className="ping-bar"
            style={{
              height: `${h}px`,
              backgroundColor: i < activeBars ? barColor : 'rgba(255,255,255,0.22)',
            }}
          />
        ))}
      </div>
      <span className="ping-val tabular-nums">{toFa(displayVal)}</span>
    </div>
  );
}


export const CARD_BACK_OPTIONS: { id: CardBackId; label: string; src: string }[] = [
  { id: 'saltanat', label: 'طرح سلطنت', src: '/assets/gem/back-saltanat.png' },
  { id: 'tazhib', label: 'تذهیب فیروزه‌ای', src: '/assets/gem/back-tazhib.png' },
  { id: 'kashan', label: 'کاشان زرین', src: '/assets/gem/back-kashan.png' },
  { id: 'islami', label: 'اسلیمی یاقوتی', src: '/assets/gem/back-islami.png' },
];

export function ResilientImg({
  src,
  alt,
  className = '',
  style,
  fallback,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  fallback?: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-[#0a2e25] text-[#d4af37] ${className}`} style={style}>
        {fallback ?? <Sparkles className="w-5 h-5 opacity-70" />}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      style={style}
      draggable={false}
    />
  );
}

export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'w-24 h-24' : size === 'md' ? 'w-12 h-12' : 'w-9 h-9';
  return (
    <div className={`relative shrink-0 rounded-full border-2 border-[#d4af37]/80 bg-[#06221b] p-0.5 shadow-lg ${dim}`}>
      <ResilientImg
        src="/assets/gem/brand-mark.png"
        alt="لایو شلم"
        className="w-full h-full object-cover rounded-full"
        fallback={<Crown className="w-1/2 h-1/2 text-[#f5d87d]" />}
      />
    </div>
  );
}

export function VipSkinOverlay({ skin }: { skin: VipSkinId }) {
  if (skin === 'none') return null;
  if (skin === 'gold_shades') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[34%] flex justify-center items-center gap-0.5 z-20">
        <div className="w-3.5 h-2.5 rounded-sm bg-[#121620] border border-[#f5d87d] shadow" />
        <div className="w-1 h-0.5 bg-[#f5d87d]" />
        <div className="w-3.5 h-2.5 rounded-sm bg-[#121620] border border-[#f5d87d] shadow" />
      </div>
    );
  }
  if (skin === 'thug_glasses') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[34%] flex justify-center items-center gap-0.5 z-20">
        <div className="w-3.5 h-2 bg-black border border-white/60" />
        <div className="w-1 h-0.5 bg-black" />
        <div className="w-3.5 h-2 bg-black border border-white/60" />
      </div>
    );
  }
  if (skin === 'heart_glasses') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[31%] flex justify-center items-center gap-1 z-20 text-[10px] text-pink-400 drop-shadow">
        <span>♥</span>
        <span>♥</span>
      </div>
    );
  }
  if (skin === 'cyber_visor') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-[34%] flex justify-center z-20">
        <div className="w-9 h-2.5 rounded-md bg-cyan-400/45 border border-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.85)]" />
      </div>
    );
  }
  return null;
}

export function AvatarPortrait({
  src,
  name,
  isVip,
  skin = 'none',
  size = 'md',
}: {
  src: string;
  name: string;
  isVip?: boolean;
  skin?: VipSkinId;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}) {
  const sizes = {
    xs: 'w-8 h-8',
    sm: 'w-10 h-10',
    md: 'w-12 h-12',
    lg: 'w-16 h-16',
    xl: 'w-24 h-24',
  };

  return (
    <div className={`relative shrink-0 ${sizes[size]}`}>
      <VipSkinOverlay skin={skin} />
      <div
        className={`w-full h-full sl-gold-ring p-[2.5px] ${
          isVip ? 'shadow-[0_0_12px_rgba(237,220,174,0.45)]' : ''
        }`}
      >
        <div className="w-full h-full rounded-full overflow-hidden bg-[#09271f] border border-[#2e1f0a]/80">
          <ResilientImg
            src={src}
            alt={name}
            className="w-full h-full object-cover"
            fallback={<User className="w-1/2 h-1/2 text-[#d4af37]/70" />}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Borderless PNG playing card face / back matching the art-kit `.cardface` & card assets (`«پاسورها حاشیه نباید داشته باشن»`).
 */
export function PlayingCardView({
  card,
  faceDown = false,
  cardBack = 'saltanat',
  playable = true,
  selected = false,
  size = 'md',
  className = '',
  style,
  onClick,
}: {
  card?: Card;
  faceDown?: boolean;
  cardBack?: CardBackId;
  playable?: boolean;
  selected?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'fill';
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}) {
  const [imgError, setImgError] = useState(false);

  const dims = {
    xs: 'w-9 h-[52px]',
    sm: 'w-12 h-[68px]',
    md: 'w-14 h-20 sm:w-16 sm:h-[92px]',
    lg: 'w-[68px] h-[98px] sm:w-[76px] sm:h-[110px]',
    fill: 'w-full h-full',
  };

  const backOption = CARD_BACK_OPTIONS.find((b) => b.id === cardBack) || CARD_BACK_OPTIONS[0];

  if (faceDown || !card) {
    return (
      <div
        className={`${dims[size]} relative overflow-hidden rounded-[6px] select-none shrink-0 shadow-[0_4px_10px_rgba(0,0,0,0.45)] ${className}`}
        style={style}
      >
        <ResilientImg
          src={backOption.src}
          alt="پشت کارت"
          className="w-full h-full object-cover rounded-[6px]"
          fallback={<Shield className="w-4 h-4 text-[#d4af37]" />}
        />
      </div>
    );
  }

  const assetSrc = getCardAssetPath(card);
  const isRed = card.suit === 'hearts' || card.suit === 'diamonds' || card.rank === 'JOKER_RED';

  const interactiveEl = (
    <div
      className={`cardface w-full h-full ${selected ? 'ring-2 ring-[#f5d87d]' : ''} ${
        !playable && onClick ? 'opacity-55 grayscale-[30%]' : ''
      }`}
    >
      {!imgError ? (
        <img
          src={assetSrc}
          alt={getCardLabelFa(card)}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          draggable={false}
        />
      ) : (
        <div
          className={`w-full h-full flex flex-col items-center justify-center p-1 font-bold bg-[#fdfbf4] rounded-[6px] ${
            isRed ? 'text-red-600' : 'text-slate-900'
          }`}
        >
          <span className="text-sm leading-none">
            {card.rank === 'JOKER_RED' || card.rank === 'JOKER_BLACK' ? 'JKR' : card.rank}
          </span>
          <span className="text-base leading-none mt-0.5">
            {card.suit === 'joker' ? '★' : SUIT_SYMBOLS[card.suit]}
          </span>
        </div>
      )}
    </div>
  );

  if (!onClick) {
    return (
      <div className={`${dims[size]} relative select-none shrink-0 ${className}`} style={style}>
        {interactiveEl}
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={!playable}
      onClick={onClick}
      aria-label={getCardLabelFa(card)}
      style={style}
      className={`${dims[size]} relative select-none shrink-0 bg-transparent border-0 p-0 transition-transform duration-150 ${
        selected ? '-translate-y-2.5 z-20' : playable ? 'cursor-pointer hover:-translate-y-1' : 'cursor-not-allowed'
      } ${className}`}
    >
      {interactiveEl}
    </button>
  );
}
