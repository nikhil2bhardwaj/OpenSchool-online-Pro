#!/usr/bin/env python3
"""
OpenSchool-online Automated Multimodal Vision Critic

Evaluates the 4 deterministic Playwright screenshots produced by qa/capture_visuals.mjs
against docs/DESIGN_SYSTEM.md using an OpenAI-compatible Vision API endpoint
(works with OpenAI, OpenRouter, LiteLLM, vLLM, or local Ollama /v1/chat/completions).

Environment Variables:
  VISION_API_BASE   e.g. https://api.openai.com/v1  or  http://localhost:11434/v1
  VISION_API_KEY    API key (use "ollama" for local Ollama)
  VISION_MODEL      e.g. gpt-4o, claude-3-7-sonnet, gemini-2.5-pro, qwen2.5vl:7b
  VISION_JSON_RESPONSE_FORMAT  optional: set to 1 for providers requiring json_object mode

Usage:
  python qa/vision_critic.py --lab-id phy-12-meter-bridge
  python qa/vision_critic.py --lab-id phy-12-meter-bridge --artifacts-dir qa/artifacts/phy-12-meter-bridge
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

MIN_AXIS_SCORE = 8.0
MIN_OVERALL_SCORE = 8.5
MAX_OUTPUT_TOKENS = 2048
RESPONSE_PREVIEW_CHARS = 500

RUBRIC_PROMPT = """You are the strict Principal Visual QA Critic for OpenSchool-online, a commercial-grade Pure 2D SVG + HTML5 Canvas virtual STEM laboratory for NCERT/CBSE Class 9-12 students.

You are inspecting 4 screenshots of a single lab:
1. 01_desktop_initial.png (1440x900 Stage 3 Lab Bench initial state)
2. 02_desktop_active.png (1440x900 mid-experiment interaction / reading state)
3. 03_desktop_fault_or_graph.png (1440x900 fault diagnostic alert OR Stage 4 graph/record)
4. 04_mobile_layout.png (390x844 portrait responsive check)

