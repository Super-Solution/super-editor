// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { b, createAnnotationBox, createDocument, createEditor, createFieldBox, createReportService, previewSuggestions, transaction, type Actor } from '@supersolutions/super-editor-core';
import { copySidecar } from '../packages/core/src/sidecar-copy.js';
import { applyBlockDraft, applyFieldDraft, draftText, formatDraft, openBlockDraft, openFieldDraft, replaceDraftText, selectionHasMark } from '../packages/bindings/react-native/src/edit-model.js';

const actor: Actor = { id: 'human-test', kind: 'human' };

test('native IME value changes keep emoji whole and preserve run styling and citations', () => {
  const result = replaceDraftText({
    type: 'paragraph',
    runs: [{ text: '本日 ', bold: true }, { text: '😀', italic: true, citationId: 'source' }, { text: '𠮷野家', code: true }],
  }, '本日 😁𠮷野家');
  assert.equal(draftText(result), '本日 😁𠮷野家');
  assert.deepEqual(result, {
    type: 'paragraph',
    runs: [{ text: '本日 ', bold: true }, { text: '😁', italic: true }, { text: '', citationId: 'source' }, { text: '𠮷野家', code: true }],
  });
});

test('native formatting aligns malformed selection offsets and toggles inline marks', () => {
  const initial = { type: 'paragraph' as const, runs: [{ text: 'A🙂B' }] };
  const selection = { start: 2, end: 3 };
  const bold = formatDraft(initial, selection, { kind: 'bold' });
  assert.deepEqual(bold, { type: 'paragraph', runs: [{ text: 'A' }, { text: '🙂', bold: true }, { text: 'B' }] });
  assert.equal(selectionHasMark(bold, selection, 'bold'), true);
  assert.deepEqual(formatDraft(bold, selection, { kind: 'bold' }), initial);
  const linked = formatDraft(bold, selection, { kind: 'link', href: 'https://example.test/' });
  const citation = formatDraft(linked, selection, { kind: 'citation', id: 'source' });
  assert.deepEqual(formatDraft(citation, selection, { kind: 'link' }), {
    type: 'paragraph',
    runs: [{ text: 'A' }, { text: '🙂', bold: true }, { text: '', citationId: 'source' }, { text: 'B' }],
  });
});

test('a native paragraph draft saves one guarded revision and can be undone', () => {
  const editor = createEditor(createDocument({ id: 'report', title: 'Report' }));
  const setup = transaction(editor, actor).insert([b.paragraph('summary', 'Before'), b.paragraph('other', 'Other')]).commit();
  assert(setup.ok);
  const draft = openBlockDraft(editor, actor, 'summary');
  assert(draft);
  const other = transaction(editor, actor).update('other', { type: 'paragraph', runs: [{ text: 'New elsewhere' }] }).commit();
  assert(other.ok);
  const save = applyBlockDraft(editor, { ...draft, content: replaceDraftText(draft.content, 'After 今回 👋') });
  assert(save.ok);
  assert.equal(save.document.revision, other.document.revision + 1);
  assert.equal(save.revision.operations[0]?.type, 'updateBlock');
  assert.equal(save.revision.rebasedFrom, setup.document.revision);
  assert.deepEqual(save.document.blocks[0]?.content, { type: 'paragraph', runs: [{ text: 'After 今回 👋' }] });
  const undo = editor.undo(actor, save.document.revision);
  assert(undo.ok);
  assert.deepEqual(undo.document.blocks[0]?.content, setup.document.blocks[0]?.content);
  assert.deepEqual(undo.document.blocks[1]?.content, other.document.blocks[1]?.content);
});

test('a newer block version refuses the native draft and leaves the current document intact', () => {
  const editor = createEditor(createDocument({ id: 'report', title: 'Report' }));
  transaction(editor, actor).insert(b.paragraph('summary', 'Original')).commit();
  const draft = openBlockDraft(editor, actor, 'summary');
  assert(draft);
  const updated = transaction(editor, actor).update('summary', { type: 'paragraph', runs: [{ text: 'Remote edit' }] }).commit();
  assert(updated.ok);
  const result = applyBlockDraft(editor, { ...draft, content: replaceDraftText(draft.content, 'My open draft') });
  assert(!result.ok);
  assert.equal(result.issues[0]?.code, 'conflict');
  assert.equal(editor.getSnapshot(), updated.document);
});

