import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  orgCanPublishRaffle,
  orgIsGrandfathered,
  orgTrialEligible,
  raffleCanAcceptPurchases,
} from "../src/lib/publish-access.ts";
import { trialEventId, buildStartTrialEvent } from "../src/lib/meta-trial.ts";

describe("publish access", () => {
  it("lets grandfathered free orgs keep publishing", () => {
    assert.equal(orgIsGrandfathered({ billing_legacy: true, plan_override: null }), true);
    assert.equal(orgCanPublishRaffle({ billing_legacy: true }), true);
    assert.equal(orgTrialEligible({ billing_legacy: true }), false);
  });

  it("leaves plan_override orgs unaffected", () => {
    assert.equal(orgCanPublishRaffle({ billing_legacy: false, plan_override: "unlimited" }), true);
    assert.equal(orgCanPublishRaffle({ billing_legacy: false, plan_override: "plus" }), true);
    assert.equal(orgTrialEligible({ plan_override: "unlimited" }), false);
  });

  it("requires a live subscription for new orgs", () => {
    assert.equal(orgCanPublishRaffle({ billing_legacy: false }), false);
    assert.equal(orgCanPublishRaffle({}), true);
    assert.equal(
      orgCanPublishRaffle({ billing_legacy: false, stripe_subscription_status: "trialing" }),
      true,
    );
    assert.equal(
      orgCanPublishRaffle({ billing_legacy: false, stripe_subscription_status: "active" }),
      true,
    );
    assert.equal(
      orgCanPublishRaffle({ billing_legacy: false, stripe_subscription_status: "canceled" }),
      false,
    );
    assert.equal(orgTrialEligible({ billing_legacy: false }), true);
    assert.equal(orgTrialEligible({ billing_legacy: false, trial_used_at: "2026-12-20" }), false);
  });

  it("keeps already-published raffles selling after a lapse", () => {
    const lapsed = { billing_legacy: false, stripe_subscription_status: "canceled" };
    assert.equal(raffleCanAcceptPurchases(lapsed, { sales_grandfathered: true }), true);
    assert.equal(raffleCanAcceptPurchases(lapsed, { sales_grandfathered: false }), false);
  });

  it("blocks purchases while tickets are generating or failed", () => {
    const live = { billing_legacy: false, stripe_subscription_status: "active" };
    assert.equal(raffleCanAcceptPurchases(live, { tickets_status: "generating" }), false);
    assert.equal(raffleCanAcceptPurchases(live, { tickets_status: "failed" }), false);
    assert.equal(raffleCanAcceptPurchases(live, { tickets_status: "ready" }), true);
  });
});

describe("StartTrial ids", () => {
  it("shares one event id between pixel and CAPI", () => {
    assert.equal(trialEventId("sub_123abc"), "trial_sub_123abc");
    const event = buildStartTrialEvent({
      subscriptionId: "sub_123abc",
      plan: "plus",
      eventSourceUrl: "https://www.rifalo.do/signup?trial=success",
      email: "ana@example.com",
    });
    assert.equal(event?.eventName, "StartTrial");
    assert.equal(event?.eventId, "trial_sub_123abc");
    assert.equal(event?.customData?.currency, "USD");
    assert.equal(event?.customData?.value, 0);
    assert.equal(event?.customData?.predicted_ltv, 20);
  });
});
