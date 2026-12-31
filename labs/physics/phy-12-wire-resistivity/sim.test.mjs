import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSTANTS,
  createInitialState,
  step,
  evaluate,
  captureReading,
  summarize,
  correctedDiameterMm,
  crossSectionAreaM2
} from "./sim.js";

const approx = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test("initial state is valid, JSON-serializable and immutable under step", () => {
  const state = createInitialState();
  assert.equal(state.supplyVoltageV, 6.0);
  assert.equal(state.rheostatOhm, 10.0);
  assert.equal(state.wireLengthM, 1.0);
  assert.equal(state.pitchReading, 1);
  assert.equal(state.circularDivision, 0);
  assert.equal(state.zeroErrorMm, 0);
  assert.equal(state.materialIndex, 0);
  assert.equal(state.ammeterRangeIndex, 1);
  assert.equal(state.keyClosed, 1);
  assert.equal(state.excessiveHeating, 0);
  const round = JSON.parse(JSON.stringify(state));
  assert.deepEqual(round, state);
  const before = JSON.stringify(state);
  const next = step(state, { type: "set", key: "rheostatOhm", value: 20 });
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(next, state);
  assert.equal(next.rheostatOhm, 20);
});

test("step(null, { type: 'reset' }) returns a fresh default state", () => {
  const next = step(null, { type: "reset" });
  assert.equal(next.supplyVoltageV, 6.0);
  assert.equal(next.materialIndex, 0);
  assert.equal(next.keyClosed, 1);
  assert.equal(next.ammeterRangeIndex, 1);
});

test("step ignores junk actions without throwing", () => {
  const state = createInitialState();
  assert.deepEqual(step(state, null), state);
  assert.deepEqual(step(state, {}), state);
  assert.deepEqual(step(state, { type: "nonsense" }), state);
  assert.deepEqual(step(state, { type: "set", key: "notARealKey", value: 5 }), state);
});

test("default bench: faults empty, canLog true, I ≈ 0.385 A (within 0.5 A tap)", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  assert.deepEqual(derived.faults, []);
  assert.equal(derived.canLog, true);
  assert.ok(approx(derived.I_A, 6 / (5.60282469 + 10), 1e-3), `I = ${derived.I_A}`);
  assert.ok(derived.I_A < CONSTANTS.AMMETER_RANGE_A[0].value, "default current fits the 0.5 A tap");
});

test("A = pi (d/2)^2 and R = rho L / A are exact on the default bench", () => {
  const dMm = correctedDiameterMm(1, 0, 0);
  assert.ok(approx(dMm, 0.5, 1e-12));
  const area = crossSectionAreaM2(0.5);
  assert.ok(approx(area, Math.PI * (0.25e-3) ** 2, 1e-18));
  const derived = evaluate(createInitialState());
  const R0 = CONSTANTS.MATERIALS[0].rho0OhmM * 1.0 / area;
  assert.ok(approx(derived.R0_ohm, R0, 1e-6));
  assert.ok(approx(derived.I_A, 6 / (R0 + 10), 1e-9));
  assert.ok(approx(derived.V_wire_V, derived.I_A * derived.R0_ohm, 1e-9));
});

test("screw-gauge zero error is subtracted (signed) in the diameter", () => {
  assert.ok(approx(correctedDiameterMm(1, 0, 0.02), 0.48, 1e-12));
  assert.ok(approx(correctedDiameterMm(1, 0, -0.02), 0.52, 1e-12));
  assert.ok(approx(correctedDiameterMm(2, 15, 0.01), 2 * 0.5 + 15 * 0.01 - 0.01, 1e-12));
  // zero diameter is clamped physically positive
  assert.ok(correctedDiameterMm(0, 0, 0.03) > 0);
});

test("zero error snaps symmetrically in step() and evaluate()", () => {
  const s = createInitialState({ zeroErrorMm: 0.015 });
  assert.equal(s.zeroErrorMm, 0.02);
  const s2 = createInitialState({ zeroErrorMm: 0.025 });
  assert.equal(s2.zeroErrorMm, 0.03);
  const d = evaluate(createInitialState({ zeroErrorMm: -0.025 }));
  assert.ok(approx(d.readings.zeroErrorMm, -0.03, 1e-12));
});

test("symmetric snapToStep clamps on-grid values for negative halves too", () => {
  const s = createInitialState({ rheostatOhm: 10.26 });
  assert.equal(s.rheostatOhm, 10.5);
  const s2 = createInitialState({ rheostatOhm: 10.24 });
  assert.equal(s2.rheostatOhm, 10);
  const s3 = createInitialState({ supplyVoltageV: 6.26 });
  assert.equal(s3.supplyVoltageV, 6.5);
});

