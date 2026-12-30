import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSTANTS,
  createInitialState,
  step,
  evaluate,
  evaluateFaults,
  captureReading,
  computeObservationRow,
  summarize
} from "./sim.js";

const G = 9.8;

test("initial state is valid, SI-synced, and immutable", () => {
  const state = createInitialState();
  assert.equal(state.stringLength, 80);
  assert.equal(state.stringLengthM, 0.8);
  assert.equal(state.bobRadius, 1.2);
  assert.equal(state.bobRadiusM, 0.012);
  assert.equal(state.includeBobRadius, 1);
  assert.equal(state.amplitudeDeg, 10);
  assert.equal(state.conical, 0);
  assert.equal(state.measuredTime20, 36);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("createInitialState accepts SI config and clamps/snaps cm config", () => {
  const si = createInitialState({ stringLengthM: 0.9, bobRadiusM: 0.015, measuredTime20: 38.2 });
  assert.equal(si.stringLength, 90);
  assert.equal(si.stringLengthM, 0.9);
  assert.equal(si.bobRadius, 1.5);
  assert.equal(si.bobRadiusM, 0.015);
  assert.equal(si.measuredTime20, 38.2);

  const snapped = createInitialState({ stringLength: 80.07, bobRadius: 1.24, amplitudeDeg: 10.6, measuredTime20: 36.04 });
  assert.equal(snapped.stringLength, 80.1);
  assert.equal(snapped.bobRadius, 1.2);
  assert.equal(snapped.amplitudeDeg, 11);
  assert.equal(snapped.measuredTime20, 36);

  const bad = createInitialState({ stringLength: "oops", bobRadius: null, measuredTime20: undefined });
  assert.equal(bad.stringLength, 80);
  assert.equal(bad.bobRadius, 1.2);
  assert.equal(bad.measuredTime20, 36);
});

test("step sets cm and SI keys in lockstep with symmetric step snapping", () => {
  let state = createInitialState();
  state = step(state, { type: "set", key: "stringLength", value: 90.04 });
  assert.equal(state.stringLength, 90);
  assert.equal(state.stringLengthM, 0.9);
  state = step(state, { type: "set", key: "stringLength", value: 90.06 });
  assert.equal(state.stringLength, 90.1);
  assert.equal(state.stringLengthM, 0.901);
  state = step(state, { type: "set", key: "stringLengthM", value: 0.755 });
  assert.equal(state.stringLengthM, 0.755);
  assert.equal(state.stringLength, 75.5);
  state = step(state, { type: "set", key: "bobRadiusM", value: 0.016 });
  assert.equal(state.bobRadius, 1.6);
  assert.equal(state.bobRadiusM, 0.016);
  state = step(state, { type: "set", key: "measuredTime20", value: 40.04 });
  assert.equal(state.measuredTime20, 40);
  state = step(state, { type: "set", key: "amplitudeDeg", value: 12.4 });
  assert.equal(state.amplitudeDeg, 12);
});

test("t20 couples to effective length and respects optional timing error", () => {
  const base = createInitialState();
  assert.equal(base.timingErrorS, 0);
  const longer = step(base, { type: "set", key: "stringLength", value: 90 });
  assert.equal(longer.stringLength, 90);
  const expected20 = 20 * 2 * Math.PI * Math.sqrt((0.9 + longer.bobRadius / 100) / G);
  assert.ok(Math.abs(longer.measuredTime20 - Math.round(expected20 * 10) / 10) < 1e-9, `t20 ${longer.measuredTime20} vs ${expected20}`);
  assert.ok(longer.measuredTime20 > base.measuredTime20);

  const delayed = step(longer, { type: "set", key: "timingErrorS", value: 0.2 });
  assert.equal(delayed.timingErrorS, 0.2);
  assert.ok(Math.abs(delayed.measuredTime20 - (longer.measuredTime20 + 0.2)) < 1e-9);

  const omitted = step(longer, { type: "toggle", key: "includeBobRadius" });
  assert.equal(omitted.includeBobRadius, 0);
  assert.ok(omitted.measuredTime20 < longer.measuredTime20);

  const manual = step(omitted, { type: "set", key: "measuredTime20", value: 37.26 });
  assert.equal(manual.measuredTime20, 37.3);
  assert.equal(manual.stringLength, 90);
});

test("step guards null/invalid actions and unknown keys", () => {
  const state = createInitialState();
  const fromNull = step(null, { type: "reset" });
  assert.equal(fromNull.stringLength, 80);
  assert.equal(fromNull.stringLengthM, 0.8);
  assert.deepEqual(fromNull, state);
  const numeric = step(state, 0.016);
  assert.notEqual(numeric, state);
  assert.deepEqual(numeric, state);
  const unknown = step(state, { type: "set", key: "notAKey", value: 1 });
  assert.deepEqual(unknown, state);
  const unknownAction = step(state, { type: "nope" });
  assert.deepEqual(unknownAction, state);
});

test("effective length includes bob radius in both units", () => {
  const state = createInitialState({ stringLength: 80, bobRadius: 1.2, includeBobRadius: 1, measuredTime20: 36 });
  const derived = evaluate(state);
  assert.equal(derived.effectiveLengthCm, 81.2);
  assert.ok(Math.abs(derived.effectiveLengthM - 0.812) < 1e-9);
  assert.ok(Math.abs(derived.periodS - 1.8) < 1e-9);
  const excluded = evaluate({ ...state, includeBobRadius: 0 });
  assert.equal(excluded.effectiveLengthCm, 80);
});

test("g formula matches SI and CGS calculation with tolerance", () => {
  const state = createInitialState({ stringLength: 80, bobRadius: 1.2, includeBobRadius: 1, measuredTime20: 36 });
  const derived = evaluate(state);
  const L = 0.812;
  const T = 1.8;
  const expectedSI = 4 * Math.PI ** 2 * L / (T * T);
  assert.ok(Math.abs(derived.gMPerS2 - expectedSI) < 1e-4);
  assert.ok(Math.abs(derived.gCmS2 - expectedSI * 100) < 1e-1);
  assert.ok(Math.abs(derived.gMPerS2 * 100 - derived.gCmS2) < 0.2);
  assert.ok(Math.abs(derived.periodSquaredS2 - T * T) < 1e-9);
});

test("expected period, expected time for 20 oscillations, and second's pendulum use g = 9.8 m/s^2", () => {
  const derived = evaluate(createInitialState({ stringLength: 80, bobRadius: 1.2, includeBobRadius: 1, measuredTime20: 36 }));
  const expectedT = 2 * Math.PI * Math.sqrt(0.812 / G);
  assert.ok(Math.abs(derived.expectedPeriodS - expectedT) < 5e-4);
  assert.ok(Math.abs(derived.expectedTime20S - expectedT * 20) < 5e-2);
  assert.ok(Math.abs(derived.secondsPendulumLengthM - G / Math.PI ** 2) < 5e-5);
  assert.ok(Math.abs(derived.secondsPendulumLengthCm - (G / Math.PI ** 2) * 100) < 5e-2);
  assert.ok(Math.abs(derived.secondsPendulumLengthCm - 99.3) < 0.05);
});

test("finite-amplitude correction is zero at small amplitude and active above 15 degrees", () => {
  const small = evaluate(createInitialState({ amplitudeDeg: 15 }));
  assert.equal(small.finiteAmpDeltaFactor, 0);
  assert.equal(small.finiteAmpCorrectionPct, 0);
  assert.equal(small.correctedPeriodS, small.expectedPeriodS);
  assert.ok(!small.faults.some((f) => f.code === "large_amplitude_non_shm"));

  const large = evaluate(createInitialState({ amplitudeDeg: 20 }));
  const theta = (20 * Math.PI) / 180;
  const expectedFactor = theta ** 2 / 16;
  assert.ok(Math.abs(large.finiteAmpDeltaFactor - expectedFactor) < 5e-5);
  assert.ok(Math.abs(large.finiteAmpCorrectionPct - expectedFactor * 100) < 5e-3);
  assert.ok(large.correctedPeriodS > large.expectedPeriodS);
  assert.ok(Math.abs(large.correctedPeriodS - large.expectedPeriodS * (1 + expectedFactor)) < 5e-4);
});

test("boundary values clamp", () => {
  let state = createInitialState({ stringLength: 1, bobRadius: 9, amplitudeDeg: 1, measuredTime20: 1 });
  state = step(state, { type: "set", key: "stringLength", value: 1 });
  state = step(state, { type: "set", key: "bobRadius", value: 9 });
  state = step(state, { type: "set", key: "amplitudeDeg", value: 1 });
  state = step(state, { type: "set", key: "measuredTime20", value: 1 });
  const derived = evaluate(state);
  assert.equal(state.stringLength, 60);
  assert.equal(state.bobRadius, 2);
  assert.equal(state.amplitudeDeg, 5);
  assert.equal(state.measuredTime20, 20);
  assert.ok(Number.isFinite(derived.gCmS2));
  assert.ok(Number.isFinite(derived.gMPerS2));
  assert.equal(derived.canLog, true);
});

test("evaluate({}) returns clean default with finite derived values", () => {
  const derived = evaluate({});
  assert.deepEqual(derived.faults, []);
  assert.equal(derived.canLog, true);
  assert.equal(derived.logBlockReason, "");
  assert.equal(derived.stringLengthCm, 80);
  assert.ok(Number.isFinite(derived.gMPerS2));
  assert.ok(derived.expectedPeriodS > 0);
});

test("minimum time boundary keeps g finite", () => {
  const state = createInitialState({ measuredTime20: 20 });
  const derived = evaluate(state);
  assert.ok(Number.isFinite(derived.gMPerS2));
  assert.ok(Number.isFinite(derived.gCmS2));
  assert.ok(derived.gMPerS2 > 0);
  assert.equal(derived.canLog, true);
});

test("amplitude fault triggers and clears", () => {
  let state = createInitialState({ amplitudeDeg: 20 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "large_amplitude_non_shm"));
  assert.equal(derived.canLog, false);
  assert.ok(derived.logBlockReason.length > 0);
  state = step(state, { type: "set", key: "amplitudeDeg", value: 10 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "large_amplitude_non_shm"));
  assert.deepEqual(evaluateFaults(state), []);
  assert.equal(derived.canLog, true);
});

test("conical fault triggers and clears", () => {
  let state = createInitialState({ conical: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "conical_swing_spin"));
  state = step(state, { type: "toggle", key: "conical" });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "conical_swing_spin"));
});

