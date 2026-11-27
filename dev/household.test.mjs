import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { COLOC, validateHousehold } from "../public/household.mjs";

test("la configuration rejette les tâches et les salles incohérentes", () => {
  assert.throws(() => validateHousehold({ ...COLOC, tasks: [] }), /poste par membre/);
  assert.throws(() => validateHousehold({ ...COLOC, bathrooms: { bain: { name: "Salle de bain", members: [0, 0] } } }), /une seule salle/);
  assert.throws(() => validateHousehold({ ...COLOC, accent: "red" }), /couleur/);
});

for (const size of [3, 4, 6]) {
  test(`${size} membres : rotation, accès et somme des soldes`, async t => {
    const folder = mkdtempSync(join(tmpdir(), "colocops-variante-"));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    for (const path of ["api", "lib", "public", "package.json"])
      cpSync(new URL("../" + path, import.meta.url), join(folder, path), { recursive: true });

    const members = Array.from({ length: size }, (_, index) => "Membre " + (index + 1));
    const tasks = members.map((_, index) => ({ name: "Tâche " + (index + 1), role: "Responsable", icon: "broom", steps: ["Faire la tâche."] }));
    const bathrooms = { commune: { name: "Salle commune", members: [0, size - 1] } };
    writeFileSync(join(folder, "public", "coloc.mjs"), "export const COLOC = " +
      JSON.stringify({ ...COLOC, members, tasks, bathrooms, organizerTask: 0 }) + ";\n");
    const base = pathToFileURL(folder + "/");
    const { owners } = await import(new URL("lib/swap.js", base));
    const { sdbOwner } = await import(new URL("lib/sdb.js", base));
    const { receiptExample, validateReceipt } = await import(new URL("lib/receipt.js", base));
    const { projectFridge } = await import(new URL("lib/fridge.js", base));
    const { isPerson } = await import(new URL("public/household.mjs", base));
    assert.deepEqual(owners(0, []), members.map((_, p) => p));
    assert.equal(owners(1, [])[0], size - 1);
    assert.equal(owners(size, [])[0], 0);
    assert.equal(sdbOwner("commune", 1), size - 1);
    assert.equal(isPerson(size - 1), true);
    assert.equal(isPerson(size), false);
    const ticket = validateReceipt(receiptExample("2026-11-27"), size - 1, "ticket-test", 1);
    assert.equal(validateReceipt(receiptExample("2026-11-27"), size, "ticket-test", 1), null);
    const state = projectFridge([{ kind: "receipt", ticket }]);
    assert.equal(state.accounts.length, size);
    assert.equal(state.accounts.reduce((sum, account) => sum + account.balance, 0), 0);
    assert.ok(state.accounts[size - 1].balance > 0);
  });
}
