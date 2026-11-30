import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PAST_END_DATE_ERROR, pastEndDateError } from "../src/lib/raffle-end-date.ts";

const NOW = Date.parse("2026-11-30T22:00:00.000Z");

function localInput(time: number) {
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

describe("raffle end date", () => {
  it("rejects an end date earlier than now and allows an empty or future one", () => {
    assert.equal(pastEndDateError("2026-11-17T23:00:00.000Z", NOW), PAST_END_DATE_ERROR);
    assert.equal(pastEndDateError(localInput(NOW - 60_000), NOW), PAST_END_DATE_ERROR);
    assert.equal(PAST_END_DATE_ERROR, "La fecha de cierre no puede estar en el pasado.");

    assert.equal(pastEndDateError("2026-11-30T22:00:00.000Z", NOW), null);
    assert.equal(pastEndDateError("2026-12-01T00:00:00.000Z", NOW), null);
    assert.equal(pastEndDateError(localInput(NOW + 60_000), NOW), null);
    assert.equal(pastEndDateError(null, NOW), null);
    assert.equal(pastEndDateError(undefined, NOW), null);
    assert.equal(pastEndDateError("", NOW), null);
    assert.equal(pastEndDateError("   ", NOW), null);
  });
});
