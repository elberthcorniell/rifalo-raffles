import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildStartTrialEvent } from "../src/lib/meta-trial.ts";

describe("StartTrial", () => {
  it("sends Plus with value 0, USD, and predicted_ltv 20", () => {
    const event = buildStartTrialEvent({
      subscriptionId: "sub_plus",
      plan: "plus",
      eventSourceUrl: "https://www.rifalo.do/signup?trial=success",
    });
    assert.equal(event?.customData?.value, 0);
    assert.equal(event?.customData?.currency, "USD");
    assert.equal(event?.customData?.predicted_ltv, 20);
  });
});
