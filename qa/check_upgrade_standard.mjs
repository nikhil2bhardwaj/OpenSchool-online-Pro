#!/usr/bin/env node
/**
 * OpenSchool-online Anti-Cheat Upgrade Standard Gate
 *
 * Verifies hard mechanical upgrade requirements in headless Playwright:
 *   a) Main bench SVG uses viewBox="0 0 960 560" (responsive 960x560 coordinate frame).
 *   b) At least one interactive bench handle ([data-interactive-handle]) must be
 *      integrated INSIDE svg[viewBox="0 0 960 560"] (not a detached DOM coin),
 *      have its bounding box contained by that SVG's bounding box, must NOT use
 *      the placeholder glyph "↔" as its trimmed text, carry tabindex="0" and
 *      meaningful ARIA attributes (NOT a range slider), and respond to BOTH a
 *      simulated pointer drag (pointerdown -> pointermove -> pointerup) AND a
 *      keyboard arrow key (ArrowRight/ArrowUp/ArrowLeft/ArrowDown) by mutating
 *      the live instrument/sim readout.
 *   c) For measurement/precision instruments (Vernier, Screw Gauge, Spherometer, Meter Bridge,
 *      Burette, Travelling Microscope, Optical Bench), an optical precision loupe
 *      ([data-loupe] >= 100px diameter) must be visually contained inside the 960x560
 *      bench SVG/stage bounding box, stay inside the 900px desktop fold, render real
 *      magnified scale geometry (>= 6 SVG line/path/rect/circle primitives OR a non-empty
 *      drawn <canvas> inside [data-loupe]), and update on interaction.
 *   d) For continuous-phenomena labs/instruments (liquids/meniscus/swirl, flames, waves/rays,
 *      blur/microscopy, falling ball/pendulum/capillary), at least one non-empty HiDPI
 *      <canvas> (width > 0 && height > 0, drawn pixels) is mounted and wired through
 *      core/canvas_utils.js, and every bench <canvas> must overlap the 960x560 bench
 *      <svg> bounding box by >= 50% of its own area (no disjoint stacked canvas strips).
 *
 * Usage:
 *   node qa/check_upgrade_standard.mjs --lab <lab-id>
 *   node qa/check_upgrade_standard.mjs --gallery
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json"
};

const PRECISION_INSTRUMENT_RE =
  /(VernierCaliper|ScrewGauge|Spherometer|MeterBridge|GraduatedBurette|Burette|TravellingMicroscope|OpticalBench)/i;
const PRECISION_LAB_RE =
  /(vernier|screw-gauge|spherometer|meter-bridge|titration|burette|capillary|travelling-microscope|optical-bench|concave-mirror|convex-lens|convex-mirror|concave-lens|prism-deviation)/i;

const CONTINUOUS_INSTRUMENT_RE =
  /(GraduatedBurette|ConicalFlask|VolumetricPipette|BunsenBurner|DropperBottle|CompoundMicroscope|SimplePendulum|CapillaryTubeRig|StokesViscosityTube|ResonanceTube|ArchimedesRig|SoundReflectionRig|RayTracer2D|SlitDiffractionRig|ThermometerCalorimeter|ChromatographyJar|BeakerCrossRig|GanongPotometer|Respirometer|PunnettSimCanvas|PotatoOsmometer)/i;
const CONTINUOUS_LAB_RE =
  /(titration|burette|flame|burner|ray|wave|diffraction|prism|slab|lens|mirror|microscope|mitosis|cheek|stomata|pollen|osmometer|stokes|pendulum|capillary|resonance|sound|archimedes|buoyancy|liquid|meniscus|swirl|chromatography|kinetics|equilibrium|reaction|tyndall|colloid|potometer|respirometer|enthalpy|salt-analysis)/i;

const CANVAS_UTILS_IMPORT_RE = /canvas_utils\.js/;
const ES_IMPORT_RE = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;

const DESKTOP_VIEWPORT = Object.freeze({ width: 1440, height: 900 });
const DESKTOP_FOLD_PX = 900;
const MIN_LOUPE_SVG_PRIMITIVES = 6;
const MIN_CANVAS_SVG_OVERLAP = 0.5;

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      const relPath = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
      const filePath = path.resolve(rootDir, relPath);

      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

function isLocalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "data:" || parsed.protocol === "blob:" || parsed.protocol === "about:") {
      return true;
    }
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  } catch {
    return true;
  }
}

function parseCliArgs(argv) {
  let labId = null;
  let gallery = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--gallery") {
      gallery = true;
    } else if (arg === "--lab") {
      labId = argv[i + 1] || null;
      i += 1;
    } else if (arg.startsWith("--lab=")) {
      labId = arg.slice("--lab=".length) || null;
    }
  }
  if ((labId && gallery) || (!labId && !gallery)) {
    throw new Error("Usage: node qa/check_upgrade_standard.mjs --lab <lab-id> | --gallery");
  }
  return { labId, gallery };
}

function resolveTarget({ labId, gallery }) {
  if (gallery) {
    return {
      mode: "gallery",
      id: "instrument-gallery",
      urlPath: "/instruments/gallery.html?qa=1",
      rootSelector: "#gallery",
      entryFile: path.join(REPO_ROOT, "instruments", "gallery.js"),
      requiresLoupe: true,
      requiresCanvas: true
    };
  }

  const manifestPath = path.join(REPO_ROOT, "docs", "SYLLABUS_MANIFEST.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const entry = (manifest.labs || []).find((lab) => lab.id === labId);
  if (!entry) {
    throw new Error(`Lab "${labId}" not found in docs/SYLLABUS_MANIFEST.json`);
  }

  const subject = entry.subject || entry.path;
  const viewPath = path.join(REPO_ROOT, "labs", subject, labId, "view.js");
  if (!fs.existsSync(viewPath)) {
    throw new Error(`view.js not found for lab "${labId}" at ${path.relative(REPO_ROOT, viewPath)}`);
  }

  const instruments = Array.isArray(entry.instruments) ? entry.instruments : [];
  const requiresLoupe =
    PRECISION_LAB_RE.test(labId) || instruments.some((inst) => PRECISION_INSTRUMENT_RE.test(inst));
  const requiresCanvas =
    CONTINUOUS_LAB_RE.test(labId) || instruments.some((inst) => CONTINUOUS_INSTRUMENT_RE.test(inst));

  return {
    mode: "lab",
    id: labId,
    urlPath: `/index.html?lab=${encodeURIComponent(labId)}&stage=bench&qa=1`,
    rootSelector: "#bench-view-root",
    entryFile: viewPath,
    instruments,
    requiresLoupe,
    requiresCanvas
  };
}

/**
 * Checks whether the entry module (or its local ES module imports) imports core/canvas_utils.js.
 */
