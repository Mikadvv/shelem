import React, { useCallback, useEffect, useRef, useState } from 'react';
import App from './App.tsx';
import RnApp from '../mobile-rn/App';
import { BootSyncScreen } from '../mobile-rn/src/components/BootSyncScreen';
import { useBootSnapshot } from '../mobile-rn/src/bootStatus';
import { installKeyboardOverlay } from './utils/keyboardOverlay';

type PreviewMode = 'rn' | 'web';

/** Fullscreen button geometry (CSS px). */
const FS_BTN_SIZE = 36;
/** Gap kept between the button and the viewport edge while dragging/clamping. */
const FS_BTN_EDGE = 4;
/** Default inset from the top-right corner when the user has not moved the button. */
const FS_BTN_INSET = 10;

/** Keep the button fully inside the viewport on any window size (desktop or mobile). */
function clampFsBtn(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  const maxX = Math.max(FS_BTN_EDGE, vw - FS_BTN_SIZE - FS_BTN_EDGE);
  const maxY = Math.max(FS_BTN_EDGE, vh - FS_BTN_SIZE - FS_BTN_EDGE);
  return {
    x: Math.min(Math.max(FS_BTN_EDGE, x), maxX),
    y: Math.min(Math.max(FS_BTN_EDGE, y), maxY),
  };
}

/** Default resting spot: top-right corner, fully inside the viewport. */
function dockFsBtnTopRight(): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 12, y: FS_BTN_INSET };
  return clampFsBtn(window.innerWidth - FS_BTN_SIZE - FS_BTN_INSET, FS_BTN_INSET);
}

/**
 * `100dvh` is unsupported on older Android Chrome (e.g. Chrome 99 on Samsung A12);
 * an invalid `height: 100dvh` makes the fixed shell collapse to 0px and the whole
 * RN app renders blank. Detect support so we can fall back to a px height.
 */
function supportsDynamicVh(): boolean {
  try {
    return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('height', '100dvh');
  } catch {
    return false;
  }
}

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
  /**
   * iPhone Safari has no Fullscreen API for a regular element
   * (`document.documentElement.requestFullscreen` is missing), so waiting for
   * `fullscreenchange` kept the gate up forever and "ورود به بازی" never
   * entered the app. Once the user has tapped the enter button and fullscreen
   * is not available (or was refused), dismiss the gate and let the app run in
   * the normal browser viewport.
   */
  const [gateDismissed, setGateDismissed] = useState(false);
  const boot = useBootSnapshot();
  // Default resting spot: top-right corner. Once the user drags it we keep their
  // position (still clamped) instead of re-docking them on every resize.
  const [btnPos, setBtnPos] = useState<{ x: number; y: number }>(dockFsBtnTopRight);
  const dragRef = useRef<{ id: number; startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const movedRef = useRef(false);
  /** True once the user has dragged the button somewhere themselves. */
  const userPlacedRef = useRef(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [lockedShellH, setLockedShellH] = useState<number | null>(null);
  /** Fallback for browsers without `dvh` support (kept in sync with the visible viewport). */
  const [dvhOk] = useState<boolean>(supportsDynamicVh);
  const [fallbackVh, setFallbackVh] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight || 800 : 800
  );

  useEffect(() => {
    return installKeyboardOverlay({
      getShellElement: () => shellRef.current,
      onViewportLockChange: (h) => setLockedShellH(h),
    });
  }, []);

  // Keep the floating button inside the viewport: on resize / rotate / fullscreen
  // enter-exit (the desktop viewport can shrink or grow a lot) re-dock it to the
  // top-right when it was never moved, otherwise clamp the user's own position.
  useEffect(() => {
    const onResize = () => {
      setBtnPos((p) => (userPlacedRef.current ? clampFsBtn(p.x, p.y) : dockFsBtnTopRight()));
      if (!dvhOk) {
        const h = window.innerHeight || document.documentElement.clientHeight || 800;
        if (h > 0) setFallbackVh(h);
      }
    };
    onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
    };
  }, [dvhOk]);

  // Track fullscreen: lock orientation to portrait inside fullscreen, release on exit.
  useEffect(() => {
    const onChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (fs) setGateDismissed(false);
      setBtnPos((p) => (userPlacedRef.current ? clampFsBtn(p.x, p.y) : dockFsBtnTopRight()));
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
      const root = document.documentElement as HTMLElement & { requestFullscreen?: () => Promise<void> };
      if (!document.fullscreenElement && typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen();
        return;
      }
    } catch {
      // Browser refused fullscreen (not a user gesture / unsupported)
    }
    // No usable Fullscreen API (iPhone Safari) or the request failed: the gate
    // is only a nicety — let the user into the app anyway.
    setGateDismissed(true);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        const root = document.documentElement as HTMLElement & { requestFullscreen?: () => Promise<void> };
        if (typeof root.requestFullscreen === 'function') {
          await root.requestFullscreen();
        } else {
          // No Fullscreen API (iPhone Safari): the button becomes "enter the app".
          setGateDismissed(true);
        }
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser refused fullscreen — do not leave the user stuck on the gate.
      if (!document.fullscreenElement) setGateDismissed(true);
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
    userPlacedRef.current = true;
    setBtnPos(clampFsBtn(d.originX + dx, d.originY + dy));
  };

  const onBtnUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const wasDrag = d.moved;
    dragRef.current = null;
    if (!wasDrag && !movedRef.current) void toggleFullscreen();
  };

  const showGate = mode === 'rn' && !isFullscreen && !gateDismissed;

  return (
    <div
      ref={shellRef}
      className="fixed top-0 left-0 right-0 w-full overflow-hidden bg-[#020b09]"
      style={{
        height: lockedShellH ? `${lockedShellH}px` : dvhOk ? '100dvh' : `${fallbackVh}px`,
        fontFamily: 'Vazirmatn, system-ui, -apple-system, sans-serif',
      }}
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
            fullscreenReturn={boot.route === 'GAME' || boot.route === 'WAITING_ROOM'}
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
          width: FS_BTN_SIZE,
          height: FS_BTN_SIZE,
          borderRadius: FS_BTN_SIZE / 2,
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
