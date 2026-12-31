import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default green pea at 4 C chilled ethanol yields 3.20 mg DNA and 96% integrity", () => {
  const d = evaluate({});
  assert.equal(d.dna_yield_mg, 3.2);
  assert.equal(d.strand_integrity_pct, 96);
  assert.equal(d.canLog, true);
});

test("both DNA isolation faults emit synced codes and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "warm_ethanol_fault" });
  s = step(s, { type: "toggle", key: "shear_dna_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["vigorous_stirring_shears_dna_strands", "warm_ethanol_poor_precipitation"]
  );
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.dna_yield_mg, null);
  assert.equal(summarize({ dna_yield_mg: 2.6, strand_integrity_pct: 90 }).values.dna_yield_mg, 2.6);
});
