import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPaidOrgPlan } from "../src/lib/billing.ts";
import {
  MAX_BLESSED_NUMBERS,
  blessedNumberStatus,
  blessedNumberToDraft,
  countsTowardSoldProgress,
  formatBlessedPrize,
  formatTicketNumber,
  padWidthForSpans,
  decorateBlessedNumberRows,
  parseBlessedNumberDrafts,
  parseBlessedNumberInputs,
  toPublicBlessedNumbers,
  type DecoratedBlessedNumber,
} from "../src/lib/blessed-numbers.ts";

const SPANS = [
  { start: 1, end: 100 },
  { start: 1000, end: 1005 },
];

function decorated(
  patch: Partial<DecoratedBlessedNumber> & Pick<DecoratedBlessedNumber, "number" | "status">
): DecoratedBlessedNumber {
  const prizeKind = patch.prizeKind || "amount";
  return {
    id: patch.id || `id-${patch.number}`,
    number: patch.number,
    prizeKind,
    prizeAmount: prizeKind === "amount" ? patch.prizeAmount ?? 50000 : null,
    prizeText: prizeKind === "text" ? patch.prizeText || "Una moto" : "",
    displayNumber: patch.displayNumber || formatTicketNumber(patch.number, 4),
    prize: patch.prize || "RD$50,000",
    status: patch.status,
    inRange: patch.inRange ?? true,
  };
}

describe("blessed number status", () => {
  it("uses the sold bucket of the Boletos vendidos progress", () => {
    assert.equal(countsTowardSoldProgress("available"), false);
    assert.equal(countsTowardSoldProgress(null), false);
    assert.equal(countsTowardSoldProgress(undefined), false);
    assert.equal(countsTowardSoldProgress("reserved"), true);
    assert.equal(countsTowardSoldProgress("sold"), true);

    assert.equal(blessedNumberStatus("available"), "disponible");
    assert.equal(blessedNumberStatus(null), "disponible");
    assert.equal(blessedNumberStatus(undefined), "disponible");
    assert.equal(blessedNumberStatus("reserved"), "ganado");
    assert.equal(blessedNumberStatus("sold"), "ganado");
  });
});

describe("blessed number validation", () => {
  it("accepts an amount or free text inside the raffle ranges", () => {
    const parsed = parseBlessedNumberInputs(
      [
        { number: "0007", prizeKind: "amount", prizeAmount: "50000" },
        { number: 1001, prizeKind: "text", prizeText: "  Una moto  " },
      ],
      SPANS
    );
    assert.deepEqual(parsed, {
      numbers: [
        { number: 7, prizeKind: "amount", prizeAmount: 50000, prizeText: "" },
        { number: 1001, prizeKind: "text", prizeAmount: null, prizeText: "Una moto" },
      ],
    });
  });

  it("rejects duplicates, numbers outside the raffle, and empty prizes", () => {
    assert.equal(
      "error" in
        parseBlessedNumberInputs(
          [
            { number: 7, prizeKind: "amount", prizeAmount: 100 },
            { number: "0007", prizeKind: "text", prizeText: "Otro" },
          ],
          SPANS
        ),
      true
    );
    const duplicate = parseBlessedNumberInputs(
      [
        { number: 7, prizeKind: "amount", prizeAmount: 100 },
        { number: "0007", prizeKind: "text", prizeText: "Otro" },
      ],
      SPANS
    );
    assert.equal("error" in duplicate && duplicate.error, "El número 0007 ya está en la lista");

    const outside = parseBlessedNumberInputs(
      [{ number: 150, prizeKind: "amount", prizeAmount: 100 }],
      SPANS
    );
    assert.equal(
      "error" in outside && outside.error,
      "El número 0150 no está entre los boletos de esta rifa"
    );

    const missingPrize = parseBlessedNumberDrafts(
      [{ number: "8", prizeKind: "text", prize: "   " }],
      SPANS
    );
    assert.equal("error" in missingPrize && missingPrize.error, "Escribe el premio de cada número");

    const zero = parseBlessedNumberInputs(
      [{ number: 8, prizeKind: "amount", prizeAmount: 0 }],
      SPANS
    );
    assert.equal("error" in zero && zero.error, "Escribe un premio en RD$ mayor que 0");
  });

  it("skips blank rows and checks the range only when spans are known", () => {
    const drafts = parseBlessedNumberDrafts(
      [
        { number: "", prizeKind: "amount", prize: "" },
        { number: "9", prizeKind: "amount", prize: "250" },
      ],
      null
    );
    assert.deepEqual(drafts, {
      numbers: [{ number: 9, prizeKind: "amount", prizeAmount: 250, prizeText: "" }],
    });

    const partial = parseBlessedNumberDrafts([{ number: "", prizeKind: "amount", prize: "10" }], null);
    assert.equal(
      "error" in partial && partial.error,
      "Cada número bendecido tiene que ser un boleto de la rifa"
    );
  });

  it("caps the list", () => {
    const input = Array.from({ length: MAX_BLESSED_NUMBERS + 1 }, (_, index) => ({
      number: index + 1,
      prizeKind: "text",
      prizeText: "Premio",
    }));
    const parsed = parseBlessedNumberInputs(input, null);
    assert.equal("error" in parsed && parsed.error, "Puedes bendecir hasta 30 números");
  });
});

