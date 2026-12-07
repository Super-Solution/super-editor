// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { ReportService } from './service.js';
import type { AsyncReportService } from './store.js';
import type { Actor, EditorIssue, ResearchDocument } from './types.js';

/**
 * A field is a blank in a document that a person (or an agent) fills in: "定作人：___", "[Client name]", "【待填：金額】". Fields that stand
 * for the same thing (the same party, company, amount) can be **linked**, so filling one fills them all, and a person can unlink one that
 * should differ. Like an annotation, **a field lives in a `FieldBox` the host creates next to its service and is not part of
 * `ResearchDocument`**: the document format, the schemas, the Go and Python ports and every exporter are untouched. What the box knows
 * is where each blank is (a block and the words, found again by the words and what is around them) and what it was filled with.
 *
 * **Filling a field writes the value into the document's text** (one transaction, one revision, undoable), so every export (Word, PDF,
 * Markdown, HTML, text) carries the filled value, and an unfilled blank is exported as the blank it was. The box is in memory: save
 * `box.snapshot()` from `subscribe` and pass it back as `initial`. See docs/FIELDS.md.
 */
export const FIELD_KINDS = ['text', 'party', 'person', 'company', 'amount', 'number', 'date', 'address', 'phone', 'email', 'id'] as const;
/**
 * What a field stands for. Only a hint, for the person's input and for an agent: `party` is a contracting party named by role (甲方,
 * the client), `person` and `company` a named one, `id` a tax, registration or ID number. No kind validates the value.
 */
export type FieldKind = (typeof FIELD_KINDS)[number];
export const FIELD_LIMITS = Object.freeze({ label: 120, value: 2000, hint: 300, quote: 500, blank: 200, context: 32, batch: 100, maxRecords: 1000, page: 100, hits: 400 });

export type FieldRecord = {
  id: string;
  documentId: string;
  /** What the blank is for, in the document's own words: "定作人", "Monthly fee". */
  label: string;
  kind: FieldKind;
  /** A sentence for the person filling it in or for an agent ("the full name as on the registration"). */
  hint?: string;
  /** The block the blank is in. */
  blockId: string;
  /** The words that are this field in the document **now**: the value when filled, the blank otherwise. Whitespace collapsed. */
  quote: string;
  /** Up to `FIELD_LIMITS.context` characters before and after the quote, to tell apart words that occur more than once. */
  prefix?: string;
  suffix?: string;
  /** The words the field shows while empty (`___`, `【待填：金額】`); put back when the value is cleared. */
  blank: string;
  /** What it was filled with; `''` when empty. Linked fields of one group share it. */
  value: string;
  /** The link group. Fields with the same group that are `linked` always hold the same value. */
  group?: string;
  /** Whether this field follows its group. Default true. Unlinked, it keeps its group (to link back) but is filled by itself. */
  linked: boolean;
  createdBy: Actor;
  createdAt: string;
  updatedAt: string;
  updatedBy?: Actor;
};

/** Where a field is now: `ok` its words are in the block, `edited` the block is there but the words are not, `orphaned` the block is gone. */
export type FieldState = 'ok' | 'edited' | 'orphaned';
export type FieldPlace = {
  state: FieldState;
  blockId?: string;
  /** Range of the words in the block's normalized text (see `normalizeQuoteText`), when `ok`. */
  start?: number;
  end?: number;
};

export type BlankCandidate = {
  blockId: string;
  /** The blank as the block has it. */
  quote: string;
  /** Which occurrence of `quote` in the block this is (1 is the first); give it to `define_fields` when the same words occur more than once. */
  occurrence: number;
  /** A guess at what it is for, from the words around it. Rename it when it is wrong. */
  label: string;
  kind: FieldKind;
  /** The words just before and after, to recognise the place. */
  before: string;
  after: string;
};
export type ScanOptions = {
  patterns?: readonly RegExp[];
  /** Fields to leave out the places of (those already defined). */
  fields?: readonly FieldRecord[];
  blockId?: string;
};

