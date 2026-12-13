import assert from "node:assert/strict";
import { mock, beforeEach, describe, it } from "node:test";
import { formatBlessedPrize } from "../src/lib/blessed-numbers.ts";

const ORG = "11111111-1111-4111-8111-111111111111";

type Row = Record<string, unknown>;

const db: Record<string, Row[]> = {
  raffles: [],
  ticket_bundles: [],
  organizations: [],
  blessed_numbers: [],
  ticket_ranges: [],
  tickets: [],
};

const calls: string[] = [];
let counts: Row[] = [];

function matched(rows: Row[], filters: ((row: Row) => boolean)[]) {
  return rows.filter((row) => filters.every((fn) => fn(row)));
}

function chain(table: string, rows: Row[]) {
  const filters: ((row: Row) => boolean)[] = [];
  let range: [number, number] | null = null;
  const api = {
    select(columns?: string) {
      if (table === "blessed_numbers" && typeof columns === "string") {
        calls.push(`select:${columns}`);
      }
      return api;
    },
    eq(column: string, value: unknown) {
      filters.push((row) => row[column] === value);
      return api;
    },
    in(column: string, values: unknown[]) {
      const allowed = new Set(values);
      filters.push((row) => allowed.has(row[column]));
      return api;
    },
    order() {
      return api;
    },
    range(from: number, to: number) {
      range = [from, to];
      return api;
    },
    maybeSingle() {
      const data = matched(rows, filters);
      return Promise.resolve({ data: data[0] ?? null, error: null });
    },
    then(
      onFulfilled: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) {
      const filtered = matched(rows, filters);
      const data = range ? filtered.slice(range[0], range[1] + 1) : filtered;
      return Promise.resolve({ data, error: null, count: filtered.length }).then(
        onFulfilled,
        onRejected
      );
    },
  };
  return api;
}

const client = {
  from(table: string) {
    calls.push(table);
    const rows = db[table];
    if (!rows) throw new Error(`unexpected table ${table}`);
    return chain(table, rows);
  },
  rpc(name: string, args: { p_raffle_ids?: string[] }) {
    calls.push(`rpc:${name}`);
    if (name !== "superadmin_raffle_ticket_counts") {
      return Promise.resolve({ data: null, error: { message: name } });
    }
    const ids = args.p_raffle_ids || [];
    return Promise.resolve({
      data: ids.map((id) => {
        const row = counts.find((item) => item.raffle_id === id);
        return row || { raffle_id: id, total: 0, taken: 0 };
      }),
      error: null,
    });
  },
};

mock.module("@/lib/supabase/admin", {
  namedExports: {
    hasSupabaseConfig: () => true,
    createAdminClient: () => client,
  },
});

const { fetchRaffles } = await import("../src/lib/raffles.ts");

function raffle(id: string, title: string): Row {
  return {
    id,
    org_id: ORG,
    title,
    description: "Descripcion",
    image_path: null,
    ticket_price: 100,
    min_tickets: 2,
    currency: "DOP",
    end_date: null,
    featured: false,
    status: "active",
    verification_status: "none",
    referral_enabled: false,
    referral_reward_tickets: 1,
  };
}

function seedPaidOrg(plan: string, planOverride: string | null) {
  db.organizations = [{ id: ORG, plan, plan_override: planOverride }];
  db.raffles = [raffle("raffle-a", "Primera"), raffle("raffle-b", "Segunda")];
  db.ticket_bundles = [
    {
      id: "bundle-a",
      raffle_id: "raffle-a",
      quantity: 5,
      price: 400,
      label: "Pack",
      badge: "best",
    },
  ];
  db.blessed_numbers = [
    {
      id: "blessed-a",
      raffle_id: "raffle-a",
      number: 7,
      prize_kind: "amount",
      prize_amount: 50000,
      prize_text: null,
      sort_order: 0,
    },
    {
      id: "blessed-a-out",
      raffle_id: "raffle-a",
      number: 999,
      prize_kind: "text",
      prize_amount: null,
      prize_text: "Fuera",
      sort_order: 1,
    },
    {
      id: "blessed-b",
      raffle_id: "raffle-b",
      number: 8,
      prize_kind: "text",
      prize_amount: null,
      prize_text: "Moto",
      sort_order: 0,
    },
  ];
  db.ticket_ranges = [
    { raffle_id: "raffle-a", start_number: 1, end_number: 100 },
    { raffle_id: "raffle-b", start_number: 1, end_number: 100 },
  ];
  db.tickets = [
    { raffle_id: "raffle-a", number: 7, status: "available", display_number: "0007" },
    { raffle_id: "raffle-b", number: 8, status: "sold", display_number: "0008" },
  ];
  counts = [
    { raffle_id: "raffle-a", total: 100, taken: 4 },
    { raffle_id: "raffle-b", total: 100, taken: 1 },
  ];
}

beforeEach(() => {
  calls.length = 0;
  counts = [];
  for (const table of Object.keys(db)) db[table] = [];
});

describe("fetchRaffles blessed numbers", () => {
  it("attaches each raffle's public numbers on a paid plan", async () => {
    seedPaidOrg("plus", null);

    const { raffles, total } = await fetchRaffles({ page: 1, limit: 50, orgId: ORG });

    assert.equal(total, 2);
    assert.equal(raffles.length, 2);
    assert.equal(raffles[0].soldTickets, 4);
    assert.deepEqual(raffles[0].bundles, [
      { id: "bundle-a", quantity: 5, price: 400, label: "Pack", badge: "best" },
    ]);
    assert.deepEqual(raffles[0].blessedNumbers, [
      {
        id: "blessed-a",
        number: 7,
        displayNumber: "0007",
        prize: formatBlessedPrize({
          prizeKind: "amount",
          prizeAmount: 50000,
          prizeText: "",
        }),
        status: "disponible",
      },
    ]);
    assert.deepEqual(raffles[1].blessedNumbers, [
      {
        id: "blessed-b",
        number: 8,
        displayNumber: "0008",
        prize: "Moto",
        status: "ganado",
      },
    ]);
    assert.equal(
      calls.filter((call) => call.startsWith("select:")).every((call) => !/customer|email|whatsapp|phone/i.test(call)),
      true
    );
  });

  it("keeps numbers when the override is a paid plan", async () => {
    seedPaidOrg("free", "unlimited");

    const { raffles } = await fetchRaffles({ orgId: ORG });

    assert.equal(raffles[0].blessedNumbers?.length, 1);
    assert.equal(raffles[0].blessedNumbers?.[0].number, 7);
    assert.equal(raffles[1].blessedNumbers?.[0].status, "ganado");
  });

  it("returns an empty list on the free plan without reading blessed numbers", async () => {
    seedPaidOrg("plus", "free");

    const { raffles } = await fetchRaffles({ orgId: ORG });

    assert.deepEqual(raffles[0].blessedNumbers, []);
    assert.deepEqual(raffles[1].blessedNumbers, []);
    assert.equal(calls.includes("blessed_numbers"), false);
  });

  it("loads blessed numbers only for the raffles on the page", async () => {
    seedPaidOrg("plus", null);

    const { raffles, total } = await fetchRaffles({ page: 1, limit: 1, orgId: ORG });

    assert.equal(total, 2);
    assert.equal(raffles.length, 1);
    assert.equal(raffles[0].id, "raffle-a");
    assert.equal(raffles[0].blessedNumbers?.length, 1);
    assert.equal(calls.filter((call) => call === "blessed_numbers").length, 1);
  });
});
