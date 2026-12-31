import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSTANTS,
  createInitialState,
  step,
  evaluate,
  captureReading,
  summarize
} from "./sim.js";

test("defaults are balanced, even-deflection, zero-fault, and JSON-serializable", () => {
  const s = createInitialState();
  const roundTrip = JSON.parse(JSON.stringify(s));
  assert.deepEqual(roundTrip, s);
  assert.equal(s.emfV, 2.0);
  assert.equal(s.highResistanceR, 4900);
  assert.equal(s.shuntResistanceS, 100);
  assert.equal(s.k1Closed, 1);
  assert.equal(s.k2Closed, 0);
  const d = evaluate({});
  assert.deepEqual(d.faults, []);
  assert.equal(d.canLog, true);
  assert.equal(d.theta_initial_div, 20);
  assert.ok(Math.abs(d.G_exp_ohm - 102.08) < 0.02);
  assert.ok(Math.abs(d.k_uA_per_div - 19.99) < 0.02);
});

test("step reducer is strictly immutable and guards null/invalid inputs", () => {
  const s0 = step(null, { type: "reset" });
  assert.equal(s0.highResistanceR, 4900);
  const s1 = step(s0, { type: "set", key: "highResistanceR", value: 9900 });
  assert.equal(s0.highResistanceR, 4900);
  assert.equal(s1.highResistanceR, 9900);
  assert.deepEqual(step(s1, null), s1);
  assert.deepEqual(step(s1, { type: "unknown" }), s1);
  assert.equal(step(s1, { type: "set", key: "highResistanceR", value: NaN }).highResistanceR, 4900);
});

test("analytical half-deflection physics matches NCERT worked examples", () => {
  const ex1 = evaluate({ emfV: 2.0, highResistanceR: 4900, shuntResistanceS: 100, k1Closed: 1, k2Closed: 1 });
  assert.ok(Math.abs(ex1.G_exp_ohm - 102.08) < 0.02);
  assert.ok(Math.abs(ex1.theta_initial_div - 20) < 0.01);
  assert.ok(Math.abs(ex1.theta_shunt_div - 10.1) < 0.05);
  assert.equal(ex1.halfDeflectionLocked, true);

  const ex2 = evaluate({ emfV: 2.0, highResistanceR: 9900, shuntResistanceS: 100, k1Closed: 1, k2Closed: 0 });
  assert.ok(Math.abs(ex2.G_exp_ohm - 101.02) < 0.02);
  assert.ok(Math.abs(ex2.theta_initial_div - 10) < 0.01);
  assert.ok(Math.abs(ex2.k_uA_per_div - 20.0) < 0.02);
});

test("faults fire accurately for low R burnout and odd initial deflection, and resetFaults clears them", () => {
  const burnout = evaluate({ highResistanceR: 1000, k1Closed: 1 });
  assert.ok(burnout.faults.some((f) => f.code === "high_resistance_R_too_small_burnout"));
  assert.equal(burnout.canLog, false);
  assert.equal(captureReading({ highResistanceR: 1000, k1Closed: 1 }), null);

  // R = 3900 Ω with E = 2.0 V gives I = 2/4000 = 500 µA => θ = 25.0 div (odd!)
  const odd = evaluate({ emfV: 2.0, highResistanceR: 3900, k1Closed: 1, k2Closed: 0 });
  assert.equal(odd.theta_initial_div, 25);
  assert.ok(odd.faults.some((f) => f.code === "odd_initial_deflection_theta"));
  assert.ok(!odd.faults.some((f) => f.code === "high_resistance_R_too_small_burnout"));

  const cleared = step({ emfV: 2.0, highResistanceR: 1000, smallRFault: 1, shuntResistanceS: 110, k2Closed: 1 }, { type: "resetFaults" });
  assert.equal(cleared.smallRFault, 0);
  assert.equal(cleared.shuntResistanceS, 110);
  assert.equal(cleared.k2Closed, 1);
  assert.deepEqual(evaluate(cleared).faults, []);
});

test("open K1 sets zero deflection and blocks logging without unmanifested fault codes", () => {
  const d = evaluate({ k1Closed: 0 });
  assert.equal(d.deflectionDiv, 0);
  assert.equal(d.canLog, false);
  assert.deepEqual(d.faults, []);
  assert.equal(captureReading({ k1Closed: 0 }), null);
});

test("captureReading and summarize guard empty, null, undefined, single, and enveloped rows", () => {
  const r1 = captureReading({ emfV: 2.0, highResistanceR: 4900, shuntResistanceS: 100 });
  const r2 = captureReading({ emfV: 2.0, highResistanceR: 9900, shuntResistanceS: 100 });
  assert.ok(r1 && r2);
  assert.equal(summarize([]).items.length, 0);
  assert.equal(summarize(null).items.length, 0);
  assert.equal(summarize(undefined).items.length, 0);
  assert.equal(summarize(r1).values.trial_count, 1);
  const sum = summarize([{ values: r1 }, r2]);
  assert.equal(sum.values.trial_count, 2);
  assert.ok(Math.abs(sum.values.G_exp_ohm - (102.08 + 101.02) / 2) < 0.05);
  assert.ok(Math.abs(sum.values.k_uA_per_div - 20.0) < 0.05);
  assert.equal(CONSTANTS.DEFAULT_G_OHM.value, 100);
});
