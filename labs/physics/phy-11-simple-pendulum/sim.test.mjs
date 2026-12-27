import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  step,
  evaluate,
  evaluateFaults,
  captureReading,
  computeObservationRow,
  summarize,
  CONSTANTS
} from "./sim.js";

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.stringLength, 80);
  assert.equal(state.includeBobRadius, 1);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("effective length includes bob radius", () => {
  const state = createInitialState({ stringLength: 80, bobRadius: 1.2, includeBobRadius: 1, measuredTime20: 36 });
  const derived = evaluate(state);
  assert.equal(derived.effectiveLengthCm, 81.2);
  assert.ok(Math.abs(derived.periodS - 1.8) < 1e-9);
});

test("g formula in cm/s^2 matches SI calculation", () => {
  const state = createInitialState({ stringLength: 80, bobRadius: 1.2, includeBobRadius: 1, measuredTime20: 36 });
  const derived = evaluate(state);
  const L = 81.2;
  const T = 1.8;
  const expectedCm = 4 * Math.PI ** 2 * L / (T * T);
  const expectedSI = 4 * Math.PI ** 2 * (L / 100) / (T * T);
  assert.ok(Math.abs(derived.gCmS2 - expectedCm) < 1e-1);
  assert.ok(Math.abs(derived.gMPerS2 - expectedSI) < 1e-4);
  assert.ok(Math.abs(derived.gMPerS2 * 100 - derived.gCmS2) < 0.2);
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
});

test("minimum time boundary keeps g finite", () => {
  // The clamp keeps measuredTime20 >= 20, so period is always positive.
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
  state = step(state, { type: "set", key: "amplitudeDeg", value: 10 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "large_amplitude_non_shm"));
  assert.deepEqual(evaluateFaults(state), []);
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
  assert.ok(evaluateFaults(state).length >= 3);
  state = step(state, { type: "resetFaults" });
  assert.deepEqual(evaluateFaults(state), []);
  assert.equal(evaluate(state).canLog, true);
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ amplitudeDeg: 20 });
  assert.equal(computeObservationRow(state), null);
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
  // graph x_key = effectiveLengthCm, y_key = periodSquaredS2
  assert.ok(Number.isFinite(row.effectiveLengthCm));
  assert.ok(Number.isFinite(row.periodSquaredS2));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.gCmS2, derived.gCmS2);
  assert.equal(row.periodSquaredS2, derived.periodSquaredS2);
  assert.equal(row.gMPerS2, derived.gMPerS2);
});

test("summarize handles persisted {values} trials", () => {
  const trials = [
    { values: captureReading(createInitialState({ stringLength: 80, measuredTime20: 36 })) },
    { values: captureReading(createInitialState({ stringLength: 90, measuredTime20: 38 })) }
  ];
  const summary = summarize(trials);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length >= 1);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.g));
  assert.ok(Number.isFinite(summary.values.mean_gMPerS2));
  assert.ok(Number.isFinite(summary.values.mean_effectiveLengthCm));
  assert.ok(Number.isFinite(summary.values.range_effectiveLengthCm));
  assert.ok(summary.values.range_effectiveLengthCm > 0);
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
});

test("summarize empty and invalid inputs return empty summary", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
  assert.deepEqual(summarize(), { items: [], values: {} });
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize([null, 42, "bad"]), { items: [], values: {} });
  const single = summarize(captureReading(createInitialState()));
  assert.equal(single.values.trials, 1);
  assert.ok(single.items.length >= 1);
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("CONSTANTS exposes pi and oscillation count", () => {
  assert.equal(CONSTANTS.PI.value, Math.PI);
  assert.equal(CONSTANTS.OSCILLATION_COUNT.value, 20);
});
