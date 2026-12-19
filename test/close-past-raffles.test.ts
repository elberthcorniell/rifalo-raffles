import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  closePastDrawRaffles,
  isPastDrawRaffle,
  type RaffleDrawCandidate,
} from "../src/lib/close-past-raffles.ts";

const NOW = new Date("2026-12-14T18:00:00.000Z");

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function row(
  id: string,
  status: string,
  end_date: string | null,
): RaffleDrawCandidate {
  return { id, status, end_date };
}

type Stored = RaffleDrawCandidate;

/**
 * Select returns every row, so the pure rule decides who closes.
 * Update applies only to the ids and status the caller asks for.
 */
function memoryAdmin(rows: Stored[]) {
  const table = rows.map((raffle) => ({ ...raffle }));
  function chain(mode: "select" | "update", patch?: Partial<Stored>) {
    const filters: Array<(raffle: Stored) => boolean> = [];
    const api = {
      select() {
        return api;
      },
      eq(column: "status" | "id", value: string) {
        if (mode === "update") filters.push((raffle) => raffle[column] === value);
        return api;
      },
      lt() {
        return api;
      },
      in(column: "id", values: string[]) {
        if (mode === "update") {
          const ids = new Set(values);
          filters.push((raffle) => ids.has(raffle[column]));
        }
        return api;
      },
      then(
        onFulfilled: (value: { data: Stored[]; error: null }) => unknown,
        onRejected?: (error: unknown) => unknown,
      ) {
        const matched =
          mode === "select"
            ? table.map((raffle) => ({ ...raffle }))
            : table.filter((raffle) => filters.every((filter) => filter(raffle)));
        if (patch) {
          for (const raffle of matched) Object.assign(raffle, patch);
        }
        return Promise.resolve({ data: matched.map((raffle) => ({ ...raffle })), error: null }).then(
          onFulfilled,
          onRejected,
        );
      },
    };
    return api;
  }

  return {
    table,
    from() {
      return {
        select() {
          return chain("select");
        },
        update(patch: Partial<Stored>) {
          return chain("update", patch);
        },
      };
    },
  };
}

describe("past draw date", () => {
  it("selects an active raffle only when the draw date is before now", () => {
    assert.equal(
      isPastDrawRaffle(row("past", "active", "2026-12-14T17:59:59.000Z"), NOW),
      true,
    );
    assert.equal(
      isPastDrawRaffle(row("now", "active", "2026-12-14T18:00:00.000Z"), NOW),
      false,
    );
    assert.equal(
      isPastDrawRaffle(row("future", "active", "2026-12-15T18:00:00.000Z"), NOW),
      false,
    );
    assert.equal(isPastDrawRaffle(row("open", "active", null), NOW), false);
    assert.equal(isPastDrawRaffle(row("bad", "active", "no-es-fecha"), NOW), false);
    assert.equal(
      isPastDrawRaffle(row("draft", "draft", "2026-12-01T00:00:00.000Z"), NOW),
      false,
    );
    assert.equal(
      isPastDrawRaffle(row("ended", "ended", "2026-12-01T00:00:00.000Z"), NOW),
      false,
    );
    assert.equal(
      isPastDrawRaffle(row("cancelled", "cancelled", "2026-12-01T00:00:00.000Z"), NOW),
      false,
    );
  });

  it("sets ended on the past active raffles and leaves the rest", async () => {
    const admin = memoryAdmin([
      row("past-a", "active", "2026-12-01T15:00:00.000Z"),
      row("past-b", "active", "2026-12-14T17:00:00.000Z"),
      row("exact", "active", NOW.toISOString()),
      row("future", "active", "2026-12-20T18:00:00.000Z"),
      row("undated", "active", null),
      row("draft", "draft", "2026-12-01T00:00:00.000Z"),
      row("cancelled", "cancelled", "2026-12-01T00:00:00.000Z"),
      row("already", "ended", "2026-12-01T00:00:00.000Z"),
    ]);

    const result = await closePastDrawRaffles(admin as unknown as SupabaseClient, NOW);

    assert.deepEqual(result, { ok: true, closed: 2 });
    const status = Object.fromEntries(admin.table.map((raffle) => [raffle.id, raffle.status]));
    assert.equal(status["past-a"], "ended");
    assert.equal(status["past-b"], "ended");
    assert.equal(status.exact, "active");
    assert.equal(status.future, "active");
    assert.equal(status.undated, "active");
    assert.equal(status.draft, "draft");
    assert.equal(status.cancelled, "cancelled");
    assert.equal(status.already, "ended");
  });
});

describe("close past raffles wiring", () => {
  it("runs on the existing daily cron, in its own try/catch", () => {
    const route = read("../app/api/cron/pending-review-reminders/route.ts");
    const lowVisits = route.indexOf("lowVisits = await runLowVisitsReminderCron(admin)");
    const close = route.indexOf("closedRaffles = await closePastDrawRaffles(admin)");
    const closeCatch = route.indexOf("Close past raffles failed");
    assert.ok(lowVisits > -1 && close > lowVisits && closeCatch > close);
    assert.match(route, /cronAuthorized/);
    assert.match(route, /process\.env\.CRON_SECRET/);

    const source = read("../src/lib/close-past-raffles.ts");
    assert.match(source, /const CLOSED_STATUS: RaffleStatus = 'ended'/);
    assert.match(source, /\.eq\('status', 'active'\)/);
    assert.match(source, /\.lt\('end_date', cutoff\)/);
    assert.match(source, /isPastDrawRaffle/);
  });
});
