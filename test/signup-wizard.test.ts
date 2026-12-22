import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

function read(path: string) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("signup wizard continue", () => {
  it("lets a closing date go through without a time and explains blocked Continuar and Publicar", () => {
    const wizard = read("../src/components/onboarding/CreateRaffleWizard.tsx");

    assert.match(wizard, /Fecha de cierre \(opcional\)/);
    assert.match(wizard, /id="endDate"\s+type="date"/);
    assert.match(wizard, /Hora \(opcional\)/);
    assert.match(wizard, /id="endTime"\s+type="time"/);
    assert.equal(wizard.includes('type="datetime-local"'), false);
    assert.match(wizard, /\$\{endDate\}T23:59/);
    assert.match(wizard, /Si no pones hora, la rifa cierra a las 11:59 p\. m\./);

    assert.match(wizard, /noValidate/);
    assert.match(wizard, /Escribe el título de la rifa/);
    assert.match(wizard, /Indica el precio del boleto/);
    assert.match(wizard, /Indica cuántos boletos tendrá la rifa/);
    assert.match(wizard, /Escribe el nombre de tu organización/);
    assert.match(wizard, /Elige un subdominio/);
    assert.match(wizard, /Elige un banco/);
    assert.match(wizard, /Escribe el nombre del banco/);
    assert.match(wizard, /Escribe el número de cuenta/);

    const publishButton = wizard.slice(
      wizard.indexOf("Publicar mi rifa") - 250,
      wizard.indexOf("Publicar mi rifa") + 40,
    );
    assert.match(publishButton, /disabled=\{saving\}/);
    assert.equal(publishButton.includes("disabled={!bank || saving}"), false);
    assert.equal(wizard.includes("disabled={!bank || saving}"), false);
  });
});
