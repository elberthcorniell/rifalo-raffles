import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const list = readFileSync(new URL("../app/admin/raffles/page.tsx", import.meta.url), "utf8");
const create = readFileSync(new URL("../app/admin/raffles/new/page.tsx", import.meta.url), "utf8");
const edit = readFileSync(new URL("../app/admin/raffles/[id]/edit/page.tsx", import.meta.url), "utf8");

describe("raffle admin routes", () => {
  it("sends the list to dedicated create and edit pages", () => {
    assert.equal(list.includes("Dialog"), false);
    assert.match(list, /href="\/admin\/raffles\/new"/);
    assert.match(list, /href=\{`\/admin\/raffles\/\$\{r\.id\}\/edit`\}/);
    assert.equal((list.match(/\/admin\/raffles\/\$\{r\.id\}\/edit/g) || []).length, 2);
  });

  it("hides finished and canceled raffles until the organizer changes the filter", () => {
    assert.match(list, /type RaffleListFilter = 'open' \| 'ended' \| 'cancelled' \| 'all'/);
    assert.match(list, /useState<RaffleListFilter>\('open'\)/);
    assert.match(list, /raffle\.status !== 'ended' && raffle\.status !== 'cancelled'/);
    assert.match(list, /<SelectItem value="open">Activas<\/SelectItem>/);
    assert.match(list, /<SelectItem value="ended">Finalizadas<\/SelectItem>/);
    assert.match(list, /<SelectItem value="cancelled">Canceladas<\/SelectItem>/);
    assert.match(list, /<SelectItem value="all">Todas<\/SelectItem>/);
    assert.match(list, /No tienes rifas activas/);
    assert.match(list, /Ver finalizadas/);
    assert.match(list, /Ver canceladas/);
    assert.match(list, /Ver todas/);
    assert.match(list, /fetch\('\/api\/admin\/raffles'\)/);
    assert.equal(list.includes("/api/admin/raffles?"), false);
    assert.equal((list.match(/visibleRaffles\.map/g) || []).length, 2);
  });

  it("keeps create and edit on the existing raffle APIs", () => {
    assert.match(create, /fetch\('\/api\/admin\/raffles'/);
    assert.match(create, /method: 'POST'/);
    assert.match(create, /router\.push\('\/admin\/raffles'\)/);
    assert.match(create, /RaffleBlessedNumberFields/);

    assert.match(edit, /fetch\(`\/api\/admin\/raffles\/\$\{id\}`/);
    assert.match(edit, /method: 'PATCH'/);
    assert.match(edit, /\/api\/admin\/raffles\/\$\{id\}\/ranges/);
    assert.match(edit, /router\.push\('\/admin\/raffles'\)/);
    assert.match(edit, /RaffleBlessedNumberFields/);
    assert.match(edit, /RaffleStatsPanel/);
    assert.match(edit, /RaffleStatsUpgradeHint/);
    assert.match(edit, /isPaidOrgPlan\(plan\)/);
  });

  it("replaces the prize photo with the same upload used when creating a raffle", () => {
    assert.match(create, /fetch\('\/api\/admin\/upload'/);
    assert.match(create, /fd\.append\('bucket', 'raffle-images'\)/);
    assert.match(create, /imagePath/);

    assert.match(edit, /fetch\('\/api\/admin\/upload', \{ method: 'POST', body: fd \}\)/);
    assert.match(edit, /fd\.append\('file', imageFile\)/);
    assert.match(edit, /fd\.append\('bucket', 'raffle-images'\)/);
    assert.match(edit, /imagePath = uploadJson\.data\.path/);
    assert.match(edit, /\.\.\.\(imagePath \? \{ imagePath \} : \{\}\)/);
    assert.match(edit, /id="raffle-image"/);
    assert.match(edit, /accept="image\/\*"/);
    assert.match(edit, /imageFile != null/);
  });
});
