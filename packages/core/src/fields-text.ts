// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { FIELD_KINDS, FIELD_LIMITS, type BlankCandidate, type FieldKind, type FieldPlace, type FieldRecord, type ScanOptions } from './fields-types.js';
import { getBlock, orderedBlocks } from './query.js';
import { runsText } from './text.js';
import type { Block, BlockContent, InlineRun, ResearchDocument } from './types.js';

// A field's words are matched in the text of a block as an annotation's are: every run of whitespace is one space. To write a value
// the box needs the place in the real text, so it reads a block as units (a paragraph's runs, a list item, a table cell) and keeps
// the way back from the normalized text to each unit.
export type Unit = { text: string; runs?: InlineRun[] };
const runUnit = (runs: readonly InlineRun[]): Unit => ({ text: runsText(runs), runs: runs.map(run => ({ ...run })) });
export const cloneUnits = (units: readonly Unit[]): Unit[] => units.map(unit => (unit.runs ? { text: unit.text, runs: unit.runs.map(run => ({ ...run })) } : { text: unit.text }));

/** The text fields of the block types that can hold a field, in the order `blockText` has them (a table's cells one by one). */
export function unitsOf(content: BlockContent): Unit[] | null {
  switch (content.type) {
    case 'section': case 'toggle': return [{ text: content.title }];
    case 'heading': return [{ text: content.text }];
    case 'paragraph': return [runUnit(content.runs)];
    case 'quote': return [runUnit(content.runs), ...(content.attribution === undefined ? [] : [{ text: content.attribution }])];
    case 'callout': return [...(content.title === undefined ? [] : [{ text: content.title }]), runUnit(content.runs)];
    case 'list': return content.items.map(text => ({ text }));
    case 'table': return [...(content.caption === undefined ? [] : [{ text: content.caption }]), ...content.columns.map(text => ({ text })), ...content.rows.flatMap(row => row.map(text => ({ text })))];
    default: return null;
  }
}
/** The block with its text fields replaced by `units` (same count and order as `unitsOf` gave). */
export function withUnits(content: BlockContent, units: readonly Unit[]): BlockContent {
  let at = 0;
  const next = (): Unit => units[at++]!;
  switch (content.type) {
    case 'section': case 'toggle': return { ...content, title: next().text };
    case 'heading': return { ...content, text: next().text };
    case 'paragraph': return { ...content, runs: next().runs! };
    case 'quote': { const runs = next().runs!; return content.attribution === undefined ? { ...content, runs } : { ...content, runs, attribution: next().text }; }
    case 'callout': { const title = content.title === undefined ? undefined : next().text, runs = next().runs!; return { ...content, ...(title === undefined ? {} : { title }), runs }; }
    case 'list': return { ...content, items: content.items.map(() => next().text) };
    case 'table': {
      const caption = content.caption === undefined ? undefined : next().text, columns = content.columns.map(() => next().text), rows = content.rows.map(row => row.map(() => next().text));
      return { ...content, ...(caption === undefined ? {} : { caption }), columns, rows };
    }
    default: return content;
  }
}

/** `norm` is the normalized text the quotes are matched in; `rawOf[i]` is the place of its character `i` in the units joined by newlines. */
export type View = { units: Unit[]; norm: string; starts: number[]; rawOf: number[] };
const WHITESPACE = /\s/u;
export function viewOf(units: Unit[]): View {
  const joined = units.map(unit => unit.text).join('\n'), starts: number[] = [];
  let offset = 0;
  for (const unit of units) { starts.push(offset); offset += unit.text.length + 1; }
  let norm = '';
  const rawOf: number[] = [];
  for (let at = 0; at < joined.length;) {
    if (WHITESPACE.test(joined[at]!)) { let end = at + 1; while (end < joined.length && WHITESPACE.test(joined[end]!)) end++; norm += ' '; rawOf.push(at); at = end; }
    else { norm += joined[at]; rawOf.push(at); at++; }
  }
  return { units, norm, starts, rawOf };
}
/** The normalized text of a block (what an annotation quote is matched in), or null when the block type holds no fields. */
const normalizedText = (block: Pick<Block, 'content'>): string | null => { const units = unitsOf(block.content); return units ? viewOf(units).norm : null; };
/** `[from, to)` of the normalized text as a place inside one unit, or null when it crosses units. */
export function rawSpan(view: View, from: number, to: number): { unit: number; start: number; end: number } | null {
  const a = view.rawOf[from], last = view.rawOf[to - 1];
  if (a === undefined || last === undefined) return null;
  const b = last + 1;
  let unit = 0;
  for (let index = 0; index < view.starts.length; index++) if (view.starts[index]! <= a) unit = index;
  const base = view.starts[unit]!;
  return b - base <= view.units[unit]!.text.length ? { unit, start: a - base, end: b - base } : null;
}
/** `text` with `[start, end)` replaced; the new words take the formatting of the run the old ones started in. Citation markers stay. */
function spliceRuns(runs: readonly InlineRun[], start: number, end: number, text: string): InlineRun[] {
  const out: InlineRun[] = [];
  let offset = 0;
  for (const run of runs) {
    const from = offset, to = offset + run.text.length;
    offset = to;
    if (run.text.length === 0 || to <= start || from >= end) { out.push({ ...run }); continue; }
    const kept = run.text.slice(0, Math.max(0, start - from)) + (from <= start && start < to ? text : '') + run.text.slice(Math.min(run.text.length, Math.max(0, end - from)));
    if (kept.length > 0 || run.citationId !== undefined) out.push({ ...run, text: kept });
  }
  return out;
}
export function spliceUnit(unit: Unit, start: number, end: number, text: string): Unit {
  if (!unit.runs) return { text: unit.text.slice(0, start) + text + unit.text.slice(end) };
  const runs = spliceRuns(unit.runs, start, end, text);
  return { text: runsText(runs), runs };
}

