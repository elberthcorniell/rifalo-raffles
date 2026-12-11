import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { effectiveOrgPlan, planIncludes } from "../src/lib/billing.ts";
import { PLAN_OFFERS } from "../src/lib/plan-offers.ts";
import { PLUS_UPGRADE_PROOF, UNLIMITED_UPGRADE_PROOF } from "../src/lib/plan-upgrade.ts";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("planIncludes", () => {
  it("uses the effective plan, including plan_override", () => {
    assert.equal(
      planIncludes(effectiveOrgPlan({ plan: "free", plan_override: "unlimited" }), "unlimited"),
      true
    );
    assert.equal(
      planIncludes(effectiveOrgPlan({ plan: "unlimited", plan_override: "free" }), "plus"),
      false
    );
    assert.equal(
      planIncludes(effectiveOrgPlan({ plan: "free", plan_override: "plus" }), "plus"),
      true
    );
    assert.equal(
      planIncludes(effectiveOrgPlan({ plan: "plus", plan_override: null }), "unlimited"),
      false
    );
    assert.equal(planIncludes(effectiveOrgPlan({ plan: "unlimited" }), "plus"), true);
    assert.equal(planIncludes("free", "free"), true);
  });
});

describe("plan upgrade copy", () => {
  it("uses Elbert's Ilimitado line and a Plus result line without an invented stat", () => {
    assert.equal(
      UNLIMITED_UPGRADE_PROOF,
      "Las rifas con plan Ilimitado venden 80 veces más que las rifas en plan gratis."
    );
    assert.equal(PLUS_UPGRADE_PROOF, "Tu rifa no se frena a los 250 boletos.");
    assert.equal(PLUS_UPGRADE_PROOF.includes("80"), false);
  });
});

describe("plan upgrade wiring", () => {
  it("keeps gated sidebar items visible and badges them from the effective plan", () => {
    const shell = source("../src/components/admin/AdminShell.tsx");
    for (const href of ["/admin/team", "/admin/domain", "/admin/ads"]) {
      assert.equal(shell.includes(`href: '${href}'`), true, href);
    }
    assert.equal(shell.includes("requiredPlan: 'unlimited'"), true);
    assert.equal(shell.includes("planIncludes"), true);
    assert.equal(shell.includes(".filter("), false);
  });

  it("shows the upgrade screen from plan-offers and reuses the billing checkout entry", () => {
    const screen = source("../src/components/admin/PlanUpgradeScreen.tsx");
    const billing = source("../app/admin/billing/page.tsx");
    const domain = source("../app/admin/domain/page.tsx");
    const ads = source("../src/components/admin/OwnerPixelSettings.tsx");
    const team = source("../app/admin/team/page.tsx");
    const blessed = source("../src/components/admin/RaffleBlessedNumberFields.tsx");
    const dashboard = source("../app/admin/page.tsx");

    assert.match(screen, /Esta función es parte del plan/);
    assert.match(screen, /Mejorar ahora/);
    assert.match(screen, /Ver todos los planes/);
    assert.match(screen, /planOffer/);
    assert.match(screen, /adminBillingUpgradePath/);
    assert.equal(screen.includes("propia página web"), false);
    const domainBenefit = PLAN_OFFERS.unlimited.features.find((feature) => feature.includes(".com"));
    assert.ok(domainBenefit);
    assert.equal(domainBenefit.includes("propia página web"), false);
    assert.match(domainBenefit, /propio \.com/);
    assert.match(domainBenefit, /rifalo/);
    assert.equal(screen.includes("Boletos ilimitados"), false);
    assert.equal(screen.includes("Vende todos los boletos"), false);
    assert.equal(screen.includes(PLAN_OFFERS.unlimited.features[0]), false);
    assert.equal(screen.includes(PLAN_OFFERS.plus.features[0]), false);

    assert.match(billing, /readMetaBrowserIds/);
    assert.match(billing, /params\.get\('upgrade'\)/);
    assert.match(billing, /parsePaidOrgPlan/);
    assert.equal(billing.includes("startPlanCheckout"), false);

    assert.match(domain, /PlanUpgradeScreen feature="Dominio propio" plan="unlimited"/);
    assert.match(ads, /PlanUpgradeScreen feature="Píxel de Meta" plan="unlimited"/);
    assert.match(team, /PlanUpgradeScreen feature="Varios organizadores" plan="unlimited"/);
    assert.match(blessed, /PlanUpgradeScreen feature="Números bendecidos" plan="plus"/);
    assert.match(dashboard, /PlanUpgradeScreen feature="Boletos por día" plan="unlimited"/);

    const orgRoute = source("../app/api/admin/org/route.ts");
    const teamRoute = source("../app/api/admin/team/route.ts");
    const pixelRoute = source("../app/api/admin/meta-pixel/route.ts");
    const statsRoute = source("../app/api/admin/stats/route.ts");
    assert.match(orgRoute, /plan !== 'unlimited'/);
    assert.match(teamRoute, /plan !== 'unlimited'/);
    assert.match(pixelRoute, /ownerPixelAllowed/);
    assert.match(statsRoute, /plan === 'unlimited'/);
  });
});