function checkCanvasUtilsImportGraph(entryFile) {
  const visited = new Set();
  const queue = [entryFile];
  const matchedFiles = [];

  while (queue.length > 0) {
    const file = queue.shift();
    if (visited.has(file) || !fs.existsSync(file)) continue;
    visited.add(file);

    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(REPO_ROOT, file).split(path.sep).join("/");
    if (rel === "core/canvas_utils.js") {
      return { used: true, via: matchedFiles };
    }

    ES_IMPORT_RE.lastIndex = 0;
    let match;
    while ((match = ES_IMPORT_RE.exec(src)) !== null) {
      const spec = match[1];
      if (!spec || (!spec.startsWith(".") && !spec.startsWith("/"))) continue;
      const targetPath = spec.startsWith("/")
        ? path.resolve(REPO_ROOT, spec.replace(/^\/+/, ""))
        : path.resolve(path.dirname(file), spec);
      if (!targetPath.startsWith(REPO_ROOT)) continue;
      if (CANVAS_UTILS_IMPORT_RE.test(spec)) {
        matchedFiles.push(rel);
      }
      if (!visited.has(targetPath)) {
        queue.push(targetPath);
      }
    }
  }

  return { used: false, via: matchedFiles };
}

async function readLiveSnapshot(page, rootSelector) {
  return page.evaluate((selector) => {
    const hashString = (input) => {
      let hash = 5381;
      for (let i = 0; i < input.length; i += 1) {
        hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
      }
      return hash.toString(16);
    };

    const root = document.querySelector(selector);
    if (!root) {
      return { text: "", svgText: "", loupeSigs: [], loupeCount: 0 };
    }

    // Collect visible text excluding toast notifications so toast spam never fakes a readout change.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const el = node.parentElement;
        if (!el) return NodeFilter.FILTER_REJECT;
        if (el.closest("#toast, .toast, script, style")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const textParts = [];
    let current = walker.nextNode();
    while (current) {
      const t = (current.nodeValue || "").trim();
      if (t) textParts.push(t);
      current = walker.nextNode();
    }
    const text = textParts.join(" ").replace(/\s+/g, " ").trim();

    const svgText = Array.from(root.querySelectorAll("svg text"))
      .map((n) => (n.textContent || "").trim())
      .filter(Boolean)
      .join(" | ");

    const loupes = Array.from(root.querySelectorAll("[data-loupe]"));
    const loupeSigs = loupes.map((el) => {
      const canvas = el.querySelector("canvas");
      let canvasHash = "";
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        try {
          canvasHash = hashString(canvas.toDataURL());
        } catch {
          canvasHash = "unreadable";
        }
      }
      const attrs = [
        el.getAttribute("data-loupe-value") || "",
        el.getAttribute("aria-label") || "",
        el.getAttribute("style") || ""
      ].join("|");
      const content = (el.textContent || "").replace(/\s+/g, " ").trim();
      const markupHash = hashString(el.innerHTML || "");
      return `${attrs}::${content}::${markupHash}::${canvasHash}`;
    });

    return { text, svgText, loupeSigs, loupeCount: loupes.length };
  }, rootSelector);
}

function readoutChanged(before, after) {
  return before.text !== after.text || before.svgText !== after.svgText;
}

function loupeChanged(before, after) {
  if (before.loupeCount !== after.loupeCount) return true;
  for (let i = 0; i < Math.min(before.loupeSigs.length, after.loupeSigs.length); i += 1) {
    if (before.loupeSigs[i] !== after.loupeSigs[i]) return true;
  }
  return false;
}

