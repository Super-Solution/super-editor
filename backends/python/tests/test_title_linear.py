# SPDX-License-Identifier: GPL-3.0-or-later
"""`import_markdown` with `setTitle` reads the first line with one regex that backtracks cubically on whitespace
(2,000 spaces took seconds). The one-pass version must answer the same, on every short line and quickly on a long one."""

import itertools
import time

from super_editor.server import actions
from super_editor.server.actions import _TITLE, _leading_title
from super_editor.server.spec import limit
from super_editor.server.actions import _utf16_prefix


def _old(markdown: str) -> str | None:
    from super_editor.inline import js_trim

    first = next((ln for ln in markdown.split("\n") if js_trim(ln) != ""), "")
    for terminator in ("\r", " ", " "):
        first = first.replace(terminator, "\n")
    match = _TITLE.search(first)
    if match is None or not match.group(1):
        return None
    return _utf16_prefix(match.group(1), limit("title"))


def test_same_answers_as_the_regex_on_every_short_line():
    alphabet = [" ", "#", "a", "\t", "\r", " ", " "]
    for length in range(0, 7):
        for chars in itertools.product(alphabet, repeat=length):
            line = "".join(chars)
            assert _leading_title(line) == _old(line), repr(line)


def test_long_runs_of_whitespace_are_fast():
    for line in ["# a" + " " * 200_000 + "b", "#" + " " * 200_000, "# a" + " #" * 100_000, "# a " + " " * 200_000]:
        start = time.time()
        _leading_title(line)
        assert time.time() - start < 0.5
