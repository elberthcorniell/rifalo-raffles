import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TICKET_RANGE_BATCH_SIZE,
  ticketGenerationProgress,
  ticketsAreReady,
  ticketsBuyerCopy,
  ticketGenerationMessage,
} from "../src/lib/ticket-generation-status.ts";

describe("ticket generation status", () => {
  it("treats missing status as ready for existing raffles", () => {
    assert.equal(ticketsAreReady(undefined), true);
    assert.equal(ticketsAreReady("ready"), true);
    assert.equal(ticketsAreReady("generating"), false);
  });

  it("maps progress from the raffle row", () => {
    assert.deepEqual(
      ticketGenerationProgress({
        tickets_status: "generating",
        tickets_generated: 4000,
        tickets_target: 10000,
      }),
      { ticketsStatus: "generating", ticketsGenerated: 4000, ticketsTarget: 10000 }
    );
  });

  it("uses a 2000-ticket batch under the 8s timeout", () => {
    assert.equal(TICKET_RANGE_BATCH_SIZE, 2000);
  });

  it("returns buyer copy while tickets are not ready", () => {
    assert.match(ticketsBuyerCopy("generating") || "", /creando/);
    assert.match(ticketsBuyerCopy("failed") || "", /no están listos/);
    assert.equal(ticketsBuyerCopy("ready"), null);
  });

  it("shows creating copy with progress", () => {
    assert.equal(
      ticketGenerationMessage({
        ticketsStatus: "generating",
        ticketsGenerated: 2000,
        ticketsTarget: 10000,
      }),
      `Creando boletos… ${(2000).toLocaleString("es-DO")} / ${(10000).toLocaleString("es-DO")}`
    );
    assert.equal(
      ticketGenerationMessage({ ticketsStatus: "failed" }),
      "No se pudieron crear los boletos."
    );
  });
});
