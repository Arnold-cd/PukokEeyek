#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WASM_OUT="$ROOT_DIR/web/public/wasm"

mkdir -p "$WASM_OUT"
cargo build --manifest-path "$ROOT_DIR/rust/Cargo.toml" --target wasm32-unknown-unknown --release
cp "$ROOT_DIR/rust/target/wasm32-unknown-unknown/release/pukok_core.wasm" "$WASM_OUT/pukok_core.wasm"
echo "Built $WASM_OUT/pukok_core.wasm"
