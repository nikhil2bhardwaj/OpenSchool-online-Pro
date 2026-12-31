import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSTANTS,
  createInitialState,
  step,
  evaluate,
  captureReading,
  summarize,
  equivalentResistanceOhm
} from "./sim.js";

const approx = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test("initial state is valid, JSON-serializable and immutable under step", () => {
  const state = createInitialState();
  assert.equal(state.supplyVoltageV, 6.0);
  assert.equal(state.rheostatOhm, 10.0);
  assert.equal(state.resistor1Ohm, 10.0);
  assert.equal(state.resistor2Ohm, 15.0);
  assert.equal(state.circuitModeIndex, 0);
  assert.equal(state.keyClosed, 1);
  assert.equal(state.ammeterInParallel, 0);
  assert.equal(state.voltmeterInSeries, 0);
  assert.equal(state.reversedPolarity, 0);
  assert.equal(state.jouleHeating, 0);
  // JSON round-trip survives (createInitialState must stay plain-data)
  const round = JSON.parse(JSON.stringify(state));
  assert.deepEqual(round, state);
  // step must not mutate its input
  const before = JSON.stringify(state);
  const next = step(state, { type: "set", key: "rheostatOhm", value: 20 });
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(next, state);
  assert.equal(next.rheostatOhm, 20);
});

test("step(null, { type: 'reset' }) returns a fresh default state", () => {
  const next = step(null, { type: "reset" });
  assert.equal(next.supplyVoltageV, 6.0);
  assert.equal(next.circuitModeIndex, 0);
  assert.equal(next.keyClosed, 1);
});

test("step ignores junk actions without throwing", () => {
  const state = createInitialState();
  assert.deepEqual(step(state, null), state);
  assert.deepEqual(step(state, {}), state);
  assert.deepEqual(step(state, { type: "nonsense" }), state);
  assert.deepEqual(step(state, { type: "set", key: "notARealKey", value: 5 }), state);
});

test("Ohm's law: V = I * R holds on the default bench", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  assert.equal(derived.faults.length, 0);
  assert.equal(derived.canLog, true);
  // single mode, R_eq = 10, rheostat 10, V = 6 -> I = 0.3 A
  assert.ok(approx(derived.I_A, 0.3, 1e-9));
  assert.ok(approx(derived.V_load_V, 3.0, 1e-9));
  assert.ok(approx(derived.I_A * 10, derived.V_load_V, 1e-9));
  assert.ok(approx(derived.R_eq_base_ohm, 10, 1e-9));
});

test("series combination: R_eq = R1 + R2", () => {
  const state = createInitialState({ circuitModeIndex: 1 });
  const derived = evaluate(state);
  assert.ok(approx(derived.R_eq_base_ohm, 25, 1e-9));
  // I = 6 / (25 + 10) = 0.1714 A (rheostat is in series with the load)
  assert.ok(approx(derived.I_A, 6 / 35, 1e-9));
  assert.ok(approx(derived.V_load_V, (6 / 35) * 25, 1e-9));
  assert.ok(approx(equivalentResistanceOhm("series", 10, 15), 25, 1e-12));
});

test("parallel combination: R_eq = R1*R2 / (R1 + R2)", () => {
  const state = createInitialState({ circuitModeIndex: 2 });
  const derived = evaluate(state);
  assert.ok(approx(derived.R_eq_base_ohm, 6, 1e-9));
  // I = 6 / (6 + 10) = 0.375 A
  assert.ok(approx(derived.I_A, 0.375, 1e-9));
  assert.ok(approx(equivalentResistanceOhm("parallel", 10, 15), 6, 1e-12));
  assert.ok(approx(equivalentResistanceOhm("parallel", 10, 10), 5, 1e-12));
});

test("single mode ignores R2", () => {
  const a = evaluate(createInitialState({ circuitModeIndex: 0, resistor2Ohm: 2 }));
  const b = evaluate(createInitialState({ circuitModeIndex: 0, resistor2Ohm: 30 }));
  assert.ok(approx(a.I_A, b.I_A, 1e-12));
});

