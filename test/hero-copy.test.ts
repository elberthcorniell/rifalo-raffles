import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_HERO_COPY, heroCopyForUtms } from "../src/lib/hero-copy.ts";

const VARIANTS = {
  "1A": {
    title: "Influencer: tus DMs no son una caja registradora.",
    subtitle:
      "Pon un link en tu bio. Tus seguidores compran, suben el comprobante y reciben su número. Tú solo apruebas los pagos.",
  },
  "1C": {
    title: "Influencer: que nadie diga que tu rifa está arreglada.",
    subtitle:
      "Tú no escoges los números. El sistema los asigna al azar y cada seguidor los consulta cuando quiera con su WhatsApp.",
  },
  "1D": {
    title: "¿Buscando un dinero extra? Haz una rifa.",
    subtitle:
      "Crea tu rifa desde el celular, sin programador. Vende los boletos con tu propio link.",
  },
  "2A": {
    title: "Dueño de negocio: tu rifa con tu logo, no en un chat.",
    subtitle:
      "Tus clientes compran en una página con tu nombre y tus colores, y pagan por transferencia directo a la cuenta del negocio.",
  },
  "3A": {
    title: "Fundación: que todo el dinero de la rifa se vea claro.",
    subtitle:
      "La gente transfiere directo a la cuenta de la organización. Rifalo no recibe ese dinero. Ustedes ven los boletos vendidos, los pagos pendientes y los aprobados en un solo panel.",
  },
} as const;

const CAMPAIGNS = ["rifalo_manual_v3", "rifalo_motion_v1"] as const;

const MOTION_ALIASES = {
  "2A-M1": "2A",
  "2A-M2": "2A",
  "3A-M1": "3A",
} as const;

const COPY_4A = {
  title: "¿Tienes algo que vender pero está muy caro pa' venderlo de una vez? Rífalo.",
  subtitle: "Divide la venta en boletos y compártelos con tu gente.",
} as const;

const COPY_4A_IDS = ["4A-S1", "4A-M1"] as const;

const COPY_5A = {
  title: "Haz tu rifa y cobra a tu cuenta",
  subtitle:
    "Armas tu página con tu marca, tu gente te compra los boletos y te pagan por transferencia directo a tu cuenta. Tu primera rifa es gratis, sin tarjeta.",
} as const;

const COPY_5B = {
  title: "¿Tienes algo que vender pero está muy caro? Rífalo entre tu gente",
  subtitle:
    "No esperes a un solo comprador. Tu gente te compra los boletos en tu página y te pagan a tu cuenta.",
} as const;

describe("heroCopyForUtms", () => {
  it("returns the paired copy for rifalo_manual_v3 and rifalo_motion_v1", () => {
    for (const campaign of CAMPAIGNS) {
      for (const [content, copy] of Object.entries(VARIANTS)) {
        assert.deepEqual(heroCopyForUtms(campaign, content), copy);
      }
      for (const [content, parent] of Object.entries(MOTION_ALIASES)) {
        assert.deepEqual(heroCopyForUtms(campaign, content), VARIANTS[parent]);
      }
      for (const content of COPY_4A_IDS) {
        assert.deepEqual(heroCopyForUtms(campaign, content), COPY_4A);
      }
    }
  });

  it("trims both values before matching", () => {
    assert.deepEqual(heroCopyForUtms("  rifalo_manual_v3  ", " 1A "), VARIANTS["1A"]);
  });

  it("uses the first value when a param is repeated", () => {
    assert.deepEqual(
      heroCopyForUtms(["rifalo_manual_v3", "other"], ["2A", "1A"]),
      VARIANTS["2A"],
    );
  });

  it("returns 5A-S1 and 5B-S1 only for rifalo_manual_v4", () => {
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v4", "5A-S1"), COPY_5A);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v4", "5B-S1"), COPY_5B);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v3", "5A-S1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_motion_v1", "5A-S1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("other_campaign", "5A-S1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v4", "1A"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v4", "5a-s1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v4", undefined), DEFAULT_HERO_COPY);
  });

  it("ignores utm_content unless the campaign matches", () => {
    assert.deepEqual(heroCopyForUtms(undefined, "1A"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("other_campaign", "1A"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("", "1A"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms(undefined, "2A-M1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("other_campaign", "3A-M1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms(undefined, "1D"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms(undefined, "4A-S1"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("other_campaign", "4A-M1"), DEFAULT_HERO_COPY);
  });

  it("falls back when the pair is missing or unknown", () => {
    assert.deepEqual(heroCopyForUtms(undefined, undefined), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v3", undefined), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_motion_v1", undefined), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v3", "1B"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_motion_v1", "1B"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v3", "1a"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_manual_v3", "1d"), DEFAULT_HERO_COPY);
    assert.deepEqual(heroCopyForUtms("rifalo_motion_v1", "4a-s1"), DEFAULT_HERO_COPY);
  });
});
