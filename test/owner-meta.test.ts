import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { resetMetaCapiForTests, sendMetaCapiEvent } from "../src/lib/meta-capi.ts";
import { PLAN_OFFERS } from "../src/lib/plan-offers.ts";
import { buildPurchaseMeta } from "../src/lib/meta-host.ts";
import { decryptOwnerCapiToken, encryptOwnerCapiToken, OWNER_META_ENCRYPTION_ENV } from "../src/lib/owner-meta-crypto.ts";
import {
  buildOwnerPurchaseDecision,
  isOwnerPixelHost,
  ownerPixelHosts,
  ownerPixelSettingsView,
  ownerPurchaseEventId,
  parseOwnerCapiToken,
  parseOwnerPixelId,
  parseOwnerPixelSave,
} from "../src/lib/owner-meta.ts";

const TOKEN = "test-token-not-a-real-secret-value";
const PIXEL = "123456789012345";
const OTHER_PIXEL = "987654321098765";
const PURCHASE_ID = "11111111-1111-4111-8111-111111111111";
const RAFFLE_ID = "22222222-2222-4222-8222-222222222222";

const savedEnv = {
  VERCEL_ENV: process.env.VERCEL_ENV,
  META_PIXEL_ID: process.env.META_PIXEL_ID,
  META_CAPI_ACCESS_TOKEN: process.env.META_CAPI_ACCESS_TOKEN,
  META_CAPI_TEST_EVENT_CODE: process.env.META_CAPI_TEST_EVENT_CODE,
  [OWNER_META_ENCRYPTION_ENV]: process.env[OWNER_META_ENCRYPTION_ENV],
};

function restoreEnv() {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  resetMetaCapiForTests();
}

function unlimitedOrg(overrides: Record<string, unknown> = {}) {
  return {
    plan: "free",
    plan_override: "unlimited",
    slug: "ana",
    custom_domain: "rifas.ana.com",
    ...overrides,
  };
}

function paidPurchase(overrides: Record<string, unknown> = {}) {
  return {
    id: PURCHASE_ID,
    kind: "paid",
    raffleId: RAFFLE_ID,
    quantity: 3,
    totalAmount: 1500,
    currency: "DOP",
    eventSourceUrl: "https://rifas.ana.com/raffles/1",
    email: "Buyer@Mail.com",
    phone: "8095551234",
    name: "Ana Pérez",
    clientIp: "200.1.1.1",
    userAgent: "Mozilla/5.0",
    fbp: "fb.1.1710000000000.123456",
    fbc: "fb.1.1710000000000.IwAR0abc",
    ...overrides,
  };
}

describe("owner pixel plan", () => {
  it("allows unlimited and an unlimited override, and stops after a downgrade", () => {
    assert.equal(ownerPixelSettingsView({ org: { plan: "unlimited" }, pixelId: PIXEL, hasToken: true }).enabled, true);
    assert.equal(
      ownerPixelSettingsView({
        org: { plan: "free", plan_override: "unlimited" },
        pixelId: PIXEL,
        hasToken: true,
      }).enabled,
      true,
    );
    const downgraded = ownerPixelSettingsView({
      org: { plan: "unlimited", plan_override: "plus" },
      pixelId: PIXEL,
      hasToken: true,
    });
    assert.deepEqual(downgraded, { enabled: false, pixelId: null, hasToken: false });
    assert.equal(
      ownerPixelSettingsView({ org: { plan: "plus" }, pixelId: PIXEL, hasToken: true }).enabled,
      false,
    );
    assert.equal(
      buildOwnerPurchaseDecision({
        action: "confirm",
        org: { plan: "plus", slug: "ana" },
        pixelId: PIXEL,
        purchase: paidPurchase(),
      }),
      null,
    );
  });
});

