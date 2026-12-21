#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> Regenerating spec/pukok_mapping.json from PukokEeyek.otf"
python3 "$ROOT_DIR/python/src/pukok/otf_inspector.py"

echo "==> Compiling assets/fonts/PukokUnicode.otf (PUA U+E000..U+E050)"
python3 "$ROOT_DIR/python/src/pukok/otf_unicode_compiler.py"

echo "==> Running Rust unit tests"
cargo test --manifest-path "$ROOT_DIR/rust/Cargo.toml"

echo "==> Done."
