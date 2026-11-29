import { createAdminClient, hasSupabaseConfig } from "@/lib/supabase/admin";
import { getOrgFromHeaders } from "@/lib/tenant";
import type { Organization } from "@/types/org";
import type { MetaCapiTarget } from "@/lib/meta-capi";
import { decryptOwnerCapiToken } from "@/lib/owner-meta-crypto";
import {
  isOwnerPixelHost,
  ownerPixelAllowed,
  ownerPixelHosts,
  parseOwnerPixelId,
} from "@/lib/owner-meta";

async function readOwnerPixelRow(orgId: string): Promise<{
  pixel_id: string;
  capi_token_ciphertext: string;
} | null> {
  if (!hasSupabaseConfig()) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("org_meta_pixels")
    .select("pixel_id, capi_token_ciphertext")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error || !data) return null;
  if (typeof data.pixel_id !== "string" || typeof data.capi_token_ciphertext !== "string") return null;
  return data;
}

export async function getOwnerBrowserPixelId(
  org: Organization,
  hostname: string,
): Promise<string | null> {
  try {
    if (!ownerPixelAllowed(org) || !isOwnerPixelHost(hostname, org)) return null;
    const row = await readOwnerPixelRow(org.id);
    return row ? parseOwnerPixelId(row.pixel_id) : null;
  } catch (error) {
    console.error(
      "Owner pixel lookup skipped:",
      error instanceof Error ? error.message : "unknown",
    );
    return null;
  }
}

export async function loadOwnerCapiTargetForOrg(org: Organization): Promise<MetaCapiTarget | null> {
  try {
    if (!ownerPixelAllowed(org)) return null;
    const row = await readOwnerPixelRow(org.id);
    if (!row) return null;
    const pixelId = parseOwnerPixelId(row.pixel_id);
    const accessToken = decryptOwnerCapiToken(row.capi_token_ciphertext);
    if (!pixelId || !accessToken) {
      console.error("Owner Meta CAPI skipped: stored token could not be read");
      return null;
    }
    return {
      pixelId,
      accessToken,
      allowedHosts: ownerPixelHosts(org),
    };
  } catch (error) {
    console.error(
      "Owner Meta CAPI lookup skipped:",
      error instanceof Error ? error.message : "unknown",
    );
    return null;
  }
}

export async function loadOwnerCapiTarget(hostname: string): Promise<MetaCapiTarget | null> {
  const org = await getOrgFromHeaders();
  if (!org || !isOwnerPixelHost(hostname, org)) return null;
  return loadOwnerCapiTargetForOrg(org);
}
