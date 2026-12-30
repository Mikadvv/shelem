if (typeof globalThis !== 'undefined' && !(globalThis as { global?: unknown }).global) {
  (globalThis as { global?: unknown }).global = globalThis;
}

import { createRoot } from 'react-dom/client';
import { RnPreviewShell } from './RnPreviewShell.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <RnPreviewShell />
  </ErrorBoundary>
);

if (typeof document !== 'undefined') {
  const isAllowedSelectable = (target: EventTarget | null): boolean => {
    const el = target instanceof Element ? target : (target as Node | null)?.parentElement;
    if (!el) return false;
    return Boolean(el.closest('input, textarea, [contenteditable="true"], [data-selectable="true"], .selectable-text'));
  };

  document.addEventListener(
    'contextmenu',
    (ev) => {
      if (!isAllowedSelectable(ev.target)) {
        ev.preventDefault();
      }
    },
    true
  );

  document.addEventListener(
    'selectstart',
    (ev) => {
      if (!isAllowedSelectable(ev.target)) {
        ev.preventDefault();
      }
    },
    true
  );

  document.addEventListener(
    'dragstart',
    (ev) => {
      if (!isAllowedSelectable(ev.target)) {
        ev.preventDefault();
      }
    },
    true
  );
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  // When a new service worker takes over (a fresh deploy bumped CACHE_NAME), the
  // already-open page keeps running the previous JS bundle. Reload once so the
  // new bundle + freshly purged asset cache are picked up without a manual
  // hard refresh. `hadController` keeps the very first install from reloading.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        // Ask the browser to look for a new sw.js right away instead of waiting
        // for the next navigation.
        reg.update().catch(() => {});
      })
      .catch(() => {
        // Ignore registration failure in restricted environments
      });
  });
}
