// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { diffDocuments } from './diff.js';
import { textParts } from './text.js';
import type { Block, BlockContent, BlockType, InlineRun, ResearchDocument } from './types.js';

/**
 * What changed between two versions of a block, split in two: **substance** (the words, and the data the words stand for: chart
 * values, links, citations, a to-do being checked) and **format** (how it looks: bold, a heading level, a list style, a column's
 * alignment, the block's type). A reviewer reads substance changes closely and glances at format changes.
 */
export type BlockChangeKind = 'none' | 'format' | 'substance' | 'both';
/** One stretch of the block's words: kept, removed from the old block, or new in the new one. */
export type TextChange = { op: 'equal' | 'insert' | 'delete'; text: string };
export type MarkName = 'bold' | 'italic' | 'code' | 'strike' | 'underline' | 'highlight';
export type FormatChange =
  /** The block became another kind of block (a paragraph became a quote). */
  | { type: 'block'; from: BlockType; to: BlockType }
  /** A setting of the block changed (`level`, `ordered`, `style`, `align`, `tone`, `width`, a chart's `kind`, ...). Lists and objects are JSON text. */
  | { type: 'attribute'; name: string; from: string | number | boolean | null; to: string | number | boolean | null }
  /** The same words gained or lost a mark. `from` and `to` are `false` when the mark is off, `true` when it is on, and the colour for `highlight`. */
  | { type: 'mark'; mark: MarkName; text: string; from: string | boolean; to: string | boolean };
export type BlockChange = {
  kind: BlockChangeKind;
  /** The words, compared word by word (a Chinese, Japanese or Korean character counts as a word). Empty when only `format` differs. */
  text: TextChange[];
  /** Names of the non-text content that differs: `links`, `citations`, `citationIds`, `checked`, `shape`, `labels`, `series`, `url`, ... (`content` when the block changed type and the data differs). */
  data: string[];
  format: FormatChange[];
  /** Set when the two texts were too long to compare word by word: `text` then holds the common start and end, and the whole middle as one deletion and one insertion. */
  coarse?: true;
};
/** What a block is compared by: `Block`, or just its content and the citations attached to it. */
export type ChangeSource = { content: BlockContent; citationIds?: readonly string[] };

// ---- tokens ---------------------------------------------------------------------------------------------------------

type Marks = Partial<Record<MarkName, string | true>>;
type Tok = { key: string; text: string; marks: Marks; space: boolean; sep: boolean };
type Step = { op: 'equal' | 'insert' | 'delete'; a?: Tok; b?: Tok };

/** Words, white space, single punctuation marks, and single CJK characters (which have no spaces between words). */
const TOKEN = /\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;
const MARKS: readonly MarkName[] = ['bold', 'italic', 'code', 'strike', 'underline', 'highlight'];
/** Longest table of the word comparison (cells); longer texts are compared coarsely. */
const MAX_CELLS = 4_000_000;
const SEPARATOR: Tok = { key: '\u0001', text: '\n', marks: {}, space: false, sep: true };

const marksOf = (run: InlineRun): Marks => {
  const out: Marks = {};
  if (run.bold) out.bold = true;
  if (run.italic) out.italic = true;
  if (run.code) out.code = true;
  if (run.strike) out.strike = true;
  if (run.underline) out.underline = true;
  if (run.highlight !== undefined) out.highlight = run.highlight;
  return out;
};

/** Tokens of one text field; white space is one token whose key ignores its length (code keeps it exact). */
function tokenize(text: string, runs: readonly InlineRun[] | undefined, exact: boolean): Tok[] {
  const bounds: { end: number; marks: Marks }[] = [];
  let at = 0;
  for (const run of runs ?? []) { at += run.text.length; bounds.push({ end: at, marks: marksOf(run) }); }
  let run = 0;
  const out: Tok[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const part = match[0], start = match.index ?? 0;
    while (run < bounds.length - 1 && bounds[run]!.end <= start) run++;
    const space = /^\s/.test(part);
    out.push({ key: space && !exact ? (part.includes('\n') ? '\n' : part.includes('\t') ? '\t' : ' ') : part, text: part, marks: space ? {} : bounds[run]?.marks ?? {}, space, sep: false });
  }
  if (!exact) { while (out.length && out[0]!.space) out.shift(); while (out.length && out[out.length - 1]!.space) out.pop(); }
  return out;
}

