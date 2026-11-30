# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright 2026 SUPER SOLUTION LABS INC
"""The runner answers a ``Transfer-Encoding: chunked`` request: ``wsgiref`` hands the raw socket to the application, so
before this test a chunked body was waited for until the client gave up."""

from __future__ import annotations

import io
import json
import socket
import threading
import unittest
from pathlib import Path
from wsgiref.simple_server import make_server

from super_editor.editor import Editor
from super_editor.server.__main__ import _dechunk, _Quiet, _Threaded
from super_editor.server.actions import current_iso
from super_editor.server.http import Options
from super_editor.server.service import EditorService
from super_editor.server.wsgi import create_wsgi_app


def _document() -> dict:
    fixture = Path(__file__).resolve().parents[3] / "examples" / "fixtures" / "research-report.v1.json"
    return json.loads(fixture.read_text(encoding="utf-8"))


def _post(port: int, body: bytes) -> tuple[int, dict]:
    with socket.create_connection(("127.0.0.1", port), timeout=5) as sock:
        parts = [body[i : i + 7] for i in range(0, len(body), 7)]
        chunks = b"".join(b"%x\r\n" % len(part) + part + b"\r\n" for part in parts)
        sock.sendall(
            b"POST /transactions HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n"
            + b"Transfer-Encoding: chunked\r\n\r\n"
            + chunks
            + b"0\r\n\r\n"
        )
        data = b""
        while True:
            part = sock.recv(65536)
            if not part:
                break
            data += part
    head, _, payload = data.partition(b"\r\n\r\n")
    return int(head.split(b" ", 2)[1]), json.loads(payload)


class ChunkedBodyTest(unittest.TestCase):
    def setUp(self) -> None:
        service = EditorService(Editor(_document(), now=current_iso))
        self.server = make_server("127.0.0.1", 0, create_wsgi_app(service, Options()), _Threaded, _Quiet)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_address[1]

    def tearDown(self) -> None:
        self.server.shutdown()
        self.server.server_close()

    def test_a_chunked_body_is_read_not_waited_for(self) -> None:
        status, body = _post(self.port, b"{nope")
        self.assertEqual(status, 400)
        self.assertEqual(body["issues"][0]["message"], "The request body is not valid JSON.")
        status, body = _post(self.port, b"{}")
        self.assertEqual(status, 400)
        self.assertEqual(body["issues"][0]["path"], "transaction.id")

    def test_an_oversized_chunked_body_is_a_413(self) -> None:
        status, body = _post(self.port, b'{"a":"' + b"x" * 1_100_000 + b'"}')
        self.assertEqual(status, 413)
        self.assertIn("exceeds", body["issues"][0]["message"])


class DechunkTest(unittest.TestCase):
    def test_reads_extensions_trailers_and_stops_at_the_cap(self) -> None:
        raw = b"3;ext=1\r\nabc\r\n2\r\nde\r\n0\r\nX-Trailer: 1\r\n\r\nNEXT"
        stream = io.BytesIO(raw)
        self.assertEqual(_dechunk(stream, 100), b"abcde")
        self.assertEqual(stream.read(), b"NEXT")
        self.assertEqual(_dechunk(io.BytesIO(raw), 3), b"abcd")

    def test_a_malformed_size_ends_the_body_where_it_is(self) -> None:
        self.assertEqual(_dechunk(io.BytesIO(b"3\r\nabc\r\nzz\r\nnope"), 100), b"abc")


if __name__ == "__main__":
    unittest.main()
