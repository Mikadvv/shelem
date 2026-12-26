import React, { useCallback, useEffect, useRef, useState } from 'react';
import App from './App.tsx';
import RnApp from '../mobile-rn/App';

type PreviewMode = 'rn' | 'web';

function getInitialMode(): PreviewMode {
  if (typeof window === 'undefined') return 'rn';
  const param = new URLSearchParams(window.location.search).get('view');
  if (param === 'web') return 'web';
  return 'rn';
}

function LoadingScreen() {
  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
        background: 'radial-gradient(circle at 50% 35%, #0b2b2b 0%, #041418 60%, #020b0d 100%)',
        color: '#f5d87d',
        fontFamily: 'Vazirmatn, system-ui, -apple-system, sans-serif',
      }}
    >
      <style>{`@keyframes shelem-spin { to { transform: rotate(360deg); } }`}</style>
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: '50%',
          border: '4px solid rgba(245, 216, 125, 0.18)',
          borderTopColor: '#f5d87d',
          animation: 'shelem-spin 0.9s linear infinite',
        }}
      />
      <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: 0.5 }}>لایو شلم</div>
      <div style={{ fontSize: 13, color: 'rgba(236, 244, 255, 0.7)' }}>در حال بارگذاری…</div>
    </div>
  );
}

/**
 * Production web shell:
 *  - renders the React-Native app through react-native-web
 *  - shows a loading screen while booting and right after leaving fullscreen
 *  - always shows a tiny translucent, draggable fullscreen button
 *  - locks the screen orientation to portrait while fullscreen
 *  - warms the browser asset cache (Cache Storage) for the next game
 */
export function RnPreviewShell() {
  const [mode] = useState<PreviewMode>(getInitialMode);
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [btnPos, setBtnPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 12, y: 96 };
    return { x: Math.max(8, window.innerWidth - 54), y: Math.max(8, Math.round(window.innerHeight * 0.35)) };
  });
  const dragRef = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const movedRef = useRef(false);
  const loadingTimer = useRef<number | null>(null);

  // First-load loading screen (short, purely visual — the app boots behind it).
  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 1300);
    return () => window.clearTimeout(t);
  }, []);

  // Warm the browser Cache Storage with the game artwork so the next game opens instantly.
  useEffect(() => {
    const warm = async () => {
      try {
        if (typeof caches === 'undefined') return;
        const res = await fetch('/assets/asset-manifest.json', { cache: 'no-cache' });
        if (!res.ok) return;
        const json = (await res.json()) as { files?: Array<{ p?: string }> };
        const files = Array.isArray(json?.files) ? json.files : [];
        const cache = await caches.open('shelem-assets-v1');
        let added = 0;
        for (const f of files) {
          if (!f?.p) continue;
          const url = `/assets/${f.p}`;
          if (await cache.match(url)) continue;
          try {
            const r = await fetch(url);
            if (r.ok) {
              await cache.put(url, r);
              added += 1;
            }
          } catch {
            // skip individual failures
          }
          if (added >= 350) break;
        }
      } catch {
        // Cache Storage unavailable (private mode etc.) — ignore
      }
    };
    const t = window.setTimeout(() => void warm(), 2600);
    return () => window.clearTimeout(t);
  }, []);

  // Track fullscreen: lock orientation to portrait inside fullscreen, and show the
  // loading screen again for a moment right after leaving fullscreen.
  useEffect(() => {
    const onChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (fs) {
        try {
          (screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation
            ?.lock?.('portrait')
            ?.catch?.(() => {});
        } catch {
          // orientation lock not supported
        }
      } else {
        try {
          (screen as unknown as { orientation?: { unlock?: () => void } }).orientation?.unlock?.();
        } catch {
          // ignore
        }
        setLoading(true);
        if (loadingTimer.current) window.clearTimeout(loadingTimer.current);
        loadingTimer.current = window.setTimeout(() => setLoading(false), 700);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser refused fullscreen (not a user gesture / unsupported)
    }
  }, []);

  const onBtnDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: btnPos.x,
      originY: btnPos.y,
      moved: false,
    };
    movedRef.current = false;
  };

  const onBtnMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    if (!d.moved) return;
    movedRef.current = true;
    const size = 36;
    const nx = Math.min(Math.max(4, d.originX + dx), window.innerWidth - size - 4);
    const ny = Math.min(Math.max(4, d.originY + dy), window.innerHeight - size - 4);
    setBtnPos({ x: nx, y: ny });
  };

  const onBtnUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const wasDrag = d.moved;
    dragRef.current = null;
    if (!wasDrag && !movedRef.current) void toggleFullscreen();
  };

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#020b09]"
      style={{ fontFamily: 'Vazirmatn, system-ui, -apple-system, sans-serif' }}
    >
      {mode === 'web' ? (
        <div className="relative h-full w-full overflow-hidden">
          <App />
        </div>
      ) : (
        <div dir="ltr" className="flex h-full w-full flex-col overflow-hidden bg-[#000a14]">
          <RnApp />
        </div>
      )}

      {/* Tiny minimal translucent fullscreen button — drag it anywhere, tap to toggle */}
      <div
        dir="ltr"
        onPointerDown={onBtnDown}
        onPointerMove={onBtnMove}
        onPointerUp={onBtnUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        title={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
        style={{
          position: 'fixed',
          left: btnPos.x,
          top: btnPos.y,
          width: 36,
          height: 36,
          borderRadius: 18,
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(8, 26, 40, 0.28)',
          border: '1px solid rgba(255, 255, 255, 0.18)',
          color: 'rgba(255, 255, 255, 0.62)',
          fontSize: 15,
          lineHeight: 1,
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          cursor: 'grab',
          backdropFilter: 'blur(2px)',
        }}
      >
        {isFullscreen ? '⤡' : '⛶'}
      </div>

      {loading && <LoadingScreen />}
    </div>
  );
}
