import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default 4 mM Fe3+ / 4 mM SCN- at 25 C gives Kc=138 and [Fe(SCN)]2+=1.13 mM", () => {
  const d = evaluate({});
  assert.equal(d.kc_m_inv, 138.0);
  assert.equal(d.complex_conc_mm, 1.13);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("increasing [Fe3+] shifts equilibrium right; fault triggers synced code", () => {
  const dHi = evaluate({ fe3_conc_mm: 8.0 });
  assert.ok(dHi.complex_conc_mm > 1.8 && dHi.complex_conc_mm < 1.9);
  const dCold = evaluate({ temp_c: 15.0 });
  assert.ok(dCold.kc_m_inv > 138.0);
  const sf = step(createInitialState(), { type: "toggle", key: "control_tube_altered_fault" });
  const df = evaluate(sf);
  assert.equal(df.faults[0].code, "reference_control_tube_altered");
  assert.equal(df.canLog, false);
  assert.equal(captureReading(sf), null);
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.75, 0.5, -2, 2), -1.0);
  assert.equal(summarize([]).values.complex_conc_mm, null);
  assert.equal(summarize(captureReading(createInitialState())).values.complex_conc_mm, 1.13);
});
