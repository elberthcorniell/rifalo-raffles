import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, describe, it, mock } from "node:test";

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
const ORG_ID = "11111111-1111-4111-8111-111111111111";
const RAFFLE_ID = "22222222-2222-4222-8222-222222222222";

const org = {
  id: ORG_ID,
  slug: "mi-rifa",
  name: "Mi Rifa",
  onboarding_completed_at: null,
  billing_legacy: false,
  plan: "free",
  plan_override: null,
  stripe_subscription_status: null,
};

const state: {
  existingRaffle: { id: string; title: string; status: string } | null;
  rangeCount: number;
  rangeError: { message: string } | null;
  pendingPublishIds: string[];
  deletedRaffleIds: string[];
} = {
  existingRaffle: null,
  rangeCount: 0,
  rangeError: null,
  pendingPublishIds: [],
  deletedRaffleIds: [],
};

function chain(result: Record<string, unknown>) {
  const api: Record<string, unknown> = {
    select() {
      return api;
    },
    eq() {
      return api;
    },
    order() {
      return api;
    },
    limit() {
      return api;
    },
    insert() {
      return api;
    },
    update(values: Record<string, unknown>) {
      if (typeof values.pending_publish_raffle_id === "string") {
        state.pendingPublishIds.push(values.pending_publish_raffle_id);
      }
      return api;
    },
    delete() {
      return api;
    },
    maybeSingle() {
      return Promise.resolve(result);
    },
    single() {
      return Promise.resolve(result);
    },
    then(
      onFulfilled: (value: unknown) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return api;
}

mock.module("@/lib/supabase/server", {
  namedExports: {
    createClient: async () => ({
      auth: {
        getUser: async () => ({
          data: { user: { id: USER_ID, email: "ana@example.com", user_metadata: {} } },
          error: null,
        }),
      },
    }),
  },
});

mock.module("@/lib/tenant", {
  namedExports: {
    getUserOrgs: async () => [org],
  },
});

mock.module("@/lib/supabase/admin", {
  namedExports: {
    hasSupabaseConfig: () => true,
    createAdminClient: () => ({
      from(table: string) {
        if (table === "organizations") {
          return chain({ data: org, error: null });
        }
        if (table === "bank_accounts") {
          return chain({ data: null, error: null, count: 1 });
        }
        if (table === "raffles") {
          const api = chain({
            data: state.existingRaffle ? [state.existingRaffle] : [],
            error: null,
          });
          api.insert = () =>
            chain({
              data: { id: RAFFLE_ID, title: "Camioneta", status: "draft" },
              error: null,
            });
          api.delete = () => {
            const del = chain({ data: null, error: null });
            del.eq = (_column: string, value: string) => {
              state.deletedRaffleIds.push(value);
              return del;
            };
            return del;
          };
          return api;
        }
        if (table === "ticket_ranges") {
          return chain({ data: null, error: null, count: state.rangeCount });
        }
        throw new Error(`unexpected table ${table}`);
      },
      rpc() {
        return Promise.resolve({ data: null, error: state.rangeError });
      },
    }),
  },
});

const { POST } = await import("../app/api/platform/setup/route.ts");

function publishRequest() {
  const form = new FormData();
  form.set("name", "Mi Rifa");
  form.set("slug", "mi-rifa");
  form.set("primaryColor", "#0B2447");
  form.set("secondaryColor", "#F5C518");
  form.set("bankName", "Banreservas");
  form.set("accountNumber", "123456");
  form.set("raffleTitle", "Camioneta");
  form.set("ticketPrice", "100");
  form.set("rangeEnd", "100");
  return new Request("http://localhost/api/platform/setup", {
    method: "POST",
    body: form,
  });
}

beforeEach(() => {
  state.existingRaffle = { id: RAFFLE_ID, title: "Camioneta", status: "draft" };
  state.rangeCount = 0;
  state.rangeError = null;
  state.pendingPublishIds.length = 0;
  state.deletedRaffleIds.length = 0;
});

describe("platform setup ticket-range race", () => {
  it("does not reuse a raffle that still has no ticket range", async () => {
    const response = await POST(publishRequest());
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error, "Error al generar los boletos");
    assert.deepEqual(state.pendingPublishIds, []);
  });

  it("keeps a raffle whose ticket range landed before a range error cleanup", async () => {
    state.existingRaffle = null;
    state.rangeError = { message: "canceling statement due to statement timeout" };
    state.rangeCount = 1;

    const response = await POST(publishRequest());
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.error, "canceling statement due to statement timeout");
    assert.deepEqual(state.deletedRaffleIds, []);
  });
});
