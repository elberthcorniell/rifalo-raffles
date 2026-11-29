import { effectiveOrgPlan } from "@/lib/billing";
import { isValidSlug } from "@/lib/constants";
import { normalizeCustomDomain } from "@/lib/custom-domain";
import {
  hostMatchesList,
  normalizeHostname,
  sanitizeEventSourceUrlForHosts,
  sanitizeMetaEventId,
} from "@/lib/meta-host";
import type { MetaCapiEvent, MetaCurrency } from "@/lib/meta-capi";

const RIFALO_ROOT = "rifalo.do";

export type OwnerPixelOrg = {
  slug: string;
  custom_domain?: string | null;
  plan?: unknown;
  plan_override?: unknown;
};

export type OwnerPixelSettings = {
  enabled: boolean;
  pixelId: string | null;
  hasToken: boolean;
};

export type OwnerPurchaseBrowser = {
  pixelId: string;
  eventId: string;
  value: number;
  currency: MetaCurrency;
  contentIds: string[];
  numItems: number;
  orderId: string;
};

export function ownerPixelAllowed(org: { plan?: unknown; plan_override?: unknown }): boolean {
  return effectiveOrgPlan(org) === "unlimited";
}

/** Subdomain plus the custom domain saved on this org, including www. */
export function ownerPixelHosts(org: { slug: string; custom_domain?: string | null }): string[] {
  const hosts: string[] = [];
  const slug = org.slug.trim().toLowerCase();
  if (isValidSlug(slug)) hosts.push(`${slug}.${RIFALO_ROOT}`);
  const domain = normalizeCustomDomain(org.custom_domain);
  if (domain && !domain.endsWith(`.${RIFALO_ROOT}`) && domain !== RIFALO_ROOT) {
    hosts.push(domain);
    hosts.push(`www.${domain}`);
  }
  return hosts;
}

export function isOwnerPixelHost(hostname: string, org: { slug: string; custom_domain?: string | null }): boolean {
  return hostMatchesList(normalizeHostname(hostname), ownerPixelHosts(org));
}

export function parseOwnerPixelId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return /^\d{5,20}$/.test(id) ? id : null;
}

/** Length and charset only. The value is never included in an error. */
export function parseOwnerCapiToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (token.length < 20 || token.length > 500) return null;
  if (!/^[A-Za-z0-9_\-+/=]+$/.test(token)) return null;
  return token;
}

export function parseOwnerPixelSave(
  body: unknown,
  existing: { hasToken: boolean },
): { ok: true; pixelId: string; token: string | null } | { ok: false; error: string } {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const pixelId = parseOwnerPixelId(record.pixelId);
  if (!pixelId) return { ok: false, error: "ID del pixel inválido" };

  const raw = record.accessToken;
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) {
    if (!existing.hasToken) return { ok: false, error: "Token inválido" };
    return { ok: true, pixelId, token: null };
  }

  const token = parseOwnerCapiToken(raw);
  if (!token) return { ok: false, error: "Token inválido" };
  return { ok: true, pixelId, token };
}

/** What the admin client may see. The token and ciphertext are not fields. */
export function ownerPixelSettingsView(input: {
  org: { plan?: unknown; plan_override?: unknown };
  pixelId: string | null;
  hasToken: boolean;
}): OwnerPixelSettings {
  if (!ownerPixelAllowed(input.org)) {
    return { enabled: false, pixelId: null, hasToken: false };
  }
  return {
    enabled: true,
    pixelId: parseOwnerPixelId(input.pixelId),
    hasToken: input.hasToken === true,
  };
}

export function ownerPurchaseEventId(purchaseId: string): string | null {
  const id = purchaseId.trim();
  if (!id) return null;
  return sanitizeMetaEventId(`owner_purchase_${id}`);
}

function purchaseCurrency(value: string | null | undefined): MetaCurrency | null {
  const currency = (value || "DOP").trim().toUpperCase();
  if (currency === "DOP" || currency === "USD") return currency;
  return null;
}

export type OwnerPurchaseAction = "confirm" | "reject" | "revert" | "upload";

/**
 * Purchase for the owner's pixel. Only a confirmed paid ticket total.
 * Upload, reject, and revert do not build an event.
 */
export function buildOwnerPurchaseDecision(input: {
  action: OwnerPurchaseAction;
  org: OwnerPixelOrg;
  pixelId: string | null;
  purchase: {
    id: string;
    kind?: string | null;
    raffleId: string;
    quantity: number;
    totalAmount: number;
    currency?: string | null;
    eventSourceUrl?: string | null;
    email?: string | null;
    phone?: string | null;
    name?: string | null;
    clientIp?: string | null;
    userAgent?: string | null;
    fbp?: string | null;
    fbc?: string | null;
  };
}): { event: MetaCapiEvent; browser: OwnerPurchaseBrowser } | null {
  if (input.action !== "confirm") return null;
  if (!ownerPixelAllowed(input.org)) return null;
  if (input.purchase.kind === "referral_reward") return null;

  const pixelId = parseOwnerPixelId(input.pixelId);
  const eventId = ownerPurchaseEventId(input.purchase.id);
  const raffleId = input.purchase.raffleId.trim();
  const quantity = Number(input.purchase.quantity);
  const total = Number(input.purchase.totalAmount);
  const currency = purchaseCurrency(input.purchase.currency);
  if (!pixelId || !eventId || !raffleId || !currency) return null;
  if (!Number.isInteger(quantity) || quantity < 1) return null;
  if (!Number.isFinite(total) || total <= 0) return null;

  const hosts = ownerPixelHosts(input.org);
  const fallbackHost = hosts.find((host) => host.endsWith(`.${RIFALO_ROOT}`)) || hosts[0];
  if (!fallbackHost) return null;
  const eventSourceUrl =
    sanitizeEventSourceUrlForHosts(input.purchase.eventSourceUrl, hosts) ||
    sanitizeEventSourceUrlForHosts(`https://${fallbackHost}/`, hosts);
  if (!eventSourceUrl) return null;

  const value = Math.round(total * 100) / 100;
  const event: MetaCapiEvent = {
    eventName: "Purchase",
    eventId,
    eventSourceUrl,
    clientIpAddress: input.purchase.clientIp,
    clientUserAgent: input.purchase.userAgent,
    fbp: input.purchase.fbp,
    fbc: input.purchase.fbc,
    user: {
      email: input.purchase.email,
      phone: input.purchase.phone,
      name: input.purchase.name,
    },
    customData: {
      content_ids: [raffleId],
      content_type: "product",
      value,
      currency,
      num_items: quantity,
      order_id: input.purchase.id,
    },
  };

  return {
    event,
    browser: {
      pixelId,
      eventId,
      value,
      currency,
      contentIds: [raffleId],
      numItems: quantity,
      orderId: input.purchase.id,
    },
  };
}
