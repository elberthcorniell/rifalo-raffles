import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PLAN_LIMITS } from "../src/lib/constants.ts";
import {
  FREE_PLAN_NOTICE_HREF,
  FREE_PLAN_PENDING_RECEIPT_NOTICE_AT,
  FREE_PLAN_TICKET_NOTICE_RATIO,
  freePlanNoticeCopy,
  freePlanTicketNoticeAt,
  freePlanUpgradeNotice,
} from "../src/lib/free-plan-notice.ts";

const freeLimit = PLAN_LIMITS.free!;

describe("free plan upgrade notice thresholds", () => {
  it("uses 80% of the Gratis monthly cap, which is 200 of 250", () => {
    assert.equal(FREE_PLAN_TICKET_NOTICE_RATIO, 0.8);
    assert.equal(freeLimit, 250);
    assert.equal(freePlanTicketNoticeAt(freeLimit), 200);
    assert.equal(FREE_PLAN_PENDING_RECEIPT_NOTICE_AT, 10);
  });

  it("stays quiet under both thresholds and for every paid plan", () => {
    assert.equal(
      freePlanUpgradeNotice({
        plan: "free",
        ticketsUsed: 199,
        ticketLimit: freeLimit,
        pendingReceipts: 9,
      }),
      null
    );
    assert.equal(
      freePlanUpgradeNotice({
        plan: "plus",
        ticketsUsed: 40_000,
        ticketLimit: PLAN_LIMITS.plus,
        pendingReceipts: 40,
      }),
      null
    );
    assert.equal(
      freePlanUpgradeNotice({
        plan: "unlimited",
        ticketsUsed: 10_000,
        ticketLimit: null,
        pendingReceipts: 40,
      }),
      null
    );
  });

  it("notices ticket usage at 200, a receipt backlog at 10, or both", () => {
    assert.equal(
      freePlanUpgradeNotice({
        plan: "free",
        ticketsUsed: 200,
        ticketLimit: freeLimit,
        pendingReceipts: 0,
      })?.reason,
      "tickets"
    );
    assert.equal(
      freePlanUpgradeNotice({
        plan: "free",
        ticketsUsed: 0,
        ticketLimit: freeLimit,
        pendingReceipts: 10,
      })?.reason,
      "receipts"
    );
    assert.equal(
      freePlanUpgradeNotice({
        plan: "free",
        ticketsUsed: 200,
        ticketLimit: freeLimit,
        pendingReceipts: 10,
      })?.reason,
      "both"
    );
  });

  it("tells a free account they are about to stop selling, or already have", () => {
    const approaching = freePlanUpgradeNotice({
      plan: "free",
      ticketsUsed: 200,
      ticketLimit: freeLimit,
      pendingReceipts: 0,
    });
    assert.ok(approaching);
    const approachingCopy = freePlanNoticeCopy(approaching);
    assert.equal(approachingCopy.title, "Estás por dejar de vender");
    assert.equal(
      approachingCopy.body,
      "Llevas 200 de 250 boletos este mes. Al llegar al tope, dejas de vender. Mejora tu plan y sigues vendiendo."
    );
    assert.equal(approachingCopy.href, FREE_PLAN_NOTICE_HREF);
    assert.equal(approachingCopy.cta, "Ver planes");

    const stopped = freePlanUpgradeNotice({
      plan: "free",
      ticketsUsed: 250,
      ticketLimit: freeLimit,
      pendingReceipts: 0,
    });
    assert.ok(stopped);
    assert.equal(freePlanNoticeCopy(stopped).title, "Ya no puedes vender más");

    const backlog = freePlanUpgradeNotice({
      plan: "free",
      ticketsUsed: 12,
      ticketLimit: freeLimit,
      pendingReceipts: 10,
    });
    assert.ok(backlog);
    const backlogCopy = freePlanNoticeCopy(backlog);
    assert.equal(backlogCopy.title, "Muchos comprobantes por revisar");
    assert.match(backlogCopy.body, /10 comprobantes pendientes/);
    assert.match(backlogCopy.body, /Ilimitado/);
    assert.equal(backlogCopy.href, "/admin/billing");
  });
});
