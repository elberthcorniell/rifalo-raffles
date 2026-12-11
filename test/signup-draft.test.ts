import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fileFromStored,
  isSignupDraft,
  memoryDraftStore,
  signupSetupForm,
  type SignupDraft,
} from "../src/lib/signup-draft.ts";

function draft(overrides: Partial<SignupDraft> = {}): SignupDraft {
  return {
    version: 1,
    awaitingConfirm: true,
    raffleTitle: "Toyota Hilux",
    raffleDescription: "Premio",
    ticketPrice: "100",
    rangeEnd: "50",
    endDate: "",
    orgName: "Mi Rifa",
    slug: "mi-rifa",
    slugTouched: true,
    primaryColor: "#111111",
    secondaryColor: "#FFD000",
    theme: "light",
    bank: "Otro",
    customBank: "Banco Local",
    accountNumber: "123",
    accountType: "Ahorros",
    holderName: "Ana",
    email: "ana@example.com",
    logo: null,
    logoName: "",
    raffleImage: null,
    raffleImageName: "",
    ...overrides,
  };
}

describe("signup draft", () => {
  it("keeps the raffle fields and both images, and never the password", async () => {
    const logoBytes = new Uint8Array([1, 2, 3, 4]);
    const prizeBytes = new Uint8Array([9, 8, 7]);
    const store = memoryDraftStore();
    const saved = draft({
      logo: new Blob([logoBytes], { type: "image/png" }),
      logoName: "logo.png",
      raffleImage: new Blob([prizeBytes], { type: "image/jpeg" }),
      raffleImageName: "premio.jpg",
    });

    await store.save(saved);
    const loaded = await store.load();
    assert.ok(loaded);
    assert.equal(isSignupDraft(loaded), true);
    assert.equal(loaded.raffleTitle, "Toyota Hilux");
    assert.equal(loaded.email, "ana@example.com");
    assert.equal(loaded.awaitingConfirm, true);
    assert.equal(loaded.logo?.size, logoBytes.byteLength);
    assert.equal(loaded.raffleImage?.size, prizeBytes.byteLength);
    assert.equal(Object.hasOwn(loaded, "password"), false);

    const form = signupSetupForm(loaded);
    const logo = form.get("logo");
    const prize = form.get("raffleImage");
    assert.ok(logo instanceof File);
    assert.ok(prize instanceof File);
    assert.equal(logo.name, "logo.png");
    assert.equal(logo.size, 4);
    assert.equal(logo.type, "image/png");
    assert.equal(prize.name, "premio.jpg");
    assert.equal(prize.size, 3);
    assert.equal(form.get("raffleTitle"), "Toyota Hilux");
    assert.equal(form.get("bankName"), "Banco Local");
    assert.equal(form.get("slug"), "mi-rifa");
    assert.equal(form.get("password"), null);

    await store.clear();
    assert.equal(await store.load(), null);
  });

  it("rejects a stored value that is not a draft", () => {
    assert.equal(isSignupDraft(null), false);
    assert.equal(isSignupDraft({ version: 1, raffleTitle: "x" }), false);
    assert.equal(fileFromStored(null, "logo.png"), null);
    assert.equal(fileFromStored(new Blob([]), "logo.png"), null);
  });
});