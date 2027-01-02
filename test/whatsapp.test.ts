import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  formatWhatsappDisplay,
  normalizeWhatsappE164,
  orgWhatsappChatUrl,
  orgWhatsappDigits,
  orgWhatsappPrefill,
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

describe("orgWhatsappDigits", () => {
  it("strips formatting and prefixes 1 on 10-digit Dominican mobiles", () => {
    assert.equal(orgWhatsappDigits("809-555-0199"), "18095550199");
    assert.equal(orgWhatsappDigits("(829) 555 1234"), "18295551234");
    assert.equal(orgWhatsappDigits("8495550000"), "18495550000");
    assert.equal(orgWhatsappDigits("+1 809 555 0199"), "18095550199");
    assert.equal(orgWhatsappDigits("0018095550199"), "18095550199");
  });

  it("keeps other digit strings and rejects empty or short values", () => {
    assert.equal(orgWhatsappDigits("+52 55 1234 5678"), "525512345678");
    assert.equal(orgWhatsappDigits(""), null);
    assert.equal(orgWhatsappDigits("   "), null);
    assert.equal(orgWhatsappDigits(null), null);
    assert.equal(orgWhatsappDigits("hola"), null);
    assert.equal(orgWhatsappDigits("809555"), null);
  });
});

describe("orgWhatsappChatUrl", () => {
  it("hides the button when the organizer turned it off or there is no number", () => {
    assert.equal(
      orgWhatsappChatUrl({ phone: "8095550199", enabled: false }),
      null,
    );
    assert.equal(orgWhatsappChatUrl({ phone: "", enabled: true }), null);
    assert.equal(orgWhatsappChatUrl({ phone: null, enabled: true }), null);
    assert.equal(orgWhatsappChatUrl({ phone: "8095550199", enabled: null }), null);
  });

  it("opens wa.me with digits and a short Spanish prefill", () => {
    const home = new URL(orgWhatsappChatUrl({ phone: "809-555-0199", enabled: true })!);
    assert.equal(home.origin, "https://wa.me");
    assert.equal(home.pathname, "/18095550199");
    assert.equal(home.searchParams.get("text"), "Hola, quiero más información.");

    const raffle = new URL(
      orgWhatsappChatUrl({
        phone: "8095550199",
        enabled: true,
        raffleTitle: "iPhone 16",
      })!,
    );
    assert.equal(raffle.pathname, "/18095550199");
    assert.equal(
      raffle.searchParams.get("text"),
      "Hola, quiero información sobre la rifa iPhone 16.",
    );
    assert.equal(orgWhatsappPrefill("  "), "Hola, quiero más información.");
  });
});

describe("org whatsapp button migration", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20270101223000_org_whatsapp_button.sql", import.meta.url),
    "utf8",
  );

  it("adds an off-by-default flag and reuses organizations.phone", () => {
    assert.equal(sql.includes("whatsapp_button_enabled boolean NOT NULL DEFAULT false"), true);
    assert.equal(sql.includes("ADD COLUMN IF NOT EXISTS phone"), false);
    assert.equal(sql.includes("organizations.phone"), true);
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