describe("owner pixel settings", () => {
  it("never returns the token or the ciphertext", () => {
    const cipher = "v1.ciphertext-not-the-token";
    const view = ownerPixelSettingsView({
      org: unlimitedOrg(),
      pixelId: PIXEL,
      hasToken: true,
    });
    const serialized = JSON.stringify(view);
    assert.deepEqual(Object.keys(view).sort(), ["enabled", "hasToken", "pixelId"]);
    assert.equal(view.hasToken, true);
    assert.equal(view.pixelId, PIXEL);
    assert.equal(serialized.includes(TOKEN), false);
    assert.equal(serialized.includes(cipher), false);
    assert.equal(serialized.includes("accessToken"), false);
    assert.equal(serialized.includes("capi_token"), false);
  });

  it("rejects a bad pixel id or token without echoing the value", () => {
    assert.equal(parseOwnerPixelId("12"), null);
    assert.equal(parseOwnerPixelId(PIXEL), PIXEL);
    assert.equal(parseOwnerCapiToken("short"), null);
    assert.equal(parseOwnerCapiToken("has spaces " + TOKEN), null);
    assert.equal(parseOwnerCapiToken(TOKEN), TOKEN);
    const bad = parseOwnerPixelSave({ pixelId: PIXEL, accessToken: "short" }, { hasToken: false });
    assert.equal(bad.ok, false);
    if (!bad.ok) {
      assert.equal(bad.error.includes("short"), false);
      assert.equal(bad.error.includes(TOKEN), false);
    }
    const keep = parseOwnerPixelSave({ pixelId: PIXEL, accessToken: "" }, { hasToken: true });
    assert.deepEqual(keep, { ok: true, pixelId: PIXEL, token: null });
  });
});

describe("owner pixel encryption", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("encrypts at rest and returns null without a server key", () => {
    process.env[OWNER_META_ENCRYPTION_ENV] = "k".repeat(32);
    const cipher = encryptOwnerCapiToken(TOKEN);
    assert.ok(cipher);
    assert.ok(cipher.length >= 40 && cipher.length <= 4000);
    assert.equal(cipher.includes(TOKEN), false);
    assert.equal(decryptOwnerCapiToken(cipher), TOKEN);
    delete process.env[OWNER_META_ENCRYPTION_ENV];
    assert.equal(encryptOwnerCapiToken(TOKEN), null);
    assert.equal(decryptOwnerCapiToken(cipher), null);
  });
});

describe("owner purchase decision", () => {
  it("sends Purchase only on approval, for the ticket total, with one event id", () => {
    const prizeValue = 250000;
    const decision = buildOwnerPurchaseDecision({
      action: "confirm",
      org: unlimitedOrg(),
      pixelId: PIXEL,
      purchase: paidPurchase(),
    });
    assert.ok(decision);
    assert.equal(decision.event.eventName, "Purchase");
    assert.equal(decision.event.eventId, ownerPurchaseEventId(PURCHASE_ID));
    assert.equal(decision.browser.eventId, decision.event.eventId);
    assert.equal(decision.browser.pixelId, PIXEL);
    assert.equal(decision.event.customData?.value, 1500);
    assert.equal(decision.event.customData?.currency, "DOP");
    assert.equal(decision.browser.value, 1500);
    assert.notEqual(decision.event.customData?.value, prizeValue);
    const serialized = JSON.stringify(decision);
    assert.equal(serialized.includes(String(prizeValue)), false);
    assert.equal(serialized.includes(TOKEN), false);
    assert.equal(decision.event.customData?.content_name, undefined);

    assert.equal(
      buildOwnerPurchaseDecision({
        action: "upload",
        org: unlimitedOrg(),
        pixelId: PIXEL,
        purchase: paidPurchase(),
      }),
      null,
    );
    assert.equal(
      buildOwnerPurchaseDecision({
        action: "reject",
        org: unlimitedOrg(),
        pixelId: PIXEL,
        purchase: paidPurchase(),
      }),
      null,
    );
    assert.equal(
      buildOwnerPurchaseDecision({
        action: "confirm",
        org: unlimitedOrg(),
        pixelId: PIXEL,
        purchase: paidPurchase({ kind: "referral_reward", totalAmount: 0 }),
      }),
      null,
    );
    assert.equal(
      buildOwnerPurchaseDecision({
        action: "confirm",
        org: unlimitedOrg(),
        pixelId: PIXEL,
        purchase: paidPurchase({ totalAmount: 0 }),
      }),
      null,
    );
  });

  it("uses the currency stored on the purchase and ignores a foreign one", () => {
    const usd = buildOwnerPurchaseDecision({
      action: "confirm",
      org: unlimitedOrg(),
      pixelId: PIXEL,
      purchase: paidPurchase({ currency: "usd", totalAmount: 40 }),
    });
    assert.equal(usd?.event.customData?.currency, "USD");
    assert.equal(usd?.event.customData?.value, 40);
    assert.equal(
      buildOwnerPurchaseDecision({
        action: "confirm",
        org: unlimitedOrg(),
        pixelId: PIXEL,
        purchase: paidPurchase({ currency: "EUR" }),
      }),
      null,
    );
  });

  it("keeps a buyer url only when it belongs to that org", () => {
    const decision = buildOwnerPurchaseDecision({
      action: "confirm",
      org: unlimitedOrg(),
      pixelId: PIXEL,
      purchase: paidPurchase({ eventSourceUrl: "https://evil.com/raffles/1" }),
    });
    assert.equal(decision?.event.eventSourceUrl, "https://ana.rifalo.do/");
    const onDomain = buildOwnerPurchaseDecision({
      action: "confirm",
      org: unlimitedOrg(),
      pixelId: PIXEL,
      purchase: paidPurchase(),
    });
    assert.equal(onDomain?.event.eventSourceUrl, "https://rifas.ana.com/raffles/1");
  });
});

