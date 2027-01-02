"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PurchaseDialog from "@/components/PurchaseDialog";
import PurchaseButton from "@/components/PurchaseButton";
import ReferralShare from "@/components/ReferralShare";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Clock, Ticket, Star, ArrowLeft } from "lucide-react";
import { BlessedNumbers } from "@/components/BlessedNumbers";
import TicketGenerationNotice from "@/components/TicketGenerationNotice";
import { useToast } from "@/hooks/use-toast";
import { maxTicketsPerPurchase } from "@/lib/ticket-bundles";
import { getImageSrc } from "@/lib/utils";
import { Raffle } from "@/types/raffle";
import posthog from "posthog-js";
import { trackMetaViewContent } from "@/lib/meta-browser";
import { WhatsappFloatButton } from "@/components/WhatsappFloatButton";

export default function RaffleDetailPage() {
  const params = useParams();
  const { toast } = useToast();
  const [raffle, setRaffle] = useState<Raffle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPurchaseDialogOpen, setIsPurchaseDialogOpen] = useState(false);
  const [purchaseQuantity, setPurchaseQuantity] = useState<number | null>(null);

  useEffect(() => {
    const fetchRaffle = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch(`/api/raffles/${params.id}`);
        const result = await response.json();
        
        if (result.success) {
          setRaffle(result.data);
        } else {
          setError(result.error || "Error al cargar la rifa");
          toast({
            title: "Error",
            description: result.error || "Error al cargar la rifa",
            variant: "destructive"
          });
        }
      } catch (err) {
        const errorMessage = "Error al cargar la rifa";
        setError(errorMessage);
        toast({
          title: "Error",
          description: errorMessage,
          variant: "destructive"
        });
      } finally {
        setLoading(false);
      }
    };

    if (params.id) {
      fetchRaffle();
    }
  }, [params.id, toast]);

  useEffect(() => {
    if (raffle?.ticketsStatus !== "generating" || !params.id) return;
    const timer = window.setInterval(async () => {
      const response = await fetch(`/api/raffles/${params.id}`);
      const result = await response.json();
      if (result.success) setRaffle(result.data);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [params.id, raffle?.ticketsStatus]);

  const metaRaffleId = raffle?.id;
  const metaTicketPrice = raffle?.ticketPrice;
  useEffect(() => {
    if (!metaRaffleId || metaTicketPrice == null) return;
    trackMetaViewContent({
      contentIds: [metaRaffleId],
      value: metaTicketPrice,
    });
  }, [metaRaffleId, metaTicketPrice]);

  const openPurchase = (quantity?: number) => {
    if (raffle) {
      posthog.capture("raffle_purchase_started", {
        raffle_id: raffle.id,
        ticket_price: raffle.ticketPrice,
        available_tickets: raffle.totalTickets - raffle.soldTickets,
        ...(quantity ? { ticket_quantity: quantity } : {}),
      });
    }
    setPurchaseQuantity(quantity ?? null);
    setIsPurchaseDialogOpen(true);
  };

  const remainingTickets = raffle ? raffle.totalTickets - raffle.soldTickets : 0;
  const progressPercentage =
    raffle && raffle.totalTickets > 0
      ? Math.min(100, (raffle.soldTickets / raffle.totalTickets) * 100)
      : 0;
  const progressLabel =
    progressPercentage > 0 && progressPercentage < 1
      ? "<1%"
      : `${Math.round(progressPercentage)}%`;

  return (
    <div className="min-h-screen bg-background font-poppins pb-20 md:pb-0">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <Button
          variant="ghost"
          asChild
          className="mb-6 text-primary hover:text-primary/80"
        >
          <Link href="/">
            <ArrowLeft className="w-4 h-4 mr-2" />
            Volver
          </Link>
        </Button>

        {loading ? (
          <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-10">
            <div className="space-y-4">
              <Skeleton className="aspect-[4/3] w-full rounded-lg lg:aspect-square" />
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
            </div>
            <Skeleton className="aspect-[4/3] w-full rounded-lg lg:aspect-square" />
          </div>
        ) : error ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground text-lg mb-4">{error}</p>
            <Button asChild>
              <Link href="/">Volver</Link>
            </Button>
          </div>
        ) : raffle ? (
          <RaffleDetail
            raffle={raffle}
            progressLabel={progressLabel}
            progressPercentage={progressPercentage}
            remainingTickets={remainingTickets}
            onPurchase={openPurchase}
          />
        ) : null}
      </main>

      {/* Mobile Sticky Button */}
      {raffle && raffle.salesOpen !== false && raffle.ticketsStatus !== "generating" && raffle.ticketsStatus !== "failed" && (
        <>
          <div className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-background border-t border-card-border shadow-lg p-4">
            <div className="container mx-auto px-4">
              <div className="flex items-center justify-between gap-4 mb-2">
                <div>
                  <p className="text-sm text-muted-foreground">Total</p>
                  <p className="text-lg font-bold text-primary">
                    RD${raffle.ticketPrice.toLocaleString()}
                  </p>
                </div>
                <PurchaseButton
                  onClick={() => openPurchase()}
                  raffleId={raffle.id}
                  ticketPrice={raffle.ticketPrice}
                  quantity={raffle.minTickets}
                  className="flex-1 py-6 text-base"
                />
              </div>
            </div>
          </div>
          <PurchaseDialog
            open={isPurchaseDialogOpen}
            onOpenChange={setIsPurchaseDialogOpen}
            raffleId={raffle.id}
            raffleTitle={raffle.title}
            ticketPrice={raffle.ticketPrice}
            availableTickets={remainingTickets}
            totalTickets={raffle.totalTickets}
            minTickets={raffle.minTickets}
            bundles={raffle.bundles}
            blessedNumbers={raffle.blessedNumbers}
            initialQuantity={purchaseQuantity}
          />
        </>
      )}

      <Footer />
      <WhatsappFloatButton raffleTitle={raffle?.title} />
    </div>
  );
}

function RaffleDetail({
  raffle,
  progressLabel,
  progressPercentage,
  remainingTickets,
  onPurchase,
}: {
  raffle: Raffle;
  progressLabel: string;
  progressPercentage: number;
  remainingTickets: number;
  onPurchase: (quantity?: number) => void;
}) {
  const quantityCeiling = Math.min(
    Math.max(remainingTickets, 0),
    maxTicketsPerPurchase(raffle.totalTickets),
  );
  const quantityFloor =
    quantityCeiling > 0
      ? Math.min(Math.max(raffle.minTickets, 1), quantityCeiling)
      : Math.max(raffle.minTickets, 1);
  const packages = (raffle.bundles ?? []).filter(
    (bundle) => bundle.quantity >= quantityFloor && bundle.quantity <= quantityCeiling,
  );
  const hasBlessed = (raffle.blessedNumbers?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-10">
      <div className="min-w-0 space-y-8">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted lg:aspect-square">
          <img
            src={getImageSrc(raffle.image)}
            alt={raffle.title}
            className="h-full w-full object-cover"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (target.src !== "/placeholder.svg") {
                target.src = "/placeholder.svg";
              }
            }}
          />
          {raffle.featured && (
            <div className="absolute top-4 left-4 z-10">
              <Badge className="bg-secondary text-secondary-foreground font-semibold">
                <Star className="w-3 h-3 mr-1 fill-current" />
                Destacada
              </Badge>
            </div>
          )}
        </div>

        <div>
          <h1 className="mb-4 text-4xl font-bold text-gradient-primary">
            {raffle.title}
          </h1>
          <p className="whitespace-pre-line break-words text-lg leading-relaxed text-muted-foreground">
            {raffle.description.trim()}
          </p>
          {raffle.referralEnabled && (
            <div className="mt-6">
              <ReferralShare
                raffleId={raffle.id}
                rewardTickets={raffle.referralRewardTickets || 1}
              />
            </div>
          )}
        </div>
      </div>

      <div className="lg:sticky lg:top-24 lg:grid lg:grid-cols-1 lg:self-start">
        <div className="hidden lg:col-start-1 lg:row-start-1 lg:block lg:aspect-square" aria-hidden />
        <Card className="flex flex-col gap-6 border-card-border bg-gradient-card p-6 lg:col-start-1 lg:row-start-1 lg:h-full">
          <div>
            <h2 className="mb-2 text-2xl font-bold text-foreground">
              Participa Ahora
            </h2>
            <p className="text-muted-foreground">
              Compra tus boletos y aumenta tus posibilidades de ganar
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Ticket className="h-5 w-5 text-primary" />
                <span className="text-sm text-muted-foreground">Precio por boleto</span>
              </div>
              <span className="text-2xl font-bold text-primary">
                RD${raffle.ticketPrice.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-warning" />
                <span className="text-sm text-muted-foreground">Tiempo restante</span>
              </div>
              <span className="text-xl font-bold text-warning">
                {raffle.timeLeft === "Sin fecha" ? "-" : raffle.timeLeft}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">
                Boletos vendidos
              </span>
              <span className="text-sm font-bold text-foreground">{progressLabel}</span>
            </div>
            <div className="relative">
              <Progress value={progressPercentage} className="h-4 progress-glow" />
              <div className="absolute top-0 left-1/4 h-4 w-0.5 bg-background"></div>
              <div className="absolute top-0 left-1/2 h-4 w-0.5 bg-background"></div>
              <div className="absolute top-0 left-3/4 h-4 w-0.5 bg-background"></div>
            </div>
            <div className="relative h-4 text-xs text-muted-foreground">
              <span className="absolute left-1/4 -translate-x-1/2">25%</span>
              <span className="absolute left-1/2 -translate-x-1/2">50%</span>
              <span className="absolute left-3/4 -translate-x-1/2">75%</span>
            </div>
          </div>

          {packages.length > 0 && (
            <div className="space-y-2 border-t border-card-border pt-6">
              <p className="text-sm font-semibold text-foreground">Paquetes</p>
              <div className="space-y-2">
                {packages.map((bundle) => {
                  const badge =
                    bundle.badge === "best"
                      ? "Mejor opción"
                      : bundle.badge === "vip"
                        ? "VIP"
                        : null;
                  const label = bundle.label?.trim() || `${bundle.quantity} boletos`;
                  return (
                    <button
                      key={bundle.id}
                      type="button"
                      onClick={() => {
                        if (raffle.salesOpen === false) return;
                        onPurchase(bundle.quantity);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-card-border bg-background px-4 py-3 text-left transition-colors hover:border-primary/30"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-foreground">
                          {label}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {bundle.quantity} boletos{badge ? ` · ${badge}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 font-bold text-foreground">
                        RD${bundle.price.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {hasBlessed && (
            <div className="border-t border-card-border pt-6">
              <BlessedNumbers
                numbers={raffle.blessedNumbers}
                onSelect={() => {
                  if (raffle.salesOpen === false) return;
                  onPurchase();
                }}
              />
            </div>
          )}

          <div className="mt-auto space-y-6">
            {raffle.ticketsStatus === "generating" || raffle.ticketsStatus === "failed" ? (
              <div className="space-y-2">
                <TicketGenerationNotice raffle={raffle} />
                <p className="text-sm text-muted-foreground">
                  {raffle.ticketsStatus === "failed"
                    ? "Los boletos de esta rifa aún no están listos. Intenta más tarde."
                    : "Los boletos se están creando. Intenta de nuevo en un momento."}
                </p>
              </div>
            ) : raffle.salesOpen === false ? (
              <p className="rounded-md border bg-slate-50 px-3 py-3 text-sm text-muted-foreground">
                Esta rifa no está aceptando compras en este momento. Intenta más tarde.
              </p>
            ) : (
            <PurchaseButton
              onClick={() => onPurchase()}
              raffleId={raffle.id}
              ticketPrice={raffle.ticketPrice}
              quantity={raffle.minTickets}
            />
            )}
            <div className="space-y-2 border-t border-card-border pt-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>✓</span>
                <span>Sorteo Transparente</span>
              </div>
              <div className="flex items-center gap-2">
                <span>✓</span>
                <span>Envío Gratis</span>
              </div>
              <div className="flex items-center gap-2">
                <span>✓</span>
                <span>Garantía Incluida</span>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

