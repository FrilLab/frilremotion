#!/usr/bin/env bash
# Install Supertonic into a directory of your choice (for example an external drive).
#   TTS_ROOT=/path/to/tts/supertonic scripts/tts/install-supertonic.sh
# Safe to run from several checkouts at once: a lock serializes installs, and an
# existing working environment or model is reused rather than downloaded again.
set -euo pipefail

: "${TTS_ROOT:?Set TTS_ROOT to the directory that should hold the environment and model}"
VERSION="${SUPERTONIC_VERSION:-1.3.1}"
VENV="$TTS_ROOT/venv-py312"
MODEL="$TTS_ROOT/models/supertonic-3"
LOCK="$TTS_ROOT/.install.lock"

# Refuse to create the root: a missing path usually means the volume is not mounted.
[ -d "$TTS_ROOT" ] || { echo "TTS_ROOT does not exist (is the volume mounted?): $TTS_ROOT" >&2; exit 1; }

ready() {
  [ -x "$VENV/bin/python" ] && [ -f "$MODEL/onnx/vocoder.onnx" ] && [ -f "$MODEL/voice_styles/F1.json" ] &&
    PYTHONDONTWRITEBYTECODE=1 "$VENV/bin/python" -c \
      "import sys, supertonic; from importlib.metadata import version; sys.exit(version('supertonic') != '$VERSION')"
}

print_env() {
  echo "Supertonic $VERSION is ready. Export:"
  echo "  FRILREMOTION_SUPERTONIC_PYTHON=$VENV/bin/python"
  echo "  SUPERTONIC_CACHE_DIR=$MODEL"
}

if ready; then print_env; exit 0; fi

for _ in $(seq 1 "${INSTALL_LOCK_WAIT_SECONDS:-600}"); do
  if mkdir "$LOCK" 2>/dev/null; then trap 'rmdir "$LOCK"' EXIT; break; fi
  sleep 1
done
[ -d "$LOCK" ] && [ -n "$(trap -p EXIT)" ] || { echo "Another install holds $LOCK" >&2; exit 1; }

if ready; then print_env; exit 0; fi   # finished by the previous lock holder

command -v uv >/dev/null || { echo "uv is required: https://docs.astral.sh/uv/" >&2; exit 1; }
export UV_CACHE_DIR="$TTS_ROOT/uv-cache" UV_PYTHON_INSTALL_DIR="$TTS_ROOT/python" HF_HOME="$TTS_ROOT/huggingface"
[ -x "$VENV/bin/python" ] || uv venv --python 3.12 "$VENV"
uv pip install --python "$VENV/bin/python" "supertonic==$VERSION"
SUPERTONIC_CACHE_DIR="$MODEL" "$VENV/bin/python" -c "from supertonic import TTS; TTS(model='supertonic-3', auto_download=True)"
ready || { echo "Installation finished but the environment check failed" >&2; exit 1; }
print_env
