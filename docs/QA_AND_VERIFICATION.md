# QA_AND_VERIFICATION.md — Automated Verification & Visual Critic Harness

> **Core Philosophy:** With unlimited AI tokens, *code generation is cheap; verification is the product*. No lab module is eligible for merge until it passes all five automated gates inside `/qa` with zero human hand-holding.

## 1. QA Directory Isolation & Tooling

All verification scripts live strictly inside `/qa` so the production runtime (`/core`, `/instruments`, `/labs`, `index.html`, `sw.js`) remains 100% zero-dependency static ES6.

```
qa/
├── package.json                 # Dev-only dependencies: playwright, ajv (JSON Schema)
├── schemas/
│   ├── syllabus.schema.json     # Validates docs/SYLLABUS_MANIFEST.json
│   ├── spec.schema.json         # Validates labs/<subj>/<id>/spec.json
│   └── content.schema.json      # Validates labs/<subj>/<id>/content.json
├── validate_lab.mjs             # Master CLI gate runner (Gates 1, 2, 3, 5)
├── capture_visuals.mjs          # Headless Playwright 4-state screenshotter
├── vision_critic.py             # Multimodal LLM visual grader (Gate 4)
├── screenshots/                 # Ephemeral PNG artifacts (gitignored)
└── reports/                     # Final JSON audit logs per lab (<lab-id>.json)
```

### Standard CLI Commands

```bash
# Run full 5-gate verification on a single lab
node qa/validate_lab.mjs physics/meter-bridge --full

# Run content & constant cross-linter only (used by Agent A4)
node qa/validate_lab.mjs physics/meter-bridge --content-only

# Capture 4 deterministic screenshots (used by Agent A3)
node qa/capture_visuals.mjs physics/meter-bridge

# Grade captured screenshots via multimodal Vision Critic (used by Agent A3)
python qa/vision_critic.py physics/meter-bridge
```

## 2. The 5-Gate Automated Pipeline

Every lab must pass Gates 1 through 5 sequentially. A failure at any gate exits with a non-zero status code and emits structured JSON error feedback directly to the responsible agent.

| Gate | Script | Responsible Agent | Pass Criteria |
| :--- | :--- | :--- | :--- |
| **Gate 1: Schema & Constant Linter** | `validate_lab.mjs` | A1, A4 | Valid `spec.json` & `content.json`; 100% match between `sim.js` `CONSTANTS` and `content.json` formulas/constants; zero forbidden imports. |
| **Gate 2: Deterministic Math Tests** | `node --test` | A2 | 100% pass on `sim.test.mjs`; zero DOM dependencies; analytical accuracy within tolerance $\le 10^{-4}$; all faults trigger & reset cleanly. |
| **Gate 3: Playwright E2E & Offline** | `capture_visuals.mjs` | A3, A5 | Zero console errors or uncaught exceptions; readings log to IndexedDB and survive page reload; works with Playwright `offline: true`. |
| **Gate 4: Multimodal Vision Critic** | `vision_critic.py` | A3 | Overall score $\ge 8.5 / 10$ AND every individual axis $\ge 8 / 10$ across all 4 screenshots. |
| **Gate 5: Red-Team Fuzzing** | `validate_lab.mjs --fuzz` | A5 | Survives 50 randomized extreme slider/click actions without `NaN`, `Infinity`, frozen frames, or layout overflow. |

## 3. Gate 1: Static & Cross-Reference Rules

`qa/validate_lab.mjs` enforces these static checks before launching a browser:

1. **Zero-Bundler & Isolation Check:** Scans `sim.js` and `view.js` to reject any `http://` / `https://` CDN URLs, bare npm module specifiers (e.g., `import React from 'react'`), or imports referencing `/qa`.
2. **Pure Engine Check:** Imports `labs/<subj>/<id>/sim.js` directly in Node.js (without `jsdom`). If `sim.js` references `window`, `document`, or `HTMLElement`, Gate 1 fails immediately.
3. **Constant & Sign-Convention Cross-Check:** Compares exported `CONSTANTS` from `sim.js` against the `constants` and `formulas` arrays in `content.json`. Any mismatch (e.g., `g = 9.8` in `sim.js` vs. `9.81` in `content.json`) fails the gate.
4. **Instrument Reuse Check:** Verifies `view.js` imports shared apparatus from `../../../instruments/` as declared in `spec.json`.

## 4. Gate 3: Playwright 4-State Visual Capture (`qa/capture_visuals.mjs`)

`capture_visuals.mjs` spins up a local static HTTP server on an ephemeral port, opens the target lab in headless Chromium, and captures **4 deterministic PNGs** saved to `qa/screenshots/<lab-id>/`:

