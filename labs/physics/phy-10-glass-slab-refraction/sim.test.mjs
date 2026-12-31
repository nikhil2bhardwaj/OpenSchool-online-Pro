import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, step, evaluate, captureReading, summarize } from "./sim.js";

test("default state at i=45°, t=6 cm, n=1.50 has zero faults and exact Snell displacement", () => {
  const s = createInitialState();
  const d = evaluate(s);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
  assert.ok(Math.abs(d.angleRefractionDeg - 28.1255) < 0.02);
  assert.ok(Math.abs(d.displacementCm - 1.975) < 0.01);
  assert.equal(evaluate({}).faults.length, 0);
  assert.equal(evaluate({}).canLog, true);
});

test("worked examples at i=30° and i=60° match analytical lateral displacement", () => {
  const d30 = evaluate(createInitialState({ angleIncidenceDeg: 30 }));
  const d60 = evaluate(createInitialState({ angleIncidenceDeg: 60 }));
  assert.ok(Math.abs(d30.angleRefractionDeg - 19.47) < 0.02);
  assert.ok(Math.abs(d30.displacementCm - 1.163) < 0.01);
  assert.ok(Math.abs(d60.angleRefractionDeg - 35.26) < 0.02);
  assert.ok(Math.abs(d60.displacementCm - 3.075) < 0.01);
});

test("fault triggers, null guards, immutability, and resetFaults", () => {
  const s0 = createInitialState();
  assert.deepEqual(step(null, { type: "reset" }), s0);
  const sOut = step(s0, { type: "set", key: "angleIncidenceDeg", value: 20 });
  assert.ok(evaluate(sOut).faults.some((f) => f.code === "angle_i_outside_30_60_deg"));
  assert.equal(captureReading(sOut), null);

  const sPin = step(sOut, { type: "toggle", key: "pinsTooCloseFault" });
  assert.ok(evaluate(sPin).faults.some((f) => f.code === "pins_too_close_angular_error"));
  const cleared = step(sPin, { type: "resetFaults" });
  assert.equal(evaluate(cleared).faults.length, 0);
  assert.equal(s0.angleIncidenceDeg, 45);
});

test("summarize guards empty, null, undefined, single, and enveloped rows and recovers n", () => {
  assert.equal(summarize([]).values.mean_n, null);
  assert.equal(summarize(null).values.mean_displacement_cm, null);
  assert.equal(summarize(undefined).fit.slope, null);
  const r1 = captureReading(createInitialState({ angleIncidenceDeg: 30 }));
  const r2 = captureReading(createInitialState({ angleIncidenceDeg: 45 }));
  const r3 = captureReading(createInitialState({ angleIncidenceDeg: 60 }));
  const single = summarize(r2);
  assert.ok(Math.abs(single.values.mean_n - 1.5) < 0.01);
  const fitSum = summarize([{ values: r1 }, r2, r3]);
  assert.ok(Math.abs(fitSum.fit.slope - 1.5) < 0.01);
  assert.ok(fitSum.fit.r2 > 0.999);
});
