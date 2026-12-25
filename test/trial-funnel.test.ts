import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  isTrialFunnelStep,
  sanitizeTrialFunnelFields,
  trialFunnelEventName,
  TRIAL_FUNNEL_STEPS,
} from "../src/lib/trial-funnel-shared.ts";
import { PUBLISH_CARD_TRIAL_COPY } from "../src/lib/publish-access.ts";
import { buildStartTrialEvent } from "../src/lib/meta-trial.ts";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("trial funnel", () => {
  it("names one PostHog event per step and drops unsafe fields", () => {
    assert.equal(TRIAL_FUNNEL_STEPS.includes("plan_selected"), true);
    assert.equal(trialFunnelEventName("checkout_created"), "trial_funnel_checkout_created");
    assert.equal(isTrialFunnelStep("plan_step_viewed"), true);
    assert.equal(isTrialFunnelStep("card_number"), false);
    const fields = sanitizeTrialFunnelFields({
      orgId: "org-1",
      userId: "user-1",
      raffleId: "raffle-1",
      plan: "unlimited",
      sessionId: "cs_test_abc",
      subscriptionId: "sub_123",
      reason: "subscription_required",
      trial: true,
    });
    assert.equal(fields.plan, "unlimited");
    assert.equal(fields.session_id, "cs_test_abc");
    assert.equal("card" in fields, false);
    assert.equal(
      sanitizeTrialFunnelFields({ sessionId: "cs_test_abc secret" }).session_id,
      undefined,
    );
  });

  it("starts a trial for unlimited as well as plus", () => {
    const checkout = read("../src/lib/billing-checkout.ts");
    assert.match(checkout, /trial_period_days: TRIAL_PERIOD_DAYS/);
    assert.doesNotMatch(checkout, /plan === 'plus' \? \{ trial_period_days/);
    const card = read("../src/components/onboarding/PublishCardStep.tsx");
    assert.match(card, /PUBLISH_CARD_TRIAL_COPY/);
    assert.match(card, /offer.id === 'plus' \|\| offer.id === 'unlimited'/);
    assert.equal(PUBLISH_CARD_TRIAL_COPY.includes("Plus e Ilimitado"), true);
    assert.equal(/gratis/i.test(PUBLISH_CARD_TRIAL_COPY), false);
    const billing = read("../app/admin/billing/page.tsx");
    assert.match(billing, /plan.id === 'plus' \|\| plan.id === 'unlimited'/);
    const unlimited = buildStartTrialEvent({
      subscriptionId: "sub_unlimited",
      plan: "unlimited",
      eventSourceUrl: "https://www.rifalo.do/signup?trial=success",
    });
    assert.equal(unlimited?.customData?.value, 0);
    assert.equal(unlimited?.customData?.predicted_ltv, 50);
    assert.equal(unlimited?.customData?.content_ids[0], "unlimited");
  });
});
