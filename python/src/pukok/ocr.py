"""Self-contained Pukok Eeyek OCR engine (zero external dependencies).

Builds normalized 24x24 glyph templates directly from the CFF Type 2
CharString outlines inside `PukokEeyek.otf`, segments foreground glyphs
from PNG or PGM images, and recognizes Pukok PUA Unicode + QWERTY text.
"""

from __future__ import annotations

import json
import math
import struct
import zlib
from dataclasses import dataclass
from pathlib import Path

TEMPLATE_SIZE = 24


@dataclass(frozen=True)
class OCRToken:
    key: str
    pua_codepoint: str
    confidence: float
    bbox: tuple[int, int, int, int]  # (x0, y0, x1, y1)


@dataclass(frozen=True)
class OCRResult:
    pukok_unicode: str
    qwerty_text: str
    tokens: list[OCRToken]


def _read_cff_index(buf: bytes, pos: int) -> tuple[list[bytes], int]:
    count = struct.unpack(">H", buf[pos : pos + 2])[0]
    if count == 0:
        return [], pos + 2
    osize = buf[pos + 2]
    p = pos + 3
    offsets = [int.from_bytes(buf[p + i * osize : p + (i + 1) * osize], "big") for i in range(count + 1)]
    ds = p + (count + 1) * osize - 1
    return [buf[ds + offsets[i] : ds + offsets[i + 1]] for i in range(count)], ds + offsets[-1]


def _extract_charstrings(otf_path: Path) -> list[bytes]:
    data = otf_path.read_bytes()
    _, num_tables = struct.unpack(">4sH", data[:6])
    cff_off = cff_len = 0
    for i in range(num_tables):
        off = 12 + i * 16
        tag = data[off : off + 4].decode("ascii")
        if tag == "CFF ":
            cff_off, cff_len = struct.unpack(">II", data[off + 8 : off + 16])
            break
    cff = data[cff_off : cff_off + cff_len]
    _, p = _read_cff_index(cff, cff[2])
    top_dicts, p = _read_cff_index(cff, p)
    _, p = _read_cff_index(cff, p)
    _, p = _read_cff_index(cff, p)

    td = top_dicts[0]
    i = 0
    stack: list[float] = []
    cs_off = 0
    while i < len(td):
        b = td[i]
        if b <= 21:
            op = (12, td[i + 1]) if b == 12 else b
            i += 2 if b == 12 else 1
            if op == 17:
                cs_off = int(stack[0])
            stack.clear()
        elif b == 28:
            stack.append(float(struct.unpack(">h", td[i + 1 : i + 3])[0]))
            i += 3
        elif b == 29:
            stack.append(float(struct.unpack(">i", td[i + 1 : i + 5])[0]))
            i += 5
        elif 32 <= b <= 246:
            stack.append(float(b - 139))
            i += 1
        elif 247 <= b <= 250:
            stack.append(float((b - 247) * 256 + td[i + 1] + 108))
            i += 2
        elif 251 <= b <= 254:
            stack.append(float(-(b - 251) * 256 - td[i + 1] - 108))
            i += 2
        elif b == 30:
            i += 1
            while True:
                nb = td[i]
                i += 1
                if (nb & 0xF) == 0xF or (nb >> 4) == 0xF:
                    break
            stack.append(0.0)
        else:
            i += 1

    charstrings, _ = _read_cff_index(cff, cs_off)
    return charstrings


