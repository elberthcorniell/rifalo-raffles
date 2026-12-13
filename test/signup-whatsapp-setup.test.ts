import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, describe, it, mock } from "node:test";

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

const USER_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

type UpsertCall = {
  table: string;
  values: Record<string, unknown>;
  options: unknown;
};

const state: {
  user: { id: string; user_metadata: Record<string, unknown> } | null;
  upsertError: { message: string } | null;
  upsertThrows: boolean;
  upserts: UpsertCall[];
} = {
  user: null,
  upsertError: null,
  upsertThrows: false,
  upserts: [],
};

mock.module("@/lib/supabase/server", {
  namedExports: {
    createClient: async () => ({
      auth: {
        getUser: async () => ({
          data: { user: state.user },
          error: state.user ? null : { message: "missing" },
        }),
      },
    }),
  },
});

mock.module("@/lib/supabase/admin", {
  namedExports: {
    hasSupabaseConfig: () => true,
    createAdminClient: () => ({
      from(table: string) {
        return {
          upsert(values: Record<string, unknown>, options: unknown) {
            if (state.upsertThrows) return Promise.reject(new Error("db down"));
            state.upserts.push({ table, values, options });
            return Promise.resolve({ error: state.upsertError });
          },
        };
      },
    }),
  },
});

mock.module("@/lib/tenant", {
  namedExports: {
    getUserOrgs: async () => {
      throw new Error("setup continued past WhatsApp into org lookup");
    },
  },
});

const { POST } = await import("../app/api/platform/setup/route.ts");

function publishRequest() {
  return new Request("http://localhost/api/platform/setup", {
    method: "POST",
    body: new FormData(),
  });
}

beforeEach(() => {
  state.user = {
    id: USER_ID,
    user_metadata: { whatsapp: "809 555 1234" },
  };
  state.upsertError = null;
  state.upsertThrows = false;
  state.upserts.length = 0;
});

describe("platform setup stores signup WhatsApp", () => {
  it("upserts the normalized number and still returns the form error", async () => {
    const response = await POST(publishRequest());
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error, "El nombre de la organización es requerido");
    assert.equal(state.upserts.length, 1);
    assert.equal(state.upserts[0].table, "profile_whatsapp");
    assert.equal(state.upserts[0].values.user_id, USER_ID);
    assert.equal(state.upserts[0].values.whatsapp, "+18095551234");
    assert.equal(state.upserts[0].values.collected_at, state.upserts[0].values.consent_at);
    assert.equal(Number.isNaN(Date.parse(String(state.upserts[0].values.collected_at))), false);
    assert.deepEqual(state.upserts[0].options, { onConflict: "user_id" });
  });

  it("skips an invalid number or a failed write without failing setup", async () => {
    state.user = { id: USER_ID, user_metadata: { whatsapp: "hola" } };
    const invalid = await POST(publishRequest());
    assert.equal(invalid.status, 400);
    assert.equal(state.upserts.length, 0);

    state.user = { id: USER_ID, user_metadata: {} };
    const missing = await POST(publishRequest());
    assert.equal(missing.status, 400);
    assert.equal(state.upserts.length, 0);

    state.user = { id: USER_ID, user_metadata: { whatsapp: "8095551234" } };
    state.upsertError = { message: "db" };
    const failed = await POST(publishRequest());
    assert.equal(failed.status, 400);
    assert.equal((await failed.json()).error, "El nombre de la organización es requerido");

    state.upsertThrows = true;
    const thrown = await POST(publishRequest());
    assert.equal(thrown.status, 400);
    assert.equal((await thrown.json()).error, "El nombre de la organización es requerido");
  });
});
