import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fittedSize } from "../src/lib/compress-upload-image.ts";

describe("upload image fit", () => {
  it("caps a 12MP phone photo on its long edge and leaves smaller images alone", () => {
    assert.deepEqual(fittedSize(4032, 3024, 1600), { width: 1600, height: 1200 });
    assert.deepEqual(fittedSize(3024, 4032, 1600), { width: 1200, height: 1600 });
    assert.deepEqual(fittedSize(4032, 3024, 800), { width: 800, height: 600 });
    assert.deepEqual(fittedSize(800, 600, 1600), { width: 800, height: 600 });
    assert.deepEqual(fittedSize(1600, 900, 1600), { width: 1600, height: 900 });
    assert.deepEqual(fittedSize(2000, 2000, 800), { width: 800, height: 800 });
  });
});
