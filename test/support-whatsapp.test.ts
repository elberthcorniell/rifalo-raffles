import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RIFALO_SUPPORT_WHATSAPP, rifaloSupportWhatsappUrl } from "../src/config/support.ts";

describe("Rifalo support WhatsApp", () => {
  it("builds a wa.me link with the support number and a short prefilled message", () => {
    assert.equal(RIFALO_SUPPORT_WHATSAPP, "19175636346");

    const url = new URL(rifaloSupportWhatsappUrl());
    assert.equal(url.origin, "https://wa.me");
    assert.equal(url.pathname, `/${RIFALO_SUPPORT_WHATSAPP}`);
    assert.equal(url.searchParams.get("text"), "Hola, necesito ayuda con mi rifa en Rifalo");
  });
});
