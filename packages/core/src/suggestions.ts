// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { normalizeQuoteText } from './annotations.js';
import { orderedBlocks } from './query.js';
import { copySidecar } from './sidecar-copy.js';
import { runsOf, textParts } from './text.js';
import type { Block, InlineRun, ResearchDocument } from './types.js';

/**
 * Suggested changes to words in a document, shown the way a tracked change is: the words to go are struck through and the words
 * that would replace them follow, highlighted. This file is the pure part: given the document and the suggestions it returns a
 * view-only copy of the document with that markup, and where each change is. Nothing is applied and the document is not modified;
 * accepting is the host's (an `updateBlock` or `replaceText` transaction), and `attachSuggestions` in the UI package puts a ✓ and a
 * ✗ next to each change.
 */
export type SuggestionInput = {
  id: string;
  /** The words to change, as the document has them. White space does not have to match (a line break the author did not write is fine). */
  quote: string;
  /** What they become. Empty deletes the quote. */
  replacement: string;
  /** The block the words were read in. Preferred when the words are in more than one block. */
  blockId?: string;
};

/**
 * `shown` the change is in the preview. Anything else is not, and says why:
 * `unchanged` the replacement is the quote; `not-found` the words are nowhere in the document (it may have been edited since);
 * `ambiguous` they are in more than one place and the block does not say which; `overlap` another suggestion changes the same words;
 * `unsupported` they are in a block that cannot carry marked words (a heading, a list item, a table cell).
 */
export type SuggestionStatus = 'shown' | 'unchanged' | 'not-found' | 'ambiguous' | 'overlap' | 'unsupported';
export type SuggestionPlacement = {
  id: string;
  status: SuggestionStatus;
  blockId?: string;
  /** The words struck through (only what really changes: words the quote and the replacement share at the start and the end stay as they are). Empty for a pure insertion. */
  deleted?: string;
  /** The words added. Empty for a pure deletion. */
  inserted?: string;
  /** Where they are in the normalized text of that block in `document` (`normalizeQuoteText(blockText(block))`), the same text the UI finds quotes in. */
  deletedAt?: { start: number; end: number };
  insertedAt?: { start: number; end: number };
};
export type SuggestionPreview = {
  /** A copy of the document with the shown changes marked: struck words (`strike`) and added words (`highlight: 'green'`). For viewing only; never save it. */
  document: ResearchDocument;
  /** One entry per suggestion, in the order given. */
  placements: SuggestionPlacement[];
};

export const SUGGESTION_LIMITS = { quote: 4000, suggestions: 500 } as const;

const compact = (text: string): { text: string; at: number[] } => {
  let out = ''; const at: number[] = [];
  for (let i = 0; i < text.length; i++) { if (/\s/u.test(text[i]!)) continue; out += text[i]; at.push(i); }
  return { text: out, at };
};
/** Every place `needle` (white space ignored) is in `text`, as raw ranges. Linear: no pattern is built from the quote. */
function findAll(text: string, needle: string): { start: number; end: number }[] {
  const want = compact(needle).text;
  if (!want) return [];
  const have = compact(text), hits: { start: number; end: number }[] = [];
  for (let at = have.text.indexOf(want); at !== -1 && hits.length < 50; at = have.text.indexOf(want, at + 1)) hits.push({ start: have.at[at]!, end: have.at[at + want.length - 1]! + 1 });
  return hits;
}

const WORD = /[A-Za-z0-9]/;
/** The words that really change: the start and the end the quote and the replacement share stay out, and a Latin word is never cut in two. */
function trim(found: string, replacement: string): { head: number; tailFound: number; tailReplacement: number } {
  const a = Array.from(found), b = Array.from(replacement);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  while (head > 0 && WORD.test(a[head - 1]!) && (WORD.test(a[head] ?? '') || WORD.test(b[head] ?? ''))) head--;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  while (tail > 0 && WORD.test(a[a.length - tail]!) && (WORD.test(a[a.length - tail - 1] ?? '') || WORD.test(b[b.length - tail - 1] ?? ''))) tail--;
  return { head: a.slice(0, head).join('').length, tailFound: a.slice(a.length - tail).join('').length, tailReplacement: b.slice(b.length - tail).join('').length };
}

type Edit = { index: number; blockId: string; start: number; end: number; insert: string; deleted: string };

/**
 * The runs with `edits` marked, in order and not overlapping: the words in `[start, end)` struck, `insert` added after them (at `start`
 * when nothing is struck), highlighted. Formatting is kept: an added word takes the look of the run the change ends in, without its link.
 */
