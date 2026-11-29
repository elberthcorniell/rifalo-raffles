import type { Metadata } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { fetchRaffleById } from "@/lib/raffles";
import { getOrgBrand, getOrgFromHeaders } from "@/lib/tenant";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const org = await getOrgFromHeaders();
  if (!org) return { title: "Organización no encontrada" };

  const brand = getOrgBrand(org);
  if (!UUID_RE.test(id)) return { title: "Rifa no encontrada" };

  let raffle = null;
  try {
    raffle = await fetchRaffleById(id, org.id);
  } catch {
    return { title: "Rifa no encontrada" };
  }

  if (!raffle || (raffle.status && raffle.status !== "active")) {
    return { title: "Rifa no encontrada" };
  }

  const title = `${raffle.title} - ${brand.name}`;
  const description =
    raffle.description ||
    `Participa por solo RD$${raffle.ticketPrice.toLocaleString()} y gana ${raffle.title}`;
  const shareDescription = `${description} - Boletos desde RD$${raffle.ticketPrice.toLocaleString()}`;
  const url = await rafflePageUrl(id);

  return {
    title: { absolute: title },
    description,
    openGraph: {
      title: `${raffle.title} | ${brand.name}`,
      description: shareDescription,
      type: "website",
      ...(url ? { url } : {}),
      images: [
        {
          url: raffle.image,
          width: 1200,
          height: 630,
          alt: raffle.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: raffle.title,
      description: shareDescription,
      images: [raffle.image],
    },
  };
}

async function rafflePageUrl(id: string): Promise<string | null> {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host");
  if (!host) return null;
  const forwardedProto = headerList.get("x-forwarded-proto");
  const proto = forwardedProto?.split(",")[0]?.trim() || "https";
  return `${proto}://${host.split(",")[0].trim()}/raffles/${id}`;
}

export default function RaffleDetailLayout({ children }: { children: ReactNode }) {
  return children;
}
