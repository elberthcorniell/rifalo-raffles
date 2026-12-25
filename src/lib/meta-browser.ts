import {
  buildFbc,
  isRifaloProductionHost,
  sanitizeEventSourceUrl,
  sanitizeFbc,
  sanitizeFbp,
  sanitizeMetaEventId,
  ticketVoucherEventId,
} from "@/lib/meta-host";

export type MetaBrowserCommerce = {
  content_ids: string[];
  content_name?: string;
  content_type: "product";
  value: number;
  currency: "DOP" | "USD";
  num_items?: number;
  order_id?: string;
};

const TICKET_VOUCHER_EVENT_NAME = "TicketVoucherSubmitted";
const firedPlanPurchases = new Set<string>();

export function resetPlanPurchaseClaimsForTests() {
  firedPlanPurchases.clear();
}

type OnceStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function claimOnce(eventId: string, storage: OnceStorage, memory: Set<string>): boolean {
  if (!sanitizeMetaEventId(eventId) || memory.has(eventId)) return false;
  const key = `rifalo_plan_purchase_${eventId}`;
  if (storage.getItem(key) === "1") return false;
  memory.add(eventId);
  storage.setItem(key, "1");
  return true;
}

const FBC_STORAGE_KEY = "rifalo_meta_fbc";
const initializedPixels = new Set<string>();
let activeRifaloPixelId: string | null = null;
let ownerPixelId: string | null = null;

type FbqStub = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  loaded: boolean;
  version: string;
  push: FbqStub;
};

declare global {
  interface Window {
    fbq?: FbqStub;
    _fbq?: FbqStub;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function rememberFbclid(now = Date.now()): string | null {
  if (typeof window === "undefined") return null;
  const existingCookie = sanitizeFbc(readCookie("_fbc"));
  if (existingCookie) return existingCookie;

  let stored: { fbclid?: string; fbc?: string } | null = null;
  try {
    const raw = window.localStorage.getItem(FBC_STORAGE_KEY);
    stored = raw ? (JSON.parse(raw) as { fbclid?: string; fbc?: string }) : null;
  } catch {
    stored = null;
  }

  const fbclid = new URLSearchParams(window.location.search).get("fbclid");
  if (fbclid) {
    if (stored?.fbclid === fbclid && sanitizeFbc(stored.fbc)) return sanitizeFbc(stored.fbc);
    const fbc = buildFbc(fbclid, now);
    if (!fbc) return sanitizeFbc(stored?.fbc);
    try {
      window.localStorage.setItem(FBC_STORAGE_KEY, JSON.stringify({ fbclid, fbc }));
    } catch {
      // Storage can be blocked. The in-memory value is still sent with this event.
    }
    return fbc;
  }

  return sanitizeFbc(stored?.fbc);
}

export function readMetaBrowserIds(): { fbp: string | null; fbc: string | null } {
  return {
    fbp: sanitizeFbp(readCookie("_fbp")),
    fbc: rememberFbclid(),
  };
}

export function isMetaBrowserEnabled(): boolean {
  return typeof window !== "undefined" && isRifaloProductionHost(window.location.hostname);
}

function ensureFbq(): boolean {
  if (typeof window === "undefined") return false;
  if (!window.fbq) {
    const fbq = function fbqStub(...args: unknown[]) {
      if (fbq.callMethod) {
        fbq.callMethod(...args);
        return;
      }
      fbq.queue.push(args);
    } as FbqStub;
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.push = fbq;
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(script);
  }
  return typeof window.fbq === "function";
}

function initPixel(pixelId: string) {
  if (!ensureFbq() || !window.fbq) return;
  if (initializedPixels.has(pixelId)) return;
  window.fbq("init", pixelId);
  initializedPixels.add(pixelId);
}

export function initMetaPixel(pixelId: string) {
  if (!isMetaBrowserEnabled() || !/^\d{5,20}$/.test(pixelId)) return;
  activeRifaloPixelId = pixelId;
  initPixel(pixelId);
}

/** Owner pixel. Does not require a rifalo.do host, and does not send PageView. */
export function registerOwnerPixel(pixelId: string) {
  if (typeof window === "undefined" || !/^\d{5,20}$/.test(pixelId)) return;
  ownerPixelId = pixelId;
  initPixel(pixelId);
}

/**
 * Rifalo PageView. When another pixel is also on the page, send it only to
 * Rifalo so fbq('track') does not fan out.
 */
export function trackRifaloPageView(pixelId: string) {
  if (!isMetaBrowserEnabled() || typeof window.fbq !== "function") return;
  if (!/^\d{5,20}$/.test(pixelId)) return;
  if (ownerPixelId && ownerPixelId !== pixelId) {
    window.fbq("trackSingle", pixelId, "PageView");
    return;
  }
  window.fbq("track", "PageView");
}

function isolateOwnerPixel(): boolean {
  return Boolean(ownerPixelId && activeRifaloPixelId && ownerPixelId !== activeRifaloPixelId);
}

export function trackMetaPixel(
  eventName: string,
  customData: MetaBrowserCommerce,
  eventId: string,
) {
  if (!isMetaBrowserEnabled() || typeof window.fbq !== "function") return;
  if (isolateOwnerPixel()) {
    window.fbq("trackSingle", activeRifaloPixelId, eventName, customData, { eventID: eventId });
    return;
  }
  window.fbq("track", eventName, customData, { eventID: eventId });
}

function trackMetaCustomPixel(
  eventName: string,
  customData: MetaBrowserCommerce,
  eventId: string,
) {
  if (!isMetaBrowserEnabled() || typeof window.fbq !== "function") return;
  if (isolateOwnerPixel()) {
    window.fbq("trackSingleCustom", activeRifaloPixelId, eventName, customData, { eventID: eventId });
    return;
  }
  window.fbq("trackCustom", eventName, customData, { eventID: eventId });
}

function trackOwnerSingle(
  eventName: string,
  customData: MetaBrowserCommerce,
  eventId: string,
) {
  if (!ownerPixelId || typeof window.fbq !== "function") return;
  window.fbq("trackSingle", ownerPixelId, eventName, customData, { eventID: eventId });
}

function commercePayload(input: {
  contentIds: string[];
  value: number;
  numItems?: number;
  orderId?: string;
}): MetaBrowserCommerce | null {
  const contentIds = input.contentIds.filter((id) => typeof id === "string" && id.length > 0);
  if (!contentIds.length || !Number.isFinite(input.value) || input.value < 0) return null;
  const payload: MetaBrowserCommerce = {
    content_ids: contentIds,
    content_type: "product",
    value: Math.round(input.value * 100) / 100,
    currency: "DOP",
  };
  if (input.numItems != null && Number.isInteger(input.numItems) && input.numItems > 0) {
    payload.num_items = input.numItems;
  }
  if (input.orderId) payload.order_id = input.orderId;
  return payload;
}

function browserEventSourceUrl(): string | null {
  if (typeof window === "undefined") return null;
  const rifaloUrl = sanitizeEventSourceUrl(window.location.href);
  if (rifaloUrl) return rifaloUrl;
  if (!ownerPixelId) return null;
  try {
    const url = new URL(window.location.href);
    if (url.protocol !== "https:") return null;
    url.hash = "";
    const href = url.toString();
    if (href.length > 2000) return null;
    return href;
  } catch {
    return null;
  }
}

function sendBrowserCapi(
  eventName: "ViewContent" | "InitiateCheckout",
  eventId: string,
  customData: MetaBrowserCommerce,
) {
  const eventSourceUrl = browserEventSourceUrl();
  if (!eventSourceUrl) return;
  const ids = readMetaBrowserIds();
  void fetch("/api/meta/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({
      eventName,
      eventId,
      eventSourceUrl,
      fbp: ids.fbp,
      fbc: ids.fbc,
      customData,
    }),
  }).catch(() => {
    // A tracking failure must not affect the page.
  });
}