async function runCheck(browser, baseUrl, target) {
  const missingRequirements = [];
  const context = await browser.newContext({
    viewport: DESKTOP_VIEWPORT,
    deviceScaleFactor: 2
  });
  const page = await context.newPage();

  const pageErrors = [];
  await page.route("**/*", (route) => {
    const reqUrl = route.request().url();
    if (!isLocalUrl(reqUrl)) {
      route.abort("blockedbyclient");
      return;
    }
    route.continue();
  });
  page.on("pageerror", (err) => pageErrors.push(err.message || String(err)));

  const checks = {
    svg_960x560: { required: true, passed: false, details: {} },
    interactive_handle: { required: true, passed: false, details: {} },
    optical_loupe: { required: target.requiresLoupe, passed: !target.requiresLoupe, details: {} },
    hidpi_canvas: { required: target.requiresCanvas, passed: !target.requiresCanvas, details: {} }
  };

  try {
    await page.goto(`${baseUrl}${target.urlPath}`, { waitUntil: "networkidle", timeout: 15000 });
    await page.waitForTimeout(350);

    if (pageErrors.length > 0) {
      missingRequirements.push(`Runtime pageerror(s) during load: ${pageErrors.join("; ")}`);
    }

    const rootExists = await page.evaluate((selector) => Boolean(document.querySelector(selector)), target.rootSelector);
    if (!rootExists) {
      missingRequirements.push(`Target root "${target.rootSelector}" did not mount`);
      return { target: target.id, mode: target.mode, passed: false, checks, missing_requirements: missingRequirements };
    }

    // (a) Main bench SVG uses viewBox="0 0 960 560"
    const svgCheck = await page.evaluate(({ selector, mode }) => {
      const root = document.querySelector(selector);
      const svgs = Array.from(root.querySelectorAll("svg")).filter((svg) => {
        if (svg.closest("[data-loupe]")) return false;
        const rect = svg.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      const norm = (vb) => (vb || "").trim().replace(/[\s,]+/g, " ");
      const matching = svgs.filter((svg) => norm(svg.getAttribute("viewBox")) === "0 0 960 560");
      const apparatusSvgs = svgs.filter((svg) => {
        if (svg.closest("[data-grapher], .grapher, .chart")) return false;
        const rect = svg.getBoundingClientRect();
        return rect.width >= 150 && rect.height >= 80;
      });
      const nonConforming = apparatusSvgs
        .filter((svg) => norm(svg.getAttribute("viewBox")) !== "0 0 960 560")
        .map((svg) => ({
          id: svg.id || null,
          className: typeof svg.className === "string" ? svg.className : svg.getAttribute("class") || "",
          viewBox: svg.getAttribute("viewBox") || "(none)"
        }));
      return {
        mode,
        total_visible_svgs: svgs.length,
        matching_960x560_count: matching.length,
        apparatus_svg_count: apparatusSvgs.length,
        non_conforming_sample: nonConforming.slice(0, 10),
        non_conforming_count: nonConforming.length
      };
    }, { selector: target.rootSelector, mode: target.mode });

    const svgPassed =
      target.mode === "gallery"
        ? svgCheck.matching_960x560_count > 0 && svgCheck.non_conforming_count === 0
        : svgCheck.matching_960x560_count > 0;
    checks.svg_960x560 = { required: true, passed: svgPassed, details: svgCheck };
    if (!svgPassed) {
      if (svgCheck.matching_960x560_count === 0) {
        const sample = svgCheck.non_conforming_sample.map((s) => s.viewBox).join(", ") || "none";
        missingRequirements.push(
          `[a] Missing main bench SVG with viewBox="0 0 960 560" (found viewBox values: ${sample})`
        );
      } else {
        missingRequirements.push(
          `[a] Gallery has ${svgCheck.non_conforming_count}/${svgCheck.apparatus_svg_count} apparatus SVGs not using viewBox="0 0 960 560"`
        );
      }
    }

    // (b) Interactive bench handle: [data-interactive-handle] integrated INSIDE
    //     svg[viewBox="0 0 960 560"] (bbox inside SVG, no detached "↔" coin),
    //     tabindex="0" + ARIA, NOT a range slider, responds to BOTH pointer drag
    //     AND keyboard arrow key.
    const handleMeta = await page.evaluate((selector) => {
      const root = document.querySelector(selector);
      const norm = (vb) => (vb || "").trim().replace(/[\s,]+/g, " ");
      const round = (n) => Math.round(n * 10) / 10;
      const nodes = Array.from(root.querySelectorAll("[data-interactive-handle]"));
      return nodes.map((el, index) => {
        const rect = el.getBoundingClientRect();
        const svgAncestor = el.closest("svg");
        const svg960 =
          el.closest('svg[viewBox="0 0 960 560"]') ||
          (svgAncestor && norm(svgAncestor.getAttribute("viewBox")) === "0 0 960 560" ? svgAncestor : null);
        const in960Svg = Boolean(svg960);
        let insideSvgBBox = false;
        let svgRect = null;
        if (svg960) {
          const sr = svg960.getBoundingClientRect();
          const tol = 1;
          svgRect = {
            left: round(sr.left),
            top: round(sr.top),
            right: round(sr.right),
            bottom: round(sr.bottom),
            width: round(sr.width),
            height: round(sr.height)
          };
          insideSvgBBox =
            sr.width > 0 &&
            sr.height > 0 &&
            rect.left >= sr.left - tol &&
            rect.right <= sr.right + tol &&
            rect.top >= sr.top - tol &&
            rect.bottom <= sr.bottom + tol;
        }
        const trimmedText = (el.textContent || "").trim();
        const bannedGlyph = trimmedText === "\u2194";
        const isRangeSlider = el.tagName === "INPUT" && el.getAttribute("type") === "range";
        const tabindex = el.getAttribute("tabindex");
        const hasAriaLabel = Boolean(
          (el.getAttribute("aria-label") || "").trim() ||
          (el.getAttribute("aria-labelledby") || "").trim() ||
          (el.getAttribute("aria-valuetext") || "").trim()
        );
        const hasRoleOrValueNow = Boolean(
          (el.getAttribute("role") || "").trim() ||
          el.getAttribute("aria-valuenow") !== null
        );
        const visible = rect.width > 0 && rect.height > 0;
        const accessible = tabindex === "0" && hasAriaLabel;
        return {
          index,
          tag: el.tagName.toLowerCase(),
          isRangeSlider,
          visible,
          tabindex,
          hasAriaLabel,
          hasRoleOrValueNow,
          accessible,
          in_960_svg: in960Svg,
          inside_svg_bbox: insideSvgBBox,
          banned_glyph: bannedGlyph,
          text_content: trimmedText.slice(0, 30),
          svg_rect: svgRect,
          rect: {
            x: round(rect.x),
            y: round(rect.y),
            left: round(rect.left),
            top: round(rect.top),
            right: round(rect.right),
            bottom: round(rect.bottom),
            width: round(rect.width),
            height: round(rect.height)
          },
          ariaLabel: el.getAttribute("aria-label") || null,
          role: el.getAttribute("role") || null
        };
      });
    }, target.rootSelector);

    const handlePolicyViolations = handleMeta.filter(
      (h) => !h.in_960_svg || !h.inside_svg_bbox || h.banned_glyph
    );
    const eligibleHandles = handleMeta.filter(
      (h) =>
        h.in_960_svg &&
        h.inside_svg_bbox &&
        !h.banned_glyph &&
        h.visible &&
        !h.isRangeSlider &&
        h.accessible
    );
    let anyHandlePassed = false;
    let anyLoupeUpdatedDuringInteraction = false;
    const handleAttempts = [];
    const handleIssues = (h) => {
      const issues = [];
      if (!h.in_960_svg) issues.push('outside svg[viewBox="0 0 960 560"]');
      else if (!h.inside_svg_bbox) issues.push("bbox outside 960x560 SVG bounding box");
      if (h.banned_glyph) issues.push('trimmed text content is banned placeholder glyph "↔"');
      if (h.isRangeSlider) issues.push("is <input type='range'>");
      if (!h.visible) issues.push("not visible");
      if (h.tabindex !== "0") issues.push(`tabindex=${h.tabindex ?? "missing"}`);
      if (!h.hasAriaLabel) issues.push("missing aria-label/aria-labelledby/aria-valuetext");
      return issues;
    };

    if (handleMeta.length === 0) {
      missingRequirements.push(
        `[b] Missing interactive bench handle ([data-interactive-handle] inside svg[viewBox="0 0 960 560"] with tabindex="0" and ARIA attributes)`
      );
    } else {
      if (handlePolicyViolations.length > 0) {
        const reasons = handlePolicyViolations.slice(0, 5).map((h) => {
          const policy = [];
          if (!h.in_960_svg) {
            policy.push('outside svg[viewBox="0 0 960 560"]');
          } else if (!h.inside_svg_bbox) {
            const svgDims = h.svg_rect
              ? `${h.svg_rect.left},${h.svg_rect.top}-${h.svg_rect.right},${h.svg_rect.bottom}`
              : "n/a";
            policy.push(
              `bbox outside 960x560 SVG bounds (handle ${h.rect.left},${h.rect.top}-${h.rect.right},${h.rect.bottom}; svg ${svgDims})`
            );
          }
          if (h.banned_glyph) policy.push('trimmed text content is "↔"');
          return `#${h.index} <${h.tag}> (${policy.join(", ")})`;
        });
        missingRequirements.push(
          `[b] Disallowed detached/placeholder [data-interactive-handle]: handles must be integrated inside svg[viewBox="0 0 960 560"] with their bounding box inside that SVG and must not use "↔" glyph (found ${handlePolicyViolations.length}/${handleMeta.length}: ${reasons.join("; ")})`
        );
      }
      if (eligibleHandles.length === 0) {
        const reasons = handleMeta
          .slice(0, 5)
          .map((h) => `<${h.tag}> #${h.index} (${handleIssues(h).join(", ") || "ineligible"})`);
        missingRequirements.push(
          `[b] No eligible interactive bench handle (${handleMeta.length} found): requires SVG-integrated, visible, non-range, tabindex="0", ARIA-labelled; ${reasons.join("; ")}`
        );
      } else {
      const locator = page.locator(`${target.rootSelector} [data-interactive-handle]`);
      const maxToProbe = Math.min(eligibleHandles.length, target.mode === "gallery" ? 5 : 3);
      for (let i = 0; i < maxToProbe; i += 1) {
        const meta = eligibleHandles[i];
        const handle = locator.nth(meta.index);
        await handle.scrollIntoViewIfNeeded();
        await page.waitForTimeout(80);

        const box = await handle.boundingBox();
        if (!box || box.width === 0 || box.height === 0) {
          handleAttempts.push({ index: meta.index, drag_mutated: false, keyboard_mutated: false, error: "zero bounding box" });
          continue;
        }

        // Pointer drag test (try horizontal & vertical in both directions for boundary resilience)
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const beforeDrag = await readLiveSnapshot(page, target.rootSelector);
        let dragMutated = false;
        let dragVector = null;

        for (const [dx, dy] of [[48, 0], [-48, 0], [0, 48], [0, -48]]) {
          await page.mouse.move(cx, cy);
          await page.mouse.down();
          for (let stepIdx = 1; stepIdx <= 5; stepIdx += 1) {
            await page.mouse.move(cx + (dx * stepIdx) / 5, cy + (dy * stepIdx) / 5);
          }
          await page.mouse.up();
          await page.waitForTimeout(120);

          const afterDrag = await readLiveSnapshot(page, target.rootSelector);
          if (loupeChanged(beforeDrag, afterDrag)) anyLoupeUpdatedDuringInteraction = true;
          if (readoutChanged(beforeDrag, afterDrag)) {
            dragMutated = true;
            dragVector = [dx, dy];
            break;
          }
        }

        // Keyboard arrow test (ArrowRight / ArrowUp / ArrowLeft / ArrowDown)
        await handle.focus();
        await page.waitForTimeout(60);
        const beforeKb = await readLiveSnapshot(page, target.rootSelector);
        let kbMutated = false;
        let kbKey = null;

        for (const key of ["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown"]) {
          await page.keyboard.press(key);
          await page.waitForTimeout(120);
          const afterKb = await readLiveSnapshot(page, target.rootSelector);
          if (loupeChanged(beforeKb, afterKb)) anyLoupeUpdatedDuringInteraction = true;
          if (readoutChanged(beforeKb, afterKb)) {
            kbMutated = true;
            kbKey = key;
            break;
          }
        }

        handleAttempts.push({
          index: meta.index,
          ariaLabel: meta.ariaLabel,
          drag_mutated: dragMutated,
          drag_vector: dragVector,
          keyboard_mutated: kbMutated,
          keyboard_key: kbKey
        });

        if (dragMutated && kbMutated) {
          anyHandlePassed = true;
          if (!target.requiresLoupe || anyLoupeUpdatedDuringInteraction) break;
        }
      }

        if (!anyHandlePassed) {
          const dragOk = handleAttempts.some((a) => a.drag_mutated);
          const kbOk = handleAttempts.some((a) => a.keyboard_mutated);
          const parts = [];
          if (!dragOk) parts.push("pointer drag (pointerdown->pointermove->pointerup) did not mutate live readout");
          if (!kbOk) parts.push("keyboard arrow keys (ArrowRight/ArrowUp) did not mutate live readout");
          missingRequirements.push(`[b] Interactive handle failed: ${parts.join(" AND ")}`);
        }
      }
    }

    checks.interactive_handle = {
      required: true,
      passed: handleMeta.length > 0 && handlePolicyViolations.length === 0 && anyHandlePassed,
      details: {
        total_handles: handleMeta.length,
        eligible_handles: eligibleHandles.length,
        policy_violations: handlePolicyViolations.map((h) => ({
          index: h.index,
          tag: h.tag,
          in_960_svg: h.in_960_svg,
          inside_svg_bbox: h.inside_svg_bbox,
          banned_glyph: h.banned_glyph,
          text_content: h.text_content,
          rect: h.rect,
          svg_rect: h.svg_rect
        })),
        attempts: handleAttempts
      }
    };

    // (c) Precision optical loupe: must be visually contained inside the 960x560
    //     bench SVG/stage bounds, inside the 900px desktop fold, render real
    //     magnified scale geometry (>= 6 SVG primitives OR non-empty canvas),
    //     and update on handle interaction.
    if (target.requiresLoupe) {
      const loupeInfo = await page.evaluate(({ selector, foldPx, minPrimitives }) => {
        const root = document.querySelector(selector);
        const norm = (vb) => (vb || "").trim().replace(/[\s,]+/g, " ");
        const round = (n) => Math.round(n * 10) / 10;
        const benchSvgs = Array.from(root.querySelectorAll("svg"))
          .filter((svg) => {
            if (svg.closest("[data-loupe]")) return false;
            if (svg.closest("[data-grapher], .grapher, .chart")) return false;
            if (norm(svg.getAttribute("viewBox")) !== "0 0 960 560") return false;
            const r = svg.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          })
          .map((svg) => {
            const r = svg.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          });

        const loupes = Array.from(root.querySelectorAll("[data-loupe]")).map((el) => {
          const rect = el.getBoundingClientRect();
          const tol = 1;
          const containedInBench = benchSvgs.some(
            (s) =>
              rect.left >= s.left - tol &&
              rect.right <= s.right + tol &&
              rect.top >= s.top - tol &&
              rect.bottom <= s.bottom + tol
          );
          const clippedAtFold = rect.top < 0 || rect.bottom > foldPx;
          const svgPrimitives = Array.from(el.querySelectorAll("line, path, rect, circle")).filter(
            (node) => node.namespaceURI === "http://www.w3.org/2000/svg"
          );
          const primitiveCount = svgPrimitives.length;
          const canvas = el.querySelector("canvas");
          let canvasDrawn = false;
          let canvasInfo = null;
          if (canvas) {
            const crect = canvas.getBoundingClientRect();
            let nonEmpty = false;
            if (canvas.width > 0 && canvas.height > 0) {
              try {
                const ctx = canvas.getContext("2d");
                if (ctx) {
                  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                  const stride = Math.max(4, Math.floor(img.length / (4 * 25000)) * 4);
                  for (let i = 3; i < img.length; i += stride) {
                    if (img[i] > 0) {
                      nonEmpty = true;
                      break;
                    }
                  }
                }
              } catch {
                nonEmpty = false;
              }
            }
            canvasDrawn = nonEmpty && crect.width > 0 && crect.height > 0;
            canvasInfo = {
              width: canvas.width,
              height: canvas.height,
              css_width: round(crect.width),
              css_height: round(crect.height),
              non_empty_pixels: nonEmpty,
              drawn: canvasDrawn
            };
          }
          const hasRealMagnifiedGeometry = primitiveCount >= minPrimitives || canvasDrawn;
          const meets100px = rect.width >= 100 && rect.height >= 100;
          const hasContent = el.children.length > 0 || (el.textContent || "").trim().length > 0;
          const insideBench = benchSvgs.length > 0 && containedInBench;
          const valid = meets100px && hasContent && insideBench && !clippedAtFold && hasRealMagnifiedGeometry;
          return {
            width: round(rect.width),
            height: round(rect.height),
            rect: {
              left: round(rect.left),
              top: round(rect.top),
              right: round(rect.right),
              bottom: round(rect.bottom)
            },
            meets_100px: meets100px,
            has_content: hasContent,
            inside_bench_svg: insideBench,
            clipped_at_900_fold: clippedAtFold,
            svg_primitive_count: primitiveCount,
            has_drawn_canvas: canvasDrawn,
            canvas: canvasInfo,
            real_magnified_geometry: hasRealMagnifiedGeometry,
            valid
          };
        });
        return {
          count: loupes.length,
          valid_count: loupes.filter((l) => l.valid).length,
          invalid_count: loupes.filter((l) => !l.valid).length,
          bench_svg_count: benchSvgs.length,
          loupes: loupes.slice(0, 10)
        };
      }, {
        selector: target.rootSelector,
        foldPx: DESKTOP_FOLD_PX,
        minPrimitives: MIN_LOUPE_SVG_PRIMITIVES
      });

      const loupePassed =
        loupeInfo.count > 0 &&
        loupeInfo.valid_count > 0 &&
        loupeInfo.invalid_count === 0 &&
        anyLoupeUpdatedDuringInteraction;
      checks.optical_loupe = {
        required: true,
        passed: loupePassed,
        details: {
          ...loupeInfo,
          updated_on_interaction: anyLoupeUpdatedDuringInteraction
        }
      };

      if (loupeInfo.count === 0) {
        missingRequirements.push(
          `[c] Precision/measurement target missing optical loupe ([data-loupe], >= 100px diameter, visually inside the 960x560 bench bounds)`
        );
      } else if (loupeInfo.invalid_count > 0) {
        const describeLoupe = (l) => {
          const issues = [];
          if (!l.meets_100px) issues.push(`diameter ${l.width}x${l.height}px < 100px`);
          if (!l.inside_bench_svg) {
            issues.push("not visually contained inside the 960x560 bench SVG/stage bounding box");
          }
          if (l.clipped_at_900_fold) {
            issues.push(
              `clipped at 900px desktop fold (rect.top=${l.rect.top}, rect.bottom=${l.rect.bottom}; require top >= 0 and bottom <= 900)`
            );
          }
          if (!l.real_magnified_geometry) {
            issues.push(
              `fake/text-only loupe banned: needs >= ${MIN_LOUPE_SVG_PRIMITIVES} SVG line/path/rect/circle primitives OR a non-empty drawn <canvas> inside [data-loupe] (found ${l.svg_primitive_count} primitives, drawn_canvas=${l.has_drawn_canvas})`
            );
          }
          if (!l.has_content) issues.push("no rendered content");
          return issues.join("; ");
        };
        const summary = loupeInfo.loupes
          .filter((l) => !l.valid)
          .map((l, idx) => `[data-loupe] #${idx}: ${describeLoupe(l)}`)
          .join(" | ");
        missingRequirements.push(
          `[c] Optical loupe rule(s) violated (${loupeInfo.invalid_count}/${loupeInfo.count} invalid): ${summary}`
        );
      } else if (!anyLoupeUpdatedDuringInteraction) {
        missingRequirements.push(
          `[c] Optical loupe ([data-loupe]) did not update on handle drag/keyboard interaction`
        );
      }
    }

    // (d) Continuous-phenomena HiDPI <canvas> wired via core/canvas_utils.js,
    //     integrated with the 960x560 bench SVG (no disjoint stacked strips).
    if (target.requiresCanvas) {
      const importCheck = checkCanvasUtilsImportGraph(target.entryFile);
      const canvasInfo = await page.evaluate(({ selector, minOverlap }) => {
        const root = document.querySelector(selector);
        const norm = (vb) => (vb || "").trim().replace(/[\s,]+/g, " ");
        const round = (n) => Math.round(n * 10) / 10;
        const benchSvgs = Array.from(root.querySelectorAll("svg"))
          .filter((svg) => {
            if (svg.closest("[data-loupe]")) return false;
            if (svg.closest("[data-grapher], .grapher, .chart")) return false;
            if (norm(svg.getAttribute("viewBox")) !== "0 0 960 560") return false;
            const r = svg.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          })
          .map((svg) => {
            const r = svg.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          });

        const canvases = Array.from(root.querySelectorAll("canvas")).map((canvas) => {
          const rect = canvas.getBoundingClientRect();
          const canvasArea = rect.width * rect.height;
          let maxOverlapRatio = 0;
          if (canvasArea > 0) {
            for (const svgRect of benchSvgs) {
              const ix1 = Math.max(rect.left, svgRect.left);
              const iy1 = Math.max(rect.top, svgRect.top);
              const ix2 = Math.min(rect.right, svgRect.right);
              const iy2 = Math.min(rect.bottom, svgRect.bottom);
              const overlapArea = Math.max(0, ix2 - ix1) * Math.max(0, iy2 - iy1);
              const ratio = overlapArea / canvasArea;
              if (ratio > maxOverlapRatio) maxOverlapRatio = ratio;
            }
          }
          maxOverlapRatio = Math.round(maxOverlapRatio * 1000) / 1000;
          const integrated = maxOverlapRatio >= minOverlap;
          let nonEmptyPixels = false;
          if (canvas.width > 0 && canvas.height > 0) {
            try {
              const ctx = canvas.getContext("2d");
              if (ctx) {
                const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
                const stride = Math.max(4, Math.floor(img.length / (4 * 25000)) * 4);
                for (let i = 3; i < img.length; i += stride) {
                  if (img[i] > 0) {
                    nonEmptyPixels = true;
                    break;
                  }
                }
              }
            } catch {
              nonEmptyPixels = false;
            }
          }
          const isHiDpi =
            rect.width > 0 &&
            rect.height > 0 &&
            canvas.width >= rect.width * 1.5 &&
            canvas.height >= rect.height * 1.5;
          const backingOk =
            canvas.width > 0 &&
            canvas.height > 0 &&
            rect.width > 0 &&
            rect.height > 0 &&
            nonEmptyPixels &&
            isHiDpi;
          return {
            width: canvas.width,
            height: canvas.height,
            css_width: round(rect.width),
            css_height: round(rect.height),
            canvas_rect: {
              left: round(rect.left),
              top: round(rect.top),
              right: round(rect.right),
              bottom: round(rect.bottom),
              width: round(rect.width),
              height: round(rect.height)
            },
            svg_overlap_ratio: maxOverlapRatio,
            integrated_with_bench_svg: integrated,
            is_hidpi: isHiDpi,
            non_empty_pixels: nonEmptyPixels,
            valid: backingOk && integrated
          };
        });
        return {
          count: canvases.length,
          valid_count: canvases.filter((c) => c.valid).length,
          disjoint_count: canvases.filter((c) => !c.integrated_with_bench_svg).length,
          invalid_backing_count: canvases.filter(
            (c) =>
              !(
                c.width > 0 &&
                c.height > 0 &&
                c.css_width > 0 &&
                c.css_height > 0 &&
                c.non_empty_pixels &&
                c.is_hidpi
              )
          ).length,
          bench_svg_count: benchSvgs.length,
          canvases: canvases.slice(0, 10)
        };
      }, { selector: target.rootSelector, minOverlap: MIN_CANVAS_SVG_OVERLAP });

      const canvasPassed =
        importCheck.used &&
        canvasInfo.count > 0 &&
        canvasInfo.valid_count > 0 &&
        canvasInfo.disjoint_count === 0;
      checks.hidpi_canvas = {
        required: true,
        passed: canvasPassed,
        details: {
          canvas_utils_imported: importCheck.used,
          canvas_utils_via: importCheck.via,
          ...canvasInfo
        }
      };

      if (!importCheck.used) {
        missingRequirements.push(
          `[d] Entry module graph does not import core/canvas_utils.js for HiDPI Canvas 2D lifecycle`
        );
      }
      if (canvasInfo.count === 0) {
        missingRequirements.push(
          `[d] Continuous-phenomena target missing HiDPI <canvas> element`
        );
      } else {
        if (canvasInfo.disjoint_count > 0) {
          const bad = canvasInfo.canvases
            .filter((c) => !c.integrated_with_bench_svg)
            .map(
              (c) =>
                `canvas ${c.width}x${c.height} css ${c.css_width}x${c.css_height} at (${c.canvas_rect.left},${c.canvas_rect.top})-(${c.canvas_rect.right},${c.canvas_rect.bottom}) overlaps 960x560 bench SVG by ${Math.round(c.svg_overlap_ratio * 1000) / 10}% of canvas area (require >= ${MIN_CANVAS_SVG_OVERLAP * 100}%)`
            )
            .join("; ");
          missingRequirements.push(
            `[d] Disjoint stacked canvas strip banned: every bench <canvas> must intersect the 960x560 bench <svg> bounding box by at least 50% of the canvas's own bounding box area (${bad})`
          );
        }
        if (
          canvasInfo.invalid_backing_count > 0 &&
          (canvasInfo.valid_count === 0 || canvasInfo.disjoint_count > 0)
        ) {
          const desc = canvasInfo.canvases
            .filter(
              (c) =>
                !(
                  c.width > 0 &&
                  c.height > 0 &&
                  c.css_width > 0 &&
                  c.css_height > 0 &&
                  c.non_empty_pixels &&
                  c.is_hidpi
                )
            )
            .map(
              (c) =>
                `${c.width}x${c.height} (css ${c.css_width}x${c.css_height}, hidpi=${c.is_hidpi}, drawn=${c.non_empty_pixels})`
            )
            .join("; ");
          missingRequirements.push(
            `[d] HiDPI backing store rule violated: bench <canvas> must have width>0, height>0, drawn non-blank pixels, and backing store >= 1.5x CSS size at deviceScaleFactor=2 (${desc || "invalid canvas backing store"})`
          );
        }
      }
    }
  } finally {
    await context.close();
  }

  return {
    target: target.id,
    mode: target.mode,
    passed: missingRequirements.length === 0,
    checks,
    missing_requirements: missingRequirements
  };
}

async function runFullGalleryAudit(browser, baseUrl) {
  const missing = [];
  const errors = [];
  const result = {
    card_count: 0,
    svg_960x560_count: 0,
    non_conforming_svgs: [],
    canvas_count: 0,
    misaligned_canvases: [],
    desktop_overflow_px: 0,
    mobile_overflow_px: 0,
    errors: []
  };

  const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.route("**/*", (route) => {
    if (!isLocalUrl(route.request().url())) {
      route.abort("blockedbyclient");
      return;
    }
    route.continue();
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message || err}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });
  page.on("requestfailed", (req) => errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText || "failed"})`));

  try {
    await page.goto(`${baseUrl}/instruments/gallery.html`, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(450);

    const desktopAudit = await page.evaluate(() => {
      const norm = (vb) => (vb || "").trim().replace(/[\s,]+/g, " ");
      const cards = Array.from(document.querySelectorAll(".instrument-card"));
      const nonConformingSvgs = [];
      let svg960Count = 0;
      let canvasCount = 0;
      const misaligned = [];
      const round = (n) => Math.round(n * 10) / 10;

      for (const card of cards) {
        const id = card.id || card.getAttribute("data-instrument-id") || "(unknown)";
        const svgs = Array.from(card.querySelectorAll("svg")).filter((s) => !s.closest("[data-loupe]"));
        const mainSvg = svgs.find((s) => norm(s.getAttribute("viewBox")) === "0 0 960 560");
        if (mainSvg) svg960Count += 1;
        else nonConformingSvgs.push({ id, viewBox: svgs[0]?.getAttribute("viewBox") || "(none)" });

        const canvases = Array.from(card.querySelectorAll("canvas"));
        for (const canvas of canvases) {
          canvasCount += 1;
          if (!mainSvg) {
            misaligned.push({ id, reason: "missing 960x560 sibling svg" });
            continue;
          }
          const cr = canvas.getBoundingClientRect();
          const sr = mainSvg.getBoundingClientRect();
          if (id === "compound-microscope") {
            const inside =
              cr.left >= sr.left - 2 &&
              cr.top >= sr.top - 2 &&
              cr.right <= sr.right + 2 &&
              cr.bottom <= sr.bottom + 2 &&
              cr.width > 0 && cr.height > 0;
            if (!inside) {
              misaligned.push({
                id,
                reason: "compound-microscope sub-aperture canvas outside SVG bounds",
                canvas: { l: round(cr.left), t: round(cr.top), r: round(cr.right), b: round(cr.bottom) },
                svg: { l: round(sr.left), t: round(sr.top), r: round(sr.right), b: round(sr.bottom) }
              });
            }
          } else {
            const dx = Math.abs(cr.left - sr.left);
            const dy = Math.abs(cr.top - sr.top);
            const dw = Math.abs(cr.width - sr.width);
            const dh = Math.abs(cr.height - sr.height);
            if (dx > 2 || dy > 2 || dw > 2 || dh > 2) {
              misaligned.push({
                id,
                dx: round(dx), dy: round(dy), dw: round(dw), dh: round(dh),
                canvas: { w: round(cr.width), h: round(cr.height) },
                svg: { w: round(sr.width), h: round(sr.height) }
              });
            }
          }
        }
      }

      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        cardCount: cards.length,
        svg960Count,
        nonConformingSvgs,
        canvasCount,
        misaligned,
        overflowPx
      };
    });

    result.card_count = desktopAudit.cardCount;
    result.svg_960x560_count = desktopAudit.svg960Count;
    result.non_conforming_svgs = desktopAudit.nonConformingSvgs;
    result.canvas_count = desktopAudit.canvasCount;
    result.misaligned_canvases = desktopAudit.misaligned;
    result.desktop_overflow_px = desktopAudit.overflowPx;

    if (desktopAudit.cardCount !== 55) {
      missing.push(`[gallery-55] Expected 55 instrument cards, found ${desktopAudit.cardCount}`);
    }
    if (desktopAudit.nonConformingSvgs.length > 0) {
      missing.push(`[gallery-55] ${desktopAudit.nonConformingSvgs.length} card(s) missing 960x560 SVG: ${desktopAudit.nonConformingSvgs.map((s) => `${s.id}(${s.viewBox})`).join(", ")}`);
    }
    if (desktopAudit.misaligned.length > 0) {
      missing.push(`[gallery-55] ${desktopAudit.misaligned.length} misaligned canvas(es) (>2px): ${JSON.stringify(desktopAudit.misaligned)}`);
    }
    if (desktopAudit.overflowPx > 0) {
      missing.push(`[gallery-55] Desktop horizontal overflow: ${desktopAudit.overflowPx}px`);
    }

    // Mobile portrait check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mobileAudit = await page.evaluate(() => {
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const cards = Array.from(document.querySelectorAll(".instrument-card"));
      const misalignedMobile = [];
      for (const card of cards) {
        const id = card.id || "(unknown)";
        const mainSvg = Array.from(card.querySelectorAll("svg")).find((s) => !s.closest("[data-loupe]") && (s.getAttribute("viewBox") || "").trim().replace(/[\s,]+/g, " ") === "0 0 960 560");
        if (!mainSvg) continue;
        for (const canvas of Array.from(card.querySelectorAll("canvas"))) {
          const cr = canvas.getBoundingClientRect();
          const sr = mainSvg.getBoundingClientRect();
          if (id === "compound-microscope") {
            if (cr.left < sr.left - 2 || cr.top < sr.top - 2 || cr.right > sr.right + 2 || cr.bottom > sr.bottom + 2) {
              misalignedMobile.push({ id, reason: "outside SVG bounds on mobile" });
            }
          } else {
            const dx = Math.abs(cr.left - sr.left);
            const dy = Math.abs(cr.top - sr.top);
            const dw = Math.abs(cr.width - sr.width);
            const dh = Math.abs(cr.height - sr.height);
            if (dx > 2 || dy > 2 || dw > 2 || dh > 2) {
              misalignedMobile.push({ id, dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10, dw: Math.round(dw * 10) / 10, dh: Math.round(dh * 10) / 10 });
            }
          }
        }
      }
      return { overflowPx, misalignedMobile };
    });

    result.mobile_overflow_px = mobileAudit.overflowPx;
    if (mobileAudit.overflowPx > 0) {
      missing.push(`[gallery-55] Mobile 390x844 horizontal overflow: ${mobileAudit.overflowPx}px`);
    }
    if (mobileAudit.misalignedMobile.length > 0) {
      missing.push(`[gallery-55] Mobile misaligned canvas(es): ${JSON.stringify(mobileAudit.misalignedMobile)}`);
    }
    if (errors.length > 0) {
      missing.push(`[gallery-55] Runtime errors: ${errors.join("; ")}`);
    }
    result.errors = errors;
  } finally {
    await context.close();
  }

  return { passed: missing.length === 0, details: result, missing };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const target = resolveTarget(args);
  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const browser = await chromium.launch({ headless: true });

  let result;
  try {
    result = await runCheck(browser, baseUrl, target);
    if (target.mode === "gallery") {
      const fullAudit = await runFullGalleryAudit(browser, baseUrl);
      result.checks.full_gallery_55 = { required: true, passed: fullAudit.passed, details: fullAudit.details };
      result.missing_requirements.push(...fullAudit.missing);
      result.passed = result.missing_requirements.length === 0;
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
