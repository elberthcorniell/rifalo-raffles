import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  LOW_VISITS_BUTTON,
  LOW_VISITS_PREHEADER,
  LOW_VISITS_SUBJECT,
  buildLowVisitsReminderEmail,
  lowVisitsBody,
} from "../src/lib/emails/low-visits-reminder-template.ts";
import {
  isLowVisitsReminderDue,
  lowVisitsIdempotencyKey,
  lowVisitsPublishedWindow,
  passesLowVisitsVisitorFilter,
  runLowVisitsReminders,
  selectLowVisitsRecipients,
  type LowVisitsCandidate,
} from "../src/lib/emails/low-visits-reminder.ts";
import type { OutboundEmail } from "../src/lib/emails/resend.ts";
import {
  PUBLISH_SHARE_BODY,
  PUBLISH_SHARE_BUTTON,
  PUBLISH_SHARE_TITLE,
  organizerGivenName,
  rafflePublicUrl,
  whatsappRaffleMessage,
  whatsappRaffleShareUrl,
} from "../src/lib/raffle-share.ts";

const NOW = new Date("2026-12-10T14:00:00.000Z");
const RAFFLE_ID = "8f3c2a1b-4d5e-4a6b-9c0d-1e2f3a4b5c6d";
const ORG_ID = "11111111-1111-4111-8111-111111111111";
const PAGE = "https://ana.rifalo.do/raffles/8f3c2a1b-4d5e-4a6b-9c0d-1e2f3a4b5c6d";
const TITLE = "Toyota Hilux";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function candidate(overrides: Partial<LowVisitsCandidate> = {}): LowVisitsCandidate {
  return {
    raffleId: RAFFLE_ID,
    orgId: ORG_ID,
    slug: "ana",
    title: TITLE,
    status: "active",
    publishedAt: hoursAgo(30),
    customDomain: null,
    visitors: 0,
    alreadySent: false,
    recipients: [{ email: "Ana@Example.com", firstName: "Ana", userId: "user-1" }],
    ...overrides,
  };
}

describe("publish share link", () => {
    const previousRoot = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    const restoreRoot = () => {
      if (previousRoot === undefined) delete process.env.NEXT_PUBLIC_ROOT_DOMAIN;
      else process.env.NEXT_PUBLIC_ROOT_DOMAIN = previousRoot;
    };

  it("uses the public raffle URL, custom domain first, and WhatsApp UTMs", () => {
    process.env.NEXT_PUBLIC_ROOT_DOMAIN = "rifalo.do";
    try {
      assert.equal(
        rafflePublicUrl({ slug: "ana", raffleId: RAFFLE_ID, customDomain: "https://www.Rifas.Ana.com/inicio" }),
        `https://rifas.ana.com/raffles/${RAFFLE_ID}`,
      );
      assert.equal(rafflePublicUrl({ slug: "ana", raffleId: RAFFLE_ID }), PAGE);

      const href = whatsappRaffleShareUrl({ prize: TITLE, raffleUrl: PAGE });
      const url = new URL(href);
      const text = url.searchParams.get("text") || "";
      assert.equal(url.origin, "https://wa.me");
      assert.equal(
        text,
        whatsappRaffleMessage(TITLE, `${PAGE}?utm_source=whatsapp&utm_medium=share`),
      );
      assert.equal(text.includes("utm_campaign"), false);
    } finally {
      restoreRoot();
    }
  });

  it("keeps the publish-step copy in both success screens", () => {
    const step = read("../src/components/onboarding/PublishShareStep.tsx");
    assert.match(step, /raffle_share_clicked/);
    assert.match(step, /channel: 'whatsapp'/);
    assert.match(step, /placement: 'publish_step'/);
    assert.match(step, /raffle_id: raffleId/);
    assert.match(step, /org_id: orgId/);
    assert.equal(PUBLISH_SHARE_TITLE, "Tu rifa ya está publicada. Ahora mándala.");
    assert.equal(
      PUBLISH_SHARE_BODY,
      "Las rifas que venden son las que la gente ve. Mándale el link uno a uno a 10 personas que te conocen.",
    );
    assert.equal(PUBLISH_SHARE_BUTTON, "Compartir por WhatsApp");
    assert.match(step, /PUBLISH_SHARE_TITLE/);
    assert.match(step, /PUBLISH_SHARE_BODY/);
    assert.match(step, /PUBLISH_SHARE_BUTTON/);

    for (const file of [
      "../src/components/onboarding/CreateRaffleWizard.tsx",
      "../src/components/onboarding/OnboardingWizard.tsx",
    ]) {
      const source = read(file);
      assert.match(source, /<PublishShareStep/);
      assert.equal(source.includes("¡Participa en"), false, file);
    }

    const setup = read("../app/api/platform/setup/route.ts");
    assert.match(setup, /orgId: org\.id/);
    assert.match(setup, /raffleUrl: getTenantUrl\(org\.slug, `\/raffles\/\$\{raffle\.id\}`\)/);
  });
});

