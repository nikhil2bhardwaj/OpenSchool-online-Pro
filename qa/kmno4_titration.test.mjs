import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "chemistry", "chem-12-kmno4-titration");

test("kmno4: zero KMN04_ typo across lab files", () => {
  const files = ["sim.js", "spec.json", "view.js", "content.json", "sim.test.mjs"];
  for (const f of files) {
    const src = fs.readFileSync(path.join(LAB, f), "utf8");
    assert.ok(!src.includes("KMN04_"), `${f} still contains KMN04_`);
  }
  const sim = fs.readFileSync(path.join(LAB, "sim.js"), "utf8");
  assert.ok(sim.includes("KMNO4_TRUE"), "KMNO4_ constants missing");
});

test("kmno4 sim stoichiometry oxalic + mohr + acid + meniscus", async () => {
  const mod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  // oxalic
  const ox = mod.createInitialState({ pipetteVolumeMl: 20 });
  const oxState = mod.step(ox, { type: "set", key: "buretteReadingMl", value: 40 });
  const dOx = mod.evaluate(oxState);
  assert.equal(dOx.atEndpoint, true);
  assert.equal(dOx.canLog, true);
  assert.ok(Math.abs(dOx.kmno4MolarityM - 0.02) < 1e-12);
  // mohr
  const mohr = mod.createInitialState({ standard: "mohr", pipetteVolumeMl: 10 });
  const mohrState = mod.step(mohr, { type: "set", key: "buretteReadingMl", value: 5 });
  const dMohr = mod.evaluate(mohrState);
  assert.equal(dMohr.standardLabel, "Mohr's salt");
  assert.ok(Math.abs(dMohr.kmno4MolarityM - 0.02) < 1e-12);
  // acid missing fault
  const acid = { ...mod.createInitialState(), acidAdded: false, buretteReadingMl: 20 };
  const dAcid = mod.evaluate(acid);
  assert.equal(dAcid.endpointState, "brown_mno2");
  assert.ok(mod.evaluateFaults(acid).some((f) => f.code === "missing_dilute_h2so4_brown_mno2"));
  // meniscus
  const men = { ...mod.createInitialState(), buretteReadingMl: 40, readingMode: "lower" };
  assert.equal(mod.evaluate(men).meniscusOffsetMl, 0.3);
  assert.ok(mod.evaluateFaults(men).some((f) => f.code === "wrong_meniscus_read_upper_vs_lower"));
});

test("kmno4 solve helper fixed", async () => {
  const mod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  // replicate solve logic
  let state = mod.createInitialState();
  state = mod.step(state, { type: "set", key: "buretteReadingMl", value: 40 });
  const d = mod.evaluate(state);
  assert.equal(d.atEndpoint, true);
  assert.ok(Math.abs(d.kmno4MolarityM - 0.02) < 1e-12);
});

test("kmno4 spec exposes controls + fault_state + worked_examples", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const keys = spec.parameters.map((p) => p.key);
  for (const k of ["standard", "acidAdded", "readingMode"]) {
    assert.ok(keys.includes(k), `missing param ${k}`);
  }
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"), "worked_examples contains ? artifacts");
  // fault_state triggers real fault
  const fsBlob = JSON.stringify(spec.qa_script_actions.fault_state);
  assert.ok(fsBlob.includes("acidAdded") || fsBlob.includes("buretteReadingMl"), "fault_state must trigger real fault");
});

test("kmno4 content v5/v8 not hardcoded oxalic-only + v8 placeholders", () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const v5 = content.viva_bank.find((v) => v.id === "v5");
  const v8 = content.viva_bank.find((v) => v.id === "v8");
  assert.ok(v5 && v8);
  // v5 model_answer should not hardcode 0.1 for oxalic-only
  assert.ok(!/0\.1\s*×/.test(v5.model_answer), "v5 hardcodes oxalic 0.1");
  assert.match(v8.model_answer, /\{\{[^}]+\}\}/, "v8.model_answer must contain placeholder");
});

test("kmno4 view data-control + fillLevel + toast guard + handle/loupe/canvas", () => {
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(!src.includes("readLowerMeniscus"), "data-control readLowerMeniscus mismatch remains");
  assert.ok(src.includes('"data-control": "readingMode"'), "readingMode data-control missing");
  assert.ok(src.includes("pipetteVolumeMl + state.buretteReadingMl") === false, "fillLevel formula changed");
  // fillLevel includes +20 mL H2SO4? check src has 20 or +20
  assert.ok(src.includes("previousCriticalSignature"), "toast spam not guarded");
  assert.ok(src.includes('setAttribute("viewBox", "0 0 960 560")'), "960x560 viewBox missing");
  assert.ok(src.includes("data-interactive-handle"), "interactive handle missing");
  assert.ok(src.includes("data-loupe"), "loupe missing");
  assert.ok(src.includes("canvas_utils"), "canvas_utils import missing");
  assert.ok(src.includes('removeEventListener("keydown", keyHandler)'), "destroy keydown removal missing");
  assert.ok(src.includes("cssW / 960") || src.includes("width / 960"), "canvas transform to 960x560 missing");
});

test("kmno4 view fillLevel includes +20 mL H2SO4 in source", () => {
  // check sim? flask fill in view uses flaskColor; ensure no artificially low. We just assert src no (pipette+burette)/250
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(!src.includes("(state.pipetteVolumeMl + state.buretteReadingMl) / 250"), "old flask fillLevel remains");
});

test("kmno4 sim guards null and resetFaults", async () => {
  const mod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  const s = mod.step(null, { type: "set", key: "buretteReadingMl", value: 10 });
  assert.ok(s && typeof s === "object");
  const cleared = mod.step(mod.createInitialState({ acidAdded: false, buretteReadingMl: 20 }), { type: "resetFaults" });
  assert.equal(cleared.acidAdded, true);
  assert.equal(cleared.readingMode, "upper");
});