import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize } from "./sim.js";

test("default state u=-30 cm yields exact v=+30 cm, f=+15 cm, m=-1 and zero faults", () => {
  const s = createInitialState();
  const d = evaluate(s);
  assert.equal(d.uCm, -30);
  assert.equal(d.vCm, 30);
  assert.equal(d.focalLengthCm, 15);
  assert.equal(d.magnification, -1);
  assert.deepEqual(d.faults, []);
  assert.equal(d.canLog, true);
  assert.deepEqual(evaluate({}).faults, []);
  assert.equal(evaluate({}).canLog, true);
});

test("u=-45 cm gives v=+22.5 cm and m=-0.50; faults trigger and reset cleanly", () => {
  const s45 = step(createInitialState(), { type: "set", key: "objectDistCm", value: 45 });
  const d45 = evaluate(s45);
  assert.equal(d45.vCm, 22.5);
  assert.equal(d45.focalLengthCm, 15);
  assert.equal(d45.magnification, -0.5);

  const sSign = step(s45, { type: "toggle", key: "signConventionFault" });
  assert.ok(evaluate(sSign).faults.some((f) => f.code === "sign_convention_error_positive_u"));
  assert.equal(captureReading(sSign), null);

  const sAxis = step(s45, { type: "set", key: "pinOffsetCm", value: 2.5 });
  assert.ok(evaluate(sAxis).faults.some((f) => f.code === "pin_height_off_principal_axis"));
  assert.equal(captureReading(sAxis), null);

  const sFixed = step(step(sSign, { type: "set", key: "pinOffsetCm", value: 2.5 }), { type: "resetFaults" });
  assert.deepEqual(evaluate(sFixed).faults, []);
  assert.equal(evaluate(sFixed).canLog, true);
});

test("signConventionFault at default u=30 cm guards u-v=0 (never Infinity or NaN)", () => {
  const sDefaultFault = step(createInitialState(), { type: "toggle", key: "signConventionFault" });
  const dDefaultFault = evaluate(sDefaultFault);
  assert.equal(dDefaultFault.uCm, 30);
  assert.equal(dDefaultFault.vCm, 30);
  assert.equal(dDefaultFault.focalLengthCm, null);
  assert.notEqual(dDefaultFault.focalLengthCm, Infinity);
  assert.equal(Number.isNaN(dDefaultFault.focalLengthCm), false);
  assert.ok(dDefaultFault.faults.some((f) => f.code === "sign_convention_error_positive_u"));
  assert.equal(dDefaultFault.canLog, false);
  assert.equal(captureReading(sDefaultFault), null);

  const s25Fault = step(step(createInitialState(), { type: "set", key: "objectDistCm", value: 25 }), { type: "toggle", key: "signConventionFault" });
  const d25Fault = evaluate(s25Fault);
  assert.equal(d25Fault.focalLengthCm, -75);
  assert.equal(Number.isFinite(d25Fault.focalLengthCm), true);
});

test("step(null) resets safely and invalid values snap/clamp symmetrically", () => {
  const r = step(null, { type: "reset" });
  assert.equal(r.objectDistCm, 30);
  assert.equal(step(r, { type: "set", key: "objectDistCm", value: 999 }).objectDistCm, 60);
  assert.equal(step(r, { type: "set", key: "objectDistCm", value: 2 }).objectDistCm, 18);
  assert.equal(step(r, { type: "set", key: "pinOffsetCm", value: -2.25 }).pinOffsetCm, -2.5);
  assert.equal(step(r, { type: "junk" }).objectDistCm, 30);
});

test("summarize guards empty, null, single, and enveloped rows and recovers slope +1", () => {
  assert.equal(summarize([]).values.mean_focal_length_cm, null);
  assert.equal(summarize(null).fit, null);
  const r1 = captureReading(createInitialState());
  const r2 = captureReading(step(createInitialState(), { type: "set", key: "objectDistCm", value: 45 }));
  const r3 = captureReading(step(createInitialState(), { type: "set", key: "objectDistCm", value: 25 }));
  assert.equal(summarize(r1).values.mean_focal_length_cm, 15);
  const res = summarize([{ values: r1 }, r2, { values: r3 }]);
  assert.equal(res.values.mean_focal_length_cm, 15);
  assert.ok(Math.abs(res.fit.slope - 1) < 0.02);
});
