# OpenSchool-online — Master Product & Multi-Agent Development Plan

## 1. Product Vision & Scope

**OpenSchool-online** is a commercial-grade, offline-first, zero-dependency STEM learning and practical lab platform tailored for **NCERT/CBSE Class 9–12 Science (Physics, Chemistry, Biology)**.

### Core Product Pillars
1. **Zero-Dependency Static Runtime:** 100% vanilla ES6 modules (`type="module"`), HTML5, and CSS3. No React, no build bundlers, no runtime npm packages, and no external CDNs.
2. **Pure 2D SVG + HiDPI Canvas 2D Craft:** Unified `viewBox="0 0 960 560"` benches with direct pointer/touch + keyboard manipulation, `110px` optical loupes for fine-scale readings, crisp vector SVG instruments, and HiDPI Canvas 2D continuous phenomena (`core/canvas_utils.js`).
3. **5-Stage Mastery Loop:** Visual Concept Primer → Pre-Lab & Setup → Tactile Lab Bench → Practical Record & Grapher → Socratic Viva & Exam Bridge.
4. **Offline-First & Portable:** Cache-first PWA Service Worker (`sw.js`), `manifest.webmanifest`, versioned IndexedDB persistence (`core/store.js`), print-ready A4 CBSE Practical Record PDF generation, and one-click `.openschool.json` backup/restore.
5. **Verification-First Agentic Development:** Pure Node.js + Playwright verification pipeline (`qa/`) paired with multimodal agent visual grading (`docs/VISION_RUBRIC.md`) — zero Python dependency.

---

## 2. Non-Negotiable Architecture Rules

1. **Strict Runtime/QA Isolation:** Production code lives in `/core`, `/instruments`, `/labs`, `/docs`, `index.html`, `sw.js`, and `manifest.webmanifest`. Node.js/Playwright tooling lives exclusively inside `/qa`. Zero root-level scratch scripts.
2. **Engine/View/Content Separation:** Every lab is partitioned into `sim.js` (pure deterministic ES6 math exporting `CONSTANTS`, `createInitialState`, `step`, `evaluate`, `captureReading`, `summarize`), `view.js` (SVG + HiDPI Canvas + Web Audio foley), and `content.json` (2 worked examples, ≥ 6 viva Qs with dynamic `{{latest|result|mean.*}}` placeholders in Q & A, ≥ 3 exam traps).
3. **Shared Parametric Instrument Policy:** Reusable hardware lives in `/instruments/<domain>/instruments.js`, returning `{ element, render, resize, destroy, getState }` — never raw `<g>` nodes.
4. **Single Source of Truth:** All Class 9–12 labs (47 total), 55 registered instruments, chapter mappings, and sign conventions are governed by `docs/SYLLABUS_MANIFEST.json`, `AGENTS.md`, and `SPRINT_BOARD.md`.
5. **Graceful Offline AI Fallback:** `core/tutor_bridge.js` supports optional local Ollama or OpenAI-compatible endpoints with timeout protection and always falls back cleanly to the deterministic offline rubric.

---

## 3. Repository Architecture

```text
OpenSchool-online/
├── MASTER_PLAN.md                   # This document — architecture & 4-sprint roadmap
├── AGENTS.md                        # Constitution, contracts, CLI commands & loop rules
├── SPRINT_BOARD.md                  # Single living checkbox tracker (S1–S4 tickets)
├── .gitattributes                   # LF line endings & binary rules
├── .gitignore                       # Ignores qa/node_modules, qa/artifacts, qa/reports, logs
├── docs/
│   ├── PRD.md                       # Product requirements & 5-stage UX specification
│   ├── DESIGN_SYSTEM.md             # Tactile Lab Bench tokens, HiDPI Canvas & SVG craft rules
│   ├── QA_AND_VERIFICATION.md       # Pure Node + Playwright verification pipeline
│   ├── VISION_RUBRIC.md             # Tool-agnostic 5-axis multimodal grading rubric
│   └── SYLLABUS_MANIFEST.json       # Authoritative registry: 47 labs & 55 instruments
├── core/
│   ├── app.js / app.css             # Curriculum Explorer hub & 5-stage lab host
│   ├── shell.js                     # Lab shell, 5-stage tab router, responsive header
│   ├── store.js                     # Versioned IndexedDB wrapper + .openschool.json backup
│   ├── canvas_utils.js              # HiDPI DPR scaling, lifecycle & ResizeObserver helpers
│   ├── audio.js                     # Procedural Web Audio foley
│   ├── grapher.js                   # Interactive SVG plotter (OLS regression, error bars, outliers)
│   ├── pdf_record.js                # Print-ready A4 CBSE Practical Record (@media print)
│   ├── tutor_bridge.js              # Socratic tutor (Ollama / API / offline rubric)
│   └── tokens.css                   # Visual design tokens (Tactile Lab Bench theme)
├── instruments/
│   ├── gallery.html / gallery.js    # Interactive QA showcase for all 55 instruments
│   ├── instrument_math.js           # Pure precision measurement math
│   ├── instrument_utils.js          # Shared SVG/DOM helpers
│   ├── electrical/instruments.js    # 11 registered electrical instruments
│   ├── optics/instruments.js        # 12 registered optics instruments
│   ├── mechanics/instruments.js     # 13 registered mechanics & acoustics instruments
│   ├── chemistry/instruments.js     # 11 registered chemistry instruments
│   ├── biology/instruments.js       # 8 registered biology instruments
│   └── physics/                     # Shared physics bench shell (view.js) & primer SVGs (primers.js)
├── labs/
│   ├── physics/<lab-id>/            # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
│   ├── chemistry/<lab-id>/          # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
│   └── biology/<lab-id>/            # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
├── qa/
│   ├── package.json                 # Dev-only Playwright + npm verification scripts
│   ├── schema/                      # spec.schema.json & content.schema.json
│   ├── check_imports.mjs            # ESM syntax, import/export resolution & SW precache gate
│   ├── validate_lab.mjs             # Contract, schema & duplicate-JSON validator
│   ├── smoke_playwright.mjs         # Zero-CDN headless Chromium smoke loader
│   ├── capture_visuals.mjs          # 4-state HiDPI screenshotter
│   ├── validate_vision_report.mjs   # Strict JSON report schema validator
│   ├── core.test.mjs                # Core module tests
│   ├── instrument_math.test.mjs     # Instrument math tests
│   ├── tests/validate_lab.test.mjs  # QA tooling unit tests
│   ├── artifacts/                   # Gitignored screenshots & manifests
│   └── reports/                     # Gitignored <target-id>.vision.json reports
├── sw.js                            # Cache-first PWA Service Worker
├── manifest.webmanifest             # PWA install metadata & icons (Sprint 2)
└── index.html                       # Curriculum Explorer home & progress dashboard
```

