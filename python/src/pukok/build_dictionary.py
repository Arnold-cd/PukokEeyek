"""Compile `spec/dictionary_source.tsv` and `spec/parallel_sentences.tsv`
into `spec/pukok_lexicon.json`, `spec/pukok_sentences.json`, and vocab files.

Usage:
    python3 python/src/pukok/build_dictionary.py
"""

from __future__ import annotations

import csv
import json
import shutil
from pathlib import Path

try:
    from .vocab_generator import generate_pukok_vocab
except ImportError:  # Allow direct script execution
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from pukok.vocab_generator import generate_pukok_vocab


def build_dictionary(root: Path) -> tuple[int, int]:
    spec_dir = root / "spec"
    mapping_path = spec_dir / "pukok_mapping.json"
    tsv_path = spec_dir / "dictionary_source.tsv"
    sent_tsv_path = spec_dir / "parallel_sentences.tsv"
    lexicon_path = spec_dir / "pukok_lexicon.json"
    sentences_path = spec_dir / "pukok_sentences.json"

    mapping = json.loads(mapping_path.read_text(encoding="utf-8"))
    key_to_pua = {
        m["key"]: chr(int(m["pua_codepoint"].replace("U+", ""), 16))
        for m in mapping["mappings"]
    }

    def to_pua(qw: str) -> str:
        return "".join(key_to_pua.get(ch, ch) for ch in qw)

    # 1. Word dictionary
    entries: list[dict[str, object]] = []
    with tsv_path.open("r", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            roman = (row.get("roman") or "").strip()
            qwerty = (row.get("qwerty") or "").strip()
            if not roman or not qwerty:
                continue
            english_list = [
                e.strip() for e in (row.get("english") or "").split(",") if e.strip()
            ]
            pua = to_pua(qwerty)
            entries.append(
                {
                    "english": english_list,
                    "roman": roman,
                    "qwerty": qwerty,
                    "pukok_pua": pua,
                    "codepoints": [f"U+{ord(c):04X}" for c in pua],
                    "pos": (row.get("pos") or "").strip(),
                    "meaning": (row.get("meaning") or "").strip(),
                }
            )

    lexicon = {
        "version": "1.1",
        "source": "spec/dictionary_source.tsv + PukokEeyek.otf",
        "entries": entries,
    }
    lexicon_path.write_text(
        json.dumps(lexicon, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    # 2. Parallel sentences
    sentences: list[dict[str, object]] = []
    if sent_tsv_path.exists():
        with sent_tsv_path.open("r", encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                eng = (row.get("english") or "").strip()
                roman = (row.get("roman") or "").strip()
                qwerty = (row.get("qwerty") or "").strip()
                if not eng or not qwerty:
                    continue
                pua = to_pua(qwerty)
                sentences.append(
                    {
                        "english": eng,
                        "roman": roman,
                        "qwerty": qwerty,
                        "pukok_pua": pua,
                        "codepoints": [f"U+{ord(c):04X}" for c in pua],
                        "notes": (row.get("notes") or "").strip(),
                    }
                )

    sentences_path.write_text(
        json.dumps(
            {
                "version": "1.0",
                "source": "spec/parallel_sentences.tsv + PukokEeyek.otf",
                "entries": sentences,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )

    # 3. Regenerate vocab & sync to web
    vocab_path = spec_dir / "pukok_vocab.txt"
    ml_vocab_path = spec_dir / "pukok_vocab_ml.txt"
    generate_pukok_vocab(mapping_path, lexicon_path, vocab_path, ml_vocab_path)

    web_vocab = root / "web" / "public" / "spec" / "pukok_vocab.txt"
    if web_vocab.parent.exists():
        shutil.copyfile(vocab_path, web_vocab)

    return len(entries), len(sentences)


if __name__ == "__main__":
    project_root = Path(__file__).resolve().parents[3]
    n_words, n_sents = build_dictionary(project_root)
    print(f"Built {n_words} dictionary entries & {n_sents} parallel sentences")
