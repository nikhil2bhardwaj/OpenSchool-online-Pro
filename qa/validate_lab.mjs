#!/usr/bin/env node
/**
 * OpenSchool-online Automated Gate Runner (Zero External Dependencies)
 * Usage:
 *   node qa/validate_lab.mjs --lab labs/physics/phy-12-meter-bridge
 *   node qa/validate_lab.mjs --all
 *
 * Checks performed:
 *   1. File completeness (spec.json, sim.js, view.js, content.json, sim.test.mjs)
 *   2. Structural schema validation for spec.json and content.json
 *   3. Manifest registration & instrument registry compliance
 *   4. Zero-dependency & purity rules (no CDN URLs, no npm bare imports, no DOM in sim.js)
 *   5. Cross-reference lint (content equation_ids match spec; sim exports required API)
 *   6. Execution of sim.test.mjs via Node's native test runner
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const REPO_ROOT = process.cwd();
const MANIFEST_PATH = path.join(REPO_ROOT, "docs", "SYLLABUS_MANIFEST.json");

const FORBIDDEN_RUNTIME_PATTERNS = [
  { name: "External CDN/HTTP import", regex: /https?:\/\/(cdn|unpkg|jsdelivr|cdnjs|esm\.sh)/i },
  { name: "Bare npm import", regex: /^\s*import\s+.*from\s+["'](?![./]|node:)/m },
  { name: "React/Framework artifact", regex: /\b(from\s+["']react|ReactDOM|createRoot|Vue\.createApp)\b/ }
];

const FORBIDDEN_SIM_PATTERNS = [
  { name: "DOM window access in sim.js", regex: /\bwindow\b/ },
  { name: "DOM document access in sim.js", regex: /\bdocument\b/ },
  { name: "Canvas API in sim.js", regex: /\bgetContext\s*\(/ },
  { name: "AudioContext in sim.js", regex: /\bAudioContext\b/ }
];

function readJson(filePath, errors) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    errors.push(`Invalid JSON in ${path.relative(REPO_ROOT, filePath)}: ${err.message}`);
    return null;
  }
}

function assertFields(obj, requiredFields, contextName, errors) {
  if (!obj || typeof obj !== "object") {
    errors.push(`${contextName} must be a JSON object.`);
    return;
  }
  for (const field of requiredFields) {
    if (!(field in obj) || obj[field] === undefined || obj[field] === null) {
      errors.push(`${contextName} missing required field: "${field}"`);
    }
  }
}

function checkForbiddenPatterns(filePath, patterns, errors) {
  const src = fs.readFileSync(filePath, "utf8");
  for (const rule of patterns) {
    if (rule.regex.test(src)) {
      errors.push(`Purity violation (${rule.name}) in ${path.relative(REPO_ROOT, filePath)}`);
    }
  }
}

async function validateSingleLab(labDir, manifest) {
  const absDir = path.resolve(REPO_ROOT, labDir);
  const errors = [];
  const warnings = [];
  const requiredFiles = ["spec.json", "sim.js", "view.js", "content.json", "sim.test.mjs"];

  for (const file of requiredFiles) {
    const full = path.join(absDir, file);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required file: ${path.relative(REPO_ROOT, full)}`);
    }
  }

  if (errors.length > 0) {
    return { labDir, passed: false, errors, warnings };
  }

  const specPath = path.join(absDir, "spec.json");
  const contentPath = path.join(absDir, "content.json");
  const simPath = path.join(absDir, "sim.js");
  const viewPath = path.join(absDir, "view.js");
  const testPath = path.join(absDir, "sim.test.mjs");

  const spec = readJson(specPath, errors);
  const content = readJson(contentPath, errors);

  // 1. Validate spec.json fields
  assertFields(
    spec,
    [
      "id", "title", "class", "subject", "chapter", "aim",
      "instruments", "constants", "parameters", "outputs",
      "equations", "sign_convention", "faults", "observation_table", "graph"
    ],
    "spec.json",
    errors
  );

  // 2. Validate content.json fields
  assertFields(
    content,
    [
      "lab_id", "ncert_reference", "concept_primer", "apparatus_checklist",
      "procedure_steps", "precautions", "sources_of_error",
      "worked_example", "viva_bank", "exam_traps"
    ],
    "content.json",
    errors
  );

  // 3. Cross-file consistency checks
  if (spec && content) {
    if (spec.id !== content.lab_id) {
      errors.push(`ID mismatch: spec.id="${spec.id}" !== content.lab_id="${content.lab_id}"`);
    }
    if (!content.ncert_reference?.rationalized_2026_verified) {
      errors.push("content.json must explicitly set ncert_reference.rationalized_2026_verified = true");
    }

    const specEqIds = new Set((spec.equations || []).map((e) => e.id));
    for (const eqId of content.concept_primer?.equation_ids || []) {
      if (!specEqIds.has(eqId)) {
        errors.push(`content.json references unknown equation_id "${eqId}" not found in spec.json`);
      }
    }

    if ((content.viva_bank || []).length < 6) {
      errors.push(`content.json viva_bank must contain at least 6 questions (found ${(content.viva_bank || []).length})`);
    }
    const usesReadings = (content.viva_bank || []).some((q) => q.uses_student_readings === true);
    if (!usesReadings) {
      errors.push("content.json viva_bank must include at least 1 question with uses_student_readings: true");
    }
    if ((content.exam_traps || []).length < 3) {
      errors.push(`content.json exam_traps must contain at least 3 Board/JEE/NEET traps`);
    }

    // Check against SYLLABUS_MANIFEST.json if present
    if (manifest) {
      const manifestEntry = manifest.labs.find((l) => l.id === spec.id);
      if (!manifestEntry) {
        warnings.push(`Lab "${spec.id}" is not registered in docs/SYLLABUS_MANIFEST.json`);
      }
      const allowedInstruments = new Set(Object.values(manifest.instrument_registry || {}).flat());
      for (const inst of spec.instruments || []) {
        if (!allowedInstruments.has(inst)) {
          errors.push(`Unregistered instrument "${inst}" in spec.json. Register it in docs/SYLLABUS_MANIFEST.json first.`);
        }
      }
    }
  }

  // 4. Purity checks on sim.js and view.js
  checkForbiddenPatterns(simPath, [...FORBIDDEN_RUNTIME_PATTERNS, ...FORBIDDEN_SIM_PATTERNS], errors);
  checkForbiddenPatterns(viewPath, FORBIDDEN_RUNTIME_PATTERNS, errors);

  // 5. Dynamic ES6 API contract verification on sim.js
  try {
    const simModule = await import(pathToFileURL(simPath).href);
    const requiredExports = ["createInitialState", "step", "evaluateFaults", "computeObservationRow"];
    for (const fnName of requiredExports) {
      if (typeof simModule[fnName] !== "function") {
        errors.push(`sim.js must export function "${fnName}()"`);
      }
    }
    if (typeof simModule.createInitialState === "function" && typeof simModule.step === "function") {
      const s0 = simModule.createInitialState();
      const s1 = simModule.step(s0, 0.016);
      if (!s1 || typeof s1 !== "object") {
        errors.push("sim.js step(initialState, 0.016) must return a valid state object");
      }
    }
  } catch (err) {
    errors.push(`Failed to import/execute sim.js in Node: ${err.message}`);
  }

  // 6. Execute sim.test.mjs using Node's built-in test runner
  const testRun = spawnSync(process.execPath, ["--test", testPath], {
    encoding: "utf8",
    timeout: 30000
  });
  if (testRun.status !== 0) {
    errors.push(`Unit tests failed in sim.test.mjs:\n${testRun.stdout}\n${testRun.stderr}`);
  }

  return {
    labDir: path.relative(REPO_ROOT, absDir),
    labId: spec?.id || path.basename(absDir),
    passed: errors.length === 0,
    errors,
    warnings
  };
}

function discoverAllLabs() {
  const labsRoot = path.join(REPO_ROOT, "labs");
  if (!fs.existsSync(labsRoot)) return [];
  const results = [];
  for (const subj of fs.readdirSync(labsRoot)) {
    const subjDir = path.join(labsRoot, subj);
    if (!fs.statSync(subjDir).isDirectory()) continue;
    for (const lab of fs.readdirSync(subjDir)) {
      const labDir = path.join(subjDir, lab);
      if (fs.statSync(labDir).isDirectory()) {
        results.push(labDir);
      }
    }
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const labIdx = args.indexOf("--lab");
  const runAll = args.includes("--all");
  const jsonOut = args.includes("--json");

  let targets = [];
  if (labIdx !== -1 && args[labIdx + 1]) {
    targets = [args[labIdx + 1]];
  } else if (runAll) {
    targets = discoverAllLabs();
  } else {
    console.error("Usage: node qa/validate_lab.mjs --lab <path> | --all [--json]");
    process.exit(2);
  }

  const manifest = fs.existsSync(MANIFEST_PATH) ? JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) : null;
  const report = [];
  let allPassed = true;

  for (const target of targets) {
    const res = await validateSingleLab(target, manifest);
    report.push(res);
    if (!res.passed) allPassed = false;
  }

  if (jsonOut) {
    console.log(JSON.stringify({ passed: allPassed, results: report }, null, 2));
  } else {
    for (const r of report) {
      const badge = r.passed ? "[PASS]" : "[FAIL]";
      console.log(`${badge} ${r.labId} (${r.labDir})`);
      for (const w of r.warnings) console.log(`  WARN: ${w}`);
      for (const e of r.errors) console.log(`  ERR : ${e}`);
    }
  }

  process.exit(allPassed ? 0 : 1);
}

main();
