// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { ANNOTATION_LIMITS, findQuote, normalizeQuoteText, type AnnotationPartInput, type LocatedPart } from '@supersolutions/super-editor-core';
import { blockOf, buildTextIndex, offsetOf, rangeOf, type TextIndex } from './text-index.js';

/** One refresh of the page: the blocks by id and their text indexes, built once and shared by every annotation. */
export type PageMap = { blocks: Map<string, HTMLElement>; index(id: string): TextIndex | null };
export function mapPage(root: ParentNode): PageMap {
  const blocks = new Map<string, HTMLElement>(), indexes = new Map<string, TextIndex | null>();
  for (const element of root.querySelectorAll<HTMLElement>('[data-block-id]')) if (element.dataset.blockId && !blocks.has(element.dataset.blockId)) blocks.set(element.dataset.blockId, element);
  return { blocks, index(id) { if (!indexes.has(id)) { const element = blocks.get(id); indexes.set(id, element ? buildTextIndex(element) : null); } return indexes.get(id) ?? null; } };
}

/** Where a located part is on the page: the words' range when the page shows them, and the block's element in any case. */
export function placeOnPage(page: PageMap, located: LocatedPart): { range: Range | null; element: HTMLElement | null } {
  const element = located.blockId ? page.blocks.get(located.blockId) ?? null : null;
  if (!element || !located.part.quote || located.state === 'edited') return { range: null, element };
  const index = page.index(located.blockId!);
  if (!index) return { range: null, element };
  // Found by the same function core uses, in text built the same way, so both sides agree; a block whose page text differs
  // from its document text (a renderer that adds words) simply has no highlight and keeps its pin.
  const found = findQuote(index.text, located.part.quote, located.part.prefix, located.part.suffix);
  return { range: found ? rangeOf(index, found.start, found.end) : null, element };
}

export type PartsResult = { ok: true; parts: AnnotationPartInput[]; text: string } | { ok: false; reason: 'empty' | 'too-many' };

/**
 * The annotation places a selection on the page stands for. A selection inside one block is that block with the selected words as the
 * quote. One that runs across blocks is a part for each block it touches: the words selected in the first and the last, the whole block
 * for the ones in between. A selection that is longer than a quote may be is the whole block instead of a cut-off quote.
 */
export function partsFromRange(root: ParentNode, range: Range, limit: number = ANNOTATION_LIMITS.parts): PartsResult {
  const touched: { id: string; text: string }[] = [];
  for (const element of root.querySelectorAll<HTMLElement>('[data-block-id]')) {
    if (!range.intersectsNode(element)) continue;
    const index = buildTextIndex(element);
    if (!index.text) continue;
    let from = offsetOf(index, range.startContainer, range.startOffset), to = offsetOf(index, range.endContainer, range.endOffset);
    while (from < to && index.text[from] === ' ') from++;
    while (to > from && index.text[to - 1] === ' ') to--;
    if (from >= to) continue;
    touched.push({ id: index.blockId, text: index.text.slice(from, to) });
  }
  if (touched.length === 0) return { ok: false, reason: 'empty' };
  if (touched.length > limit) return { ok: false, reason: 'too-many' };
  const parts = touched.map((entry, at): AnnotationPartInput => {
    const middle = at > 0 && at < touched.length - 1;
    const quote = normalizeQuoteText(entry.text).trim();
    return middle || !quote || quote.length > ANNOTATION_LIMITS.quote ? { blockId: entry.id } : { blockId: entry.id, quote };
  });
  return { ok: true, parts, text: touched.map(entry => normalizeQuoteText(entry.text).trim()).join(' … ') };
}

type CaretHost = Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
const wordLike = (char: string | undefined): boolean => char !== undefined && /[\p{L}\p{N}_]/u.test(char);
type Segmenter = { segment(text: string): Iterable<{ segment: string; index: number; isWordLike?: boolean }> };

/** The word under a point (or the whole block, when the point is not on text): what a click in comment mode comments on. */
export function placeAt(root: ParentNode, document: Document, x: number, y: number, target: EventTarget | null, locale?: string): { parts: AnnotationPartInput[]; text: string } | null {
  const host = document as CaretHost;
  const caret = host.caretPositionFromPoint?.(x, y) ?? (() => { const range = host.caretRangeFromPoint?.(x, y); return range ? { offsetNode: range.startContainer, offset: range.startOffset } : null; })();
  const element = blockOf(caret?.offsetNode ?? (target instanceof Node ? target : null));
  if (!element || !(root as Node).contains(element)) return null;
  const id = element.dataset.blockId;
  if (!id) return null;
  if (caret && caret.offsetNode.nodeType === 3) {
    const index = buildTextIndex(element);
    if (index.nodes.includes(caret.offsetNode as Text)) {
      let at = Math.min(offsetOf(index, caret.offsetNode, caret.offset), Math.max(0, index.text.length - 1));
      if (index.text[at] === ' ' && at > 0) at--;
      let from = at, to = at + 1;
      const Segmenter = (globalThis.Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: 'word' }) => Segmenter }).Segmenter;
      if (Segmenter && wordLike(index.text[at])) {
        for (const part of new Segmenter(locale, { granularity: 'word' }).segment(index.text)) {
          if (at >= part.index && at < part.index + part.segment.length) { from = part.index; to = part.index + part.segment.length; break; }
        }
      } else if (wordLike(index.text[at])) {
        while (from > 0 && wordLike(index.text[from - 1])) from--;
        while (to < index.text.length && wordLike(index.text[to])) to++;
      }
      const quote = index.text.slice(from, to).trim();
      if (quote && wordLike(quote[0] ?? quote[quote.length - 1])) return { parts: [{ blockId: id, quote }], text: quote };
    }
  }
  return { parts: [{ blockId: id }], text: (buildTextIndex(element).text.trim().slice(0, 80)) };
}
