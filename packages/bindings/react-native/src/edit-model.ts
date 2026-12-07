// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { transaction } from '@supersolutions/super-editor-core';
import type { Actor, ApplyResult, Block, BlockContent, Editor, EditorIssue, FieldBox, FieldRecord, FieldResult, FieldWrite, InlineRun, Transaction } from '@supersolutions/super-editor-core';

type RichContent = Extract<BlockContent, { runs: InlineRun[] }>;
type EditableContent = Extract<BlockContent, { type: 'section' | 'toggle' | 'heading' | 'code' }> | RichContent;
export type EditableBlock = Block & { content: EditableContent };
export type TextSelection = { start: number; end: number };
export type BlockDraft = {
  block: EditableBlock;
  content: EditableContent;
  transaction: Transaction;
};

export function canEdit(block: Block): block is EditableBlock {
  return 'runs' in block.content || 'text' in block.content || block.content.type === 'section' || block.content.type === 'toggle';
}

export function openBlockDraft(editor: Editor, actor: Actor, blockId: string): BlockDraft | undefined {
  const block = editor.getSnapshot().blocks.find(entry => entry.id === blockId);
  if (!block || !canEdit(block)) return undefined;
  return { block, content: block.content, transaction: transaction(editor, actor, { conflictPolicy: 'rebase-safe' }).build() };
}

export function applyBlockDraft(editor: Editor, draft: BlockDraft): ApplyResult {
  return editor.apply({
    ...draft.transaction,
    operations: [{ type: 'updateBlock', blockId: draft.block.id, expectedVersion: draft.block.version, content: draft.content }],
  });
}

export function draftText(content: EditableContent): string {
  if ('runs' in content) return content.runs.map(run => run.text).join('');
  return 'text' in content ? content.text : content.title;
}

function insideSurrogate(text: string, offset: number): boolean {
  const high = text.charCodeAt(offset - 1), low = text.charCodeAt(offset);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}

function alignedSelection(text: string, selection: TextSelection): TextSelection {
  const clamp = (offset: number) => Math.max(0, Math.min(text.length, Number.isFinite(offset) ? Math.trunc(offset) : 0));
  const start = clamp(Math.min(selection.start, selection.end));
  const end = clamp(Math.max(selection.start, selection.end));
  const safeStart = insideSurrogate(text, start) ? start - 1 : start;
  return { start: safeStart, end: start === end ? safeStart : insideSurrogate(text, end) ? end + 1 : end };
}

function pieces(runs: readonly InlineRun[], start: number, end: number) {
  const before: InlineRun[] = [], selected: InlineRun[] = [], after: InlineRun[] = [];
  let offset = 0;
  for (const { text, citationId, ...style } of runs) {
    const from = Math.max(0, start - offset), to = Math.max(0, end - offset);
    if (from > 0 && text) before.push({ ...style, text: text.slice(0, from) });
    const middle = text.slice(from, to);
    if (middle) selected.push({ ...style, text: middle });
    const remaining = text.slice(to);
    if (remaining) after.push({ ...style, text: remaining });
    offset += text.length;
    // Citation markers live at the end of a run. Keep them as separate anchors during editing.
    if (citationId !== undefined) (offset <= start ? before : offset <= end ? selected : after).push({ text: '', citationId });
  }
  return { before, selected, after };
}

function sameStyle(a: InlineRun, b: InlineRun): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.code === b.code && a.strike === b.strike
    && a.underline === b.underline && a.href === b.href && a.highlight === b.highlight;
}

function compactRuns(runs: readonly InlineRun[]): InlineRun[] {
  const result: InlineRun[] = [];
  for (const run of runs) {
    const previous = result.at(-1);
    if (previous && run.citationId === undefined && previous.citationId === undefined && sameStyle(previous, run)) previous.text += run.text;
    else if (run.text || run.citationId !== undefined) result.push({ ...run });
  }
  return result;
}

