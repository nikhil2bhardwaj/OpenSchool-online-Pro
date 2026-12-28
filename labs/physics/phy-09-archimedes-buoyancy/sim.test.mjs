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
const RHO_W = CONSTANTS.WATER_DENSITY_KG_M3.value;

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.weightAirN, 10);
  assert.equal(state.weightWaterN, 6);
  assert.equal(state.liquidDensityKgM3, 1000);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("buoyancy F_b = W_air - W_water and displaced volume from F_b = rho_l V g", () => {
  const state = createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000 });
  const d = evaluate(state);
  assert.ok(Math.abs(d.buoyantForceN - 4) < 1e-6);
  const expectedVolumeCm3 = (4 / (1000 * G)) * 1e6;
  assert.ok(Math.abs(d.displacedVolumeCm3 - expectedVolumeCm3) < 1e-1);
  // SI volume check
  const expectedVolumeM3 = 4 / (1000 * G);
  assert.ok(Math.abs(d.displacedVolumeM3 - expectedVolumeM3) < 1e-9);
});

test("relative density is physically correct for non-water liquid density", () => {
  // rho_liquid = 800 kg/m^3 (kerosene-like). W_air=10, W_water=6 -> F_b=4 N.
  // V = F_b/(rho_l*g) = 4/(800*9.8) m^3.
  // rho_solid/rho_liquid = W_air/(rho_l * V * g) = W_air/F_b * (rho_w/rho_l)? No:
  //   W_air/(rho_l*V*g) = W_air / F_b  because F_b = rho_l*V*g.
  // So relative-to-liquid = W_air/F_b only when... let's compute directly.
  // Actually relativeDensityToLiquid = W_air/(rho_l * V * g) = W_air/F_b.
  // The physically correct statement: rho_solid/rho_liquid = W_air/(rho_l*V*g).
  // Since F_b = rho_l*V*g, this equals W_air/F_b ONLY because F_b is defined with rho_l.
  // Wait: F_b = W_air - W_water is the measured buoyant force in THAT liquid.
  // So rho_l*V*g = F_b = 4 N. Thus rho_solid/rho_l = W_air/F_b = 10/4 = 2.5.
  // The relativeDensity display alias W_air/F_b gives the same number here because
  // F_b already incorporates rho_l. The distinction matters when comparing to water reference.
  const state = createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 800 });
  const d = evaluate(state);
  const V = 4 / (800 * G); // m^3
  const expectedRdToLiquid = 10 / (800 * V * G); // = 10/4 = 2.5
  assert.ok(Math.abs(d.relativeDensityToLiquid - expectedRdToLiquid) < 1e-6);
  assert.ok(Math.abs(d.relativeDensityToLiquid - 2.5) < 1e-6);
  // displaced volume should reflect rho_l = 800
  const expectedVolCm3 = (4 / (800 * G)) * 1e6;
  assert.ok(Math.abs(d.displacedVolumeCm3 - expectedVolCm3) < 1e-1);
});

test("relative density to liquid differs from water-reference when rho_l != rho_w", () => {
  // Solid density rho_s = W_air/(V*g). With W_air=10, F_b=4, rho_l=800:
  // V = 4/(800*9.8); rho_s = 10/(V*9.8) = 10*800*9.8/(4*9.8) = 2000 kg/m^3.
  // rho_s/rho_w = 2000/1000 = 2.0 (water reference).
  // rho_s/rho_l = 2000/800 = 2.5 (liquid reference).
  const state = createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 800 });
  const d = evaluate(state);
  // relativeDensity display alias = W_air/F_b = 2.5 (this is rho_s/rho_l because F_b uses rho_l)
  assert.ok(Math.abs(d.relativeDensity - 2.5) < 1e-6);
  // relativeDensityToLiquid is the same physical quantity here = 2.5
  assert.ok(Math.abs(d.relativeDensityToLiquid - 2.5) < 1e-6);
  // But if we want rho_s/rho_w (water reference), it would be:
  // rho_s = W_air/(V*g); V from F_b=rho_l*V*g => V = F_b/(rho_l*g)
  // rho_s = W_air*rho_l/(F_b) ... wait: rho_s = W_air/(V*g) = W_air/(F_b/(rho_l*g)*g) = W_air*rho_l/F_b
  // = 10*800/4 = 2000. rho_s/rho_w = 2000/1000 = 2.0.
  const rhoSolid = (10 * 800) / 4; // kg/m^3
  const rdWaterReference = rhoSolid / RHO_W;
  assert.ok(Math.abs(rdWaterReference - 2.0) < 1e-6);
});