function trackBrowserAndServer(
  eventName: "ViewContent" | "InitiateCheckout",
  input: { contentIds: string[]; value: number; numItems?: number },
) {
  const customData = commercePayload(input);
  if (!customData || typeof crypto === "undefined" || !crypto.randomUUID) return;
  const rifalo = isMetaBrowserEnabled();
  const owner = ownerPixelId;
  if (!rifalo && !owner) return;
  const eventId = crypto.randomUUID();
  if (rifalo) trackMetaPixel(eventName, customData, eventId);
  if (owner && owner !== activeRifaloPixelId) trackOwnerSingle(eventName, customData, eventId);
  sendBrowserCapi(eventName, eventId, customData);
}

export function trackMetaViewContent(input: { contentIds: string[]; value: number }) {
  trackBrowserAndServer("ViewContent", input);
}

export function trackMetaInitiateCheckout(input: {
  contentIds: string[];
  value: number;
  numItems?: number;
}) {
  trackBrowserAndServer("InitiateCheckout", input);
}

export function trackMetaAddPaymentInfo(
  input: { contentIds: string[]; value: number; numItems: number },
  eventId: string,
) {
  const customData = commercePayload(input);
  if (!customData) return;
  trackMetaPixel("AddPaymentInfo", customData, eventId);
}

/**
 * Ticket voucher submit. Custom event so it is not a standard Purchase.
 * eventId is ticket_voucher_<purchaseId>, shared with CAPI.
 */
