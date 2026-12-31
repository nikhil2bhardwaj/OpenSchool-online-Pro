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

test("exports constants and valid balanced initial state", () => {
  assert.equal(CONSTANTS.BRIDGE_WIRE_LENGTH_CM.value, 100);
  assert.equal(CONSTANTS.GALVANOMETER_RANGE_DIV.value, 30);
  const s = createInitialState();
  assert.equal(s.r1Ohm, 10);
  assert.equal(s.r2Ohm, 15);
  assert.equal(s.modeIndex, 2);
  assert.equal(s.knownResistance, 25);
  assert.equal(s.balanceLength, 50);
  assert.equal(s.balanceLengthM, 0.5);
  assert.equal(s.interchangeGaps, 0);
  assert.equal(s.keyClosed, 1);

  const d = evaluate({});
  assert.deepEqual(d.faults, []);
  assert.equal(d.canLog, true);
  assert.equal(d.X_theo_ohm, 25);
  assert.equal(d.X_exp_ohm, 25);
  assert.equal(d.deflectionDiv, 0);
});

test("step reducer is strictly immutable and guards null/invalid inputs", () => {
  const fresh = step(null, { type: "reset" });
  assert.equal(fresh.balanceLength, 50);
  const unchanged = step(fresh, { type: "unknown-action" });
  assert.notEqual(unchanged, fresh);
  assert.deepEqual(unchanged, fresh);

  const moved = step(fresh, { type: "jockey-adjust", delta: 2.5 });
  assert.equal(fresh.balanceLength, 50);
  assert.equal(moved.balanceLength, 52.5);
  assert.equal(moved.balanceLengthM, 0.525);

  const siMoved = step(fresh, { type: "set", key: "balanceLengthM", value: 0.375 });
  assert.equal(siMoved.balanceLength, 37.5);
  assert.equal(siMoved.balanceLengthM, 0.375);
});

test("analytical Wheatstone series balance matches NCERT equations in normal and interchanged gaps", () => {
  // Worked example 1: R1=10, R2=15, R=25, l=50 => R_s=25.00
  const s1 = createInitialState({ r1Ohm: 10, r2Ohm: 15, knownResistance: 25, balanceLength: 50, modeIndex: 2 });
  const d1 = evaluate(s1);
  assert.ok(Math.abs(d1.derived.X_exp_ohm - 25) <= 1e-4);
  assert.ok(Math.abs(d1.derived.percent_error) <= 1e-4);
  assert.equal(d1.canLog, true);

  // Worked example 2a: R=15, l1=37.5 (normal) => R_s=25.00
  const s2 = createInitialState({ r1Ohm: 10, r2Ohm: 15, knownResistance: 15, balanceLength: 37.5, modeIndex: 2, interchangeGaps: 0 });
  const d2 = evaluate(s2);
  assert.ok(Math.abs(d2.nullLengthCm - 37.5) <= 1e-4);
  assert.ok(Math.abs(d2.derived.X_exp_ohm - 25) <= 1e-4);
  assert.equal(d2.canLog, true);

  // Worked example 2b: R=15, l2=62.5 (interchanged) => R_s=25.00
  const s3 = step(s2, { type: "set", key: "interchangeGaps", value: 1 });
  const s3Bal = step(s3, { type: "set", key: "balanceLength", value: 62.5 });
  const d3 = evaluate(s3Bal);
  assert.ok(Math.abs(d3.nullLengthCm - 62.5) <= 1e-4);
  assert.ok(Math.abs(d3.derived.X_exp_ohm - 25) <= 1e-4);
  assert.ok(Math.abs(d3.derived.ratio - 0.6) <= 1e-4);
  assert.equal(d3.canLog, true);

  // Individual coils R1 and R2
  const m0 = createInitialState({ modeIndex: 0, r1Ohm: 10, r2Ohm: 15, knownResistance: 10, balanceLength: 50 });
  assert.equal(evaluate(m0).X_theo_ohm, 10);
  assert.equal(evaluate(m0).X_exp_ohm, 10);
  const m1 = createInitialState({ modeIndex: 1, r1Ohm: 10, r2Ohm: 15, knownResistance: 15, balanceLength: 50 });
  assert.equal(evaluate(m1).X_theo_ohm, 15);
  assert.equal(evaluate(m1).X_exp_ohm, 15);
});

test("boundary clamps and division-by-zero guards at l=0 and l=100", () => {
  const low = createInitialState({ balanceLength: -20, knownResistance: -5, r1Ohm: 0.1, r2Ohm: 99 });
  assert.equal(low.balanceLength, 0);
  assert.equal(low.knownResistance, 1);
  assert.equal(low.r1Ohm, 2);
  assert.equal(low.r2Ohm, 30);
  const dLow = evaluate(low);
  assert.equal(dLow.derived.X_exp_ohm, null);
  assert.equal(dLow.derived.ratio, null);
  assert.equal(dLow.canLog, false);

  const high = createInitialState({ balanceLength: 140, knownResistance: 999 });
  assert.equal(high.balanceLength, 100);
  assert.equal(high.knownResistance, 150);
  const dHigh = evaluate(high);
  assert.equal(dHigh.derived.X_exp_ohm, null);
  assert.equal(dHigh.canLog, false);
});

