import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("S1-03: no physics lab view or gallery imports mechanics via apparatus shim", () => {
  const files = [];
  const gallery = path.join(ROOT, "instruments", "gallery.js");
  files.push(gallery);
  const physicsLabsDir = path.join(ROOT, "labs", "physics");
  for (const entry of fs.readdirSync(physicsLabsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const viewPath = path.join(physicsLabsDir, entry.name, "view.js");
    if (fs.existsSync(viewPath)) files.push(viewPath);
  }
  const offenders = [];
  for (const filePath of files) {
    const source = fs.readFileSync(filePath, "utf8");
    // Match any import/re-export whose specifier contains apparatus
    if (/from\s*["'][^"']*apparatus[^"']*["']/.test(source) || /import\s*["'][^"']*apparatus[^"']*["']/.test(source)) {
      offenders.push(path.relative(ROOT, filePath));
    }
  }
  assert.deepEqual(offenders, [], `Files still depend on apparatus shim: ${offenders.join(", ")}`);
});

test("S1-03: optics instruments use clean n1/n2 subscripts and zero mojibake", () => {
  const filePath = path.join(ROOT, "instruments", "optics", "instruments.js");
  const source = fs.readFileSync(filePath, "utf8");
  assert.ok(source.includes("n₁"), "missing n₁ subscript");
  assert.ok(source.includes("n₂"), "missing n₂ subscript");
  for (const seq of ["Ã", "â€", "Â"]) {
    assert.ok(!source.includes(seq), `mojibake sequence found: ${seq}`);
  }
});

test("S1-03: apparatus.js shim is retired (file absent)", () => {
  const filePath = path.join(ROOT, "instruments", "physics", "apparatus.js");
  assert.ok(!fs.existsSync(filePath), "instruments/physics/apparatus.js should be deleted");
});