// ---------------------------------------------------------------------------------------------------- placing
export type Hit = { start: number; end: number; score: number };
export function hitsOf(text: string, quote: string, prefix = '', suffix = ''): Hit[] {
  const hits: Hit[] = [];
  if (!quote) return hits;
  for (let at = text.indexOf(quote); at !== -1 && hits.length < FIELD_LIMITS.hits; at = text.indexOf(quote, at + 1)) {
    const end = at + quote.length;
    let score = 0;
    for (let n = 1; n <= prefix.length && at - n >= 0 && text[at - n] === prefix[prefix.length - n]; n++) score++;
    for (let n = 0; n < suffix.length && end + n < text.length && text[end + n] === suffix[n]; n++) score++;
    hits.push({ start: at, end, score });
  }
  return hits;
}
export const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }): boolean => a.start < b.end && b.start < a.end;
export const collapse = (value: string): string => value.replace(/\s+/gu, ' ').trim();
export const clip = (value: string, max: number): string => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/**
 * Where each field's words are in `text` (normalized, see `normalizeQuoteText`). The field with the clearest place picks first, and a
 * place is never given to two fields, so three blanks that all read `___` get three different ones, told apart by the words around
 * them. Pure and DOM-free: the UI calls it with the text of the rendered block.
 */
export function placeFields(text: string, fields: readonly Pick<FieldRecord, 'id' | 'quote' | 'prefix' | 'suffix'>[]): Map<string, { start: number; end: number } | null> {
  const ranked = fields.map((field, order) => ({ field, order, hits: hitsOf(text, field.quote, field.prefix, field.suffix).sort((a, b) => b.score - a.score || a.start - b.start) }))
    .sort((a, b) => (b.hits[0]?.score ?? -1) - (a.hits[0]?.score ?? -1) || a.order - b.order);
  const taken: { start: number; end: number }[] = [], result = new Map<string, { start: number; end: number } | null>();
  for (const entry of ranked) {
    const hit = entry.hits.find(candidate => !taken.some(other => overlaps(other, candidate)));
    if (hit) taken.push(hit);
    result.set(entry.field.id, hit ? { start: hit.start, end: hit.end } : null);
  }
  return new Map(fields.map(field => [field.id, result.get(field.id) ?? null]));
}