def _flatten_cubic(
    p0: tuple[float, float],
    p1: tuple[float, float],
    p2: tuple[float, float],
    p3: tuple[float, float],
    steps: int = 8,
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for s in range(1, steps + 1):
        t = s / steps
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def _parse_charstring_contours(cs: bytes) -> list[list[tuple[float, float]]]:
    """Parse CFF Type 2 CharString into closed polyline contours."""
    contours: list[list[tuple[float, float]]] = []
    cur: list[tuple[float, float]] = []
    stack: list[float] = []
    x = y = 0.0
    stem_count = 0
    have_width = False
    i = 0

    def check_width(expected_even: bool) -> None:
        nonlocal have_width
        if not have_width:
            if (len(stack) % 2 == 1) if expected_even else (len(stack) % 2 == 0):
                stack.pop(0)
            have_width = True

    def add_curve(dx1: float, dy1: float, dx2: float, dy2: float, dx3: float, dy3: float) -> None:
        nonlocal x, y
        p0 = (x, y)
        p1 = (x + dx1, y + dy1)
        p2 = (p1[0] + dx2, p1[1] + dy2)
        p3 = (p2[0] + dx3, p2[1] + dy3)
        cur.extend(_flatten_cubic(p0, p1, p2, p3))
        x, y = p3

    while i < len(cs):
        b = cs[i]
        if b == 28:
            stack.append(float(struct.unpack(">h", cs[i + 1 : i + 3])[0]))
            i += 3
        elif b == 255:
            val = struct.unpack(">i", cs[i + 1 : i + 5])[0] / 65536.0
            stack.append(val)
            i += 5
        elif 32 <= b <= 246:
            stack.append(float(b - 139))
            i += 1
        elif 247 <= b <= 250:
            stack.append(float((b - 247) * 256 + cs[i + 1] + 108))
            i += 2
        elif 251 <= b <= 254:
            stack.append(float(-(b - 251) * 256 - cs[i + 1] - 108))
            i += 2
        elif b in (1, 3, 18, 23):  # hstem, vstem, hstemhm, vstemhm
            check_width(True)
            stem_count += len(stack) // 2
            stack.clear()
            i += 1
        elif b in (19, 20):  # hintmask, cntrmask
            if stack:
                check_width(True)
                stem_count += len(stack) // 2
                stack.clear()
            mask_bytes = (stem_count + 7) // 8
            i += 1 + mask_bytes
        elif b == 21:  # rmoveto
            check_width(True)
            if cur:
                contours.append(cur)
            x += stack[-2]
            y += stack[-1]
            cur = [(x, y)]
            stack.clear()
            i += 1
        elif b == 4:  # vmoveto
            check_width(False)
            if cur:
                contours.append(cur)
            y += stack[-1]
            cur = [(x, y)]
            stack.clear()
            i += 1
        elif b == 22:  # hmoveto
            check_width(False)
            if cur:
                contours.append(cur)
            x += stack[-1]
            cur = [(x, y)]
            stack.clear()
            i += 1
        elif b == 5:  # rlineto
            for j in range(0, len(stack), 2):
                x += stack[j]
                y += stack[j + 1]
                cur.append((x, y))
            stack.clear()
            i += 1
        elif b in (6, 7):  # hlineto, vlineto
            horiz = b == 6
            for val in stack:
                if horiz:
                    x += val
                else:
                    y += val
                cur.append((x, y))
                horiz = not horiz
            stack.clear()
            i += 1
        elif b == 8:  # rrcurveto
            for j in range(0, len(stack), 6):
                add_curve(*stack[j : j + 6])
            stack.clear()
            i += 1
        elif b == 24:  # rcurveline
            n_curve = len(stack) - 2
            for j in range(0, n_curve, 6):
                add_curve(*stack[j : j + 6])
            x += stack[-2]
            y += stack[-1]
            cur.append((x, y))
            stack.clear()
            i += 1
        elif b == 25:  # rlinecurve
            n_line = len(stack) - 6
            for j in range(0, n_line, 2):
                x += stack[j]
                y += stack[j + 1]
                cur.append((x, y))
            add_curve(*stack[n_line:])
            stack.clear()
            i += 1
        elif b == 26:  # vvcurveto
            idx = 0
            dx1 = 0.0
            if len(stack) % 4 == 1:
                dx1 = stack[0]
                idx = 1
            while idx + 3 < len(stack):
                add_curve(dx1, stack[idx], stack[idx + 1], stack[idx + 2], 0.0, stack[idx + 3])
                dx1 = 0.0
                idx += 4
            stack.clear()
            i += 1
        elif b == 27:  # hhcurveto
            idx = 0
            dy1 = 0.0
            if len(stack) % 4 == 1:
                dy1 = stack[0]
                idx = 1
            while idx + 3 < len(stack):
                add_curve(stack[idx], dy1, stack[idx + 1], stack[idx + 2], stack[idx + 3], 0.0)
                dy1 = 0.0
                idx += 4
            stack.clear()
            i += 1
        elif b == 14:  # endchar
            if cur:
                contours.append(cur)
            break
        elif b == 12:
            stack.clear()
            i += 2
        else:
            stack.clear()
            i += 1

    return contours


def _rasterize_contours(contours: list[list[tuple[float, float]]], size: int = TEMPLATE_SIZE) -> tuple[list[float], float]:
    """Scanline-fill CFF contours into a normalized size x size vector and aspect ratio."""
    all_pts = [pt for c in contours for pt in c]
    if not all_pts:
        return [0.0] * (size * size), 1.0

    xs = [p[0] for p in all_pts]
    ys = [p[1] for p in all_pts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    w = max(max_x - min_x, 1.0)
    h = max(max_y - min_y, 1.0)
    aspect = w / h

    # Map font coordinates (Y-up) into image coordinates (Y-down, 0..size-1) with 1px margin
    pad = 1.0
    span = size - 2.0 * pad
    scale = span / max(w, h)
    ox = pad + (span - w * scale) * 0.5
    oy = pad + (span - h * scale) * 0.5

    mapped: list[list[tuple[float, float]]] = []
    for c in contours:
        poly = [(ox + (px - min_x) * scale, oy + (max_y - py) * scale) for px, py in c]
        if len(poly) >= 3:
            mapped.append(poly)

    grid = [0.0] * (size * size)
    for row in range(size):
        sy = row + 0.5
        intersections: list[float] = []
        for poly in mapped:
            n = len(poly)
            for idx in range(n):
                x0, y0 = poly[idx]
                x1, y1 = poly[(idx + 1) % n]
                if (y0 <= sy < y1) or (y1 <= sy < y0):
                    ix = x0 + (sy - y0) * (x1 - x0) / (y1 - y0)
                    intersections.append(ix)
        intersections.sort()
        for k in range(0, len(intersections) - 1, 2):
            c0 = max(0, int(math.floor(intersections[k])))
            c1 = min(size - 1, int(math.floor(intersections[k + 1])))
            for col in range(c0, c1 + 1):
                grid[row * size + col] = 1.0

    return grid, aspect


def _read_image(path: Path) -> tuple[int, int, list[float]]:
    """Load PGM (P2/P5) or standard 8-bit PNG into grayscale [0.0=black .. 1.0=white]."""
    raw = path.read_bytes()
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return _decode_png_gray(raw)
    if raw[:2] == b"P5":
        parts = raw.split(None, 3)
        w, h, maxv = int(parts[1]), int(parts[2]), int(parts[3].split(b"\n", 1)[0])
        header_end = raw.index(b"\n", raw.index(parts[3])) + 1
        pixels = [b / maxv for b in raw[header_end : header_end + w * h]]
        return w, h, pixels
    if raw[:2] == b"P2":
        tokens = raw.decode("ascii").split()
        w, h, maxv = int(tokens[1]), int(tokens[2]), int(tokens[3])
        pixels = [int(t) / maxv for t in tokens[4 : 4 + w * h]]
        return w, h, pixels
    raise ValueError(f"Unsupported image format (use PNG or PGM): {path}")


def _decode_png_gray(raw: bytes) -> tuple[int, int, list[float]]:
    pos = 8
    w = h = bit_depth = color_type = 0
    idat = bytearray()
    while pos < len(raw):
        length, ctype = struct.unpack(">I4s", raw[pos : pos + 8])
        chunk = raw[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            w, h, bit_depth, color_type, _c, _f, _i = struct.unpack(">IIBBBBB", chunk)
            if bit_depth != 8:
                raise ValueError("Only 8-bit PNGs are supported")
        elif ctype == b"IDAT":
            idat += chunk
        elif ctype == b"IEND":
            break

    bpp = {0: 1, 2: 3, 4: 2, 6: 4}[color_type]
    stride = w * bpp
    decompressed = zlib.decompress(bytes(idat))
    recon = bytearray(h * stride)

    for y in range(h):
        ftype = decompressed[y * (stride + 1)]
        row_in = decompressed[y * (stride + 1) + 1 : (y + 1) * (stride + 1)]
        row_off = y * stride
        prev_off = (y - 1) * stride
        for x in range(stride):
            a = recon[row_off + x - bpp] if x >= bpp else 0
            b = recon[prev_off + x] if y > 0 else 0
            c = recon[prev_off + x - bpp] if (y > 0 and x >= bpp) else 0
            val = row_in[x]
            if ftype == 1:
                val = (val + a) & 0xFF
            elif ftype == 2:
                val = (val + b) & 0xFF
            elif ftype == 3:
                val = (val + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                val = (val + pr) & 0xFF
            recon[row_off + x] = val

    gray: list[float] = []
    for y in range(h):
        for x in range(w):
            idx = (y * w + x) * bpp
            if color_type in (0, 4):
                gray.append(recon[idx] / 255.0)
            else:
                r, g, b_ch = recon[idx], recon[idx + 1], recon[idx + 2]
                gray.append((0.299 * r + 0.587 * g + 0.114 * b_ch) / 255.0)
    return w, h, gray


def _cosine_sim(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return dot / (na * nb)


class PukokOCR:
    """Zero-dependency Pukok Eeyek OCR using templates extracted from PukokEeyek.otf."""

    def __init__(self, otf_path: Path, spec_path: Path) -> None:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
        charstrings = _extract_charstrings(otf_path)

        self.templates: list[tuple[str, str, list[float], float]] = []
        for item in spec["mappings"]:
            gid = int(item["glyph_id"])
            contours = _parse_charstring_contours(charstrings[gid])
            vec, aspect = _rasterize_contours(contours, TEMPLATE_SIZE)
            if any(vec):
                self.templates.append((item["key"], item["pua_codepoint"], vec, aspect))

    def recognize_bitmap(self, width: int, height: int, gray: list[float]) -> OCRResult:
        """Segment ink components and match each against PukokEeyek.otf templates."""
        binary = [1 if v < 0.5 else 0 for v in gray]

        # Connected components via BFS
        visited = bytearray(width * height)
        boxes: list[tuple[int, int, int, int]] = []
        for y in range(height):
            for x in range(width):
                idx = y * width + x
                if binary[idx] == 1 and not visited[idx]:
                    stack = [(x, y)]
                    visited[idx] = 1
                    min_x = max_x = x
                    min_y = max_y = y
                    count = 0
                    while stack:
                        cx, cy = stack.pop()
                        count += 1
                        min_x = min(min_x, cx)
                        max_x = max(max_x, cx)
                        min_y = min(min_y, cy)
                        max_y = max(max_y, cy)
                        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                            if 0 <= nx < width and 0 <= ny < height:
                                nidx = ny * width + nx
                                if binary[nidx] == 1 and not visited[nidx]:
                                    visited[nidx] = 1
                                    stack.append((nx, ny))
                    if count >= 4:
                        boxes.append((min_x, min_y, max_x, max_y))

        # Merge disconnected strokes belonging to the same glyph (e.g. dots/diacritics/split strokes)
        boxes = self._merge_glyph_components(boxes)

        # Sort top-to-bottom (row-grouped), then left-to-right
        boxes.sort(key=lambda b: (b[1] // max(8, TEMPLATE_SIZE // 2), b[0]))

        tokens: list[OCRToken] = []
        for x0, y0, x1, y1 in boxes:
            vec, aspect = self._normalize_patch(binary, width, x0, y0, x1, y1)
            best_key, best_pua, best_score = "?", "U+003F", -1.0
            for key, pua, tvec, taspect in self.templates:
                sim = _cosine_sim(vec, tvec)
                aspect_penalty = abs(math.log((aspect + 1e-3) / (taspect + 1e-3))) * 0.1
                score = sim - aspect_penalty
                if score > best_score:
                    best_score = score
                    best_key = key
                    best_pua = pua
            tokens.append(OCRToken(key=best_key, pua_codepoint=best_pua, confidence=round(best_score, 4), bbox=(x0, y0, x1, y1)))

        qwerty = "".join(t.key for t in tokens)
        pukok = "".join(chr(int(t.pua_codepoint[2:], 16)) for t in tokens)
        return OCRResult(pukok_unicode=pukok, qwerty_text=qwerty, tokens=tokens)

    @staticmethod
    def _merge_glyph_components(boxes: list[tuple[int, int, int, int]]) -> list[tuple[int, int, int, int]]:
        """Merge horizontally overlapping components on the same line into single glyph boxes."""
        if not boxes:
            return []
        merged = list(boxes)
        changed = True
        while changed:
            changed = False
            next_boxes: list[tuple[int, int, int, int]] = []
            used = [False] * len(merged)
            for i in range(len(merged)):
                if used[i]:
                    continue
                ax0, ay0, ax1, ay1 = merged[i]
                used[i] = True
                for j in range(i + 1, len(merged)):
                    if used[j]:
                        continue
                    bx0, by0, bx1, by1 = merged[j]
                    horiz_overlap = min(ax1, bx1) >= max(ax0, bx0) - 1
                    vert_close = max(ay0, by0) - min(ay1, by1) <= max(ay1 - ay0, by1 - by0, TEMPLATE_SIZE)
                    if horiz_overlap and vert_close:
                        ax0, ay0 = min(ax0, bx0), min(ay0, by0)
                        ax1, ay1 = max(ax1, bx1), max(ay1, by1)
                        used[j] = True
                        changed = True
                next_boxes.append((ax0, ay0, ax1, ay1))
            merged = next_boxes
        return merged

    def recognize_file(self, image_path: Path) -> OCRResult:
        w, h, gray = _read_image(image_path)
        return self.recognize_bitmap(w, h, gray)

    @staticmethod
    def _normalize_patch(binary: list[int], width: int, x0: int, y0: int, x1: int, y1: int) -> tuple[list[float], float]:
        pw = max(1, x1 - x0 + 1)
        ph = max(1, y1 - y0 + 1)
        aspect = pw / ph
        pad = 1.0
        span = TEMPLATE_SIZE - 2.0 * pad
        scale = span / max(pw, ph)
        ox = pad + (span - pw * scale) * 0.5
        oy = pad + (span - ph * scale) * 0.5

        out = [0.0] * (TEMPLATE_SIZE * TEMPLATE_SIZE)
        for ty in range(TEMPLATE_SIZE):
            for tx in range(TEMPLATE_SIZE):
                sx = int(round((tx - ox) / scale)) + x0
                sy = int(round((ty - oy) / scale)) + y0
                if x0 <= sx <= x1 and y0 <= sy <= y1:
                    out[ty * TEMPLATE_SIZE + tx] = float(binary[sy * width + sx])
        return out, aspect