1. **`01_desktop_initial.png`** (`1440×900`): Stage 3 (Tactile Lab Bench) immediately after load, before user interaction. Verifies default layout, initial instrument zeroing, and visual hierarchy.
2. **`02_desktop_active.png`** (`1440×900`): Executes the scripted `qaStates.active` actions defined in `spec.json` (e.g., sliding jockey to null point, dispensing titrant, focusing microscope) and clicks **Log Reading**. Verifies live telemetry, meniscus/needle/ray rendering, and toast confirmation.
3. **`03_desktop_fault_or_graph.png`** (`1440×900`): Triggers the scripted `qaStates.fault` action (e.g., meter overload) OR switches to Stage 4 (Practical Record) after logging 3 readings to verify the SVG Grapher and observation table.
4. **`04_mobile_layout.png`** (`390×844`, `deviceScaleFactor: 2`): Mobile portrait viewport check. Automatically asserts `document.documentElement.scrollWidth <= 390` (zero horizontal overflow).

### Required E2E Assertions During Capture

* `consoleErrors.length === 0` and `pageErrors.length === 0`.
* **IndexedDB Persistence Check:** After logging a reading, `page.reload()` is called; the script asserts the logged trial still renders in Stage 4.
* **Offline Check:** Sets `context.setOffline(true)` after Service Worker activation, reloads the lab, and asserts Stage 3 renders cleanly.

## 5. Gate 4: Multimodal Vision Critic (`qa/vision_critic.py`)

`vision_critic.py` sends all 4 PNGs plus key rules from `docs/DESIGN_SYSTEM.md` to a top-tier multimodal model and enforces a strict JSON response.

### Scoring Rubric (1–10 per Axis)

| Axis | Weight | What the Critic Evaluates |
| :--- | :--- | :--- |
| **1. Visual Craft & Realism** | 25% | Tactile bezels, warm off-white `#F4F1EA` scale faces, crisp HiDPI Canvas lines, smooth Bézier wires, realistic glassware/meniscus. Penalize flat boxes or blurry canvas. |
| **2. Typography & Label Clearance** | 25% | Zero overlapping text, zero clipped SVG labels, clean leader lines, aligned tabular monospace readouts. Any collision caps this axis at $\le 6$. |
| **3. Scientific Visual Accuracy** | 20% | Correct ray arrowheads (real solid vs. virtual dashed), concave vs. upper meniscus, red/blue terminal polarity, accurate NCERT stain/indicator colors. |
| **4. Hierarchy & Usability** | 15% | Lab bench is the unmistakable focal point; controls are cleanly grouped; **Log Reading** and **Reset Fault** buttons are immediately discoverable. |
| **5. Responsive Integrity** | 15% | Clean vertical stacking at `390×844` with legible controls, tappable targets, and zero horizontal overflow or cramped overlays. |

### Required JSON Output Schema (`qa/reports/<lab-id>.vision.json`)

```json
{
  "labId": "physics/meter-bridge",
  "overallScore": 8.8,
  "passed": true,
  "scores": {
    "visualCraft": 9,
    "typographyAndClearance": 9,
    "scientificAccuracy": 9,
    "hierarchyAndUsability": 8,
    "responsiveIntegrity": 9
  },
  "defects": [
    {
      "screenshot": "02_desktop_active.png",
      "severity": "minor",
      "element": "Galvanometer label",
      "description": "Label sits 3px from the copper wire path; increase offset to 10px."
    }
  ]
}
```

### Auto-Rejection & Self-Healing Loop

* **Pass Threshold:** `overallScore >= 8.5` AND `min(scores.values()) >= 8`.
* **Retry Budget:** Maximum **3 automated repair cycles** per lab.
* On failure, the orchestrator passes the `defects` array directly back to **Agent A3 (Instrument & Visual)** to patch `view.js`, re-run `capture_visuals.mjs`, and re-grade via `vision_critic.py`. If still failing after 3 cycles, the lab is flagged `NEEDS_HUMAN_REVIEW` in `qa/reports/<lab-id>.json`.

## 6. Gate 5: Red-Team Fuzzing & Final Audit Report

Agent A5 runs `node qa/validate_lab.mjs <subj>/<lab-id> --fuzz` to execute:

1. **Boundary Fuzzing:** 50 randomized `step(state, action)` calls hitting `min`, `max`, `NaN`-prone edge cases (e.g., $u = f$ in optics, $R = 0$ in circuits), asserting `evaluate(state)` never returns `NaN` or `Infinity` to the UI.
2. **Print Layout Check:** Emulates `@media print` in Playwright (`page.emulateMedia({ media: 'print' })`) on Stage 4 to verify the CBSE Practical Record renders cleanly on a light background.
3. **Final Report:** Writes `qa/reports/<lab-id>.json` summarizing all 5 gates with a final `"status": "PASS"` or `"status": "FAIL"`.