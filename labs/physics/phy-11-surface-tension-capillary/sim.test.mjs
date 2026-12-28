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

const RHO = CONSTANTS.WATER_DENSITY_KG_M3.value;
const G = CONSTANTS.GRAVITY_M_S2.value;

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.capillaryRadiusMm, 0.5);
  assert.equal(state.capillaryRiseCm, 3.0);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("surface tension formula uses exact SI equation with CONSTANTS", () => {
  const state = createInitialState({ capillaryRadiusMm: 1, capillaryRiseCm: 5, contactAngleDeg: 0, greasy: 0, airBubble: 0 });
  const derived = evaluate(state);
  const r = 0.001; // m
  const h = 0.05; // m
  const expected = (r * (h + r / 3) * RHO * G) / (2 * Math.cos(0));
  assert.ok(Math.abs(derived.surfaceTensionNm - expected) < 1e-4);
  // SI aliases also present.
  assert.equal(derived.capillaryRadiusM, 0.001);
  assert.equal(derived.capillaryRiseM, 0.05);
});

test("surface tension with nonzero contact angle", () => {
  const state = createInitialState({ capillaryRadiusMm: 1, capillaryRiseCm: 5, contactAngleDeg: 30 });
  const derived = evaluate(state);
  const r = 0.001;
  const h = 0.05;
  const theta = 30 * Math.PI / 180;
  const expected = (r * (h + r / 3) * RHO * G) / (2 * Math.cos(theta));
  assert.ok(Math.abs(derived.surfaceTensionNm - expected) < 1e-4);
});

test("observation row includes all spec columns and graph keys", () => {
  const state = createInitialState();
  const row = computeObservationRow(state);
  assert.ok(row);
  const required = ["capillaryRadiusMm", "capillaryRiseCm", "contactAngleDeg", "surfaceTensionNm"];
  for (const key of required) {
    assert.ok(Object.hasOwn(row, key), `missing key ${key}`);
  }
  // Graph x_key and y_key.
  assert.ok(Object.hasOwn(row, "capillaryRiseCm"));
  assert.ok(Object.hasOwn(row, "surfaceTensionNm"));
});

test("boundary values clamp", () => {
  let state = createInitialState({ capillaryRadiusMm: 9, capillaryRiseCm: 0, contactAngleDeg: 99 });
  state = step(state, { type: "set", key: "capillaryRadiusMm", value: 9 });
  state = step(state, { type: "set", key: "capillaryRiseCm", value: 0 });
  state = step(state, { type: "set", key: "contactAngleDeg", value: 99 });
  const derived = evaluate(state);
  assert.equal(state.capillaryRadiusMm, 2);
  assert.equal(state.capillaryRiseCm, 1);
  assert.equal(state.contactAngleDeg, 30);
  assert.ok(Number.isFinite(derived.surfaceTensionNm));
});

test("greasy fault triggers and clears", () => {
  let state = createInitialState({ greasy: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "greasy_capillary_high_contact_angle"));
  assert.equal(derived.canLog, false);
  state = step(state, { type: "set", key: "greasy", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((f) => f.code === "greasy_capillary_high_contact_angle"));
  assert.equal(derived.canLog, true);
});

test("air bubble fault triggers and clears", () => {
  let state = createInitialState({ airBubble: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "air_bubble_trapped_column"));
  state = step(state, { type: "set", key: "airBubble", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((f) => f.code === "air_bubble_trapped_column"));
});

test("resetFaults clears all faults", () => {
  let state = createInitialState({ greasy: 1, airBubble: 1 });
  assert.equal(evaluate(state).faults.length, 2);
  state = step(state, { type: "resetFaults" });
  assert.equal(evaluate(state).faults.length, 0);
});

test("evaluateFaults returns array", () => {
  const state = createInitialState({ greasy: 1 });
  const faults = evaluateFaults(state);
  assert.ok(Array.isArray(faults));
  assert.equal(faults.length, 1);
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ greasy: 1 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.surfaceTensionNm, derived.surfaceTensionNm);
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
  const row1 = computeObservationRow(createInitialState({ capillaryRadiusMm: 1, capillaryRiseCm: 4 }));
  const row2 = computeObservationRow(createInitialState({ capillaryRadiusMm: 1, capillaryRiseCm: 6 }));
  const summary = summarize([{ values: row1 }, { values: row2 }]);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.surfaceTensionNm));
  assert.ok(Number.isFinite(summary.values.mean_surfaceTensionNm));
  assert.ok(Number.isFinite(summary.values.range_surfaceTensionNm));
});

test("summarize handles legacy raw rows", () => {
  const row1 = computeObservationRow(createInitialState({ capillaryRadiusMm: 1, capillaryRiseCm: 4 }));
  const row2 = computeObservationRow(createInitialState({ capillaryRadiusMm: 1, capillaryRiseCm: 6 }));
  const summary = summarize([row1, row2]);
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.surfaceTensionNm));
});

test("summarize skips rows with null primary value", () => {
  const summary = summarize([{ values: { surfaceTensionNm: null, capillaryRiseCm: 5 } }]);
  // No valid surface tension, but rise is valid so items may still exist.
  assert.ok(Array.isArray(summary.items));
  assert.equal(summary.values.surfaceTensionNm, undefined);
});

test("summarize returns empty for non-array/non-object input", () => {
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize(undefined), { items: [], values: {} });
  assert.deepEqual(summarize("not an array"), { items: [], values: {} });
});
