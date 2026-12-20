import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { effectiveOrgPlan, isPaidOrgPlan } from "../src/lib/billing.ts";
import { BLESSED_NUMBERS_FEATURE, PLAN_OFFERS } from "../src/lib/plan-offers.ts";
import { replaceBlessedNumbers } from "../src/lib/blessed-numbers-store.ts";
import {
  MAX_BLESSED_NUMBERS,
  blessedNumberStatus,
  blessedNumberToDraft,
  formatBlessedPrize,
  formatTicketNumber,
  padWidthForSpans,
  blessedNumbersOnTickets,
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
  it("is Ganado only after the payment is approved", () => {
    assert.equal(blessedNumberStatus("available"), "disponible");
    assert.equal(blessedNumberStatus(null), "disponible");
    assert.equal(blessedNumberStatus(undefined), "disponible");
    assert.equal(blessedNumberStatus("reserved"), "no_disponible");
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
  it("marks Ganado only for a sold ticket and keeps the display number", () => {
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
        { number: 9, status: "sold", displayNumber: "0009" },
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
        { number: 8, displayNumber: "0008", status: "no_disponible", inRange: true },
        { number: 9, displayNumber: "0009", status: "ganado", inRange: true },
      ]
    );
    assert.equal(JSON.stringify(decorated).includes("purchase"), false);
  });
});

