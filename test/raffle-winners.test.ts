import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  drawFromPaidTickets,
  manualWinnerTicket,
  mapWinnerDbError,
  paidTicketError,
  parseWinnerCreate,
  secureRandomIndex,
  ticketRecordFromRow,
  type PaidTicketRecord,
} from "../src/lib/raffle-winners.ts";
import { orderPublishedWinners, publishedWinnerFromRow, type PublishedWinner } from "../src/lib/winners.ts";

const RAFFLE = "raffle-1";

function paid(ticketId: string, number: number, patch: Partial<PaidTicketRecord> = {}): PaidTicketRecord {
  return {
    ticketId,
    raffleId: RAFFLE,
    number,
    displayNumber: String(number).padStart(4, "0"),
    status: "sold",
    purchaseId: `purchase-${ticketId}`,
    purchaseRaffleId: RAFFLE,
    purchaseStatus: "confirmed",
    purchaseKind: "paid",
    buyerName: "Ana Pérez",
    buyerContact: "8095550101",
    ...patch,
  };
}

describe("paid ticket check", () => {
  it("accepts a sold ticket from a confirmed paid purchase", () => {
    assert.equal(paidTicketError(eligibility(paid("a", 7))), null);
  });

  it("rejects a ticket that is not paid", () => {
    assert.equal(
      paidTicketError(eligibility(paid("pending", 1, { status: "reserved", purchaseStatus: "pending" }))),
      "Ese boleto todavía no está pagado. La compra sigue pendiente."
    );
    assert.equal(
      paidTicketError(eligibility(paid("rejected", 2, { status: "available", purchaseStatus: "rejected", purchaseId: "p" }))),
      "Ese boleto no está pagado. La compra fue rechazada."
    );
    assert.equal(
      paidTicketError(eligibility(paid("reward", 3, { purchaseKind: "referral_reward" }))),
      "Ese boleto es un premio de referido, no una compra pagada."
    );
    assert.equal(
      paidTicketError(eligibility(paid("free", 4, { status: "available", purchaseId: null, purchaseStatus: null, purchaseKind: null }))),
      "Ese boleto no fue comprado."
    );
    assert.equal(
      paidTicketError(eligibility(paid("other", 5, { raffleId: "otra-rifa" }))),
      "Ese boleto no pertenece a esta rifa."
    );
    assert.equal(
      paidTicketError(eligibility(paid("unpaid-sold", 6, { purchaseStatus: "pending" }))),
      "Ese boleto todavía no está pagado. La compra sigue pendiente."
    );
  });

  it("rejects a paid ticket that already won", () => {
    assert.equal(
      paidTicketError(eligibility(paid("won", 8), true)),
      "Ese boleto ya ganó un lugar en esta rifa."
    );
  });

  it("reads the purchase from the ticket row before deciding", () => {
    const pending = ticketRecordFromRow({
      id: "ticket-1",
      raffle_id: RAFFLE,
      number: 12,
      display_number: "0012",
      status: "reserved",
      purchase_id: "purchase-1",
      purchases: {
        id: "purchase-1",
        raffle_id: RAFFLE,
        status: "pending",
        kind: "paid",
        customers: { name: "Luis", whatsapp: "8095550199", email: null },
      },
    });
    assert.equal(
      manualWinnerTicket(pending, RAFFLE, new Set()).error,
      "Ese boleto todavía no está pagado. La compra sigue pendiente."
    );
    assert.equal(manualWinnerTicket(null, RAFFLE, new Set()).error, "Ese boleto no pertenece a esta rifa.");
  });
});

describe("random draw", () => {
  const tickets = [
    paid("already", 1),
    paid("pending-buyer", 2, { status: "reserved", purchaseStatus: "pending" }),
    paid("open", 3),
    paid("other", 4),
    paid("reward", 5, { purchaseKind: "referral_reward" }),
  ];

  it("excludes prior winners and tickets that were not paid", () => {
    const first = drawFromPaidTickets(tickets, RAFFLE, new Set(["already"]), () => 0);
    const second = drawFromPaidTickets(tickets, RAFFLE, new Set(["already"]), () => 1);
    assert.equal("ticket" in first && first.ticket.ticketId, "open");
    assert.equal("ticket" in second && second.ticket.ticketId, "other");
  });

  it("fails in Spanish when every paid ticket already won", () => {
    const result = drawFromPaidTickets(tickets, RAFFLE, new Set(["already", "open", "other"]), () => 0);
    assert.deepEqual(result, { error: "No hay boletos pagados disponibles para sortear." });
  });

  it("draws the index with crypto.randomInt", () => {
    const source = readFileSync(new URL("../src/lib/raffle-winners.ts", import.meta.url), "utf8");
    const route = readFileSync(
      new URL("../app/api/admin/raffles/[id]/winners/route.ts", import.meta.url),
      "utf8"
    );
    assert.match(source, /from 'node:crypto'/);
    assert.match(source, /randomInt\(length\)/);
    assert.match(route, /requireOrgAdmin/);
    assert.match(route, /drawFromPaidTickets/);
    assert.match(route, /manualWinnerTicket/);
    assert.match(route, /secureRandomIndex/);
    assert.equal(secureRandomIndex(1), 0);
    for (let i = 0; i < 20; i++) {
      const index = secureRandomIndex(5);
      assert.equal(Number.isInteger(index) && index >= 0 && index < 5, true);
    }
  });
});

