# Antigravity Handoff Prompt — Gate 4 Vision Critic

Use this prompt in Antigravity (which has built-in vision models) whenever the
external visual QA gate must be run for a lab or for the instrument kit.

## Prerequisites

- The repo is checked out locally at `D:\Downloads\OpenSchool-online`.
- Fresh Playwright screenshots exist under `qa/artifacts/<lab-id>/`:
  - `01_desktop_initial.png`
  - `02_desktop_active.png`
  - `03_desktop_fault_or_graph.png`
  - `04_mobile_layout.png`
  - `capture_manifest.json` (must show `runtime_audit.passed: true`)
- If screenshots are stale, regenerate them first from the repo root:

```powershell
node qa/capture_visuals.mjs --lab-id <lab-id> --lab-path labs/<subject>/<lab-folder>
```

(For the instrument kit use `--lab-id instrument-kit-v1 --url "instruments/gallery.html?qa=1"`.)

## Prompt to paste into Antigravity

```text
You are acting as the independent multimodal Vision Critic (Agent A5 / Gate 4) for the OpenSchool-online repository at D:\Downloads\OpenSchool-online.

TASK
1. Read docs/DESIGN_SYSTEM.md (the Tactile Lab Bench visual standard and the 5-axis rubric).
2. Read qa/vision_critic.py to confirm the current rubric, scoring format and output path.
3. Inspect these four fresh screenshots with your built-in vision capability:
   - qa/artifacts/<lab-id>/01_desktop_initial.png      (1440x900, Stage 3 default)
   - qa/artifacts/<lab-id>/02_desktop_active.png       (1440x900, after scripted interaction + logged reading)
   - qa/artifacts/<lab-id>/03_desktop_fault_or_graph.png (1440x900, fault diagnostic or Stage 4 record/graph)
   - qa/artifacts/<lab-id>/04_mobile_layout.png        (390x844 portrait)
4. Also read qa/artifacts/<lab-id>/capture_manifest.json and confirm runtime_audit.passed is true.

SCORING RUBRIC (score each axis 1.0-10.0, one decimal place)
- visual_craft_and_realism: Tactile bezels, warm off-white scale faces, brushed metal, wood/brass, glass highlights, HiDPI crispness, zero crude default rectangles.
- typography_and_label_clearance: Zero overlapping or clipped text, readable tabular numerals, labels clear of needles/ticks/meniscus, adequate font size.
- scientific_visual_accuracy: Correct NCERT sign conventions, polarity colors, concave meniscus and lower/upper meniscus reading, ray arrows, galvanometer centring, indicator/endpoint colors, authentic onion-root-tip histology and scale bar.
- hierarchy_and_usability: Lab bench is the obvious focal point, controls grouped into at most 3 sections, every slider shows its value and unit, Log Reading and Reset Fault actions are obvious, telemetry is scannable.
- responsive_integrity: Clean 390px single-column stacking, no horizontal scroll, buttons and sliders usable on touch, no cropped graphics or colliding header elements.

HARD GATES
- Any axis < 8.0 => verdict FAIL.
- Overall mean of the five axes < 8.5 => verdict FAIL.
- Also report the Phase 1-style target: overall >= 9.0 is required for the instrument kit gallery.
- Do NOT award points for things not visible in the screenshots. List concrete pixel-level defects (screenshot name, region, what is wrong, suggested fix) for every deduction.

OUTPUT
Run or mirror the exact JSON structure from qa/vision_critic.py and write the result to:
  qa/reports/<lab-id>.vision.json
and copy it to:
  qa/artifacts/<lab-id>/vision_critic_report.json

Structure:
{
  "scores": {
    "visual_craft_and_realism": 0.0,
    "typography_and_label_clearance": 0.0,
    "scientific_visual_accuracy": 0.0,
    "hierarchy_and_usability": 0.0,
    "responsive_integrity": 0.0
  },
  "overall_score": 0.0,
  "verdict": "PASS" | "FAIL",
  "strengths": ["..."],
  "defects": ["..."],
  "min_axis_score": 0.0,
  "gate_thresholds": { "min_axis": 8.0, "min_overall": 8.5 },
  "lab_id": "<lab-id>",
  "model": "<your vision model name>"
}

If you cannot run the Python script with VISION_* credentials, manually perform the visual evaluation above and write the JSON file yourself, clearly setting "model" to the Antigravity built-in vision model used. Do not modify any lab source files; report defects back to the coding agent.
```

## Gate checks afterwards

```powershell
python -c "import json; d=json.load(open('qa/reports/<lab-id>.vision.json')); print(d['verdict'], d['overall_score'], d['min_axis_score'], d['defects'])"
```

Pass requires `verdict == "PASS"`, `min_axis_score >= 8.0` and `overall_score >= 8.5` (Phase 1 kit target `>= 9.0`).
