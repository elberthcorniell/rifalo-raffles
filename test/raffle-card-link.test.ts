import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const card = readFileSync(new URL("../src/components/RaffleCard.tsx", import.meta.url), "utf8");

describe("raffle card link", () => {
  it("makes the card a link to the public raffle page", () => {
    assert.match(card, /import Link from "next\/link"/);
    assert.match(card, /const detailsHref = `\/raffles\/\$\{raffle\.id\}`/);
    assert.match(card, /<Link[\s\S]*href=\{detailsHref\}/);
    assert.match(card, /<span className="sr-only">Ver \{raffle\.title\}<\/span>/);
  });

  it("keeps the purchase button above the link, not inside it", () => {
    const linkEnd = card.indexOf("</Link>");
    const button = card.indexOf("<Button");
    assert.ok(linkEnd > 0 && button > linkEnd);
    assert.match(card, /className="absolute inset-0 z-10/);
    assert.match(card, /className="relative z-20 /);
    assert.match(card, /type="button"/);
    assert.match(card, /onClick=\{handlePurchase\}/);
  });
});
