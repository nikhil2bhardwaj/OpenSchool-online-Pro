#!/usr/bin/env node
/**
 * OpenSchool-online Static ES Module Import-Graph, Syntax & SW Precache Checker
 * Zero external dependencies — Node built-ins only.
 *
 * Usage:
 *   node qa/check_imports.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_DIRS = ["core", "instruments", "labs"];
const LAB_RUNTIME_FILES = ["spec.json", "content.json", "sim.js", "view.js"];

function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

/**
 * Strip line and block comments while preserving string, char, and template
 * literal boundaries (plus newlines so line numbers remain stable).
 */
export function stripComments(source) {
  let out = "";
  let i = 0;
  const len = source.length;
  let state = "code"; // code | single | double | template | line_comment | block_comment

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line_comment";
        out += "  ";
        i += 2;
      } else if (ch === "/" && next === "*") {
        state = "block_comment";
        out += "  ";
        i += 2;
      } else if (ch === "'") {
        state = "single";
        out += ch;
        i += 1;
      } else if (ch === '"') {
        state = "double";
        out += ch;
        i += 1;
      } else if (ch === "`") {
        state = "template";
        out += ch;
        i += 1;
      } else {
        out += ch;
        i += 1;
      }
    } else if (state === "line_comment") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else {
        out += " ";
      }
      i += 1;
    } else if (state === "block_comment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
      } else {
        out += ch === "\n" ? "\n" : " ";
        i += 1;
      }
    } else if (state === "single" || state === "double" || state === "template") {
      const quote = state === "single" ? "'" : state === "double" ? '"' : "`";
      if (ch === "\\" && i + 1 < len) {
        out += ch + next;
        i += 2;
      } else if (ch === quote) {
        state = "code";
        out += ch;
        i += 1;
      } else {
        out += ch;
        i += 1;
      }
    }
  }
  return out;
}

/**
 * Parse a JS/MJS file's static imports and exports from comment-stripped source.
 */
export function parseModuleSyntax(source) {
  const clean = stripComments(source);
  const imports = [];
  const exports = new Set();
  const reExports = [];
  const starExports = [];

  // Static import ... from "..."
  const importFromRe = /(?:^|[\s;])import\s+([\s\S]*?)\s+from\s*["']([^"']+)["']/g;
  for (const m of clean.matchAll(importFromRe)) {
    const clause = m[1].trim();
    const spec = m[2];
    const named = [];
    let defaultImport = false;
    let namespaceImport = false;
    const braceMatch = clause.match(/\{([\s\S]*?)\}/);
    if (braceMatch) {
      for (const part of braceMatch[1].split(",")) {
        const item = part.trim();
        if (!item) continue;
        const asMatch = item.match(/^([A-Za-z_$][\w$]*)\s+as\s+[A-Za-z_$][\w$]*$/);
        named.push(asMatch ? asMatch[1] : item);
      }
    }
    const withoutBraces = clause.replace(/\{[\s\S]*?\}/, "").trim();
    if (/\*\s+as\s+[A-Za-z_$][\w$]*/.test(withoutBraces)) namespaceImport = true;
    else if (withoutBraces.replace(/,/g, "").trim()) defaultImport = true;
    imports.push({ spec, named, defaultImport, namespaceImport, kind: "import" });
  }

  // Side-effect import "..."
  const sideEffectRe = /(?:^|[\s;])import\s*["']([^"']+)["']/g;
  for (const m of clean.matchAll(sideEffectRe)) {
    imports.push({ spec: m[1], named: [], defaultImport: false, namespaceImport: false, kind: "side-effect" });
  }

  // Direct exports: export function/const/let/var/class Name
  const declRe = /(?:^|[\s;])export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g;
  for (const m of clean.matchAll(declRe)) exports.add(m[1]);

  // Destructured exports: export const { a, b: c } = ... / export const [a, b] = ...
  const defaultRe = /(?:^|[\s;])export\s+default\b/;
  if (defaultRe.test(clean)) exports.add("default");

  // export { ... } [from "..."]
  const exportListRe = /(?:^|[\s;])export\s*\{([\s\S]*?)\}(?:\s*from\s*["']([^"']+)["'])?/g;
  for (const m of clean.matchAll(exportListRe)) {
    const items = [];
    for (const part of m[1].split(",")) {
      const item = part.trim();
      if (!item) continue;
      const asMatch = item.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
      const localName = asMatch ? asMatch[1] : item;
      const exportedName = asMatch ? asMatch[2] : item;
      exports.add(exportedName);
      items.push({ localName, exportedName });
    }
    if (m[2]) {
      reExports.push({ spec: m[2], items });
    }
  }

  // export * [as ns] from "..."
  const exportStarRe = /(?:^|[\s;])export\s*\*(?:\s+as\s+([A-Za-z_$][\w$]*))?\s+from\s*["']([^"']+)["']/g;
  for (const m of clean.matchAll(exportStarRe)) {
    if (m[1]) {
      exports.add(m[1]);
      reExports.push({ spec: m[2], items: [] });
    } else {
      starExports.push(m[2]);
    }
  }

  return { imports, exports, reExports, starExports };
}

