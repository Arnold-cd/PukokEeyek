# Pukok Eeyek (`U+E000–U+E050`)

A 100% self-contained **PUA Unicode standard**, **syllable transliterator**, **NLP vocabulary & phoneme toolkit**, **CFF-based OCR engine**, and **React + Rust/WASM web workbench** built exclusively from `PukokEeyek.otf` — with zero outside open-source font dependencies and zero reliance on `U+ABC0` / `U+AAE0`.

---

## Why Private Use Area (`U+E000–U+E050`)?

`PukokEeyek.otf` (`15,424` bytes, `97` glyphs, `81` printable characters) originally maps authentic Pukok Eeyek glyphs onto ASCII keys (`k`, `s`, `l`, `a`, etc.), causing collisions with English/Roman text in NLP tokenizers, browsers, and ML models.

This project preserves the exact authentic `CFF ` glyph outlines from `PukokEeyek.otf` and compiles a spec-compliant OpenType font (`PukokUnicode.otf`) mapping all `81` printable glyphs deterministically to **`U+E000–U+E050`**.

---

## Authentic Pukok Logic (`spec/PUKOK_USAGE_GUIDE.md`)

1. **Consonant + Vowel (Abjad/Abugida):** Base consonants (`18` *Eepee Eeyek Laiyek*) carry an inherent short *a*; *Cheitap-Cheinap* signs (`J, I, Y, F, C, o, O, H`) attach after the consonant.
2. **Pre-posed `inap` (`i` / `EnP`):** Short `i` is placed **before** its consonant (`ik` = *ki*, `izlYL` = *Thilel*).
3. **Word-Start Vowels:** Independent initial vowels use carriers `a` (*Ating_aa*), `e` (*Ee*), or `u` (*Oon*).
4. **Lolsum Codas (`10`):** Syllable-final `k, l, m, p, n, t, ng, u, i, a` switch to uppercase *Lolsum* keys (`K, L, M, P, N, T, Q, U, E, A`), e.g. *Wakoklon* → `wJkoKloN`.
5. **Lom Letters (`9`):** Voiced/aspirated consonants (`g, jh, r, b, j, d, gh, dh, bh/v`) use `g, S, r, b, j, d, G, D, v`.

---

## Repository Structure

```text
pukok-unicode/
├── assets/fonts/
│   ├── PukokEeyek.otf              # Original authentic source font (ASCII-mapped)
│   └── PukokUnicode.otf            # Compiled PUA Unicode font (U+E000–U+E050)
├── spec/
│   ├── pukok_mapping.json          # Canonical 81-glyph spec (key, GID, width, PUA, Pukok name)
│   ├── pukok_lexicon.json          # 54 verified Roman <-> QWERTY <-> PUA word pairs
│   ├── pukok_vocab.txt             # 6,131-token human-readable TSV (id, qwerty, phoneme, PUA)
│   ├── pukok_vocab_ml.txt          # 6,131-token pure PUA vocab (1 token/line for ML/CTC)
│   └── PUKOK_USAGE_GUIDE.{md,txt,docx}
├── python/                         # Pure-stdlib Python toolkit (zero external deps)
│   ├── src/pukok/
│   │   ├── otf_inspector.py        # SFNT / cmap / hmtx parser
│   │   ├── otf_unicode_compiler.py # Rewrites cmap (format 4) -> PukokUnicode.otf
│   │   ├── transliterator.py       # QWERTY <-> PUA converter
│   │   ├── phonemes.py             # Longest-match PUA -> phoneme (with pre-posed inap)
│   │   ├── tokenizer.py            # 86-token NLP/ML character tokenizer
│   │   ├── vocab_generator.py      # Generates pukok_vocab.txt & pukok_vocab_ml.txt
│   │   └── ocr.py                  # Self-contained CFF Type 2 CharString rasterizer + OCR
│   └── tests/test_pukok.py         # End-to-end unit tests
├── rust/                           # Zero-dependency Rust core (rlib + cdylib for WASM)
│   ├── Cargo.toml
│   └── src/lib.rs
├── packages/
│   ├── ts/                         # TypeScript lookup SDK
│   └── js/                         # Plain ESM Node/browser helper
├── web/                            # React + TypeScript + Vite + Tailwind CSS v4 UI
│   ├── src/
│   │   ├── App.tsx                 # Translate (live), Guide & Vocab, Light/Dark/System, mobile UI
│   │   ├── components/GuideAndVocab.tsx
│   │   └── lib/                    # Syllable engine + optional WASM loader
│   └── server.py                   # Optional Python HTTP server + POST /api/ocr
├── flutter/                        # Cross-platform Flutter starter wired to PukokUnicode.otf
└── scripts/
    ├── setup.sh                    # Regenerates spec + compiles PukokUnicode.otf + runs Rust tests
    └── build_wasm.sh               # Compiles rust/ -> web/public/wasm/pukok_core.wasm
```

---

## Quick Start

### 1. Web Workbench (React + TypeScript + Tailwind CSS)
```bash
cd web
npm install
npm run dev
```
- **Translate**: Live `English / Roman ⇄ Pukok Eeyek` conversion, `81`-glyph keyboard drawer, and toggleable Unicode/UTF-8/NLP Token Inspector.
- **Usage Guide & Vocabulary**: Click the **Book** icon in the top-right header to browse `PUKOK_USAGE_GUIDE.md` (with live `PukokUnicode.otf` glyph previews) and search all `6,131` tokens in `pukok_vocab.txt`.
- **Theme**: Supports **Light** (Light-Blue + Cream), **Dark**, and **System** modes.

### 2. Python Toolkit & Tests (Zero External Dependencies)
```bash
python3 python/src/pukok/otf_unicode_compiler.py
python3 python/src/pukok/vocab_generator.py
python3 -m unittest discover -s python/tests -v
```

### 3. Rust Core & WebAssembly
```bash
cargo test --manifest-path rust/Cargo.toml
# Optional WASM build (requires: rustup target add wasm32-unknown-unknown)
./scripts/build_wasm.sh
```

### 4. Optional Python OCR Server
```bash
python3 web/server.py
```
