// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { FIELD_KINDS, FIELD_LIMITS, type FieldBox, type FieldBoxOptions, type FieldInput, type FieldKind, type FieldRecord, type FieldResult, type FieldSkip, type FieldWrite, type FieldWriteCondition } from './fields-types.js';
import { clip, cloneUnits, collapse, guessFieldKind, hitsOf, locateFields, overlaps, placeFields, rawSpan, spliceUnit, unitsOf, viewOf, withUnits, type Hit } from './fields-text.js';
import { withHints } from './issues.js';
import { getBlock } from './query.js';
import { copySidecar } from './sidecar-copy.js';
import type { ReportService } from './service.js';
import type { AsyncReportService } from './store.js';
import type { Actor, EditorIssue, Operation, ResearchDocument } from './types.js';

const conflict: EditorIssue['code'] = 'conflict';
const bad = (message: string, hint: string, path?: string, code: EditorIssue['code'] = 'validation'): { ok: false; issues: EditorIssue[] } => ({ ok: false, issues: [{ code, message, hint, ...(path ? { path } : {}) }] });
const isActor = (value: unknown): value is Actor => typeof value === 'object' && value !== null && typeof (value as Actor).id === 'string' && ['human', 'agent', 'system'].includes((value as Actor).kind);
const GROUP = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

function wellFormed(value: unknown): value is FieldRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.documentId === 'string' && typeof r.label === 'string' && FIELD_KINDS.includes(r.kind as FieldKind) && typeof r.blockId === 'string'
    && typeof r.quote === 'string' && r.quote !== '' && typeof r.blank === 'string' && typeof r.value === 'string' && typeof r.linked === 'boolean' && (r.group === undefined || typeof r.group === 'string')
    && isActor(r.createdBy) && typeof r.createdAt === 'string' && typeof r.updatedAt === 'string';
}
let counter = 0;
const randomId = (prefix: string): string => {
  const uuid = (globalThis.crypto as { randomUUID?: () => string } | undefined)?.randomUUID?.();
  return `${prefix}_${uuid ? uuid.replace(/-/g, '').slice(0, 12) : `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`}`;
};

type Draft = Map<string, FieldRecord>;
const cloneDraft = (records: ReadonlyMap<string, FieldRecord>): Draft => new Map([...records].map(([id, record]) => [id, copySidecar(record)]));
const followers = (draft: Draft, group: string | undefined): FieldRecord[] => (group === undefined ? [] : [...draft.values()].filter(record => record.group === group && record.linked));
function sameField(a: FieldRecord, b: FieldRecord | undefined): boolean {
  return !!b && a.id === b.id && a.documentId === b.documentId && a.updatedAt === b.updatedAt && a.blockId === b.blockId && a.quote === b.quote
    && a.prefix === b.prefix && a.suffix === b.suffix && a.blank === b.blank && a.value === b.value && a.group === b.group && a.linked === b.linked;
}

function fieldConflict(records: ReadonlyMap<string, FieldRecord>, condition?: FieldWriteCondition): { ok: false; issues: EditorIssue[] } | undefined {
  if (!condition) return;
  const { field, groupMembers } = condition;
  const unchanged = sameField(field, records.get(field.id));
  if (unchanged && !groupMembers) return;
  if (unchanged && groupMembers) {
    const members = [...records.values()].filter(record => record.group === field.group);
    if (members.length === groupMembers.length && groupMembers.every(member => sameField(member, records.get(member.id)))) return;
  }
  return { ok: false, issues: [{ code: conflict, blockId: field.blockId, message: 'The field changed while it was open. Close it and review the current value before editing again.' }] };
}
const around = (norm: string, start: number, end: number): { prefix?: string; suffix?: string } => {
  const prefix = norm.slice(Math.max(0, start - FIELD_LIMITS.context), start), suffix = norm.slice(end, end + FIELD_LIMITS.context);
  return { ...(prefix ? { prefix } : {}), ...(suffix ? { suffix } : {}) };
};
type Written = { revision: number; changed: string[]; skipped: FieldSkip[] };

