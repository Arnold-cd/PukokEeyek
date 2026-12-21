"""End-to-end unit tests for Pukok Unicode, transliteration, tokenizer, and OCR."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "python" / "src"))

from pukok import (
    PukokOCR,
    PukokPhonemeConverter,
    PukokTokenizer,
    PukokTransliterator,
    generate_pukok_vocab,
    inspect_otf,
)
from pukok.ocr import TEMPLATE_SIZE

OTF_PATH = ROOT / "assets" / "fonts" / "PukokEeyek.otf"
PUA_OTF_PATH = ROOT / "assets" / "fonts" / "PukokUnicode.otf"
SPEC_PATH = ROOT / "spec" / "pukok_mapping.json"
LEXICON_PATH = ROOT / "spec" / "pukok_lexicon.json"
VOCAB_PATH = ROOT / "spec" / "pukok_vocab.txt"


class PukokPipelineTests(unittest.TestCase):
    def test_otf_inspector_counts(self) -> None:
        info = inspect_otf(OTF_PATH)
        self.assertEqual(info.num_glyphs, 97)
        self.assertEqual(len(info.mappings), 81)
        self.assertEqual(info.mappings[0].pua_codepoint, "U+E000")
        self.assertEqual(info.mappings[-1].pua_codepoint, "U+E050")

    def test_transliterator_roundtrip(self) -> None:
        tr = PukokTransliterator(SPEC_PATH)
        sample = "kslmpn"
        pua = tr.to_pukok_unicode(sample)
        self.assertEqual(len(pua), len(sample))
        self.assertNotEqual(pua, sample)
        self.assertEqual(tr.to_qwerty(pua), sample)
        self.assertEqual(tr.key_category("k"), "consonant_main")

    def test_tokenizer_roundtrip(self) -> None:
        tr = PukokTransliterator(SPEC_PATH)
        tok = PukokTokenizer(SPEC_PATH)
        self.assertEqual(tok.vocab_size, 86)
        pua = tr.to_pukok_unicode("ksl mpn")
        ids = tok.encode(pua)
        self.assertEqual(ids[0], 1)  # <BOS>
        self.assertEqual(ids[-1], 2)  # <EOS>
        self.assertEqual(tok.decode(ids), pua)

    def test_ocr_from_cff_templates(self) -> None:
        ocr = PukokOCR(OTF_PATH, SPEC_PATH)
        self.assertGreater(len(ocr.templates), 70)

        # Render 3 distinct Pukok glyphs ('k', 's', 'l') side-by-side onto a white canvas
        targets = ["k", "s", "l"]
        by_key = {k: (pua, vec) for k, pua, vec, _ in ocr.templates}
        pad = 6
        w = len(targets) * (TEMPLATE_SIZE + pad) + pad
        h = TEMPLATE_SIZE + 2 * pad
        gray = [1.0] * (w * h)

        for idx, key in enumerate(targets):
            _pua, vec = by_key[key]
            ox = pad + idx * (TEMPLATE_SIZE + pad)
            oy = pad
            for ty in range(TEMPLATE_SIZE):
                for tx in range(TEMPLATE_SIZE):
                    if vec[ty * TEMPLATE_SIZE + tx] > 0.5:
                        gray[(oy + ty) * w + (ox + tx)] = 0.0

        result = ocr.recognize_bitmap(w, h, gray)
        self.assertEqual(result.qwerty_text, "ksl")
        self.assertEqual(result.pukok_unicode, PukokTransliterator(SPEC_PATH).to_pukok_unicode("ksl"))

    def test_phoneme_converter_with_inap(self) -> None:
        tr = PukokTransliterator(SPEC_PATH)
        ph = PukokPhonemeConverter(SPEC_PATH)
        self.assertEqual(ph.to_phonemes(tr.to_pukok_unicode("izlYL")), "thilel")
        self.assertEqual(ph.to_phonemes(tr.to_pukok_unicode("wJkoKloN")), "wakoklon")
        self.assertEqual(ph.to_phonemes(tr.to_pukok_unicode("sJlJE")), "salai")

    def test_vocab_generation_pure_pukok(self) -> None:
        tokens = generate_pukok_vocab(SPEC_PATH, LEXICON_PATH, VOCAB_PATH)
        self.assertGreater(len(tokens), 5000)
        self.assertEqual(tokens[0], "<unk>")
        # Ensure zero Bengali/Assamese characters leaked in
        self.assertFalse(any("\u0980" <= ch <= "\u09FF" for tok in tokens for ch in tok))


if __name__ == "__main__":
    unittest.main()
