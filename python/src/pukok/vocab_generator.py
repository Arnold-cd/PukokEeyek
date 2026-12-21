"""Generate Pukok Eeyek vocabularies solely from `pukok_mapping.json` and `pukok_lexicon.json`.

Emits:
- `pukok_vocab.txt` (human-readable TSV: id, qwerty, phoneme, codepoints, pukok_pua)
- `pukok_vocab_ml.txt` (pure 1-token-per-line PUA Unicode for SentencePiece / ONNX / CTC)
"""

from __future__ import annotations

import json
from pathlib import Path

try:
    from .phonemes import PukokPhonemeConverter
except ImportError:  # Allow direct script execution
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from pukok.phonemes import PukokPhonemeConverter

ONSETS = list("kslmpncxqztwhyuefagSrbjdGDv")
CHEITAP_POST = ["", "J", "I", "Y", "F", "C", "o", "O", "H"]
CODAS = ["", "K", "L", "M", "P", "N", "T", "Q", "U", "E", "A"]


def generate_pukok_vocab(
    mapping_path: Path,
    lexicon_path: Path,
    out_vocab_path: Path,
    out_ml_vocab_path: Path | None = None,
) -> list[str]:
    """Build deterministic Pukok vocabulary in both human-readable and pure-PUA ML formats."""
    mapping = json.loads(mapping_path.read_text(encoding="utf-8"))
    lexicon = json.loads(lexicon_path.read_text(encoding="utf-8"))
    phoneme_conv = PukokPhonemeConverter(mapping_path)

    key_to_pua: dict[str, str] = {}
    for item in mapping["mappings"]:
        cp = int(item["pua_codepoint"].replace("U+", ""), 16)
        key_to_pua[item["key"]] = chr(cp)

    def to_pua(qw: str) -> str:
        return "".join(key_to_pua.get(ch, ch) for ch in qw)

    ml_tokens: list[str] = []
    readable_lines: list[str] = ["id\tqwerty\tphoneme\tpua_codepoints\tpukok_pua"]
    seen: set[str] = set()

    def add_entry(qw_label: str, pua_tok: str, phoneme_override: str | None = None) -> None:
        if not pua_tok or pua_tok in seen:
            return
        idx = len(ml_tokens)
        seen.add(pua_tok)
        ml_tokens.append(pua_tok)
        if phoneme_override is not None:
            ph = phoneme_override
            cps = "SPECIAL"
        else:
            ph = phoneme_conv.to_phonemes(pua_tok.lstrip("▁"))
            cps = ",".join(f"U+{ord(c):04X}" for c in pua_tok if c != "▁")
        readable_lines.append(f"{idx}\t{qw_label}\t{ph}\t{cps}\t{pua_tok}")

    # 1. Special tokens
    for sp in ("<unk>", "<pad>", "<bos>", "<eos>", "▁"):
        add_entry(sp, sp, phoneme_override=sp)

    # 2. All 81 base PUA glyphs + word-initial forms
    for item in mapping["mappings"]:
        k = item["key"]
        ch = key_to_pua[k]
        add_entry(k, ch)
        add_entry(f"▁{k}", f"▁{ch}")

    # 3. Verified lexicon words
    for entry in lexicon["entries"]:
        qw = entry["qwerty"]
        pua_word = entry["pukok_pua"]
        add_entry(qw, pua_word, phoneme_override=entry["roman"])
        add_entry(f"▁{qw}", f"▁{pua_word}", phoneme_override=entry["roman"])

    # 4. Combinatorial Pukok CV / CVC syllables (respecting pre-posed inap 'i')
    for onset in ONSETS:
        for vowel in CHEITAP_POST:
            for coda in CODAS:
                qw = f"{onset}{vowel}{coda}"
                syl = to_pua(qw)
                add_entry(qw, syl)
                add_entry(f"▁{qw}", f"▁{syl}")
        for coda in CODAS:
            qw = f"i{onset}{coda}"
            syl = to_pua(qw)
            add_entry(qw, syl)
            add_entry(f"▁{qw}", f"▁{syl}")

    out_vocab_path.parent.mkdir(parents=True, exist_ok=True)
    out_vocab_path.write_text("\n".join(readable_lines) + "\n", encoding="utf-8")

    ml_path = out_ml_vocab_path or out_vocab_path.with_name("pukok_vocab_ml.txt")
    ml_path.write_text("\n".join(ml_tokens) + "\n", encoding="utf-8")
    return ml_tokens


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[3]
    tokens = generate_pukok_vocab(
        root / "spec" / "pukok_mapping.json",
        root / "spec" / "pukok_lexicon.json",
        root / "spec" / "pukok_vocab.txt",
        root / "spec" / "pukok_vocab_ml.txt",
    )
    print(f"Generated {len(tokens)} tokens -> spec/pukok_vocab.txt (readable) & spec/pukok_vocab_ml.txt (ML)")