test("wire length boundaries snap to 0.05 m grid and clamp", () => {
  assert.equal(createInitialState({ wireLengthM: 1.024 }).wireLengthM, 1.0);
  assert.equal(createInitialState({ wireLengthM: 0.24 }).wireLengthM, 0.25);
  assert.equal(createInitialState({ wireLengthM: 0.22 }).wireLengthM, 0.2);
  assert.equal(createInitialState({ wireLengthM: 99 }).wireLengthM, 1.5);
  assert.equal(createInitialState({ wireLengthM: 0.01 }).wireLengthM, 0.2);
});

test("boundary clamps keep state within apparatus limits", () => {
  const s = createInitialState({ supplyVoltageV: 99, rheostatOhm: -4, pitchReading: 50, circularDivision: 80 });
  assert.equal(s.supplyVoltageV, 12);
  assert.equal(s.rheostatOhm, 0);
  assert.equal(s.pitchReading, 20);
  assert.equal(s.circularDivision, 49);
  const low = createInitialState({ supplyVoltageV: 0 });
  assert.equal(low.supplyVoltageV, 0.5);
});

test("all three material presets carry their NCERT resistivities and alphas", () => {
  assert.equal(CONSTANTS.MATERIALS[0].label, "Nichrome");
  assert.ok(approx(CONSTANTS.MATERIALS[0].rho0OhmM, 1.10e-6, 1e-12));
  assert.ok(approx(CONSTANTS.MATERIALS[0].alphaPerC, 1.7e-4, 1e-12));
  assert.equal(CONSTANTS.MATERIALS[1].label, "Constantan");
  assert.ok(approx(CONSTANTS.MATERIALS[1].rho0OhmM, 4.90e-7, 1e-12));
  assert.ok(approx(CONSTANTS.MATERIALS[1].alphaPerC, 2.0e-5, 1e-12));
  assert.equal(CONSTANTS.MATERIALS[2].label, "Manganin");
  assert.ok(approx(CONSTANTS.MATERIALS[2].rho0OhmM, 4.40e-7, 1e-12));
  assert.ok(approx(CONSTANTS.MATERIALS[2].alphaPerC, 1.0e-5, 1e-12));
  // Material swap changes R0 exactly in proportion to rho0
  const nichrome = evaluate(createInitialState({ materialIndex: 0 }));
  const constantan = evaluate(createInitialState({ materialIndex: 1 }));
  const manganin = evaluate(createInitialState({ materialIndex: 2 }));
  assert.ok(approx(constantan.R0_ohm / nichrome.R0_ohm, 4.90e-7 / 1.10e-6, 1e-9));
  assert.ok(approx(manganin.R0_ohm / nichrome.R0_ohm, 4.40e-7 / 1.10e-6, 1e-9));
});

test("evaluate({}) returns zero faults and canLog === true", () => {
  const derived = evaluate({});
  assert.deepEqual(derived.faults, []);
  assert.equal(derived.canLog, true);
});

test("open key blocks logging with a clear reason", () => {
  const derived = evaluate(createInitialState({ keyClosed: 0 }));
  assert.equal(derived.I_A, 0);
  assert.equal(derived.canLog, false);
  assert.match(derived.logBlockReason, /key/i);
});

test("materialIndex clamps to the integer range 0..2", () => {
  assert.equal(createInitialState({ materialIndex: 7 }).materialIndex, 2);
  assert.equal(step(createInitialState(), { type: "set", key: "materialIndex", value: -3 }).materialIndex, 0);
});

test("wrong_ammeter_range_pegged fires when I exceeds the 0.5 A tap and clears via resetFaults", () => {
  // Rheostat at minimum with 6 V supply: I = 6 / 5.6 ≈ 1.07 A > 0.5 A tap
  const state = createInitialState({ ammeterRangeIndex: 0, rheostatOhm: 0 });
  const derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "wrong_ammeter_range_pegged" && f.severity === "critical"));
  assert.equal(derived.overloadI, true);
  assert.equal(derived.canLog, false);
  // On the 2 A tap the same circuit is legal
  const safe = evaluate(createInitialState({ ammeterRangeIndex: 1, rheostatOhm: 0 }));
  assert.ok(!safe.faults.some((f) => f.code === "wrong_ammeter_range_pegged"));
  // resetFaults restores the safe 2 A range without clobbering screw gauge / wire settings
  // (nichrome L=1 m, rheostat 2 Ω: I = 6/7.6 ≈ 0.79 A > 0.5 A tap but < 2 A, P ≈ 3.5 W < 4 W)
  const tuned = createInitialState({ ammeterRangeIndex: 0, rheostatOhm: 2, circularDivision: 7, wireLengthM: 1.25 });
  const cleared = step(tuned, { type: "resetFaults" });
  assert.equal(cleared.ammeterRangeIndex, 1);
  assert.equal(cleared.wireLengthM, 1.25);
  assert.equal(cleared.materialIndex, 0);
  assert.equal(cleared.circularDivision, 7);
  assert.equal(evaluate(cleared).canLog, true);
});