test("symmetric snapToStep clamps on-grid values for negative halves too", () => {
  const s = createInitialState({ rheostatOhm: 10.26 });
  assert.equal(s.rheostatOhm, 10.5);
  const s2 = createInitialState({ rheostatOhm: 10.24 });
  assert.equal(s2.rheostatOhm, 10);
  const s3 = createInitialState({ supplyVoltageV: 6.26 });
  assert.equal(s3.supplyVoltageV, 6.5);
});

test("boundary clamps keep state within apparatus limits", () => {
  const s = createInitialState({ supplyVoltageV: 99, rheostatOhm: -4, resistor1Ohm: 500, resistor2Ohm: 0 });
  assert.equal(s.supplyVoltageV, 12);
  assert.equal(s.rheostatOhm, 0);
  assert.equal(s.resistor1Ohm, 30);
  assert.equal(s.resistor2Ohm, 2);
  const low = createInitialState({ supplyVoltageV: 0 });
  assert.equal(low.supplyVoltageV, 0.5);
});

test("step clamps circuitModeIndex to the integer range 0..2", () => {
  const s = createInitialState({ circuitModeIndex: 7 });
  assert.equal(s.circuitModeIndex, 2);
  const s2 = step(createInitialState(), { type: "set", key: "circuitModeIndex", value: -3 });
  assert.equal(s2.circuitModeIndex, 0);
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

test("ammeter_in_parallel_short_circuit pegs the meter and blocks logging", () => {
  const state = createInitialState({ ammeterInParallel: 1 });
  const derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "ammeter_in_parallel_short_circuit" && f.severity === "critical"));
  assert.ok(derived.I_A > CONSTANTS.AMMETER_RANGE_A.value, "short-circuit surge must exceed the 2 A range");
  assert.equal(derived.V_load_V, 0);
  assert.equal(derived.overloadI, true);
  assert.equal(derived.canLog, false);
  // resetFaults clears the short and preserves student settings
  const cleared = step(state, { type: "resetFaults" });
  assert.equal(cleared.ammeterInParallel, 0);
  assert.equal(cleared.resistor1Ohm, state.resistor1Ohm);
  assert.equal(cleared.circuitModeIndex, state.circuitModeIndex);
  assert.ok(evaluate(cleared).canLog);
});

test("voltmeter_in_series_zero_current chokes the current to ≈0", () => {
  const state = createInitialState({ voltmeterInSeries: 1 });
  const derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "voltmeter_in_series_zero_current" && f.severity === "critical"));
  assert.ok(Math.abs(derived.I_A) < 1e-3, `current ≈ 0.6 mA, got ${derived.I_A}`);
  assert.equal(derived.canLog, false);
  const cleared = step(state, { type: "resetFaults" });
  assert.equal(cleared.voltmeterInSeries, 0);
  assert.ok(evaluate(cleared).canLog);
});

test("reversed_meter_polarity pegs meters backwards with negative readings", () => {
  const state = createInitialState({ reversedPolarity: 1 });
  const derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "reversed_meter_polarity" && f.severity === "critical"));
  assert.ok(derived.displayCurrentA < 0);
  assert.ok(derived.voltmeterReadingV < 0);
  assert.equal(derived.canLog, false);
  const cleared = step(state, { type: "resetFaults" });
  assert.equal(cleared.reversedPolarity, 0);
  assert.ok(evaluate(cleared).canLog);
});

test("joule_heating_drift raises R_eff and V/I visibly upward", () => {
  const nominal = evaluate(createInitialState());
  const hot = evaluate(createInitialState({ jouleHeating: 1 }));
  assert.ok(hot.faults.some((f) => f.code === "joule_heating_drift" && f.severity === "critical"));
  assert.ok(hot.R_eq_ohm > nominal.R_eq_ohm, "effective resistance must rise with temperature");
  assert.ok(hot.deltaT_C > 0);
  // measured V/I rises above the nominal base value
  const ratioNominal = nominal.V_load_V / nominal.I_A;
  const ratioHot = hot.V_load_V / hot.I_A;
  assert.ok(ratioHot > ratioNominal, `drift must lift V/I (${ratioHot} > ${ratioNominal})`);
  assert.equal(hot.canLog, false);
  const cleared = step(createInitialState({ jouleHeating: 1 }), { type: "resetFaults" });
  assert.equal(cleared.jouleHeating, 0);
  const after = evaluate(cleared);
  assert.equal(after.faults.length, 0);
  assert.ok(approx(after.R_eq_ohm, after.R_eq_base_ohm, 1e-9));
});

