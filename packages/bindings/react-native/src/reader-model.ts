// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import {
  blockText, locateAnnotation, locateFields, orderedBlocks, safeUrl,
  type AnnotationRecord, type Block, type FieldPlace, type FieldRecord, type InlineRun, type LocatedPart, type ResearchDocument,
} from '@supersolutions/super-editor-core';
import type { NativeEditorTheme } from './reader-types.js';

export const englishLabels = {
  untitled: 'Untitled report', revision: 'Revision', empty: 'This report is empty.', loading: 'Loading report…',
  invalid: 'This report could not be opened.', renderError: 'This block could not be displayed.', retry: 'Retry',
  sources: 'Sources', updated: 'Updated', contents: 'Contents', pageBreak: 'Page break', chartData: 'Chart data',
  previous: 'Previous', next: 'Next', unavailable: 'Preview unavailable', invalidCard: 'This card contains invalid data.',
  annotations: 'Comments', addComment: 'Add comment', reply: 'Reply', resolve: 'Resolve', reopen: 'Reopen',
  edit: 'Edit', remove: 'Delete', removeComment: 'Delete this comment?', dismiss: 'Close', cancel: 'Cancel',
  save: 'Save', comment: 'Comment', commentFailed: 'This comment could not be saved.', resolved: 'Resolved',
  anchorMoved: 'Moved to another block', anchorEdited: 'Original text changed', anchorOrphaned: 'Original location unavailable',
  suggested: 'Suggested change', accept: 'Accept', reject: 'Reject', deleted: 'Remove', inserted: 'Insert',
  unchanged: 'This suggestion makes no change.', notFound: 'The original text was not found.',
  ambiguous: 'The original text occurs in more than one place.', overlap: 'This suggestion overlaps another change.',
  unsupported: 'This block cannot display tracked text.', fields: 'Fields', unfilled: 'Empty', filled: 'Filled',
  linked: 'Linked', done: 'Checked', notDone: 'Unchecked',
};

const traditionalChinese: typeof englishLabels = {
  untitled: '未命名報告', revision: '版本', empty: '這份報告沒有內容。', loading: '正在載入報告…',
  invalid: '無法開啟這份報告。', renderError: '無法顯示這個區塊。', retry: '重試',
  sources: '來源', updated: '更新時間', contents: '目錄', pageBreak: '分頁', chartData: '圖表資料',
  previous: '上一頁', next: '下一頁', unavailable: '無法預覽', invalidCard: '這張卡片包含無效資料。',
  annotations: '留言', addComment: '新增留言', reply: '回覆', resolve: '標記為已解決', reopen: '重新開啟',
  edit: '編輯', remove: '刪除', removeComment: '刪除這則留言？', dismiss: '關閉', cancel: '取消',
  save: '儲存', comment: '留言', commentFailed: '無法儲存這則留言。', resolved: '已解決',
  anchorMoved: '已移到其他區塊', anchorEdited: '原文已變更', anchorOrphaned: '找不到原始位置',
  suggested: '建議修改', accept: '接受', reject: '拒絕', deleted: '移除', inserted: '新增',
  unchanged: '這則建議沒有變更。', notFound: '找不到原文。',
  ambiguous: '原文出現在多個位置。', overlap: '這則建議與另一項變更重疊。',
  unsupported: '這類區塊無法顯示修訂標記。', fields: '欄位', unfilled: '未填', filled: '已填',
  linked: '已連結', done: '已勾選', notDone: '未勾選',
};

export function readerLabels(locale?: string, overrides?: Partial<typeof englishLabels>): typeof englishLabels {
  return { ...(/^zh(?:[-_](?:tw|hant|hk|mo))(?:[-_]|$)/i.test(locale ?? '') ? traditionalChinese : englishLabels), ...overrides };
}

const light: NativeEditorTheme = {
  mode: 'light', background: '#ffffff', surface: '#f6f6fa', border: '#dcdce7', text: '#202033', muted: '#5a5970',
  accent: '#5634ad', warning: '#8a5b06', danger: '#aa283f', positive: '#126b48', annotation: '#fff0b0', field: '#e5ddff',
};
const dark: NativeEditorTheme = {
  mode: 'dark', background: '#181823', surface: '#252536', border: '#484860', text: '#f1f1fc', muted: '#c0bfd2',
  accent: '#c4b2ff', warning: '#ffd38b', danger: '#ff9bad', positive: '#8bdfb5', annotation: '#63531b', field: '#493973',
};

export function resolveReaderTheme(system: 'light' | 'dark' | null | undefined, requested?: NativeEditorTheme['mode'] | Partial<NativeEditorTheme>): NativeEditorTheme {
  const mode = typeof requested === 'string' ? requested : requested?.mode ?? system;
  const palette = mode === 'dark' ? dark : light;
  return typeof requested === 'object' ? { ...palette, ...requested } : palette;
}

export function readerTime(value: string, locale?: string, timeZone?: string): string {
  if (!locale && !timeZone) return value;
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}),
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export type ReaderRow = { block: Block; depth: number };
export function readerRows(document: ResearchDocument, folds: ReadonlyMap<string, boolean>): ReaderRow[] {
  const rows: ReaderRow[] = [];
  const children = new Map<string, { visible: boolean; depth: number }>();
  for (const block of orderedBlocks(document)) {
    const parent = block.parentId === null ? undefined : children.get(block.parentId);
    const depth = parent?.depth ?? 0;
    const visible = parent?.visible ?? true;
    if (visible) rows.push({ block, depth });
    const open = block.content.type !== 'toggle' || (folds.get(block.id) ?? block.content.open);
    children.set(block.id, { depth: depth + 1, visible: visible && open });
  }
  return rows;
}

