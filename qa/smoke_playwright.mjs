#!/usr/bin/env node
/**
 * OpenSchool-online Headless Playwright Smoke Test (Zero-CDN & Runtime Errors)
 *
 * Usage:
 *   node qa/smoke_playwright.mjs
 *   node qa/smoke_playwright.mjs --lab phy-12-meter-bridge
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

function parseCliArgs(argv) {
  let labId = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--lab") {
      labId = argv[i + 1] || null;
      i += 1;
    } else if (arg.startsWith("--lab=")) {
      labId = arg.slice("--lab=".length) || null;
    }
  }
  return { labId };
}

function buildTargets(singleLabId) {
  const manifestPath = path.join(REPO_ROOT, "docs", "SYLLABUS_MANIFEST.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

  if (singleLabId) {
    return [
      {
        id: singleLabId,
        urlPath: `/index.html?lab=${encodeURIComponent(singleLabId)}&stage=bench&qa=1`,
        mountSelector: "#bench-view-root"
      }
    ];
  }

  const targets = [
    { id: "hub", urlPath: "/index.html?qa=1", mountSelector: "#app" },
    { id: "gallery", urlPath: "/instruments/gallery.html?qa=1", mountSelector: "#gallery" }
  ];

  for (const lab of manifest.labs || []) {
    if (lab.status !== "implemented") continue;
    targets.push({
      id: lab.id,
      urlPath: `/index.html?lab=${encodeURIComponent(lab.id)}&stage=bench&qa=1`,
      mountSelector: "#bench-view-root"
    });
  }
  return targets;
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

async function smokeTarget(browser, baseUrl, target) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  const badResponses = [];
  const externalRequests = [];

  await page.route("**/*", (route) => {
    const reqUrl = route.request().url();
    if (!isLocalUrl(reqUrl)) {
      externalRequests.push(reqUrl);
      route.abort("blockedbyclient");
      return;
    }
    route.continue();
  });

  page.on("pageerror", (err) => pageErrors.push(err.message || String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (isLocalUrl(res.url()) && res.status() >= 400) {
      badResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  let mountNonEmpty = false;
  let navigationError = null;

  try {
    await page.goto(`${baseUrl}${target.urlPath}`, { waitUntil: "networkidle", timeout: 15000 });
    await page.waitForTimeout(250);
    mountNonEmpty = await page.evaluate((selector) => {
      const node = document.querySelector(selector);
      if (!node) return false;
      return node.children.length > 0 || (node.textContent || "").trim().length > 0;
    }, target.mountSelector);
  } catch (err) {
    navigationError = err.message || String(err);
  } finally {
    await context.close();
  }

  const passed =
    !navigationError &&
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    badResponses.length === 0 &&
    externalRequests.length === 0 &&
    mountNonEmpty;

  return {
    id: target.id,
    url: target.urlPath,
    passed,
    mount_selector: target.mountSelector,
    mount_non_empty: mountNonEmpty,
    navigation_error: navigationError,
    page_errors: pageErrors,
    console_errors: consoleErrors,
    bad_responses: badResponses,
    external_requests: externalRequests
  };
}

async function main() {
  const { labId } = parseCliArgs(process.argv.slice(2));
  const targets = buildTargets(labId);
  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const browser = await chromium.launch({ headless: true });

  const results = [];
  try {
    for (const target of targets) {
      results.push(await smokeTarget(browser, baseUrl, target));
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  const failed = results.filter((r) => !r.passed);
  const summary = {
    passed: failed.length === 0,
    total: results.length,
    passed_count: results.length - failed.length,
    failed_count: failed.length,
    results
  };

  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
