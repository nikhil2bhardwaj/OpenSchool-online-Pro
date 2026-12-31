import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, step, evaluate, captureReading, summarize } from "./sim.js";

test("default state u=-30 cm yields exact v=-30 cm, f=-15 cm, m=-1 and zero faults", () => {
  const s = createInitialState();
  const d = evaluate(s);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
  assert.ok(Math.abs(d.vCm - (-30)) < 0.01);
  assert.ok(Math.abs(d.focalLengthCm - (-15)) < 0.01);
  assert.ok(Math.abs(d.magnification - (-1)) < 0.01);
  assert.equal(evaluate({}).faults.length, 0);
});

test("u=-45 cm gives v=-22.5 cm and u=-10 cm triggers virtual image fault", () => {
  const d45 = evaluate(createInitialState({ objectDistCm: 45 }));
  assert.ok(Math.abs(d45.vCm - (-22.5)) < 0.05);
  assert.ok(Math.abs(d45.magnification - (-0.5)) < 0.01);
  const d10 = evaluate(createInitialState({ objectDistCm: 10 }));
  assert.equal(d10.isVirtual, true);
  assert.equal(d10.canLog, false);
  assert.ok(d10.faults.some((f) => f.code === "object_inside_focus_virtual_image"));
});

test("step guards, parallax/index faults, and resetFaults", () => {
  const s0 = createInitialState();
  assert.deepEqual(step(null, { type: "reset" }), s0);
  const sp = step(s0, { type: "toggle", key: "parallaxFault" });
  const si = step(sp, { type: "toggle", key: "indexErrorFault" });
  assert.ok(evaluate(si).faults.some((f) => f.code === "parallax_between_pin_and_image"));
  assert.ok(evaluate(si).faults.some((f) => f.code === "index_error_uncorrected"));
  assert.equal(captureReading(si), null);
  assert.equal(evaluate(step(si, { type: "resetFaults" })).faults.length, 0);
});

test("summarize guards empty, null, single, and enveloped rows", () => {
  assert.equal(summarize([]).values.mean_focal_length_cm, null);
  assert.equal(summarize(null).values.percent_error, null);
  const r1 = captureReading(createInitialState({ objectDistCm: 30 }));
  const r2 = captureReading(createInitialState({ objectDistCm: 45 }));
  assert.equal(summarize(r1).values.mean_focal_length_cm, -15);
  const res = summarize([{ values: r1 }, r2]);
  assert.ok(Math.abs(res.values.mean_focal_length_cm - (-15)) < 0.05);
  assert.ok(Math.abs(res.fit.slope - (-1)) < 0.02);
});