export function trackMetaTicketVoucherSubmitted(
  input: { contentIds: string[]; value: number; numItems: number; orderId: string },
  purchaseId: string,
) {
  const eventId = ticketVoucherEventId(purchaseId);
  const customData = commercePayload({ ...input, orderId: purchaseId });
  if (!customData || !eventId) return;
  trackMetaCustomPixel(TICKET_VOUCHER_EVENT_NAME, customData, eventId);
}

export type PlanPurchasePixel = {
  eventId: string;
  value: number;
  contentIds: string[];
  contentName: string;
  orderId: string;
};

function browserOnceStorage(): OnceStorage {
  return {
    getItem(key) {
      try {
        return window.sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        window.sessionStorage.setItem(key, value);
      } catch {
        // Private mode can block storage. The in-memory set still covers this page.
      }
    },
  };
}

const firedRegistrations = new Set<string>();
const firedTrials = new Set<string>();

/**
 * Browser CompleteRegistration. eventId is signup_<user id>, the same id CAPI sends.
 * No-ops off rifalo.do. A blocked pixel must not throw.
 */
/**
 * Browser StartTrial. eventId is trial_<subscription id>, the same id CAPI sends.
 */
export function trackMetaStartTrial(input: {
  eventId: string
  value: number
  contentIds: string[]
  contentName: string
}): boolean {
  try {
    if (!isMetaBrowserEnabled() || typeof window.fbq !== "function") return false;
    if (!sanitizeMetaEventId(input.eventId) || firedTrials.has(input.eventId)) return false;
    firedTrials.add(input.eventId);
    const customData = {
      content_ids: input.contentIds,
      content_name: input.contentName,
      content_type: "product" as const,
      value: 0,
      currency: "USD" as const,
      predicted_ltv: input.value,
    };
    if (isolateOwnerPixel()) {
      window.fbq("trackSingle", activeRifaloPixelId, "StartTrial", customData, { eventID: input.eventId });
    } else {
      window.fbq("track", "StartTrial", customData, { eventID: input.eventId });
    }
    return true;
  } catch {
    return false;
  }
}

export function trackMetaCompleteRegistration(eventId: string): boolean {
  try {
    if (!isMetaBrowserEnabled() || typeof window.fbq !== "function") return false;
    if (!sanitizeMetaEventId(eventId) || firedRegistrations.has(eventId)) return false;
    firedRegistrations.add(eventId);
    if (isolateOwnerPixel()) {
      window.fbq("trackSingle", activeRifaloPixelId, "CompleteRegistration", { status: true }, { eventID: eventId });
    } else {
      window.fbq("track", "CompleteRegistration", { status: true }, { eventID: eventId });
    }
    return true;
  } catch {
    return false;
  }
}

export type OwnerPurchasePixel = {
  pixelId: string;
  eventId: string;
  value: number;
  currency: "DOP" | "USD";
  contentIds: string[];
  numItems?: number;
  orderId: string;
};

/** Browser Purchase on the owner's pixel only. Same event id as their CAPI. */
export function trackOwnerPurchase(input: OwnerPurchasePixel): boolean {
  try {
    if (!/^\d{5,20}$/.test(input.pixelId) || !sanitizeMetaEventId(input.eventId)) return false;
    if (input.currency !== "DOP" && input.currency !== "USD") return false;
    if (!Number.isFinite(input.value) || input.value <= 0) return false;
    const contentIds = input.contentIds.filter((id) => typeof id === "string" && id.length > 0);
    if (!contentIds.length || !input.orderId) return false;
    if (!ensureFbq() || typeof window.fbq !== "function") return false;
    initPixel(input.pixelId);
    window.fbq("trackSingle", input.pixelId, "Purchase", {
      content_ids: contentIds,
      content_type: "product",
      value: Math.round(input.value * 100) / 100,
      currency: input.currency,
      ...(input.numItems != null && Number.isInteger(input.numItems) && input.numItems > 0
        ? { num_items: input.numItems }
        : {}),
      order_id: input.orderId,
    }, { eventID: input.eventId });
    return true;
  } catch {
    return false;
  }
}

/** Browser Purchase for a verified paid plan. Same event id as CAPI. Fires once. */
export function trackMetaPlanPurchase(input: PlanPurchasePixel): boolean {
  if (typeof window === "undefined") return false;
  if (!Number.isFinite(input.value) || input.value <= 0) return false;
  if (!input.contentIds.length || !input.contentName || !input.orderId) return false;
  if (!claimOnce(input.eventId, browserOnceStorage(), firedPlanPurchases)) return false;
  trackMetaPixel(
    "Purchase",
    {
      content_ids: input.contentIds,
      content_name: input.contentName,
      content_type: "product",
      value: Math.round(input.value * 100) / 100,
      currency: "USD",
      num_items: 1,
      order_id: input.orderId,
    },
    input.eventId,
  );
  return true;
}