/**
 * Parse a JS/MJS module using Node's strict ESM syntax checker.
 */
export function checkSyntax(filePath, source, displayName = filePath) {
  const res = spawnSync(process.execPath, ["--check", "--input-type=module"], {
    input: source,
    encoding: "utf8"
  });
  if (res.status !== 0) {
    const raw = (res.stderr || res.stdout || "Syntax error").trim();
    const cleaned = raw.replaceAll("[stdin]", displayName).split(/\r?\n/).slice(0, 6).join("\n");
    return { ok: false, message: cleaned };
  }
  return { ok: true, message: null };
}

function collectFiles(repoRoot) {
  const files = [];
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|mjs)$/.test(entry.name)) files.push(full);
    }
  }
  for (const sub of SCAN_DIRS) walk(path.join(repoRoot, sub));
  const swPath = path.join(repoRoot, "sw.js");
  if (fs.existsSync(swPath)) files.push(swPath);
  return files.sort();
}

export function resolveExports(filePath, parsedMap, visited = new Set()) {
  if (visited.has(filePath)) return new Set();
  visited.add(filePath);
  const parsed = parsedMap.get(filePath);
  if (!parsed) return new Set();

  const all = new Set(parsed.exports);
  for (const spec of parsed.starExports) {
    if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
    const target = path.resolve(path.dirname(filePath), spec);
    if (!parsedMap.has(target)) continue;
    for (const sym of resolveExports(target, parsedMap, visited)) {
      if (sym !== "default") all.add(sym);
    }
  }
  return all;
}

function parsePrecacheList(swSource) {
  const match = swSource.match(/const\s+CORE_PRECACHE\s*=\s*\[([\s\S]*?)\];/);
  if (!match) return null;
  const list = [];
  for (const entry of match[1].matchAll(/["']([^"']+)["']/g)) {
    list.push(entry[1]);
  }
  return list;
}

export function checkServiceWorkerPrecache(repoRoot) {
  const errors = [];
  const swPath = path.join(repoRoot, "sw.js");
  if (!fs.existsSync(swPath)) {
    errors.push({ type: "SW_MISSING", file: "sw.js", message: "sw.js not found" });
    return { errors, precacheCount: 0, implementedLabCount: 0 };
  }

  const swSource = fs.readFileSync(swPath, "utf8");
  const precache = parsePrecacheList(swSource);
  if (!precache) {
    errors.push({ type: "SW_PARSE_ERROR", file: "sw.js", message: "CORE_PRECACHE array not found in sw.js" });
    return { errors, precacheCount: 0, implementedLabCount: 0 };
  }

  const precacheSet = new Set(precache);
  for (const entry of precacheSet) {
    if (entry === "./") continue;
    const normalized = entry.replace(/^\.\//, "");
    const abs = path.resolve(repoRoot, normalized);
    if (!fs.existsSync(abs)) {
      errors.push({
        type: "SW_MISSING_FILE",
        file: "sw.js",
        target: entry,
        message: `CORE_PRECACHE entry does not exist on disk: ${entry}`
      });
    }
  }

  const manifestPath = path.join(repoRoot, "docs", "SYLLABUS_MANIFEST.json");
  let implementedLabCount = 0;
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    for (const lab of manifest.labs || []) {
      if (lab.status !== "implemented") continue;
      implementedLabCount += 1;
      for (const fname of LAB_RUNTIME_FILES) {
        const expected = `./labs/${lab.subject}/${lab.id}/${fname}`;
        if (!precacheSet.has(expected)) {
          errors.push({
            type: "SW_MISSING_LAB_FILE",
            file: "sw.js",
            labId: lab.id,
            target: expected,
            message: `Implemented lab "${lab.id}" is missing from CORE_PRECACHE: ${expected}`
          });
        }
      }
    }
  }

  return { errors, precacheCount: precacheSet.size, implementedLabCount };
}

