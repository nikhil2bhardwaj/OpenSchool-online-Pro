# VISION_RUBRIC.md — Multimodal Visual QA Standard

> Tool-agnostic visual grading rubric for both **OpenCode** and **Antigravity** multimodal agents. Replaces the retired Python `vision_critic.py` script.

## 1. Prerequisites & Capture Command

Generate 4 deterministic screenshots under `qa/artifacts/<target-id>/` before grading:

```bash
# For a lab
node qa/capture_visuals.mjs --lab-id <lab-id> --lab-path labs/<subject>/<lab-id>

# For the instrument gallery
node qa/capture_visuals.mjs --lab-id instrument-gallery --url "instruments/gallery.html?qa=1"
```

Required files to inspect directly with multimodal vision:
1. `01_desktop_initial.png` (`1440×900` — Stage 3 default state)
2. `02_desktop_active.png` (`1440×900` — after scripted interaction + logged reading)
3. `03_desktop_fault_or_graph.png` (`1440×900` — active fault diagnostic OR Stage 4 Practical Record/Graph)
4. `04_mobile_layout.png` (`390×844` — portrait responsive check)

Also confirm `capture_manifest.json` reports `"runtime_audit": { "passed": true }` (zero console/page errors, zero failed requests, zero horizontal overflow, `dprOk: true`).

---

## 2. Five-Axis Scoring Rubric (`0.0` – `10.0`)

Score each axis independently with concrete visual evidence from the screenshots:

| Axis | Weight | What to Verify |
| :--- | :---: | :--- |
| **`visual_craft`** | 25% | Tactile Lab Bench palette (`#0B0F14`/`#111720` slate, `#F4F1EA` warm off-white dial faces, brushed bezels, brass/copper accents, specular glass highlights), crisp HiDPI Canvas 2D rendering, zero crude wireframe boxes or blurry lines. |
| **`scientific_accuracy`** | 25% | NCERT conventions: New Cartesian ray directions & arrowheads (solid real / dashed virtual), lower vs. upper meniscus curvature, polarity color coding, proper acid/indicator/stain colors, realistic proportions & scale bars (`µm`, `×`, `Ω`, `−` U+2212). |
| **`interaction_clarity`** | 20% | Visible direct-manipulation affordances (draggable jockey, jaws, stopcock, thimble, bob, lens carriages, stage), `110px` optical loupe on fine-scale instruments, controls grouped into ≤ 3 sections, inline tabular value + unit, obvious **Log Reading** and **Reset Fault** buttons. |
| **`zero_collision`** | 15% | Zero overlapping or clipped text, zero labels touching wire/arc/border lines, clean leader lines, readable ≥ 10px effective rendered labels, zero horizontal overflow or cropped tab strips on `390×844` mobile. |
| **`bench_fidelity`** | 15% | Unified `viewBox="0 0 960 560"` bench composition (not disconnected tiny boxes), physically grounded apparatus (retort clamp on burette, copper strips on meter bridge, connected Bézier leads), clean dark→light A4 print styling on Stage 4 when shown. |

---

## 3. Pass Thresholds & Defect Rules

- **Labs (`target_id` not matching `gallery|instrument`):** `overall_score >= 8.5` AND **zero** `critical` defects.
- **Gallery / Instrument Kit (`target_id` matching `gallery|instrument`):** `overall_score >= 9.0` AND **zero** `critical` defects.
- `passed` MUST equal `(overall_score >= pass_threshold) && !defects.some(d => d.severity === "critical")`.
- Never award points for features not visible in the screenshots.
- Any `critical` defect automatically fails the report regardless of score.

---

## 4. Required JSON Output Schema

Write identical valid JSON to **both**:
- `qa/reports/<target-id>.vision.json`
- `qa/artifacts/<target-id>/vision_critic_report.json`

```json
{
  "target_id": "phy-12-meter-bridge",
  "captured_at": "2026-12-27T12:00:00Z",
  "reviewer": "OpenCode Multimodal Vision Agent",
  "scores": {
    "visual_craft": 9.0,
    "scientific_accuracy": 9.0,
    "interaction_clarity": 8.5,
    "zero_collision": 9.0,
    "bench_fidelity": 8.8
  },
  "overall_score": 8.86,
  "pass_threshold": 8.5,
  "passed": true,
  "defects": [
    {
      "severity": "minor",
      "area": "Galvanometer -30 label",
      "description": "Sits 2px from outer arc on 01_desktop_initial.png; nudge 4px inward."
    }
  ]
}
```

Validate immediately with:

```bash
node qa/validate_vision_report.mjs --target <target-id>
```

Allowed `severity` values: `"critical"`, `"major"`, `"minor"`. Each defect requires non-empty `severity`, `area`, and `description`.
