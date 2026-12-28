"""Synthesize one utterance with a locally installed Supertonic model.

Reads a JSON request from stdin and writes a mono 16-bit WAV plus a JSON result on stdout.
Never downloads: a missing model is an error, so installation stays an explicit step.
"""

import json
import os
import sys


def main() -> int:
    request = json.load(sys.stdin)
    if not os.environ.get("SUPERTONIC_CACHE_DIR"):
        raise RuntimeError("SUPERTONIC_CACHE_DIR is not set")

    import numpy as np
    import soundfile as sf
    from supertonic import TTS

    tts = TTS(model=request["model"], auto_download=False)
    # The engine draws its initial latent from NumPy's global generator.
    np.random.seed(int(request["seed"]))
    wav, _ = tts.synthesize(
        request["text"],
        voice_style=tts.get_voice_style(request["voice"]),
        lang=request["language"],
        total_steps=int(request["steps"]),
        speed=float(request["speed"]),
    )
    samples = np.clip(np.asarray(wav, dtype=np.float32).squeeze(), -1.0, 1.0)
    if samples.size == 0 or not np.isfinite(samples).all():
        raise RuntimeError("Supertonic returned empty or non-finite audio")
    sf.write(request["output"], samples, tts.sample_rate, subtype="PCM_16")
    json.dump({"durationSeconds": samples.size / tts.sample_rate, "sampleRate": tts.sample_rate}, sys.stdout)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:  # surface one readable cause to the Node provider
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        sys.exit(1)
