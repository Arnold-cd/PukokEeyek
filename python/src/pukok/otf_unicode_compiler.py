"""Pure-stdlib OpenType (.otf) PUA Unicode compiler.

Reads `PukokEeyek.otf` and `spec/pukok_mapping.json` and emits `PukokUnicode.otf`
with a spec-compliant `cmap` (format 4) mapping `U+E000..` directly to the
authentic CFF glyphs from `PukokEeyek.otf`. Zero external dependencies.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path


def _calc_checksum(data: bytes) -> int:
    padded = data + b"\x00" * ((4 - len(data) % 4) % 4)
    total = 0
    for i in range(0, len(padded), 4):
        total = (total + struct.unpack(">I", padded[i : i + 4])[0]) & 0xFFFFFFFF
    return total


def _build_cmap_format4(codepoint_to_gid: dict[int, int]) -> bytes:
    """Build a single-range + sentinel cmap format 4 subtable."""
    sorted_cps = sorted(codepoint_to_gid)
    if not sorted_cps:
        raise ValueError("No codepoints provided for cmap")

    # Group contiguous codepoints into segments
    segments: list[tuple[int, int, list[int]]] = []
    start = sorted_cps[0]
    gids = [codepoint_to_gid[start]]
    prev = start
    for cp in sorted_cps[1:]:
        if cp == prev + 1:
            gids.append(codepoint_to_gid[cp])
            prev = cp
        else:
            segments.append((start, prev, gids))
            start = cp
            gids = [codepoint_to_gid[cp]]
            prev = cp
    segments.append((start, prev, gids))

    seg_count = len(segments) + 1  # +1 for mandatory 0xFFFF sentinel
    seg_count_x2 = seg_count * 2
    search_range = 2 * (1 << (seg_count.bit_length() - 1))
    entry_selector = (search_range // 2).bit_length() - 1
    range_shift = seg_count_x2 - search_range

    end_codes: list[int] = [s[1] for s in segments] + [0xFFFF]
    start_codes: list[int] = [s[0] for s in segments] + [0xFFFF]
    id_deltas: list[int] = [0 for _ in segments] + [1]

    # Build glyphIdArray and idRangeOffsets
    glyph_id_array: list[int] = []
    id_range_offsets: list[int] = []
    for idx, (_s, _e, seg_gids) in enumerate(segments):
        # Distance in bytes from this idRangeOffset slot to start of its gids in glyphIdArray
        remaining_slots = seg_count - idx
        byte_offset = remaining_slots * 2 + len(glyph_id_array) * 2
        id_range_offsets.append(byte_offset)
        glyph_id_array.extend(seg_gids)
    id_range_offsets.append(0)  # sentinel

    body = bytearray()
    body += struct.pack(">HHHH", seg_count_x2, search_range, entry_selector, range_shift)
    for v in end_codes:
        body += struct.pack(">H", v)
    body += struct.pack(">H", 0)  # reservedPad
    for v in start_codes:
        body += struct.pack(">H", v)
    for v in id_deltas:
        body += struct.pack(">h", v)
    for v in id_range_offsets:
        body += struct.pack(">H", v)
    for v in glyph_id_array:
        body += struct.pack(">H", v)

    length = 6 + len(body)
    header = struct.pack(">HHH", 4, length, 0)  # format=4, length, language=0
    return bytes(header + body)


def _build_cmap_table(codepoint_to_gid: dict[int, int]) -> bytes:
    fmt4 = _build_cmap_format4(codepoint_to_gid)
    # 2 encoding records: (0, 3) Unicode BMP and (3, 1) Windows Unicode BMP
    header_size = 4 + 2 * 8
    subtable_offset = header_size
    cmap_header = struct.pack(">HH", 0, 2)
    rec1 = struct.pack(">HHI", 0, 3, subtable_offset)
    rec2 = struct.pack(">HHI", 3, 1, subtable_offset)
    return cmap_header + rec1 + rec2 + fmt4


def compile_pua_otf(source_otf: Path, spec_json: Path, out_otf: Path) -> None:
    """Generate PukokUnicode.otf from PukokEeyek.otf and spec/pukok_mapping.json."""
    raw = source_otf.read_bytes()
    sfnt_version, num_tables = struct.unpack(">4sH", raw[:6])

    tables: dict[str, bytes] = {}
    for i in range(num_tables):
        off = 12 + i * 16
        tag_b, _csum, offset, length = struct.unpack(">4sIII", raw[off : off + 16])
        tables[tag_b.decode("ascii")] = raw[offset : offset + length]

    spec = json.loads(spec_json.read_text(encoding="utf-8"))
    cp_to_gid: dict[int, int] = {}
    for item in spec["mappings"]:
        cp = int(item["pua_codepoint"].replace("U+", ""), 16)
        cp_to_gid[cp] = int(item["glyph_id"])

    tables["cmap"] = _build_cmap_table(cp_to_gid)

    # Zero out head.checkSumAdjustment before assembling
    head = bytearray(tables["head"])
    head[8:12] = b"\x00\x00\x00\x00"
    tables["head"] = bytes(head)

    sorted_tags = sorted(tables)
    n = len(sorted_tags)
    max_pow2 = 1 << (n.bit_length() - 1)
    search_range = max_pow2 * 16
    entry_selector = max_pow2.bit_length() - 1
    range_shift = n * 16 - search_range

    sfnt_header = struct.pack(">4sHHHH", sfnt_version, n, search_range, entry_selector, range_shift)
    dir_size = 12 + n * 16

    table_records = bytearray()
    table_blobs = bytearray()
    current_offset = dir_size

    head_file_offset = 0
    for tag in sorted_tags:
        blob = tables[tag]
        csum = _calc_checksum(blob)
        padded = blob + b"\x00" * ((4 - len(blob) % 4) % 4)
        if tag == "head":
            head_file_offset = current_offset
        table_records += struct.pack(">4sIII", tag.encode("ascii"), csum, current_offset, len(blob))
        table_blobs += padded
        current_offset += len(padded)

    font_bytes = bytearray(sfnt_header + table_records + table_blobs)
    whole_checksum = _calc_checksum(bytes(font_bytes))
    adjustment = (0xB1B0AFBA - whole_checksum) & 0xFFFFFFFF
    font_bytes[head_file_offset + 8 : head_file_offset + 12] = struct.pack(">I", adjustment)

    out_otf.parent.mkdir(parents=True, exist_ok=True)
    out_otf.write_bytes(bytes(font_bytes))


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[3]
    compile_pua_otf(
        root / "assets" / "fonts" / "PukokEeyek.otf",
        root / "spec" / "pukok_mapping.json",
        root / "assets" / "fonts" / "PukokUnicode.otf",
    )
    print("Compiled assets/fonts/PukokUnicode.otf")