describe("low-visits copy", () => {
  it("uses the first name when it exists and drops it when it does not", () => {
    assert.equal(organizerGivenName("Ana María"), "Ana");
    assert.equal(organizerGivenName(null, "ana@example.com"), null);
    assert.equal(organizerGivenName("A"), null);

    const named = lowVisitsBody("Ana", TITLE);
    const unnamed = lowVisitsBody(null, TITLE);
    assert.equal(
      named,
      "Hola Ana, tu rifa Toyota Hilux lleva un día publicada y casi nadie la ha visto. Nadie compra lo que no ve. Vamos a ponerla a correr: mándale el link hoy a 10 personas de tu WhatsApp, una por una.",
    );
    assert.equal(
      unnamed,
      "Hola, tu rifa Toyota Hilux lleva un día publicada y casi nadie la ha visto. Nadie compra lo que no ve. Vamos a ponerla a correr: mándale el link hoy a 10 personas de tu WhatsApp, una por una.",
    );
  });

  it("builds the reminder with the preheader and the WhatsApp button", () => {
    const email = buildLowVisitsReminderEmail({
      firstName: "Ana",
      raffleTitle: TITLE,
      raffleUrl: PAGE,
      unsubscribeUrl: "https://www.rifalo.do/baja?token=abc",
    });
    assert.equal(email.subject, LOW_VISITS_SUBJECT);
    assert.equal(email.subject, "Tu rifa todavía no tiene visitas. Vamos a ponerla a correr.");
    assert.match(email.html, /Nadie compra lo que no ve\. Esto lo arreglas hoy en 5 minutos\./);
    assert.equal(email.html.includes(LOW_VISITS_PREHEADER), true);
    assert.match(email.html, /Hola Ana, tu rifa Toyota Hilux lleva un día publicada/);
    assert.match(email.text, /Hola Ana, tu rifa Toyota Hilux lleva un día publicada/);
    assert.equal(email.text.startsWith(`${LOW_VISITS_SUBJECT}\n\nHola,`), false);
    assert.match(email.html, /Compartir mi rifa por WhatsApp/);
    assert.match(email.text, /Compartir mi rifa por WhatsApp: https:\/\/wa\.me\/\?text=/);
    const shared = new URL(email.text.match(/https:\/\/wa\.me\/\?text=\S+/)?.[0] || "").searchParams.get("text");
    assert.match(shared || "", /utm_source=whatsapp&utm_medium=share&utm_campaign=low_visits_24h/);
    assert.match(email.html, /Date de baja/);
    assert.match(email.text, /Date de baja: https:\/\/www\.rifalo\.do\/baja\?token=abc/);
    assert.equal(email.html.includes("<script"), false);
    assert.equal(LOW_VISITS_BUTTON, "Compartir mi rifa por WhatsApp");
  });
});

