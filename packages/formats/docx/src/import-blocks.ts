// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { BlockInput, BlockContent, CalloutTone, InlineRun } from '@supersolutions/super-editor-core';
import { TONES } from './export.js';
import type { Label } from './import-numbering.js';
import type { Tally } from './import-tally.js';
import type { Fmt, ImageItem, Item, PItem, PictureRef, Ref, TableItem, TextSeg } from './import-types.js';

export type BuildInput = {
  items: readonly Item[];
  idPrefix: string;
  /** The title the caller chose. Without one, a Title paragraph at the start becomes the title. */
  title: string | undefined;
  tally: Tally;
  /** Width of the text area in EMU, to tell a small picture from a full-width one. */
  textWidthEmu: number;
};
/** A picture stored in the file: its block holds a placeholder line until the host has stored the picture and named an address. */
export type BuiltPicture = { picture: PictureRef; blockId: string; blockIndex: number; caption?: string; width: 'narrow' | 'normal' | 'wide' | 'full' | undefined; refs: Ref[] };
export type BuildOutput = { blocks: BlockInput[]; title?: string; pictures: BuiltPicture[] };

const FORMAT_KINDS = ['bold', 'italic', 'underline', 'strike', 'code', 'highlight'] as const;
const TONE_LIST = (Object.keys(TONES) as CalloutTone[]).map(tone => ({ tone, color: TONES[tone].color.toUpperCase(), fill: TONES[tone].fill.toUpperCase() }));
const CHECKBOX = /^([☐☑☒])[\t \u00a0]+/;
const text = (segs: readonly TextSeg[]): string => segs.map(seg => seg.text).join('');
const withLinks = (segs: readonly TextSeg[]): string => segs.map(seg => seg.href !== undefined && seg.href !== seg.text ? `${seg.text} (${seg.href})` : seg.text).join('');
const collapse = (value: string): string => value.replace(/[\t\n]+/g, ' ').replace(/ {2,}/g, ' ').trim();

function inlineRuns(segs: readonly TextSeg[]): InlineRun[] {
  return segs.map(seg => ({ text: seg.text, ...(seg.fmt.bold ? { bold: true } : {}), ...(seg.fmt.italic ? { italic: true } : {}), ...(seg.fmt.code ? { code: true } : {}), ...(seg.href !== undefined ? { href: seg.href } : {}), ...(seg.fmt.strike ? { strike: true } : {}), ...(seg.fmt.underline ? { underline: true } : {}), ...(seg.fmt.highlight ? { highlight: seg.fmt.highlight } : {}) }));
}
const fmtKinds = (segs: readonly TextSeg[], allow: readonly (keyof Fmt)[] = []): Set<string> => {
  const kinds = new Set<string>();
  for (const seg of segs) { for (const kind of FORMAT_KINDS) if (seg.fmt[kind] && !allow.includes(kind)) kinds.add(kind); if (seg.href !== undefined) kinds.add('link'); }
  return kinds;
};

type Role = 'heading' | 'title' | 'code' | 'callout' | 'quote' | 'caption' | 'list' | 'todo' | 'divider' | 'empty' | 'para';
const toneOf = (item: PItem): CalloutTone | undefined => {
  const color = item.props.borderLeft?.color, fill = item.props.shade;
  if (color === undefined || fill === undefined) return undefined;
  return TONE_LIST.find(entry => entry.color === color && entry.fill === fill)?.tone;
};
function roleOf(item: PItem): Role {
  const empty = text(item.segs).trim() === '';
  if (item.kind.kind === 'code') return 'code';
  if (toneOf(item)) return 'callout';
  if (empty) return item.props.borderBottom ? 'divider' : 'empty';
  if (item.kind.kind === 'heading') return 'heading';
  if (item.kind.kind === 'title') return 'title';
  if (item.kind.kind === 'quote') return 'quote';
  if (item.kind.kind === 'caption') return 'caption';
  if (item.label) return 'list';
  if (CHECKBOX.test(text(item.segs))) return 'todo';
  return 'para';
}

