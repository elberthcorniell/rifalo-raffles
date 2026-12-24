import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
const ticketUpdates: unknown[] = [];
let mergeResults: boolean[] = [];

function chain(table: string) {
  const api = {
    select() {
      return api;
    },
    update() {
      if (table === "tickets") ticketUpdates.push(table);
      return api;
    },
    delete() {
      return api;
    },
    eq() {
      return api;
    },
    gte() {
      return api;
    },
    lte() {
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
      return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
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
      rpc(name: string, args: Record<string, unknown>) {
        rpcCalls.push({ name, args });
        if (name === "merge_ticket_ranges") {
          const more = mergeResults.shift() ?? false;
          return Promise.resolve({ data: more, error: null });
        }
        return Promise.resolve({ data: 0, error: null });
      },
    }),
  },
});

const { runTicketGeneration } = await import("../src/lib/ticket-generation.ts");

const MIGRATION = readFileSync(
  new URL("../supabase/migrations/20261224040000_merge_ticket_ranges.sql", import.meta.url),
  "utf8"
);

describe("mergeAdjacentRanges ticket updates", () => {
  it("calls merge_ticket_ranges until the raffle ranges are merged", async () => {
    rpcCalls.length = 0;
    ticketUpdates.length = 0;
    mergeResults = [true, false];
    await runTicketGeneration(RAFFLE_ID);

    assert.deepEqual(
      rpcCalls.filter((call) => call.name === "merge_ticket_ranges"),
      [
        { name: "merge_ticket_ranges", args: { p_raffle_id: RAFFLE_ID } },
        { name: "merge_ticket_ranges", args: { p_raffle_id: RAFFLE_ID } },
      ]
    );
    assert.equal(ticketUpdates.length, 0);
  });

  it("merges overlapping and contiguous ranges onto the earliest range", () => {
    const fn = MIGRATION.slice(
      MIGRATION.indexOf("FUNCTION private.merge_ticket_ranges"),
      MIGRATION.indexOf("FUNCTION public.merge_ticket_ranges")
    );
    assert.match(fn, /v_starts\[i \+ 1\] <= v_ends\[i\] \+ 1/);
    assert.match(fn, /LEAST\(v_keep_start, v_absorb_start\)/);
    assert.match(fn, /GREATEST\(v_keep_end, v_absorb_end\)/);
    assert.match(fn, /SET range_id = v_keep_id/);
    assert.match(fn, /WHERE t\.range_id = v_absorb_id/);
    assert.match(fn, /DELETE FROM public\.ticket_ranges WHERE id = v_absorb_id/);
    assert.match(fn, /v_budget integer := 8000/);
    assert.match(MIGRATION, /GRANT EXECUTE ON FUNCTION public\.merge_ticket_ranges\(uuid\) TO authenticated, service_role/);
  });
});
