import React, { useEffect, useState } from 'react';

export interface CoinFlyBurst {
  id: number;
  count: number;
  fromX: number;
  fromY: number;
  asset?: 'COINS' | 'USDT';
}

interface CoinFlyOverlayProps {
  burst: CoinFlyBurst | null;
}

interface ParticleSpec {
  id: string;
  startX: number;
  startY: number;
  cpX: number;
  cpY: number;
  endX: number;
  endY: number;
  delay: number;
  duration: number;
  asset: 'COINS' | 'USDT';
}

function pulseTarget(asset: 'COINS' | 'USDT') {
  const selector = asset === 'USDT' ? '[data-usdt-target="true"]' : '[data-coin-target="true"]';
  const target = document.querySelector<HTMLElement>(selector) || document.querySelector<HTMLElement>('[data-coin-target="true"]');
  if (!target) return;
  try {
    target.animate(
      [
        { transform: 'scale(1)', filter: 'brightness(1)' },
        { transform: 'scale(1.18)', filter: 'brightness(1.38)' },
        { transform: 'scale(1)', filter: 'brightness(1)' },
      ],
      { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  } catch {
    // ignore environments without Web Animations API
  }
}

export function CoinFlyOverlay({ burst }: CoinFlyOverlayProps) {
  const [particles, setParticles] = useState<ParticleSpec[]>([]);

  useEffect(() => {
    if (!burst) return;

    const asset = burst.asset || 'COINS';
    const selector = asset === 'USDT' ? '[data-usdt-target="true"]' : '[data-coin-target="true"]';
    const targetEl =
      document.querySelector<HTMLElement>(selector) ||
      document.querySelector<HTMLElement>('[data-coin-target="true"]');

    const targetRect = targetEl?.getBoundingClientRect();
    const endX = targetRect
      ? targetRect.left + targetRect.width * 0.5
      : window.innerWidth * 0.5;
    const endY = targetRect ? targetRect.top + targetRect.height * 0.5 : 36;

    const count = Math.min(14, Math.max(5, burst.count));
    const next: ParticleSpec[] = Array.from({ length: count }, (_, idx) => {
      const spreadX = (Math.random() - 0.5) * 90;
      const spreadY = (Math.random() - 0.5) * 56;
      const startX = burst.fromX + spreadX;
      const startY = burst.fromY + spreadY;
      const cpX = (startX + endX) * 0.5 + (Math.random() - 0.5) * 140;
      const cpY = Math.min(startY, endY) - 45 - Math.random() * 80;
      return {
        id: `${burst.id}_${idx}`,
        startX,
        startY,
        cpX,
        cpY,
        endX,
        endY,
        delay: idx * 55,
        duration: 640 + Math.random() * 200,
        asset,
      };
    });

    setParticles((prev) => [...prev, ...next]);

    const timers: number[] = [];
    next.forEach((p, idx) => {
      const t = window.setTimeout(() => {
        if (idx % 2 === 0 || idx === next.length - 1) {
          pulseTarget(asset);
        }
      }, p.delay + p.duration - 60);
      timers.push(t);
    });

    const cleanupTimer = window.setTimeout(() => {
      const ids = new Set(next.map((p) => p.id));
      setParticles((prev) => prev.filter((item) => !ids.has(item.id)));
    }, 1500);
    timers.push(cleanupTimer);

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [burst]);

  if (particles.length === 0) return null;

  return (
    <div className="fixed inset-0 z-[9999] pointer-events-none overflow-hidden" aria-hidden="true">
      {particles.map((p) => (
        <FlyingCoinParticle key={p.id} spec={p} />
      ))}
    </div>
  );
}

function FlyingCoinParticle({ spec }: { spec: ParticleSpec }) {
  const ref = React.useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const frames: Keyframe[] = [];
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      const x = omt * omt * spec.startX + 2 * omt * t * spec.cpX + t * t * spec.endX;
      const y = omt * omt * spec.startY + 2 * omt * t * spec.cpY + t * t * spec.endY;
      const scale = i === 0 ? 0.5 : i < 3 ? 1.15 : 1 - t * 0.38;
      const opacity = i === steps ? 0.15 : 1;
      frames.push({
        transform: `translate(${x - 13}px, ${y - 13}px) scale(${scale.toFixed(2)}) rotate(${Math.round(t * 540)}deg)`,
        opacity,
      });
    }

    try {
      el.animate(frames, {
        duration: spec.duration,
        delay: spec.delay,
        easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)',
        fill: 'forwards',
      });
    } catch {
      // Fallback final position
      el.style.transform = `translate(${spec.endX - 13}px, ${spec.endY - 13}px)`;
    }
  }, [spec]);

  return (
    <div
      ref={ref}
      className={`fixed top-0 left-0 w-7 h-7 rounded-full flex items-center justify-center font-black text-[11px] shadow-xl border-2 ${
        spec.asset === 'USDT'
          ? 'bg-gradient-to-br from-[#5eead4] via-[#14b8a6] to-[#0f766e] border-[#ccfbf1] text-[#042f2e]'
          : 'bg-gradient-to-br from-[#fef08a] via-[#f59e0b] to-[#b45309] border-[#fef9c3] text-[#451a03]'
      }`}
      style={{
        transform: `translate(${spec.startX - 13}px, ${spec.startY - 13}px) scale(0.4)`,
        opacity: 0,
      }}
    >
      {spec.asset === 'USDT' ? 'توکر' : '◈'}
    </div>
  );
}
