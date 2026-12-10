import { runE2E } from "../src/eval/e2e.ts";

/** MT09 · Slice de captación. Corre el escenario J y falla si no es PASS. */
const result = await runE2E();
const slice = result.scenarios.find((scenario) => scenario.id === "J");
if (!slice) {
  console.error("escenario J ausente");
  process.exit(1);
}
console.log(`${slice.status} ${slice.id} · ${slice.name}`);
for (const assertion of slice.assertions) {
  console.log(`  ${assertion.ok ? "ok" : "FAIL"} ${assertion.name} · ${assertion.detail}`);
}
process.exit(slice.status === "PASS" ? 0 : 1);