describe("low-visits selection", () => {
  it("keeps active raffles from 24h through 72h and skips test orgs", () => {
    assert.equal(isLowVisitsReminderDue(candidate({ publishedAt: hoursAgo(24) }), NOW), true);
    assert.equal(isLowVisitsReminderDue(candidate({ publishedAt: hoursAgo(72) }), NOW), true);
    assert.equal(isLowVisitsReminderDue(candidate({ publishedAt: hoursAgo(23.9) }), NOW), false);
    assert.equal(isLowVisitsReminderDue(candidate({ publishedAt: hoursAgo(72.1) }), NOW), false);
    assert.equal(isLowVisitsReminderDue(candidate({ status: "draft" }), NOW), false);
    assert.equal(isLowVisitsReminderDue(candidate({ alreadySent: true }), NOW), false);
    assert.equal(isLowVisitsReminderDue(candidate({ slug: "test" }), NOW), false);
    assert.equal(isLowVisitsReminderDue(candidate({ slug: "prueba-interna-test" }), NOW), false);

    const window = lowVisitsPublishedWindow(NOW);
    assert.equal(window.to, hoursAgo(24));
    assert.equal(window.from, hoursAgo(72));
  });

  it("emails fewer than 3 known visitors and skips a higher or unknown count", () => {
    assert.equal(passesLowVisitsVisitorFilter(null), false);
    assert.equal(passesLowVisitsVisitorFilter(Number.NaN), false);
    assert.equal(passesLowVisitsVisitorFilter(0), true);
    assert.equal(passesLowVisitsVisitorFilter(2), true);
    assert.equal(passesLowVisitsVisitorFilter(3), false);
    assert.equal(isLowVisitsReminderDue(candidate({ visitors: 0 }), NOW), true);
    assert.equal(isLowVisitsReminderDue(candidate({ visitors: 2 }), NOW), true);
    assert.equal(isLowVisitsReminderDue(candidate({ visitors: 3 }), NOW), false);
    assert.equal(isLowVisitsReminderDue(candidate({ visitors: null }), NOW), false);
  });

  it("prefers owners, skips unsubscribes, and does not invent a name from the org mail", () => {
    const owners = selectLowVisitsRecipients(
      [{ email: "Ana@Example.com", firstName: "Ana", userId: "user-1" }],
      [{ email: "otro@example.com", firstName: null }],
      new Set(["baja@example.com"]),
    );
    assert.deepEqual(owners, [{ email: "ana@example.com", firstName: "Ana", userId: "user-1" }]);

    const unsubscribed = selectLowVisitsRecipients(
      [{ email: "baja@example.com", firstName: "Ana" }],
      [{ email: "otro@example.com", firstName: "Otro" }],
      new Set(["baja@example.com"]),
    );
    assert.deepEqual(unsubscribed, []);

    const fallback = selectLowVisitsRecipients(
      [],
      [{ email: "Panel@Example.com", firstName: null }],
      new Set(),
    );
    assert.deepEqual(fallback, [{ email: "panel@example.com", firstName: null, userId: null }]);
  });
});

