#!/usr/bin/env node
/**
 * OpenSchool-online Anti-Cheat Upgrade Standard Gate
 *
 * Verifies hard mechanical upgrade requirements in headless Playwright:
 *   a) Main bench SVG uses viewBox="0 0 960 560" (responsive 960x560 coordinate frame).
 *   b) At least one interactive bench handle ([data-interactive-handle] with tabindex="0"
 *      and meaningful ARIA attributes, NOT a range slider) responds to BOTH a simulated
 *      pointer drag (pointerdown -> pointermove -> pointerup) AND a keyboard arrow key
 *      (ArrowRight/ArrowUp/ArrowLeft/ArrowDown) by mutating the live instrument/sim readout.
 *   c) For measurement/precision instruments (Vernier, Screw Gauge, Spherometer, Meter Bridge,
 *      Burette, Travelling Microscope, Optical Bench), an optical precision loupe
 *      ([data-loupe] >= 100px diameter) renders and updates on interaction.
 *   d) For continuous-phenomena labs/instruments (liquids/meniscus/swirl, flames, waves/rays,
 *      blur/microscopy, falling ball/pendulum/capillary), at least one non-empty HiDPI
 *      <canvas> (width > 0 && height > 0, drawn pixels) is mounted and wired through
 *      core/canvas_utils.js.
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
    viewport: { width: 1280, height: 800 },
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

    // (b) Interactive bench handle: [data-interactive-handle] with tabindex="0" + ARIA,
    //     NOT a range slider, responds to BOTH pointer drag AND keyboard arrow key.
    const handleMeta = await page.evaluate((selector) => {
      const root = document.querySelector(selector);
      const nodes = Array.from(root.querySelectorAll("[data-interactive-handle]"));
      return nodes.map((el, index) => {
        const rect = el.getBoundingClientRect();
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
        const accessible = tabindex === "0" && (hasAriaLabel || hasRoleOrValueNow) && hasAriaLabel;
        return {
          index,
          tag: el.tagName.toLowerCase(),
          isRangeSlider,
          visible,
          tabindex,
          hasAriaLabel,
          hasRoleOrValueNow,
          accessible,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          ariaLabel: el.getAttribute("aria-label") || null,
          role: el.getAttribute("role") || null
        };
      });
    }, target.rootSelector);

    const eligibleHandles = handleMeta.filter((h) => h.visible && !h.isRangeSlider && h.accessible);
    let anyHandlePassed = false;
    let anyLoupeUpdatedDuringInteraction = false;
    const handleAttempts = [];

    if (handleMeta.length === 0) {
      missingRequirements.push(
        `[b] Missing interactive bench handle ([data-interactive-handle] with tabindex="0" and ARIA attributes)`
      );
    } else if (eligibleHandles.length === 0) {
      const reasons = handleMeta.slice(0, 5).map((h) => {
        const issues = [];
        if (h.isRangeSlider) issues.push("is <input type='range'>");
        if (!h.visible) issues.push("not visible");
        if (h.tabindex !== "0") issues.push(`tabindex=${h.tabindex ?? "missing"}`);
        if (!h.hasAriaLabel) issues.push("missing aria-label/aria-labelledby/aria-valuetext");
        return `<${h.tag}> (${issues.join(", ")})`;
      });
      missingRequirements.push(
        `[b] Found ${handleMeta.length} [data-interactive-handle] element(s), none valid: ${reasons.join("; ")}`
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

    checks.interactive_handle = {
      required: true,
      passed: anyHandlePassed,
      details: {
        total_handles: handleMeta.length,
        eligible_handles: eligibleHandles.length,
        attempts: handleAttempts
      }
    };

    // (c) Precision optical loupe ([data-loupe] >= 100px diameter) & updates on interaction
    if (target.requiresLoupe) {
      const loupeInfo = await page.evaluate((selector) => {
        const root = document.querySelector(selector);
        const loupes = Array.from(root.querySelectorAll("[data-loupe]")).map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            width: Math.round(rect.width * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
            meets_100px: rect.width >= 100 && rect.height >= 100,
            has_content: el.children.length > 0 || (el.textContent || "").trim().length > 0
          };
        });
        return {
          count: loupes.length,
          valid_count: loupes.filter((l) => l.meets_100px && l.has_content).length,
          loupes: loupes.slice(0, 10)
        };
      }, target.rootSelector);

      const loupePassed = loupeInfo.valid_count > 0 && anyLoupeUpdatedDuringInteraction;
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
          `[c] Precision/measurement target missing optical loupe ([data-loupe], >= 100px diameter)`
        );
      } else if (loupeInfo.valid_count === 0) {
        const dims = loupeInfo.loupes.map((l) => `${l.width}x${l.height}px`).join(", ");
        missingRequirements.push(
          `[c] Optical loupe ([data-loupe]) must be >= 100px diameter with rendered content (found: ${dims})`
        );
      } else if (!anyLoupeUpdatedDuringInteraction) {
        missingRequirements.push(
          `[c] Optical loupe ([data-loupe]) did not update on handle drag/keyboard interaction`
        );
      }
    }

    // (d) Continuous-phenomena HiDPI <canvas> wired via core/canvas_utils.js
    if (target.requiresCanvas) {
      const importCheck = checkCanvasUtilsImportGraph(target.entryFile);
      const canvasInfo = await page.evaluate((selector) => {
        const root = document.querySelector(selector);
        const canvases = Array.from(root.querySelectorAll("canvas")).map((canvas) => {
          const rect = canvas.getBoundingClientRect();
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
          return {
            width: canvas.width,
            height: canvas.height,
            css_width: Math.round(rect.width * 10) / 10,
            css_height: Math.round(rect.height * 10) / 10,
            is_hidpi: isHiDpi,
            non_empty_pixels: nonEmptyPixels
          };
        });
        const validCount = canvases.filter(
          (c) => c.width > 0 && c.height > 0 && c.css_width > 0 && c.css_height > 0 && c.non_empty_pixels && c.is_hidpi
        ).length;
        return {
          count: canvases.length,
          valid_count: validCount,
          canvases: canvases.slice(0, 10)
        };
      }, target.rootSelector);

      const canvasPassed = importCheck.used && canvasInfo.valid_count > 0;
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
      } else if (canvasInfo.valid_count === 0) {
        const desc = canvasInfo.canvases
          .map((c) => `${c.width}x${c.height} (css ${c.css_width}x${c.css_height}, hidpi=${c.is_hidpi}, drawn=${c.non_empty_pixels})`)
          .join("; ");
        missingRequirements.push(
          `[d] No valid non-empty HiDPI <canvas> found (deviceScaleFactor=2): ${desc}`
        );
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

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const target = resolveTarget(args);
  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const browser = await chromium.launch({ headless: true });

  let result;
  try {
    result = await runCheck(browser, baseUrl, target);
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
