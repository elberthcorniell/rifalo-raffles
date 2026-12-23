import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateTicketRange,
  TICKET_RANGE_BATCH_SIZE,
} from "../src/lib/raffles.ts";

type RpcCall = { p_raffle_id: string; p_start: number; p_end: number };

function fakeAdmin(options?: {
  failAt?: number;
  ranges?: { id: string; start_number: number; end_number: number }[];
}) {
  const calls: RpcCall[] = [];
  const ranges = options?.ranges ?? [];
  const admin = {
    calls,
    rpc(_fn: string, args: RpcCall) {
      calls.push({ ...args });
      if (options?.failAt != null && calls.length === options.failAt) {
        return Promise.resolve({
          data: null,
          error: { message: "canceling statement due to statement timeout" },
        });
      }
      const id = `range-${calls.length}`;
      ranges.push({ id, start_number: args.p_start, end_number: args.p_end });
      return Promise.resolve({ data: id, error: null });
    },
    from(table: string) {
      if (table !== "ticket_ranges" && table !== "tickets") {
        throw new Error(`unexpected table ${table}`);
      }
      let pendingUpdate: Record<string, unknown> | null = null;
      let pendingDelete = false;
      const api: Record<string, unknown> = {
        select() {
          return api;
        },
        eq(column: string, value: string) {
          if (pendingUpdate && table === "ticket_ranges" && column === "id") {
            const range = ranges.find((row) => row.id === value);
            if (range && typeof pendingUpdate.end_number === "number") {
              range.end_number = pendingUpdate.end_number;
            }
          }
          if (pendingDelete && table === "ticket_ranges" && column === "id") {
            const index = ranges.findIndex((row) => row.id === value);
            if (index >= 0) ranges.splice(index, 1);
          }
          return api;
        },
        order() {
          return Promise.resolve({
            data:
              table === "ticket_ranges"
                ? [...ranges].sort((a, b) => a.start_number - b.start_number)
                : [],
            error: null,
          });
        },
        update(values: Record<string, unknown>) {
          pendingUpdate = values;
          return api;
        },
        delete() {
          pendingDelete = true;
          return api;
        },
        then(
          onFulfilled: (value: unknown) => unknown,
          onRejected?: (reason: unknown) => unknown
        ) {
          return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
  return admin;
}

describe("generateTicketRange", () => {
  it("inserts a small range in one RPC", async () => {
    const admin = fakeAdmin();
    const result = await generateTicketRange(admin as never, "raffle-1", 1, 100);

    assert.equal(result.error, null);
    assert.deepEqual(admin.calls, [{ p_raffle_id: "raffle-1", p_start: 1, p_end: 100 }]);
  });

  it("splits a large range into batches, highest numbers first", async () => {
    const admin = fakeAdmin();
    const end = TICKET_RANGE_BATCH_SIZE * 2 + 500;
    const result = await generateTicketRange(admin as never, "raffle-1", 1, end);

    assert.equal(result.error, null);
    assert.deepEqual(admin.calls, [
      { p_raffle_id: "raffle-1", p_start: 2501, p_end: 4500 },
      { p_raffle_id: "raffle-1", p_start: 501, p_end: 2500 },
      { p_raffle_id: "raffle-1", p_start: 1, p_end: 500 },
    ]);
  });

  it("stops at the first batch error", async () => {
    const admin = fakeAdmin({ failAt: 2 });
    const result = await generateTicketRange(
      admin as never,
      "raffle-1",
      1,
      TICKET_RANGE_BATCH_SIZE * 3
    );

    assert.equal(result.error?.message, "canceling statement due to statement timeout");
    assert.equal(admin.calls.length, 2);
  });

  it("rejects a range above the 100000 ticket cap", async () => {
    const admin = fakeAdmin();
    const result = await generateTicketRange(admin as never, "raffle-1", 1, 100001);

    assert.equal(result.error?.message, "Range too large (max 100000 tickets)");
    assert.equal(admin.calls.length, 0);
  });
});
