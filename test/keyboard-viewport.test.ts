import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  dialogKeyboardStyle,
  filledDialogBounds,
  keyboardInset,
  noteViewportSize,
  scrollDeltaToReveal,
  shouldShiftDialogForKeyboard,
} from "../src/lib/keyboard-viewport.ts";

const PHONE = { viewportWidth: 390, coarsePointer: false };
const DESKTOP = { viewportWidth: 1280, coarsePointer: false };

describe("keyboard inset", () => {
  it("is zero when the visual viewport matches the layout height", () => {
    assert.equal(keyboardInset({ layoutHeight: 844, offsetTop: 0, height: 844 }), 0);
  });

  it("measures the overlay keyboard when the layout height stays put", () => {
    // iOS Safari and Android Chrome (resizes-visual): innerHeight stays, visualViewport shrinks.
    assert.equal(keyboardInset({ layoutHeight: 844, offsetTop: 0, height: 524 }), 320);
  });

  it("includes a panned visual viewport, which is how iOS keeps the focused field in view", () => {
    assert.equal(keyboardInset({ layoutHeight: 844, offsetTop: 80, height: 444 }), 320);
  });

  it("does not shrink the remembered layout height when only the height changes", () => {
    const session = noteViewportSize(
      { layoutHeight: 844, width: 390 },
      { width: 390, height: 524 },
    );
    assert.deepEqual(session, { layoutHeight: 844, width: 390 });
  });

  it("resets the layout height when the width changes, as on rotate", () => {
    const session = noteViewportSize(
      { layoutHeight: 844, width: 390 },
      { width: 844, height: 390 },
    );
    assert.deepEqual(session, { layoutHeight: 390, width: 844 });
  });
});

describe("purchase dialog keyboard style", () => {
  it("leaves the desktop sheet on its normal centered layout", () => {
    assert.equal(
      dialogKeyboardStyle({
        offsetTop: 0,
        height: 500,
        inset: 340,
        ...DESKTOP,
      }),
      null,
    );
    assert.equal(shouldShiftDialogForKeyboard({ inset: 340, ...DESKTOP }), false);
  });

  it("ignores the mobile URL bar", () => {
    assert.equal(
      dialogKeyboardStyle({
        offsetTop: 0,
        height: 740,
        inset: 104,
        ...PHONE,
      }),
      null,
    );
  });

  it("fits a tall sheet inside the visual viewport above an iOS keyboard", () => {
    const style = dialogKeyboardStyle({
      offsetTop: 80,
      height: 444,
      inset: 320,
      ...PHONE,
    });
    assert.ok(style);
    const bounds = filledDialogBounds(style);
    const visibleTop = 80;
    const visibleBottom = 80 + 444;
    assert.ok(bounds.top >= visibleTop, `top ${bounds.top} is above the visual viewport`);
    assert.ok(
      bounds.bottom <= visibleBottom,
      `bottom ${bounds.bottom} extends into the keyboard`,
    );
    assert.equal(style.transform, "translate(-50%, -50%)");
  });

  it("fits a tall sheet above an Android overlay keyboard", () => {
    const style = dialogKeyboardStyle({
      offsetTop: 0,
      height: 520,
      inset: 324,
      viewportWidth: 360,
      coarsePointer: true,
    });
    assert.ok(style);
    const bounds = filledDialogBounds(style);
    assert.ok(bounds.top >= 0);
    assert.ok(bounds.bottom <= 520);
    assert.ok(style.maxHeight < 520);
  });

  it("still shifts a wide touch device, such as a tablet", () => {
    assert.equal(
      shouldShiftDialogForKeyboard({
        inset: 300,
        viewportWidth: 1024,
        coarsePointer: true,
      }),
      true,
    );
  });
});

describe("scroll the focused field into the sheet", () => {
  const container = { top: 8, bottom: 508 };

  it("does nothing when the field is already visible", () => {
    assert.equal(scrollDeltaToReveal(container, { top: 40, bottom: 80 }), 0);
  });

  it("scrolls a covered field up above the keyboard edge", () => {
    const delta = scrollDeltaToReveal(container, { top: 470, bottom: 520 });
    assert.equal(delta, 520 - (508 - 16));
    const nextBottom = 520 - delta;
    assert.ok(nextBottom <= container.bottom - 16);
  });

  it("scrolls a field that sits above the visible sheet back down", () => {
    const delta = scrollDeltaToReveal(container, { top: -20, bottom: 20 });
    assert.ok(delta < 0);
    assert.equal(-20 - delta, container.top + 16);
  });

  it("can bring the submit button fully inside the visible sheet", () => {
    const button = { top: 640, bottom: 696 };
    const delta = scrollDeltaToReveal(container, button);
    const nextTop = button.top - delta;
    const nextBottom = button.bottom - delta;
    assert.ok(nextTop >= container.top + 16);
    assert.ok(nextBottom <= container.bottom - 16);
  });
});

describe("purchase dialog wiring", () => {
  const source = readFileSync(new URL("../src/components/PurchaseDialog.tsx", import.meta.url), "utf8");

  it("keeps the keyboard shift on the purchase sheet only", () => {
    assert.match(source, /useDialogKeyboard\(open\)/);
    assert.match(source, /max-h-\[92dvh\]/);
    assert.match(source, /overscroll-contain/);
    assert.match(source, /keyboardDialog\.ref/);
    assert.match(source, /keyboardDialog\.style/);
  });
});
