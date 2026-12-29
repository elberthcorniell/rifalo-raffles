import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const detailsPage = readFileSync(
  new URL("../app/raffles/[id]/page.tsx", import.meta.url),
  "utf8",
);
const detailsLayout = readFileSync(
  new URL("../app/raffles/[id]/layout.tsx", import.meta.url),
  "utf8",
);
const raffleCard = readFileSync(
  new URL("../src/components/RaffleCard.tsx", import.meta.url),
  "utf8",
);
const hero = readFileSync(
  new URL("../src/components/Hero.tsx", import.meta.url),
  "utf8",
);

describe("raffle description formatting", () => {
  it("preserves line breaks on the public details page as plain text", () => {
    assert.match(
      detailsPage,
      /className="whitespace-pre-line break-words text-lg leading-relaxed text-muted-foreground"/,
    );
    assert.match(detailsPage, /\{raffle\.description\.trim\(\)\}/);
    assert.doesNotMatch(detailsPage, /dangerouslySetInnerHTML/);
  });

  it("leaves raffle cards clamped and does not change Open Graph metadata", () => {
    assert.match(
      raffleCard,
      /className="text-muted-foreground text-sm line-clamp-2">\{raffle\.description\}/,
    );
    assert.doesNotMatch(hero, /raffle\.description/);
    assert.match(detailsLayout, /raffle\.description \|\|/);
    assert.doesNotMatch(detailsLayout, /whitespace-pre-line/);
  });
});
