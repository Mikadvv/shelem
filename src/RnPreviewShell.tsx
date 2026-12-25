import React, { useState } from 'react';
import App from './App.tsx';
import RnApp from '../mobile-rn/App';

type PreviewMode = 'rn' | 'web';

function getInitialMode(): PreviewMode {
  if (typeof window === 'undefined') return 'rn';
  const param = new URLSearchParams(window.location.search).get('view');
  if (param === 'web') return 'web';
  return 'rn';
}

/**
 * Production shell. The floating fullscreen / web-switch tool menu was removed on
 * purpose: the web app must not expose any preview/dev controls to players.
 * The mode can still be selected by URL (?view=web) for internal comparisons.
 */
export function RnPreviewShell() {
  const [mode] = useState<PreviewMode>(getInitialMode);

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
    </div>
  );
}
