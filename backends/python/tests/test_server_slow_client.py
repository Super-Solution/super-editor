# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright 2026 SUPER SOLUTION LABS INC
"""A client that stops sending in the middle of a request does not hold a connection (and its thread) for ever."""

from __future__ import annotations

import json
import socket
import threading
import time
import unittest
from pathlib import Path
from wsgiref.simple_server import make_server

from super_editor.editor import Editor
from super_editor.server.__main__ import _Quiet, _Threaded
from super_editor.server.actions import current_iso
from super_editor.server.http import Options
from super_editor.server.service import EditorService
from super_editor.server.wsgi import create_wsgi_app


class SlowClientTest(unittest.TestCase):
    def test_default_is_a_finite_read_timeout(self) -> None:
        self.assertIsNotNone(_Quiet.timeout)
        self.assertLessEqual(_Quiet.timeout, 60)

    def test_half_a_request_is_closed(self) -> None:
        fixture = Path(__file__).resolve().parents[3] / "examples" / "fixtures" / "research-report.v1.json"
        document = json.loads(fixture.read_text(encoding="utf-8"))

        class Quick(_Quiet):
            timeout = 1

        app = create_wsgi_app(EditorService(Editor(document, now=current_iso)), Options())
        server = make_server("127.0.0.1", 0, app, _Threaded, Quick)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            for half in (
                b"GET /document HTTP/1.1\r\nHost: x\r\nX-Slow: a",
                b"POST /transactions HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n{",
            ):
                with socket.create_connection(("127.0.0.1", server.server_port), timeout=10) as sock:
                    sock.sendall(half)
                    started = time.time()
                    sock.settimeout(8)
                    sock.recv(100)  # b"" (closed) or an error reply: either way the server let go
                    self.assertLess(time.time() - started, 6)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
