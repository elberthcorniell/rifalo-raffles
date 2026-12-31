import assert from "node:assert/strict";
import { register } from "node:module";
import { it, mock } from "node:test";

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

let queries = 0;
const customerFilters: unknown[][] = [];

mock.module("@/lib/tenant", {
  namedExports: { getOrgFromHeaders: async () => ({ id: "org-1" }) },
});

mock.module("@/lib/supabase/admin", {
  namedExports: {
    createAdminClient: () => ({
      from(table: string) {
        queries++;
        const result = {
          data: table === "customers" ? [{ id: "customer-1", name: "Ana" }] : [],
          error: null,
        };
        const query: any = {
          select: () => query,
          eq: () => query,
          or: () => query,
          in: (...args: unknown[]) => {
            if (table === "customers") customerFilters.push(args);
            return query;
          },
          order: () => query,
          then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
        };
        return query;
      },
    }),
  },
});

const { POST } = await import("../app/api/tickets/verify/route.ts");

function lookup(phone: string, headers: Record<string, string>) {
  return POST(
    new Request("http://localhost/api/tickets/verify", {
      method: "POST",
      headers,
      body: JSON.stringify({ phone }),
    })
  );
}

const limited = {
  success: false,
  error: "Demasiadas consultas. Intenta de nuevo en unos minutos.",
};

it("limits ticket lookups per phone and per client IP", async () => {
  let now = Date.now();
  mock.method(Date, "now", () => now);
  const realTimeout = globalThis.setTimeout;
  mock.method(globalThis, "setTimeout", (fn: any) => realTimeout(fn, 0));

  try {
    const variants = [
      "8095551234",
      "+1 809 555 1234",
      "(809) 555-1234",
      "809-555-1234",
      "18095551234",
    ];
    for (const [i, phone] of variants.entries()) {
      const response = await lookup(phone, { "x-forwarded-for": `10.0.0.${i + 1}` });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        success: true,
        data: { contact: { id: "customer-1", name: "Ana" }, tickets: [] },
      });
    }

    const before = queries;
    const phoneLimited = await lookup("8095551234", { "x-forwarded-for": "10.0.0.99" });
    assert.equal(phoneLimited.status, 429);
    assert.deepEqual(await phoneLimited.json(), limited);
    assert.equal(queries, before);

    for (let i = 0; i < 10; i++) {
      const response = await lookup(`82955500${String(i).padStart(2, "0")}`, {
        "x-forwarded-for": `192.0.2.1, 10.1.0.${i + 1}`,
      });
      assert.equal(response.status, 200);
    }
    const ipLimited = await lookup("8495550000", { "x-forwarded-for": "192.0.2.1, 10.2.0.1" });
    assert.equal(ipLimited.status, 429);
    assert.deepEqual(await ipLimited.json(), limited);

    for (let i = 0; i < 10; i++) {
      const response = await lookup(`84955511${String(i).padStart(2, "0")}`, {
        "x-real-ip": "192.0.2.2",
      });
      assert.equal(response.status, 200);
    }
    assert.equal(
      (await lookup("8495559999", { "x-real-ip": "192.0.2.2" })).status,
      429
    );

    now += 10 * 60 * 1000;
    assert.equal((await lookup("8095551234", { "x-forwarded-for": "192.0.2.1" })).status, 200);
  } finally {
    mock.restoreAll();
  }
});

it("rejects lookups with fewer than 7 digits and matches stored phone formats exactly", async () => {
  const realTimeout = globalThis.setTimeout;
  mock.method(globalThis, "setTimeout", (fn: any) => realTimeout(fn, 0));
  try {
    const before = queries;
    for (const phone of ["+++++", "12-34-5", "abc123"]) {
      const response = await lookup(phone, { "x-forwarded-for": "198.51.100.1" });
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        success: false,
        error: "Número de teléfono inválido",
      });
    }
    assert.equal(queries, before);

    customerFilters.length = 0;
    assert.equal((await lookup("(809) 555-7777", { "x-forwarded-for": "198.51.100.2" })).status, 200);
    assert.equal((await lookup("+1 809 555 7777", { "x-forwarded-for": "198.51.100.3" })).status, 200);
    const expected = ["8095557777", "+8095557777", "18095557777", "+18095557777"];
    assert.equal(customerFilters.length, 2);
    for (const [column, values] of customerFilters as [string, string[]][]) {
      assert.equal(column, "whatsapp");
      assert.deepEqual([...values].sort(), [...expected].sort());
    }
  } finally {
    mock.restoreAll();
  }
});
