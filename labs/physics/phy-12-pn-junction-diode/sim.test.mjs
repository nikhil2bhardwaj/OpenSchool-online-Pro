import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, step, evaluate, captureReading, summarize } from "./sim.js";

test("default forward-bias state at V = 0.70 V has zero faults and exact Shockley values", () => {
  const s = createInitialState();
  const d = evaluate(s);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
  assert.equal(d.biasMode, "forward");
  assert.ok(Math.abs(d.currentMa - 7.581) < 0.02);
  assert.ok(Math.abs(d.dynamicResistanceOhm - 6.82) < 0.05);
  assert.ok(Math.abs(d.powerMw - 5.31) < 0.05);

  const emptyEval = evaluate({});
  assert.equal(emptyEval.faults.length, 0);
  assert.equal(emptyEval.canLog, true);
});

test("reverse bias matches -0.010 uA saturation current and widens depletion zone", () => {
  const fwd = evaluate(createInitialState({ biasMode: 0, forwardVoltageV: 0.7 }));
  const rev = evaluate(createInitialState({ biasMode: 1, reverseVoltageV: 10 }));
  assert.equal(rev.faults.length, 0);
  assert.equal(rev.biasMode, "reverse");
  assert.ok(Math.abs(rev.currentUa - (-0.01)) < 0.001);
  assert.ok(rev.dynamicResistanceOhm > 1e6);
  assert.ok(rev.depletionUm > fwd.depletionUm);
});

test("fault triggers (wrong scale and overcurrent runaway), immutability, null guards, and resetFaults", () => {
  const s0 = createInitialState();
  assert.deepEqual(step(null, { type: "reset" }), s0);
  assert.equal(step(s0, { type: "set", key: "forwardVoltageV", value: Number.NaN }).forwardVoltageV, 0.7);

  const sScale = step(s0, { type: "toggle", key: "wrongScaleFault" });
  const dScale = evaluate(sScale);
  assert.equal(dScale.canLog, false);
  assert.ok(dScale.faults.some((f) => f.code === "wrong_meter_scale_mA_vs_uA"));
  assert.equal(captureReading(sScale), null);

  const sAutoRunaway = step(s0, { type: "set", key: "forwardVoltageV", value: 0.85 });
  const dAuto = evaluate(sAutoRunaway);
  assert.ok(dAuto.faults.some((f) => f.code === "forward_overcurrent_thermal_runaway"));
  assert.equal(dAuto.canLog, false);

  const sCleared = step(step(sAutoRunaway, { type: "toggle", key: "wrongScaleFault" }), { type: "resetFaults" });
  assert.equal(evaluate(sCleared).faults.length, 0);
  assert.equal(evaluate(sCleared).canLog, true);
  assert.equal(s0.forwardVoltageV, 0.7);
});

test("captureReading and summarize guard empty, null, undefined, single, and enveloped rows", () => {
  const r1 = captureReading(createInitialState({ forwardVoltageV: 0.6 }));
  const r2 = captureReading(createInitialState({ forwardVoltageV: 0.7 }));
  const r3 = captureReading(createInitialState({ biasMode: 1, reverseVoltageV: 10 }));
  assert.ok(r1 && r2 && r3);

  assert.equal(summarize([]).values.mean_forward_rd_ohm, null);
  assert.equal(summarize(null).values.knee_voltage_v, null);
  assert.equal(summarize(undefined).values.max_forward_current_mA, null);

  const single = summarize(r2);
  assert.equal(single.values.mean_forward_rd_ohm, r2.dynamic_resistance_ohm);

  const wrapped = summarize([{ values: r1 }, r2, r3]);
  assert.ok(wrapped.items.length === 4);
  assert.ok(Math.abs(wrapped.values.reverse_saturation_uA - 0.01) < 0.002);
  assert.ok(Math.abs(wrapped.values.max_forward_current_mA - r2.current_mA) < 0.01);
});
