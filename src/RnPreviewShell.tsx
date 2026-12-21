import React, { useEffect, useRef, useState } from 'react';
import App from './App.tsx';
import RnApp from '../mobile-rn/App';

type PreviewMode = 'rn' | 'web';

const POS_STORAGE_KEY = 'shelem_floating_menu_pos_v1';

function getInitialMode(): PreviewMode {
  if (typeof window === 'undefined') return 'rn';
  const param = new URLSearchParams(window.location.search).get('view');
  if (param === 'web') return 'web';
  return 'rn';
}

function getInitialPos(): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 8, y: 120 };
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { x?: number; y?: number };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return {
          x: Math.max(4, Math.min(window.innerWidth - 46, parsed.x)),
          y: Math.max(8, Math.min(window.innerHeight - 108, parsed.y)),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { x: 8, y: Math.max(64, Math.round(window.innerHeight * 0.36)) };
}

function FloatingToolMenu({
  mode,
  onToggleMode,
}: {
  mode: PreviewMode;
  onToggleMode: () => void;
}) {
  const [pos, setPos] = useState<{ x: number; y: number }>(getInitialPos);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, pointerId: -1, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onResize = () => {
      setPos((prev) => ({
        x: Math.max(4, Math.min(window.innerWidth - 46, prev.x)),
        y: Math.max(8, Math.min(window.innerHeight - 108, prev.y)),
      }));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextX = Math.max(4, Math.min(window.innerWidth - 46, dragRef.current.origX + dx));
    const nextY = Math.max(8, Math.min(window.innerHeight - 108, dragRef.current.origY + dy));
    setPos({ x: nextX, y: nextY });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current.active = false;
    try {
      window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
    } catch {
      // ignore storage errors
    }
  };

  return (
    <div
      dir="ltr"
      style={{
        position: 'fixed',
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        zIndex: 99999,
        touchAction: 'none',
      }}
      className="flex w-[38px] select-none flex-col items-center gap-1 rounded-2xl border border-[#d4af37]/55 bg-[#041812]/80 p-1 shadow-[0_6px_18px_rgba(0,0,0,0.55)] backdrop-blur-md"
    >
      {/* Top Drag Handle */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="جابه‌جایی منو"
        className="flex h-4 w-full cursor-grab items-center justify-center rounded-t-xl active:cursor-grabbing"
      >
        <div className="grid grid-cols-3 gap-[2px] opacity-75">
          <span className="h-[3px] w-[3px] rounded-full bg-[#f5d87d]" />
          <span className="h-[3px] w-[3px] rounded-full bg-[#f5d87d]" />
          <span className="h-[3px] w-[3px] rounded-full bg-[#f5d87d]" />
          <span className="h-[3px] w-[3px] rounded-full bg-[#f5d87d]" />
          <span className="h-[3px] w-[3px] rounded-full bg-[#f5d87d]" />
          <span className="h-[3px] w-[3px] rounded-full bg-[#f5d87d]" />
        </div>
      </div>

      {/* Icon 1: Fullscreen */}
      <button
        type="button"
        onClick={() => void toggleFullscreen()}
        title={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
        aria-label={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl border border-[#d4af37]/30 bg-[#0b2f25]/85 text-[#f5d87d] transition hover:bg-[#145340] active:scale-95"
      >
        {isFullscreen ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3v3a2 2 0 0 1-2 2H3" />
            <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
            <path d="M3 16h3a2 2 0 0 1 2 2v3" />
            <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 3h6v6" />
            <path d="M9 21H3v-6" />
            <path d="M21 3l-7 7" />
            <path d="M3 21l7-7" />
          </svg>
        )}
      </button>

      {/* Icon 2: Switch RN <-> Web */}
      <button
        type="button"
        onClick={onToggleMode}
        title={mode === 'rn' ? 'نمایش نسخه وب برای مقایسه' : 'بازگشت به نسخه React Native'}
        aria-label={mode === 'rn' ? 'نمایش نسخه وب برای مقایسه' : 'بازگشت به نسخه React Native'}
        className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-xl border transition active:scale-95 ${
          mode === 'web'
            ? 'border-[#2dd4bf]/70 bg-[#0d5b54]/90 text-[#e6fffa]'
            : 'border-[#d4af37]/30 bg-[#0b2f25]/85 text-[#f5d87d] hover:bg-[#145340]'
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 3l4 4-4 4" />
          <path d="M20 7H4" />
          <path d="M8 21l-4-4 4-4" />
          <path d="M4 17h16" />
        </svg>
      </button>
    </div>
  );
}

export function RnPreviewShell() {
  const [mode, setMode] = useState<PreviewMode>(getInitialMode);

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

      <FloatingToolMenu
        mode={mode}
        onToggleMode={() => setMode((m) => (m === 'rn' ? 'web' : 'rn'))}
      />
    </div>
  );
}
