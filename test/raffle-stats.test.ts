import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { effectiveOrgPlan, isPaidOrgPlan } from "../src/lib/billing.ts";
import {
  POSTHOG_PROJECT_ID_ENV,
  POSTHOG_QUERY_KEY_ENV,
  clearRaffleAnalyticsCache,
  loadRaffleAnalytics,
  postHogQueryCredentials,
  queryRaffleAnalytics,
} from "../src/lib/posthog-query.ts";
import {
  RAFFLE_STATS_PLAN_ERROR,
  countBuyersWhoSentPayment,
  hogQlDateTime,
  isUploadedReceiptPurchase,
  parseRaffleAnalyticsResult,
  raffleAnalyticsQuery,
  rafflePublicPathnames,
} from "../src/lib/raffle-stats.ts";

const RAFFLE_ID = "8f3c2a1b-4d5e-4a6b-9c0d-1e2f3a4b5c6d";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("raffle stats plan gate", () => {
  it("opens stats for Plus, Ilimitado, and a paid override, including trials stored as those plans", () => {
    assert.equal(isPaidOrgPlan(effectiveOrgPlan({ plan: "plus" })), true);
    assert.equal(isPaidOrgPlan(effectiveOrgPlan({ plan: "unlimited" })), true);
    assert.equal(isPaidOrgPlan(effectiveOrgPlan({ plan: "free", plan_override: "plus" })), true);
    assert.equal(isPaidOrgPlan(effectiveOrgPlan({ plan: "plus", plan_override: "free" })), false);
    assert.equal(isPaidOrgPlan(effectiveOrgPlan({ plan: "free" })), false);
  });

  it("keeps the stats API behind the same paid-plan check as blessed numbers", () => {
    const route = read("../app/api/admin/raffles/[id]/stats/route.ts");
    const blessed = read("../app/api/admin/raffles/[id]/route.ts");
    assert.match(route, /isPaidOrgPlan\(effectiveOrgPlan\(org\)\)/);
    assert.match(route, /PLAN_REQUIRED/);
    assert.match(route, /RAFFLE_STATS_PLAN_ERROR/);
    assert.match(blessed, /isPaidOrgPlan\(plan\)/);
    assert.equal(RAFFLE_STATS_PLAN_ERROR.includes("Plus"), true);
  });
});

describe("payments sent", () => {
  it("counts unique buyers who uploaded a comprobante", () => {
    const buyerA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const buyerB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    assert.equal(
      countBuyersWhoSentPayment([
        { customer_id: buyerA, kind: "paid", voucher_path: "org/a.jpg" },
        { customer_id: buyerA, kind: "paid", voucher_path: "org/a-again.jpg" },
        { customer_id: buyerB, kind: "paid", voucher_path: "org/b.jpg", notes: null },
      ]),
      2
    );
  });

  it("ignores manual panel sales, referral rewards, and empty receipts", () => {
    assert.equal(isUploadedReceiptPurchase({ kind: "paid", voucher_path: "manual", notes: "manual" }), false);
    assert.equal(isUploadedReceiptPurchase({ kind: "referral_reward", voucher_path: null }), false);
    assert.equal(isUploadedReceiptPurchase({ kind: "paid", voucher_path: "  " }), false);
    assert.equal(isUploadedReceiptPurchase({ kind: "paid", voucher_path: "org/file.jpg" }), true);
    assert.equal(
      countBuyersWhoSentPayment([
        { customer_id: "c1", kind: "paid", voucher_path: "manual", notes: "manual" },
        { customer_id: "c2", kind: "referral_reward", voucher_path: null },
        { customer_id: "c3", kind: "paid", voucher_path: null },
      ]),
      0
    );
  });
});

