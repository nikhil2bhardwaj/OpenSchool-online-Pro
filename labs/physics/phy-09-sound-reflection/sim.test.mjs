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

const LC = CONSTANTS.PROTRACTOR_LEAST_COUNT_DEG.value;

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.angleIncidenceDeg, 45);
  assert.equal(state.angleReflectionDeg, 45);
  assert.equal(state.bafflePresent, 1);
  assert.equal(state.directLeakage, 0);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("protractor least count constant matches spec", () => {
  assert.equal(LC, 1);
  assert.equal(CONSTANTS.PROTRACTOR_LEAST_COUNT_DEG.unit, "deg");
});

test("angle difference formula |i - r|", () => {
  const state = createInitialState({ angleIncidenceDeg: 30, angleReflectionDeg: 30, bafflePresent: 1, directLeakage: 0 });
  const d = evaluate(state);
  assert.equal(d.angleDifferenceDeg, 0);
  const state2 = createInitialState({ angleIncidenceDeg: 45, angleReflectionDeg: 30 });
  const d2 = evaluate(state2);
  assert.equal(d2.angleDifferenceDeg, 15);
});

test("angle difference resolved to protractor least count", () => {
  const state = createInitialState({ angleIncidenceDeg: 45.4, angleReflectionDeg: 30.2 });
  const d = evaluate(state);
  // |45.4 - 30.2| = 15.2, resolved to nearest LC (1 deg) = 15
  assert.equal(d.angleDifferenceResolvedDeg, 15);
  assert.equal(d.protractorLeastCountDeg, LC);
});

test("boundary values clamp", () => {
  let state = createInitialState({ angleIncidenceDeg: -10, angleReflectionDeg: 200 });
  state = step(state, { type: "set", key: "angleIncidenceDeg", value: -10 });
  state = step(state, { type: "set", key: "angleReflectionDeg", value: 200 });
  assert.equal(state.angleIncidenceDeg, 0);
  assert.equal(state.angleReflectionDeg, 90);
  const d = evaluate(state);
  assert.ok(Number.isFinite(d.angleDifferenceDeg));
  assert.equal(d.angleDifferenceDeg, 90);
});

test("direct leakage fault triggers and clears (baffle absent)", () => {
  let state = createInitialState({ bafflePresent: 0 });
  let faults = evaluateFaults(state);
  assert.ok(faults.some((f) => f.code === "direct_sound_leakage_without_baffle"));
  state = step(state, { type: "set", key: "bafflePresent", value: 1 });
  faults = evaluateFaults(state);
  assert.ok(!faults.some((f) => f.code === "direct_sound_leakage_without_baffle"));
});

test("direct leakage fault triggers and clears (leakage flag)", () => {
  let state = createInitialState({ directLeakage: 1 });
  let faults = evaluateFaults(state);
  assert.ok(faults.some((f) => f.code === "direct_sound_leakage_without_baffle"));
  state = step(state, { type: "resetFaults" });
  faults = evaluateFaults(state);
  assert.ok(!faults.some((f) => f.code === "direct_sound_leakage_without_baffle"));
});

test("computeObservationRow includes all spec columns and graph keys", () => {
  const state = createInitialState();
  const row = computeObservationRow(state);
  assert.ok(row);
  // spec observation_table columns
  for (const key of ["angleIncidenceDeg", "angleReflectionDeg", "angleDifferenceDeg"]) {
    assert.ok(Object.hasOwn(row, key), `missing column ${key}`);
  }
  // graph x_key=angleIncidenceDeg, y_key=angleReflectionDeg (already covered)
  assert.ok(Object.hasOwn(row, "angleIncidenceDeg"));
  assert.ok(Object.hasOwn(row, "angleReflectionDeg"));
  // least-count metadata
  assert.ok(Object.hasOwn(row, "angleDifferenceResolvedDeg"));
  assert.ok(Object.hasOwn(row, "protractorLeastCountDeg"));
});