describe("owner pixel hosts", () => {
  it("allows that org subdomain and custom domain, and no other host", () => {
    const org = { slug: "ana", custom_domain: "https://www.Rifas.Ana.com/inicio" };
    assert.deepEqual(ownerPixelHosts(org), ["ana.rifalo.do", "rifas.ana.com", "www.rifas.ana.com"]);
    assert.equal(isOwnerPixelHost("ana.rifalo.do", org), true);
    assert.equal(isOwnerPixelHost("ANA.rifalo.do:443", org), true);
    assert.equal(isOwnerPixelHost("rifas.ana.com", org), true);
    assert.equal(isOwnerPixelHost("www.rifas.ana.com", org), true);
    for (const host of [
      "rifalo.do",
      "www.rifalo.do",
      "otra.rifalo.do",
      "evil.ana.rifalo.do",
      "ana.rifalo.do.evil.com",
      "otra.com",
      "localhost",
      "",
    ]) {
      assert.equal(isOwnerPixelHost(host, org), false, host);
    }
    assert.equal(isOwnerPixelHost("rifas.ana.com", { slug: "otra", custom_domain: "otra.com" }), false);
  });

  it("stores attribution on that org custom domain and still rejects everyone else", () => {
    const base = {
      serverEnabled: true,
      requestHost: "rifas.ana.com",
      clientIp: "200.1.1.1",
      userAgent: "Mozilla/5.0",
      eventId: "33333333-3333-4333-8333-333333333333",
      fbp: "fb.1.1710000000000.123456",
      fbc: null,
      eventSourceUrl: "https://rifas.ana.com/raffles/1",
      cookieFbp: null,
      cookieFbc: null,
      fallbackEventId: "44444444-4444-4444-8444-444444444444",
      extraHosts: ["rifas.ana.com", "www.rifas.ana.com", "ana.rifalo.do"],
    };
    const meta = buildPurchaseMeta(base);
    assert.equal(meta?.meta_event_source_url, "https://rifas.ana.com/raffles/1");
    assert.equal(
      buildPurchaseMeta({
        ...base,
        requestHost: "otra.com",
        eventSourceUrl: "https://otra.com/raffles/1",
      }),
      null,
    );
    assert.equal(buildPurchaseMeta({ ...base, extraHosts: [], requestHost: "rifas.ana.com" }), null);
  });
});