/** Where each field is in `document` now. Pure and synchronous. */
export function locateFields(document: Pick<ResearchDocument, 'blocks'>, fields: readonly Pick<FieldRecord, 'id' | 'blockId' | 'quote' | 'prefix' | 'suffix'>[]): Map<string, FieldPlace> {
  const result = new Map<string, FieldPlace>(), byBlock = new Map<string, (typeof fields)[number][]>();
  for (const field of fields) byBlock.set(field.blockId, [...(byBlock.get(field.blockId) ?? []), field]);
  for (const [blockId, group] of byBlock) {
    const block = getBlock(document, blockId), norm = block ? normalizedText(block) : null;
    if (!block) { for (const field of group) result.set(field.id, { state: 'orphaned' }); continue; }
    const places = norm === null ? null : placeFields(norm, group);
    for (const field of group) { const at = places?.get(field.id); result.set(field.id, at ? { state: 'ok', blockId, start: at.start, end: at.end } : { state: 'edited', blockId }); }
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------- finding blanks
/**
 * What looks like a blank in running text: a run of underscores (`___`, `＿＿＿`), a bracketed prompt (`【待填：金額】`, `[請填寫具體工作內容]`,
 * `[Insert client name]`) or an empty bracket (`【 】`, `[●]`). Global and Unicode-aware; pass your own in `scanBlanks`.
 */
export const BLANK_PATTERNS: readonly RegExp[] = Object.freeze([
  /_{3,}|＿{2,}/gu,
  /[【\[［〔][^【】\[\]［］〔〕\n]{0,80}?(?:待填|請填|填寫|請輸入|請補|待補)[^【】\[\]［］〔〕\n]{0,80}[】\]］〕]/gu,
  /[【\[［〔][●○◯＿_\s…]{1,8}[】\]］〕]/gu,
  /\[(?:insert|enter|fill in|to be (?:filled|completed)|tbd|blank)[^\]\n]{0,80}\]/giu,
]);

const KIND_WORDS: [FieldKind, RegExp][] = [
  ['id', /統一編號|統編|身分證|身份證|證號|護照|登記號|registration number|tax id|\bid\b/iu],
  ['email', /e-?mail|電子郵件|信箱/iu], ['phone', /電話|手機|傳真|\bphone\b|\btel\b|\bfax\b/iu], ['address', /地址|住所|所在地|營業所|address/iu],
  ['date', /日期|期日|期限|生效日|屆滿日|\bdate\b|deadline|\bdue\b|[年月日]/iu], ['amount', /金額|價金|價款|報酬|租金|押金|費用|違約金|保證金|總價|元|\bnt\$|\busd\b|\$|amount|price|fee|salary|rent|deposit/iu],
  ['company', /公司|事業|廠商|機構|company|corporation|entity|firm/iu], ['person', /姓名|代表人|負責人|簽署人|署名|法定代理人|name|signatory|representative/iu],
  ['party', /甲方|乙方|丙方|丁方|定作人|承攬人|出租人|承租人|委任人|受任人|僱用人|受僱人|賣方|買方|出賣人|買受人|授權人|被授權人|借款人|貸與人|貸款人|當事人|party|client|customer|vendor|landlord|tenant|seller|buyer|licensor|licensee|employer|employee|contractor/iu],
  ['number', /數量|件數|股數|天數|期數|比率|利率|%|％|number|quantity/iu],
];
/** A guess at the kind of a field from its label. Only a hint. */
export function guessFieldKind(label: string): FieldKind {
  const kind = KIND_WORDS.find(([, words]) => words.test(label))?.[0] ?? 'text';
  return FIELD_KINDS.includes(kind) ? kind : 'text';
}

function guessLabel(unit: string, start: number, end: number): string {
  const match = unit.slice(start, end), prompt = /(?:待填|請填寫?|填寫|請輸入|請補|待補)\s*[:：]?\s*([^】\]］〕]*)[】\]］〕]$/u.exec(match)?.[1]?.trim() ?? /^\[(?:insert|enter|fill in)\s+([^\]]*)\]$/iu.exec(match)?.[1]?.trim();
  if (prompt) return clip(prompt, FIELD_LIMITS.label);
  const before = unit.slice(0, start), lead = /([^\s：:，,。；;、（(［\[【〔《「『]{1,16})\s*[:：]\s*$/u.exec(before)?.[1];
  if (lead) return lead;
  const tail = /([^\s，,。；;、:：]{1,8})$/u.exec(before)?.[1] ?? '', head = /^([^\s，,。；;、:：_＿]{1,4})/u.exec(unit.slice(end))?.[1] ?? '';
  return `${tail}＿${head}`.trim() || '＿';
}

/**
 * The blanks in `document` that look like a blank to fill in, in reading order, each with a guess at its name and kind. A heuristic: it
 * knows the common ways a contract leaves a blank, not what the blank means, so a person or an agent reads the list and names them
 * (`define_fields`). Blanks inside an existing field are left out.
 */
export function scanBlanks(document: Pick<ResearchDocument, 'blocks'>, options: ScanOptions = {}): BlankCandidate[] {
  const patterns = options.patterns ?? BLANK_PATTERNS, found: BlankCandidate[] = [];
  const places = options.fields ? locateFields(document, options.fields) : new Map<string, FieldPlace>();
  for (const block of orderedBlocks(document)) {
    if (options.blockId !== undefined && block.id !== options.blockId) continue;
    const units = unitsOf(block.content);
    if (!units) continue;
    const view = viewOf(units), inverse = new Map<number, number>();
    view.rawOf.forEach((raw, index) => inverse.set(raw, index));
    const taken = (options.fields ?? []).flatMap(field => { const place = places.get(field.id); return place?.state === 'ok' && place.blockId === block.id ? [{ start: place.start!, end: place.end! }] : []; });
    const all: { start: number; end: number; unit: number; from: number; to: number }[] = [];
    units.forEach((unit, index) => {
      for (const pattern of patterns) {
        for (const match of unit.text.matchAll(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`))) {
          const start = inverse.get(view.starts[index]! + match.index), length = collapse(match[0]).length;
          if (start === undefined || length === 0 || length > FIELD_LIMITS.quote) continue;
          all.push({ start, end: start + length, unit: index, from: match.index, to: match.index + match[0].length });
        }
      }
    });
    // Where two patterns overlap (`【待填：___】` is a bracket holding underscores) the one that starts first, then the longer, wins.
    const here: typeof all = [];
    for (const range of all.sort((a, b) => a.start - b.start || b.end - a.end)) if (!here.some(other => overlaps(other, range))) here.push(range);
    for (const range of here) {
      if (taken.some(other => overlaps(other, range))) continue;
      const quote = view.norm.slice(range.start, range.end), label = guessLabel(units[range.unit]!.text, range.from, range.to);
      const occurrence = hitsOf(view.norm, quote).filter(hit => hit.start < range.start).length + 1;
      found.push({ blockId: block.id, quote, occurrence, label, kind: guessFieldKind(label), before: view.norm.slice(Math.max(0, range.start - 24), range.start), after: view.norm.slice(range.end, range.end + 24) });
    }
  }
  return found;
}