test("extreme balance fault, pegged galvanometer fault, open key, and resetFaults", () => {
  // End-error fault from extreme position l = 7.4 cm
  const extreme = createInitialState({ knownResistance: 2, balanceLength: 7.4, r1Ohm: 10, r2Ohm: 15, modeIndex: 2 });
  const dExt = evaluate(extreme);
  assert.ok(dExt.faults.some((f) => f.code === "end_error_extreme_balance_point"));
  assert.equal(dExt.canLog, false);
  assert.equal(captureReading(extreme), null);

  // Pegged galvanometer when >= 25 cm off null
  const far = createInitialState({ knownResistance: 25, balanceLength: 82, r1Ohm: 10, r2Ohm: 15, modeIndex: 2 });
  const dFar = evaluate(far);
  assert.ok(dFar.faults.some((f) => f.code === "galvanometer_pegged_one_side"));
  assert.equal(dFar.deflectionDiv, 30);
  assert.equal(dFar.canLog, false);

  // End-error toggle fault
  const toggled = step(createInitialState({ r1Ohm: 12, r2Ohm: 18, modeIndex: 2, knownResistance: 30, balanceLength: 50 }), {
    type: "toggle",
    key: "endErrorFault"
  });
  assert.ok(evaluate(toggled).faults.some((f) => f.code === "end_error_extreme_balance_point"));
  assert.equal(evaluate(toggled).canLog, false);

  // resetFaults clears faults while preserving R1, R2, modeIndex
  const cleared = step(toggled, { type: "resetFaults" });
  assert.equal(cleared.r1Ohm, 12);
  assert.equal(cleared.r2Ohm, 18);
  assert.equal(cleared.modeIndex, 2);
  assert.equal(cleared.endErrorFault, 0);
  assert.equal(evaluate(cleared).faults.length, 0);
  assert.equal(evaluate(cleared).canLog, true);

  // resetFaults on extreme R=2, l=7.4 restores safe middle balance while keeping R1/R2
  const clearedExt = step(extreme, { type: "resetFaults" });
  assert.equal(clearedExt.r1Ohm, 10);
  assert.equal(clearedExt.r2Ohm, 15);
  assert.equal(evaluate(clearedExt).faults.length, 0);
  assert.equal(evaluate(clearedExt).canLog, true);

  // Open key blocks logging with advisory and zero deflection (no unmanifested fault code)
  const openKey = step(createInitialState(), { type: "set", key: "keyClosed", value: 0 });
  const dOpen = evaluate(openKey);
  assert.equal(dOpen.deflectionDiv, 0);
  assert.equal(dOpen.faults.length, 0);
  assert.equal(dOpen.canLog, false);
  assert.ok(dOpen.advisories.length >= 1);
});

test("captureReading and summarize handle empty, null, undefined, single, enveloped, and series fits", () => {
  assert.deepEqual(summarize([]).items, []);
  assert.deepEqual(summarize(null).items, []);
  assert.deepEqual(summarize(undefined).items, []);

  const row1 = captureReading(createInitialState({ modeIndex: 0, r1Ohm: 10, r2Ohm: 15, knownResistance: 10, balanceLength: 50 }));
  const row2 = captureReading(createInitialState({ modeIndex: 1, r1Ohm: 10, r2Ohm: 15, knownResistance: 15, balanceLength: 50 }));
  const row3 = captureReading(createInitialState({ modeIndex: 2, r1Ohm: 10, r2Ohm: 15, knownResistance: 15, balanceLength: 37.5 }));
  const row4 = captureReading(createInitialState({ modeIndex: 2, r1Ohm: 10, r2Ohm: 15, knownResistance: 25, balanceLength: 50 }));
  const row5 = captureReading(createInitialState({ modeIndex: 2, r1Ohm: 10, r2Ohm: 15, knownResistance: 30, balanceLength: 54.5 }));

  assert.ok(row1 && row2 && row3 && row4 && row5);
  const single = summarize(row4);
  assert.equal(single.values.trials, 1);
  assert.ok(Math.abs(single.values.R_s_exp_ohm - 25) <= 1e-3);

  const wrapped = summarize([{ values: row3 }, { values: row4 }]);
  assert.equal(wrapped.values.trials, 2);
  assert.ok(wrapped.values.X_fit_ohm > 24.5 && wrapped.values.X_fit_ohm < 25.5);

  const all = summarize([row1, row2, row3, row4, row5]);
  assert.equal(all.values.trials, 5);
  assert.equal(all.values.R1_mean_ohm, 10);
  assert.equal(all.values.R2_mean_ohm, 15);
  assert.equal(all.values.R_s_theo_ohm, 25);
  assert.ok(Math.abs(all.values.R_s_exp_ohm - 25) < 0.1);
  assert.ok(all.values.percent_error < 0.5);
  assert.ok(all.fit.r2 > 0.999);
});
