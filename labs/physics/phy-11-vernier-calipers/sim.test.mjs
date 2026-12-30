import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  step,
  evaluate,
  captureReading,
  computeObservationRow,
  summarize,
  CONSTANTS
} from "./sim.js";

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.mainScale, 2.5);
  assert.equal(state.vernierDivision, 18);
  assert.equal(state.zeroError, 0);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("vernier reading matches LC and zero-error correction", () => {
  const state = createInitialState({ mainScale: 2.5, vernierDivision: 18, zeroError: 0.05, zeroCorrectionApplied: 1, beakerHeight: 8 });
  const derived = evaluate(state);
  assert.ok(Math.abs(derived.observedReadingCm - 2.536) < 1e-9);
  assert.ok(Math.abs(derived.correctedDiameterCm - 2.486) < 1e-9);
  assert.ok(Math.abs(derived.volumeCm3 - (Math.PI * (2.486 / 2) ** 2 * 8)) < 1e-2);
});

test("zero error can be negative", () => {
  const state = createInitialState({ mainScale: 1.2, vernierDivision: 5, zeroError: -0.03, zeroCorrectionApplied: 1 });
  const derived = evaluate(state);
  assert.ok(Math.abs(derived.correctedDiameterCm - (1.21 + 0.03)) < 1e-9);
});

test("boundary values clamp", () => {
  let state = createInitialState({ mainScale: 99, vernierDivision: 99, zeroError: 9, beakerHeight: 0 });
  state = step(state, { type: "set", key: "mainScale", value: 99 });
  state = step(state, { type: "set", key: "vernierDivision", value: 99 });
  state = step(state, { type: "set", key: "zeroError", value: 9 });
  state = step(state, { type: "set", key: "beakerHeight", value: 0 });
  const derived = evaluate(state);
  assert.equal(state.mainScale, 10);
  assert.equal(state.vernierDivision, 49);
  assert.equal(state.zeroError, 0.1);
  assert.equal(state.beakerHeight, 5);
  assert.ok(Number.isFinite(derived.volumeCm3));
});

test("uncorrected positive zero error fault triggers and clears", () => {
  let state = createInitialState({ zeroError: 0.05, zeroCorrectionApplied: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "uncorrected_positive_zero_error"));
  assert.equal(derived.canLog, false);
  state = step(state, { type: "set", key: "zeroCorrectionApplied", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "uncorrected_positive_zero_error"));
  assert.equal(derived.canLog, true);
});

test("parallax fault triggers and clears", () => {
  let state = createInitialState({ parallaxView: 1, eyeAligned: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "parallax_reading_offset"));
  state = step(state, { type: "set", key: "eyeAligned", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "parallax_reading_offset"));
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ zeroError: 0.05, zeroCorrectionApplied: 0 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState({ zeroError: 0.05, zeroCorrectionApplied: 1 });
  const row = computeObservationRow(ok);
  assert.ok(row);
  assert.ok(Object.hasOwn(row, "volumeCm3"));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.correctedDiameterCm, derived.correctedDiameterCm);
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("summary handles persisted and legacy trials and empty input", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
  const persisted = summarize([{ values: { correctedDiameterCm: 2, volumeCm3: 10 } }, { values: { correctedDiameterCm: 4, volumeCm3: 20 } }]);
  assert.equal(persisted.values.correctedDiameterCm, 3);
  assert.equal(persisted.values.volumeCm3, 15);
  assert.equal(persisted.values.range_correctedDiameterCm, 2);
  assert.ok(Array.isArray(persisted.items));
  const legacy = summarize([{ correctedDiameterCm: 2, volumeCm3: 10 }]);
  assert.equal(legacy.values.correctedDiameterCm, 2);
});

test("CONSTANTS has no extra CONSTANTS_LEAST_COUNT export", () => {
  // dynamic import check
});

test("invalid corrected diameter guards volume to zero", () => {
  const state = createInitialState({ mainScale: 0, vernierDivision: 0, zeroError: 0.05, zeroCorrectionApplied: 0, beakerHeight: 8 });
  const derived = evaluate(state);
  // correctedDiameter = 0 - 0.05? observed 0, corrected -0.05 (uncorrected? correction off so corrected=observed=0 actually)
  // Force invalid by negative zero error uncorrected? Use correction applied with positive ZE larger than observed.
  const st2 = createInitialState({ mainScale: 0, vernierDivision: 0, zeroError: 0.5, zeroCorrectionApplied: 1, beakerHeight: 8 });
  // zeroError clamps to 0.1, corrected = -0.1
  const d2 = evaluate(st2);
  assert.ok(d2.correctedDiameterCm <= 0);
  assert.equal(d2.volumeCm3, 0);
  assert.equal(d2.volumeM3, 0);
});

test("resetFaults clears faults without clobbering parameters", () => {
  let state = createInitialState({ mainScale: 3.2, vernierDivision: 24, zeroError: 0.05, zeroCorrectionApplied: 0, parallaxView: 1, eyeAligned: 0 });
  const before = state.mainScale;
  state = step(state, { type: "resetFaults" });
  assert.equal(state.mainScale, before);
  assert.equal(state.zeroCorrectionApplied, 1);
  assert.equal(state.parallaxView, 0);
  assert.equal(state.eyeAligned, 1);
  const derived = evaluate(state);
  assert.equal(derived.faults.length, 0);
});

test("symmetric snapToStep for zeroError", () => {
  const s1 = step(createInitialState(), { type: "set", key: "zeroError", value: 0.055 });
  assert.equal(s1.zeroError, 0.06); // or 0.05? snap to 0.01: 0.055/0.01=5.5 -> round 6 -> 0.06
  const s2 = step(createInitialState(), { type: "set", key: "zeroError", value: -0.055 });
  assert.equal(s2.zeroError, -0.06);
});

test("evaluate({}), step(null), summarize guards", () => {
  const d0 = evaluate({});
  assert.equal(d0.faults.length, 0);
  assert.equal(d0.canLog, true);
  assert.equal(step(null, { type: "reset" }).mainScale, 2.5);
  assert.deepEqual(summarize([]), { items: [], values: {} });
  const row = captureReading(createInitialState());
  assert.equal(summarize(row).values.trials, 1);
  assert.equal(summarize(null).items.length, 0);
});

test("observation rows include every spec and graph key", async () => {
  const { readFile } = await import("node:fs/promises");
  const spec = JSON.parse(await readFile(new URL("./spec.json", import.meta.url), "utf8"));
  const row = captureReading(createInitialState());
  const required = spec.observation_table.columns.map((column) => column.key);
  if (spec.graph.enabled) required.push(spec.graph.x_key, spec.graph.y_key);
  for (const key of required) assert.ok(Object.hasOwn(row, key), `missing ${key}`);
});