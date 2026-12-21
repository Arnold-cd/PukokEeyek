"""NLP/ML tokenizer for Pukok PUA Unicode sequences (zero external dependencies)."""

from __future__ import annotations

import json
from pathlib import Path

SPECIAL_TOKENS = {
    "<PAD>": 0,
    "<BOS>": 1,
    "<EOS>": 2,
    "<UNK>": 3,
    " ": 4,
}


class PukokTokenizer:
    """Deterministic character/glyph-level tokenizer for Pukok PUA Unicode."""

    def __init__(self, spec_path: Path) -> None:
        data = json.loads(spec_path.read_text(encoding="utf-8"))
        self.token_to_id: dict[str, int] = dict(SPECIAL_TOKENS)
        self.id_to_token: dict[int, str] = {v: k for k, v in SPECIAL_TOKENS.items()}

        next_id = len(SPECIAL_TOKENS)
        for item in data["mappings"]:
            cp = int(item["pua_codepoint"].replace("U+", ""), 16)
            ch = chr(cp)
            if ch not in self.token_to_id:
                self.token_to_id[ch] = next_id
                self.id_to_token[next_id] = ch
                next_id += 1

    @property
    def vocab_size(self) -> int:
        return len(self.token_to_id)

    def encode(self, text: str, add_special_tokens: bool = True) -> list[int]:
        ids: list[int] = [SPECIAL_TOKENS["<BOS>"]] if add_special_tokens else []
        unk = SPECIAL_TOKENS["<UNK>"]
        for ch in text:
            ids.append(self.token_to_id.get(ch, unk))
        if add_special_tokens:
            ids.append(SPECIAL_TOKENS["<EOS>"])
        return ids

    def decode(self, ids: list[int], skip_special_tokens: bool = True) -> str:
        skip = {0, 1, 2} if skip_special_tokens else set()
        return "".join(self.id_to_token.get(i, "<UNK>") for i in ids if i not in skip)
