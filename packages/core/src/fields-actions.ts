// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { AgentActionContext, AgentActionResult } from './actions.js';
import { FIELD_KINDS, FIELD_LIMITS, type FieldBox, type FieldInput, type FieldKind, type FieldPlace, type FieldRecord, type FieldResult, type FieldWrite } from './fields-types.js';
import { scanBlanks } from './fields-text.js';
import { InputIssue, check, plainCopy, type Schema } from './input-check.js';
import { withHints } from './issues.js';
import type { ReportService } from './service.js';
import type { TransportAction } from './transport-actions.js';
import type { Actor, EditorIssue, ResearchDocument } from './types.js';

const idS: Schema = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$', description: 'Letters, digits and . _ : - ; starts with a letter or digit.' };
const groupS: Schema = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$', description: 'A link group of your choosing, for example "party-a" or "monthly-fee". Fields with the same group and linked: true are always one value.' };
const objectOf = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: 'object', properties, required, additionalProperties: false });
const failure = (revision: number, issues: EditorIssue[]): AgentActionResult => ({ ok: false, issues: withHints(issues), currentRevision: revision });
const revisionOf = async (box: FieldBox): Promise<number> => { try { return (await box.service.read()).revision; } catch { return 0; } };
const prepare = (schema: Schema, input: unknown): Record<string, unknown> => {
  const value = plainCopy(input ?? {}, 'input');
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new InputIssue({ code: 'validation', message: 'Input must be a JSON object.', hint: 'Send the arguments as an object.', path: 'input' });
  check(schema, value, 'input');
  return value as Record<string, unknown>;
};
const invalid = (revision: number, error: unknown): AgentActionResult => failure(revision, [error instanceof InputIssue ? error.issue : { code: 'validation', message: 'The action could not be completed safely.', hint: 'Check the input against the action schema and retry.' }]);

/** One field as an agent reads it. */
function describeField(record: FieldRecord, place: FieldPlace | undefined): Record<string, unknown> {
  return {
    fieldId: record.id, label: record.label, kind: record.kind, filled: record.value !== '', value: record.value,
    ...(record.group ? { group: record.group, linked: record.linked } : {}),
    ...(record.hint ? { hint: record.hint } : {}),
    blockId: place?.blockId ?? record.blockId, text: record.quote, blank: record.blank, state: place?.state ?? 'orphaned',
    ...(place?.state === 'edited' ? { note: 'The words this field was on were edited, so it cannot be filled. Delete it and define it again on the words that are there.' } : place?.state === 'orphaned' ? { note: 'The block is gone.' } : {}),
  };
}

/**
 * `find_blanks`, `list_fields`, `define_fields`, `fill_fields`, `link_fields` and `delete_fields` for a box, to pass to a transport in
 * its `actions` list:
 *
 *     const box = createFieldBox(service);
 *     createHttpHandler(service, { actions: [...AGENT_ACTIONS, ...fieldActions(box)] });
 *
 * An agent finds the blanks of a draft, names them, links the ones that stand for the same thing, and fills them from what the person
 * told it. Filling changes the document's text (one revision), so the writes need a document that can be edited. The actor of a call
 * is the author of the revision.
 */
export function fieldActions(box: FieldBox): readonly TransportAction[] { return fieldActionsFor(() => box); }