/** The box for one document. Pass the same service to the transport, so the fields and the document agree. */
export function createFieldBox(service: ReportService | AsyncReportService, options: FieldBoxOptions = {}): FieldBox {
  const maxRecords = options.maxRecords ?? FIELD_LIMITS.maxRecords;
  if (!Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 100_000) throw new TypeError('maxRecords must be a whole number from 1 to 100000.');
  const now = options.now ?? (() => new Date().toISOString()), newId = options.newId ?? (() => randomId('fld'));
  let records = new Map<string, FieldRecord>();
  const listeners = new Set<() => void>();
  for (const entry of options.initial ?? []) if (wellFormed(entry)) records.set(entry.id, copySidecar(entry));
  const changed = (): void => { for (const listener of [...listeners]) { try { listener(); } catch { /* a listener cannot break a change */ } } };
  // One write at a time: each reads the document, plans, applies and then updates the records, which must not interleave.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(task: () => Promise<T>): Promise<T> => { const run = queue.then(task, task); queue = run.catch(() => undefined); return run; };
  const missing = (id: string) => bad(`No field "${id}".`, 'list_fields shows the ones that exist. A restarted server forgets fields it did not save.', 'input.fieldId', 'not-found');
  const copy = copySidecar;
  const read = async (): Promise<ResearchDocument> => service.read();
  const clean = (value: unknown, max: number, path: string, what: string, allowEmpty = false): { ok: true; value: string } | { ok: false; issues: EditorIssue[] } => {
    if (typeof value !== 'string') return bad(`${what} must be text.`, 'Send a string.', path);
    const result = collapse(value);
    if (!result && !allowEmpty) return bad(`${what} cannot be empty.`, 'Write it in a few words.', path);
    if (result.length > max) return bad(`${what} is ${result.length} characters; the limit is ${max}.`, 'Shorten it.', path);
    return { ok: true, value: result };
  };

  /**
   * Writes `changes` (field id to the value it should have, `''` = back to the blank) into the document and into `draft`. Fields in
   * `required` must be placeable or nothing happens; any other that cannot be placed is unlinked and reported. Does the one apply.
   */
  async function commit(draft: Draft, document: ResearchDocument, changes: ReadonlyMap<string, string>, required: ReadonlySet<string>, actor: Actor): Promise<FieldResult<Written>> {
    const byBlock = new Map<string, FieldRecord[]>();
    for (const id of changes.keys()) { const record = draft.get(id); if (record) byBlock.set(record.blockId, [...(byBlock.get(record.blockId) ?? []), record]); }
    const operations: Operation[] = [], skipped: FieldSkip[] = [];
    const rewritten: { record: FieldRecord; quote: string; prefix?: string; suffix?: string }[] = [], reanchored: { record: FieldRecord; prefix?: string; suffix?: string }[] = [], unlinked: FieldRecord[] = [];
    const lost = (record: FieldRecord, why: string, hint: string) => bad(`The field "${record.label}" ${why}.`, hint, `fieldId:${record.id}`, conflict);
    for (const [blockId, targets] of byBlock) {
      const block = getBlock(document, blockId), units = block ? unitsOf(block.content) : null;
      if (!block || !units) {
        for (const record of targets) {
          if (required.has(record.id)) return lost(record, block ? `is in a ${block.content.type} block, which cannot hold a field` : `is in a block that no longer exists (${blockId})`, 'Delete the field and define it again on the words that are there now.');
          skipped.push({ fieldId: record.id, label: record.label, reason: block ? 'its block cannot hold a field' : 'its block is gone' }); unlinked.push(record);
        }
        continue;
      }
      const view = viewOf(units), inBlock = [...draft.values()].filter(record => record.blockId === blockId), places = placeFields(view.norm, inBlock);
      const edits: { record: FieldRecord; start: number; end: number; to: string }[] = [];
      for (const record of targets) {
        const place = places.get(record.id), to = changes.get(record.id)!, next = to === '' ? record.blank : to;
        if (!place) {
          if (required.has(record.id)) return lost(record, 'has lost its place: the words it was on were edited or removed', 'Delete the field and define it again on the words that are there now, or fill the words by hand.');
          skipped.push({ fieldId: record.id, label: record.label, reason: 'its words were edited or removed' }); unlinked.push(record); continue;
        }
        if (view.norm.slice(place.start, place.end) === next && record.value === to) continue;
        edits.push({ record, start: place.start, end: place.end, to });
      }
      if (edits.length === 0) continue;
      const work = cloneUnits(view.units);
      for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
        const span = rawSpan(view, edit.start, edit.end);
        if (!span) return lost(edit.record, 'runs across two paragraphs, list items or table cells, so it cannot be filled', 'Define the field again on a blank that is inside one paragraph or cell.');
        work[span.unit] = spliceUnit(work[span.unit]!, span.start, span.end, edit.to === '' ? edit.record.blank : edit.to);
      }
      operations.push({ type: 'updateBlock', blockId, expectedVersion: block.version, content: withUnits(block.content, work) });
      // Where every field of the block is after the edit: the words moved by what the edits before them added or took away.
      const after = viewOf(work).norm, edited = new Map(edits.map(edit => [edit.record.id, edit]));
      let shift = 0;
      for (const entry of inBlock.flatMap(record => { const place = places.get(record.id); return place ? [{ record, place }] : []; }).sort((a, b) => a.place.start - b.place.start)) {
        const edit = edited.get(entry.record.id), start = entry.place.start + shift, quote = edit ? (edit.to === '' ? entry.record.blank : edit.to) : entry.record.quote;
        if (edit) shift += quote.length - (entry.place.end - entry.place.start);
        const near = after.slice(start, start + quote.length) === quote ? around(after, start, start + quote.length) : {};
        if (edit) rewritten.push({ record: entry.record, quote, ...near }); else reanchored.push({ record: entry.record, ...near });
      }
    }
    let revision = document.revision;
    if (operations.length > 0) {
      const result = await service.apply({ id: `fields-${newId()}`, actor, baseRevision: document.revision, operations });
      if (!result.ok) return { ok: false, issues: withHints(result.issues) };
      revision = result.document.revision;
    }
    const at = now(), changedIds: string[] = [];
    const anchor = (record: FieldRecord, near: { prefix?: string; suffix?: string }): void => {
      if (near.prefix === undefined) delete record.prefix; else record.prefix = near.prefix;
      if (near.suffix === undefined) delete record.suffix; else record.suffix = near.suffix;
    };
    for (const entry of rewritten) {
      entry.record.value = changes.get(entry.record.id)!; entry.record.quote = entry.quote; entry.record.updatedAt = at; entry.record.updatedBy = copy(actor);
      anchor(entry.record, entry); changedIds.push(entry.record.id);
    }
    for (const entry of reanchored) anchor(entry.record, entry);
    for (const record of unlinked) { record.linked = false; record.updatedAt = at; }
    // The words already were that value, so nothing was written; the record still says what it holds.
    for (const [id, value] of changes) {
      const record = draft.get(id);
      if (record && !changedIds.includes(id) && !unlinked.includes(record) && record.value !== value) { record.value = value; record.updatedAt = at; record.updatedBy = copy(actor); changedIds.push(id); }
    }
    return { ok: true, value: { revision, changed: changedIds, skipped } };
  }

  const finish = (draft: Draft, written: Written, notes: string[], extra: string[] = []): FieldResult<FieldWrite> => {
    records = draft; changed();
    const ids = [...new Set([...written.changed, ...extra, ...written.skipped.map(skip => skip.fieldId)])];
    return { ok: true, value: { fields: ids.flatMap(id => { const record = records.get(id); return record ? [copy(record)] : []; }), revision: written.revision, skipped: written.skipped, notes } };
  };

  const box: FieldBox = {
    service,
    get: id => { const record = records.get(id); return record ? copy(record) : undefined; },
    list: filter => [...records.values()].filter(record => (filter?.filled === undefined || (record.value !== '') === filter.filled) && (!filter?.group || record.group === filter.group) && (!filter?.kind || record.kind === filter.kind) && (!filter?.blockId || record.blockId === filter.blockId)).map(copy),
    locate: document => locateFields(document, [...records.values()]),
    progress(document) {
      const places = locateFields(document, [...records.values()]), groups = new Map<string, FieldRecord[]>();
      let filled = 0, lost = 0;
      for (const record of records.values()) {
        if (record.value !== '') filled++;
        if (places.get(record.id)?.state !== 'ok') lost++;
        if (record.group) groups.set(record.group, [...(groups.get(record.group) ?? []), record]);
      }
      return {
        total: records.size, filled, empty: records.size - filled, lost,
        groups: [...groups].map(([group, members]) => ({ group, members: members.map(m => m.id), linked: members.filter(m => m.linked).map(m => m.id), value: members.find(m => m.linked && m.value !== '')?.value ?? '' })),
      };
    },
    define: (inputs, actor) => serial(async () => {
      if (!isActor(actor)) return bad('A field needs an author.', 'Pass the actor ({ id, kind }) that defines it.', 'actor');
      if (!Array.isArray(inputs) || inputs.length === 0) return bad('Nothing to define.', 'Give at least one field: { blockId, quote, label }.', 'fields');
      if (inputs.length > FIELD_LIMITS.batch) return bad(`At most ${FIELD_LIMITS.batch} fields per call.`, 'Split it into several calls.', 'fields');
      if (records.size + inputs.length > maxRecords) return bad(`There are already ${records.size} fields (limit ${maxRecords}).`, 'Delete fields you no longer need.', 'fields');
      const document = await read(), draft = cloneDraft(records), added: FieldRecord[] = [], notes: string[] = [], at = now();
      for (const [index, input] of inputs.entries()) {
        const path = `fields[${index}]`, label = clean(input.label, FIELD_LIMITS.label, `${path}.label`, 'The label');
        if (!label.ok) return label;
        const quote = clean(input.quote, FIELD_LIMITS.quote, `${path}.quote`, 'The quote');
        if (!quote.ok) return quote;
        if (input.kind !== undefined && !FIELD_KINDS.includes(input.kind)) return bad(`"${String(input.kind)}" is not a field kind.`, `Use one of: ${FIELD_KINDS.join(', ')}.`, `${path}.kind`);
        if (input.group !== undefined && !GROUP.test(input.group)) return bad(`"${input.group}" is not a group id.`, 'Use letters, digits and . _ : - (for example "party-a"), at most 64 characters.', `${path}.group`);
        const hint = input.hint === undefined ? undefined : clean(input.hint, FIELD_LIMITS.hint, `${path}.hint`, 'The hint', true);
        if (hint && !hint.ok) return hint;
        const blank = input.blank === undefined ? undefined : clean(input.blank, FIELD_LIMITS.blank, `${path}.blank`, 'The blank');
        if (blank && !blank.ok) return blank;
        const block = getBlock(document, input.blockId);
        if (!block) return bad(`There is no block "${input.blockId}".`, 'Read the document (outline or blocks) for the current block ids.', `${path}.blockId`, 'not-found');
        const units = unitsOf(block.content);
        if (!units) return bad(`A ${block.content.type} block cannot hold a field.`, 'Fields go in paragraphs, headings, lists, tables, quotes and callouts.', `${path}.blockId`);
        const view = viewOf(units), hits = hitsOf(view.norm, quote.value);
        if (hits.length === 0) return bad(`The block "${block.id}" does not contain "${clip(quote.value, 80)}".`, 'Copy the blank exactly as the block has it (find_blanks lists them); spaces and line breaks do not matter.', `${path}.quote`);
        const taken = [...placeFields(view.norm, [...draft.values()].filter(record => record.blockId === block.id)).values()].flatMap(place => (place ? [place] : []));
        let hit: Hit | undefined;
        if (input.occurrence !== undefined) {
          if (!Number.isSafeInteger(input.occurrence) || input.occurrence < 1) return bad('occurrence is a whole number from 1.', 'Count the occurrences of the quote in the block from 1.', `${path}.occurrence`);
          hit = hits[input.occurrence - 1];
          if (!hit) return bad(`The quote occurs ${hits.length} time(s) in the block, not ${input.occurrence}.`, `Use an occurrence from 1 to ${hits.length}.`, `${path}.occurrence`);
          if (taken.some(place => overlaps(place, hit!))) return bad('That occurrence is already a field.', 'Pick another occurrence, or fill the field that is there.', `${path}.occurrence`);
        } else {
          hit = hits.find(candidate => !taken.some(place => overlaps(place, candidate)));
          if (!hit) return bad(`Every occurrence of "${clip(quote.value, 40)}" in the block is already a field.`, 'list_fields shows them.', `${path}.quote`);
        }
        if (!rawSpan(view, hit.start, hit.end)) return bad('The quote runs across two paragraphs, list items or table cells.', 'A field has to be inside one paragraph or cell.', `${path}.quote`);
        const filled = input.filled === true, id = newId();
        draft.set(id, {
          id, documentId: document.id, label: label.value, kind: input.kind ?? guessFieldKind(label.value), ...(hint && hint.value ? { hint: hint.value } : {}),
          blockId: block.id, quote: quote.value, ...around(view.norm, hit.start, hit.end),
          blank: blank?.value ?? (filled ? `［${label.value}］` : quote.value), value: filled ? quote.value : '', ...(input.group ? { group: input.group } : {}), linked: input.linked ?? true,
          createdBy: copy(actor), createdAt: at, updatedAt: at,
        });
        added.push(draft.get(id)!);
      }
      // A new field that joins a group follows it: it takes the group's value, or the group takes the one it brings.
      const changes = new Map<string, string>();
      for (const group of new Set(added.flatMap(record => (record.group && record.linked ? [record.group] : [])))) {
        const members = followers(draft, group), settled = members.find(member => !added.includes(member) && member.value !== '')?.value;
        const wanted = settled ?? added.find(record => record.group === group && record.linked && record.value !== '')?.value ?? '';
        for (const member of members) {
          if (member.value === wanted) continue;
          if (added.includes(member) && member.value !== '' && wanted !== '') { member.linked = false; notes.push(`"${member.label}" already reads "${member.value}" but its group "${group}" says "${wanted}", so it was added unlinked. link_fields with a value joins them.`); continue; }
          changes.set(member.id, wanted);
        }
      }
      const result = await commit(draft, document, changes, new Set(added.map(record => record.id)), actor);
      if (!result.ok) return result;
      return finish(draft, result.value, notes, added.map(record => record.id));
    }),
    fill: (values, actor, fillOptions) => serial(async () => {
      if (!isActor(actor)) return bad('Filling needs an actor.', 'Pass the actor ({ id, kind }) that does it.', 'actor');
      if (!Array.isArray(values) || values.length === 0) return bad('Nothing to fill.', 'Give at least one { fieldId, value }.', 'values');
      if (values.length > FIELD_LIMITS.batch) return bad(`At most ${FIELD_LIMITS.batch} fields per call.`, 'Split it into several calls.', 'values');
      const document = await read(), stale = fieldConflict(records, fillOptions?.ifUnchanged);
      if (stale) return stale;
      const draft = cloneDraft(records), changes = new Map<string, string>(), required = new Set<string>(), notes: string[] = [], at = now();
      // Unlink the ones that ask to be alone first, so the order of the list never changes the outcome.
      for (const entry of values) {
        const record = draft.get(entry?.fieldId);
        if (record && entry.alone === true && record.group && record.linked) { record.linked = false; record.updatedAt = at; notes.push(`"${record.label}" was unlinked from "${record.group}" to be filled by itself.`); }
      }
      for (const [index, entry] of values.entries()) {
        const path = `values[${index}]`, record = draft.get(entry.fieldId);
        if (!record) return missing(entry.fieldId);
        const value = clean(entry.value, FIELD_LIMITS.value, `${path}.value`, 'The value', true);
        if (!value.ok) return value;
        for (const target of record.group && record.linked ? followers(draft, record.group) : [record]) {
          const before = changes.get(target.id);
          if (before !== undefined && before !== value.value) return bad(`"${target.label}" is given two different values: "${before}" and "${value.value}".`, 'Linked fields hold one value. Give one value for the group, or pass alone: true for the one that differs.', `${path}.value`, conflict);
          changes.set(target.id, value.value);
        }
        required.add(record.id);
      }
      const result = await commit(draft, document, changes, required, actor);
      if (!result.ok) return result;
      return finish(draft, result.value, notes);
    }),
    link: (fieldIds, actor, linkOptions = {}) => serial(async () => {
      if (!isActor(actor)) return bad('Linking needs an actor.', 'Pass the actor ({ id, kind }) that does it.', 'actor');
      if (!Array.isArray(fieldIds) || fieldIds.length === 0) return bad('Name the fields.', 'Give field ids from list_fields.', 'fieldIds');
      if (fieldIds.length > FIELD_LIMITS.batch) return bad(`At most ${FIELD_LIMITS.batch} fields per call.`, 'Split it into several calls.', 'fieldIds');
      const document = await read(), stale = fieldConflict(records, linkOptions.ifUnchanged);
      if (stale) return stale;
      const draft = cloneDraft(records), chosen: FieldRecord[] = [];
      for (const id of fieldIds) { const record = draft.get(id); if (!record) return missing(id); if (!chosen.includes(record)) chosen.push(record); }
      const at = now(), notes: string[] = [];
      if (linkOptions.linked === false) {
        for (const record of chosen) {
          if (record.group === undefined) notes.push(`"${record.label}" is in no group, so there is nothing to unlink.`);
          else if (record.linked) { record.linked = false; record.updatedAt = at; record.updatedBy = copy(actor); }
        }
        return finish(draft, { revision: document.revision, changed: [], skipped: [] }, notes, chosen.map(record => record.id));
      }
      if (linkOptions.group !== undefined && !GROUP.test(linkOptions.group)) return bad(`"${linkOptions.group}" is not a group id.`, 'Use letters, digits and . _ : - (for example "party-a"), at most 64 characters.', 'group');
      const group = linkOptions.group ?? chosen.find(record => record.group)?.group ?? randomId('grp');
      if (chosen.length < 2 && !followers(draft, group).some(member => !chosen.includes(member))) return bad('Linking needs at least two fields.', 'Name two or more fields, or a group that already has members.', 'fieldIds');
      for (const record of chosen) { record.group = group; record.linked = true; record.updatedAt = at; record.updatedBy = copy(actor); }
      const members = followers(draft, group), distinct = [...new Set(members.map(member => member.value).filter(value => value !== ''))];
      let value: string;
      if (linkOptions.value !== undefined) { const cleaned = clean(linkOptions.value, FIELD_LIMITS.value, 'value', 'The value', true); if (!cleaned.ok) return cleaned; value = cleaned.value; }
      else if (distinct.length > 1) return bad(`These fields hold different values: ${distinct.map(item => `"${clip(item, 40)}"`).join(', ')}.`, 'Pass value to choose the one they all take (or "" to clear them), or leave the one that differs unlinked.', 'value', conflict);
      else value = distinct[0] ?? '';
      const changes = new Map<string, string>();
      for (const member of members) if (member.value !== value) changes.set(member.id, value);
      const result = await commit(draft, document, changes, new Set(chosen.map(record => record.id)), actor);
      if (!result.ok) return result;
      return finish(draft, result.value, notes, chosen.map(record => record.id));
    }),
    remove(fieldIds) {
      const removed: string[] = [];
      for (const id of fieldIds ?? []) if (records.delete(id)) removed.push(id);
      if (removed.length) changed();
      return { ok: true, value: { removed } };
    },
    clear() { if (records.size) { records = new Map(); changed(); } },
    merge(incoming, mergeOptions) {
      const result = { added: 0, updated: 0, removed: 0 }, seen = new Set<string>();
      for (const entry of incoming ?? []) {
        if (!wellFormed(entry)) continue;
        seen.add(entry.id);
        const local = records.get(entry.id);
        if (!local) { if (records.size >= maxRecords) continue; records.set(entry.id, copySidecar(entry)); result.added++; }
        else if (Date.parse(entry.updatedAt) > Date.parse(local.updatedAt)) { records.set(entry.id, copySidecar(entry)); result.updated++; }
      }
      if (mergeOptions?.prune) for (const id of [...records.keys()]) if (!seen.has(id)) { records.delete(id); result.removed++; }
      if (result.added || result.updated || result.removed) changed();
      return result;
    },
    snapshot: () => [...records.values()].map(copy),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
  return box;
}