/** Turns items (the file's paragraphs, tables and pictures in order) into the document's blocks. Pure: the same items give the same blocks and ids, so it can run twice around the step that stores pictures. */
export function buildBlocks(input: BuildInput): BuildOutput {
  const { items, tally } = input;
  const blocks: BlockInput[] = [], pictures: BuiltPicture[] = [];
  let title: string | undefined;
  const emit = (content: BlockContent, refs: readonly Ref[]): string => {
    const id = `${input.idPrefix}-${blocks.length + 1}`;
    blocks.push({ id, parentId: null, content, citationIds: [] });
    for (const ref of refs) ref.blockId ??= id;
    return id;
  };
  const dropped = (segs: readonly TextSeg[], refs: Ref[]): void => { for (const seg of segs) for (const extra of seg.extras ?? []) tally.add('docx-formatting-dropped', extra, refs); };
  const labelled = (item: PItem, runs: InlineRun[]): InlineRun[] => {
    if (!item.label || item.label.text === '') return runs;
    const first = runs[0];
    return first && Object.keys(first).length === 1 ? [{ text: `${item.label.text}${first.text}` }, ...runs.slice(1)] : [{ text: item.label.text }, ...runs];
  };
  const approximated = (label: Label | undefined, refs: Ref[]): void => { if (label?.approximated) tally.add('docx-numbering-format-approximated', label.format, refs); };
  const flatten = (segs: readonly TextSeg[], refs: Ref[], allow: readonly (keyof Fmt)[] = []): void => { for (const kind of fmtKinds(segs, allow)) tally.add('docx-inline-formatting-flattened', kind, refs); };

  const paragraph = (item: PItem, refs: Ref[] = item.refs): void => {
    const runs = labelled(item, inlineRuns(item.segs));
    if (item.label && item.label.text !== '') { tally.add('docx-numbering-materialized', 'numbered paragraph', refs); approximated(item.label, refs); }
    dropped(item.segs, refs);
    const jc = item.props.jc;
    if (jc === 'center' || jc === 'right' || jc === 'end') tally.add('docx-formatting-dropped', 'alignment', refs);
    if (item.props.shade !== undefined || item.props.borderLeft !== undefined) tally.add('docx-formatting-dropped', 'shading or border', refs);
    emit({ type: 'paragraph', runs }, refs);
  };

  let index = 0;
  while (index < items.length) {
    const item = items[index]!;
    if (item.t === 'pagebreak') { emit({ type: 'pageBreak' }, item.refs); index++; continue; }
    if (item.t === 'toc') { if (blocks[blocks.length - 1]?.content.type !== 'toc') emit({ type: 'toc' }, item.refs); index++; continue; }
    if (item.t === 'table') { index = table(item, index); continue; }
    if (item.t === 'image') { index = image(item, index); continue; }
    const role = roleOf(item);
    if (role === 'empty') { index++; continue; }
    if (role === 'divider') { emit({ type: 'divider' }, item.refs); index++; continue; }
    if (role === 'title') {
      const value = collapse(text(item.segs));
      if (input.title === undefined && title === undefined && blocks.length === 0) { title = value; index++; continue; }
      heading(item, 1); index++; continue;
    }
    if (role === 'heading') { heading(item, item.kind.kind === 'heading' ? item.kind.level : 1); index++; continue; }
    if (role === 'code') { index = code(index); continue; }
    if (role === 'callout') { index = callout(index); continue; }
    if (role === 'quote') { index = quote(item, index); continue; }
    if (role === 'list') { index = list(index); continue; }
    if (role === 'todo') { index = todo(index); continue; }
    paragraph(item);
    index++;
  }

  function heading(item: PItem, level: number): void {
    const label: Label | undefined = item.label && !item.label.bullet ? item.label : undefined;
    let value = collapse(text(item.segs));
    if (label && label.text !== '') { value = `${label.text}${value}`; tally.add('docx-numbering-materialized', 'numbered heading', item.refs); approximated(label, item.refs); }
    flatten(item.segs, item.refs, ['bold']);
    if (level > 3) tally.add('docx-heading-level-clamped', '', item.refs);
    emit({ type: 'heading', level: Math.min(3, Math.max(1, level)) as 1 | 2 | 3, text: value }, item.refs);
  }

  function code(start: number): number {
    const lines: string[] = [], refs: Ref[] = [];
    let at = start;
    for (; at < items.length; at++) {
      const entry = items[at]!;
      if (entry.t !== 'p' || roleOf(entry) !== 'code') break;
      lines.push(text(entry.segs)); refs.push(...entry.refs);
    }
    emit({ type: 'code', language: '', text: lines.join('\n') }, refs);
    return at;
  }

  function callout(start: number): number {
    const first = items[start] as PItem, tone = toneOf(first)!;
    const group: PItem[] = [];
    let at = start;
    for (; at < items.length; at++) { const entry = items[at]!; if (entry.t !== 'p' || roleOf(entry) !== 'callout' || toneOf(entry) !== tone) break; group.push(entry); }
    const refs = group.flatMap(entry => entry.refs);
    const hasTitle = first.props.keepNext === true && text(first.segs).trim() !== '';
    const body = hasTitle ? group.slice(1) : group;
    const runs: InlineRun[] = [];
    body.filter(entry => text(entry.segs) !== '').forEach((entry, position) => { if (position > 0) runs.push({ text: '\n' }); runs.push(...inlineRuns(entry.segs)); dropped(entry.segs, refs); });
    emit({ type: 'callout', tone, ...(hasTitle ? { title: collapse(text(first.segs)) } : {}), runs }, refs);
    return at;
  }

  function quote(item: PItem, start: number): number {
    const next = items[start + 1];
    let attribution: string | undefined, at = start + 1;
    if (next && next.t === 'p' && next.kind.kind === 'quote') { const match = /^\s*[—―]\s+(.*\S)\s*$/s.exec(text(next.segs)); if (match) { attribution = match[1]!; at++; } }
    const refs = at > start + 1 ? [...item.refs, ...(next as PItem).refs] : item.refs;
    dropped(item.segs, refs);
    emit({ type: 'quote', runs: labelled(item, inlineRuns(item.segs)), ...(attribution !== undefined ? { attribution: collapse(attribution) } : {}) }, refs);
    return at;
  }

  function list(start: number): number {
    const first = items[start] as PItem, family = first.label!.family;
    const group: PItem[] = [];
    let at = start;
    for (; at < items.length; at++) { const entry = items[at]!; if (entry.t !== 'p' || roleOf(entry) !== 'list' || entry.label!.family !== family) break; group.push(entry); }
    const refs = group.flatMap(entry => entry.refs);
    let reason: string | undefined;
    const bullets = group.filter(entry => entry.label!.bullet).length;
    if (bullets !== 0 && bullets !== group.length) reason = 'bullets mixed with numbers';
    else if (group.some(entry => entry.label!.level > 3)) reason = 'more than four levels';
    else if (bullets === 0) {
      const editor: number[] = [];
      for (const entry of group) {
        const label = entry.label!;
        editor[label.level] = (editor[label.level] ?? 0) + 1;
        editor.length = label.level + 1;
        if (!label.plain) { reason = 'number format'; break; }
        if (editor[label.level] !== label.counter) { reason = 'numbering that continues or skips'; break; }
      }
    }
    if (reason !== undefined) {
      for (const entry of group) { tally.add('docx-numbering-materialized', reason, entry.refs); approximated(entry.label, entry.refs); const copy = entry; emit({ type: 'paragraph', runs: labelled(copy, inlineRuns(copy.segs)) }, copy.refs); dropped(copy.segs, copy.refs); }
      return at;
    }
    const levels = group.map(entry => entry.label!.level);
    for (const entry of group) flatten(entry.segs, entry.refs);
    for (const entry of group) dropped(entry.segs, entry.refs);
    emit({ type: 'list', ordered: bullets === 0, items: group.map(entry => withLinks(entry.segs)), ...(levels.some(level => level > 0) ? { indent: levels } : {}) }, refs);
    return at;
  }

  function todo(start: number): number {
    const group: PItem[] = [];
    let at = start;
    for (; at < items.length; at++) { const entry = items[at]!; if (entry.t !== 'p' || roleOf(entry) !== 'todo') break; group.push(entry); }
    const refs = group.flatMap(entry => entry.refs);
    const rows = group.map(entry => { const full = withLinks(entry.segs), match = CHECKBOX.exec(full)!; return { checked: match[1] !== '☐', text: full.slice(match[0].length), left: entry.props.left ?? 0 }; });
    for (const entry of group) { flatten(entry.segs, entry.refs); dropped(entry.segs, entry.refs); }
    const indent = rows.map(row => Math.min(3, Math.max(0, Math.round((row.left - 720) / 360))));
    emit({ type: 'list', ordered: false, style: 'todo', items: rows.map(row => row.text), checked: rows.map(row => row.checked), ...(indent.some(level => level > 0) ? { indent } : {}) }, refs);
    return at;
  }

  function caption(at: number): { text: string; next: number } | undefined {
    const entry = items[at];
    if (entry && entry.t === 'p' && entry.kind.kind === 'caption' && text(entry.segs).trim() !== '') { flatten(entry.segs, entry.refs); return { text: collapse(text(entry.segs)), next: at + 1 }; }
    return undefined;
  }

  function table(item: TableItem, start: number): number {
    const [head, ...body] = item.rows;
    if (!head) return start + 1;
    const columns = head.cells.map(cell => cell.text);
    const rows = body.map(row => row.cells.map(cell => cell.text));
    const headerColumn = item.columns > 1 && body.length > 0 && body.every(row => row.cells[0]!.bold && row.cells[0]!.text !== '');
    const align = columns.map((_, column) => {
      const counts = { left: 0, center: 0, right: 0 };
      for (const row of item.rows) { const jc = row.cells[column]?.align; if (jc === 'center') counts.center++; else if (jc === 'right' || jc === 'end') counts.right++; else counts.left++; }
      return counts.center > counts.left && counts.center >= counts.right ? 'center' as const : counts.right > counts.left && counts.right > counts.center ? 'right' as const : 'left' as const;
    });
    item.rows.forEach((row, rowIndex) => row.cells.forEach((cell, column) => {
      const seen = new Set<string>();
      for (const kind of cell.formats) {
        if (kind === 'bold' && (rowIndex === 0 || (headerColumn && column === 0))) continue;
        if (seen.has(kind)) continue;
        seen.add(kind);
        if ((FORMAT_KINDS as readonly string[]).includes(kind) || kind === 'link') tally.add('docx-inline-formatting-flattened', kind, item.refs); else tally.add('docx-formatting-dropped', kind, item.refs);
      }
    }));
    const next = caption(start + 1);
    emit({ type: 'table', columns, rows, ...(align.some(value => value !== 'left') ? { align } : {}), ...(next ? { caption: next.text } : {}), ...(headerColumn ? { headerColumn: true } : {}) }, item.refs);
    return next ? next.next : start + 1;
  }

  function image(item: ImageItem, start: number): number {
    const picture = item.picture, label = caption(start + 1);
    const next = label ? label.next : start + 1;
    const ratio = input.textWidthEmu > 0 && picture.widthEmu > 0 ? picture.widthEmu / input.textWidthEmu : 0;
    const width = ratio === 0 ? undefined : ratio >= 0.9 ? 'full' : ratio >= 0.65 ? 'wide' : ratio >= 0.35 ? 'normal' : 'narrow';
    if (picture.url !== undefined) {
      emit({ type: 'image', url: picture.url, alt: picture.alt, ...(label ? { caption: label.text } : {}), ...(width ? { width } : {}) }, item.refs);
      return next;
    }
    // One block either way, so the ids do not depend on whether the picture could be stored.
    const runs: InlineRun[] = [{ text: `[Image${picture.alt ? `: ${picture.alt}` : ''}]`, italic: true }, ...(label ? [{ text: `\n${label.text}` }] : [])];
    const id = emit({ type: 'paragraph', runs }, item.refs);
    if (picture.part !== undefined) pictures.push({ picture, blockId: id, blockIndex: blocks.length - 1, ...(label ? { caption: label.text } : {}), width, refs: item.refs });
    else tally.add('docx-images-not-imported', picture.why ?? 'the picture is missing from the file', item.refs);
    return next;
  }

  return { blocks, ...(title !== undefined ? { title } : {}), pictures };
}
