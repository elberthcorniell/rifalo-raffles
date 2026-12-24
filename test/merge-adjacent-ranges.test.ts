import assert from "node:assert/strict";
import { register } from "node:module";
import { describe, it, mock } from "node:test";

// Node's ESM loader does not resolve Next's extensionless CJS entry.
const nextServerUrl = new URL("../node_modules/next/server.js", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(specifier, context, nextResolve) {
        if (specifier === "next/server") {
          return { url: ${JSON.stringify(nextServerUrl)}, shortCircuit: true };
        }
        return nextResolve(specifier, context);
      }
    `),
  { parentURL: import.meta.url },
);

const RAFFLE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const RANGE_A = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const RANGE_B = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const RANGE_C = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

type Filter = { op: "eq" | "gte" | "lte"; column: string; value: unknown };
type TicketUpdate = {
  values: Record<string, unknown>;
  filters: Filter[];
};

const ticketUpdates: TicketUpdate[] = [];

function chain(table: string) {
  const filters: Filter[] = [];
  let mode: "select" | "update" | "delete" = "select";
  let values: Record<string, unknown> | null = null;

  const api = {
    select() {
      return api;
    },
    update(next: Record<string, unknown>) {
      mode = "update";
      values = next;
      return api;
    },
    delete() {
      mode = "delete";
      return api;
    },
    eq(column: string, value: unknown) {
      filters.push({ op: "eq", column, value });
      return api;
    },
    gte(column: string, value: unknown) {
      filters.push({ op: "gte", column, value });
      return api;
    },
    lte(column: string, value: unknown) {
      filters.push({ op: "lte", column, value });
      return api;
    },
    order() {
      return api;
    },
    maybeSingle() {
      return Promise.resolve({
        data: {
          id: RAFFLE_ID,
          tickets_status: "generating",
          tickets_gen_start: 1,
          tickets_gen_end: 6000,
          tickets_gen_next: 6001,
          tickets_gen_attempts: 0,
          tickets_generated: 6000,
          tickets_target: 6000,
        },
        error: null,
      });
    },
    then(
      onFulfilled: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) {
      if (table === "tickets" && mode === "update" && values) {
        ticketUpdates.push({ values, filters: [...filters] });
      }
      const data =
        table === "ticket_ranges" && mode === "select"
          ? [
              { id: RANGE_A, start_number: 1, end_number: 2000 },
              { id: RANGE_B, start_number: 2001, end_number: 4000 },
              { id: RANGE_C, start_number: 4001, end_number: 6000 },
            ]
          : null;
      return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
    },
  };
  return api;
}

mock.module("@/lib/supabase/admin", {
  namedExports: {
    hasSupabaseConfig: () => true,
    createAdminClient: () => ({
      from(table: string) {
        return chain(table);
      },
      rpc() {
        return Promise.resolve({ data: 0, error: null });
      },
    }),
  },
});

const { runTicketGeneration } = await import("../src/lib/ticket-generation.ts");

describe("mergeAdjacentRanges ticket updates", () => {
  it("scopes each range merge to raffle_id and the next number span", async () => {
    ticketUpdates.length = 0;
    await runTicketGeneration(RAFFLE_ID);

    assert.equal(ticketUpdates.length, 2);
    assert.deepEqual(ticketUpdates[0], {
      values: { range_id: RANGE_A },
      filters: [
        { op: "eq", column: "range_id", value: RANGE_B },
        { op: "eq", column: "raffle_id", value: RAFFLE_ID },
        { op: "gte", column: "number", value: 2001 },
        { op: "lte", column: "number", value: 4000 },
      ],
    });
    assert.deepEqual(ticketUpdates[1], {
      values: { range_id: RANGE_A },
      filters: [
        { op: "eq", column: "range_id", value: RANGE_C },
        { op: "eq", column: "raffle_id", value: RAFFLE_ID },
        { op: "gte", column: "number", value: 4001 },
        { op: "lte", column: "number", value: 6000 },
      ],
    });
  });
});