/** The runs behind the field that `textParts` lists at `index`, when that field is made of inline runs. */
function runsAt(content: BlockContent, index: number): readonly InlineRun[] | undefined {
  if (content.type === 'paragraph' || content.type === 'quote') return index === 0 ? content.runs : undefined;
  if (content.type === 'callout') return index === (content.title === undefined ? 0 : 1) ? content.runs : undefined;
  return undefined;
}

function tokens(content: BlockContent): Tok[] {
  const out: Tok[] = [];
  textParts(content).forEach((text, index) => {
    if (index > 0) out.push(SEPARATOR);
    out.push(...tokenize(text, runsAt(content, index), content.type === 'code'));
  });
  return out;
}

// ---- the word comparison ---------------------------------------------------------------------------------------------

/** Steps that turn `a` into `b`, deletions before insertions in each gap. `coarse` when the texts were too long for a word-by-word table. */
function align(a: readonly Tok[], b: readonly Tok[]): { steps: Step[]; coarse: boolean } {
  let start = 0;
  while (start < a.length && start < b.length && a[start]!.key === b[start]!.key) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1]!.key === b[endB - 1]!.key) { endA--; endB--; }
  const n = endA - start, m = endB - start;
  const steps: Step[] = [];
  for (let k = 0; k < start; k++) steps.push({ op: 'equal', a: a[k]!, b: b[k]! });
  let coarse = false;
  if (n * m > MAX_CELLS) {
    coarse = true;
    for (let k = start; k < endA; k++) steps.push({ op: 'delete', a: a[k]! });
    for (let k = start; k < endB; k++) steps.push({ op: 'insert', b: b[k]! });
  } else {
    const width = m + 1, table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) table[i * width + j] = a[start + i]!.key === b[start + j]!.key ? table[(i + 1) * width + j + 1]! + 1 : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
    const gap: Step[] = [];
    const flush = (): void => { steps.push(...gap.filter(step => step.op === 'delete'), ...gap.filter(step => step.op === 'insert')); gap.length = 0; };
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[start + i]!.key === b[start + j]!.key) { flush(); steps.push({ op: 'equal', a: a[start + i]!, b: b[start + j]! }); i++; j++; }
      else if (j >= m || (i < n && table[(i + 1) * width + j]! >= table[i * width + j + 1]!)) { gap.push({ op: 'delete', a: a[start + i]! }); i++; }
      else { gap.push({ op: 'insert', b: b[start + j]! }); j++; }
    }
    flush();
  }
  for (let k = 0; k < a.length - endA; k++) steps.push({ op: 'equal', a: a[endA + k]!, b: b[endB + k]! });
  return { steps, coarse };
}

function textChanges(steps: readonly Step[]): TextChange[] {
  const out: TextChange[] = [];
  for (const step of steps) {
    const text = step.op === 'delete' ? step.a!.text : step.b!.text, last = out[out.length - 1];
    if (last && last.op === step.op) last.text += text; else out.push({ op: step.op, text });
  }
  return out;
}

/** Words that stayed but gained, lost or changed a mark; neighbours with the same change are one entry. */
function markChanges(steps: readonly Step[]): FormatChange[] {
  type Open = { mark: MarkName; from: string | boolean; to: string | boolean; text: string; order: number };
  const open = new Map<string, Open>(), done: Open[] = [];
  let order = 0, gap = '';
  const close = (): void => { done.push(...open.values()); open.clear(); gap = ''; };
  for (const step of steps) {
    if (step.op !== 'equal') { close(); continue; }
    const a = step.a!, b = step.b!;
    if (a.sep || b.sep) { close(); continue; }
    if (a.space) { gap += b.text; continue; }
    const now = new Set<string>();
    for (const mark of MARKS) {
      const from = a.marks[mark] ?? false, to = b.marks[mark] ?? false;
      if (from === to) continue;
      const key = `${mark}\u0000${String(from)}\u0000${String(to)}`;
      now.add(key);
      const entry = open.get(key);
      if (entry) entry.text += gap + b.text; else open.set(key, { mark, from, to, text: b.text, order: order++ });
    }
    for (const [key, entry] of [...open]) if (!now.has(key)) { done.push(entry); open.delete(key); }
    gap = '';
  }
  close();
  return done.sort((x, y) => x.order - y.order).map(({ order: _order, ...change }) => ({ type: 'mark' as const, ...change }));
}