function mark(runs: readonly InlineRun[], edits: readonly Edit[]): InlineRun[] {
  const out: InlineRun[] = [], done = new Set<Edit>();
  const points = new Set<number>(edits.flatMap(edit => [edit.start, edit.end]));
  const added = (edit: Edit, like: InlineRun | undefined): void => {
    const look: InlineRun = { ...(like ?? { text: '' }), text: edit.insert, highlight: 'green' };
    delete look.href; delete look.citationId; delete look.strike; delete look.underline;
    out.push(look);
  };
  const flush = (at: number, like: InlineRun | undefined): void => { for (const edit of edits) if (!done.has(edit) && edit.end === at && edit.insert) { done.add(edit); added(edit, like); } };
  flush(0, runs.find(run => run.text !== ''));
  let offset = 0;
  for (const run of runs) {
    if (run.text === '') { out.push({ ...run }); continue; }
    const stop = offset + run.text.length, cuts = [...points].filter(point => point > offset && point < stop).sort((a, b) => a - b), ends = [...cuts, stop];
    let from = offset;
    ends.forEach((to, position) => {
      const struck = edits.some(edit => edit.end > edit.start && edit.start <= from && to <= edit.end);
      const { citationId, ...rest } = run;
      const piece: InlineRun = { ...rest, text: run.text.slice(from - offset, to - offset), ...(struck ? { strike: true } : {}), ...(citationId !== undefined && position === ends.length - 1 ? { citationId } : {}) };
      out.push(piece);
      flush(to, run);
      from = to;
    });
    offset = stop;
  }
  return out;
}

/** What comes before the runs in `blockText` (a callout's title). */
function runsPart(block: Block): string {
  return block.content.type === 'callout' && block.content.title !== undefined ? `${textParts(block.content)[0]}\n` : '';
}

/**
 * The document with `suggestions` shown as tracked changes, and where each one is. Pure and DOM-free; the document is not modified.
 * A suggestion is shown only when its words are found in exactly one place of the blocks that can carry marked words (paragraphs,
 * quotes, callouts) and no other suggestion changes the same words; the others come back with the reason (`status`), never guessed.
 */
export function previewSuggestions(document: ResearchDocument, suggestions: readonly SuggestionInput[]): SuggestionPreview {
  const blocks = orderedBlocks(document), byId = new Map(blocks.map(block => [block.id, block]));
  const placements: SuggestionPlacement[] = suggestions.map(input => ({ id: input.id, status: 'not-found' as SuggestionStatus }));
  const edits: Edit[] = [];
  const textOf = (block: Block): string | null => { const runs = runsOf(block.content); return runs ? runs.map(run => run.text).join('') : null; };

  suggestions.slice(0, SUGGESTION_LIMITS.suggestions).forEach((input, index) => {
    const placement = placements[index]!;
    if (!input.quote.trim() || input.quote.length > SUGGESTION_LIMITS.quote) return;
    const hits: { block: Block; start: number; end: number }[] = [];
    let unsupported = false;
    const look = (block: Block): void => {
      const text = textOf(block);
      if (text === null) { if (textParts(block.content).some(part => findAll(part, input.quote).length > 0)) unsupported = true; return; }
      for (const hit of findAll(text, input.quote)) hits.push({ block, ...hit });
    };
    const hint = input.blockId ? byId.get(input.blockId) : undefined;
    if (hint) look(hint);
    if (hits.length === 0) for (const block of blocks) if (block !== hint) look(block);
    if (hits.length === 0) { placement.status = unsupported ? 'unsupported' : 'not-found'; return; }
    if (hits.length > 1) { placement.status = 'ambiguous'; return; }
    const { block, start, end } = hits[0]!, found = textOf(block)!.slice(start, end);
    if (found === input.replacement) { placement.status = 'unchanged'; return; }
    const cut = trim(found, input.replacement);
    edits.push({
      index, blockId: block.id, start: start + cut.head, end: end - cut.tailFound,
      insert: input.replacement.slice(cut.head, input.replacement.length - cut.tailReplacement), deleted: found.slice(cut.head, found.length - cut.tailFound),
    });
    placement.blockId = block.id;
  });

  // Two suggestions on the same words cannot both be marked: the one given first is kept.
  const clash = (a: Edit, b: Edit): boolean => a.blockId === b.blockId && ((a.start < b.end && b.start < a.end) || (a.start === a.end && b.start === b.end && a.start === b.start));
  const kept: Edit[] = [];
  for (const edit of edits) { if (kept.some(other => clash(edit, other))) placements[edit.index]!.status = 'overlap'; else kept.push(edit); }

  const next = copySidecar(document), nextById = new Map(next.blocks.map(block => [block.id, block]));
  for (const blockId of new Set(kept.map(edit => edit.blockId))) {
    const block = nextById.get(blockId)!, mine = kept.filter(edit => edit.blockId === blockId).sort((a, b) => a.start - b.start || a.end - b.end), runs = runsOf(block.content)!;
    const marked = mark(runs, mine);
    (block.content as { runs: InlineRun[] }).runs = marked;
    const before = runsPart(block), text = marked.map(run => run.text).join('');
    const at = (raw: number): number => normalizeQuoteText(before + text.slice(0, raw)).length;
    let shift = 0;
    for (const edit of mine) {
      const placement = placements[edit.index]!, from = edit.start + shift, to = edit.end + shift;
      placement.status = 'shown'; placement.deleted = edit.deleted; placement.inserted = edit.insert;
      if (edit.end > edit.start) placement.deletedAt = { start: at(from), end: at(to) };
      if (edit.insert) placement.insertedAt = { start: at(to), end: at(to + edit.insert.length) };
      shift += edit.insert.length;
    }
  }
  return { document: next, placements };
}
