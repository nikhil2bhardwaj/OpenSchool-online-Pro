# QA_AND_VERIFICATION.md — Automated Verification & Visual Rubric Pipeline

> **Core Philosophy:** Code generation is cheap; verification is the product. No ticket or lab is marked `[x]` on `SPRINT_BOARD.md` until the full pure-Node + Playwright pipeline exits `0` and multimodal visual inspection passes `docs/VISION_RUBRIC.md`.

## 1. Zero-Python QA Architecture

All verification tooling lives strictly inside `/qa` with **zero Python dependency** and zero impact on the zero-dependency static runtime (`/core`, `/instruments`, `/labs`, `index.html`, `sw.js`).

```text
qa/
├── package.json                  # Dev-only: playwright + clean npm verification scripts
├── schema/                       # JSON Schemas (singular directory)
│   ├── spec.schema.json          # Validates labs/<subj>/<id>/spec.json
│   └── content.schema.json       # Validates labs/<subj>/<id>/content.json
├── check_imports.mjs             # ESM syntax, import/re-export resolution & SW precache gate
├── validate_lab.mjs              # Schema, duplicate-key, sim contract & placeholder linter
├── smoke_playwright.mjs          # Zero-CDN headless Chromium smoke loader (hub, gallery, labs)
├── capture_visuals.mjs           # 4-state HiDPI Playwright screenshotter
├── validate_vision_report.mjs    # Strict JSON validator for multimodal vision reports
├── core.test.mjs                 # Unit tests for grapher & tutor_bridge
├── instrument_math.test.mjs      # Unit tests for shared precision instrument math
├── tests/
│   └── validate_lab.test.mjs     # Unit tests for validate_lab, check_imports & vision validator
├── artifacts/                    # Gitignored PNGs, capture_manifest.json & copied vision reports
└── reports/                      # Gitignored canonical <target-id>.vision.json reports
```

## 2. Standard CLI Commands

```bash
# Full automated gate (imports + contracts + core tests + sim tests + Playwright smoke)
npm --prefix qa run verify

# Individual gates
npm --prefix qa run check:imports
npm --prefix qa run check:contracts
npm --prefix qa run test:core
npm --prefix qa run test:sims
npm --prefix qa run smoke
npm --prefix qa run check:vision

# Single-lab quick checks
node qa/smoke_playwright.mjs --lab <lab-id>
node qa/validate_lab.mjs --lab labs/<subject>/<lab-id>
node qa/validate_lab.mjs --lab labs/<subject>/<lab-id> --content-only

# Visual capture + report validation
node qa/capture_visuals.mjs --lab-id <lab-id> --lab-path labs/<subject>/<lab-id>
node qa/capture_visuals.mjs --lab-id instrument-gallery --url "instruments/gallery.html?qa=1"
node qa/validate_vision_report.mjs --target <target-id>
```

## 3. The 5 Automated Gates

| Gate | Command / Script | Pass Criteria |
| :--- | :--- | :--- |
| **Gate 1: ESM Import Graph, Syntax & SW Precache** | `npm --prefix qa run check:imports` (`qa/check_imports.mjs`) | Zero `SyntaxError`s (`node --check --input-type=module`), zero `ERR_MODULE_NOT_FOUND`, every named/re-exported symbol resolved recursively, zero non-relative/Node imports in runtime, every `CORE_PRECACHE` entry exists, and every `implemented` lab's 4 files are precached. |
| **Gate 2: Schema & Lab Contracts** | `npm --prefix qa run check:contracts` (`qa/validate_lab.mjs --all`) | Valid `spec.json` & `content.json`, zero duplicate JSON keys, manifest/instrument sync, valid `sim.js` exports + immutability + `summarize()`, observation/graph keys present, valid `{{latest\|result\|mean.*}}` placeholders. |
| **Gate 3: Deterministic Unit Tests** | `npm --prefix qa run test:core` & `npm --prefix qa run test:sims` | 100% pass across `qa/core.test.mjs`, `qa/instrument_math.test.mjs`, `qa/tests/validate_lab.test.mjs`, and every `labs/*/*/sim.test.mjs`. |
| **Gate 4: Zero-CDN Playwright Smoke** | `npm --prefix qa run smoke` (`qa/smoke_playwright.mjs`) | Ephemeral static server; fails immediately on any non-localhost network request, `pageerror`, `console.error`, local `4xx`/`5xx`, or empty mount container across `/index.html`, `/instruments/gallery.html`, and every `implemented` lab. |
| **Gate 5: Visual Capture & Multimodal Rubric** | `qa/capture_visuals.mjs` + agent review per `docs/VISION_RUBRIC.md` + `qa/validate_vision_report.mjs` | 4 screenshots captured with `runtime_audit.passed: true`; strict JSON validated (`>= 9.0` for gallery/instruments, `>= 8.5` for labs, zero `critical` defects). |

## 4. Repair Loop & Escalation
- If any gate fails, fix the root cause (never weaken the validator or delete failing tests) and re-run up to **3 cycles**.
- If a ticket still fails after 3 cycles, leave it `[~]` in `SPRINT_BOARD.md`, record the exact defect output, and escalate to the user.
