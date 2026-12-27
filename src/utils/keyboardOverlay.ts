/**
 * Universal non-pushing keyboard overlay controller for mobile Web / PWA / Android WebView.
 *
 * Ensures that focusing any <input> or <textarea>:
 *  1) Never shrinks or pushes the outer portrait application shell upward;
 *  2) Measures keyboard height from Android WebView bridge (`__onNativeKeyboardHeight`),
 *     `visualViewport`, `navigator.virtualKeyboard`, or mobile touch fallback;
 *  3) Lifts ONLY the focused modal card / sheet / bottom bar (`[data-testid="kb-lift"]` or
 *     nearest rounded panel) smoothly via CSS transform, or scrolls + pads scrollable forms so
 *     the active input and its submit buttons stay clearly visible above the keyboard.
 */

declare global {
  interface Window {
    __onNativeKeyboardHeight?: (heightCssPx: number) => void;
  }
}

function isEditableElement(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === 'TEXTAREA') return !(el as HTMLTextAreaElement).readOnly;
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color', 'hidden'].includes(type) && !(el as HTMLInputElement).readOnly;
  }
  return el.isContentEditable;
}

function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

function findScrollAncestor(el: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== document.body) {
    const cs = window.getComputedStyle(cur);
    const ovY = cs.overflowY;
    if ((ovY === 'auto' || ovY === 'scroll') && cur.scrollHeight > cur.clientHeight + 4) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

function findLiftContainer(input: HTMLElement, rootShell: HTMLElement | null): HTMLElement | null {
  // 1. Explicit target marker (`testID="kb-lift"` in React Native Web)
  let cur: HTMLElement | null = input.parentElement;
  while (cur && cur !== document.body && cur !== rootShell) {
    if (cur.getAttribute('data-testid') === 'kb-lift') {
      return cur;
    }
    cur = cur.parentElement;
  }

  // 2. Fallback heuristic: nearest styled panel/card/bar smaller than 82% of viewport height
  const vh = window.innerHeight || 720;
  cur = input.parentElement;
  while (cur && cur !== document.body && cur !== rootShell) {
    const rect = cur.getBoundingClientRect();
    const cs = window.getComputedStyle(cur);
    const bg = cs.backgroundColor;
    const hasBg = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
    const radius = parseFloat(cs.borderTopLeftRadius || '0') || 0;
    const borderW = parseFloat(cs.borderTopWidth || '0') || 0;
    if ((hasBg || borderW > 0 || radius >= 10) && rect.height > 40 && rect.height < vh * 0.82 && rect.width > 120) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

export function installKeyboardOverlay(opts: {
  getShellElement: () => HTMLElement | null;
  onViewportLockChange: (lockedHeightPx: number | null) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let stableHeightPx = window.innerHeight;
  let activeInput: HTMLElement | null = null;
  let activeLiftEl: HTMLElement | null = null;
  let currentLiftPx = 0;
  let activeScrollEl: HTMLElement | null = null;
  let prevScrollPaddingBottom: string | null = null;
  let nativeKbHeight = 0;
  let fallbackTimer: number | null = null;
  let blurResetTimer: number | null = null;
  let rafId: number | null = null;

  const restoreLift = () => {
    if (activeLiftEl) {
      activeLiftEl.style.transform = '';
      activeLiftEl.style.transition = '';
      activeLiftEl.style.willChange = '';
      activeLiftEl = null;
    }
    if (activeScrollEl) {
      activeScrollEl.style.paddingBottom = prevScrollPaddingBottom ?? '';
      activeScrollEl = null;
      prevScrollPaddingBottom = null;
    }
    currentLiftPx = 0;
  };

  const getEffectiveKbHeight = (): number => {
    if (nativeKbHeight > 40) return nativeKbHeight;
    const vkRect = (navigator as unknown as { virtualKeyboard?: { boundingRect?: DOMRect } }).virtualKeyboard?.boundingRect;
    if (vkRect && vkRect.height > 40) return vkRect.height;

    const vv = window.visualViewport;
    if (vv) {
      const refH = Math.max(stableHeightPx, window.innerHeight);
      const shrink = Math.max(0, refH - vv.height - vv.offsetTop);
      if (shrink > 80) return shrink;
    }

    // If Android chrome / browser didn't shrink visualViewport while mobile keyboard is active
    if (activeInput && isLikelyMobileDevice()) {
      const inputRect = activeInput.getBoundingClientRect();
      const assumedKb = Math.round(Math.min(340, Math.max(230, stableHeightPx * 0.36)));
      const safeBottom = stableHeightPx - assumedKb - 14;
      // Only fall back when the focused field sits in the zone a typical IME covers
      if (inputRect.bottom > safeBottom - 44) {
        return assumedKb;
      }
    }
    return 0;
  };

  const applyLiftNow = () => {
    if (!activeInput || !document.contains(activeInput)) {
      restoreLift();
      return;
    }
    const kbH = getEffectiveKbHeight();
    if (kbH <= 0) {
      restoreLift();
      return;
    }

    const baseH = Math.max(stableHeightPx, window.innerHeight);
    const kbTop = baseH - kbH;
    const safeGap = 14;
    const shell = opts.getShellElement();
    const target = findLiftContainer(activeInput, shell);
    const scrollParent = findScrollAncestor(activeInput);

    // If inside a tall scrollable form/modal whose ScrollView covers the viewport, pad + scroll
    if (scrollParent && (!target || target === scrollParent || target.getBoundingClientRect().height > baseH * 0.72)) {
      if (activeLiftEl) {
        activeLiftEl.style.transform = '';
        activeLiftEl = null;
        currentLiftPx = 0;
      }
      const padEl =
        scrollParent.children.length === 1 && scrollParent.firstElementChild instanceof HTMLElement
          ? scrollParent.firstElementChild
          : scrollParent;
      if (activeScrollEl !== padEl) {
        if (activeScrollEl) {
          activeScrollEl.style.paddingBottom = prevScrollPaddingBottom ?? '';
        }
        activeScrollEl = padEl;
        prevScrollPaddingBottom = padEl.style.paddingBottom;
      }
      padEl.style.paddingBottom = `${Math.round(kbH + 28)}px`;
      const r = activeInput.getBoundingClientRect();
      const desiredBottom = kbTop - 52;
      if (r.bottom > desiredBottom) {
        scrollParent.scrollTop += Math.round(r.bottom - desiredBottom);
      }
      return;
    }

    if (!target) {
      restoreLift();
      return;
    }

    if (activeLiftEl && activeLiftEl !== target) {
      activeLiftEl.style.transform = '';
      activeLiftEl.style.transition = '';
      currentLiftPx = 0;
    }
    activeLiftEl = target;

    const targetRect = target.getBoundingClientRect();
    const inputRect = activeInput.getBoundingClientRect();
    // Neutralize any current transform when measuring natural position
    const naturalTargetBottom = targetRect.bottom + currentLiftPx;
    const naturalTargetTop = targetRect.top + currentLiftPx;
    const naturalInputBottom = inputRect.bottom + currentLiftPx;

    // Prefer keeping the whole compact modal card + its submit button visible above the keyboard,
    // without pushing the top of the card off the top edge of the screen.
    const desiredBottom = Math.max(naturalInputBottom + 62, Math.min(naturalTargetBottom, naturalInputBottom + 110));
    const maxLiftByTop = Math.max(0, naturalTargetTop - 16);
    const neededLift = Math.max(0, desiredBottom - (kbTop - safeGap));
    const nextLift = Math.min(neededLift, maxLiftByTop);

    currentLiftPx = Math.round(nextLift);
    target.style.willChange = 'transform';
    target.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
    target.style.transform = currentLiftPx > 0 ? `translate3d(0, ${-currentLiftPx}px, 0)` : '';
  };

  const scheduleUpdate = () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      applyLiftNow();
    });
  };

  const onFocusIn = (e: FocusEvent) => {
    if (!isEditableElement(e.target)) return;
    if (blurResetTimer !== null) {
      window.clearTimeout(blurResetTimer);
      blurResetTimer = null;
    }
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }

    // Latch baseline full height BEFORE the mobile keyboard finishes animating open
    if (!activeInput && window.innerHeight > 300) {
      stableHeightPx = window.innerHeight;
      opts.onViewportLockChange(stableHeightPx);
    }

    activeInput = e.target;
    // Prevent iOS/Android WebView from scrolling the root document
    try {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {
      // ignore
    }

    scheduleUpdate();
    fallbackTimer = window.setTimeout(scheduleUpdate, 240);
  };

  const onFocusOut = () => {
    if (blurResetTimer !== null) window.clearTimeout(blurResetTimer);
    blurResetTimer = window.setTimeout(() => {
      const ae = document.activeElement;
      if (!isEditableElement(ae)) {
        activeInput = null;
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        restoreLift();
        opts.onViewportLockChange(null);
      }
    }, 90);
  };

  const onWindowScroll = () => {
    if (activeInput && (window.scrollY !== 0 || window.scrollX !== 0)) {
      window.scrollTo(0, 0);
    }
  };

  const onVisualViewportChange = () => {
    if (!activeInput) {
      // Update baseline when no keyboard is active
      if (window.innerHeight > 300) stableHeightPx = window.innerHeight;
      return;
    }
    if (window.scrollY !== 0) window.scrollTo(0, 0);
    scheduleUpdate();
  };

  window.__onNativeKeyboardHeight = (kbCssPx: number) => {
    nativeKbHeight = Number.isFinite(kbCssPx) && kbCssPx > 0 ? kbCssPx : 0;
    if (activeInput) {
      scheduleUpdate();
    } else if (nativeKbHeight === 0) {
      restoreLift();
    }
  };

  document.addEventListener('focusin', onFocusIn, true);
  document.addEventListener('focusout', onFocusOut, true);
  window.addEventListener('scroll', onWindowScroll, { passive: true });
  window.visualViewport?.addEventListener('resize', onVisualViewportChange);
  window.visualViewport?.addEventListener('scroll', onVisualViewportChange);

  return () => {
    document.removeEventListener('focusin', onFocusIn, true);
    document.removeEventListener('focusout', onFocusOut, true);
    window.removeEventListener('scroll', onWindowScroll);
    window.visualViewport?.removeEventListener('resize', onVisualViewportChange);
    window.visualViewport?.removeEventListener('scroll', onVisualViewportChange);
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    if (blurResetTimer !== null) window.clearTimeout(blurResetTimer);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    delete window.__onNativeKeyboardHeight;
    restoreLift();
    opts.onViewportLockChange(null);
  };
}
