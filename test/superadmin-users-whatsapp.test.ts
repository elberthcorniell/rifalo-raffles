import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const WITH_PROFILE = "11111111-1111-4111-8111-111111111111";
const SIGNUP_ONLY = "22222222-2222-4222-8222-222222222222";
const NEITHER = "33333333-3333-4333-8333-333333333333";
const INVALID = "44444444-4444-4444-8444-444444444444";

type AuthUser = {
  id: string;
  email: string;
  created_at: string;
  user_metadata?: { whatsapp?: unknown };
};

const state: {
  users: AuthUser[];
  profiles: { id: string; display_name: string | null }[];
  numbers: { user_id: string; whatsapp: string | null }[];
} = {
  users: [],
  profiles: [],
  numbers: [],
};

function query(data: unknown) {
  return {
    select() {
      return Promise.resolve({ data, error: null });
    },
  };
}

mock.module("@/lib/supabase/require-platform-admin", {
  namedExports: {
    requirePlatformAdmin: async () => ({
      user: { id: "admin", email: "elberthcorniell@gmail.com" },
      supabase: {},
      admin: {
        auth: {
          admin: {
            listUsers: async () => ({ data: { users: state.users }, error: null }),
          },
        },
        from(table: string) {
          if (table === "profiles") return query(state.profiles);
          if (table === "profile_whatsapp") return query(state.numbers);
          if (table === "org_members") return query([]);
          throw new Error(`unexpected table ${table}`);
        },
      },
    }),
  },
});

const { GET } = await import("../app/api/platform/superadmin/users/route.ts");

beforeEach(() => {
  state.users = [
    {
      id: WITH_PROFILE,
      email: "profile@example.com",
      created_at: "2026-12-02T00:00:00.000Z",
      user_metadata: { whatsapp: "809 555 0000" },
    },
    {
      id: SIGNUP_ONLY,
      email: "signup@example.com",
      created_at: "2026-12-03T00:00:00.000Z",
      user_metadata: { whatsapp: "809 555 1234" },
    },
    {
      id: NEITHER,
      email: "none@example.com",
      created_at: "2026-12-01T00:00:00.000Z",
      user_metadata: {},
    },
    {
      id: INVALID,
      email: "invalid@example.com",
      created_at: "2026-12-04T00:00:00.000Z",
      user_metadata: { whatsapp: "hola" },
    },
  ];
  state.profiles = state.users.map((user) => ({ id: user.id, display_name: null }));
  state.numbers = [{ user_id: WITH_PROFILE, whatsapp: "+18095559999" }];
});

describe("superadmin users WhatsApp", () => {
  it("prefers profile_whatsapp and falls back to the normalized signup number", async () => {
    const response = await GET();
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);

    const byId = new Map(body.data.map((user: { id: string }) => [user.id, user]));
    const profile = byId.get(WITH_PROFILE) as { whatsapp: string; whatsappFromSignup: boolean };
    const signup = byId.get(SIGNUP_ONLY) as { whatsapp: string; whatsappFromSignup: boolean };
    const neither = byId.get(NEITHER) as { whatsapp: string | null; whatsappFromSignup: boolean };
    const invalid = byId.get(INVALID) as { whatsapp: string | null; whatsappFromSignup: boolean };

    assert.equal(profile.whatsapp, "+18095559999");
    assert.equal(profile.whatsappFromSignup, false);
    assert.equal(signup.whatsapp, "+18095551234");
    assert.equal(signup.whatsappFromSignup, true);
    assert.equal(neither.whatsapp, null);
    assert.equal(neither.whatsappFromSignup, false);
    assert.equal(invalid.whatsapp, null);
    assert.equal(invalid.whatsappFromSignup, false);
  });

  it("labels signup fallback numbers in the users table", () => {
    const page = readFileSync(new URL("../app/superadmin/users/page.tsx", import.meta.url), "utf8");
    assert.match(page, /whatsappFromSignup \? <SignupWhatsappHint \/>/);
    assert.match(page, /del registro/);
    assert.match(
      page,
      /Tomado del registro; el usuario no completó la creación de la organización/,
    );
  });
});
