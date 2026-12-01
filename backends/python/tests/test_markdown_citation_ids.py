# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 SUPER SOLUTION LABS INC
import unittest

from super_editor.markdown_import import from_markdown


class CitationIds(unittest.TestCase):
    def test_unknown_footnote_stays_text(self) -> None:
        runs = from_markdown("Hi[^1] and [^ok].", id_prefix="q", citation_markers=["ok"])[0]["content"]["runs"]
        self.assertEqual([r["citationId"] for r in runs if "citationId" in r], ["ok"])
        self.assertIn("Hi[^1] and ", "".join(r["text"] for r in runs))

    def test_empty_list_keeps_every_marker_as_text(self) -> None:
        runs = from_markdown("A[^ok]", id_prefix="q", citation_markers=[])[0]["content"]["runs"]
        self.assertFalse(any("citationId" in r for r in runs))


if __name__ == "__main__":
    unittest.main()
