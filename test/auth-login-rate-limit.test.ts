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

type SignInCall = { email: string; password: string };

const state: {
  calls: SignInCall[];
  fail: boolean;
} = {
  calls: [],
  fail: true,
};

mock.module("@/lib/supabase/server", {
  namedExports: {
    createClient: async () => ({
      auth: {
        signInWithPassword: async ({ email, password }: SignInCall) => {
          state.calls.push({ email, password });
          if (state.fail) {
            return {
              data: { user: null, session: null },
              error: { code: "invalid_credentials", message: "Invalid login credentials" },
            };
          }
          return {
            data: {
              user: { id: "user-1", email },
              session: {
                access_token: "access-token",
                refresh_token: "refresh-token",
                user: { id: "user-1", email },
              },
            },
            error: null,
          };
        },
      },
    }),
  },
});

const { POST } = await import("../app/api/auth/login/route.ts");

function login(
  body: Record<string, unknown>,
  headers: Record<string, string> = { "x-forwarded-for": "203.0.113.10" },
) {
  return POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

const limited = {
  success: false,
  error: "Demasiados intentos. Intenta de nuevo en unos minutos.",
};

it("rate-limits password login by IP and email, and logs attempts without the password", async () => {
  let now = Date.now();
  mock.method(Date, "now", () => now);

  const infos: string[] = [];
  const warns: string[] = [];
  mock.method(console, "info", (...args: unknown[]) => {
    infos.push(args.map(String).join(" "));
  });
  mock.method(console, "warn", (...args: unknown[]) => {
    warns.push(args.map(String).join(" "));
  });

  try {
    state.fail = true;
    state.calls = [];

    const failed = await login(
      { email: " Ana@Example.COM ", password: "super-secret-password" },
      { "x-forwarded-for": "198.51.100.8, 10.0.0.1" },
    );
    assert.equal(failed.status, 401);
    const failedBody = await failed.json();
    assert.equal(failedBody.success, false);
    assert.equal(failedBody.error, "Correo o contraseña incorrectos");
    assert.equal(JSON.stringify(failedBody).includes("super-secret-password"), false);
    assert.equal(state.calls.length, 1);
    assert.equal(state.calls[0].email, "ana@example.com");

    const failLogs = [...infos, ...warns];
    assert.equal(failLogs.some((line) => line.includes("super-secret-password")), false);
    assert.equal(
      warns.some(
        (line) =>
          line.includes("[auth.login]") &&
          line.includes("email=ana@example.com") &&
          line.includes("ip=198.51.100.8") &&
          line.includes("ok=false") &&
          line.includes("reason=invalid_credentials"),
      ),
      true,
    );

    for (let i = 0; i < 4; i++) {
      const response = await login(
        { email: "ana@example.com", password: "wrong" },
        { "x-forwarded-for": `198.51.100.${20 + i}` },
      );
      assert.equal(response.status, 401);
    }
    const emailLimited = await login(
      { email: "ANA@example.com", password: "wrong" },
      { "x-real-ip": "198.51.100.40" },
    );
    assert.equal(emailLimited.status, 429);
    assert.deepEqual(await emailLimited.json(), limited);
    assert.equal(state.calls.length, 5);
    assert.equal(
      warns.some(
        (line) =>
          line.includes("email=ana@example.com") &&
          line.includes("ok=false") &&
          line.includes("reason=rate_limited"),
      ),
      true,
    );

    const callsBeforeIp = state.calls.length;
    for (let i = 0; i < 10; i++) {
      const response = await login(
        { email: `user${i}@example.com`, password: "wrong" },
        { "x-forwarded-for": "192.0.2.1, 10.1.0.1" },
      );
      assert.equal(response.status, 401);
    }
    const ipLimited = await login(
      { email: "other@example.com", password: "wrong" },
      { "x-forwarded-for": "192.0.2.1, 10.2.0.1" },
    );
    assert.equal(ipLimited.status, 429);
    assert.deepEqual(await ipLimited.json(), limited);
    assert.equal(state.calls.length, callsBeforeIp + 10);

    now += 10 * 60 * 1000;
    state.fail = false;
    const ok = await login(
      { email: "ana@example.com", password: "correct-horse" },
      { "x-forwarded-for": "192.0.2.1" },
    );
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), {
      success: true,
      session: { access_token: "access-token", refresh_token: "refresh-token" },
      user: { id: "user-1", email: "ana@example.com" },
    });
    assert.equal(
      infos.some(
        (line) =>
          line.includes("[auth.login]") &&
          line.includes("email=ana@example.com") &&
          line.includes("ok=true"),
      ),
      true,
    );
    assert.equal(
      [...infos, ...warns].some((line) => line.includes("correct-horse")),
      false,
    );
  } finally {
    mock.restoreAll();
  }
});