test("computeObservationRow returns null when blocked by fault", () => {
  const state = createInitialState({ bafflePresent: 0 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const d = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.angleDifferenceDeg, d.angleDifferenceDeg);
  assert.equal(row.angleIncidenceDeg, d.angleIncidenceDeg);
});

test("summarize handles persisted {values: row} host form", () => {
  const row1 = captureReading(createInitialState({ angleIncidenceDeg: 30, angleReflectionDeg: 30 }));
  const row2 = captureReading(createInitialState({ angleIncidenceDeg: 45, angleReflectionDeg: 45 }));
  const summary = summarize([{ values: row1 }, { values: row2 }]);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.equal(summary.values.angleDifferenceDeg, 0);
  assert.equal(summary.values.angleIncidenceDeg, 37.5);
  assert.equal(summary.values.angleReflectionDeg, 37.5);
});

test("summarize handles legacy raw rows", () => {
  const row1 = { angleIncidenceDeg: 30, angleReflectionDeg: 30, angleDifferenceDeg: 0 };
  const row2 = { angleIncidenceDeg: 45, angleReflectionDeg: 40, angleDifferenceDeg: 5 };
  const summary = summarize([row1, row2]);
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.equal(summary.values.angleDifferenceDeg, 2.5);
  assert.ok(summary.values.range_angleDifferenceDeg > 0);
});

test("summarize handles mixed host and legacy forms", () => {
  const row1 = captureReading(createInitialState({ angleIncidenceDeg: 30, angleReflectionDeg: 30 }));
  const legacy = { angleIncidenceDeg: 45, angleReflectionDeg: 40, angleDifferenceDeg: 5 };
  const summary = summarize([{ values: row1 }, legacy]);
  assert.equal(summary.values.trials, 2);
  assert.ok(summary.items.length > 0);
});

test("summarize empty array returns empty items and values", () => {
  const summary = summarize([]);
  assert.deepEqual(summary, { items: [], values: {} });
});

test("summarize non-array / null input is safe", () => {
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize(undefined), { items: [], values: {} });
  assert.deepEqual(summarize("not an array"), { items: [], values: {} });
});

test("step with numeric action is safe and immutable", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("step set clamps and toggles work", () => {
  let state = createInitialState();
  state = step(state, { type: "set", key: "angleIncidenceDeg", value: 120 });
  assert.equal(state.angleIncidenceDeg, 90);
  state = step(state, { type: "set", key: "angleIncidenceDeg", value: -5 });
  assert.equal(state.angleIncidenceDeg, 0);
  state = step(state, { type: "toggle", key: "directLeakage" });
  assert.equal(state.directLeakage, 1);
});

test("intensity peaks at r = i and weakens with mismatch", () => {
  const d0 = evaluate(createInitialState({ angleIncidenceDeg: 45, angleReflectionDeg: 45 }));
  assert.equal(d0.intensityPct, 100);
  assert.equal(d0.lawVerified, true);
  assert.equal(d0.angleMismatchWarning, false);
  const d1 = evaluate(createInitialState({ angleIncidenceDeg: 0, angleReflectionDeg: 90 }));
  assert.ok(d1.intensityPct < 1, "intensity should be near 0 at 90 deg mismatch");
  assert.ok(d1.faults.some((f) => f.code === "off_reflection_angle_weak_signal"));
});

test("off-reflection fault triggers and clears via resetFaults", () => {
  let state = createInitialState({ angleIncidenceDeg: 45, angleReflectionDeg: 10 });
  assert.ok(evaluateFaults(state).some((f) => f.code === "off_reflection_angle_weak_signal"));
  state = step(state, { type: "resetFaults" });
  assert.ok(!evaluateFaults(state).some((f) => f.code === "off_reflection_angle_weak_signal"));
  assert.equal(state.angleReflectionDeg, 45);
});

test("evaluate({}) is zero-fault and summarizes empty safely", () => {
  const d = evaluate({});
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize([]), { items: [], values: {} });
});