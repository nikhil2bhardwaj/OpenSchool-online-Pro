#!/usr/bin/env node
/**
 * OpenSchool-online Zero-Quota Automated Pre-Review Gate
 *
 * Catches recurring mechanical bounce defects before Antigravity diff + 4-PNG review.
 * Pure Node.js ESM — zero browser, zero external packages, exits non-zero on failure.
 *
 * Usage:
 *   node qa/pre_review_gate.mjs --lab <lab-id>
 *   node qa/pre_review_gate.mjs --lab=<lab-id> [--skip-manifest]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  let labId = null;
  let skipManifest = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--lab") {
      labId = argv[i + 1] || null;
      i += 1;
    } else if (arg.startsWith("--lab=")) {
      labId = arg.slice("--lab=".length) || null;
    } else if (arg === "--skip-manifest") {
      skipManifest = true;
    }
  }
  return { labId, skipManifest };
}

function hasUtf8Bom(filePath) {
  const buf = fs.readFileSync(filePath);
  return buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
}

function stripCommentsPreserveLines(source) {
  let out = "";
  let inBlock = false;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (inBlock) {
      if (ch === "*" && next === "/") {
        inBlock = false;
        out += "  ";
        i += 1;
      } else {
        out += ch === "\n" ? "\n" : " ";
      }
      continue;
    }
    if (inSingle) {
      out += ch;
      if (ch === "\\") {
        out += next || "";
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      out += ch;
      if (ch === "\\") {
        out += next || "";
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inTemplate) {
      out += ch;
      if (ch === "\\") {
        out += next || "";
        i += 1;
      } else if (ch === "`") {
        inTemplate = false;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1;
      if (i < source.length) out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlock = true;
      out += "  ";
      i += 1;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === "`") inTemplate = true;
    out += ch;
  }
  return out;
}

function findMatchingLines(source, regex) {
  const cleaned = stripCommentsPreserveLines(source);
  const lines = cleaned.split(/\r?\n/);
  const hits = [];
  for (let i = 0; i < lines.length; i += 1) {
    regex.lastIndex = 0;
    if (regex.test(lines[i])) {
      hits.push({ line: i + 1, text: lines[i].trim() });
    }
  }
  return hits;
}

function resolveLab(labId) {
  const manifestPath = path.join(REPO_ROOT, "docs", "SYLLABUS_MANIFEST.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const entry = (manifest.labs || []).find((l) => l.id === labId) || null;
  if (!entry) {
    throw new Error(`Lab "${labId}" not found in docs/SYLLABUS_MANIFEST.json`);
  }
  const labDir = path.join(REPO_ROOT, "labs", entry.subject, entry.id);
  if (!fs.existsSync(labDir)) {
    throw new Error(`Lab directory not found: ${path.relative(REPO_ROOT, labDir)}`);
  }
  return { manifestEntry: entry, labDir };
}

function findLabQaTests(labId) {
  const qaDir = path.join(REPO_ROOT, "qa");
  const all = fs.readdirSync(qaDir)
    .filter((name) => name.endsWith(".test.mjs"))
    .map((name) => path.join(qaDir, name));

  const matches = [];
  for (const filePath of all) {
    const base = path.basename(filePath);
    if (base === "core.test.mjs" || base === "instrument_math.test.mjs" || base === "mechanics_instruments.test.mjs" || base === "s1_03_regressions.test.mjs" || base === "physics_primers.test.mjs") {
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    if (content.includes(labId)) {
      matches.push(filePath);
    }
  }
  return matches;
}

function countTopLevelArgs(argString) {
  const trimmed = argString.trim();
  if (!trimmed) return 0;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let count = 1;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (inSingle) {
      if (ch === "\\") i += 1;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === "\\") i += 1;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === "\\") i += 1;
      else if (ch === "`") inTemplate = false;
      continue;
    }
    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === "`") inTemplate = true;
    else if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) count += 1;
  }
  return count;
}

function countHostChildren(viewSource) {
  const cleaned = stripCommentsPreserveLines(viewSource);
  const re = /\bhost\.(append|appendChild)\s*\(([^)]*)\)/g;
  let total = 0;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    total += countTopLevelArgs(m[2]);
  }
  return total;
}

function getResolverRegexFromCoreApp() {
  const appPath = path.join(REPO_ROOT, "core", "app.js");
  const appSrc = fs.readFileSync(appPath, "utf8");
  const m = appSrc.match(/function resolvePlaceholders[\s\S]*?\.replace\(\s*(\/[^/]+\/[gimsuy]*)/);
  if (!m) {
    return /\{\{\s*(latest|result|mean)\.([A-Za-z0-9_]+)\s*\}\}/g;
  }
  return eval(m[1]); // static local repo regex literal in core/app.js
}

function collectPlaceholders(obj, prefix = "", out = []) {
  if (typeof obj === "string") {
    const rawMatches = obj.match(/\{\{[^{}]*\}\}/g) || [];
    for (const token of rawMatches) {
      out.push({ path: prefix || "<root>", token });
    }
    return out;
  }
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => collectPlaceholders(item, `${prefix}[${idx}]`, out));
    return out;
  }
  if (obj && typeof obj === "object") {
    for (const [key, value] of Object.entries(obj)) {
      collectPlaceholders(value, prefix ? `${prefix}.${key}` : key, out);
    }
  }
  return out;
}

async function main() {
  const { labId, skipManifest } = parseArgs(process.argv.slice(2));
  if (!labId) {
    console.error("Usage: node qa/pre_review_gate.mjs --lab <lab-id> [--skip-manifest]");
    process.exit(2);
  }

  const failures = [];
  const passes = [];
  const pass = (name, detail = "") => passes.push({ name, detail });
  const fail = (name, detail) => failures.push({ name, detail });

  // 1. UTF-8 BOM check across ALL qa/*.test.mjs
  const qaDir = path.join(REPO_ROOT, "qa");
  const allQaTests = fs.readdirSync(qaDir).filter((f) => f.endsWith(".test.mjs"));
  const bomFiles = allQaTests.filter((f) => hasUtf8Bom(path.join(qaDir, f)));
  if (bomFiles.length) {
    fail("qa_bom", `UTF-8 BOM (EF BB BF) detected in: ${bomFiles.join(", ")}`);
  } else {
    pass("qa_bom", `${allQaTests.length} qa/*.test.mjs files BOM-free`);
  }

  const { manifestEntry, labDir } = resolveLab(labId);
  const relLab = path.relative(REPO_ROOT, labDir).replace(/\\/g, "/");
  const viewPath = path.join(labDir, "view.js");
  const simPath = path.join(labDir, "sim.js");
  const specPath = path.join(labDir, "spec.json");
  const contentPath = path.join(labDir, "content.json");

  const viewSrc = fs.readFileSync(viewPath, "utf8");
  const simSrc = fs.readFileSync(simPath, "utf8");
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const content = JSON.parse(fs.readFileSync(contentPath, "utf8"));

  // 2. Static checks on view.js, sim.js, spec.json, content.json
  const encodingIssues = [];
  for (const [label, src] of [
    [`${relLab}/sim.js`, simSrc],
    [`${relLab}/view.js`, viewSrc],
    [`${relLab}/spec.json`, fs.readFileSync(specPath, "utf8")],
    [`${relLab}/content.json`, fs.readFileSync(contentPath, "utf8")]
  ]) {
    if (src.includes("\uFFFD")) {
      encodingIssues.push(`${label} contains Unicode replacement character U+FFFD`);
    }
  }
  if (encodingIssues.length) {
    fail("encoding:no_fffd", encodingIssues.join("; "));
  } else {
    pass("encoding:no_fffd", "sim.js, view.js, spec.json, content.json clean UTF-8");
  }

  for (const [label, filePath, src] of [
    [`${relLab}/view.js`, viewPath, viewSrc],
    [`${relLab}/sim.js`, simPath, simSrc]
  ]) {
    const fillTextHits = findMatchingLines(src, /\bctx\.fillText\s*\(/);
    if (fillTextHits.length) {
      fail(`${label}:no_fillText`, fillTextHits.map((h) => `L${h.line}`).join(", "));
    } else {
      pass(`${label}:no_fillText`);
    }

    const innerHtmlHits = findMatchingLines(src, /\.innerHTML\b/);
    if (innerHtmlHits.length) {
      fail(`${label}:no_innerHTML`, innerHtmlHits.map((h) => `L${h.line}`).join(", "));
    } else {
      pass(`${label}:no_innerHTML`);
    }

    const cleaned = stripCommentsPreserveLines(src);
    const getDprMatches = cleaned.match(/\bgetDpr\b/g) || [];
    if (getDprMatches.length === 1) {
      fail(`${label}:unused_getDpr`, "getDpr imported/defined but never called");
    } else {
      pass(`${label}:unused_getDpr`);
    }

    const badCssVarFallbacks = findMatchingLines(
      src,
      /\bgetCssVar\s*\([^,)]+,\s*["']\s*(?:#[0-9A-Fa-f]{3,8}|rgba?\s*\()/
    );
    if (badCssVarFallbacks.length) {
      fail(
        `${label}:getCssVar_fallback`,
        `Hardcoded color fallback in getCssVar (must pass ""): ${badCssVarFallbacks.map((h) => `L${h.line}`).join(", ")}`
      );
    } else {
      pass(`${label}:getCssVar_fallback`);
    }

    const rawCanvasColors = findMatchingLines(
      src,
      /\bctx\.(?:fillStyle|strokeStyle|shadowColor)\s*=\s*(?:[^;\n]*?["'`]\s*(?:#[0-9A-Fa-f]{3,8}|rgba?\s*\(|var\s*\(--))/
    );
    if (rawCanvasColors.length) {
      fail(
        `${label}:canvas_raw_color`,
        `Raw hex/rgb(a)/var(--) color assigned to Canvas 2D context (use getCssVar(token, "")): ${rawCanvasColors.map((h) => `L${h.line}`).join(", ")}`
      );
    } else {
      pass(`${label}:canvas_raw_color`);
    }
  }

  // 2b. Reject CSS aspect-ratio: 960/560 hacks that desync Canvas overlay from SVG
  const aspectRatioHackHits = findMatchingLines(viewSrc, /aspect-ratio\s*:\s*960\s*\/\s*560\b/i);
  if (aspectRatioHackHits.length) {
    fail(
      `${relLab}/view.js:no_aspect_ratio_960_560`,
      `Use position:relative SVG/Canvas 1:1 alignment instead of aspect-ratio: 960/560 (${aspectRatioHackHits.map((h) => `L${h.line}`).join(", ")})`
    );
  } else {
    pass(`${relLab}/view.js:no_aspect_ratio_960_560`);
  }

  // 3. hostTwoUp single-panel check
  const cleanedView = stripCommentsPreserveLines(viewSrc);
  const usesHostTwoUp = /\bhostTwoUp\s*:\s*true\b/.test(cleanedView);
  if (usesHostTwoUp) {
    const childCount = countHostChildren(viewSrc);
    if (childCount <= 1) {
      fail(
        `${relLab}/view.js:hostTwoUp`,
        `hostTwoUp: true with only ${childCount} child appended to host (leaves half the bench blank)`
      );
    } else {
      pass(`${relLab}/view.js:hostTwoUp`, `${childCount} children appended to host`);
    }
  } else {
    pass(`${relLab}/view.js:hostTwoUp`, "hostTwoUp not enabled");
  }

  // 4. Hollow test pattern checks in lab's qa/*.test.mjs
  const labQaTests = findLabQaTests(labId);
  if (!labQaTests.length) {
    pass("lab_qa_tests", `No dedicated qa/*.test.mjs found for ${labId}`);
  } else {
    for (const testPath of labQaTests) {
      const relTest = path.relative(REPO_ROOT, testPath).replace(/\\/g, "/");
      const testSrc = fs.readFileSync(testPath, "utf8");
      const hollowHits = [];

      for (const h of findMatchingLines(testSrc, /\bassert\.ok\s*\(\s*true\b/)) {
        hollowHits.push(`L${h.line} assert.ok(true)`);
      }
      for (const h of findMatchingLines(testSrc, /\b\w*[Ss]rc\.includes\s*\(/)) {
        hollowHits.push(`L${h.line} src.includes()`);
      }
      for (const h of findMatchingLines(testSrc, /\breadFileSync\s*\([^)]*\.(?:m?js|html|css)["'][\s\S]{0,80}\.includes\s*\(/)) {
        hollowHits.push(`L${h.line} readFileSync source .includes()`);
      }
      for (const h of findMatchingLines(testSrc, /\breadFileSync\s*\([^)]*\.(?:js|mjs)["']/)) {
        hollowHits.push(`L${h.line} readFileSync on JS source`);
      }
      for (const h of findMatchingLines(testSrc, /\bwhile\s*\(\s*(?:\w+\.)?(?:queue|rafQueue|raf)\.length\b/)) {
        hollowHits.push(`L${h.line} unbounded while (queue.length)`);
      }

      if (hollowHits.length) {
        fail(`${relTest}:no_hollow_tests`, hollowHits.join("; "));
      } else {
        pass(`${relTest}:no_hollow_tests`);
      }
    }
  }

  // 5. Dynamic import & contract checks for sim.js, spec.json, content.json, SYLLABUS_MANIFEST.json
  const sim = await import(pathToFileURL(simPath).href);

  // 5a. evaluate({}) — strict canLog=true unless spec explicitly declares allows_initial_unloggable
  const PRE_ENDPOINT_TITRATION_ALLOWLIST = new Set(["chem-12-kmno4-titration"]);
  const allowsInitialUnloggable = spec.allows_initial_unloggable === true || PRE_ENDPOINT_TITRATION_ALLOWLIST.has(labId);
  try {
    const d = sim.evaluate({});
    const faults = Array.isArray(d?.faults) ? d.faults : null;
    if (!faults || faults.length !== 0 || (!allowsInitialUnloggable && d.canLog !== true)) {
      fail(
        "sim:evaluate_empty",
        `Expected faults=[]${allowsInitialUnloggable ? "" : " and canLog=true"}, got faults=${JSON.stringify(faults?.map((f) => f.code))} canLog=${d?.canLog}`
      );
    } else {
      pass("sim:evaluate_empty", allowsInitialUnloggable ? "faults=[] (pre-endpoint titration allowlist)" : "faults=[] and canLog=true");
    }
  } catch (err) {
    fail("sim:evaluate_empty", `evaluate({}) threw: ${err.message}`);
  }

  // 5b. step(null, { type: "reset" })
  try {
    const next = sim.step(null, { type: "reset" });
    if (!next || typeof next !== "object" || Array.isArray(next)) {
      fail("sim:step_null_reset", `Expected plain object, got ${typeof next}`);
    } else {
      pass("sim:step_null_reset");
    }
  } catch (err) {
    fail("sim:step_null_reset", `step(null, { type: "reset" }) threw: ${err.message}`);
  }

  // 5c. summarize(singleObj) and summarize([])
  try {
    const init = sim.createInitialState();
    const row = sim.captureReading(init) || sim.evaluate(init);
    const sOne = sim.summarize(row);
    const sEmpty = sim.summarize([]);
    if (!sOne || !Array.isArray(sOne.items) || !sEmpty || !Array.isArray(sEmpty.items)) {
      fail("sim:summarize_guards", "summarize() did not return { items: [], values: {} } shape");
    } else {
      pass("sim:summarize_guards");
    }
  } catch (err) {
    fail("sim:summarize_guards", `summarize() threw: ${err.message}`);
  }

  // 5d. spec.json.faults synced with docs/SYLLABUS_MANIFEST.json fault_modes
  const specFaultCodes = (spec.faults || []).map((f) => f.code).filter(Boolean);
  const manifestFaultCodes = new Set(manifestEntry.fault_modes || []);
  const missingInManifest = specFaultCodes.filter((c) => !manifestFaultCodes.has(c));
  if (skipManifest) {
    pass("manifest:fault_sync", `skipped (--skip-manifest); missing=[${missingInManifest.join(", ")}]`);
  } else if (missingInManifest.length) {
    fail(
      "manifest:fault_sync",
      `docs/SYLLABUS_MANIFEST.json missing fault_modes for ${labId}: ${missingInManifest.join(", ")}`
    );
  } else {
    pass("manifest:fault_sync", `${specFaultCodes.length} faults synced`);
  }

  // 5e. spec.json.worked_examples >= 2 with zero '?' draft placeholders
  const worked = spec.worked_examples;
  if (!Array.isArray(worked) || worked.length < 2) {
    fail("spec:worked_examples", `Expected >= 2 worked_examples, got ${Array.isArray(worked) ? worked.length : 0}`);
  } else if (JSON.stringify(worked).includes("?")) {
    fail("spec:worked_examples", "worked_examples contains '?' draft placeholder");
  } else {
    pass("spec:worked_examples", `${worked.length} clean examples`);
  }

  // 5f. content.json placeholders match core/app.js resolvePlaceholders() keys
  const resolverRegex = getResolverRegexFromCoreApp();
  const singleMatchRe = new RegExp(`^${resolverRegex.source}$`);
  const initState = sim.createInitialState();
  const sampleRow = sim.captureReading(initState) || sim.evaluate(initState) || {};
  const altRow = { ...sampleRow };
  for (const k of Object.keys(altRow)) {
    if (typeof altRow[k] === "number" && Number.isFinite(altRow[k])) {
      altRow[k] = altRow[k] === 0 ? 1 : altRow[k] * 1.25;
    }
  }
  const sampleEval = sim.evaluate(initState) || {};
  const sampleSummary = sim.summarize([sampleRow, altRow])?.values || {};
  const obsColKeys = new Set((spec.observation_table?.columns || []).map((c) => c.key));
  const outputKeys = new Set((spec.outputs || []).map((o) => o.key));

  const validKeys = {
    latest: new Set([...Object.keys(sampleRow), ...Object.keys(sampleEval), ...obsColKeys]),
    result: new Set([...Object.keys(sampleSummary), ...Object.keys(sampleEval), ...outputKeys]),
    mean: new Set([...Object.keys(sampleRow), ...obsColKeys])
  };

  const placeholders = collectPlaceholders(content);
  const badPlaceholders = [];
  for (const { path: fieldPath, token } of placeholders) {
    const m = token.match(singleMatchRe);
    if (!m) {
      badPlaceholders.push(`${fieldPath}: invalid syntax ${token}`);
      continue;
    }
    const scope = m[1];
    const key = m[2];
    if (!validKeys[scope].has(key)) {
      badPlaceholders.push(`${fieldPath}: unknown key ${scope}.${key}`);
    }
  }

  // Also ensure uses_student_readings: true has placeholders in BOTH question and model_answer
  for (const item of content.viva_bank || []) {
    if (item.uses_student_readings) {
      const qTokens = String(item.question || "").match(/\{\{[^{}]*\}\}/g) || [];
      const aTokens = String(item.model_answer || "").match(/\{\{[^{}]*\}\}/g) || [];
      if (!qTokens.length) badPlaceholders.push(`viva_bank.${item.id}.question: missing {{...}} placeholder`);
      if (!aTokens.length) badPlaceholders.push(`viva_bank.${item.id}.model_answer: missing {{...}} placeholder`);
    }
  }

  if (badPlaceholders.length) {
    fail("content:placeholders", badPlaceholders.join("; "));
  } else {
    pass("content:placeholders", `${placeholders.length} placeholder(s) verified against core/app.js`);
  }

  // 5g. Capture integrity: fail if any two of 01/02/03 PNGs are byte-identical
  const artifactsDir = path.join(REPO_ROOT, "qa", "artifacts", labId);
  const captureNames = ["01_desktop_initial.png", "02_desktop_active.png", "03_desktop_fault_or_graph.png"];
  const existingCaptures = captureNames
    .map((name) => ({ name, full: path.join(artifactsDir, name) }))
    .filter((entry) => fs.existsSync(entry.full));
  if (existingCaptures.length >= 2) {
    const byHash = new Map();
    const dupPairs = [];
    for (const entry of existingCaptures) {
      const hash = crypto.createHash("sha256").update(fs.readFileSync(entry.full)).digest("hex");
      if (byHash.has(hash)) {
        dupPairs.push(`${byHash.get(hash)} === ${entry.name}`);
      } else {
        byHash.set(hash, entry.name);
      }
    }
    if (dupPairs.length) {
      fail("captures:no_duplicates", `Byte-identical screenshots detected: ${dupPairs.join(", ")}`);
    } else {
      pass("captures:no_duplicates", `${existingCaptures.length} screenshot(s) distinct`);
    }
  } else {
    pass("captures:no_duplicates", "fewer than 2 captures present (skipped)");
  }

  // Summary output
  console.log(`\npre_review_gate: ${labId}`);
  for (const p of passes) {
    console.log(`  [PASS] ${p.name}${p.detail ? ` — ${p.detail}` : ""}`);
  }
  for (const f of failures) {
    console.error(`  [FAIL] ${f.name} — ${f.detail}`);
  }
  console.log(`\nSummary: ${passes.length} passed, ${failures.length} failed.`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((err) => {
  console.error(`[ERROR] ${err.message}`);
  process.exit(2);
});
