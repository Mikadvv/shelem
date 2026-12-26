import React, { useCallback, useEffect, useRef, useState } from 'react';
import App from './App.tsx';
import RnApp from '../mobile-rn/App';
import { BootSyncScreen } from '../mobile-rn/src/components/BootSyncScreen';
import { useBootSnapshot } from '../mobile-rn/src/bootStatus';

type PreviewMode = 'rn' | 'web';

function getInitialMode(): PreviewMode {
  if (typeof window === 'undefined') return 'rn';
  const param = new URLSearchParams(window.location.search).get('view');
  if (param === 'web') return 'web';
  return 'rn';
}

/**
 * Production web shell:
 *  - renders the React-Native app through react-native-web (always kept mounted, so
 *    sessions, rooms, WebRTC connections and the current screen survive every
 *    fullscreen / permission prompt without being torn down);
 *  - when the browser is NOT in fullscreen it covers the app with the royal
 *    BootSyncScreen (the same joker mini-game loading screen as Android): while
 *    booting it shows real loading progress, once everything is loaded and
 *    connected it shows the "use fullscreen mode" hint + language picker;
 *  - always shows a tiny translucent, draggable fullscreen button;
 *  - locks the screen orientation to portrait while fullscreen.
 */
export function RnPreviewShell() {
  const [mode] = useState<PreviewMode>(getInitialMode);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const boot = useBootSnapshot();
  const [btnPos, setBtnPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 12, y: 96 };
    return { x: Math.max(8, window.innerWidth - 54), y: Math.max(8, Math.round(window.innerHeight * 0.35)) };
  });
  const dragRef = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const movedRef = useRef(false);

  // Track fullscreen: lock orientation to portrait inside fullscreen, release on exit.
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
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser refused fullscreen (not a user gesture / unsupported)
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser refused fullscreen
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

  const showGate = mode === 'rn' && !isFullscreen;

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

      {/* Web gate: while not fullscreen the loading / fullscreen-hint screen covers the app.
          The app underneath stays mounted and keeps its session, room and media alive. */}
      {showGate && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9990,
            display: 'flex',
            background: '#031510',
          }}
        >
          <BootSyncScreen
            authStatus={boot.authStatus}
            configStatus={boot.configStatus}
            assetStatus={boot.assetStatus}
            assetPrep={boot.assetPrep}
            onRetryAssets={boot.retryAssets}
            onSkipAssets={boot.skipAssets}
            fullscreenHint={boot.ready}
            onEnterFullscreen={() => void enterFullscreen()}
            showLanguageSelector
          />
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
    </div>
  );
}