export type ReaderAnnotations = Map<string | null, { record: AnnotationRecord; parts: LocatedPart[] }[]>;
export type ReaderFields = Map<string | null, { record: FieldRecord; place: FieldPlace }[]>;

export function annotationAnchors(document: ResearchDocument, records: readonly AnnotationRecord[]): ReaderAnnotations {
  const result: ReaderAnnotations = new Map();
  for (const record of records) {
    if (record.documentId !== document.id) continue;
    const locations = new Map<string | null, LocatedPart[]>();
    for (const part of locateAnnotation(document, record)) {
      const group = part.blockId ?? null;
      const parts = locations.get(group);
      if (parts) parts.push(part);
      else locations.set(group, [part]);
    }
    for (const [id, parts] of locations) {
      const entry = { record, parts };
      const entries = result.get(id);
      if (entries) entries.push(entry);
      else result.set(id, [entry]);
    }
  }
  return result;
}

/** Keep the selected thread open when its anchor moves to another block or the detached list. */
export function findAnnotationThread(anchors: ReaderAnnotations, blockId: string | null, threadId: string | undefined) {
  if (threadId === undefined) return;
  const nearby = anchors.get(blockId)?.find(note => note.record.id === threadId);
  if (nearby) return nearby;
  for (const [anchorId, notes] of anchors) {
    if (anchorId === blockId) continue;
    const moved = notes.find(note => note.record.id === threadId);
    if (moved) return moved;
  }
}

export function fieldAnchors(document: ResearchDocument, records: readonly FieldRecord[]): ReaderFields {
  const relevant = records.filter(record => record.documentId === document.id);
  const locations = locateFields(document, relevant);
  const result: ReaderFields = new Map();
  for (const record of relevant) {
    const place = locations.get(record.id);
    if (!place) continue;
    const id = place.blockId ?? null;
    const entry = { record, place };
    const entries = result.get(id);
    if (entries) entries.push(entry);
    else result.set(id, [entry]);
  }
  return result;
}

type Mark = { start: number; end: number; kind: 'annotation' | 'field' };
type Range = Pick<Mark, 'start' | 'end'>;
/** Core sidecars store ranges with whitespace collapsed. Convert to UTF-16 offsets for RN text. */
export function rawRange(text: string, start: number, end: number): Range | undefined {
  if (start < 0 || start >= end) return undefined;
  const units = text.matchAll(/\s+|\S/gu);
  let normalized = 0;
  let rawStart: number | undefined;
  for (const unit of units) {
    const width = /^\s/u.test(unit[0]) ? 1 : unit[0].length;
    const next = normalized + width;
    if (rawStart === undefined && start < next) rawStart = unit.index + (width === 1 ? 0 : start - normalized);
    if (end <= next && rawStart !== undefined)
      return { start: rawStart, end: unit.index + (width === 1 ? unit[0].length : end - normalized) };
    normalized = next;
  }
  return undefined;
}

export function blockMarks(block: Block, annotations: NonNullable<ReturnType<ReaderAnnotations['get']>> = [], fields: NonNullable<ReturnType<ReaderFields['get']>> = []): Mark[] {
  const text = blockText(block);
  const marks: Mark[] = [];
  const add = (start: number | undefined, end: number | undefined, kind: Mark['kind']): void => {
    if (start === undefined || end === undefined) return;
    const range = rawRange(text, start, end);
    if (range) marks.push({ ...range, kind });
  };
  for (const item of annotations) {
    if (item.record.status === 'open') for (const part of item.parts) add(part.start, part.end, 'annotation');
  }
  for (const { place } of fields) add(place.start, place.end, 'field');
  return marks;
}

export function markedRuns(runs: readonly InlineRun[], marks: readonly Mark[], offset: number): { run: InlineRun; mark?: Mark['kind'] }[] {
  if (!marks.length) return runs.map(run => ({ run }));
  const result: { run: InlineRun; mark?: Mark['kind'] }[] = [];
  for (const run of runs) {
    const end = offset + run.text.length;
    const active = marks.filter(mark => mark.end > offset && mark.start < end);
    const bounds = new Set([offset, end]);
    for (const mark of active) {
      bounds.add(Math.max(mark.start, offset));
      bounds.add(Math.min(mark.end, end));
    }
    const positions = [...bounds].sort((a, b) => a - b);
    for (let index = 1; index < positions.length; index++) {
      const from = positions[index - 1]!, to = positions[index]!;
      const mark = active.find(candidate => candidate.kind === 'field' && candidate.start <= from && candidate.end >= to)
        ?? active.find(candidate => candidate.start <= from && candidate.end >= to);
      result.push({
        run: { ...run, text: run.text.slice(from - offset, to - offset) },
        ...(mark ? { mark: mark.kind } : {}),
      });
    }
    offset = end;
  }
  return result;
}

/** A host opt-in can load HTTPS DNS names. Literal addresses and internal names are excluded. */
export function publicAssetUrl(value: string): string | null {
  const url = safeUrl(value, { httpsOnly: true });
  if (!url) return null;
  // React Native's URL parser does not normalize legacy numeric IPv4 forms.
  // Pin the original authority to DNS labels with a non-numeric final label.
  const match = /^https:\/\/([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)\.?(?::[0-9]{1,5})?(?=[/?#]|$)/u.exec(value);
  const host = match?.[1];
  if (!host || !/\.[a-z][a-z0-9-]*$/iu.test(host)) return null;
  if (/\.(?:localhost|local|internal|intranet|lan|home|test|invalid|example|onion|arpa)$/iu.test(host)) return null;
  return url;
}