export function checkImports({ repoRoot = DEFAULT_REPO_ROOT } = {}) {
  const files = collectFiles(repoRoot);
  const parsedMap = new Map();
  const errors = [];
  let edgesChecked = 0;

  // Phase 1: Syntax check + parse module exports/imports
  for (const filePath of files) {
    const rel = toPosix(path.relative(repoRoot, filePath));
    const source = fs.readFileSync(filePath, "utf8");
    const syntax = checkSyntax(filePath, source, rel);
    if (!syntax.ok) {
      errors.push({
        type: "SYNTAX_ERROR",
        file: rel,
        message: syntax.message
      });
    }
    parsedMap.set(filePath, parseModuleSyntax(source));
  }

  // Phase 2: Resolve relative imports & re-exports + verify named symbols
  for (const filePath of files) {
    const rel = toPosix(path.relative(repoRoot, filePath));
    const parsed = parsedMap.get(filePath);
    const isTestFile = /\.test\.mjs$/.test(filePath);

    for (const imp of parsed.imports) {
      if (!imp.spec.startsWith("./") && !imp.spec.startsWith("../")) {
        if (!isTestFile && !imp.spec.startsWith("node:")) {
          errors.push({
            type: "NON_RELATIVE_IMPORT",
            file: rel,
            spec: imp.spec,
            message: `Non-relative import in runtime module: "${imp.spec}"`
          });
        } else if (!isTestFile && imp.spec.startsWith("node:")) {
          errors.push({
            type: "NODE_IMPORT_IN_RUNTIME",
            file: rel,
            spec: imp.spec,
            message: `Node built-in import forbidden in runtime module: "${imp.spec}"`
          });
        }
        continue;
      }

      edgesChecked += 1;
      const target = path.resolve(path.dirname(filePath), imp.spec);
      const targetRel = toPosix(path.relative(repoRoot, target));
      if (!fs.existsSync(target)) {
        errors.push({
          type: "ERR_MODULE_NOT_FOUND",
          file: rel,
          spec: imp.spec,
          target: targetRel,
          message: `Missing import target "${imp.spec}" (resolved to ${targetRel})`
        });
        continue;
      }

      if (imp.named.length || imp.defaultImport) {
        const targetExports = resolveExports(target, parsedMap);
        for (const sym of imp.named) {
          if (!targetExports.has(sym)) {
            errors.push({
              type: "MISSING_EXPORT",
              file: rel,
              spec: imp.spec,
              target: targetRel,
              symbol: sym,
              message: `Imported symbol "${sym}" is not exported by ${targetRel}`
            });
          }
        }
        if (imp.defaultImport && !targetExports.has("default")) {
          errors.push({
            type: "MISSING_EXPORT",
            file: rel,
            spec: imp.spec,
            target: targetRel,
            symbol: "default",
            message: `Default import is not exported by ${targetRel}`
          });
        }
      }
    }

    for (const re of parsed.reExports) {
      if (!re.spec.startsWith("./") && !re.spec.startsWith("../")) continue;
      edgesChecked += 1;
      const target = path.resolve(path.dirname(filePath), re.spec);
      const targetRel = toPosix(path.relative(repoRoot, target));
      if (!fs.existsSync(target)) {
        errors.push({
          type: "ERR_MODULE_NOT_FOUND",
          file: rel,
          spec: re.spec,
          target: targetRel,
          message: `Missing re-export target "${re.spec}" (resolved to ${targetRel})`
        });
        continue;
      }

      if (re.items.length) {
        const targetExports = resolveExports(target, parsedMap);
        for (const item of re.items) {
          if (!targetExports.has(item.localName)) {
            errors.push({
              type: "MISSING_EXPORT",
              file: rel,
              spec: re.spec,
              target: targetRel,
              symbol: item.localName,
              message: `Re-exported symbol "${item.localName}" is not exported by ${targetRel}`
            });
          }
        }
      }
    }

    for (const spec of parsed.starExports) {
      if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
      edgesChecked += 1;
      const target = path.resolve(path.dirname(filePath), spec);
      const targetRel = toPosix(path.relative(repoRoot, target));
      if (!fs.existsSync(target)) {
        errors.push({
          type: "ERR_MODULE_NOT_FOUND",
          file: rel,
          spec,
          target: targetRel,
          message: `Missing export-* target "${spec}" (resolved to ${targetRel})`
        });
      }
    }
  }

  // Phase 3: Service Worker precache check
  const swResult = checkServiceWorkerPrecache(repoRoot);
  errors.push(...swResult.errors);

  return {
    passed: errors.length === 0,
    files_scanned: files.length,
    edges_checked: edgesChecked,
    sw_precache_count: swResult.precacheCount,
    implemented_labs_checked: swResult.implementedLabCount,
    error_count: errors.length,
    errors
  };
}

function main() {
  const result = checkImports();
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 1);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) main();
