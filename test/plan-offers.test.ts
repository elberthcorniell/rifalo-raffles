import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { PLAN_LIMITS, PLAN_PRICES } from "../src/lib/constants.ts";
import {
  adminBillingUpgradePath,
  shouldShowPlanUpsell,
} from "../src/lib/billing.ts";
import {
  BLESSED_NUMBERS_FEATURE,
  PLAN_OFFER_LIST,
  PLAN_OFFERS,
  formatTicketCount,
} from "../src/lib/plan-offers.ts";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("plan offers", () => {
  it("builds the approved bullets from plan limits and prices", () => {
    assert.equal(PLAN_LIMITS.free, 250);
    assert.equal(PLAN_LIMITS.plus, 50_000);
    assert.equal(PLAN_LIMITS.unlimited, null);
    assert.equal(PLAN_PRICES.free, 0);
    assert.equal(PLAN_PRICES.plus, 20);
    assert.equal(PLAN_PRICES.unlimited, 50);
    assert.equal(formatTicketCount(PLAN_LIMITS.free!), "250");
    assert.equal(formatTicketCount(PLAN_LIMITS.plus!), "50,000");

    assert.deepEqual(PLAN_OFFERS.free.features, [
      "Tus primeros 250 boletos del mes, gratis",
      "Tu página para vender, con tu marca",
      "Cobros por transferencia a tu cuenta",
      "Ves rifas, compras pendientes y boletos vendidos",
    ]);
    assert.deepEqual(PLAN_OFFERS.plus.features, [
      "Vende hasta 50,000 boletos al mes",
      BLESSED_NUMBERS_FEATURE,
    ]);
    assert.deepEqual(PLAN_OFFERS.unlimited.features, [
      "Vende todos los boletos que tu gente quiera, sin tope",
      "Tu rifa en tu propio .com (rifastunombre.com), sin 'rifalo' en el link",
      "Ve qué anuncio de Facebook e Instagram te trae cada venta",
      "Tu equipo te ayuda a aprobar comprobantes",
      "Ve cuánto vendes cada día",
      BLESSED_NUMBERS_FEATURE,
    ]);
    assert.equal(PLAN_OFFERS.plus.features[1], PLAN_OFFERS.unlimited.features.at(-1));
    assert.equal(PLAN_OFFERS.plus.price, PLAN_PRICES.plus);
    assert.equal(PLAN_OFFERS.unlimited.price, PLAN_PRICES.unlimited);
    assert.deepEqual(
      PLAN_OFFER_LIST.map((plan) => plan.id),
      ["free", "plus", "unlimited"],
    );
  });

  it("keeps benefit copy free of domain and pixel jargon", () => {
    for (const plan of PLAN_OFFER_LIST) {
      for (const feature of plan.features) {
        assert.equal(/dominio|p[ií]xel/i.test(feature), false, feature);
      }
    }
  });
});

describe("plan upsell gate", () => {
  it("hides the screen for a paid plan, including plan_override", () => {
    assert.equal(shouldShowPlanUpsell({ plan: "free" }), true);
    assert.equal(shouldShowPlanUpsell({ plan: "plus" }), false);
    assert.equal(shouldShowPlanUpsell({ plan: "unlimited" }), false);
    assert.equal(shouldShowPlanUpsell({ plan: "free", plan_override: "unlimited" }), false);
    assert.equal(shouldShowPlanUpsell({ plan: "free", plan_override: "plus" }), false);
    assert.equal(shouldShowPlanUpsell({ plan: "plus", plan_override: "free" }), true);
    assert.equal(shouldShowPlanUpsell({ plan: "unlimited", plan_override: "free" }), true);
    assert.equal(shouldShowPlanUpsell({ plan: "plus", plan_override: "nope" }), false);
    assert.equal(shouldShowPlanUpsell({}), true);
    assert.equal(adminBillingUpgradePath("plus"), "/admin/billing?upgrade=plus");
    assert.equal(adminBillingUpgradePath("unlimited"), "/admin/billing?upgrade=unlimited");
  });
});

describe("plan offer wiring", () => {
  it("reads bullets from the shared catalog on every surface", () => {
    const landing = read("../app/platform/page.tsx");
    const billingApi = read("../app/api/admin/billing/route.ts");
    const billingPage = read("../app/admin/billing/page.tsx");
    const upsell = read("../src/components/onboarding/PlanUpsellStep.tsx");
    const signup = read("../src/components/onboarding/CreateRaffleWizard.tsx");
    const onboarding = read("../src/components/onboarding/OnboardingWizard.tsx");

    assert.match(landing, /PAID_PLAN_OFFERS/);
    assert.match(landing, /7 días de prueba\. Después, US\$20 al mes\./);
    assert.match(landing, /7 días de prueba\. Después, US\$50 al mes\./);
    assert.equal(landing.includes(">7 días de prueba</p>"), false);
    assert.doesNotMatch(landing, /Gratis hasta 250/);
    assert.equal(landing.includes("Tu propio dominio"), false);
    assert.equal(landing.includes("píxel"), false);
    assert.match(billingApi, /PLAN_OFFER_LIST/);
    assert.equal(billingApi.includes("Analítica básica"), false);
    assert.equal(billingApi.includes("Dominio propio"), false);
    assert.equal(billingApi.includes("píxel"), false);
    assert.match(billingPage, /planOffer\(plan\.id\)\.features/);
    assert.match(billingPage, /parsePaidOrgPlan\(params\.get\('upgrade'\)\)/);
    assert.match(upsell, /PAID_PLAN_OFFERS/);
    const card = read("../src/components/onboarding/PublishCardStep.tsx");
    assert.match(card, /7 días de prueba/);
    assert.doesNotMatch(card, /7 días de prueba en Plus/);
    assert.match(upsell, /Ir al panel/);
    assert.doesNotMatch(upsell, /Continuar gratis/);
    assert.doesNotMatch(upsell, /Sigue gratis/);

    for (const wizard of [signup, onboarding]) {
      assert.ok(wizard.indexOf("PublishShareStep") < wizard.indexOf("PlanUpsellStep"));
      assert.match(wizard, /shouldShowPlanUpsell/);
      assert.match(wizard, /onContinue=\{goToPanel\}/);
      assert.match(wizard, /offerUpgrade \? 'Continuar' : 'Ir al panel'/);
    }
  });
});
