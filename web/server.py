"""Local development server for the Pukok Unicode Workbench + /api/ocr."""

from __future__ import annotations

import json
import sys
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python" / "src"))

from pukok import PukokOCR

OCR_ENGINE = PukokOCR(
    ROOT / "assets" / "fonts" / "PukokEeyek.otf",
    ROOT / "spec" / "pukok_mapping.json",
)


class PukokHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if self.path == "/":
            self.path = "/web/index.html"
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/ocr":
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length).decode("utf-8"))
        result = OCR_ENGINE.recognize_bitmap(
            int(payload["width"]),
            int(payload["height"]),
            [float(v) for v in payload["gray"]],
        )
        body = json.dumps(
            {
                "pukok_unicode": result.pukok_unicode,
                "qwerty_text": result.qwerty_text,
                "tokens": [
                    {
                        "key": t.key,
                        "pua_codepoint": t.pua_codepoint,
                        "confidence": t.confidence,
                        "bbox": list(t.bbox),
                    }
                    for t in result.tokens
                ],
            },
            ensure_ascii=False,
        ).encode("utf-8")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    port = 8765
    server = ThreadingHTTPServer(("127.0.0.1", port), PukokHandler)
    print(f"Pukok Unicode Workbench running at http://127.0.0.1:{port}/")
    server.serve_forever()
