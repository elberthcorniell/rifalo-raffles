import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CONFIRM_ERROR_MESSAGE,
  INVITE_CONFIRM_PATH,
  SIGNUP_CONFIRM_PATH,
  confirmErrorPath,
  confirmHashFallbackHtml,
  resolveAuthConfirm,
  safeRelativeNext,
  signupEmailRedirectTo,
  type ConfirmAuth,
} from "../src/lib/auth-confirm.ts";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function auth(overrides: Partial<ConfirmAuth> = {}): ConfirmAuth & {
  calls: { verify: unknown[]; code: string[] };
} {
  const calls = { verify: [] as unknown[], code: [] as string[] };
  return {
    calls,
    verifyOtp: async (args) => {
      calls.verify.push(args);
      return { error: null };
    },
    exchangeCodeForSession: async (code) => {
      calls.code.push(code);
      return { error: null };
    },
    ...overrides,
  };
}

describe("confirm route", () => {
  it("verifies token_hash and redirects to a relative next", async () => {
    const client = auth();
    const result = await resolveAuthConfirm(
      {
        tokenHash: "hash-1",
        type: "email",
        code: null,
        next: "/signup",
      },
      client,
    );
    assert.deepEqual(result, { ok: true, path: "/signup" });
    assert.deepEqual(client.calls.verify, [{ token_hash: "hash-1", type: "email" }]);
    assert.deepEqual(client.calls.code, []);

    const invite = auth();
    const invited = await resolveAuthConfirm(
      {
        tokenHash: "hash-2",
        type: "invite",
        code: "ignored-because-token-wins",
        next: "/auth/reset-password",
      },
      invite,
    );
    assert.deepEqual(invited, { ok: true, path: "/auth/reset-password" });
    assert.equal(invite.calls.code.length, 0);

    const recovery = await resolveAuthConfirm(
      { tokenHash: "hash-3", type: "recovery", code: null, next: "/auth/reset-password" },
      auth(),
    );
    assert.deepEqual(recovery, { ok: true, path: "/auth/reset-password" });
  });

  it("exchanges a code for a session", async () => {
    const client = auth();
    const result = await resolveAuthConfirm(
      { tokenHash: null, type: null, code: "pkce-code", next: "/signup?plan=free" },
      client,
    );
    assert.deepEqual(result, { ok: true, path: "/signup?plan=free" });
    assert.deepEqual(client.calls.code, ["pkce-code"]);
    assert.deepEqual(client.calls.verify, []);
  });

  it("rejects an open redirect in next", async () => {
    const bad = [
      "https://evil.com",
      "http://rifalo.do/signup",
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "/%2f%2fevil.com",
      "/%5C%5Cevil.com",
      "javascript:alert(1)",
      " /\\evil.com",
    ];
    for (const next of bad) {
      assert.equal(safeRelativeNext(next), "/signup", next);
      const result = await resolveAuthConfirm(
        { tokenHash: "hash", type: "email", code: null, next },
        auth(),
      );
      assert.equal(result.ok, true, next);
      assert.equal(result.path, "/signup", next);
      assert.equal(result.path.includes("evil.com"), false, next);
    }

    assert.equal(safeRelativeNext("/auth/reset-password"), "/auth/reset-password");
    assert.equal(safeRelativeNext("/signup?plan=free#boletos"), "/signup?plan=free#boletos");
    assert.equal(safeRelativeNext(null), "/signup");
  });

  it("sends failures to signup with a friendly error", async () => {
    const failed = await resolveAuthConfirm(
      { tokenHash: "hash", type: "email", code: null, next: "/signup" },
      auth({
        verifyOtp: async () => ({ error: { message: "expired" } }),
      }),
    );
    assert.deepEqual(failed, { ok: false, path: confirmErrorPath() });
    assert.match(CONFIRM_ERROR_MESSAGE, /No se pudo confirmar el enlace/);

    const badType = auth();
    const typed = await resolveAuthConfirm(
      { tokenHash: "hash", type: "admin", code: "still-no", next: "/signup" },
      badType,
    );
    assert.deepEqual(typed, { ok: false, path: "/signup?error=confirm" });
    assert.equal(badType.calls.verify.length, 0);
    assert.equal(badType.calls.code.length, 0);

    const thrown = await resolveAuthConfirm(
      { tokenHash: null, type: null, code: "pkce", next: "/signup" },
      auth({
        exchangeCodeForSession: async () => {
          throw new Error("network");
        },
      }),
    );
    assert.deepEqual(thrown, { ok: false, path: "/signup?error=confirm" });

    const missing = await resolveAuthConfirm(
      { tokenHash: null, type: null, code: null, next: "/signup" },
      auth(),
    );
    assert.equal(missing.ok, false);
    assert.equal(missing.path, confirmErrorPath());
  });

  it("forwards hash tokens without putting an unsafe next in the page", () => {
    const html = confirmHashFallbackHtml("https://evil.com/phish");
    assert.match(html, /\/auth\/handoff\?next=/);
    assert.match(html, /access_token/);
    assert.equal(html.includes("evil.com"), false);
    assert.match(html, /\/signup\?error=confirm/);

    const broken = confirmHashFallbackHtml("/signup?</script><script>alert(1)</script>");
    assert.equal(broken.includes("</script><script>"), false);
    const embedded = broken.slice(broken.indexOf("var dest ="), broken.indexOf(";\n"));
    assert.equal(embedded.includes("<"), false);
  });

  it("wires the route to verifyOtp, the code exchange, and the hash fallback", () => {
    const route = read("../app/auth/confirm/route.ts");
    assert.match(route, /createServerClient/);
    assert.match(route, /verifyOtp/);
    assert.match(route, /exchangeCodeForSession/);
    assert.match(route, /resolveAuthConfirm/);
    assert.match(route, /confirmHashFallbackHtml/);
    assert.match(route, /request\.cookies\.getAll/);

    const reset = read("../app/auth/reset-password/page.tsx");
    assert.match(reset, /type === 'recovery' \|\| type === 'invite'/);
    assert.match(reset, /setSession/);
    assert.match(reset, /getSession/);

    const handoff = read("../app/auth/handoff/page.tsx");
    assert.match(handoff, /setSession/);
    assert.match(handoff, /access_token/);

    const recovery = read("../src/components/AuthRecoveryRedirect.tsx");
    assert.match(recovery, /type !== 'recovery' && type !== 'invite'/);
    assert.match(recovery, /\/auth\/reset-password/);

    const team = read("../app/api/admin/team/route.ts");
    assert.match(team, /redirectTo: getPlatformUrl\(INVITE_CONFIRM_PATH\)/);

    assert.equal(signupEmailRedirectTo("https://rifalo.do"), `https://rifalo.do${SIGNUP_CONFIRM_PATH}`);
    assert.equal(signupEmailRedirectTo("https://www.rifalo.do/"), `https://www.rifalo.do${SIGNUP_CONFIRM_PATH}`);
    assert.equal(INVITE_CONFIRM_PATH, "/auth/confirm?next=/auth/reset-password");
  });
});