describe("low-visits send", () => {
  it("sends once for a low-visit raffle and does not email or claim the others", async () => {
    const sent: OutboundEmail[] = [];
    const claims: string[] = [];
    const captured: unknown[] = [];
    const warnings: string[] = [];
    const result = await runLowVisitsReminders({
      now: NOW,
      apiKey: "re_test",
      loadCandidates: async () => [
        candidate({ visitors: 0 }),
        candidate({ raffleId: "already", alreadySent: true }),
        candidate({
          raffleId: "enough",
          visitors: 3,
          recipients: [{ email: "busy@example.com", firstName: "Busy" }],
        }),
        candidate({
          raffleId: "unknown",
          visitors: null,
          recipients: [{ email: "unknown@example.com", firstName: "Unknown" }],
        }),
        candidate({ raffleId: "quiet", visitors: 1, recipients: [{ email: "quiet@example.com", firstName: null }] }),
      ],
      claim: async (raffleId) => {
        claims.push(raffleId);
        return raffleId !== "quiet";
      },
      release: async () => {
        throw new Error("should not release");
      },
      send: async (message) => {
        sent.push(message);
        return { ok: true };
      },
      capture: async (event) => {
        captured.push(event);
      },
      unsubscribeFor: () => ({ pageUrl: "https://www.rifalo.do/baja?token=abc" }),
      log: {
        warn: (message) => {
          warnings.push(message);
        },
        error: () => {},
      },
    });

    assert.equal(result.sent, 1);
    assert.equal(result.examined, 5);
    assert.equal(result.skippedUnknownVisitors, 1);
    assert.deepEqual(claims, [RAFFLE_ID, "quiet"]);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, "ana@example.com");
    assert.equal(sent.map((message) => message.to).includes("busy@example.com"), false);
    assert.equal(sent.map((message) => message.to).includes("unknown@example.com"), false);
    assert.equal(sent[0].subject, LOW_VISITS_SUBJECT);
    assert.equal(sent[0].idempotencyKey, lowVisitsIdempotencyKey(RAFFLE_ID, "ana@example.com"));
    const shared = new URL(sent[0].text.match(/https:\/\/wa\.me\/\?text=\S+/)?.[0] || "").searchParams.get("text");
    assert.match(shared || "", /utm_campaign=low_visits_24h/);
    assert.match(sent[0].text, /Hola Ana, tu rifa Toyota Hilux/);
    assert.deepEqual(captured, [
      { distinctId: "user-1", raffleId: RAFFLE_ID, orgId: ORG_ID, visitors: 0 },
    ]);
    assert.deepEqual(warnings, [
      "Low-visits reminder withheld 1 raffle(s) because visit counts are unavailable.",
    ]);
  });

  it("releases the claim when Resend rejects the mail", async () => {
    const released: string[] = [];
    const result = await runLowVisitsReminders({
      now: NOW,
      apiKey: "re_test",
      loadCandidates: async () => [candidate()],
      claim: async () => true,
      release: async (raffleId) => {
        released.push(raffleId);
      },
      send: async () => ({ ok: false }),
      log: { warn: () => {}, error: () => {} },
    });
    assert.equal(result.sent, 0);
    assert.deepEqual(released, [RAFFLE_ID]);
  });

  it("does not call Resend without an API key", async () => {
    let loaded = false;
    const result = await runLowVisitsReminders({
      apiKey: "  ",
      loadCandidates: async () => {
        loaded = true;
        return [candidate()];
      },
      claim: async () => true,
      release: async () => {},
      send: async () => ({ ok: true }),
      log: { warn: () => {}, error: () => {} },
    });
    assert.equal(result.skipped, "missing_api_key");
    assert.equal(result.sent, 0);
    assert.equal(loaded, false);
  });
});

describe("low-visits wiring", () => {
  it("chains the reminder on the existing daily cron, in its own try/catch", () => {
    const route = read("../app/api/cron/pending-review-reminders/route.ts");
    const activation = route.indexOf("runOrganizerActivation");
    const lowVisits = route.indexOf("runLowVisitsReminderCron");
    const lowCatch = route.indexOf("Low-visits reminder failed");
    assert.ok(activation > -1 && lowVisits > activation && lowCatch > lowVisits);
    assert.match(route, /lowVisits = await runLowVisitsReminderCron\(admin\)/);
    assert.equal(route.includes("resend.emails.send"), false);

    const run = read("../src/lib/emails/low-visits-reminder-run.ts");
    assert.match(run, /low_visits_reminder_sent_at/);
    assert.match(run, /\.eq\('status', 'active'\)/);
    assert.match(run, /created_at/);
    assert.match(run, /blog_email_unsubscribes/);
    assert.match(run, /BLOG_EMAIL_EXCLUDED_ORG_SLUGS/);
    assert.match(run, /visitors: null/);
    assert.match(run, /no Supabase page-view table/);
    assert.match(run, /does not qualify/);
    assert.match(run, /low_visits_reminder_sent/);
    assert.match(run, /if \(typeof event\.visitors === 'number'\) properties\.visitors = event\.visitors/);

    const sql = read("../supabase/migrations/20261210170000_low_visits_reminder_sent.sql");
    assert.match(sql, /ADD COLUMN IF NOT EXISTS low_visits_reminder_sent_at timestamptz/);
    assert.match(sql, /NEW\.low_visits_reminder_sent_at := OLD\.low_visits_reminder_sent_at/);
    assert.match(sql, /NEW\.verification_response_email_for := OLD\.verification_response_email_for/);
    assert.equal(sql.includes("DROP TABLE"), false);
  });
});