---

## 4. The 5-Stage Mastery Loop (Per Lab)

| Stage | Student Experience | Technical Contract |
| :--- | :--- | :--- |
| **1. Concept Primer** | Diagram-first visual intuition, formula breakdown, worked examples, SI/NCERT sign conventions | Driven by `content.json` + inline `primerDiagram()` SVG |
| **2. Pre-Lab & Setup** | Apparatus verification, meter range/zero-error calibration, fault preview/safety gate | Persisted checklist & calibration rules from `spec.json`/`sim.js` |
| **3. Tactile Lab Bench** | `960×560` SVG + HiDPI Canvas bench, direct drag + keyboard controls, `110px` loupe, Web Audio foley | Consumes `/instruments/<domain>/instruments.js` |
| **4. Practical Record** | Observation table, OLS graph with slope/error bars/outliers, result + % error, A4 PDF export | Persisted in IndexedDB via `core/store.js`; printed via `core/pdf_record.js` |
| **5. Socratic Viva** | ≥ 6 viva questions referencing student's actual readings (`{{latest\|result\|mean.*}}`) + ≥ 3 exam traps | `core/tutor_bridge.js` offline rubric + optional AI mode |

---

## 5. Wave 0 Golden Slice Reconciliation

The three committed Wave 0 flagship labs (`status: "implemented"`) are:
1. **Physics (Class 12):** `phy-12-meter-bridge` — *Meter Bridge: Unknown Resistance & Specific Resistance*
2. **Chemistry (Class 12):** `chem-12-kmno4-titration` — *Redox Titration: Molarity of KMnO₄ vs Standard Oxalic Acid / Mohr's Salt* *(Note: `chem-11-acid-base-titration` is scheduled in Wave 4.)*
3. **Biology (Class 12):** `bio-12-onion-mitosis` — *Compound Microscopy: Stages of Mitosis in Onion Root Tip*

---

## 6. 4-Sprint Execution Roadmap (Tracked in `SPRINT_BOARD.md`)

- **Sprint 0 — Hygiene, Hardened Verification & Governance *(Complete)*:** Remove root scratch/obsolete Python QA, add `.gitattributes`, build `check_imports.mjs` + `smoke_playwright.mjs` + `validate_vision_report.mjs`, update `AGENTS.md` / `VISION_RUBRIC.md` / `QA_AND_VERIFICATION.md` / `MASTER_PLAN.md`, and author `SPRINT_BOARD.md`.
- **Sprint 1 — Unblock & Full-Upgrade Wave 0 + Wave 1 (14 Labs):** Rebuild `instruments/mechanics/instruments.js` + `mountDigitalStopwatch`, eliminate `physics/apparatus.js` broken shims, fix every scientific/visual/viva/QA defect in all 3 Wave 0 + 11 Wave 1 labs, add direct drag + loupe + HiDPI Canvas upgrades, and pass `npm --prefix qa run verify` + Vision Rubric on all 14 labs.
- **Sprint 2 — Core Shell, Curriculum Explorer & Cache-First Offline PWA:** Fix `store.js` (`onversionchange` & backup validation), `grapher.js` (error bars, outliers, print fit line), `pdf_record.js` (`display: none` print isolation + batch export), `audio.js` mute persistence, `tutor_bridge.js` AI UI + timeout, `shell.js` navigation/a11y, `app.js` hub (filters, search, progress rings, 5-dots, live offline status, `.openschool.json` backup/restore), `manifest.webmanifest` + icons, and switch `sw.js` to cache-first.
- **Sprint 3 — Instrument Kit v2 (All 55 Registered Instruments):** Fix all defects in the 20 existing loadable instruments, promote `ConvexLens` standalone, build all 21 missing instruments across all 5 domains, unify `960×560` craft + direct manipulation + `110px` loupe, showcase all 55 in `instruments/gallery.html`, and pass Vision Rubric `≥ 9.0/10`.
- **Sprint 4 — Waves 2–5 Curriculum Factory (33 Remaining Labs):** Build Wave 2 Electricity & Magnetism (7 labs), Wave 3 Optics & Waves (8 labs), Wave 4 Chemistry (10 labs incl. `chem-11-acid-base-titration`), and Wave 5 Biology (8 labs), culminating in full-repo Lighthouse, WCAG AA, and airplane-mode PWA release audit.