describe("PostHog raffle analytics query", () => {
  it("counts public raffle pageviews and unique Comprar Boletos starters", () => {
    const sql = raffleAnalyticsQuery(RAFFLE_ID, "2026-11-01T15:04:05.000Z");
    const paths = rafflePublicPathnames(RAFFLE_ID);
    assert.equal(paths.tenant, `/raffles/${RAFFLE_ID}`);
    assert.equal(paths.explore, `/explore/${RAFFLE_ID}`);
    assert.match(sql, /event = '\$pageview'/);
    assert.match(sql, new RegExp(`properties\\.\\$pathname = '${paths.tenant}'`));
    assert.match(sql, new RegExp(`properties\\.\\$pathname = '${paths.explore}'`));
    assert.match(sql, /event = 'raffle_purchase_started'/);
    assert.match(sql, /uniqIf\(/);
    assert.match(sql, new RegExp(`toString\\(properties\\.raffle_id\\) = '${RAFFLE_ID}'`));
    assert.match(sql, /timestamp >= toDateTime\('2026-11-01 15:04:05'\)/);
    assert.equal(sql.includes("raffle_viewed"), false);
    assert.equal(hogQlDateTime("2026-11-01T15:04:05.000Z"), "2026-11-01 15:04:05");
  });

  it("rejects a raffle id that is not a UUID before building SQL", () => {
    assert.throws(() => raffleAnalyticsQuery("not-a-uuid", "2026-11-01T00:00:00.000Z"), /ID inválido/);
  });

  it("reads HogQL rows whether they come back as arrays or objects", () => {
    assert.deepEqual(
      parseRaffleAnalyticsResult({
        columns: ["views", "payments_started"],
        results: [[12, 4]],
      }),
      { views: 12, paymentsStarted: 4 }
    );
    assert.deepEqual(
      parseRaffleAnalyticsResult({
        results: [{ views: "9", payments_started: 3 }],
      }),
      { views: 9, paymentsStarted: 3 }
    );
    assert.equal(parseRaffleAnalyticsResult({ error: "nope", results: [[1, 1]] }), null);
    assert.equal(parseRaffleAnalyticsResult({ results: [] }), null);
  });
});

describe("PostHog query credentials", () => {
  it("needs a personal API key and project id, and stays off without them", async () => {
    assert.equal(postHogQueryCredentials({}), null);
    assert.equal(
      postHogQueryCredentials({
        NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "phc_public",
        NEXT_PUBLIC_POSTHOG_HOST: "https://us.i.posthog.com",
      }),
      null
    );
    assert.deepEqual(
      postHogQueryCredentials({
        [POSTHOG_QUERY_KEY_ENV]: "phx_test",
        [POSTHOG_PROJECT_ID_ENV]: "631331",
      }),
      {
        apiKey: "phx_test",
        projectId: "631331",
        apiHost: "https://us.posthog.com",
      }
    );

    clearRaffleAnalyticsCache();
    const missing = await loadRaffleAnalytics({
      raffleId: RAFFLE_ID,
      sinceIso: "2026-11-01T00:00:00.000Z",
      env: {},
      fetchImpl: async () => {
        throw new Error("should not query PostHog without credentials");
      },
    });
    assert.deepEqual(missing, {
      views: null,
      paymentsStarted: null,
      analyticsAvailable: false,
    });
  });

  it("queries PostHog when the key is present and degrades when the query fails", async () => {
    clearRaffleAnalyticsCache();
    const env = {
      [POSTHOG_QUERY_KEY_ENV]: "phx_test",
      [POSTHOG_PROJECT_ID_ENV]: "631331",
    };
    const ok = await queryRaffleAnalytics({
      raffleId: RAFFLE_ID,
      sinceIso: "2026-11-01T00:00:00.000Z",
      env,
      now: 1,
      fetchImpl: async (url, init) => {
        assert.equal(String(url), "https://us.posthog.com/api/projects/631331/query/");
        assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer phx_test");
        const body = JSON.parse(String(init?.body));
        assert.equal(body.query.kind, "HogQLQuery");
        assert.match(body.query.query, /raffle_purchase_started/);
        return new Response(
          JSON.stringify({ columns: ["views", "payments_started"], results: [[20, 6]] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });
    assert.deepEqual(ok, { views: 20, paymentsStarted: 6 });

    clearRaffleAnalyticsCache();
    const failed = await loadRaffleAnalytics({
      raffleId: RAFFLE_ID,
      sinceIso: "2026-11-01T00:00:00.000Z",
      env,
      fetchImpl: async () => new Response("nope", { status: 401 }),
    });
    assert.deepEqual(failed, {
      views: null,
      paymentsStarted: null,
      analyticsAvailable: false,
    });
  });
});

describe("raffle stats UI", () => {
  it("shows the three Spanish stats on the edit page for paid plans only", () => {
    const edit = read("../app/admin/raffles/[id]/edit/page.tsx");
    const panel = read("../src/components/admin/RaffleStatsPanel.tsx");
    assert.match(edit, /isPaidOrgPlan\(plan\) \? \(\s*<RaffleStatsPanel raffleId=\{id\} \/>/);
    assert.match(edit, /<RaffleStatsUpgradeHint \/>/);
    assert.match(panel, /Vistas/);
    assert.match(panel, /Pagos iniciados/);
    assert.match(panel, /Pagos enviados/);
    assert.match(panel, /Tocaron Comprar Boletos/);
    assert.match(panel, /Subieron el comprobante/);
    assert.match(panel, /grid-cols-3/);
    assert.match(panel, /Las estadísticas de esta rifa están en Plus e Ilimitado/);
    assert.match(panel, /\/api\/admin\/raffles\/\$\{raffleId\}\/stats/);
  });

  it("loads payments sent from purchases, not from PostHog", () => {
    const store = read("../src/lib/raffle-stats-store.ts");
    const route = read("../app/api/admin/raffles/[id]/stats/route.ts");
    assert.match(store, /from\('purchases'\)/);
    assert.match(store, /countBuyersWhoSentPayment/);
    assert.match(route, /countRafflePaymentsSent/);
    assert.match(route, /loadRaffleAnalytics/);
  });
});