describe("blessed numbers on a purchase", () => {
  it("marks only the assigned tickets that are blessed, with that ticket's display number and prize", () => {
    const matched = blessedNumbersOnTickets(
      [
        { number: 12, displayNumber: "0012", status: "sold" },
        { number: 7, displayNumber: "0007", status: "reserved" },
      ],
      [
        { id: "a", number: 7, prize_kind: "amount", prize_amount: 1500, prize_text: null },
        { id: "b", number: 9, prize_kind: "text", prize_amount: null, prize_text: "Cena" },
        { id: "c", number: 12, prize_kind: "text", prize_amount: null, prize_text: "Kit" },
      ]
    );

    assert.deepEqual(matched, [
      {
        id: "a",
        number: 7,
        displayNumber: "0007",
        prize: "RD$1,500",
        status: "no_disponible",
      },
      {
        id: "c",
        number: 12,
        displayNumber: "0012",
        prize: "Kit",
        status: "ganado",
      },
    ]);
  });

  it("returns nothing when the purchase has no blessed ticket", () => {
    assert.deepEqual(
      blessedNumbersOnTickets(
        [{ number: 3, displayNumber: "0003", status: "available" }],
        [{ id: "a", number: 7, prize_kind: "amount", prize_amount: 10, prize_text: null }]
      ),
      []
    );
    assert.deepEqual(blessedNumbersOnTickets([], []), []);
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

const MIGRATION = readFileSync(
  new URL(
    "../supabase/migrations/20261202021000_blessed_numbers_atomic_paid_plan.sql",
    import.meta.url
  ),
  "utf8"
);

function migrationPaid(plan: string | null, planOverride: string | null): boolean {
  const effective =
    planOverride === "free" || planOverride === "plus" || planOverride === "unlimited"
      ? planOverride
      : plan === "free" || plan === "plus" || plan === "unlimited"
        ? plan
        : "free";
  return effective === "plus" || effective === "unlimited";
}

describe("plan benefit copy", () => {
  it("lists blessed numbers on paid plans only", () => {
    const includesBlessed = (id: "free" | "plus" | "unlimited") =>
      PLAN_OFFERS[id].features.includes(BLESSED_NUMBERS_FEATURE);
    assert.equal(includesBlessed("free"), false);
    assert.equal(includesBlessed("plus"), true);
    assert.equal(includesBlessed("unlimited"), true);

    const landing = readFileSync(new URL("../app/platform/page.tsx", import.meta.url), "utf8");
    const billing = readFileSync(new URL("../app/api/admin/billing/route.ts", import.meta.url), "utf8");
    assert.equal(landing.includes("PAID_PLAN_OFFERS"), true);
    assert.equal(billing.includes("PLAN_OFFER_LIST"), true);
    assert.equal(landing.includes("premia números especiales y vende más rápido"), false);
    assert.equal(billing.includes("premia números especiales y vende más rápido"), false);
  });
});

describe("paid plan gate", () => {
  it("matches effectiveOrgPlan for stripe plan and plan_override", () => {
    const matrix: { plan: string | null; plan_override: string | null }[] = [
      { plan: "free", plan_override: null },
      { plan: "plus", plan_override: null },
      { plan: "unlimited", plan_override: null },
      { plan: "plus", plan_override: "free" },
      { plan: "unlimited", plan_override: "free" },
      { plan: "free", plan_override: "plus" },
      { plan: "free", plan_override: "unlimited" },
      { plan: "unlimited", plan_override: "plus" },
      { plan: "plus", plan_override: "unlimited" },
      { plan: "nope", plan_override: null },
      { plan: "plus", plan_override: "nope" },
      { plan: "free", plan_override: "nope" },
      { plan: null, plan_override: null },
    ];

    for (const org of matrix) {
      assert.equal(
        migrationPaid(org.plan, org.plan_override),
        isPaidOrgPlan(effectiveOrgPlan({ plan: org.plan, plan_override: org.plan_override })),
        JSON.stringify(org)
      );
    }

    assert.match(
      MIGRATION,
      /WHEN o\.plan_override IN \('free', 'plus', 'unlimited'\) THEN o\.plan_override/
    );
    assert.match(MIGRATION, /WHEN o\.plan IN \('free', 'plus', 'unlimited'\) THEN o\.plan/);
    assert.match(MIGRATION, /ELSE 'free'/);
    assert.match(MIGRATION, /v_plan IN \('plus', 'unlimited'\)/);
    assert.match(MIGRATION, /public\.raffle_has_paid_plan\(blessed_numbers\.raffle_id\)/);
    assert.match(MIGRATION, /AND public\.raffle_has_paid_plan\(b\.raffle_id\)/);
    assert.match(MIGRATION, /security_invoker = true/);
    assert.equal(MIGRATION.includes("prize_text"), true);
    assert.equal(/customers|purchases|whatsapp|email/.test(MIGRATION), false);
    assert.equal(MIGRATION.includes("blessed_numbers_owner_"), false);
  });
});

describe("replaceBlessedNumbers", () => {
  const raffleId = "22222222-2222-4222-8222-222222222222";
  const orgId = "11111111-1111-4111-8111-111111111111";

  function adminDouble(options: { rpcError?: string } = {}) {
    const state = {
      rows: [{ number: 7, prize_kind: "amount", prize_amount: 100, prize_text: null }],
    };
    const calls: string[] = [];
    const admin = {
      from(table: string) {
        if (table === "ticket_ranges") {
          return {
            select() {
              return {
                eq() {
                  return Promise.resolve({
                    data: [{ start_number: 1, end_number: 100 }],
                    error: null,
                  });
                },
              };
            },
          };
        }
        if (table !== "blessed_numbers") throw new Error(`unexpected table ${table}`);
        return {
          delete() {
            return {
              eq() {
                calls.push("delete");
                state.rows = [];
                return Promise.resolve({ error: null });
              },
            };
          },
          insert() {
            calls.push("insert");
            return Promise.resolve({ error: { message: "insert failed" } });
          },
        };
      },
      rpc(name: string, args: { p_raffle_id: string; p_org_id: string; p_numbers: unknown[] }) {
        calls.push(`rpc:${name}`);
        if (options.rpcError) return Promise.resolve({ error: { message: options.rpcError } });
        state.rows = args.p_numbers as typeof state.rows;
        return Promise.resolve({ data: null, error: null });
      },
    };
    return { admin, state, calls };
  }

  it("keeps existing numbers when the replace rpc fails", async () => {
    const { admin, state, calls } = adminDouble({ rpcError: "insert failed" });
    await assert.rejects(
      () =>
        replaceBlessedNumbers(admin as never, raffleId, orgId, [
          { number: 8, prizeKind: "text", prizeAmount: null, prizeText: "Moto" },
        ]),
      /insert failed/
    );
    assert.deepEqual(calls, ["rpc:replace_blessed_numbers"]);
    assert.deepEqual(state.rows, [
      { number: 7, prize_kind: "amount", prize_amount: 100, prize_text: null },
    ]);

    const fn = MIGRATION.slice(
      MIGRATION.indexOf("FUNCTION public.replace_blessed_numbers"),
      MIGRATION.indexOf("REVOKE ALL ON FUNCTION public.replace_blessed_numbers")
    );
    assert.match(fn, /DELETE FROM public\.blessed_numbers/);
    assert.match(fn, /INSERT INTO public\.blessed_numbers/);
    assert.match(fn, /v_org_id IS DISTINCT FROM p_org_id/);
    assert.match(fn, /RAISE EXCEPTION/);
    assert.equal(/EXCEPTION\s+WHEN/.test(fn), false);
    assert.equal(/\bCOMMIT\b/.test(fn), false);
  });

  it("does not write when validation fails", async () => {
    const { admin, state, calls } = adminDouble();
    await assert.rejects(
      () =>
        replaceBlessedNumbers(admin as never, raffleId, orgId, [
          { number: 150, prizeKind: "amount", prizeAmount: 10, prizeText: "" },
        ]),
      /no está entre los boletos/
    );
    assert.deepEqual(calls, []);
    assert.equal(state.rows.length, 1);
  });

  it("clears existing numbers through the same rpc", async () => {
    const { admin, state, calls } = adminDouble();
    await replaceBlessedNumbers(admin as never, raffleId, orgId, []);
    assert.deepEqual(calls, ["rpc:replace_blessed_numbers"]);
    assert.deepEqual(state.rows, []);
  });

  it("sends the parsed list in one rpc", async () => {
    const { admin, state, calls } = adminDouble();
    await replaceBlessedNumbers(admin as never, raffleId, orgId, [
      { number: 8, prizeKind: "amount", prizeAmount: 25, prizeText: "" },
      { number: 9, prizeKind: "text", prizeAmount: null, prizeText: "Moto" },
    ]);
    assert.deepEqual(calls, ["rpc:replace_blessed_numbers"]);
    assert.deepEqual(state.rows, [
      { number: 8, prize_kind: "amount", prize_amount: 25, prize_text: null },
      { number: 9, prize_kind: "text", prize_amount: null, prize_text: "Moto" },
    ]);
  });
});

describe("purchase dialog blessed numbers", () => {
  it("shows one quiet scrolling line of the same tickets", () => {
    const dialog = readFileSync(
      new URL("../src/components/PurchaseDialog.tsx", import.meta.url),
      "utf8"
    );
    const blessed = readFileSync(
      new URL("../src/components/BlessedNumbers.tsx", import.meta.url),
      "utf8"
    );
    const page = readFileSync(
      new URL("../app/raffles/[id]/page.tsx", import.meta.url),
      "utf8"
    );
    const explore = readFileSync(
      new URL("../src/components/platform/ExploreRaffleView.tsx", import.meta.url),
      "utf8"
    );
    const raffles = readFileSync(new URL("../src/lib/raffles.ts", import.meta.url), "utf8");
    const platform = readFileSync(
      new URL("../src/lib/platform-raffle.ts", import.meta.url),
      "utf8"
    );

    const titleAt = dialog.indexOf("<DialogTitle");
    const stripAt = dialog.indexOf('<BlessedNumbers numbers={blessedNumbers} layout="strip" />');
    assert.ok(titleAt >= 0 && stripAt > titleAt);
    assert.equal(dialog.includes("BlessedNumberStrip"), false);
    assert.equal(dialog.includes("rounded-full border px-1.5"), false);

    const stripStart = blessed.indexOf("if (layout === 'strip')");
    const stripEnd = blessed.indexOf("let available = 0");
    assert.ok(stripStart >= 0 && stripEnd > stripStart);
    const strip = blessed.slice(stripStart, stripEnd);

    assert.match(blessed, /if \(!numbers \|\| numbers\.length === 0\) return null/);
    assert.match(strip, /Números bendecidos/);
    assert.ok(strip.indexOf("Números bendecidos") < strip.indexOf("overflow-x-auto"));
    assert.match(strip, /min-w-0/);
    assert.match(strip, /overflow-x-auto/);
    assert.match(strip, /flex-nowrap/);
    assert.match(strip, /whitespace-nowrap/);
    assert.match(strip, /\[scrollbar-width:none\]/);
    assert.match(strip, /\[&::-webkit-scrollbar\]:hidden/);
    assert.match(strip, /<BlessedTicket/);
    assert.equal(strip.includes("flex-wrap"), false);
    assert.equal(strip.includes("rounded-full"), false);
    assert.equal(strip.includes("fetch("), false);
    assert.equal(blessed.split("linear-gradient(165deg").length - 1, 1);

    assert.match(page, /<BlessedNumbers[\s\S]*numbers=\{raffle\.blessedNumbers\}/);
    assert.match(page, /blessedNumbers=\{raffle\.blessedNumbers\}/);
    assert.match(explore, /<BlessedNumbers numbers=\{raffle\.blessedNumbers\} \/>/);
    assert.match(explore, /blessedNumbers=\{raffle\.blessedNumbers\}/);
    assert.match(raffles, /listPublicBlessedNumbers\(supabase, id, plan\)/);
    assert.match(platform, /listPublicBlessedNumbers\(supabase, id, plan\)/);
  });
});