test("resetFaults clears every fault toggle without clobbering student setup", () => {
  const messy = createInitialState({
    circuitModeIndex: 2,
    resistor1Ohm: 22,
    resistor2Ohm: 7.5,
    supplyVoltageV: 9,
    rheostatOhm: 3,
    keyClosed: 0,
    ammeterInParallel: 1,
    voltmeterInSeries: 1,
    reversedPolarity: 1,
    jouleHeating: 1
  });
  const cleared = step(messy, { type: "resetFaults" });
  assert.equal(cleared.keyClosed, 1);
  assert.equal(cleared.ammeterInParallel, 0);
  assert.equal(cleared.voltmeterInSeries, 0);
  assert.equal(cleared.reversedPolarity, 0);
  assert.equal(cleared.jouleHeating, 0);
  // student setup untouched
  assert.equal(cleared.circuitModeIndex, 2);
  assert.equal(cleared.resistor1Ohm, 22);
  assert.equal(cleared.resistor2Ohm, 7.5);
  assert.equal(cleared.supplyVoltageV, 9);
  assert.equal(cleared.rheostatOhm, 3);
});

test("toggle flips only 0/1 fault keys", () => {
  const state = createInitialState();
  const toggled = step(state, { type: "toggle", key: "jouleHeating" });
  assert.equal(toggled.jouleHeating, 1);
  assert.deepEqual(step(toggled, { type: "toggle", key: "notABool" }), toggled);
});

test("captureReading returns a matched observation row on the default bench", () => {
  const row = captureReading(createInitialState());
  assert.ok(row && typeof row === "object");
  assert.equal(row.mode_label, "Single");
  assert.ok(approx(row.V_load_V, 3.0, 1e-9));
  assert.ok(approx(row.I_A, 0.3, 1e-9));
  assert.ok(approx(row.R_ratio_ohm, 10, 1e-9));
  assert.equal(row.rheostat_ohm, 10);
  assert.ok(approx(row.R_theo_ohm, 10, 1e-9));
});

test("captureReading is null while any fault blocks logging", () => {
  assert.equal(captureReading(createInitialState({ ammeterInParallel: 1 })), null);
  assert.equal(captureReading(createInitialState({ voltmeterInSeries: 1 })), null);
  assert.equal(captureReading(createInitialState({ reversedPolarity: 1 })), null);
  assert.equal(captureReading(createInitialState({ jouleHeating: 1 })), null);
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
  assert.ok(approx(one.values.R_mean_ohm, 10, 1e-9));
});

test("summarize computes mean R, V–I slope fit and theoretical R_eq", () => {
  const stateBase = createInitialState({ circuitModeIndex: 1 });
  const rows = [];
  for (const rheo of [10, 2, 24]) {
    const s = createInitialState({ circuitModeIndex: 1, rheostatOhm: rheo });
    const row = captureReading(s);
    assert.ok(row, "default bench must log");
    rows.push(row);
  }
  const result = summarize(rows);
  // series: R_s = 25 Ω; fit slope must land close to 25 Ω
  assert.ok(result.values.R_fit_ohm !== null, "slope fit requires ≥ 2 distinct currents");
  assert.ok(approx(result.values.R_fit_ohm, 25, 1.0), `slope ${result.values.R_fit_ohm} ≈ 25 Ω within 1 Ω`);
  assert.equal(result.values.trials, 3);
  assert.ok(approx(result.values.R_theo_ohm, 25, 1e-9));
  assert.equal(result.items.length, 3);
});

test("summarize labels the parallel theory correctly", () => {
  const rows = [captureReading(createInitialState({ circuitModeIndex: 2 }))];
  const result = summarize(rows);
  assert.equal(result.items[2].detail.includes("Parallel"), true);
});
