import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default 30 min with 20 g germinating seeds gives 4.20 cm water rise and zero faults", () => {
  const d = evaluate({});
  assert.equal(d.water_rise_cm, 4.2);
  assert.equal(d.co2_absorbed_ml, 3.4);
  assert.equal(d.canLog, true);
});

test("all three respiration faults emit synced codes, halt rise, and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "air_leak_fault" });
  s = step(s, { type: "toggle", key: "dry_seeds_fault" });
  s = step(s, { type: "toggle", key: "no_koh_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["air_leak_cork_no_water_rise", "dry_non_germinating_seeds", "forgot_koh_absorber"]
  );
  assert.equal(d.water_rise_cm, 0);
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.water_rise_cm, null);
  assert.equal(summarize({ water_rise_cm: 8.4, co2_absorbed_ml: 6.7 }).values.water_rise_cm, 8.4);
});