test("ammeter fails to peg when I is comfortably below the active tap", () => {
  const derived = evaluate(createInitialState({ ammeterRangeIndex: 0 })); // 0.385 A < 0.5 A
  assert.ok(!derived.faults.some((f) => f.code === "wrong_ammeter_range_pegged"));
  assert.equal(derived.canLog, true);
});

test("excessive_current_wire_heating raises R_eff and V/I visibly upward", () => {
  const nominal = evaluate(createInitialState());
  const hot = evaluate(createInitialState({ excessiveHeating: 1 }));
  assert.ok(hot.faults.some((f) => f.code === "excessive_current_wire_heating" && f.severity === "critical"));
  assert.ok(hot.R_eff_ohm > nominal.R_eff_ohm, "effective resistance must rise with temperature");
  assert.ok(hot.deltaT_C > 0);
  const ratioNominal = nominal.V_wire_V / nominal.I_A;
  const ratioHot = hot.V_wire_V / hot.I_A;
  assert.ok(ratioHot > ratioNominal, `drift must lift V/I (${ratioHot} > ${ratioNominal})`);
  assert.equal(hot.canLog, false);
  const cleared = step(createInitialState({ excessiveHeating: 1 }), { type: "resetFaults" });
  assert.equal(cleared.excessiveHeating, 0);
  const after = evaluate(cleared);
  assert.equal(after.faults.length, 0);
  assert.ok(approx(after.R_eff_ohm, after.R0_ohm, 1e-9));
});

test("auto heating kicks in above 4 W of dissipated power in the wire", () => {
  // 12 V across the 5.6 Ω specimen with no added rheostat: P ≈ 25.7 W
  const derived = evaluate(createInitialState({ supplyVoltageV: 12, rheostatOhm: 0 }));
  assert.ok(derived.powerPreW > CONSTANTS.AUTO_HEAT_POWER_W.value, `P = ${derived.powerPreW} W`);
  assert.ok(derived.faults.some((f) => f.code === "excessive_current_wire_heating"));
  assert.equal(derived.canLog, false);
  // Modest load stays cold and clean
  const mild = evaluate(createInitialState({ supplyVoltageV: 2, rheostatOhm: 50 }));
  assert.deepEqual(mild.faults, []);
  assert.equal(mild.canLog, true);
});

test("resetFaults clears the heating toggle without clobbering student setup", () => {
  const messy = createInitialState({
    excessiveHeating: 1,
    wireLengthM: 0.6,
    materialIndex: 1,
    pitchReading: 3,
    circularDivision: 21,
    zeroErrorMm: 0.02,
    supplyVoltageV: 9,
    rheostatOhm: 3
  });
  const cleared = step(messy, { type: "resetFaults" });
  assert.equal(cleared.excessiveHeating, 0);
  assert.equal(cleared.wireLengthM, 0.6);
  assert.equal(cleared.materialIndex, 1);
  assert.equal(cleared.pitchReading, 3);
  assert.equal(cleared.circularDivision, 21);
  assert.equal(cleared.zeroErrorMm, 0.02);
  assert.equal(cleared.supplyVoltageV, 9);
  assert.equal(cleared.rheostatOhm, 3);
});

test("toggle flips only 0/1 fault keys", () => {
  const state = createInitialState();
  const toggled = step(state, { type: "toggle", key: "excessiveHeating" });
  assert.equal(toggled.excessiveHeating, 1);
  const toggledRange = step(state, { type: "toggle", key: "ammeterRangeIndex" });
  assert.equal(toggledRange.ammeterRangeIndex, 0);
  assert.deepEqual(step(toggled, { type: "toggle", key: "notABool" }), toggled);
});