test("boundary values clamp and division guards hold", () => {
  let state = createInitialState({ weightAirN: 99, weightWaterN: 99, liquidDensityKgM3: 100 });
  state = step(state, { type: "set", key: "weightAirN", value: 99 });
  state = step(state, { type: "set", key: "weightWaterN", value: 99 });
  state = step(state, { type: "set", key: "liquidDensityKgM3", value: 100 });
  assert.equal(state.weightAirN, 20);
  assert.equal(state.weightWaterN, 20);
  assert.equal(state.liquidDensityKgM3, 800);
  const d = evaluate(state);
  assert.ok(Number.isFinite(d.relativeDensity));
  assert.ok(Number.isFinite(d.relativeDensityToLiquid));
  assert.ok(Number.isFinite(d.displacedVolumeM3));
  // W_air == W_water -> F_b = 0, no division by zero
  const equal = createInitialState({ weightAirN: 5, weightWaterN: 5 });
  const dEqual = evaluate(equal);
  assert.equal(dEqual.buoyantForceN, 0);
  assert.equal(dEqual.displacedVolumeM3, 0);
  assert.equal(dEqual.relativeDensity, 0);
  assert.equal(dEqual.relativeDensityToLiquid, 0);
  assert.equal(dEqual.canLog, false);
});

test("invalid weight difference (W_water > W_air) is guarded without throwing", () => {
  const state = createInitialState({ weightAirN: 3, weightWaterN: 8 });
  const d = evaluate(state);
  assert.equal(d.buoyantForceN, 0); // clamped to nonnegative magnitude
  assert.equal(d.displacedVolumeM3, 0);
  assert.equal(d.relativeDensity, 0);
  assert.equal(d.relativeDensityToLiquid, 0);
  assert.equal(d.canLog, false);
  assert.ok(d.logBlockReason.length > 0);
  assert.equal(computeObservationRow(state), null);
});

test("touching bottom fault triggers and clears", () => {
  let state = createInitialState({ touchingBottom: 1 });
  let faults = evaluateFaults(state);
  assert.ok(faults.some((f) => f.code === "solid_touching_beaker_bottom"));
  state = step(state, { type: "set", key: "touchingBottom", value: 0 });
  faults = evaluateFaults(state);
  assert.ok(!faults.some((f) => f.code === "solid_touching_beaker_bottom"));
});

test("spout not primed fault triggers and clears", () => {
  let state = createInitialState({ spoutNotPrimed: 1 });
  let faults = evaluateFaults(state);
  assert.ok(faults.some((f) => f.code === "overflow_spout_not_primed"));
  state = step(state, { type: "resetFaults" });
  faults = evaluateFaults(state);
  assert.ok(!faults.some((f) => f.code === "overflow_spout_not_primed"));
});

test("computeObservationRow includes all spec columns and graph keys", () => {
  const state = createInitialState();
  const row = computeObservationRow(state);
  assert.ok(row);
  // spec observation_table columns
  for (const key of ["weightAirN", "weightWaterN", "liquidDensityKgM3", "buoyantForceN", "displacedVolumeCm3", "relativeDensity"]) {
    assert.ok(Object.hasOwn(row, key), `missing column ${key}`);
  }
  // graph x_key=weightWaterN, y_key=buoyantForceN (already covered)
  assert.ok(Object.hasOwn(row, "weightWaterN"));
  assert.ok(Object.hasOwn(row, "buoyantForceN"));
  // SI additions
  assert.ok(Object.hasOwn(row, "displacedVolumeM3"));
  assert.ok(Object.hasOwn(row, "relativeDensityToLiquid"));
});

