import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  formatWhatsappDisplay,
  normalizeWhatsappE164,
  WHATSAPP_PROMPT_DISMISS_MS,
  whatsappPromptDismissed,
  whatsappWaMeUrl,
} from "../src/lib/whatsapp.ts";

describe("normalizeWhatsappE164", () => {
  it("normalizes Dominican mobiles to +1 E.164", () => {
    assert.equal(normalizeWhatsappE164("8095551234"), "+18095551234");
    assert.equal(normalizeWhatsappE164("8295551234"), "+18295551234");
    assert.equal(normalizeWhatsappE164("8495551234"), "+18495551234");
    assert.equal(normalizeWhatsappE164("+1 809 555 1234"), "+18095551234");
    assert.equal(normalizeWhatsappE164("1 (829) 555-0199"), "+18295550199");
    assert.equal(normalizeWhatsappE164("0018095551234"), "+18095551234");
    assert.equal(normalizeWhatsappE164("+18095551234"), "+18095551234");
  });

  it("keeps other countries when the caller included a country code", () => {
    assert.equal(normalizeWhatsappE164("+52 55 1234 5678"), "+525512345678");
    assert.equal(normalizeWhatsappE164("+1 212 555 1234"), "+12125551234");
    assert.equal(normalizeWhatsappE164("00525512345678"), "+525512345678");
  });

  it("rejects numbers that are not a real WhatsApp", () => {
    assert.equal(normalizeWhatsappE164(""), null);
    assert.equal(normalizeWhatsappE164("   "), null);
    assert.equal(normalizeWhatsappE164(null), null);
    assert.equal(normalizeWhatsappE164("hola"), null);
    assert.equal(normalizeWhatsappE164("809555"), null);
    assert.equal(normalizeWhatsappE164("809555123"), null);
    assert.equal(normalizeWhatsappE164("2125551234"), null);
    assert.equal(normalizeWhatsappE164("+1 809 555"), null);
    assert.equal(normalizeWhatsappE164("+123"), null);
  });

  it("formats a Dominican number and builds a wa.me link without a plus", () => {
    assert.equal(formatWhatsappDisplay("+18095551234"), "+1 809 555 1234");
    assert.equal(whatsappWaMeUrl("+18095551234"), "https://wa.me/18095551234");
  });
});

describe("profile_whatsapp migration", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261204180000_profile_owner_whatsapp.sql", import.meta.url),
    "utf8",
  );

  it("keeps the number off the public org phone and off profiles", () => {
    assert.equal(sql.includes("CREATE TABLE public.profile_whatsapp"), true);
    assert.equal(sql.includes("ALTER TABLE public.organizations"), false);
    assert.equal(sql.includes("ALTER TABLE public.profiles"), false);
    assert.equal(sql.includes("REVOKE ALL ON public.profile_whatsapp FROM authenticated"), true);
  });
});

describe("whatsappPromptDismissed", () => {
  const now = Date.parse("2026-12-04T12:00:00.000Z");

  it("hides the prompt for seven days after dismissal", () => {
    assert.equal(whatsappPromptDismissed(null, now), false);
    assert.equal(whatsappPromptDismissed(now - 1000, now), true);
    assert.equal(whatsappPromptDismissed(now - WHATSAPP_PROMPT_DISMISS_MS + 1, now), true);
    assert.equal(whatsappPromptDismissed(now - WHATSAPP_PROMPT_DISMISS_MS, now), false);
    assert.equal(whatsappPromptDismissed(Number.NaN, now), false);
  });
});
