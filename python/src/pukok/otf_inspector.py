"""Pure-stdlib OpenType (.otf) inspector for PukokEeyek.otf.

Extracts SFNT tables, cmap codepoints, and horizontal advance widths (hmtx)
without any third-party libraries.
"""

from __future__ import annotations

import json
import struct
from dataclasses import asdict, dataclass
from pathlib import Path

PUA_START = 0xE000


@dataclass(frozen=True)
class GlyphMapping:
    ascii_code: int
    key: str
    glyph_id: int
    advance_width: int
    pua_codepoint: str
    is_combining_mark: bool


@dataclass(frozen=True)
class OtfFontInfo:
    sfnt_version: str
    num_tables: int
    tables: list[str]
    num_glyphs: int
    num_h_metrics: int
    mappings: list[GlyphMapping]


def _read_tables(data: bytes) -> tuple[str, dict[str, tuple[int, int]]]:
    sfnt_version, num_tables = struct.unpack(">4sH", data[:6])
    tables: dict[str, tuple[int, int]] = {}
    for i in range(num_tables):
        off = 12 + i * 16
        tag, _checksum, offset, length = struct.unpack(">4sIII", data[off : off + 16])
        tables[tag.decode("ascii")] = (offset, length)
    return sfnt_version.decode("ascii", errors="replace"), tables


def _parse_cmap_format4(data: bytes, offset: int) -> dict[int, int]:
    """Parse OpenType cmap format 4 subtable into {char_code: glyph_id}."""
    seg_count_x2 = struct.unpack(">H", data[offset + 6 : offset + 8])[0]
    seg_count = seg_count_x2 // 2
    end_codes_off = offset + 14
    start_codes_off = end_codes_off + seg_count_x2 + 2
    id_delta_off = start_codes_off + seg_count_x2
    id_range_off = id_delta_off + seg_count_x2

    mapping: dict[int, int] = {}
    for i in range(seg_count):
        end_c = struct.unpack(">H", data[end_codes_off + i * 2 : end_codes_off + i * 2 + 2])[0]
        start_c = struct.unpack(">H", data[start_codes_off + i * 2 : start_codes_off + i * 2 + 2])[0]
        delta = struct.unpack(">h", data[id_delta_off + i * 2 : id_delta_off + i * 2 + 2])[0]
        range_off = struct.unpack(">H", data[id_range_off + i * 2 : id_range_off + i * 2 + 2])[0]

        if start_c == 0xFFFF and end_c == 0xFFFF:
            continue
        for code in range(start_c, end_c + 1):
            if range_off == 0:
                gid = (code + delta) & 0xFFFF
            else:
                addr = id_range_off + i * 2 + range_off + (code - start_c) * 2
                gid = struct.unpack(">H", data[addr : addr + 2])[0]
                if gid != 0:
                    gid = (gid + delta) & 0xFFFF
            if gid != 0:
                mapping[code] = gid
    return mapping


def inspect_otf(otf_path: Path) -> OtfFontInfo:
    """Inspect PukokEeyek.otf and assign deterministic PUA codepoints."""
    data = otf_path.read_bytes()
    sfnt_version, tables = _read_tables(data)

    maxp_off, _ = tables["maxp"]
    num_glyphs = struct.unpack(">H", data[maxp_off + 4 : maxp_off + 6])[0]

    hhea_off, _ = tables["hhea"]
    num_h_metrics = struct.unpack(">H", data[hhea_off + 34 : hhea_off + 36])[0]

    hmtx_off, _ = tables["hmtx"]
    widths: list[int] = []
    for gid in range(num_glyphs):
        idx = min(gid, num_h_metrics - 1)
        aw = struct.unpack(">H", data[hmtx_off + idx * 4 : hmtx_off + idx * 4 + 2])[0]
        widths.append(aw)

    cmap_off, _ = tables["cmap"]
    num_subtables = struct.unpack(">H", data[cmap_off + 2 : cmap_off + 4])[0]
    unicode_map: dict[int, int] = {}
    for i in range(num_subtables):
        sub_off = cmap_off + 4 + i * 8
        plat, enc, rel_off = struct.unpack(">HHI", data[sub_off : sub_off + 8])
        fmt = struct.unpack(">H", data[cmap_off + rel_off : cmap_off + rel_off + 2])[0]
        if (plat, enc, fmt) in {(3, 1, 4), (0, 3, 4)}:
            unicode_map = _parse_cmap_format4(data, cmap_off + rel_off)
            break

    mappings: list[GlyphMapping] = []
    pua_idx = 0
    for code in sorted(unicode_map):
        if code < 0x21 or code > 0x7E:
            continue
        gid = unicode_map[code]
        aw = widths[gid]
        mappings.append(
            GlyphMapping(
                ascii_code=code,
                key=chr(code),
                glyph_id=gid,
                advance_width=aw,
                pua_codepoint=f"U+{PUA_START + pua_idx:04X}",
                is_combining_mark=(aw == 0),
            )
        )
        pua_idx += 1

    return OtfFontInfo(
        sfnt_version=sfnt_version,
        num_tables=len(tables),
        tables=sorted(tables),
        num_glyphs=num_glyphs,
        num_h_metrics=num_h_metrics,
        mappings=mappings,
    )


def export_mapping_json(otf_path: Path, out_path: Path) -> OtfFontInfo:
    info = inspect_otf(otf_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(asdict(info), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return info


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[3]
    otf = root / "assets" / "fonts" / "PukokEeyek.otf"
    spec = root / "spec" / "pukok_mapping.json"
    info = export_mapping_json(otf, spec)
    print(f"Exported {len(info.mappings)} printable glyphs -> {spec}")
