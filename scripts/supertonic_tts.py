#!/usr/bin/env python3
"""Local Supertonic TTS CLI bridge for FrilRemotion.

Code license: MIT (FrilRemotion).
Supertonic Python SDK license: MIT.
Supertonic 3 model weights license: BigScience Open RAIL-M License.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path


def normalize_lang(raw: str) -> str:
    cleaned = raw.strip().lower().replace("_", "-")
    if not cleaned:
        return "ko"
    return cleaned.split("-", 1)[0]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Synthesize speech via local Supertonic ONNX model.")
    parser.add_argument("--text-file", required=True, help="UTF-8 file containing text to synthesize.")
    parser.add_argument("--output", required=True, help="Destination WAV file path.")
    parser.add_argument("--lang", default="ko", help="BCP-47 or ISO language code (e.g. ko, ko-KR, en).")
    parser.add_argument("--voice", default=os.environ.get("SUPERTONIC_VOICE", "M1"), help="Supertonic voice style name.")
    parser.add_argument("--model", default=os.environ.get("SUPERTONIC_MODEL", "supertonic-3"), help="Supertonic model ID.")
    parser.add_argument(
        "--model-dir",
        default=os.environ.get("SUPERTONIC_CACHE_DIR", ""),
        help="Local model cache directory (defaults to SUPERTONIC_CACHE_DIR).",
    )
    parser.add_argument(
        "--auto-download",
        action="store_true",
        default=os.environ.get("SUPERTONIC_AUTO_DOWNLOAD", "").lower() in ("1", "true", "yes"),
        help="Allow downloading model assets when missing from model-dir.",
    )
    parser.add_argument("--speed", type=float, default=1.05, help="Speech rate multiplier (0.5..2.0).")
    parser.add_argument("--steps", type=int, default=10, help="Diffusion steps (1..50).")
    parser.add_argument("--silence-duration", type=float, default=0.25, help="Inter-chunk silence duration in seconds.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    text_path = Path(args.text_file)
    output_path = Path(args.output)
    if not text_path.is_file():
        print(f"Input text file does not exist: {text_path}", file=sys.stderr)
        return 2

    text = text_path.read_text(encoding="utf-8").strip()
    if not text:
        print("Input text must not be empty.", file=sys.stderr)
        return 2

    if not (0.5 <= args.speed <= 2.0):
        print(f"speed must be between 0.5 and 2.0 (got {args.speed})", file=sys.stderr)
        return 2
    if not (1 <= args.steps <= 50):
        print(f"steps must be between 1 and 50 (got {args.steps})", file=sys.stderr)
        return 2

    model_dir = args.model_dir.strip() or None
    if model_dir is not None and not Path(model_dir).exists() and not args.auto_download:
        print(
            f"Supertonic model directory not found: {model_dir}. "
            "Mount the model storage or set SUPERTONIC_CACHE_DIR.",
            file=sys.stderr,
        )
        return 3

    try:
        from supertonic import TTS
    except Exception as exc:
        print(
            f"Could not import supertonic Python package: {exc}. "
            "Set SUPERTONIC_PYTHON_BIN to the Python executable containing supertonic.",
            file=sys.stderr,
        )
        return 4

    lang = normalize_lang(args.lang)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    tts = TTS(
        model=args.model,
        model_dir=model_dir,
        auto_download=bool(args.auto_download),
    )
    style = tts.get_voice_style(voice_name=args.voice)
    wav, duration = tts.synthesize(
        text,
        voice_style=style,
        total_steps=args.steps,
        speed=args.speed,
        silence_duration=args.silence_duration,
        lang=lang,
        verbose=False,
    )
    tts.save_audio(wav, str(output_path))

    duration_seconds = float(duration.flat[0]) if hasattr(duration, "flat") else float(duration)
    sample_rate = int(getattr(tts, "sample_rate", 44100))

    payload = {
        "output": str(output_path),
        "durationSeconds": round(duration_seconds, 4),
        "sampleRate": sample_rate,
        "model": args.model,
        "voice": args.voice,
        "lang": lang,
        "speed": args.speed,
        "steps": args.steps,
    }
    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
