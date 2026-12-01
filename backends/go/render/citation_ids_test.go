// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
package render

import "testing"

// A [^id] that is not a citation of the document stays text; a known one stays a marker.
func TestFromMarkdownOnlyKnownCitations(t *testing.T) {
	blocks, err := FromMarkdown("Hi[^1] and [^ok].", FromMarkdownOptions{IDPrefix: "q", OnlyCitations: true, CitationIDs: []string{"ok"}})
	if err != nil {
		t.Fatal(err)
	}
	runs, _ := blocks[0]["content"].(record)["runs"].([]any)
	var texts, markers int
	for _, r := range runs {
		m := r.(record)
		if _, ok := m["citationId"]; ok {
			markers++
		} else if s, _ := m["text"].(string); s != "" {
			texts++
		}
	}
	if markers != 1 || texts == 0 {
		t.Fatalf("want 1 marker and text runs, got %d markers, %d text runs: %v", markers, texts, runs)
	}
}