test("forgot bob radius fault triggers and clears", () => {
  let state = createInitialState({ includeBobRadius: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "forgot_bob_radius_in_length"));
  state = step(state, { type: "toggle", key: "includeBobRadius" });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "forgot_bob_radius_in_length"));
});

test("resetFaults clears all declared faults", () => {
  let state = createInitialState({ amplitudeDeg: 20, conical: 1, includeBobRadius: 0 });
  assert.equal(evaluateFaults(state).length, 3);
  state = step(state, { type: "resetFaults" });
  assert.deepEqual(evaluateFaults(state), []);
  assert.equal(evaluate(state).canLog, true);
  assert.equal(state.amplitudeDeg, 10);
  assert.equal(state.conical, 0);
  assert.equal(state.includeBobRadius, 1);
});

test("reset action rebuilds defaults with optional config", () => {
  let state = createInitialState({ stringLength: 70, measuredTime20: 33.8, conical: 1 });
  state = step(state, { type: "reset" });
  assert.equal(state.stringLength, 80);
  assert.equal(state.measuredTime20, 36);
  assert.equal(state.conical, 0);
  const custom = step(state, { type: "reset", config: { stringLength: 90, measuredTime20: 38.2 } });
  assert.equal(custom.stringLength, 90);
  assert.equal(custom.measuredTime20, 38.2);
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ amplitudeDeg: 20 });
  assert.equal(computeObservationRow(state), null);
  assert.equal(captureReading(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading includes every spec observation column and graph key", () => {
  const state = createInitialState();
  const row = captureReading(state);
  for (const key of [
    "stringLengthCm", "bobRadiusCm", "effectiveLengthCm", "time20S",
    "periodS", "periodSquaredS2", "gCmS2"
  ]) {
    assert.ok(Object.hasOwn(row, key), `missing ${key}`);
    assert.ok(Number.isFinite(row[key]), `${key} must be finite`);
  }
  assert.ok(Number.isFinite(row.effectiveLengthM));
  assert.ok(Number.isFinite(row.gMPerS2));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.gCmS2, derived.gCmS2);
  assert.equal(row.periodSquaredS2, derived.periodSquaredS2);
  assert.equal(row.gMPerS2, derived.gMPerS2);
});