Design System Requirements ("Tactile Lab Bench"):
- Matte dark slate workspace (#0F1419 / #161D24), warm off-white analog instrument faces (#F4F1EA), crisp monospace numerical readouts, copper/amber/teal surgical accents.
- Instruments must look tactile and physically authentic (graduated scales, analog dial ticks/needles, concave aqueous meniscus, realistic optical rays/arrows, crisp schematics)—NEVER flat neon rectangles or crude placeholder boxes.
- Zero clipped text, zero overlapping labels, zero horizontal overflow on 390px mobile, and crisp HiDPI Canvas rendering (no blurry lines).
- Scientific visual accuracy: correct NCERT New Cartesian ray arrows/directions, authentic meniscus curvature, correct circuit polarity symbols, legible scale markings.

Score each of the 5 axes strictly from 1 to 10 (integers or halves):
1. visual_craft_and_realism
2. typography_and_label_clearance
3. scientific_visual_accuracy
4. hierarchy_and_usability
5. responsive_integrity

Auto-Rejection Threshold:
- PASS only if EVERY axis >= 8.0 AND overall_score (arithmetic mean of the 5 axes) >= 8.5.
- Otherwise FAIL and list exact, actionable CSS/SVG/Canvas patch instructions for Agent A3.

Return ONLY valid JSON matching this exact structure (no markdown fences):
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
  "defects": [
    {
      "screenshot": "01_desktop_initial.png",
      "axis": "typography_and_label_clearance",
      "severity": "blocker" | "major" | "minor",
      "element_or_region": "...",
      "issue": "...",
      "fix_instruction_for_a3": "..."
    }
  ]
}
"""


def encode_image_data_url(image_path: Path) -> str:
    raw = image_path.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return f"data:image/png;base64,{b64}"


def parse_json_response(raw_text: str, api_key: str = "") -> dict[str, Any]:
    """Parse a JSON object from plain text, fenced JSON, or surrounding prose."""
    text = raw_text.strip()
    if not text:
        raise ValueError("Vision API returned an empty response")

    candidates = [text]
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    if fenced:
        candidates.insert(0, fenced.group(1))

    # A model may wrap the required object in explanatory prose. Use balanced
    # braces rather than a greedy regular expression so nested defects survive.
    for index, character in enumerate(text):
        if character != "{":
            continue
        depth = 0
        in_string = False
        escaped = False
        for end, suffix in enumerate(text[index:], start=index):
            if in_string:
                if escaped:
                    escaped = False
                elif suffix == "\\":
                    escaped = True
                elif suffix == '"':
                    in_string = False
                continue
            if suffix == '"':
                in_string = True
            elif suffix == "{":
                depth += 1
            elif suffix == "}":
                depth -= 1
                if depth == 0:
                    candidates.append(text[index:end + 1])
                    break

    errors = []
    for candidate in candidates:
        try:
            result = json.loads(candidate)
            if isinstance(result, dict):
                return result
            errors.append("response JSON is not an object")
        except json.JSONDecodeError as error:
            errors.append(str(error))
    preview = raw_text[:RESPONSE_PREVIEW_CHARS]
    if api_key:
        preview = preview.replace(api_key, "<redacted>")
    raise ValueError(f"Vision API returned unusable JSON: {errors[-1]}; response preview: {preview!r}")


def call_vision_api(
    api_base: str,
    api_key: str,
    model: str,
    images: list[tuple[str, Path]],
    design_system_excerpt: str,
    json_response_format: bool = False,
) -> dict[str, Any]:
    url = api_base.rstrip("/") + "/chat/completions"

    content: list[dict[str, Any]] = [
        {"type": "text", "text": RUBRIC_PROMPT},
    ]
    if design_system_excerpt:
        content.append(
            {
                "type": "text",
                "text": f"Repository DESIGN_SYSTEM.md excerpt:\n{design_system_excerpt[:6000]}",
            }
        )

    for label, img_path in images:
        content.append({"type": "text", "text": f"Screenshot: {label}"})
        content.append(
            {
                "type": "image_url",
                "image_url": {"url": encode_image_data_url(img_path)},
            }
        )

    payload = {
        "model": model,
        "temperature": 0.1,
        "max_tokens": MAX_OUTPUT_TOKENS,
        "messages": [
            {"role": "system", "content": "You are a strict JSON-only visual QA grading agent."},
            {"role": "user", "content": content},
        ],
    }

    if json_response_format:
        payload["response_format"] = {"type": "json_object"}

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="replace")
        if api_key:
            err_body = err_body.replace(api_key, "<redacted>")
        raise RuntimeError(f"Vision API HTTP {exc.code}: {err_body}") from exc

    try:
        raw_text = body["choices"][0]["message"]["content"]
        if not isinstance(raw_text, str):
            raise TypeError("message content is not text")
        return parse_json_response(raw_text, api_key)
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError(f"Vision API response has no text completion: {exc}") from exc
    except ValueError as exc:
        raise RuntimeError(str(exc)) from exc


def enforce_gate_math(result: dict[str, Any]) -> dict[str, Any]:
    scores = result.get("scores", {})
    axes = [
        "visual_craft_and_realism",
        "typography_and_label_clearance",
        "scientific_visual_accuracy",
        "hierarchy_and_usability",
        "responsive_integrity",
    ]
    vals = [float(scores.get(a, 0.0)) for a in axes]
    overall = round(sum(vals) / len(axes), 2)
    min_axis = min(vals)
    passed = (min_axis >= MIN_AXIS_SCORE) and (overall >= MIN_OVERALL_SCORE)

    result["overall_score"] = overall
    result["min_axis_score"] = min_axis
    result["gate_thresholds"] = {
        "min_axis": MIN_AXIS_SCORE,
        "min_overall": MIN_OVERALL_SCORE,
    }
    result["verdict"] = "PASS" if passed else "FAIL"
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="OpenSchool Multimodal Vision Critic")
    parser.add_argument("--lab-id", required=True, help="Lab ID (e.g. phy-12-meter-bridge)")
    parser.add_argument("--artifacts-dir", default=None, help="Directory with 4 PNG screenshots")
    parser.add_argument("--design-system", default="docs/DESIGN_SYSTEM.md", help="Path to DESIGN_SYSTEM.md")
    parser.add_argument("--out", default=None, help="Output JSON report path")
    args = parser.parse_args()

    artifacts_dir = Path(args.artifacts_dir or f"qa/artifacts/{args.lab_id}")
    expected_files = [
        "01_desktop_initial.png",
        "02_desktop_active.png",
        "03_desktop_fault_or_graph.png",
        "04_mobile_layout.png",
    ]

    images: list[tuple[str, Path]] = []
    for fname in expected_files:
        fpath = artifacts_dir / fname
        if not fpath.exists():
            print(f"ERROR: Missing screenshot {fpath}. Run qa/capture_visuals.mjs first.", file=sys.stderr)
            return 2
        images.append((fname, fpath))

    api_base = os.environ.get("VISION_API_BASE", "https://api.openai.com/v1")
    api_key = os.environ.get("VISION_API_KEY", "")
    model = os.environ.get("VISION_MODEL", "gpt-4o")
    json_response_format = os.environ.get("VISION_JSON_RESPONSE_FORMAT", "").lower() in {"1", "true", "yes"}

    if not api_key:
        print("ERROR: Set VISION_API_KEY (and optionally VISION_API_BASE, VISION_MODEL).", file=sys.stderr)
        return 2

    ds_path = Path(args.design_system)
    ds_excerpt = ds_path.read_text(encoding="utf-8") if ds_path.exists() else ""

    raw_report = call_vision_api(
        api_base, api_key, model, images, ds_excerpt, json_response_format=json_response_format
    )
    report = enforce_gate_math(raw_report)
    report["lab_id"] = args.lab_id
    report["model"] = model

    out_path = Path(args.out or (artifacts_dir / "vision_critic_report.json"))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(json.dumps(report, indent=2))
    return 0 if report["verdict"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