/** The native input reports a complete string after each edit. Preserve formatting on unchanged ranges. */
export function replaceDraftText(content: EditableContent, value: string): EditableContent {
  const previous = draftText(content);
  if (value === previous) return content;
  if (!('runs' in content)) return 'text' in content ? { ...content, text: value } : { ...content, title: value };

  let start = 0;
  const shortest = Math.min(previous.length, value.length);
  while (start < shortest && previous[start] === value[start]) start++;
  if (insideSurrogate(previous, start) || insideSurrogate(value, start)) start--;
  let suffix = 0;
  while (suffix < shortest - start && previous.at(-1 - suffix) === value.at(-1 - suffix)) suffix++;
  if (insideSurrogate(previous, previous.length - suffix) || insideSurrogate(value, value.length - suffix)) suffix--;

  const { before, selected, after } = pieces(content.runs, start, previous.length - suffix);
  const oldSelection = selected.find(run => run.text !== '');
  const preceding = before.slice().reverse().find(run => run.text !== '');
  const { text: _text, href, ...style } = oldSelection ?? preceding ?? { text: '' };
  const keepLink = href && (oldSelection || after[0]?.href === href);
  const replacement = value.slice(start, value.length - suffix);
  const anchors = selected.filter(run => run.citationId !== undefined);
  const inserted = replacement ? [{ ...style, ...(keepLink ? { href } : {}), text: replacement }] : [];
  return { ...content, runs: compactRuns([...before, ...inserted, ...anchors, ...after]) };
}

export type InlineChange =
  | { kind: 'bold' | 'italic' }
  | { kind: 'link'; href?: string }
  | { kind: 'citation'; id: string };

export function selectionHasMark(content: EditableContent, selection: TextSelection, mark: 'bold' | 'italic'): boolean {
  if (!('runs' in content)) return false;
  const { start, end } = alignedSelection(draftText(content), selection);
  if (start === end) return false;
  return pieces(content.runs, start, end).selected.filter(run => run.text).every(run => run[mark]);
}

export function formatDraft(content: EditableContent, selection: TextSelection, change: InlineChange): EditableContent {
  if (!('runs' in content)) return content;
  const { start, end } = alignedSelection(draftText(content), selection);
  const { before, selected, after } = pieces(content.runs, start, end);
  if (change.kind === 'citation') {
    const last = selected.at(-1) ?? before.at(-1);
    if (last?.citationId === change.id) return content;
    return { ...content, runs: compactRuns([...before, ...selected, { text: '', citationId: change.id }, ...after]) };
  }
  if (start === end) return content;
  const update = (run: InlineRun): InlineRun => {
    if (!run.text) return run;
    if (change.kind === 'link') {
      const { href: _href, ...rest } = run;
      return change.href ? { ...rest, href: change.href } : rest;
    }
    const next = { ...run };
    if (removeMark) delete next[change.kind];
    else next[change.kind] = true;
    return next;
  };
  const removeMark = change.kind !== 'link' && selected.filter(run => run.text).every(run => run[change.kind]);
  return { ...content, runs: compactRuns([...before, ...selected.map(update), ...after]) };
}

export type FieldDraft = {
  field: FieldRecord;
  // Freeze who will receive the write along with their recorded values.
  members: readonly FieldRecord[];
};

export function openFieldDraft(box: FieldBox, field: FieldRecord): FieldDraft {
  const members = field.group === undefined ? [field] : box.list({ group: field.group });
  return { field, members };
}

function sameField(a: FieldRecord, b: FieldRecord | undefined): boolean {
  return !!b && a.id === b.id && a.updatedAt === b.updatedAt && a.blockId === b.blockId && a.quote === b.quote
    && a.prefix === b.prefix && a.suffix === b.suffix && a.blank === b.blank && a.value === b.value && a.group === b.group && a.linked === b.linked;
}

export async function applyFieldDraft(box: FieldBox, draft: FieldDraft, value: string, follow: boolean, actor: Actor): Promise<FieldResult<FieldWrite>> {
  const { field } = draft;
  const current = box.get(field.id);
  const members = follow && field.group ? box.list({ group: field.group }) : [];
  const expected = new Map(draft.members.map(member => [member.id, member]));
  if (!sameField(field, current) || (follow && field.group && (
    expected.size !== members.length || members.some(member => !sameField(member, expected.get(member.id)))
  ))) {
    const issue: EditorIssue = { code: 'conflict', blockId: field.blockId, message: 'The field changed while it was open. Close it and review the current value before editing again.' };
    return { ok: false, issues: [issue] };
  }
  if (follow && field.group && !field.linked) return box.link([field.id], actor, { linked: true, group: field.group, value });
  return box.fill([{ fieldId: field.id, value, alone: !follow }], actor);
}