test("summarize handles persisted {values} trials and computes OLS L-T^2 fit", () => {
  const trials = [
    { values: captureReading(createInitialState({ stringLength: 80, bobRadius: 1.2, measuredTime20: 36 })) },
    { values: captureReading(createInitialState({ stringLength: 90, bobRadius: 1.2, measuredTime20: 38.2 })) },
    { values: captureReading(createInitialState({ stringLength: 70, bobRadius: 1.2, measuredTime20: 33.8 })) }
  ];
  const summary = summarize(trials);
  assert.ok(Array.isArray(summary.items));
  assert.equal(summary.values.trials, 3);
  assert.ok(Number.isFinite(summary.values.g));
  assert.ok(Number.isFinite(summary.values.mean_gMPerS2));
  assert.ok(Number.isFinite(summary.values.mean_effectiveLengthCm));
  assert.ok(summary.values.range_effectiveLengthCm > 0);

  const fit = summary.values.fit;
  assert.ok(fit, "expected OLS fit for distinct lengths");
  assert.ok(Number.isFinite(fit.slope) && fit.slope > 0);
  assert.ok(Number.isFinite(fit.intercept));
  assert.ok(fit.r2 >= 0 && fit.r2 <= 1);
  assert.ok(Number.isFinite(fit.gFromSlopeMPerS2));
  assert.ok(Math.abs(fit.gFromSlopeMPerS2 - (4 * Math.PI ** 2) / fit.slope) < 5e-3);
  assert.ok(Number.isFinite(fit.secondsPendulumLengthCm));

  // Verify slope directly against the trial rows
  const rows = trials.map((t) => t.values);
  const xs = rows.map((r) => r.effectiveLengthM);
  const ys = rows.map((r) => r.periodSquaredS2);
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxx += (xs[i] - meanX) * (ys[i] - meanY);
    sxy += (xs[i] - meanX) ** 2;
  }
  const expectedSlope = sxx / sxy;
  assert.ok(Math.abs(fit.slope - expectedSlope) < 1e-3);
  assert.equal(summary.values.gFromSlopeMPerS2, fit.gFromSlopeMPerS2);
  assert.equal(summary.values.secondsPendulumLengthCm, fit.secondsPendulumLengthCm);
  assert.ok(summary.items.some((item) => /slope/i.test(item.label)));
  assert.ok(summary.items.some((item) => /Second's pendulum/i.test(item.label)));
});

test("summarize returns no fit when all lengths are identical or only one trial exists", () => {
  const row = captureReading(createInitialState());
  const single = summarize([row, row]);
  assert.equal(single.values.trials, 2);
  assert.equal(single.values.fit, undefined);
  assert.equal(single.values.gFromSlopeMPerS2, undefined);
  assert.equal(single.values.secondsPendulumLengthCm, undefined);
});

test("summarize handles legacy raw rows", () => {
  const rows = [
    captureReading(createInitialState({ stringLength: 70, measuredTime20: 34 })),
    captureReading(createInitialState({ stringLength: 100, measuredTime20: 40 }))
  ];
  const summary = summarize(rows);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.g));
  const expectedMeanLength = (71.2 + 101.2) / 2;
  assert.ok(Math.abs(summary.values.mean_effectiveLengthCm - expectedMeanLength) < 1e-9);
  assert.ok(Number.isFinite(summary.values.gFromSlopeMPerS2));
});

test("summarize empty, null, and invalid inputs return empty summary", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
  assert.deepEqual(summarize(), { items: [], values: {} });
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize([null, 42, "bad"]), { items: [], values: {} });
});

test("summarize accepts a single raw row object", () => {
  const row = captureReading(createInitialState());
  const single = summarize(row);
  assert.equal(single.values.trials, 1);
  assert.ok(single.items.length >= 1);
  assert.ok(Number.isFinite(single.values.gMPerS2));
});

test("CONSTANTS exposes pi, oscillation count, gravity and gravity equation", () => {
  assert.equal(CONSTANTS.PI.value, Math.PI);
  assert.equal(CONSTANTS.OSCILLATION_COUNT.value, 20);
  assert.equal(CONSTANTS.GRAVITY_M_S2.value, 9.8);
  assert.equal(CONSTANTS.GRAVITY_EQUATION.value, "g = 4 * pi^2 * L_m / T_s^2");
});