test("captureReading returns a matched observation row on the default bench", () => {
  const row = captureReading(createInitialState());
  assert.ok(row && typeof row === "object");
  assert.equal(row.material_label, "Nichrome");
  assert.ok(approx(row.V_wire_V, evaluate(createInitialState()).V_wire_V, 1e-2));
  assert.ok(approx(row.I_A, evaluate(createInitialState()).I_A, 1e-3));
  assert.ok(approx(row.R_ratio_ohm, 5.6, 0.05));
  assert.equal(row.L_cm, 100.0);
  assert.ok(approx(row.diameter_mm, 0.5, 1e-9));
  assert.ok(Number.isFinite(row.rho_ohm_m) && row.rho_ohm_m > 0);
  assert.equal(row.material_index, 0);
});

test("captureReading is null while any fault blocks logging", () => {
  assert.equal(captureReading(createInitialState({ excessiveHeating: 1 })), null);
  assert.equal(captureReading(createInitialState({ ammeterRangeIndex: 0, rheostatOhm: 0 })), null);
  assert.equal(captureReading(createInitialState({ keyClosed: 0 })), null);
});

test("summarize([]) / null / undefined / singleObj never throw", () => {
  for (const input of [[], null, undefined, 42, {}]) {
    const result = summarize(input);
    assert.ok(result && Array.isArray(result.items));
    assert.ok(result.values && typeof result.values === "object");
  }
  const single = captureReading(createInitialState());
  const one = summarize(single);
  assert.equal(one.values.trials, 1);
  assert.ok(approx(one.values.R_mean_ohm, 5.6, 0.05));
});

test("summarize recovers rho for all three materials from synthetic V–I data", () => {
  for (let materialIndex = 0; materialIndex < 3; materialIndex += 1) {
    const base = createInitialState({ materialIndex });
    const R0 = evaluate(base).R0_ohm;
    const rhoTrue = CONSTANTS.MATERIALS[materialIndex].rho0OhmM;
    const rows = [];
    for (const rheo of [10, 2, 24]) {
      const s = createInitialState({ materialIndex, rheostatOhm: rheo });
      const I = evaluate(s).I_A;
      rows.push({
        V_wire_V: round2(I * R0),
        I_A: round3(I),
        R_ratio_ohm: round2(R0),
        L_cm: 100,
        diameter_mm: 0.5,
        rho_ohm_m: rhoTrue,
        material_label: CONSTANTS.MATERIALS[materialIndex].label
      });
    }
    const result = summarize(rows);
    assert.equal(result.values.trials, 3);
    assert.ok(result.values.R_fit_ohm !== null, "slope fit requires ≥ 2 distinct currents");
    assert.ok(approx(result.values.R_fit_ohm, R0, 0.05), `fit ${result.values.R_fit_ohm} ≈ ${R0}`);
    assert.ok(result.values.rho_fit_ohm_m !== null);
    assert.ok(approx(result.values.rho_fit_ohm_m, rhoTrue, rhoTrue * 0.02), `rho ${result.values.rho_fit_ohm_m} ≈ ${rhoTrue}`);
    assert.ok(result.values.percent_error !== null && result.values.percent_error < 2);
    assert.equal(result.items.length, 3);
  }
});

test("summarize fit handles raw rows, { values } envelopes and mixed input", () => {
  const row = captureReading(createInitialState());
  const raw = summarize([
    { V_wire_V: 2.15, I_A: 0.192, R_ratio_ohm: 11.2, L_cm: 100, diameter_mm: 0.5, material_label: "Nichrome" },
    { V_wire_V: 3.85, I_A: 0.344, R_ratio_ohm: 11.2, L_cm: 100, diameter_mm: 0.5, material_label: "Nichrome" }
  ]);
  assert.ok(raw.values.R_fit_ohm !== null);
  assert.ok(Math.abs(raw.values.R_fit_ohm - 11.2) < 0.2, `fit ${raw.values.R_fit_ohm} ≈ 11.2`);
  const enveloped = summarize([{ values: row }, { values: row }]);
  assert.equal(enveloped.values.trials, 2);
  const mixed = summarize([row, { values: row }, null, 7]);
  assert.equal(mixed.values.trials, 2);
});

function round2(v) { return Math.round(v * 100) / 100; }
function round3(v) { return Math.round(v * 1000) / 1000; }

test("reset returns defaults and preserves explicit config", () => {
  const reset = step(createInitialState({ supplyVoltageV: 9 }), { type: "reset" });
  assert.equal(reset.supplyVoltageV, 6.0);
  const custom = step(createInitialState(), { type: "reset", config: { supplyVoltageV: 4 } });
  assert.equal(custom.supplyVoltageV, 4);
});
