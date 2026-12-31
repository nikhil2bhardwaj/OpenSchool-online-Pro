import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, intensityAtY, step, captureReading, summarize, snapToStep, BOUNDS } from "./sim.js";

test("default a=0.20 mm, lambda=633 nm, D=1.00 m gives y1=3.17 mm and W=6.33 mm", () => {
  const res = evaluate({});
  assert.equal(res.first_min_y_mm, 3.17);
  assert.equal(res.central_max_width_mm, 6.33);
  assert.equal(res.inv_slit_mm, 5.0);
  assert.deepEqual(res.faults, []);
  assert.equal(res.canLog, true);
  assert.equal(captureReading(createInitialState()).central_max_width_mm, 6.33);
});

test("intensityAtY hits 1 at center and 0 at first dark minimum y1 = lambda*D/a", () => {
  const i0 = intensityAtY(0, { slit_width_mm: 0.2, wavelength_nm: 633, screen_distance_m: 1.0 });
  assert.equal(i0, 1);
  const y1 = 3.165;
  const i1 = intensityAtY(y1, { slit_width_mm: 0.2, wavelength_nm: 633, screen_distance_m: 1.0 });
  assert.ok(i1 < 1e-4, `expected zero at first dark minimum, got ${i1}`);
});

test("wide slit a >= 1.20 mm triggers slit_too_wide_geometric_shadow", () => {
  const res = evaluate({ slit_width_mm: 1.5 });
  assert.equal(res.faults.length, 1);
  assert.equal(res.faults[0].code, "slit_too_wide_geometric_shadow");
  assert.equal(res.canLog, false);
  assert.equal(captureReading({ slit_width_mm: 1.5 }), null);
});

test("step(null) resets safely, clamps bounds, and summarize fits slope = 2*lambda*D", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  const clamped = step(createInitialState(), { type: "set", key: "slit_width_mm", value: 99 });
  assert.equal(clamped.slit_width_mm, BOUNDS.slit_width_mm.max);
  assert.equal(snapToStep(1.25, 0.5, -5, 5), 1.5);
  assert.equal(snapToStep(-1.25, 0.5, -5, 5), -1.5);

  const empty = summarize([]);
  assert.equal(empty.values.central_max_width_mm, null);

  const single = summarize(evaluate({ slit_width_mm: 0.4, wavelength_nm: 500, screen_distance_m: 1.2 }));
  assert.equal(single.values.central_max_width_mm, 3.0);

  const multi = summarize([
    evaluate({ slit_width_mm: 0.2, wavelength_nm: 500, screen_distance_m: 1.0 }),
    evaluate({ slit_width_mm: 0.25, wavelength_nm: 500, screen_distance_m: 1.0 }),
    evaluate({ slit_width_mm: 0.5, wavelength_nm: 500, screen_distance_m: 1.0 })
  ]);
  assert.ok(Math.abs(multi.fit.slope - 1.0) < 0.01, `expected slope ≈ 1.0 mm², got ${multi.fit.slope}`);
});