describe("decorating blessed numbers", () => {
  it("marks Ganado from the ticket status and keeps the ticket's display number", () => {
    const rows = [
      { id: "a", number: 7, prize_kind: "amount", prize_amount: 500, prize_text: null },
      { id: "b", number: 8, prize_kind: "amount", prize_amount: 500, prize_text: null },
      { id: "c", number: 9, prize_kind: "text", prize_amount: null, prize_text: "Moto" },
    ];
    const decorated = decorateBlessedNumberRows(
      rows,
      [{ start: 1, end: 10 }],
      [
        { number: 7, status: "available", displayNumber: "0007" },
        { number: 8, status: "reserved", displayNumber: "0008" },
      ]
    );

    assert.deepEqual(
      decorated.map((number) => ({
        number: number.number,
        displayNumber: number.displayNumber,
        status: number.status,
        inRange: number.inRange,
      })),
      [
        { number: 7, displayNumber: "0007", status: "disponible", inRange: true },
        { number: 8, displayNumber: "0008", status: "ganado", inRange: true },
        { number: 9, displayNumber: "0009", status: "disponible", inRange: true },
      ]
    );
    assert.equal(JSON.stringify(decorated).includes("purchase"), false);
  });
});

describe("public blessed numbers", () => {
  it("hides the list on the free plan and drops numbers outside the raffle", () => {
    const numbers = [
      decorated({ number: 7, status: "disponible", inRange: true }),
      decorated({ number: 8, status: "ganado", inRange: false, prizeKind: "text", prizeText: "Moto" }),
    ];

    assert.deepEqual(toPublicBlessedNumbers("free", numbers), []);
    assert.equal(isPaidOrgPlan("free"), false);
    assert.equal(isPaidOrgPlan("plus"), true);
    assert.equal(isPaidOrgPlan("unlimited"), true);

    assert.deepEqual(toPublicBlessedNumbers("plus", numbers), [
      {
        id: "id-7",
        number: 7,
        displayNumber: "0007",
        prize: "RD$50,000",
        status: "disponible",
      },
    ]);
  });

  it("formats the number and the prize without buyer data", () => {
    assert.equal(formatTicketNumber(7, padWidthForSpans([{ start: 0, end: 100 }])), "0007");
    assert.equal(formatTicketNumber(11111, padWidthForSpans([{ start: 0, end: 99999 }])), "11111");
    assert.equal(
      formatBlessedPrize({ prizeKind: "amount", prizeAmount: 50000, prizeText: "" }),
      "RD$50,000"
    );
    assert.equal(
      formatBlessedPrize({ prizeKind: "text", prizeAmount: null, prizeText: "Una moto" }),
      "Una moto"
    );

    const draft = blessedNumberToDraft(
      decorated({ number: 11, status: "ganado", prizeKind: "text", prizeText: "Televisor" })
    );
    assert.equal(draft.number, "11");
    assert.equal(draft.prize, "Televisor");
    assert.equal(draft.status, "ganado");
    assert.equal("buyer" in draft, false);
  });
});
