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
  assert.equal(state.frequencyHz, 512);
  assert.equal(state.l1Cm, 16.5);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("speed formula v = 2*nu*(l2-l1) in SI metres", () => {
  const state = createInitialState({ frequencyHz: 512, l1Cm: 16.5, l2Cm: 51.0, missedFirstHarmonic: 0, tuningForkTouching: 0 });
  const derived = evaluate(state);
  const l1M = 16.5 / 100;
  const l2M = 51.0 / 100;
  const expected = 2 * 512 * (l2M - l1M);
  assert.ok(Math.abs(derived.speedMPerS - expected) < 1e-1);
  assert.ok(Math.abs(derived.speedMPerS - 353.3) < 0.1);
});

test("end correction computed in SI then converted to cm", () => {
  const state = createInitialState({ l1Cm: 16.5, l2Cm: 51.0 });
  const derived = evaluate(state);
  const l1M = 16.5 / 100;
  const l2M = 51.0 / 100;
  const expectedM = (l2M - 3 * l1M) / 2;
  const expectedCm = expectedM * 100;
  assert.ok(Math.abs(derived.endCorrectionCm - expectedCm) < 1e-6);
  assert.ok(Math.abs(derived.endCorrectionCm - 0.75) < 1e-6);
  assert.ok(Math.abs(derived.endCorrectionM - expectedM) < 1e-9);
});

test("SI intermediate keys are present and consistent", () => {
  const derived = evaluate(createInitialState({ frequencyHz: 384, l1Cm: 22.0, l2Cm: 68.0 }));
  assert.ok(Number.isFinite(derived.lengthDifferenceM));
  assert.ok(Number.isFinite(derived.endCorrectionM));
  const expectedDiffM = (68.0 - 22.0) / 100;
  assert.ok(Math.abs(derived.lengthDifferenceM - expectedDiffM) < 1e-9);
  assert.ok(Math.abs(derived.speedMPerS - 2 * 384 * expectedDiffM) < 1e-1);
});

test("nonpositive length difference yields finite values and invalid fault", () => {
  const state = createInitialState({ l1Cm: 40, l2Cm: 20 });
  const derived = evaluate(state);
  assert.ok(Number.isFinite(derived.speedMPerS));
  assert.ok(Number.isFinite(derived.endCorrectionCm));
  assert.equal(derived.speedMPerS, 0);
  assert.ok(derived.invalidLength);
  assert.ok(derived.faults.some((fault) => fault.code === "invalid_resonance_lengths"));
  assert.equal(derived.canLog, false);
  assert.equal(computeObservationRow(state), null);
});

test("equal lengths also triggers invalid fault", () => {
  const derived = evaluate(createInitialState({ l1Cm: 30, l2Cm: 30 }));
  assert.ok(derived.invalidLength);
  assert.ok(derived.faults.some((fault) => fault.code === "invalid_resonance_lengths"));
  assert.ok(Number.isFinite(derived.speedMPerS));
});

test("boundary values clamp", () => {
  let state = createInitialState({ frequencyHz: 100, l1Cm: 0, l2Cm: 999 });
  state = step(state, { type: "set", key: "frequencyHz", value: 100 });
  state = step(state, { type: "set", key: "l1Cm", value: 0 });
  state = step(state, { type: "set", key: "l2Cm", value: 999 });
  const derived = evaluate(state);
  assert.equal(state.frequencyHz, 256);
  assert.equal(state.l1Cm, 1);
  assert.equal(state.l2Cm, 120);
  assert.ok(Number.isFinite(derived.speedMPerS));
  assert.ok(Number.isFinite(derived.endCorrectionCm));
});

test("missed first harmonic fault triggers and clears", () => {
  let state = createInitialState({ missedFirstHarmonic: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "missed_first_harmonic"));
  assert.ok(evaluateFaults(state).some((fault) => fault.code === "missed_first_harmonic"));
  state = step(state, { type: "set", key: "missedFirstHarmonic", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "missed_first_harmonic"));
});

test("tuning fork touching fault triggers and clears", () => {
  let state = createInitialState({ tuningForkTouching: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "tuning_fork_touching_tube_rim"));
  state = step(state, { type: "set", key: "tuningForkTouching", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "tuning_fork_touching_tube_rim"));
});