test("computeObservationRow returns null when blocked by fault", () => {
  const state = createInitialState({ touchingBottom: 1 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const d = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.relativeDensity, d.relativeDensity);
  assert.equal(row.buoyantForceN, d.buoyantForceN);
});

test("summarize handles persisted {values: row} host form", () => {
  const row1 = captureReading(createInitialState({ weightAirN: 10, weightWaterN: 6 }));
  const row2 = captureReading(createInitialState({ weightAirN: 12, weightWaterN: 7 }));
  const summary = summarize([{ values: row1 }, { values: row2 }]);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  // mean buoyant force: (4 + 5)/2 = 4.5
  assert.ok(Math.abs(summary.values.buoyantForceN - 4.5) < 1e-6);
  // mean RD: (2.5 + 12/5)/2 = (2.5 + 2.4)/2 = 2.45
  assert.ok(Math.abs(summary.values.relativeDensity - 2.45) < 1e-6);
  assert.ok(summary.values.range_buoyantForceN > 0);
});

test("summarize handles legacy raw rows", () => {
  const row1 = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, buoyantForceN: 4, displacedVolumeCm3: 408.2, relativeDensity: 2.5 };
  const row2 = { weightAirN: 12, weightWaterN: 7, liquidDensityKgM3: 1000, buoyantForceN: 5, displacedVolumeCm3: 510.2, relativeDensity: 2.4 };
  const summary = summarize([row1, row2]);
  assert.ok(summary.items.length > 0);
  assert.equal(summary.values.trials, 2);
  assert.ok(Math.abs(summary.values.buoyantForceN - 4.5) < 1e-6);
});

test("summarize handles mixed host and legacy forms", () => {
  const row1 = captureReading(createInitialState({ weightAirN: 10, weightWaterN: 6 }));
  const legacy = { weightAirN: 12, weightWaterN: 7, buoyantForceN: 5, relativeDensity: 2.4 };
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

test("relativeDensityWater equals relativeDensityToLiquid in pure water", () => {
  const state = createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000 });
  const d = evaluate(state);
  assert.ok(Math.abs(d.relativeDensityWater - d.relativeDensityToLiquid) < 1e-9);
  assert.ok(Math.abs(d.relativeDensityWater - 2.5) < 1e-6);
});

test("relativeDensityWater distinct from relativeDensityToLiquid in non-water liquid", () => {
  const state = createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1150 });
  const d = evaluate(state);
  // water reference stays rho_s/rho_w (constant); liquid reference = rho_s/rho_l

  // rho_s = W_air*rho_l/F_b = 10*1150/4 = 2875; /1000 = 2.875
  const rhoSolid = (10 * 1150) / 4;
  assert.ok(Math.abs(d.relativeDensityWater - rhoSolid / 1000) < 1e-6);
  assert.ok(Math.abs(d.relativeDensityToLiquid - rhoSolid / 1150) < 1e-6);
  assert.ok(Math.abs(d.relativeDensityWater - d.relativeDensityToLiquid) > 1e-6);
});

test("createInitialState clamps out-of-bounds config", () => {
  const state = createInitialState({ weightAirN: 99, weightWaterN: -5, liquidDensityKgM3: 100 });
  assert.equal(state.weightAirN, 20);
  assert.equal(state.weightWaterN, 0);
  assert.equal(state.liquidDensityKgM3, 800);
  const d = evaluate(state);
  assert.ok(Number.isFinite(d.relativeDensityWater));
});

test("step with numeric action is safe and immutable", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("step set clamps and rounds values", () => {
  let state = createInitialState();
  state = step(state, { type: "set", key: "weightAirN", value: 25 });
  assert.equal(state.weightAirN, 20);
  state = step(state, { type: "set", key: "liquidDensityKgM3", value: 500 });
  assert.equal(state.liquidDensityKgM3, 800);
  state = step(state, { type: "toggle", key: "touchingBottom" });
  assert.equal(state.touchingBottom, 1);
});
