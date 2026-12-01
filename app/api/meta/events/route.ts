import { NextResponse } from "next/server";
import { headers } from "next/headers";
import {
  cookieFromHeader,
  hostMatchesList,
  hostnameFromHeaderValue,
  isRifaloProductionHost,
  sanitizeClientIp,
  sanitizeEventSourceUrl,
  sanitizeEventSourceUrlForHosts,
  sanitizeFbc,
  sanitizeFbp,
  sanitizeMetaEventId,
  sanitizeUserAgent,
} from "@/lib/meta-host";
import { loadOwnerCapiTarget } from "@/lib/owner-meta-server";
import {
  BROWSER_FORWARDED_EVENTS,
  buildCompleteRegistrationEvent,
  type MetaCapiTarget,
  type MetaCommerceData,
  type MetaEventName,
} from "@/lib/meta-capi";
import {
  isMetaServerEnabled,
  scheduleMetaCapiEvent,
} from "@/lib/meta-server";

function skipped() {
  return NextResponse.json({ ok: true, skipped: true });
}

function contactField(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function parseCommerce(value: unknown): MetaCommerceData | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (data.content_type !== "product" || data.currency !== "DOP") return null;
  if (!Array.isArray(data.content_ids)) return null;
  const contentIds = data.content_ids
    .filter((id): id is string => typeof id === "string")
    .map((id) => id.trim())
    .filter((id) => id.length > 0 && id.length <= 64)
    .slice(0, 5);
  if (!contentIds.length) return null;
  const amount = typeof data.value === "number" ? data.value : Number(data.value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return null;

  const commerce: MetaCommerceData = {
    content_ids: contentIds,
    content_type: "product",
    value: Math.round(amount * 100) / 100,
    currency: "DOP",
  };
  if (data.num_items != null) {
    const items = Number(data.num_items);
    if (!Number.isInteger(items) || items < 1 || items > 100_000) return null;
    commerce.num_items = items;
  }
  return commerce;
}

export async function POST(request: Request) {
  const headerList = await headers();
  const requestHost = hostnameFromHeaderValue(
    headerList.get("x-forwarded-host") || headerList.get("host"),
  );
  const rifaloEnabled = isMetaServerEnabled(requestHost);
  let ownerTarget: MetaCapiTarget | null = null;
  try {
    ownerTarget = await loadOwnerCapiTarget(requestHost);
  } catch (error) {
    console.error(
      "Owner Meta CAPI lookup skipped:",
      error instanceof Error ? error.message : "unknown",
    );
  }
  if (!rifaloEnabled && !ownerTarget) return skipped();

  const fetchSite = headerList.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return skipped();

  const source = headerList.get("origin") || headerList.get("referer");
  if (!source) return skipped();
  let sourceHost = "";
  try {
    sourceHost = new URL(source).hostname;
  } catch {
    return skipped();
  }
  const sourceForRifalo = rifaloEnabled && isRifaloProductionHost(sourceHost);
  const sourceForOwner = Boolean(
    ownerTarget && hostMatchesList(sourceHost, ownerTarget.allowedHosts),
  );
  if (!sourceForRifalo && !sourceForOwner) return skipped();

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const payload = body as Record<string, unknown>;
  const eventName = payload.eventName;
  if (typeof eventName !== "string" || !BROWSER_FORWARDED_EVENTS.has(eventName as MetaEventName)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  if (eventName === "CompleteRegistration") {
    if (!sourceForRifalo) return skipped();
    const cookieHeader = headerList.get("cookie");
    const event = buildCompleteRegistrationEvent({
      eventId: typeof payload.eventId === "string" ? payload.eventId : "",
      eventSourceUrl: typeof payload.eventSourceUrl === "string" ? payload.eventSourceUrl : "",
      email: contactField(payload.email, 320),
      phone: contactField(payload.phone, 32),
      clientIp: sanitizeClientIp(
        headerList.get("x-forwarded-for") || headerList.get("x-real-ip"),
      ),
      userAgent: sanitizeUserAgent(headerList.get("user-agent")),
      fbp: sanitizeFbp(payload.fbp) || sanitizeFbp(cookieFromHeader(cookieHeader, "_fbp")),
      fbc: sanitizeFbc(payload.fbc) || sanitizeFbc(cookieFromHeader(cookieHeader, "_fbc")),
    });
    if (!event) return NextResponse.json({ ok: false }, { status: 400 });
    scheduleMetaCapiEvent(event);
    return NextResponse.json({ ok: true });
  }

  const eventId = sanitizeMetaEventId(payload.eventId);
  const rawSourceUrl = typeof payload.eventSourceUrl === "string" ? payload.eventSourceUrl : "";
  const eventSourceUrl =
    (sourceForRifalo ? sanitizeEventSourceUrl(rawSourceUrl) : null) ||
    (ownerTarget ? sanitizeEventSourceUrlForHosts(rawSourceUrl, ownerTarget.allowedHosts) : null);
  const customData = parseCommerce(payload.customData);
  if (!eventId || !eventSourceUrl || !customData) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const capiEvent = {
    eventName: eventName as MetaEventName,
    eventId,
    eventSourceUrl,
    clientIpAddress: sanitizeClientIp(
      headerList.get("x-forwarded-for") || headerList.get("x-real-ip"),
    ),
    clientUserAgent: sanitizeUserAgent(headerList.get("user-agent")),
    fbp: sanitizeFbp(payload.fbp),
    fbc: sanitizeFbc(payload.fbc),
    customData,
  };
  if (sourceForRifalo) scheduleMetaCapiEvent(capiEvent);
  if (
    sourceForOwner &&
    ownerTarget &&
    (eventName === "ViewContent" || eventName === "InitiateCheckout")
  ) {
    scheduleMetaCapiEvent(capiEvent, ownerTarget);
  }

  return NextResponse.json({ ok: true });
}
