"""Roman/QWERTY <-> Pukok PUA Unicode transliterator."""

from __future__ import annotations

import json
from pathlib import Path

PUA_BASE = 0xE000

# Categories observed directly from the Pukok-Eeyek Keyboard Layout (QWERTY) PDF
KEY_CATEGORIES: dict[str, str] = {
    **{k: "consonant_main" for k in "kslmpncxqztwhyuefa"},
    **{k: "consonant_lonsum" for k in "gSRbjdGDv"},
    **{k: "cheitap" for k in "KLMPNTQUEA"},
    **{k: "khudam" for k in "JiIoOHYFC"},
    **{k: "numeral" for k in "#1234567890"},
}


class PukokTransliterator:
    """Bidirectional converter between QWERTY keystrokes and Pukok PUA Unicode."""

    def __init__(self, spec_path: Path) -> None:
        data = json.loads(spec_path.read_text(encoding="utf-8"))
        self.key_to_pua: dict[str, str] = {}
        self.pua_to_key: dict[str, str] = {}
        for item in data["mappings"]:
            cp = int(item["pua_codepoint"].replace("U+", ""), 16)
            ch = chr(cp)
            key = item["key"]
            self.key_to_pua[key] = ch
            self.pua_to_key[ch] = key

    def to_pukok_unicode(self, text: str) -> str:
        """Convert QWERTY-encoded Pukok keystrokes to Pukok PUA Unicode."""
        return "".join(self.key_to_pua.get(ch, ch) for ch in text)

    def to_qwerty(self, pukok_text: str) -> str:
        """Convert Pukok PUA Unicode back to QWERTY keystrokes."""
        return "".join(self.pua_to_key.get(ch, ch) for ch in pukok_text)

    @staticmethod
    def key_category(key: str) -> str:
        return KEY_CATEGORIES.get(key, "punctuation_or_symbol")