export type FieldInput = {
  blockId: string;
  /** The blank's words as the block has them. */
  quote: string;
  /** Which occurrence of `quote` in the block (1 = first). Default: the first one that is not a field yet. */
  occurrence?: number;
  label: string;
  /** Default: guessed from the label. */
  kind?: FieldKind;
  hint?: string;
  /** Link group. Fields with the same group are filled together. Letters, digits and . _ : - */
  group?: string;
  /** Default true. */
  linked?: boolean;
  /** The words are already the answer (a name that appears in five places): the field starts filled with them, and `blank` is what clearing puts back. */
  filled?: boolean;
  /** What to show while empty. Default the quote itself, or `［label］` for a filled field. */
  blank?: string;
};
export type FieldResult<T> = { ok: true; value: T } | { ok: false; issues: EditorIssue[] };
/** Compare a field and, optionally, its complete group with the records at the time of a queued write. */
export type FieldWriteCondition = { field: FieldRecord; groupMembers?: readonly FieldRecord[] };
export type FieldSkip = { fieldId: string; label: string; reason: string };
export type FieldWrite = {
  /** The fields that changed, as they are now. */
  fields: FieldRecord[];
  /** The document revision after the change (unchanged when the document did not need to change). */
  revision: number;
  /** Fields that should have followed but could not (their words were edited or removed): they were unlinked and left alone. */
  skipped: FieldSkip[];
  /** Things the caller should know that were not errors. */
  notes: string[];
};
export type FieldFilter = { filled?: boolean; group?: string; kind?: FieldKind; blockId?: string };
export type FieldProgress = { total: number; filled: number; empty: number; lost: number; groups: { group: string; members: string[]; linked: string[]; value: string }[] };
export type FieldBoxOptions = {
  initial?: readonly FieldRecord[];
  /** Records at most. Default 1000. */
  maxRecords?: number;
  now?: () => string;
  newId?: () => string;
};
export interface FieldBox {
  readonly service: ReportService | AsyncReportService;
  get(id: string): FieldRecord | undefined;
  /** Copies of the records, in the order they were defined. */
  list(filter?: FieldFilter): FieldRecord[];
  /** Where each field is in `document`. */
  locate(document: Pick<ResearchDocument, 'blocks'>): Map<string, FieldPlace>;
  /** How much is filled in `document` (it says which fields lost their place) and how the link groups stand. */
  progress(document: Pick<ResearchDocument, 'blocks'>): FieldProgress;
  /** Make blanks into fields. All or nothing. A field that joins a group with a value takes it (the document changes). */
  define(inputs: readonly FieldInput[], actor: Actor): Promise<FieldResult<FieldWrite>>;
  /** Fill (or, with `''`, clear) fields. A linked field fills its whole group, unless `alone`: that unlinks it first. All or nothing. */
  fill(values: readonly { fieldId: string; value: string; alone?: boolean }[], actor: Actor, options?: { ifUnchanged?: FieldWriteCondition }): Promise<FieldResult<FieldWrite>>;
  /**
   * `linked: true` puts the fields in one group (`group`, or the group they share, or a new one) and makes them one value: if they hold
   * different values, `value` says which wins. `linked: false` unlinks them; they keep their group and their values.
   */
  link(fieldIds: readonly string[], actor: Actor, options?: { linked?: boolean; group?: string; value?: string; ifUnchanged?: FieldWriteCondition }): Promise<FieldResult<FieldWrite>>;
  /** Forget fields. The words stay in the document as they are. */
  remove(fieldIds: readonly string[]): FieldResult<{ removed: string[] }>;
  clear(): void;
  /** Take in records that changed somewhere else; a later `updatedAt` wins. With `prune` the incoming list is the whole truth. */
  merge(incoming: readonly FieldRecord[], options?: { prune?: boolean }): { added: number; updated: number; removed: number };
  snapshot(): FieldRecord[];
  subscribe(listener: () => void): () => void;
}
