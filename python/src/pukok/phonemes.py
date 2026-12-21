"""Pukok PUA Unicode -> Phoneme conversion library.

Adapts longest-match phoneme conversion natively for Pukok PUA Unicode
(U+E000..U+E050), including pre-posed `inap` (short 'i' before consonant).
"""

from __future__ import annotations

import json
from pathlib import Path

# Longest-match QWERTY sequence -> phoneme (ordered longest-first at runtime)
QWERTY_TO_PHONEME: dict[str, str] = {
    # Initial vowel carrier clusters
    "aJE": "ai",
    "aY": "ye",
    "aJ": "aa",
    "aC": "ei",
    "aO": "ou",
    "ao": "o",
    "ae": "ai",
    # Vowel + coda clusters
    "JE": "ai",
    "oE": "oi",
    "FE": "ui",
    # Eepee 18
    "k": "k",
    "s": "s",
    "l": "l",
    "m": "m",
    "p": "p",
    "n": "n",
    "c": "ch",
    "t": "t",
    "x": "kh",
    "q": "ng",
    "z": "th",
    "w": "w",
    "y": "y",
    "h": "h",
    "u": "u",
    "e": "e",
    "f": "ph",
    "a": "a",
    # Lom 9
    "g": "g",
    "S": "jh",
    "r": "r",
    "b": "b",
    "j": "j",
    "d": "d",
    "G": "gh",
    "D": "dh",
    "v": "bh",
    # Lolsum 10
    "K": "k",
    "L": "l",
    "M": "m",
    "P": "p",
    "N": "n",
    "T": "t",
    "Q": "ng",
    "U": "u",
    "E": "i",
    "A": "a",
    # Cheitap 9 (post-posed; 'i' handled with pre-posed consonant swap)
    "J": "a",
    "I": "ee",
    "i": "i",
    "Y": "e",
    "F": "u",
    "C": "ei",
    "O": "ou",
    "o": "o",
    "H": "ng",
    # Punctuation & Numerals
    ",": ",",
    ";": ".",
    ".": ".",
    "|": ";",
    "?": "?",
    "!": "!",
    "_": "-",
    "=": "=",
    "0": "0",
    "1": "1",
    "#": "1",
    "2": "2",
    "3": "3",
    "4": "4",
    "5": "5",
    "6": "6",
    "7": "7",
    "8": "8",
    "9": "9",
}

CONSONANT_KEYS = set("kslmpncxqztwhyuefagSrbjdGDv")


class PukokPhonemeConverter:
    """Convert Pukok PUA Unicode text into Roman/phoneme strings."""

    def __init__(self, spec_path: Path) -> None:
        data = json.loads(spec_path.read_text(encoding="utf-8"))
        self.pua_to_key: dict[str, str] = {}
        self.key_to_pua: dict[str, str] = {}
        for item in data["mappings"]:
            cp = int(item["pua_codepoint"].replace("U+", ""), 16)
            ch = chr(cp)
            self.pua_to_key[ch] = item["key"]
            self.key_to_pua[item["key"]] = ch
        self.max_len = max(len(k) for k in QWERTY_TO_PHONEME)

    def to_phonemes(self, pukok_pua_text: str) -> str:
        """Convert Pukok PUA Unicode (or mixed QWERTY) to phonemes, handling pre-posed `inap`."""
        qwerty = "".join(self.pua_to_key.get(ch, ch) for ch in pukok_pua_text)
        out: list[str] = []
        i = 0
        while i < len(qwerty):
            # Handle pre-posed short 'i' (inap) before an onset consonant: ik -> ki, iz -> thi
            if qwerty[i] == "i" and i + 1 < len(qwerty) and qwerty[i + 1] in CONSONANT_KEYS:
                onset_ph = QWERTY_TO_PHONEME.get(qwerty[i + 1], qwerty[i + 1])
                out.append(f"{onset_ph}i")
                i += 2
                continue

            matched = False
            for length in range(min(self.max_len, len(qwerty) - i), 0, -1):
                sub = qwerty[i : i + length]
                if sub in QWERTY_TO_PHONEME:
                    out.append(QWERTY_TO_PHONEME[sub])
                    i += length
                    matched = True
                    break
            if not matched:
                out.append(qwerty[i])
                i += 1
        return "".join(out)