describe("winner input", () => {
  it("asks for a ticket number only when the pick is manual", () => {
    const random = parseWinnerCreate({ place: "2", prize: "  Una moto  ", method: "random", note: "  " });
    assert.deepEqual(random, {
      place: 2,
      prize: "Una moto",
      note: null,
      method: "random",
      ticketNumber: null,
    });
    const manual = parseWinnerCreate({
      place: 1,
      prize: "Efectivo",
      method: "manual",
      ticketNumber: "0042",
    });
    assert.equal("ticketNumber" in manual && manual.ticketNumber, 42);
    assert.equal(
      parseWinnerCreate({ place: 1, prize: "Efectivo", method: "manual" }).error,
      "Escribe el número del boleto."
    );
  });

  it("turns a duplicate place into a Spanish error", () => {
    assert.equal(
      mapWinnerDbError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "raffle_winners_place_unique"',
      }),
      "Ese lugar ya tiene un ganador."
    );
  });
});

function row(
  id: string,
  raffleId: string,
  place: number,
  announcedAt: string,
  raffleTitle = "Misma rifa"
): PublishedWinner {
  return {
    id,
    raffleId,
    name: "Ana",
    raffleTitle,
    ticketLabel: "0001",
    announcedAt,
    place,
    prize: "Premio",
  };
}

describe("published winners", () => {
  it("groups by raffle id, newest draw first, and place ascending", () => {
    const rows: PublishedWinner[] = [
      row("old-2", "raffle-old", 2, "2026-01-02T00:00:00.000Z", "Copia"),
      row("new-2", "raffle-new", 2, "2026-06-02T00:00:00.000Z", "Copia"),
      row("old-1", "raffle-old", 1, "2026-03-01T00:00:00.000Z", "Copia"),
      row("new-1", "raffle-new", 1, "2026-06-01T00:00:00.000Z", "Copia"),
    ];
    assert.deepEqual(
      orderPublishedWinners(rows).map((winner) => `${winner.raffleId}:${winner.place}`),
      ["raffle-new:1", "raffle-new:2", "raffle-old:1", "raffle-old:2"]
    );
  });

  it("loads the newest draws before applying the public limit", () => {
    const source = readFileSync(new URL("../src/lib/winners.ts", import.meta.url), "utf8");
    assert.match(source, /order\('picked_at', \{ ascending: false \}\)/);
    assert.match(source, /\.limit\(200\)/);
  });

  it("hides drafts and never returns the buyer contact", () => {
    const winner = publishedWinnerFromRow({
      id: "w1",
      raffleId: "raffle-1",
      buyerName: "Ana",
      displayNumber: "0007",
      pickedAt: "2026-12-01T15:00:00.000Z",
      place: 1,
      prize: "Una moto",
      raffleTitle: "Rifa de diciembre",
      raffleStatus: "active",
    });
    assert.equal(winner?.name, "Ana");
    assert.equal(winner?.place, 1);
    assert.equal("buyerContact" in (winner || {}), false);
    assert.equal(
      publishedWinnerFromRow({
        id: "w2",
        raffleId: "raffle-2",
        buyerName: "Ana",
        displayNumber: "0008",
        pickedAt: null,
        place: 2,
        prize: "Oro",
        raffleTitle: "Borrador",
        raffleStatus: "draft",
      }),
      null
    );
    assert.equal(
      publishedWinnerFromRow({
        id: "w3",
        raffleId: "raffle-3",
        buyerName: "Ana",
        displayNumber: "0009",
        pickedAt: null,
        place: 1,
        prize: "Oro",
        raffleTitle: "Cancelada",
        raffleStatus: "cancelled",
      }),
      null
    );
  });
});

function eligibility(ticket: PaidTicketRecord, alreadyWon = false) {
  return {
    raffleId: RAFFLE,
    ticketRaffleId: ticket.raffleId,
    ticketStatus: ticket.status,
    purchaseId: ticket.purchaseId,
    purchaseRaffleId: ticket.purchaseRaffleId,
    purchaseStatus: ticket.purchaseStatus,
    purchaseKind: ticket.purchaseKind,
    alreadyWon,
  };
}
