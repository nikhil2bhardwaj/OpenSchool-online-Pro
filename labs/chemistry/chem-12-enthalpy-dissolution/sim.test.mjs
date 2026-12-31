import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default CuSO4 4.0 g gives exothermic dT=+3.80 C, dH=-66.5 kJ/mol, zero faults", () => {
  const d = evaluate({});
  assert.equal(d.delta_t_c, 3.8);
  assert.equal(d.enthalpy_kj_mol, -66.5);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("KNO3 is endothermic; both faults emit synced codes and block logging", () => {
  const dk = evaluate({ sample_index: 1, mass_solute_g: 4.0 });
  assert.ok(dk.delta_t_c < 0 && dk.enthalpy_kj_mol > 34);
  const s1 = step(createInitialState(), { type: "toggle", key: "open_lid_fault" });
  assert.equal(evaluate(s1).faults[0].code, "heat_loss_open_lid");
  assert.equal(captureReading(s1), null);
  const s2 = step(createInitialState(), { type: "toggle", key: "forgot_w_fault" });
  assert.equal(evaluate(s2).faults[0].code, "forgot_calorimeter_water_equivalent");
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.75, 0.5, -2, 2), -1.0);
  assert.equal(summarize([]).values.enthalpy_kj_mol, null);
  assert.equal(summarize(captureReading(createInitialState())).values.enthalpy_kj_mol, -66.5);
});
