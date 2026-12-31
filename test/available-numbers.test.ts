import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  AVAILABLE_NUMBERS_PAGE_SIZE,
  adminPurchasePath,
  isTicketTaken,
  lookupLabel,
  mapLookupPurchase,
  pageBounds,
  pageCount,
  parseNumbersPage,
  parseTicketQuery,
  purchaseStatusLabel,
} from "@/lib/available-numbers";
import { isManualPurchase } from "@/lib/manual-purchase";

const route = readFileSync(
  new URL("../app/api/admin/raffles/[id]/numbers/route.ts", import.meta.url),
  "utf8"
);
const edit = readFileSync(new URL("../app/admin/raffles/[id]/edit/page.tsx", import.meta.url), "utf8");
const numbersUi = readFileSync(
  new URL("../src/components/admin/RaffleAvailableNumbers.tsx", import.meta.url),
  "utf8"
);
const publicRaffle = readFileSync(new URL("../app/api/raffles/[id]/route.ts", import.meta.url), "utf8");
const purchaseDetail = readFileSync(
  new URL("../app/admin/purchases/[id]/page.tsx", import.meta.url),
  "utf8"
);
const purchasesPage = readFileSync(new URL("../app/admin/purchases/page.tsx", import.meta.url), "utf8");

describe("available numbers", () => {
  it("counts reserved and sold as taken, like checkout", () => {
    assert.equal(isTicketTaken("available"), false);
    assert.equal(isTicketTaken("reserved"), true);
    assert.equal(isTicketTaken("sold"), true);
  });

  it("paginates 200 numbers per page", () => {
    assert.equal(AVAILABLE_NUMBERS_PAGE_SIZE, 200);
    assert.deepEqual(pageBounds(1), { from: 0, to: 199 });
    assert.deepEqual(pageBounds(3), { from: 400, to: 599 });
    assert.equal(pageCount(0), 1);
    assert.equal(pageCount(200), 1);
    assert.equal(pageCount(201), 2);
    assert.equal(parseNumbersPage("x"), 1);
    assert.equal(parseNumbersPage("0"), 1);
    assert.equal(parseNumbersPage("4"), 4);
  });

  it("parses a searched number", () => {
    assert.equal(parseTicketQuery("0042"), 42);
    assert.equal(parseTicketQuery(" 7 "), 7);
    assert.equal(parseTicketQuery("4a"), null);
    assert.equal(parseTicketQuery("-1"), null);
    assert.equal(lookupLabel("missing"), "No está en esta rifa");
  });

  it("serves the list from an org-scoped admin route, paginated in SQL", () => {
    assert.match(route, /requireOrgAdmin\(\)/);
    assert.match(route, /\.eq\('org_id', org\.id\)/);
    assert.match(route, /\.eq\('status', 'available'\)/);
    assert.match(route, /\.range\(from, to\)/);
    assert.match(edit, /<RaffleAvailableNumbers raffleId=\{id\} \/>/);
  });

  it("maps a taken number to the owning purchase without leaking it publicly", () => {
    assert.equal(purchaseStatusLabel("confirmed"), "Confirmada");
    assert.equal(purchaseStatusLabel("pending"), "Pendiente con comprobante");
    assert.equal(adminPurchasePath("abc"), "/admin/purchases/abc");
    assert.deepEqual(
      mapLookupPurchase({
        id: "p1",
        status: "confirmed",
        submitted_at: "2026-12-31T12:00:00.000Z",
        notes: "manual",
        voucher_path: "manual",
        quantity: 3,
        customers: { name: " Ana ", whatsapp: "8095551234" },
      }),
      {
        id: "p1",
        buyerName: "Ana",
        buyerPhone: "8095551234",
        submittedAt: "2026-12-31T12:00:00.000Z",
        status: "confirmed",
        manual: true,
        quantity: 3,
      }
    );
    assert.equal(isManualPurchase({ notes: "manual", voucher_path: "manual" }), true);
    assert.equal(
      mapLookupPurchase({
        id: "p2",
        status: "pending",
        submitted_at: "2026-12-31T12:00:00.000Z",
        notes: null,
        voucher_path: "org/file.jpg",
        quantity: 1,
        customers: [{ name: null, whatsapp: null }],
      })?.manual,
      false
    );
    assert.match(route, /isTicketTaken\(ticketStatus\)/);
    assert.match(route, /\.eq\('org_id', org\.id\)/);
    assert.match(route, /customers \( name, whatsapp \)/);
    assert.match(route, /purchase,/);
    assert.match(numbersUi, /purchaseStatusLabel/);
    assert.match(numbersUi, /adminPurchasePath/);
    assert.match(numbersUi, /Ver compra/);
    assert.equal(publicRaffle.includes("buyerName"), false);
    assert.equal(publicRaffle.includes("mapLookupPurchase"), false);
    assert.match(purchaseDetail, /\/admin\/purchases\?purchase=/);
    assert.match(purchasesPage, /searchParams.get\('purchase'\)/);
  });
});
