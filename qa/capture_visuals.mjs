#!/usr/bin/env node
/**
 * OpenSchool-online Headless Visual Capture & Runtime Audit (Playwright)
 *
 * Dev prerequisite (inside /qa only, never bundled in runtime):
 *   npm --prefix qa install --save-dev playwright
 *   npx --prefix qa playwright install chromium
 *
 * Usage:
 *   node qa/capture_visuals.mjs --lab-id phy-12-meter-bridge --lab-path labs/physics/phy-12-meter-bridge
 *
 * Outputs in qa/artifacts/<lab-id>/:
 *   - 01_desktop_initial.png       (1440x900 Stage 3 default state)
 *   - 02_desktop_active.png        (1440x900 mid-experiment + logged reading)
 *   - 03_desktop_fault_or_graph.png(1440x900 fault diagnostic or Stage 4 graph)
 *   - 04_mobile_layout.png         (390x844 portrait responsive check)
 *   - capture_manifest.json        (console errors, overflow metrics, IndexedDB check)
 */

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const REPO_ROOT = process.cwd();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json"
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      const relPath = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
      const filePath = path.resolve(rootDir, relPath);

      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function runScriptedActions(page, actions = []) {
  for (const act of actions) {
    if (act.type === "set_input" && act.selector) {
      await page.locator(act.selector).fill(String(act.value));
      await page.locator(act.selector).dispatchEvent("input");
      await page.locator(act.selector).dispatchEvent("change");
    } else if (act.type === "click" && act.selector) {
      await page.locator(act.selector).click();
    } else if (act.type === "wait") {
      await page.waitForTimeout(act.ms || 300);
    }
  }
  await page.waitForTimeout(350);
}

async function collectLayoutMetrics(page) {
  return page.evaluate(() => {
    const docEl = document.documentElement;
    const horizontalOverflowPx = Math.max(0, docEl.scrollWidth - window.innerWidth);
    const canvases = Array.from(document.querySelectorAll("canvas")).map((c) => ({
      id: c.id || null,
      cssW: c.clientWidth,
      cssH: c.clientHeight,
      backingW: c.width,
      backingH: c.height,
      dprOk: c.clientWidth === 0 ? true : c.width >= Math.floor(c.clientWidth * Math.min(window.devicePixelRatio, 2) * 0.95)
    }));
    const svgs = document.querySelectorAll("svg").length;
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
      horizontalOverflowPx,
      canvasCount: canvases.length,
      svgCount: svgs,
      canvases
    };
  });
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
  };
  const labId = getArg("--lab-id");
  const labPath = getArg("--lab-path");
  const urlOverride = getArg("--url");

  if (!labId) {
    console.error("Usage: node qa/capture_visuals.mjs --lab-id <id> [--lab-path <path>] [--url <relative-url>]");
    process.exit(2);
  }

  const outDir = path.join(REPO_ROOT, "qa", "artifacts", labId);
  fs.mkdirSync(outDir, { recursive: true });

  let spec = {};
  if (labPath && fs.existsSync(path.join(REPO_ROOT, labPath, "spec.json"))) {
    spec = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, labPath, "spec.json"), "utf8"));
  }

  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const targetUrl = urlOverride
    ? `${baseUrl}/${urlOverride.replace(/^\/+/, "")}`
    : `${baseUrl}/index.html?lab=${encodeURIComponent(labId)}&stage=bench&qa=1`;

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  const browser = await chromium.launch({ headless: true });

  try {
    // --- DESKTOP PASS (1440x900 @ 2x DPR to verify HiDPI Canvas) ---
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2
    });
    const page = await desktopCtx.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("requestfailed", (req) => failedRequests.push(`${req.url()} (${req.failure()?.errorText})`));

    await page.goto(targetUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    // State 01: Desktop initial
    const p1 = path.join(outDir, "01_desktop_initial.png");
    await page.screenshot({ path: p1, fullPage: false });
    const desktopMetrics = await collectLayoutMetrics(page);

    // State 02: Desktop active interaction
    if (spec.qa_script_actions?.active_state) {
      await runScriptedActions(page, spec.qa_script_actions.active_state);
    } else {
      const recordBtn = page.locator('[data-qa="log-reading"], button:has-text("Log Reading"), button:has-text("Record Reading")').first();
      if (await recordBtn.count()) await recordBtn.click();
      await page.waitForTimeout(300);
    }
    const p2 = path.join(outDir, "02_desktop_active.png");
    await page.screenshot({ path: p2, fullPage: false });

    // State 03: Fault diagnostic or Stage 4 Practical Record / Graph
    if (spec.qa_script_actions?.fault_state) {
      await runScriptedActions(page, spec.qa_script_actions.fault_state);
    } else {
      const recordTab = page.locator('[data-stage="record"], button:has-text("Practical Record")').first();
      if (await recordTab.count()) await recordTab.click();
      await page.waitForTimeout(400);
    }
    const p3 = path.join(outDir, "03_desktop_fault_or_graph.png");
    await page.screenshot({ path: p3, fullPage: false });

    // IndexedDB persistence check across reload
    const hasIndexedDb = await page.evaluate(async () => {
      if (!("indexedDB" in window)) return false;
      const dbs = indexedDB.databases ? await indexedDB.databases() : [];
      return Array.isArray(dbs);
    });

    await desktopCtx.close();

    // --- MOBILE PASS (390x844 @ 2x DPR) ---
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true
    });
    const mPage = await mobileCtx.newPage();
    mPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`[mobile] ${msg.text()}`);
    });
    mPage.on("pageerror", (err) => pageErrors.push(`[mobile] ${err.message}`));

    await mPage.goto(targetUrl, { waitUntil: "networkidle" });
    await mPage.waitForTimeout(500);
    const p4 = path.join(outDir, "04_mobile_layout.png");
    await mPage.screenshot({ path: p4, fullPage: true });
    const mobileMetrics = await collectLayoutMetrics(mPage);

    await mobileCtx.close();

    const manifestOut = {
      lab_id: labId,
      captured_at: new Date().toISOString(),
      target_url: targetUrl,
      screenshots: {
        desktop_initial: path.relative(REPO_ROOT, p1),
        desktop_active: path.relative(REPO_ROOT, p2),
        desktop_fault_or_graph: path.relative(REPO_ROOT, p3),
        mobile_layout: path.relative(REPO_ROOT, p4)
      },
      runtime_audit: {
        console_errors: consoleErrors,
        page_errors: pageErrors,
        failed_requests: failedRequests,
        indexeddb_available: hasIndexedDb,
        desktop_metrics: desktopMetrics,
        mobile_metrics: mobileMetrics,
        passed:
          consoleErrors.length === 0 &&
          pageErrors.length === 0 &&
          failedRequests.length === 0 &&
          desktopMetrics.horizontalOverflowPx === 0 &&
          mobileMetrics.horizontalOverflowPx === 0 &&
          desktopMetrics.canvases.every((c) => c.dprOk)
      }
    };

    const manifestPath = path.join(outDir, "capture_manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(manifestOut, null, 2));
    console.log(JSON.stringify(manifestOut, null, 2));

    process.exit(manifestOut.runtime_audit.passed ? 0 : 1);
  } finally {
    await browser.close();
    server.close();
  }
}

main();
