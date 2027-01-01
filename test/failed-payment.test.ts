import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { formatPaymentRetryDate, isFailedPaymentStatus } from "../src/lib/billing.ts";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("failed payment status", () => {
  it("flags past_due and unpaid, and leaves live subscriptions alone", () => {
    assert.equal(isFailedPaymentStatus("past_due"), true);
    assert.equal(isFailedPaymentStatus("unpaid"), true);
    assert.equal(isFailedPaymentStatus("active"), false);
    assert.equal(isFailedPaymentStatus("trialing"), false);
    assert.equal(isFailedPaymentStatus("canceled"), false);
    assert.equal(isFailedPaymentStatus(null), false);
  });
});

describe("payment retry date", () => {
  it("formats the Stripe unix timestamp as a Spanish day and month", () => {
    // 2027-01-05 10:40 America/Santo_Domingo
    assert.equal(formatPaymentRetryDate(1799160000), "5 de enero");
    assert.equal(formatPaymentRetryDate(null), null);
    assert.equal(formatPaymentRetryDate(0), null);
  });
});

describe("failed payment banner wiring", () => {
  it("shows on admin pages and opens the existing billing portal", () => {
    const banner = source("../src/components/admin/FailedPaymentBanner.tsx");
    const shell = source("../src/components/admin/AdminShell.tsx");
    const billingApi = source("../app/api/admin/billing/route.ts");

    assert.match(shell, /FailedPaymentBanner/);
    assert.match(banner, /\/api\/admin\/billing\/portal/);
    assert.match(banner, /Actualizar tarjeta/);
    assert.match(banner, /Próximo reintento:/);
    assert.match(banner, /isFailedPaymentStatus/);
    assert.match(billingApi, /nextPaymentAttempt/);
    assert.match(billingApi, /latest_invoice/);
    assert.match(billingApi, /next_payment_attempt/);
  });
});
