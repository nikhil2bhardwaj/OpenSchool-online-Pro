import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-meter-bridge");

test("meter bridge sim computes Wheatstone balance and resistivity", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const state = mod.createInitialState({ knownResistance: 10, balanceLength: 40 });
  const derived = mod.evaluate(state);
  assert.equal(derived.derived.X_ohm, 15);
  assert.ok(Math.abs(derived.derived.resistivity_ohm_m - 4.71238898038469e-7) < 1e-12);
  assert.ok(Math.abs(derived.trueNullLength - 40) < 1e-9);
});

test("meter bridge sim guards null/invalid and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const s = mod.step(null, { type: "set", key: "balanceLength", value: 50 });
  assert.ok(s && typeof s === "object");
  const d = mod.evaluate(mod.createInitialState({ polarityReversed: true, looseContact: true }));
  assert.ok(Array.isArray(d.faults) && d.faults.length > 0);
  const cleared = mod.step(mod.createInitialState({ polarityReversed: true, looseContact: true }), { type: "resetFaults" });
  assert.equal(cleared.polarityReversed, false);
  assert.equal(cleared.looseContact, false);
});

test("meter bridge sim stores lengths/positions in SI meters and looseContact varies with tSec", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const state = mod.createInitialState({ knownResistance: 10, balanceLength: 40 });
  assert.equal(state.bridgeLengthM, 1.0);
  assert.ok(state.balanceLengthM >= 0 && state.balanceLengthM <= 1);
  assert.ok(state.jockeyPosM >= 0 && state.jockeyPosM <= 1);

  const base = mod.createInitialState({ knownResistance: 10, balanceLength: 40, looseContact: true });
  const d1 = mod.evaluate(base, { tSec: 0.2 });
  const d2 = mod.evaluate(base, { tSec: 1.7 });
  assert.notEqual(d1.deflectionDiv, d2.deflectionDiv);
});

test("meter bridge sim jockey-adjust and SI sync", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const s0 = mod.createInitialState({ balanceLength: 40 });
  const s1 = mod.step(s0, { type: "jockey-adjust", delta: 5 });
  assert.equal(s1.balanceLength, 45);
  assert.ok(Math.abs(s1.balanceLengthM - 0.45) < 1e-9);
  assert.ok(Math.abs(s1.jockeyPosM - 0.45) < 1e-9);
});

test("meter bridge spec exposes 4 boolean toggles and worked_examples >= 2", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const keys = spec.parameters.map((p) => p.key);
  for (const k of ["keyClosed", "polarityReversed", "looseContact", "jockeyScraped"]) {
    assert.ok(keys.includes(k), `missing toggle ${k}`);
  }
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  assert.ok(Array.isArray(spec.qa_script_actions.fault_state));
  const joined = JSON.stringify(spec.qa_script_actions.fault_state);
  assert.ok(joined.includes("looseContact") || joined.includes("polarityReversed"), "fault_state must trigger a real fault");
});

test("meter bridge spec worked_examples[1] includes R = 10.0 Ω and no ? artifacts", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const ex = spec.worked_examples[1];
  assert.ok(ex, "worked_examples[1] missing");
  assert.ok(JSON.stringify(ex.given).includes("10.0"), "given must include R = 10.0 Ω");
  const blob = JSON.stringify(ex);
  assert.ok(!blob.includes("?"), "worked_examples[1] must not contain ? draft artifacts");
});

test("meter bridge content v6/v7 include model_answer placeholders", () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const v6 = content.viva_bank.find((v) => v.id === "v6");
  const v7 = content.viva_bank.find((v) => v.id === "v7");
  assert.ok(v6 && v6.model_answer, "v6 missing model_answer");
  assert.ok(v7 && v7.model_answer, "v7 missing model_answer");
  assert.match(v6.model_answer, /\{\{[^}]+\}\}/, "v6.model_answer must contain a placeholder");
  assert.match(v7.model_answer, /\{\{[^}]+\}\}/, "v7.model_answer must contain a placeholder");
});

test("meter bridge view has no innerHTML and guards toast spam", () => {
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(!src.includes("innerHTML"), "view.js must not use innerHTML");
  assert.ok(src.includes("previousCriticalSignature"), "toast must be transition-guarded");
});

test("meter bridge view integrates 960x560 handle, loupe, canvas and bezier wiring", () => {
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(src.includes('setAttribute("viewBox", "0 0 960 560")'), "view must set 960x560 viewBox");
  assert.ok(src.includes("data-interactive-handle"), "view must include interactive handle");
  assert.ok(src.includes("data-loupe"), "view must include loupe");
  assert.ok(src.includes("canvas_utils"), "view must import canvas_utils");
  // cubic bezier paths
  assert.ok(/createElementNS\(SVG_NS,\s*"path"\)/.test(src), "view must create path elements");
  assert.ok(src.includes('"C "') === false || src.includes(" C "), "view must include cubic bezier C commands");
  // more lenient: check for ' C ' in template strings
  assert.ok(/ C /.test(src) || /C \${/.test(src), "view must include cubic bezier C commands");
  // keydown handler removal in destroy
  assert.ok(src.includes('removeEventListener("keydown", keyHandler)'), "destroy must remove keydown handler");
  // canvas transform to 960x560
  assert.ok(src.includes("cssW / 960") && src.includes("cssH / 560"), "canvas must transform to 960x560 coords");
  // no raw red fillRect corner block
  assert.ok(!src.includes('fillRect(10, 10, 80, 20)'), "spinning/red corner block must be removed");
});

test("meter bridge view updates jockey transform, bezier endpoint and loupe on move", () => {
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(src.includes("jockeyG.setAttribute(\"transform\""), "updateJockey must set jockey transform");
  assert.ok(src.includes("cableJockey.setAttribute(\"d\""), "updateJockey must update bezier endpoint");
  assert.ok(src.includes("loupeScaleG.replaceChildren()"), "updateJockey must rebuild loupe scale");
});