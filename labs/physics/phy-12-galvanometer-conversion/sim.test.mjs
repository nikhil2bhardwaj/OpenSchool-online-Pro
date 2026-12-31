import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSTANTS,
  createInitialState,
  step,
  evaluate,
  captureReading,
  summarize,
  computeRequiredRSeries,
  computeRequiredShunt,
  computeRequiredShuntLengthCm
} from "./sim.js";

test("default voltmeter conversion is calibrated, zero-fault, and JSON-serializable", () => {
  const s = createInitialState();
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  const d = evaluate({});
  assert.deepEqual(d.faults, []);
  assert.equal(d.canLog, true);
  assert.equal(d.R_series_req_ohm, 2900);
  assert.equal(d.theta_div, 15);
  assert.ok(Math.abs(d.conv_reading - 1.5) < 0.01);
  assert.ok(d.error_pct < 0.01);
});

test("worked example formulas match voltmeter multiplier and ammeter shunt length", () => {
  assert.equal(computeRequiredRSeries(3.0), 2900);
  const sReq = computeRequiredShunt(0.5);
  assert.ok(Math.abs(sReq - 0.2004) < 0.0005);
  const lCm = computeRequiredShuntLengthCm(0.5);
  assert.ok(Math.abs(lCm - 5.14) < 0.05);
});

test("step immutability, null/invalid guards, and mode switching", () => {
  const s0 = step(null, { type: "reset" });
  assert.equal(s0.modeIndex, 0);
  const s1 = step(s0, { type: "set", key: "modeIndex", value: 1 });
  assert.equal(s0.modeIndex, 0);
  assert.equal(s1.modeIndex, 1);
  assert.deepEqual(evaluate(s1).faults, []);
  assert.equal(step(s1, { type: "set", key: "appliedV", value: NaN }).appliedV, 1.5);
});

test("faults trigger accurately for missing multiplier and miscalculated shunt, and resetFaults clears both", () => {
  const burn = evaluate({ modeIndex: 0, missingMultiplierFault: 1 });
  assert.ok(burn.faults.some((f) => f.code === "missing_series_multiplier_burnout"));
  assert.equal(burn.canLog, false);
  assert.equal(captureReading({ modeIndex: 0, missingMultiplierFault: 1 }), null);

  const shuntErr = evaluate({ modeIndex: 1, shuntLengthCm: 10.0 });
  assert.ok(shuntErr.faults.some((f) => f.code === "shunt_length_miscalculation"));
  assert.ok(!shuntErr.faults.some((f) => f.code === "missing_series_multiplier_burnout"));

  // Regression: toggling missingMultiplierFault ON from ammeter mode switches to voltmeter mode
  // so it always fires the real burnout fault instead of silently acting as a no-op.
  const fromAmmeter = step({ modeIndex: 1, appliedV: 2.4 }, { type: "toggle", key: "missingMultiplierFault" });
  assert.equal(fromAmmeter.modeIndex, 0);
  assert.equal(fromAmmeter.missingMultiplierFault, 1);
  assert.ok(evaluate(fromAmmeter).faults.some((f) => f.code === "missing_series_multiplier_burnout"));
  assert.equal(evaluate(fromAmmeter).canLog, false);

  const cleared = step({ modeIndex: 0, missingMultiplierFault: 1, shuntFault: 1, seriesBoxOhm: 0 }, { type: "resetFaults" });
  assert.equal(cleared.missingMultiplierFault, 0);
  assert.equal(cleared.shuntFault, 0);
  assert.equal(cleared.seriesBoxOhm, 2900);
  assert.deepEqual(evaluate(cleared).faults, []);
});

test("captureReading and summarize guard empty, null, undefined, single, and enveloped rows", () => {
  assert.equal(summarize([]).items.length, 0);
  assert.equal(summarize(null).items.length, 0);
  assert.equal(summarize(undefined).items.length, 0);
  const r1 = captureReading({ modeIndex: 0, appliedV: 1.5 });
  const r2 = captureReading({ modeIndex: 1, appliedV: 2.0 });
  assert.ok(r1 && r2);
  assert.equal(summarize(r1).values.trial_count, 1);
  const sum = summarize([{ values: r1 }, r2]);
  assert.equal(sum.values.trial_count, 2);
  assert.equal(CONSTANTS.GALV_G_OHM.value, 100);
});