test('linked native fields fill together in one revision and refuse a stale draft', async () => {
  const editor = createEditor(createDocument({ id: 'report', title: 'Report' }));
  transaction(editor, actor).insert([b.paragraph('party', 'Party ___'), b.paragraph('signed', 'Signed by ___')]).commit();
  const box = createFieldBox(createReportService(editor));
  const defined = await box.define([
    { blockId: 'party', quote: '___', label: 'Party', group: 'party' },
    { blockId: 'signed', quote: '___', label: 'Signature', group: 'party' },
  ], actor);
  assert(defined.ok);
  const member = defined.value.fields[0];
  assert(member);
  const draft = openFieldDraft(box, member), revision = editor.getSnapshot().revision;
  const saved = await applyFieldDraft(box, draft, '山川設計', true, actor);
  assert(saved.ok);
  assert.equal(saved.value.revision, revision + 1);
  assert.deepEqual(box.list().map(field => field.value), ['山川設計', '山川設計']);
  const stale = await applyFieldDraft(box, draft, '舊草稿', true, actor);
  assert(!stale.ok);
  assert.equal(stale.issues[0]?.code, 'conflict');
  assert.equal(editor.getSnapshot().revision, saved.value.revision);
});

test('native field edits preserve a write already queued for the same group', async () => {
  const editor = createEditor(createDocument({ id: 'report', title: 'Report' }));
  transaction(editor, actor).insert([b.paragraph('party', 'Party ___'), b.paragraph('signed', 'Signed by ___')]).commit();
  const box = createFieldBox(createReportService(editor));
  const result = await box.define([
    { blockId: 'party', quote: '___', label: 'Party', group: 'party' },
    { blockId: 'signed', quote: '___', label: 'Signature', group: 'party', linked: false },
  ], actor);
  assert(result.ok);
  const [party, signature] = result.value.fields;
  assert(party && signature);
  const active = openFieldDraft(box, party), detached = openFieldDraft(box, signature);

  const queued = box.fill([{ fieldId: party.id, value: 'Another editor' }], actor);
  const fill = applyFieldDraft(box, active, 'Unsent draft', true, actor);
  const relink = applyFieldDraft(box, detached, 'Unsent relink', true, actor);

  const committed = await queued;
  assert(committed.ok);
  for (const stale of await Promise.all([fill, relink])) {
    assert(!stale.ok);
    assert.equal(stale.issues[0]?.code, 'conflict');
  }
  assert.equal(editor.getSnapshot().revision, committed.value.revision);
  assert.deepEqual(box.list().map(field => [field.value, field.linked]), [['Another editor', true], ['', false]]);
});

test('native sidecars and suggestion previews work without a global structured clone', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'structuredClone');
  Object.defineProperty(globalThis, 'structuredClone', { configurable: true, writable: true, value: undefined });
  try {
    const editor = createEditor(createDocument({ id: 'report', title: 'Report' }));
    transaction(editor, actor).insert(b.paragraph('summary', 'Party ___')).commit();
    const service = createReportService(editor), source = service.read();
    const preview = previewSuggestions(source, [{ id: 's1', quote: 'Party', replacement: 'Client' }]);
    assert.equal(preview.placements[0]?.status, 'shown');
    assert.notEqual(preview.document.blocks[0]?.content, source.blocks[0]?.content);
    const annotations = createAnnotationBox(service);
    const added = annotations.add(source, { author: actor, body: 'Check the party', parts: [{ blockId: 'summary', quote: 'Party' }] });
    assert(added.ok);
    const saved = annotations.snapshot();
    const restored = createAnnotationBox(service, { initial: saved });
    assert.deepEqual(restored.snapshot(), saved);
    assert.notEqual(restored.snapshot()[0]?.parts, saved[0]?.parts);
    const fields = createFieldBox(service);
    const defined = await fields.define([{ blockId: 'summary', quote: '___', label: 'Party' }], actor);
    assert(defined.ok);
    const field = defined.value.fields[0];
    assert(field);
    const filled = await fields.fill([{ fieldId: field.id, value: '山川工程' }], actor);
    assert(filled.ok);
    const reopenedEditor = createEditor(editor.getSnapshot());
    const reopenedFields = createFieldBox(createReportService(reopenedEditor), { initial: fields.snapshot() });
    const reopenedField = reopenedFields.get(field.id);
    assert(reopenedField);
    assert.equal(reopenedField.value, '山川工程');
    assert.equal(reopenedFields.locate(reopenedEditor.getSnapshot()).get(field.id)?.state, 'ok');
    const cleared = await applyFieldDraft(reopenedFields, openFieldDraft(reopenedFields, reopenedField), '', false, actor);
    assert(cleared.ok);
    assert.deepEqual(reopenedEditor.getSnapshot().blocks[0]?.content, source.blocks[0]?.content);

    const malformedExtra = { optional: undefined, number: NaN, items: new Array<unknown>(2) };
    malformedExtra.items[1] = undefined;
    const copied = copySidecar(malformedExtra);
    assert.equal(Object.hasOwn(copied, 'optional'), true);
    assert.equal(Number.isNaN(copied.number), true);
    assert.equal(Object.hasOwn(copied.items, '0'), false);
    assert.equal(Object.hasOwn(copied.items, '1'), true);
  } finally {
    if (original) Object.defineProperty(globalThis, 'structuredClone', original);
    else Reflect.deleteProperty(globalThis, 'structuredClone');
  }
});
