import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  clearSignupDraft,
  draftHasRaffleProgress,
  parseSignupDraft,
  readSignupDraft,
  writeSignupDraft,
  type DraftStorage,
  type SignupDraft,
} from "../src/lib/signup-draft.ts";
import { resolveSignupBoot, resumeStepAfterAccount } from "../src/lib/signup-start.ts";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function memoryStorage(): DraftStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

const filledDraft: SignupDraft = {
  raffleTitle: "Toyota Hilux 2024",
  raffleDescription: "Camioneta",
  ticketPrice: "250",
  rangeEnd: "200",
  endDate: "2026-12-31T20:00",
  orgName: "Rifas del Este",
  slug: "rifas-del-este",
  slugTouched: true,
  primaryColor: "#112233",
  secondaryColor: "#445566",
  theme: "dark",
  bank: "Banreservas",
  customBank: "",
  accountNumber: "1234567890",
  accountType: "Ahorros",
  holderName: "Ana Pérez",
  email: "ana@example.com",
  whatsapp: "8095551234",
  resumeStep: 5,
};

describe("signup starting step", () => {
  it("starts logged-out visitors, including an invalid leftover session, on Cuenta", () => {
    assert.equal(
      resolveSignupBoot({
        validUser: false,
        completedOrg: false,
        trial: null,
        sessionId: null,
      }),
      "account",
    );
    assert.equal(
      resolveSignupBoot({
        validUser: false,
        completedOrg: true,
        trial: "success",
        sessionId: "cs_test",
      }),
      "account",
    );
  });

  it("lets a verified session skip Cuenta and still honors the trial return URLs", () => {
    assert.equal(
      resolveSignupBoot({
        validUser: true,
        completedOrg: false,
        trial: null,
        sessionId: null,
      }),
      "raffle",
    );
    assert.equal(
      resolveSignupBoot({
        validUser: true,
        completedOrg: true,
        trial: null,
        sessionId: null,
      }),
      "admin",
    );
    assert.equal(
      resolveSignupBoot({
        validUser: true,
        completedOrg: false,
        trial: "success",
        sessionId: "cs_test_123",
      }),
      "trial-success",
    );
    assert.equal(
      resolveSignupBoot({
        validUser: true,
        completedOrg: false,
        trial: "cancel",
        sessionId: null,
      }),
      "trial-cancel",
    );
  });

  it("resumes the raffle step reached before the account was created", () => {
    assert.equal(resumeStepAfterAccount(5), 5);
    assert.equal(resumeStepAfterAccount(2), 2);
    assert.equal(resumeStepAfterAccount(1), 2);
    assert.equal(resumeStepAfterAccount(6), 2);
    assert.equal(resumeStepAfterAccount(null), 2);
  });
});

describe("signup raffle draft", () => {
  it("keeps raffle, brand, and payout fields across account creation and drops secrets", () => {
    const storage = memoryStorage();
    writeSignupDraft(filledDraft, storage);
    const restored = readSignupDraft(storage);
    assert.deepEqual(restored, filledDraft);
    assert.equal(draftHasRaffleProgress(restored), true);
    const raw = storage.getItem("rifalo-signup-draft") || "";
    assert.equal(raw.includes("password"), false);
    assert.equal(raw.includes("Toyota Hilux 2024"), true);
    assert.equal(raw.includes("1234567890"), true);

    const withPassword = parseSignupDraft(
      JSON.stringify({ ...filledDraft, password: "secret", confirmPassword: "secret" }),
    );
    assert.ok(withPassword);
    assert.equal("password" in withPassword, false);
    assert.equal(withPassword.raffleTitle, "Toyota Hilux 2024");
    assert.equal(withPassword.accountNumber, "1234567890");

    clearSignupDraft(storage);
    assert.equal(readSignupDraft(storage), null);
  });

  it("treats a blank wizard as no raffle progress", () => {
    assert.equal(draftHasRaffleProgress(null), false);
    assert.equal(
      draftHasRaffleProgress({
        ...filledDraft,
        raffleTitle: "",
        raffleDescription: "",
        orgName: "",
        bank: "",
        accountNumber: "",
        resumeStep: 2,
      }),
      false,
    );
  });
});

describe("signup wizard wiring", () => {
  it("validates the user before skipping Cuenta and restores the raffle after the account step", () => {
    const wizard = read("../src/components/onboarding/CreateRaffleWizard.tsx");
    const boot = wizard.slice(wizard.indexOf("useEffect(() => {"), wizard.indexOf("draftReady.current = true"));
    assert.match(boot, /auth\.getUser\(\)/);
    assert.equal(boot.includes("if (!current) return"), false);
    assert.match(boot, /setStep\(1\)/);
    assert.match(boot, /resolveSignupBoot/);
    assert.match(wizard, /reportSignupCompleted\(\{ userId: signData\.user\.id, email \}\)/);
    assert.match(wizard, /resumeStepAfterAccount/);
    assert.match(wizard, /writeSignupDraft/);
    assert.match(wizard, /readSignupDraft/);
    assert.match(wizard, /reportTrialFunnel\('signup_page_view'\)/);
    assert.match(wizard, /reportTrialFunnel\('wizard_step_completed', \{ wizardStep: 1, result: 'ok' \}\)/);
    assert.match(wizard, /reportTrialFunnel\('publish_clicked'\)/);
    assert.match(wizard, /reportTrialFunnel\('stripe_returned'/);
    const publish = wizard.slice(wizard.indexOf("const publish"), wizard.indexOf("const handleLogo"));
    assert.match(publish, /auth\.getUser\(\)/);
    assert.match(publish, /setStep\(1\)/);
    assert.match(publish, /Debes crear tu cuenta para publicar la rifa/);
    assert.equal(publish.includes(".signUp("), false);
  });
});
