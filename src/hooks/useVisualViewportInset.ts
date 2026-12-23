"use client";

import { useEffect, useState } from "react";

const KEYBOARD_THRESHOLD_PX = 80;

interface DreamDeskKeyboardEventDetail {
  height?: number;
}

/**
 * Returns the soft-keyboard inset (in px) only when the visual viewport has
 * shrunk significantly relative to the layout viewport (diff > 80px).
 *
 * When Android `adjustResize` or `interactiveWidget: "resizes-content"` is
 * active, both viewports shrink together so `vvDiff` stays near 0 and this
 * hook returns 0 (avoiding double-padding).
 *
 * Also listens to `"dreamdesk:keyboard"` CustomEvents dispatched by the RN
 * WebView shell so viewport measurements update promptly when the native IME
 * opens or closes.
 */
export function useVisualViewportInset(): number {
  const [kbInset, setKbInset] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let rafId: number | null = null;
    let timerId: number | null = null;

    const measure = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setKbInset(0);
        return;
      }
      const vvDiff = Math.max(0, window.innerHeight - (vv.height + vv.offsetTop));
      const next = vvDiff > KEYBOARD_THRESHOLD_PX ? Math.round(vvDiff) : 0;
      setKbInset((prev) => (prev === next ? prev : next));
    };

    const scheduleMeasure = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    const handleNativeKeyboard = (event: Event) => {
      const detail = (event as CustomEvent<DreamDeskKeyboardEventDetail | null>).detail;
      if (detail && typeof detail.height === "number" && detail.height <= 0) {
        scheduleMeasure();
        return;
      }
      scheduleMeasure();
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        measure();
      }, 120);
    };

    measure();

    const vv = window.visualViewport;
    vv?.addEventListener("resize", scheduleMeasure);
    vv?.addEventListener("scroll", scheduleMeasure);
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("dreamdesk:keyboard", handleNativeKeyboard);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      vv?.removeEventListener("resize", scheduleMeasure);
      vv?.removeEventListener("scroll", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("dreamdesk:keyboard", handleNativeKeyboard);
    };
  }, []);

  return kbInset;
}