// ---- format settings and data ------------------------------------------------------------------------------------------

type Scalar = string | number | boolean | null;
const scalar = (value: unknown): Scalar => value === undefined || value === null ? null : typeof value === 'object' ? JSON.stringify(value) : value as Scalar;

/** How a block looks, apart from its words: every setting that can change without the meaning changing. */
function settings(content: BlockContent): Record<string, Scalar> {
  switch (content.type) {
    case 'heading': return { level: content.level };
    case 'list': return { ordered: content.ordered, style: scalar(content.style), indent: scalar(content.indent) };
    case 'table': return { align: scalar(content.align), headerColumn: scalar(content.headerColumn) };
    case 'callout': return { tone: content.tone };
    case 'code': return { language: content.language };
    case 'image': return { width: scalar(content.width) };
    case 'embed': return { height: scalar(content.height) };
    case 'toggle': return { open: content.open };
    case 'metrics': return { tones: scalar(content.items.map(item => item.tone ?? null)) };
    case 'chart': { const { kind, stacked, horizontal, yAxis, series } = content.spec; return { kind, stacked: scalar(stacked), horizontal: scalar(horizontal), yAxis: scalar(yAxis), colors: scalar(series.map(entry => entry.color ?? null)) }; }
    default: return {};
  }
}

/** What a block says, apart from its words: the data the words stand for. */
function data(content: BlockContent): Record<string, unknown> {
  switch (content.type) {
    case 'paragraph': case 'quote': case 'callout':
      return { links: content.runs.filter(run => run.href !== undefined).map(run => run.href), citations: content.runs.filter(run => run.citationId !== undefined).map(run => run.citationId) };
    case 'list': return { checked: content.items.map((_, index) => content.checked?.[index] === true) };
    case 'table': return { shape: [content.columns.length, ...content.rows.map(row => row.length)] };
    case 'chart': { const { labels, series, unit, asOf, source, annotations, points, ohlc, matrix } = content.spec; return { labels, series: series.map(entry => [entry.name, entry.values]), unit, asOf, source, annotations, points, ohlc, matrix }; }
    case 'embed': return { provider: content.provider, url: content.url };
    case 'image': return { url: content.url };
    case 'timestamp': return { at: content.at };
    case 'metrics': return { change: content.items.map(item => item.change ?? null) };
    case 'card': return { kind: content.kind, spec: content.spec };
    default: return {};
  }
}