test("invalid length fault clears when lengths become valid", () => {
  let state = createInitialState({ l1Cm: 40, l2Cm: 20 });
  assert.ok(evaluate(state).faults.some((fault) => fault.code === "invalid_resonance_lengths"));
  state = step(state, { type: "set", key: "l2Cm", value: 80 });
  const derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "invalid_resonance_lengths"));
  assert.ok(derived.canLog);
});

test("resetFaults clears declared faults but not invalid length", () => {
  let state = createInitialState({ missedFirstHarmonic: 1, tuningForkTouching: 1 });
  assert.equal(evaluate(state).faults.length, 2);
  state = step(state, { type: "resetFaults" });
  assert.equal(evaluate(state).faults.length, 0);
  assert.equal(state.missedFirstHarmonic, 0);
  assert.equal(state.tuningForkTouching, 0);
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ missedFirstHarmonic: 1 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate and includes all required keys", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.speedMPerS, derived.speedMPerS);
  const required = ["frequencyHz", "l1Cm", "l2Cm", "speedMPerS", "endCorrectionCm"];
  for (const key of required) {
    assert.ok(Object.hasOwn(row, key), `row missing key ${key}`);
  }
  // graph x_key=frequencyHz, y_key=speedMPerS
  assert.ok(Object.hasOwn(row, "frequencyHz"));
  assert.ok(Object.hasOwn(row, "speedMPerS"));
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("summarize with empty array returns empty shape", () => {
  const summary = summarize([]);
  assert.deepEqual(summary, { items: [], values: {} });
});

test("summarize with non-array input returns empty shape", () => {
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize({}), { items: [], values: {} });
  assert.deepEqual(summarize("nope"), { items: [], values: {} });
});

test("summarize accepts host form { values: row }", () => {
  const row1 = captureReading(createInitialState({ frequencyHz: 512, l1Cm: 16.5, l2Cm: 51.0 }));
  const row2 = captureReading(createInitialState({ frequencyHz: 384, l1Cm: 22.0, l2Cm: 68.0 }));
  const summary = summarize([{ values: row1 }, { values: row2 }]);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length >= 1);
  assert.equal(typeof summary.values, "object");
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.speedMPerS));
  assert.ok(Number.isFinite(summary.values.endCorrectionCm));
  assert.ok(Number.isFinite(summary.values.mean));
  assert.ok(Number.isFinite(summary.values.range));
});

test("summarize accepts legacy raw rows", () => {
  const row1 = captureReading(createInitialState({ frequencyHz: 512, l1Cm: 16.5, l2Cm: 51.0 }));
  const row2 = captureReading(createInitialState({ frequencyHz: 384, l1Cm: 22.0, l2Cm: 68.0 }));
  const summary = summarize([row1, row2]);
  assert.ok(summary.items.length >= 1);
  assert.equal(summary.values.trials, 2);
  const expectedMeanSpeed = (row1.speedMPerS + row2.speedMPerS) / 2;
  assert.ok(Math.abs(summary.values.speedMPerS - expectedMeanSpeed) < 1e-6);
});

test("summarize mixed host and legacy forms", () => {
  const row1 = captureReading(createInitialState({ frequencyHz: 512, l1Cm: 16.5, l2Cm: 51.0 }));
  const row2 = captureReading(createInitialState({ frequencyHz: 384, l1Cm: 22.0, l2Cm: 68.0 }));
  const summary = summarize([{ values: row1 }, row2]);
  assert.equal(summary.values.trials, 2);
  assert.ok(summary.items.length >= 1);
});

test("summarize filters rows without finite derived values", () => {
  const summary = summarize([{ foo: "bar" }, { values: null }, 42]);
  assert.deepEqual(summary, { items: [], values: {} });
});

test("summarize single trial produces range of zero", () => {
  const row = captureReading(createInitialState());
  const summary = summarize([{ values: row }]);
  assert.equal(summary.values.trials, 1);
  assert.equal(summary.values.range_speedMPerS, 0);
  assert.equal(summary.values.range_endCorrectionCm, 0);
});
