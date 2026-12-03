// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC

/**
 * The words a block shows, as one string whose offsets can be turned back into places in the DOM. An annotation names its place by a
 * quote (see `findQuote` in core); this is how that quote is found on the page and how a selection on the page becomes one.
 *
 * A block's own text is the text in its element without the text of blocks nested in it (a section's title is the section's; its
 * paragraphs are theirs) and without controls (buttons, charts' SVG, anything marked `data-se-annotation-ignore`). Whitespace is
 * collapsed exactly as core's `normalizeQuoteText` does, and a line break or a new paragraph, list item or table cell counts as one
 * space, which is what core's `blockText` puts there, so a quote crossing them matches on both sides.
 */
export type TextIndex = {
  blockId: string;
  element: HTMLElement;
  /** Normalized text. */
  text: string;
  /** For each character of `text`, the text node and offset it came from. */
  at: readonly { node: Text; offset: number }[];
  /** The text nodes of the block, in order. */
  nodes: readonly Text[];
};

const SEPARATING = new Set(['P', 'LI', 'TD', 'TH', 'TR', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'FIGCAPTION', 'SUMMARY', 'DT', 'DD', 'SECTION', 'BR', 'UL', 'OL', 'TABLE', 'ARTICLE', 'HEADER', 'FOOTER']);
const SKIPPED = new Set(['BUTTON', 'SCRIPT', 'STYLE', 'SVG', 'CANVAS', 'TEXTAREA', 'SELECT', 'NOSCRIPT']);
const isSpace = (char: string): boolean => char === ' ' || char === '\n' || char === '\t' || char === '\r' || char === '\f' || char === ' ' || char === '\v';

/** The element of the block `node` belongs to, or null outside any block. */
export const blockOf = (node: Node | null): HTMLElement | null => {
  const element = node instanceof Element ? node : node?.parentElement ?? null;
  return element?.closest<HTMLElement>('[data-block-id]') ?? null;
};

export function buildTextIndex(block: HTMLElement): TextIndex {
  const doc = block.ownerDocument, own = block;
  // NodeFilter is not a global in every host (server DOMs), so the constants are written out.
  const walker = doc.createTreeWalker(block, 1 | 4, {
    acceptNode(node: Node): number {
      if (node.nodeType === 3) return 1;
      const element = node as Element;
      if (element !== own && (element.hasAttribute('data-block-id') || SKIPPED.has(element.tagName.toUpperCase()) || element.hasAttribute('data-se-annotation-ignore') || element.getAttribute('aria-hidden') === 'true')) return 2;
      return 3;
    },
  });
  let text = '';
  const at: { node: Text; offset: number }[] = [], nodes: Text[] = [];
  let pendingBreak = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === 1) { if (SEPARATING.has((node as Element).tagName.toUpperCase())) pendingBreak = true; continue; }
    const data = (node as Text).data;
    if (!data) continue;
    nodes.push(node as Text);
    for (let offset = 0; offset < data.length; offset++) {
      const char = data[offset]!, space = isSpace(char);
      // A run of whitespace, or the start of a new paragraph, cell or list item, is one space; none at the very start.
      if ((space || pendingBreak) && text.length && text[text.length - 1] !== ' ') { text += ' '; at.push({ node: node as Text, offset }); }
      if (space) { pendingBreak = false; continue; }
      pendingBreak = false;
      text += char; at.push({ node: node as Text, offset });
    }
  }
  return { blockId: block.dataset.blockId ?? '', element: block, text, at, nodes };
}

/** The DOM range for `[start, end)` of an index, or null when it is empty or out of bounds. */
export function rangeOf(index: TextIndex, start: number, end: number): Range | null {
  if (!(start >= 0 && end > start && end <= index.text.length)) return null;
  const from = index.at[start], last = index.at[end - 1];
  if (!from || !last) return null;
  const range = index.element.ownerDocument.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(last.node, last.offset + 1);
  return range;
}

/**
 * Where a point of the DOM falls in the index: the number of characters of the index that come before it, so for a range start it is
 * the offset of its first character and for a range end the exclusive end.
 */
export function offsetOf(index: TextIndex, node: Node, offset: number): number {
  const probe = index.element.ownerDocument.createRange();
  try { probe.setStart(node, offset); probe.collapse(true); } catch { return index.text.length; }
  for (let i = 0; i < index.at.length; i++) {
    const entry = index.at[i]!;
    if (probe.comparePoint(entry.node, entry.offset) >= 0) return i;
  }
  return index.text.length;
}