describe("owner CAPI delivery", { concurrency: 1 }, () => {
  afterEach(() => {
    restoreEnv();
  });

  it("sends the same event id to the owner pixel and not to an arbitrary host", async () => {
    process.env.VERCEL_ENV = "production";
    process.env.META_PIXEL_ID = OTHER_PIXEL;
    process.env.META_CAPI_ACCESS_TOKEN = "rifalo-token-not-a-real-secret";
    delete process.env.META_CAPI_TEST_EVENT_CODE;
    const decision = buildOwnerPurchaseDecision({
      action: "confirm",
      org: unlimitedOrg(),
      pixelId: PIXEL,
      purchase: paidPurchase({ eventSourceUrl: "https://ana.rifalo.do/raffles/1" }),
    });
    assert.ok(decision);
    const urls: string[] = [];
    const bodies: string[] = [];
    const logs: string[] = [];
    const originalFetch = globalThis.fetch;
    const originalWarn = console.warn;
    const originalError = console.error;
    console.warn = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    console.error = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    globalThis.fetch = (async (url: string | URL, init?: { body?: unknown }) => {
      urls.push(String(url));
      bodies.push(String(init?.body || ""));
      return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
    }) as typeof fetch;

    const ownerTarget = {
      pixelId: PIXEL,
      accessToken: TOKEN,
      allowedHosts: ownerPixelHosts(unlimitedOrg()),
    };

    try {
      const rifalo = await sendMetaCapiEvent(decision.event);
      const owner = await sendMetaCapiEvent(decision.event, ownerTarget);
      const again = await sendMetaCapiEvent(decision.event, ownerTarget);
      const foreign = await sendMetaCapiEvent(
        { ...decision.event, eventId: "owner_purchase_foreign_host_test", eventSourceUrl: "https://otra.com/raffles/1" },
        ownerTarget,
      );
      const customOnly = buildOwnerPurchaseDecision({
        action: "confirm",
        org: unlimitedOrg(),
        pixelId: PIXEL,
        purchase: paidPurchase({ id: "55555555-5555-4555-8555-555555555555" }),
      });
      assert.ok(customOnly);
      const onCustomDomain = await sendMetaCapiEvent(customOnly.event, ownerTarget);
      const rifaloOnCustomDomain = await sendMetaCapiEvent(customOnly.event);

      assert.equal(rifalo.sent, true);
      assert.equal(owner.sent, true);
      assert.deepEqual(again, { sent: false, reason: "duplicate" });
      assert.deepEqual(foreign, { sent: false, reason: "invalid" });
      assert.equal(onCustomDomain.sent, true);
      assert.deepEqual(rifaloOnCustomDomain, { sent: false, reason: "invalid" });
      assert.equal(urls.some((url) => url.includes(`/${PIXEL}/events`)), true);
      assert.equal(urls.some((url) => url.includes(`/${OTHER_PIXEL}/events`)), true);
      assert.equal(urls.some((url) => url.includes("otra.com")), false);
      const ownerBody = bodies.find((body) => body.includes(decision.event.eventId) && body.includes(TOKEN));
      assert.ok(ownerBody);
      const params = new URLSearchParams(ownerBody);
      const payload = JSON.parse(params.get("data") || "[]")[0];
      assert.equal(payload.event_name, "Purchase");
      assert.equal(payload.event_id, decision.event.eventId);
      assert.equal(payload.custom_data.value, 1500);
      assert.equal(payload.custom_data.currency, "DOP");
      assert.equal(logs.join("\n").includes(TOKEN), false);
      assert.equal(logs.join("\n").includes("rifalo-token-not-a-real-secret"), false);
    } finally {
      globalThis.fetch = originalFetch;
      console.warn = originalWarn;
      console.error = originalError;
    }
  });

  it("does not call Meta for a non-unlimited org", async () => {
    process.env.VERCEL_ENV = "production";
    let fetched = false;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetched = true;
      return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
    }) as typeof fetch;
    try {
      const decision = buildOwnerPurchaseDecision({
        action: "confirm",
        org: { plan: "plus", slug: "ana", custom_domain: "rifas.ana.com" },
        pixelId: PIXEL,
        purchase: paidPurchase(),
      });
      assert.equal(decision, null);
      assert.equal(fetched, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("owner pixel wiring", () => {
  it("uses the agreed copy and does not send Purchase on upload", () => {
    const settings = readFileSync(new URL("../src/components/admin/OwnerPixelSettings.tsx", import.meta.url), "utf8");
    const domainPage = readFileSync(new URL("../app/admin/domain/page.tsx", import.meta.url), "utf8");
    const adsPage = readFileSync(new URL("../app/admin/ads/page.tsx", import.meta.url), "utf8");
    const adminNav = readFileSync(new URL("../src/components/admin/AdminShell.tsx", import.meta.url), "utf8");
    const billing = readFileSync(new URL("../app/api/admin/billing/route.ts", import.meta.url), "utf8");
    const platform = readFileSync(new URL("../app/platform/page.tsx", import.meta.url), "utf8");
    const voucher = readFileSync(new URL("../src/lib/voucher-purchase.ts", import.meta.url), "utf8");
    const approval = readFileSync(new URL("../app/api/admin/purchases/[id]/route.ts", import.meta.url), "utf8");
    const pixelRoute = readFileSync(new URL("../app/api/admin/meta-pixel/route.ts", import.meta.url), "utf8");

    for (const line of [
      "Tu pixel de Meta",
      "Conecta el pixel de tu cuenta de anuncios. Rifalo le manda a tu pixel lo que pasa en tu rifa, y la venta solo cuando tú apruebas el comprobante.",
      "ID del pixel",
      "Token de Conversions API",
      "se guarda encriptado y no lo volvemos a mostrar",
      "ViewContent",
      "InitiateCheckout",
      "Purchase",
      "Alguien abre la página de tu rifa",
      "Alguien toca Comprar Boletos",
      "Tú apruebas el comprobante en Compras. El total de los boletos, no el premio.",
      "El Purchase sale cuando tú apruebas, no cuando suben el comprobante.",
      "El ID y el token los sacas en Events Manager de Meta, en tu pixel. Rifalo no crea el pixel por ti.",
      "Guardar pixel",
      "Quitar pixel",
    ]) {
      assert.equal(settings.includes(line), true, line);
    }
    const bullet = "Ve qué anuncio de Facebook e Instagram te trae cada venta";
    assert.equal(PLAN_OFFERS.unlimited.features.includes(bullet), true);
    assert.equal(PLAN_OFFERS.plus.features.includes(bullet), false);
    assert.equal(PLAN_OFFERS.free.features.includes(bullet), false);
    assert.equal(billing.includes("PLAN_OFFER_LIST"), true);
    assert.equal(platform.includes("PAID_PLAN_OFFERS"), true);
    assert.equal(billing.includes("Conecta tu píxel de Meta"), false);
    assert.equal(platform.includes("Conecta tu píxel de Meta"), false);
    assert.equal(settings.includes("Cuándo sale cada evento"), true);
    assert.equal(settings.includes("Píxel y CAPI"), true);
    assert.equal(settings.includes("CAPI y el píxel, en Compras"), true);
    assert.equal(settings.includes("PageView"), false);
    assert.equal(settings.includes("AddPaymentInfo"), false);
    assert.equal(settings.includes("TicketVoucherSubmitted"), false);
    assert.equal(voucher.includes("buildOwnerPurchaseDecision"), false);
    assert.equal(voucher.includes("eventName: 'Purchase'"), false);
    assert.equal(voucher.includes('eventName: "Purchase"'), false);
    assert.equal(approval.includes("buildOwnerPurchaseDecision"), true);
    assert.equal(approval.includes("action: 'confirm'"), true);
    assert.equal(approval.includes("accessToken"), false);
    assert.equal(pixelRoute.includes("ownerPixelSettingsView"), true);
    assert.equal(pixelRoute.includes("accessToken"), false);
    assert.equal(domainPage.includes("OwnerPixelSettings"), false);
    assert.equal(adsPage.includes("OwnerPixelSettings"), true);
    assert.equal(adminNav.includes("href: '/admin/ads', label: 'Anuncios'"), true);
  });
});
