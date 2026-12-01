"use client";

import { registerOwnerPixel } from "@/lib/meta-browser";

/** Loads the owner's pixel without a PageView. Rifalo's pixel stays separate. */
export function OwnerMetaPixel({ pixelId }: { pixelId: string }) {
  if (typeof window !== "undefined") {
    try {
      registerOwnerPixel(pixelId);
    } catch {
      // A blocked pixel must not break the page.
    }
  }

  return null;
}