/** Key order and `undefined` do not matter. */
function canon(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canon).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0).map(([k, v]) => `${JSON.stringify(k)}:${canon(v)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
/** Empty lists and lists of `false` say nothing, so a paragraph that became a list is not a change of data. */
const bare = (values: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.every(item => item === false))));

function dataChanges(before: ChangeSource, after: ChangeSource): string[] {
  const out: string[] = [];
  const x = data(before.content), y = data(after.content);
  if (before.content.type !== after.content.type) { if (canon(bare(x)) !== canon(bare(y))) out.push('content'); }
  else for (const name of new Set([...Object.keys(x), ...Object.keys(y)])) if (canon(x[name]) !== canon(y[name])) out.push(name);
  if (canon([...(before.citationIds ?? [])].sort()) !== canon([...(after.citationIds ?? [])].sort())) out.push('citationIds');
  return out;
}

function settingChanges(before: BlockContent, after: BlockContent): FormatChange[] {
  if (before.type !== after.type) return [{ type: 'block', from: before.type, to: after.type }];
  const x = settings(before), y = settings(after);
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(name => (x[name] ?? null) !== (y[name] ?? null)).map(name => ({ type: 'attribute' as const, name, from: x[name] ?? null, to: y[name] ?? null }));
}

// ---- the public functions ----------------------------------------------------------------------------------------------

/** `full`: also the word-by-word text. Without it the words are only compared for equality, which is all `classifyChanges` needs. */
function compare(before: ChangeSource, after: ChangeSource, full: boolean): BlockChange {
  const a = tokens(before.content), b = tokens(after.content);
  const same = a.length === b.length && a.every((token, index) => token.key === b[index]!.key);
  let text: TextChange[] = [], format = settingChanges(before.content, after.content), coarse = false, textDiffers = !same;
  if (same) format = [...format, ...markChanges(a.map((token, index) => ({ op: 'equal' as const, a: token, b: b[index]! })))];
  else if (full) {
    const aligned = align(a, b);
    text = textChanges(aligned.steps); coarse = aligned.coarse;
    format = [...format, ...markChanges(aligned.steps)];
    textDiffers = text.some(change => change.op !== 'equal');
  }
  const data = dataChanges(before, after);
  const substance = textDiffers || data.length > 0;
  const kind: BlockChangeKind = substance && format.length ? 'both' : substance ? 'substance' : format.length ? 'format' : 'none';
  return { kind, text, data, format, ...(coarse ? { coarse: true as const } : {}) };
}

/**
 * Compares two versions of a block and says whether the change is in the **substance** (words, links, citations, chart data, a
 * to-do being checked) or only in the **format** (bold and other marks, heading level, list style, alignment, the block's type).
 * Differences that change nothing a reader sees are not changes: white space, a sentence split into more or fewer inline runs, the
 * order of keys. The words are compared word by word (each CJK character is a word); `text` lists what stayed, went and came.
 * Marks are reported for the words that stayed, so a paragraph that was both reworded and made bold is `both`.
 *
 * Substance and format are decided as follows. Words: every field `textParts` lists (the same text `replaceText` and search read), one
 * field after the other. Data: links and inline citation markers, the block's `citationIds`, the number of cells in a table, whether
 * each to-do is checked, a chart's labels, values, unit, source, notes and points, the URL of an image or embed, a timestamp's time, a
 * metric's change, a card's spec. Format: the settings listed in `docs/API-CONTRACT.md` (a heading's level, a list's style and
 * indent, a table's alignment, a callout's tone, a code block's language, an image's width, a chart's kind, stacking, axis and colours,
 * a toggle's open state) and the marks bold, italic, code, strike, underline and highlight. A code block's white space is kept exact.
 */
export function diffBlock(before: ChangeSource, after: ChangeSource): BlockChange { return compare(before, after, true); }

export type ChangeSplit = {
  /** Blocks whose words or data changed (`substance` and `both`). */
  substantive: string[];
  /** Blocks that look different and say the same: only a mark, a setting or the block's type changed. */
  formatOnly: string[];
  /** Blocks `diffDocuments` calls changed whose content is the same to a reader (white space, a different split into runs). */
  equivalent: string[];
};

/**
 * Splits the blocks `diffDocuments(a, b).changed` lists into those that changed in substance, those that changed only in format and
 * those that did not change at all for a reader. Added, removed and moved blocks are not in any of the three lists. Pass the result to
 * a review view so format-only changes can be shown quietly and substantive ones in full.
 */
export function classifyChanges(a: Pick<ResearchDocument, 'blocks' | 'citations' | 'title' | 'format'>, b: Pick<ResearchDocument, 'blocks' | 'citations' | 'title' | 'format'>): ChangeSplit {
  const before = new Map<string, Block>(a.blocks.map(block => [block.id, block])), after = new Map<string, Block>(b.blocks.map(block => [block.id, block]));
  const out: ChangeSplit = { substantive: [], formatOnly: [], equivalent: [] };
  for (const id of diffDocuments(a, b).changed) {
    const x = before.get(id), y = after.get(id);
    if (!x || !y) continue;
    const { kind } = compare(x, y, false);
    (kind === 'format' ? out.formatOnly : kind === 'none' ? out.equivalent : out.substantive).push(id);
  }
  return out;
}
