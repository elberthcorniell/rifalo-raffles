import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  MANUAL_PURCHASE_NOTE,
  MANUAL_VOUCHER_PATH,
  isManualPurchase,
  parseManualNumbers,
  parseOptionalBuyerName,
  parseOptionalBuyerPhone,
} from "../src/lib/manual-purchase.ts";

const route = readFileSync(
  new URL("../app/api/admin/raffles/[id]/manual-purchase/route.ts", import.meta.url),
  "utf8"
);
const lib = readFileSync(new URL("../src/lib/manual-purchase.ts", import.meta.url), "utf8");
const confirm = readFileSync(
  new URL("../app/api/admin/purchases/[id]/route.ts", import.meta.url),
  "utf8"
);
const numbersUi = readFileSync(
  new URL("../src/components/admin/RaffleAvailableNumbers.tsx", import.meta.url),
  "utf8"
);

describe("manual purchase", () => {
  it("parses specific ticket numbers", () => {
    assert.deepEqual(parseManualNumbers("0042, 15 88"), [42, 15, 88]);
    assert.deepEqual(parseManualNumbers(["0007", "7", "9"]), [7, 9]);
    assert.equal(parseManualNumbers(""), null);
    assert.equal(parseManualNumbers("4a"), null);
  });

  it("keeps buyer name and phone optional", () => {
    assert.equal(parseOptionalBuyerName("  "), null);
    assert.equal(parseOptionalBuyerName(" Ana "), "Ana");
    assert.deepEqual(parseOptionalBuyerPhone(""), { phone: null });
    assert.equal(parseOptionalBuyerPhone("123").error, "El teléfono debe tener al menos 10 dígitos");
    assert.equal(parseOptionalBuyerPhone("8095551234").phone, "8095551234");
  });

  it("marks the purchase with the existing notes and voucher fields", () => {
    assert.equal(isManualPurchase({ notes: MANUAL_PURCHASE_NOTE }), true);
    assert.equal(isManualPurchase({ voucher_path: MANUAL_VOUCHER_PATH }), true);
    assert.equal(isManualPurchase({ notes: null, voucher_path: "org/file.jpg" }), false);
  });

  it("creates a confirmed paid purchase for the owning org and skips buyer mail and Meta", () => {
    assert.match(route, /requireOrgAdmin\(\)/);
    assert.match(lib, /\.eq\('org_id', input\.orgId\)/);
    assert.match(lib, /status: 'confirmed'/);
    assert.match(lib, /kind: 'paid'/);
    assert.match(lib, /notes: MANUAL_PURCHASE_NOTE/);
    assert.match(lib, /\.eq\('status', 'available'\)/);
    assert.equal(lib.includes("sendPaymentApprovedEmail"), false);
    assert.equal(lib.includes("scheduleMetaCapiEvent"), false);
    assert.equal(route.includes("sendPaymentApprovedEmail"), false);
    assert.match(confirm, /isManualPurchase/);
    assert.match(numbersUi, /Registrar venta manual/);
    assert.match(numbersUi, /\/manual-purchase/);
  });
});
