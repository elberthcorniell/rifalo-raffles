import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  AVAILABLE_NUMBERS_PAGE_SIZE,
  isTicketTaken,
  lookupLabel,
  pageBounds,
  pageCount,
  parseNumbersPage,
  parseTicketQuery,
} from "@/lib/available-numbers";

const route = readFileSync(
  new URL("../app/api/admin/raffles/[id]/numbers/route.ts", import.meta.url),
  "utf8"
);
const edit = readFileSync(new URL("../app/admin/raffles/[id]/edit/page.tsx", import.meta.url), "utf8");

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
});
