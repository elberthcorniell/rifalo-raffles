/**
 * Geometry for the ticket purchase dialog while the mobile keyboard is open.
 *
 * The sheet is `position: fixed`, centered with `top: 50%` / `translateY(-50%)`
 * and capped at `92dvh`. `dvh` tracks the dynamic viewport (browser chrome, and
 * the keyboard only when the browser actually resizes the layout viewport).
 * iOS Safari overlays the keyboard and does not shrink that viewport.
 * `interactive-widget=resizes-content` would ask it to, but Safari's
 * implementation still leaves `innerHeight` / `dvh` taller than
 * `visualViewport` and pans `offsetTop`, which pulls a fixed sheet under the
 * keyboard. Android Chrome's default (`resizes-visual`) does the same.
 *
 * So this measures the visual viewport directly and, only while a keyboard is
 * open on a phone-sized or coarse-pointer screen, recenters the sheet inside
 * that visible box. Desktop layout is left to the existing CSS.
 */

/** Taller than the mobile URL bar, shorter than a phone keyboard. */
export const KEYBOARD_INSET_THRESHOLD_PX = 160

/** Phone-sized layouts. Wider fine-pointer windows keep the desktop sheet. */
export const KEYBOARD_PHONE_WIDTH_PX = 768

const VIEWPORT_GAP_PX = 8
const WIDTH_CHANGE_PX = 80

export type KeyboardSession = {
  /** Tallest layout height seen at the current width. The keyboard does not change width. */
  layoutHeight: number
  width: number
}

export type KeyboardFrame = {
  offsetTop: number
  height: number
  inset: number
  viewportWidth: number
  coarsePointer: boolean
}

export type DialogKeyboardStyle = {
  top: number
  maxHeight: number
  transform: string
}

export function noteViewportSize(
  session: KeyboardSession,
  size: { width: number; height: number },
): KeyboardSession {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height)) return session
  if (Math.abs(size.width - session.width) > WIDTH_CHANGE_PX) {
    return { layoutHeight: size.height, width: size.width }
  }
  return {
    layoutHeight: Math.max(session.layoutHeight, size.height),
    width: session.width,
  }
}

/** Pixels of the layout viewport hidden below the visual viewport (the keyboard, once it is tall enough). */
export function keyboardInset(frame: {
  layoutHeight: number
  offsetTop: number
  height: number
}): number {
  const layoutHeight = frame.layoutHeight
  const height = frame.height
  const offsetTop = frame.offsetTop
  if (!Number.isFinite(layoutHeight) || !Number.isFinite(height)) return 0
  const top = Number.isFinite(offsetTop) ? offsetTop : 0
  return Math.max(0, Math.round(layoutHeight - top - height))
}

export function shouldShiftDialogForKeyboard(
  frame: Pick<KeyboardFrame, "inset" | "viewportWidth" | "coarsePointer">,
): boolean {
  if (frame.inset < KEYBOARD_INSET_THRESHOLD_PX) return false
  if (frame.coarsePointer) return true
  return frame.viewportWidth < KEYBOARD_PHONE_WIDTH_PX
}

/**
 * Center the sheet in the visual viewport while its content is short, and
 * fill that viewport (minus a small gap) when the content is taller.
 * `translate(-50%, -50%)` keeps horizontal centering and replaces the
 * layout-viewport `translateY(-50%)` that would leave the sheet under the keyboard.
 */
export function dialogKeyboardStyle(frame: KeyboardFrame): DialogKeyboardStyle | null {
  if (!shouldShiftDialogForKeyboard(frame)) return null
  const height = frame.height
  if (!Number.isFinite(height) || height <= 0) return null
  const gap = height > 160 ? VIEWPORT_GAP_PX : 0
  const maxHeight = Math.round(height - gap * 2)
  if (maxHeight <= 0) return null
  const offsetTop = Number.isFinite(frame.offsetTop) ? frame.offsetTop : 0
  return {
    top: Math.round(offsetTop + height / 2),
    maxHeight,
    transform: "translate(-50%, -50%)",
  }
}

/** Where a max-height-capped sheet actually sits when translated by -50% on Y. */
export function filledDialogBounds(style: Pick<DialogKeyboardStyle, "top" | "maxHeight">): {
  top: number
  bottom: number
} {
  return {
    top: style.top - style.maxHeight / 2,
    bottom: style.top + style.maxHeight / 2,
  }
}

export type VerticalRect = {
  top: number
  bottom: number
}

/**
 * Scroll delta that brings `target` fully inside `container`, with padding.
 * A target taller than the visible area is aligned to the top so the focused
 * field stays on screen. Zero means it is already visible.
 */
export function scrollDeltaToReveal(
  container: VerticalRect,
  target: VerticalRect,
  padding = 16,
): number {
  const visibleTop = container.top + padding
  const visibleBottom = container.bottom - padding
  const visibleHeight = visibleBottom - visibleTop
  const targetHeight = target.bottom - target.top
  if (visibleHeight <= 0) return target.top - container.top
  if (targetHeight >= visibleHeight) return target.top - visibleTop
  if (target.bottom > visibleBottom) return target.bottom - visibleBottom
  if (target.top < visibleTop) return target.top - visibleTop
  return 0
}
