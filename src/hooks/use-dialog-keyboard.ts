"use client";

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import {
  dialogKeyboardStyle,
  keyboardInset,
  noteViewportSize,
  scrollDeltaToReveal,
  type DialogKeyboardStyle,
  type KeyboardSession,
} from "@/lib/keyboard-viewport";

const REVEAL_PADDING_PX = 16;
const KEYBOARD_ANIMATION_MS = 400;

function revealFocusedField(container: HTMLElement) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  if (!container.contains(active) || active === container) return;
  if (active instanceof HTMLInputElement && active.type === "file") return;
  const delta = scrollDeltaToReveal(
    container.getBoundingClientRect(),
    active.getBoundingClientRect(),
    REVEAL_PADDING_PX,
  );
  if (delta !== 0) container.scrollTop += delta;
}

export function useDialogKeyboard(open: boolean): {
  ref: RefObject<HTMLDivElement | null>;
  style: CSSProperties | undefined;
} {
  const ref = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<KeyboardSession | null>(null);
  const [style, setStyle] = useState<DialogKeyboardStyle | undefined>(undefined);

  useEffect(() => {
    if (!open || typeof window === "undefined") {
      sessionRef.current = null;
      setStyle(undefined);
      return;
    }

    const viewport = window.visualViewport;
    if (!viewport) return;

    sessionRef.current = {
      layoutHeight: window.innerHeight,
      width: window.innerWidth,
    };

    let frame = 0;
    const measure = () => {
      const session = sessionRef.current;
      if (!session) return;
      const nextSession = noteViewportSize(session, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      sessionRef.current = nextSession;
      const next = dialogKeyboardStyle({
        offsetTop: viewport.offsetTop,
        height: viewport.height,
        inset: keyboardInset({
          layoutHeight: nextSession.layoutHeight,
          offsetTop: viewport.offsetTop,
          height: viewport.height,
        }),
        viewportWidth: window.innerWidth,
        coarsePointer: window.matchMedia("(pointer: coarse)").matches,
      });
      setStyle((prev) => {
        if (!next) return prev ? undefined : prev;
        if (
          prev?.top === next.top &&
          prev.maxHeight === next.maxHeight &&
          prev.transform === next.transform
        ) {
          return prev;
        }
        return next;
      });
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    measure();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [open]);

  const keyboardHeight = style?.maxHeight;

  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    revealFocusedField(node);
  }, [open, keyboardHeight]);

  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;

    let stopTimer = 0;
    const scheduleReveal = () => {
      revealFocusedField(node);
      window.clearTimeout(stopTimer);
      stopTimer = window.setTimeout(() => revealFocusedField(node), KEYBOARD_ANIMATION_MS);
    };

    // Radix focuses the first field in a child effect, which runs before this one.
    scheduleReveal();
    node.addEventListener("focusin", scheduleReveal);
    return () => {
      node.removeEventListener("focusin", scheduleReveal);
      window.clearTimeout(stopTimer);
    };
  }, [open]);

  return { ref, style };
}
