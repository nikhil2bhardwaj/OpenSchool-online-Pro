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

const G = CONSTANTS.GRAVITY_M_S2.value;

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.ballRadiusMm, 2);
  assert.equal(state.terminalVelocityCmS, 5);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("viscosity formula uses exact SI equation with CONSTANTS", () => {
  const state = createInitialState({ ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 });
  const derived = evaluate(state);
  const r = 0.002; // m
  const v = 0.05; // m/s
  const expected = (2 * r * r * (7800 - 1000) * G) / (9 * v);
  assert.ok(Math.abs(derived.viscosityPaS - expected) < 1e-4);
  // SI aliases also present.
  assert.equal(derived.ballRadiusM, 0.002);
  assert.equal(derived.terminalVelocityMPerS, 0.05);
  assert.equal(derived.densityDifferenceKgM3, 6800);
});

test("observation row includes all spec columns and graph keys", () => {
  const state = createInitialState();
  const row = computeObservationRow(state);
  assert.ok(row);
  const required = ["ballRadiusMm", "ballDensityKgM3", "fluidDensityKgM3", "terminalVelocityCmS", "viscosityPaS"];
  for (const key of required) {
    assert.ok(Object.hasOwn(row, key), `missing key ${key}`);
  }
  // Graph x_key and y_key.
  assert.ok(Object.hasOwn(row, "terminalVelocityCmS"));
  assert.ok(Object.hasOwn(row, "viscosityPaS"));
});

test("boundary values clamp", () => {
  let state = createInitialState({ ballRadiusMm: 9, ballDensityKgM3: 100, fluidDensityKgM3: 9999, terminalVelocityCmS: 0 });
  state = step(state, { type: "set", key: "ballRadiusMm", value: 9 });
  state = step(state, { type: "set", key: "ballDensityKgM3", value: 100 });
  state = step(state, { type: "set", key: "fluidDensityKgM3", value: 9999 });
  state = step(state, { type: "set", key: "terminalVelocityCmS", value: 0 });
  const derived = evaluate(state);
  assert.equal(state.ballRadiusMm, 5);
  assert.equal(state.ballDensityKgM3, 2000);
  assert.equal(state.fluidDensityKgM3, 1300);
  assert.equal(state.terminalVelocityCmS, 1);
  assert.ok(Number.isFinite(derived.viscosityPaS));
});

test("wall effect fault triggers and clears", () => {
  let state = createInitialState({ wallEffect: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "wall_effect_near_jar_edge"));
  assert.equal(derived.canLog, false);
  state = step(state, { type: "set", key: "wallEffect", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((f) => f.code === "wall_effect_near_jar_edge"));
  assert.equal(derived.canLog, true);
});

test("measured too early fault triggers and clears", () => {
  let state = createInitialState({ measuredTooEarly: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "measured_before_terminal_velocity"));
  state = step(state, { type: "set", key: "measuredTooEarly", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((f) => f.code === "measured_before_terminal_velocity"));
});

test("resetFaults clears all faults", () => {
  let state = createInitialState({ wallEffect: 1, measuredTooEarly: 1 });
  assert.equal(evaluate(state).faults.length, 2);
  state = step(state, { type: "resetFaults" });
  assert.equal(evaluate(state).faults.length, 0);
});

test("evaluateFaults returns array", () => {
  const state = createInitialState({ wallEffect: 1 });
  const faults = evaluateFaults(state);
  assert.ok(Array.isArray(faults));
  assert.equal(faults.length, 1);
});

test("density difference is always positive after clamping", () => {
  // evaluate() clamps ballDensity to [2000, 8000] and fluidDensity to [800, 1300],
  // so the density difference is always at least 700 kg/m^3 (positive).
  // The non_positive_density_difference guard is defense-in-depth and unreachable
  // through the public API, but it protects against future bound changes.
  const state = createInitialState({ ballDensityKgM3: 1000, fluidDensityKgM3: 1200 });
  const derived = evaluate(state);
  // After clamping: ballDensity = 2000, fluidDensity = 1200, diff = 800 > 0.
  assert.ok(derived.densityDifferenceKgM3 > 0);
  assert.ok(Number.isFinite(derived.viscosityPaS));
  assert.equal(derived.canLog, true);
});

test("zero velocity denominator guard via evaluate on raw state", () => {
  // evaluate clamps terminalVelocityCmS to min 1, so v is never zero via
  // normal state. Test the guard by passing a state with NaN.
  const state = createInitialState({ terminalVelocityCmS: NaN });
  const derived = evaluate(state);
  // clampNumber falls back to 5 for NaN, so viscosity is still finite.
  assert.ok(Number.isFinite(derived.viscosityPaS));
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ wallEffect: 1 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.viscosityPaS, derived.viscosityPaS);
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("summarize handles empty array", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
});

test("summarize handles persisted { values: row } host form", () => {
  const row1 = computeObservationRow(createInitialState({ terminalVelocityCmS: 4 }));
  const row2 = computeObservationRow(createInitialState({ terminalVelocityCmS: 6 }));
  const summary = summarize([{ values: row1 }, { values: row2 }]);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.viscosityPaS));
  assert.ok(Number.isFinite(summary.values.mean_viscosityPaS));
  assert.ok(Number.isFinite(summary.values.range_viscosityPaS));
});

test("summarize handles legacy raw rows", () => {
  const row1 = computeObservationRow(createInitialState({ terminalVelocityCmS: 4 }));
  const row2 = computeObservationRow(createInitialState({ terminalVelocityCmS: 6 }));
  const summary = summarize([row1, row2]);
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.viscosityPaS));
});

test("summarize skips rows with null primary value", () => {
  const summary = summarize([{ values: { viscosityPaS: null, terminalVelocityCmS: 5 } }]);
  assert.ok(Array.isArray(summary.items));
  assert.equal(summary.values.viscosityPaS, undefined);
});

test("summarize returns empty for non-array/non-object input", () => {
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize(undefined), { items: [], values: {} });
  assert.deepEqual(summarize("not an array"), { items: [], values: {} });
});
