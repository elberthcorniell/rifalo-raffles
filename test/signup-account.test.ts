import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifySignUp,
  clearPendingWelcome,
  hasPendingWelcome,
  markPendingWelcome,
} from "../src/lib/signup-account.ts";

const USER_ID = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

describe("signup wizard account step", () => {
  it("waits for email confirmation when signUp returns no session", () => {
    const created = classifySignUp({
      user: { id: USER_ID, identities: [{ provider: "email" }] },
      hasSession: false,
    });
    assert.deepEqual(created, { kind: "confirm-email", report: true });

    const hidden = classifySignUp({
      user: { id: USER_ID, identities: [] },
      hasSession: false,
    });
    assert.deepEqual(hidden, { kind: "confirm-email", report: false });

    assert.deepEqual(classifySignUp({ user: null, hasSession: false }), { kind: "error" });
  });

  it("continues when confirmations are off and a session comes back", () => {
    assert.deepEqual(
      classifySignUp({
        user: { id: USER_ID, identities: [{ provider: "email" }] },
        hasSession: true,
      }),
      { kind: "session", report: true },
    );
  });

  it("does not treat an existing account as a new signup", () => {
    assert.deepEqual(
      classifySignUp({
        errorMessage: "User already registered",
        user: { id: USER_ID, identities: [{ provider: "email" }] },
        hasSession: false,
      }),
      { kind: "sign-in" },
    );
    assert.deepEqual(
      classifySignUp({ errorMessage: "Password should be at least 6 characters" }),
      { kind: "error" },
    );
  });

  it("remembers a pending welcome only for that new user", () => {
    const storage = memoryStorage();
    assert.equal(hasPendingWelcome(storage, USER_ID), false);
    markPendingWelcome(storage, USER_ID);
    assert.equal(hasPendingWelcome(storage, USER_ID), true);
    assert.equal(hasPendingWelcome(storage, "someone-else"), false);
    clearPendingWelcome(storage);
    assert.equal(hasPendingWelcome(storage, USER_ID), false);
    assert.doesNotThrow(() => markPendingWelcome(null, USER_ID));
    assert.equal(hasPendingWelcome(null, USER_ID), false);
  });
});