/** The same six actions for a host that serves several documents and keeps one box for each. */
export function fieldActionsFor(boxOf: (service: ReportService) => FieldBox): readonly TransportAction[] {
  const author = (contextOf: AgentActionContext): Actor => contextOf.actor ?? { id: 'agent', kind: 'agent' };
  const written = async (box: FieldBox, revision: number, result: FieldResult<FieldWrite>): Promise<AgentActionResult> => {
    if (!result.ok) return failure(revision, result.issues);
    const places = box.locate(await box.service.read());
    return {
      ok: true, revision: result.value.revision, count: result.value.fields.length, fields: result.value.fields.map(record => describeField(record, places.get(record.id))),
      ...(result.value.skipped.length ? { skipped: result.value.skipped, warning: 'Some linked fields could not follow because their words were edited or removed; they were unlinked and left as they are.' } : {}),
      ...(result.value.notes.length ? { notes: result.value.notes } : {}),
    };
  };
  const run = async (box: FieldBox, schema: Schema, input: unknown, task: (values: Record<string, unknown>, document: ResearchDocument) => Promise<AgentActionResult> | AgentActionResult): Promise<AgentActionResult> => {
    let values: Record<string, unknown>;
    try { values = prepare(schema, input); } catch (error) { return invalid(await revisionOf(box), error); }
    return task(values, await box.service.read());
  };

  const findBlanks: TransportAction = Object.freeze({
    name: 'find_blanks', title: 'Find the blanks to fill in',
    description: 'List the places in the document that look like a blank to fill in: a run of underscores (___), a bracketed prompt such as 【待填：金額】 or [請填寫具體工作內容] or [Insert client name], an empty bracket 【 】. Each has blockId, quote, occurrence (which one in the block when the same words repeat), a guessed label and kind, and the words around it. It is a heuristic: read the list, correct the labels, then call define_fields to turn them into fields (put blanks that stand for the same thing in one group). Blanks that are already fields are left out. Read-only.',
    access: 'read' as const, destructive: false, idempotent: true,
    inputSchema: objectOf({ blockId: { ...idS, description: 'Only this block.' }, limit: { type: 'integer', minimum: 1, maximum: FIELD_LIMITS.page }, offset: { type: 'integer', minimum: 0 } }),
    async run(service, input) {
      const box = boxOf(service);
      return run(box, this.inputSchema as Schema, input, (values, document) => {
        const all = scanBlanks(document, { fields: box.list(), ...(typeof values.blockId === 'string' ? { blockId: values.blockId } : {}) });
        const offset = (values.offset as number | undefined) ?? 0, limit = (values.limit as number | undefined) ?? FIELD_LIMITS.page, page = all.slice(offset, offset + limit);
        return { ok: true, revision: document.revision, total: all.length, offset, count: page.length, ...(offset + page.length < all.length ? { truncated: true } : {}), blanks: page };
      });
    },
  });
  const list: TransportAction = Object.freeze({
    name: 'list_fields', title: 'List the fields of the document',
    description: 'List the fields (named blanks) of the document: label, kind, whether it is filled and with what, its link group and whether it follows the group, and where it is now (state "ok", "edited" when someone rewrote the words it was on, "orphaned" when the block is gone). Also `progress` (how many are filled) and `groups` (which fields are linked and their shared value). Use it first to see what is still empty, and before filling to check which fields are linked. Filter with status ("empty" for what is left), group, kind, blockId or fieldId. Read-only.',
    access: 'read' as const, destructive: false, idempotent: true,
    inputSchema: objectOf({
      fieldId: { ...idS, description: 'Only this field.' }, status: { enum: ['all', 'empty', 'filled'], description: 'Default "all".' }, group: groupS, kind: { enum: [...FIELD_KINDS] }, blockId: idS,
      limit: { type: 'integer', minimum: 1, maximum: FIELD_LIMITS.page }, offset: { type: 'integer', minimum: 0 },
    }),
    async run(service, input) {
      const box = boxOf(service);
      return run(box, this.inputSchema as Schema, input, (values, document) => {
        const places = box.locate(document), progress = box.progress(document);
        if (typeof values.fieldId === 'string') {
          const record = box.get(values.fieldId);
          return record ? { ok: true, revision: document.revision, total: 1, offset: 0, count: 1, fields: [describeField(record, places.get(record.id))] } : failure(document.revision, [{ code: 'not-found', message: `No field "${values.fieldId}".`, path: 'input.fieldId', hint: 'list_fields without fieldId shows the ones that exist.' }]);
        }
        const status = (values.status as string | undefined) ?? 'all';
        const matching = box.list({ ...(status === 'all' ? {} : { filled: status === 'filled' }), ...(typeof values.group === 'string' ? { group: values.group } : {}), ...(typeof values.kind === 'string' ? { kind: values.kind as FieldKind } : {}), ...(typeof values.blockId === 'string' ? { blockId: values.blockId } : {}) });
        const offset = (values.offset as number | undefined) ?? 0, limit = (values.limit as number | undefined) ?? FIELD_LIMITS.page, page = matching.slice(offset, offset + limit);
        return { ok: true, revision: document.revision, total: matching.length, offset, count: page.length, ...(offset + page.length < matching.length ? { truncated: true } : {}), progress: { total: progress.total, filled: progress.filled, empty: progress.empty, lost: progress.lost }, groups: progress.groups, fields: page.map(record => describeField(record, places.get(record.id))) };
      });
    },
  });
  const define: TransportAction = Object.freeze({
    name: 'define_fields', title: 'Turn blanks into fields',
    description: 'Make blanks fields, so the person can fill them in the document and you can fill them with fill_fields. For each: blockId and the exact words of the blank as the block has them (quote; find_blanks gives both), a label that says what it is for ("定作人", "Monthly fee"), and kind (party, person, company, amount, number, date, address, phone, email, id, text; guessed from the label when left out). Blanks that stand for the same thing (every place the same party, company or amount appears) get the same group: filling one then fills them all, and a person can unlink one that should differ. When the same quote repeats in a block, give occurrence (1 = the first); left out, the first one that is not a field yet is used. Set filled: true for words that are already the answer and appear in several places (a company name used five times) so they can be changed together later; blank is what clearing puts back. A field that joins a group that has a value takes that value (the document changes). All or nothing. Returns the fieldIds.',
    access: 'write' as const, destructive: false, idempotent: false,
    inputSchema: objectOf({
      fields: {
        type: 'array', minItems: 1, maxItems: FIELD_LIMITS.batch,
        items: objectOf({
          blockId: { ...idS, description: 'The block the blank is in.' }, quote: { type: 'string', minLength: 1, maxLength: FIELD_LIMITS.quote, description: 'The blank, copied exactly (spaces and line breaks do not matter). It must be inside one paragraph, list item or table cell.' },
          occurrence: { type: 'integer', minimum: 1, description: 'Which occurrence of the quote in the block, from 1.' }, label: { type: 'string', minLength: 1, maxLength: FIELD_LIMITS.label, description: 'What the blank is for.' },
          kind: { enum: [...FIELD_KINDS] }, hint: { type: 'string', maxLength: FIELD_LIMITS.hint, description: 'A sentence for whoever fills it in.' }, group: groupS,
          linked: { type: 'boolean', description: 'Default true: follows its group.' }, filled: { type: 'boolean', description: 'The quote already is the value.' }, blank: { type: 'string', minLength: 1, maxLength: FIELD_LIMITS.blank, description: 'What to show while empty.' },
        }, ['blockId', 'quote', 'label']),
      },
    }, ['fields']),
    async run(service, input, contextOf: AgentActionContext = {}) {
      const box = boxOf(service);
      return run(box, this.inputSchema as Schema, input, async (values, document) => written(box, document.revision, await box.define(values.fields as FieldInput[], author(contextOf))));
    },
  });
  const fill: TransportAction = Object.freeze({
    name: 'fill_fields', title: 'Fill in fields',
    description: 'Fill fields with values (or "" to clear a field back to its blank). The value is written into the document text, so it is in every export. A field that is linked fills its whole group (all of them change together, in one revision); pass alone: true on an item to fill only that field, which also unlinks it from its group. Give many fields in one call when you know several answers. Take values from what the person told you or from the documents you read: never invent a name, number or amount, leave the field empty and ask. Tell the person what you filled. All or nothing; a field whose words were edited cannot be filled (state "edited" in list_fields).',
    access: 'write' as const, destructive: false, idempotent: true,
    inputSchema: objectOf({
      values: {
        type: 'array', minItems: 1, maxItems: FIELD_LIMITS.batch,
        items: objectOf({ fieldId: { ...idS, description: 'From list_fields or define_fields.' }, value: { type: 'string', maxLength: FIELD_LIMITS.value, description: 'The text to put in the blank, on one line. "" clears it.' }, alone: { type: 'boolean', description: 'Fill only this field and unlink it from its group.' } }, ['fieldId', 'value']),
      },
    }, ['values']),
    async run(service, input, contextOf: AgentActionContext = {}) {
      const box = boxOf(service);
      return run(box, this.inputSchema as Schema, input, async (values, document) => written(box, document.revision, await box.fill(values.values as { fieldId: string; value: string; alone?: boolean }[], author(contextOf))));
    },
  });
  const link: TransportAction = Object.freeze({
    name: 'link_fields', title: 'Link or unlink fields',
    description: 'Link fields that stand for the same thing, so that filling one fills them all (linked: true, the default): they join one group (group, or the one they already share, or a new one). If they hold different values, pass value to say which they all take. To make one field independent again, call it with linked: false: it keeps its group and its value, and can be linked back later. Does not change the words unless linking makes the values equal.',
    access: 'write' as const, destructive: false, idempotent: true,
    inputSchema: objectOf({
      fieldIds: { type: 'array', minItems: 1, maxItems: FIELD_LIMITS.batch, items: idS, description: 'The fields to link (two or more) or to unlink.' }, linked: { type: 'boolean', description: 'true (default) links, false unlinks.' }, group: groupS,
      value: { type: 'string', maxLength: FIELD_LIMITS.value, description: 'The value they all take when they differ; "" clears them.' },
    }, ['fieldIds']),
    async run(service, input, contextOf: AgentActionContext = {}) {
      const box = boxOf(service);
      return run(box, this.inputSchema as Schema, input, async (values, document) => written(box, document.revision, await box.link(values.fieldIds as string[], author(contextOf), { ...(values.linked === undefined ? {} : { linked: values.linked as boolean }), ...(typeof values.group === 'string' ? { group: values.group } : {}), ...(typeof values.value === 'string' ? { value: values.value } : {}) })));
    },
  });
  const remove: TransportAction = Object.freeze({
    name: 'delete_fields', title: 'Delete fields',
    description: 'Forget fields (their name, kind and links). The words stay in the document exactly as they are: a filled value stays filled and a blank stays a blank, they just stop being a field. Use it for a blank that was found by mistake, or to define a field again on new words.',
    access: 'write' as const, destructive: false, idempotent: true,
    inputSchema: objectOf({ fieldIds: { type: 'array', minItems: 1, maxItems: FIELD_LIMITS.batch, items: idS } }, ['fieldIds']),
    async run(service, input) {
      const box = boxOf(service);
      return run(box, this.inputSchema as Schema, input, (values, document) => {
        const ids = values.fieldIds as string[], result = box.remove(ids);
        return result.ok ? { ok: true, revision: document.revision, removed: result.value.removed, ...(result.value.removed.length < ids.length ? { duplicate: true } : {}) } : failure(document.revision, result.issues);
      });
    },
  });
  return Object.freeze([findBlanks, list, define, fill, link, remove]);
}
