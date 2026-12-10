import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_MISMATCH_MESSAGE,
  PASSWORD_TOO_SHORT_MESSAGE,
  PASSWORD_UPDATED_MESSAGE,
  RESET_SENT_MESSAGE,
  cooldownSecondsLeft,
  isPasswordResetNotice,
  isPlausibleEmail,
  newPasswordError,
  passwordLoginHref,
  passwordLoginPath,
  passwordResetRedirectUrl,
  readRecoveryLink,
  recoveryRedirectTarget,
  remainingDelay,
} from "../src/lib/password-reset.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("password rules", () => {
  it("matches signup: at least 6 characters, and the confirm field must match", () => {
    assert.equal(PASSWORD_MIN_LENGTH, 6);
    assert.equal(newPasswordError("short", "short"), PASSWORD_TOO_SHORT_MESSAGE);
    assert.equal(newPasswordError("secret1", "secret2"), PASSWORD_MISMATCH_MESSAGE);
    assert.equal(newPasswordError("secret1", "secret1"), null);
  });
});

describe("forgot-password response", () => {
  it("uses one neutral message and a uniform timing floor", () => {
    assert.match(RESET_SENT_MESSAGE, /Si existe una cuenta/);
    assert.match(RESET_SENT_MESSAGE, /bandeja y spam/);
    assert.equal(remainingDelay(0), 600);
    assert.equal(remainingDelay(600), 0);
    assert.equal(remainingDelay(900), 0);
    assert.equal(remainingDelay(-1), 600);
  });

  it("throttles resend from a stored deadline", () => {
    const now = 1_000_000;
    assert.equal(cooldownSecondsLeft(now + 1500, now), 2);
    assert.equal(cooldownSecondsLeft(now, now), 0);
    assert.equal(cooldownSecondsLeft(Number.NaN, now), 0);
  });

  it("keeps the reset redirect on the same origin", () => {
    assert.equal(
      passwordResetRedirectUrl("https://www.rifalo.do/"),
      "https://www.rifalo.do/auth/reset-password",
    );
    assert.equal(
      passwordResetRedirectUrl("https://ana.rifalo.do"),
      "https://ana.rifalo.do/auth/reset-password",
    );
  });
});

describe("recovery link", () => {
  it("reads a PKCE code, a token hash, or an implicit recovery session", () => {
    assert.deepEqual(readRecoveryLink("?code=abc", ""), { kind: "code", code: "abc" });
    assert.deepEqual(readRecoveryLink("?token_hash=hash&type=recovery", ""), {
      kind: "token_hash",
      tokenHash: "hash",
      type: "recovery",
    });
    assert.deepEqual(
      readRecoveryLink("", "#access_token=a&refresh_token=r&type=invite"),
      { kind: "session", accessToken: "a", refreshToken: "r", type: "invite" },
    );
    assert.equal(readRecoveryLink("?token_hash=hash&type=magiclink", "").kind, "invalid");
    assert.equal(readRecoveryLink("?error_code=otp_expired", "").kind, "invalid");
    assert.equal(readRecoveryLink("", "").kind, "invalid");
  });

  it("forwards root landings to the reset page and leaves other codes alone", () => {
    assert.equal(
      recoveryRedirectTarget("/", "?code=abc", ""),
      "/auth/reset-password?code=abc",
    );
    assert.equal(recoveryRedirectTarget("/login", "?code=abc", ""), null);
    assert.equal(recoveryRedirectTarget("/auth/reset-password", "?code=abc", ""), null);
    assert.equal(
      recoveryRedirectTarget("/explore", "?token_hash=hash&type=recovery", ""),
      "/auth/reset-password?token_hash=hash&type=recovery",
    );
    assert.equal(
      recoveryRedirectTarget("/", "", "#access_token=a&refresh_token=r&type=recovery"),
      "/auth/reset-password#access_token=a&refresh_token=r&type=recovery",
    );
  });
});

describe("login after reset", () => {
  const root = "rifalo.do";

  it("sends the platform home to /login and a tenant host to the org panel", () => {
    assert.equal(passwordLoginPath("www.rifalo.do", root), "/login");
    assert.equal(passwordLoginPath("rifalo.do", root), "/login");
    assert.equal(passwordLoginPath("localhost:3000", "localhost:3000"), "/login");
    assert.equal(passwordLoginPath("ana.rifalo.do", root), "/admin/login");
    assert.equal(passwordLoginPath("tienda.example.com", root), "/admin/login");
    assert.equal(passwordLoginHref("www.rifalo.do", root), "/login?reset=1");
    assert.equal(isPasswordResetNotice("1"), true);
    assert.equal(isPasswordResetNotice("0"), false);
    assert.equal(PASSWORD_UPDATED_MESSAGE.includes("actualizada"), true);
  });

  it("accepts a normal email and rejects a blank one", () => {
    assert.equal(isPlausibleEmail("  Ana@Rifalo.do "), true);
    assert.equal(isPlausibleEmail("no-es-correo"), false);
    assert.equal(isPlausibleEmail(""), false);
  });
});

describe("auth screens", () => {
  const forgot = read("../app/auth/forgot-password/page.tsx");
  const reset = read("../app/auth/reset-password/page.tsx");
  const platformLogin = read("../app/platform/login/page.tsx");
  const adminLogin = read("../app/admin/login/page.tsx");

  it("asks Supabase to email a reset link and always shows the same message", () => {
    assert.match(forgot, /resetPasswordForEmail/);
    assert.match(forgot, /redirectTo: passwordResetRedirectUrl/);
    assert.match(forgot, /RESET_SENT_MESSAGE/);
    assert.equal(forgot.includes("user not found"), false);
    assert.equal(forgot.includes("no existe una cuenta"), false);
    assert.match(platformLogin, /FORGOT_PASSWORD_PATH/);
    assert.match(adminLogin, /FORGOT_PASSWORD_PATH/);
    assert.match(adminLogin, /¿Olvidaste tu contraseña\?/);
    assert.match(platformLogin, /¿Olvidaste tu contraseña\?/);
    assert.match(platformLogin, /PASSWORD_UPDATED_MESSAGE/);
    assert.match(adminLogin, /isPasswordResetNotice/);
  });

  it("handles the recovery code, token hash, and hash session, then returns to login", () => {
    assert.match(reset, /exchange|PASSWORD_RECOVERY|onAuthStateChange/);
    assert.match(reset, /verifyOtp/);
    assert.match(reset, /setSession/);
    assert.match(reset, /updateUser\(\{ password \}\)/);
    assert.match(reset, /newPasswordError/);
    assert.match(reset, /RESET_LINK_INVALID_MESSAGE/);
    assert.match(reset, /Pedir un enlace nuevo/);
    assert.match(reset, /passwordLoginHref/);
    assert.match(reset, /signOut/);
  });
});
