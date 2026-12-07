// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AGENT_ACTIONS, createDocument, createEditor, createFieldBox, createFormatRegistry, createReportService, fieldActions, guessFieldKind, locateFields, markdownExporter, normalizeQuoteText,
  placeFields, resolveActions, runTransportAction, scanBlanks, textFormatExporter, type Actor, type AgentActionResult, type FieldBox,
} from '../packages/core/src/index.js';
import { docxExporter } from '../packages/formats/docx/src/index.js';
import { readZip } from '../packages/formats/opc/src/index.js';
import { createHttpHandler } from '../backends/typescript/api/src/index.js';
import { createMcpDispatcher, listTools } from '../backends/typescript/mcp/src/index.js';

const agent = { id: 'drafting-agent', kind: 'agent' as const }, person = { id: 'zou', kind: 'human' as const };
const now = () => '2026-12-07T00:00:00.000Z';

/** A small contract: the party appears in a heading line, in a clause, in the signature table and in a list. */
const contract = () => {
  const editor = createEditor(createDocument({ id: 'contract', title: '承攬契約' }, { now }), { now });
  const seeded = editor.apply({
    id: 'seed', actor: { id: 'seed', kind: 'system' }, baseRevision: 0,
    operations: [
      { type: 'insertBlock', block: { id: 'title', parentId: null, citationIds: [], content: { type: 'heading', level: 1, text: '承攬契約' } } },
      { type: 'insertBlock', block: { id: 'parties', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '定作人：', bold: true }, { text: '___（以下簡稱甲方）' }, { text: '；承攬人：', bold: true }, { text: '___（以下簡稱乙方）' }] } } },
      { type: 'insertBlock', block: { id: 'scope', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '承攬範圍：' }, { text: '[請填寫具體工作內容]', italic: true }, { text: '。報酬為新臺幣【待填：報酬金額】元。' }] } } },
      { type: 'insertBlock', block: { id: 'duty', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '甲方（定作人）應於驗收後七日內給付報酬；定作人：___ 如逾期，乙方得催告。' }] } } },
      { type: 'insertBlock', block: { id: 'list', parentId: null, citationIds: [], content: { type: 'list', ordered: true, items: ['乙方：___ 負責交付', '簽約日期：___'] } } },
      { type: 'insertBlock', block: { id: 'sign', parentId: null, citationIds: [], content: { type: 'table', columns: ['定作人', '承攬人'], rows: [['簽章：___', '簽章：___']] } } },
      { type: 'insertBlock', block: { id: 'chart', parentId: null, citationIds: [], content: { type: 'divider' } } },
    ],
  });
  assert.equal(seeded.ok, true, JSON.stringify(seeded));
  const service = createReportService(createEditor(seeded.ok ? seeded.document : createDocument({ id: 'x', title: 'x' }), { now }));
  return { service, box: createFieldBox(service, { now }) };
};
const text = (service: { read(): { blocks: { id: string; content: unknown }[] } }, id: string): string => {
  const content = service.read().blocks.find(block => block.id === id)!.content as { runs?: { text: string }[]; items?: string[]; rows?: string[][]; text?: string };
  return content.runs ? content.runs.map(run => run.text).join('') : content.items ? content.items.join(' | ') : content.rows ? content.rows.map(row => row.join(' | ')).join(' / ') : content.text ?? '';
};
const ok = <T>(result: { ok: true; value: T } | { ok: false; issues: { message: string }[] }): T => { assert.equal(result.ok, true, JSON.stringify(result)); return (result as { ok: true; value: T }).value; };
const refused = (result: { ok: boolean; issues?: { hint?: string; code: string; message: string }[] }, code?: string) => {
  assert.equal(result.ok, false, 'expected a refusal');
  const issues = result.issues!;
  assert.ok(issues.every(issue => issue.hint), 'every issue says what to do');
  if (code) assert.equal(issues[0]!.code, code);
  return issues;
};

test('scanBlanks finds the usual blanks, guesses what they are for, and numbers repeats', () => {
  const { service } = contract();
  const blanks = scanBlanks(service.read());
  assert.deepEqual(blanks.map(blank => [blank.blockId, blank.quote, blank.occurrence, blank.label, blank.kind]), [
    ['parties', '___', 1, '定作人', 'party'], ['parties', '___', 2, '承攬人', 'party'],
    ['scope', '[請填寫具體工作內容]', 1, '具體工作內容', 'text'], ['scope', '【待填：報酬金額】', 1, '報酬金額', 'amount'],
    ['duty', '___', 1, '定作人', 'party'], ['list', '___', 1, '乙方', 'party'], ['list', '___', 2, '簽約日期', 'date'],
    ['sign', '___', 1, '簽章', 'text'], ['sign', '___', 2, '簽章', 'text'],
  ]);
  assert.deepEqual(scanBlanks(service.read(), { blockId: 'scope' }).map(blank => blank.quote), ['[請填寫具體工作內容]', '【待填：報酬金額】']);
  assert.deepEqual(scanBlanks(service.read(), { patterns: [/XXX/g] }), [], 'custom patterns replace the defaults');
  assert.equal(guessFieldKind('Email address'), 'email'); assert.equal(guessFieldKind('Contact e-mail'), 'email'); assert.equal(guessFieldKind('統一編號'), 'id'); assert.equal(guessFieldKind('Notes'), 'text');
});

test('the name of a blank is the words before its colon, not the bracket that opens before them', () => {
  const editor = createEditor(createDocument({ id: 'd', title: 'd' }, { now }), { now });
  editor.apply({ id: 's', actor: person, baseRevision: 0, operations: [{ type: 'insertBlock', block: { id: 'p', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '甲方（定作人：___）與乙方【承攬人：___】' }] } } }] });
  assert.deepEqual(scanBlanks(editor.getSnapshot()).map(blank => blank.label), ['定作人', '承攬人']);
});

test('a blank inside a bracketed prompt is one blank, not two', () => {
  const editor = createEditor(createDocument({ id: 'd', title: 'd' }, { now }), { now });
  editor.apply({ id: 's', actor: person, baseRevision: 0, operations: [{ type: 'insertBlock', block: { id: 'p', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '金額：【待填：___元】' }] } } }] });
  assert.deepEqual(scanBlanks(editor.getSnapshot()).map(blank => blank.quote), ['【待填：___元】']);
});

test('define turns blanks into fields; the same words repeat and each gets its own place', async () => {
  const { service, box } = contract(), before = JSON.stringify(service.read());
  const written = ok(await box.define([
    { blockId: 'parties', quote: '___', label: '定作人', group: 'party-a' },
    { blockId: 'parties', quote: '___', label: '承攬人', group: 'party-b' },
    { blockId: 'duty', quote: '___', label: '定作人', group: 'party-a' },
  ], agent));
  assert.equal(written.fields.length, 3);
  assert.equal(JSON.stringify(service.read()), before, 'defining blanks does not touch the text');
  const [first, second, third] = written.fields;
  assert.deepEqual([first!.kind, second!.kind, third!.kind], ['party', 'party', 'party']);
  assert.equal(first!.blank, '___'); assert.equal(first!.value, ''); assert.equal(first!.linked, true);
  const places = box.locate(service.read());
  assert.equal(places.get(first!.id)!.state, 'ok');
  assert.ok(places.get(first!.id)!.start! < places.get(second!.id)!.start!, 'the first blank is the first field');
  assert.equal(box.progress(service.read()).total, 3); assert.equal(box.progress(service.read()).filled, 0);
});

test('define refuses what cannot be a field, with the hint, and changes nothing', async () => {
  const { service, box } = contract();
  refused(await box.define([{ blockId: 'nope', quote: '___', label: 'x' }], agent), 'not-found');
  refused(await box.define([{ blockId: 'parties', quote: 'not there', label: 'x' }], agent));
  refused(await box.define([{ blockId: 'chart', quote: '___', label: 'x' }], agent));
  refused(await box.define([{ blockId: 'parties', quote: '___', label: '  ' }], agent));
  refused(await box.define([{ blockId: 'parties', quote: '___', label: 'x', group: 'has space' }], agent));
  refused(await box.define([{ blockId: 'parties', quote: '___', label: 'x', occurrence: 3 }], agent));
  refused(await box.define([{ blockId: 'parties', quote: '___', label: 'x', kind: 'bogus' as never }], agent));
  refused(await box.define([], agent));
  refused(await box.define([{ blockId: 'parties', quote: '___', label: 'a' }, { blockId: 'parties', quote: '___', label: 'b', occurrence: 1 }], agent), 'validation');
  assert.equal(box.list().length, 0, 'a refused call leaves no field behind');
  assert.equal(service.read().revision, 1);
  ok(await box.define([{ blockId: 'parties', quote: '___', label: 'a' }, { blockId: 'parties', quote: '___', label: 'b' }], agent));
  refused(await box.define([{ blockId: 'parties', quote: '___', label: 'c' }], agent));
});

test('filling a field writes the value into the text, keeps formatting, and clearing puts the blank back', async () => {
  const { service, box } = contract();
  const [a, b] = ok(await box.define([{ blockId: 'parties', quote: '___', label: '定作人' }, { blockId: 'parties', quote: '___', label: '承攬人' }], agent)).fields;
  const filled = ok(await box.fill([{ fieldId: b!.id, value: '  大海科技   股份有限公司 ' }], person));
  assert.equal(text(service, 'parties'), '定作人：___（以下簡稱甲方）；承攬人：大海科技 股份有限公司（以下簡稱乙方）', 'the second blank, not the first');
  assert.equal(filled.fields[0]!.value, '大海科技 股份有限公司'); assert.equal(service.read().revision, 2);
  const runs = (service.read().blocks.find(block => block.id === 'parties')!.content as { runs: { text: string; bold?: boolean }[] }).runs;
  assert.equal(runs.find(run => run.text.includes('大海'))?.bold, undefined); assert.equal(runs.find(run => run.text === '定作人：')?.bold, true, 'neighbours keep their formatting');
  ok(await box.fill([{ fieldId: a!.id, value: '山川工程有限公司' }], person));
  assert.equal(text(service, 'parties'), '定作人：山川工程有限公司（以下簡稱甲方）；承攬人：大海科技 股份有限公司（以下簡稱乙方）');
  assert.equal(service.read().blocks.find(block => block.id === 'parties')!.version, 3);
  assert.equal(box.get(b!.id)!.prefix!.endsWith('；承攬人：'), true, 'the other field was re-anchored after the first moved');
  assert.deepEqual([...box.locate(service.read()).values()].map(place => place.state), ['ok', 'ok']);
  ok(await box.fill([{ fieldId: a!.id, value: '' }], person));
  assert.equal(text(service, 'parties'), '定作人：___（以下簡稱甲方）；承攬人：大海科技 股份有限公司（以下簡稱乙方）');
  assert.equal(box.progress(service.read()).filled, 1);
});

test('linked fields fill together, in one revision, and undo takes them back together', async () => {
  const { service, box } = contract();
  const fields = ok(await box.define([
    { blockId: 'parties', quote: '___', label: '定作人', group: 'party-a' },
    { blockId: 'duty', quote: '___', label: '定作人', group: 'party-a' },
    { blockId: 'sign', quote: '___', label: '簽章', occurrence: 1, group: 'party-a' },
    { blockId: 'list', quote: '___', label: '乙方', occurrence: 1 },
  ], agent)).fields;
  const revision = service.read().revision;
  const written = ok(await box.fill([{ fieldId: fields[1]!.id, value: '山川工程有限公司' }], person));
  assert.equal(service.read().revision, revision + 1, 'one revision for the whole group');
  assert.deepEqual(written.fields.map(field => field.id).sort(), [fields[0]!.id, fields[1]!.id, fields[2]!.id].sort());
  assert.match(text(service, 'parties'), /定作人：山川工程有限公司（以下簡稱甲方）；承攬人：___/);
  assert.match(text(service, 'duty'), /定作人：山川工程有限公司 如逾期/);
  assert.equal(text(service, 'sign'), '簽章：山川工程有限公司 | 簽章：___');
  assert.equal(text(service, 'list'), '乙方：___ 負責交付 | 簽約日期：___', 'a field outside the group is not touched');
  assert.equal(box.progress(service.read()).groups[0]!.value, '山川工程有限公司');
  const undone = service.undo(person, service.read().revision);
  assert.equal(undone.ok, true);
  assert.match(text(service, 'duty'), /定作人：___ 如逾期/); assert.match(text(service, 'parties'), /定作人：___（以下/);
});

test('unlinking one field lets it differ, linking it back asks which value wins', async () => {
  const { service, box } = contract();
  const [p, d] = ok(await box.define([{ blockId: 'parties', quote: '___', label: '定作人', group: 'party-a' }, { blockId: 'duty', quote: '___', label: '定作人', group: 'party-a' }], agent)).fields;
  ok(await box.fill([{ fieldId: p!.id, value: '山川工程有限公司' }], person));
  const unlinked = ok(await box.link([d!.id], person, { linked: false }));
  assert.equal(unlinked.fields[0]!.linked, false); assert.equal(unlinked.fields[0]!.group, 'party-a', 'it keeps its group');
  assert.equal(service.read().revision, 2, 'unlinking changes no text');
  ok(await box.fill([{ fieldId: d!.id, value: '東海營造股份有限公司' }], person));
  assert.match(text(service, 'duty'), /定作人：東海營造股份有限公司 如逾期/); assert.match(text(service, 'parties'), /定作人：山川工程有限公司（/, 'the group was not touched');
  ok(await box.fill([{ fieldId: p!.id, value: '山川工程（股）公司' }], person));
  assert.match(text(service, 'duty'), /東海營造股份有限公司/, 'an unlinked field is not dragged along');
  const issues = refused(await box.link([d!.id], person, { linked: true }), 'conflict');
  assert.match(issues[0]!.message, /山川工程（股）公司/); assert.match(issues[0]!.message, /東海營造股份有限公司/);
  ok(await box.link([d!.id], person, { linked: true, value: '山川工程（股）公司' }));
  assert.match(text(service, 'duty'), /定作人：山川工程（股）公司 如逾期/); assert.equal(box.get(d!.id)!.linked, true);
});

test('fill with alone unlinks that one first; two values for one group are a conflict', async () => {
  const { service, box } = contract();
  const [p, d] = ok(await box.define([{ blockId: 'parties', quote: '___', label: '定作人', group: 'g' }, { blockId: 'duty', quote: '___', label: '定作人', group: 'g' }], agent)).fields;
  refused(await box.fill([{ fieldId: p!.id, value: 'A' }, { fieldId: d!.id, value: 'B' }], person), 'conflict');
  assert.equal(service.read().revision, 1, 'nothing was written');
  const result = ok(await box.fill([{ fieldId: p!.id, value: 'A' }, { fieldId: d!.id, value: 'B', alone: true }], person));
  assert.equal(result.notes.length, 1); assert.equal(box.get(d!.id)!.linked, false);
  assert.match(text(service, 'parties'), /定作人：A（/); assert.match(text(service, 'duty'), /定作人：B 如逾期/);
});

test('a field that joins a group with a value takes it; a filled field brings its value to the group', async () => {
  const { service, box } = contract();
  const [p] = ok(await box.define([{ blockId: 'parties', quote: '___', label: '定作人', group: 'party-a' }], agent)).fields;
  ok(await box.fill([{ fieldId: p!.id, value: '山川工程有限公司' }], person));
  const joined = ok(await box.define([{ blockId: 'duty', quote: '___', label: '定作人', group: 'party-a' }], agent));
  assert.match(text(service, 'duty'), /定作人：山川工程有限公司 如逾期/); assert.equal(joined.fields[0]!.value, '山川工程有限公司');
  // Words that already are the answer, in two places, become one field group: changing one changes both.
  const second = contract();
  const same = ok(await second.box.define([{ blockId: 'duty', quote: '甲方（定作人）', label: '甲方', filled: true, group: 'a' }, { blockId: 'parties', quote: '（以下簡稱甲方）', label: '甲方', filled: true, group: 'a', blank: '（以下簡稱甲方）' }], agent));
  assert.equal(same.notes.length, 1, 'two different values cannot both be linked: the second is added unlinked and the note says so');
  assert.equal(second.box.get(same.fields[1]!.id)!.linked, false);
});

test('a field whose words were edited cannot be filled and does not stop its group', async () => {
  const { service, box } = contract();
  const [p, d] = ok(await box.define([{ blockId: 'parties', quote: '___', label: '定作人', group: 'g' }, { blockId: 'duty', quote: '___', label: '定作人', group: 'g' }], agent)).fields;
  const duty = service.read().blocks.find(block => block.id === 'duty')!;
  assert.equal(service.apply({ id: 'by-hand', actor: person, baseRevision: 1, operations: [{ type: 'updateBlock', blockId: 'duty', expectedVersion: duty.version, content: { type: 'paragraph', runs: [{ text: '甲方（定作人）應於驗收後七日內給付報酬。' }] } }] }).ok, true);
  assert.equal(box.locate(service.read()).get(d!.id)!.state, 'edited');
  const result = ok(await box.fill([{ fieldId: p!.id, value: '山川工程有限公司' }], person));
  assert.deepEqual(result.skipped.map(skip => skip.fieldId), [d!.id]); assert.equal(box.get(d!.id)!.linked, false);
  assert.match(text(service, 'parties'), /定作人：山川工程有限公司（/);
  assert.match(refused(await box.fill([{ fieldId: d!.id, value: 'x' }], person), 'conflict')[0]!.message, /lost its place/);
  ok(box.remove([d!.id])); assert.equal(box.list().length, 1);
});

test('fields work in headings, list items, table cells and bracket prompts, and a stale revision is refused', async () => {
  const { service, box } = contract();
  const fields = ok(await box.define([
    { blockId: 'list', quote: '___', label: '乙方', occurrence: 1 }, { blockId: 'list', quote: '___', label: '簽約日期' },
    { blockId: 'sign', quote: '___', label: '定作人簽章' }, { blockId: 'sign', quote: '___', label: '承攬人簽章' },
    { blockId: 'scope', quote: '[請填寫具體工作內容]', label: '工作內容' }, { blockId: 'scope', quote: '【待填：報酬金額】', label: '報酬', kind: 'amount' },
  ], agent)).fields;
  ok(await box.fill(fields.map((field, index) => ({ fieldId: field.id, value: `V${index}` })), person));
  assert.equal(text(service, 'list'), '乙方：V0 負責交付 | 簽約日期：V1'); assert.equal(text(service, 'sign'), '簽章：V2 | 簽章：V3');
  assert.equal(text(service, 'scope'), '承攬範圍：V4。報酬為新臺幣V5元。');
  assert.equal(service.read().revision, 2, 'six fields in three blocks are one revision');
  assert.equal(box.progress(service.read()).filled, 6);
});

test('every export carries what was filled in, and what was not is exported as the blank', async () => {
  const { service, box } = contract();
  const [p] = ok(await box.define([{ blockId: 'parties', quote: '___', label: '定作人' }, { blockId: 'parties', quote: '___', label: '承攬人' }], agent)).fields;
  ok(await box.fill([{ fieldId: p!.id, value: '山川工程有限公司' }], person));
  const registry = createFormatRegistry();
  registry.addExporter(markdownExporter); registry.addExporter(textFormatExporter); registry.addExporter(docxExporter);
  const md = await registry.export('markdown', service.read()), plain = await registry.export('text', service.read()), docx = await registry.export('docx', service.read());
  assert.equal(md.ok && typeof md.data === 'string' && md.data.includes('山川工程有限公司'), true);
  assert.equal(plain.ok && typeof plain.data === 'string' && plain.data.includes('承攬人：___'), true);
  assert.equal(docx.ok, true);
  const parts = await readZip(docx.ok ? (docx.data as Uint8Array) : new Uint8Array());
  const body = new TextDecoder().decode(parts.get('word/document.xml')!);
  assert.match(body, /山川工程有限公司/); assert.match(body, /___/);
});

test('the box keeps one write at a time and survives a snapshot and a merge', async () => {
  const { service, box } = contract();
  const [a, b] = ok(await box.define([{ blockId: 'parties', quote: '___', label: 'a', group: 'g' }, { blockId: 'duty', quote: '___', label: 'b', group: 'g' }], agent)).fields;
  await Promise.all([box.fill([{ fieldId: a!.id, value: 'one' }], person), box.fill([{ fieldId: a!.id, value: 'two' }], person)]);
  assert.equal(box.get(a!.id)!.value, 'two'); assert.match(text(service, 'duty'), /定作人：two 如逾期/);
  const saved = JSON.parse(JSON.stringify(box.snapshot()));
  const again = createFieldBox(service, { initial: saved, now });
  assert.deepEqual(again.snapshot(), box.snapshot()); assert.equal(again.progress(service.read()).filled, 2);
  ok(await again.fill([{ fieldId: b!.id, value: 'three' }], person));
  assert.match(text(service, 'parties'), /定作人：three（/, 'a restored box still finds its words');
  let heard = 0; const stop = box.subscribe(() => { heard++; });
  const merged = box.merge(again.snapshot().map(record => ({ ...record, updatedAt: '2030-01-01T00:00:00.000Z' })));
  assert.deepEqual(merged, { added: 0, updated: 2, removed: 0 }); assert.equal(heard, 1); assert.equal(box.get(a!.id)!.value, 'three');
  assert.deepEqual(box.merge([], { prune: true }), { added: 0, updated: 0, removed: 2 }); stop();
  assert.equal(box.list().length, 0); assert.equal(createFieldBox(service, { initial: [{ nonsense: 1 }] as never }).list().length, 0);
});

test('placeFields and locateFields tell identical blanks apart and report lost places', () => {
  const text = '甲：___，乙：___，丙：___';
  const fields = [{ id: 'a', quote: '___', prefix: '甲：' }, { id: 'c', quote: '___', prefix: '丙：' }, { id: 'b', quote: '___', prefix: '乙：' }];
  const placed = placeFields(text, fields);
  assert.deepEqual([placed.get('a')!.start, placed.get('b')!.start, placed.get('c')!.start], [2, 8, 14]);
  assert.equal(placeFields(text, [...fields, { id: 'd', quote: '___' }, { id: 'e', quote: '___' }]).get('e'), null, 'a fifth blank has no place left');
  const { service } = contract();
  const located = locateFields(service.read(), [{ id: 'x', blockId: 'gone', quote: '___' }, { id: 'y', blockId: 'parties', quote: 'missing' }, { id: 'z', blockId: 'parties', quote: '___' }]);
  assert.deepEqual([located.get('x')!.state, located.get('y')!.state, located.get('z')!.state], ['orphaned', 'edited', 'ok']);
  assert.equal(normalizeQuoteText('a \n b'), 'a b');
});

// ------------------------------------------------------------------------------------------------ the agent surface
const rig = () => {
  const f = contract();
  return { ...f, table: resolveActions([...AGENT_ACTIONS, ...fieldActions(f.box)]) };
};
const call = (f: ReturnType<typeof rig>, name: string, input: unknown, actor: Actor = agent) => runTransportAction(f.table, f.service, name, input, { actor });
const good = (result: AgentActionResult) => { assert.equal(result.ok, true, JSON.stringify(result)); return result as Record<string, any>; };

test('an agent finds, names, links, fills and lists fields through the actions', async () => {
  const f = rig();
  assert.deepEqual(f.table.names().slice(-6), ['find_blanks', 'list_fields', 'define_fields', 'fill_fields', 'link_fields', 'delete_fields']);
  const found = good(await call(f, 'find_blanks', {}));
  assert.equal(found.total, 9);
  const defined = good(await call(f, 'define_fields', { fields: [
    { blockId: 'parties', quote: '___', label: '定作人', group: 'party-a' }, { blockId: 'duty', quote: '___', label: '定作人', group: 'party-a' },
    { blockId: 'parties', quote: '___', label: '承攬人', group: 'party-b' }, { blockId: 'scope', quote: '【待填：報酬金額】', label: '報酬', kind: 'amount' },
  ] }));
  assert.equal(defined.count, 4); assert.equal(good(await call(f, 'find_blanks', {})).total, 5, 'defined blanks leave the list');
  const empty = good(await call(f, 'list_fields', { status: 'empty' }));
  assert.equal(empty.progress.empty, 4); assert.equal(empty.groups.length, 2); assert.equal(empty.fields[0].state, 'ok');
  const filled = good(await call(f, 'fill_fields', { values: [{ fieldId: defined.fields[0].fieldId, value: '山川工程有限公司' }, { fieldId: defined.fields[3].fieldId, value: '新臺幣10萬' }] }));
  assert.equal(filled.count, 3); assert.equal(f.service.read().revision, 2, 'define changed nothing; fill is one revision');
  assert.deepEqual(good(await call(f, 'list_fields', { status: 'filled' })).fields.map((field: any) => field.value).sort(), ['山川工程有限公司', '山川工程有限公司', '新臺幣10萬'].sort());
});

test('actions refuse bad input with hints, the actor is the revision author, and unlinking and deleting work', async () => {
  const f = rig();
  const defined = good(await call(f, 'define_fields', { fields: [{ blockId: 'parties', quote: '___', label: 'A', group: 'g' }, { blockId: 'duty', quote: '___', label: 'A', group: 'g' }] }));
  const ids = defined.fields.map((field: any) => field.fieldId);
  for (const [name, input] of [['define_fields', {}], ['define_fields', { fields: [{ blockId: 'parties', quote: '___' }] }], ['fill_fields', { values: [{ fieldId: 'nope', value: 'x' }] }], ['fill_fields', { values: [{ fieldId: ids[0], value: 'x', extra: 1 }] }], ['link_fields', { fieldIds: [] }], ['list_fields', { status: 'maybe' }]] as const) {
    const bad = await call(f, name, input);
    assert.equal(bad.ok, false, name); assert.ok((bad as any).issues.every((issue: any) => issue.hint), `${name} says what to do`);
  }
  good(await call(f, 'fill_fields', { values: [{ fieldId: ids[0], value: 'X' }] }, { id: 'someone', kind: 'agent' }));
  assert.equal(f.service.revisions!().at(-1)!.actor.id, 'someone');
  const unlinked = good(await call(f, 'link_fields', { fieldIds: [ids[1]], linked: false }));
  assert.equal(unlinked.fields[0].linked, false);
  good(await call(f, 'fill_fields', { values: [{ fieldId: ids[1], value: 'Y' }] }));
  assert.match(text(f.service, 'parties'), /定作人：X（/);
  const deleted = good(await call(f, 'delete_fields', { fieldIds: [ids[0], 'ghost'] }));
  assert.deepEqual(deleted.removed, [ids[0]]); assert.equal(deleted.duplicate, true);
  assert.match(text(f.service, 'parties'), /定作人：X（/, 'deleting a field keeps its words');
  assert.equal(good(await call(f, 'list_fields', {})).total, 1);
});

test('the field actions are served by the HTTP and MCP transports like any other, and a read-only document refuses the writes', async () => {
  const f = rig(), actions = [...AGENT_ACTIONS, ...fieldActions(f.box)];
  const handler = createHttpHandler(f.service, { actions });
  const reply = await handler(new Request('http://localhost/actions/define_fields', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields: [{ blockId: 'parties', quote: '___', label: '定作人' }] }) }));
  assert.equal(reply.status, 200, await reply.clone().text());
  const tools = listTools({ actions }).map(tool => tool.name);
  for (const name of ['find_blanks', 'define_fields', 'fill_fields', 'link_fields', 'list_fields', 'delete_fields']) assert.ok(tools.includes(name), name);
  const dispatcher = createMcpDispatcher(f.service, { actions });
  const fieldId = f.box.list()[0]!.id;
  const result = await dispatcher({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'fill_fields', arguments: { values: [{ fieldId, value: '山川' }] } } });
  assert.equal(JSON.stringify(result).includes('山川'), true);
  assert.match(text(f.service, 'parties'), /定作人：山川（/);
  const readOnly = createHttpHandler(f.service, { actions, readOnly: true });
  const refusedWrite = await readOnly(new Request('http://localhost/actions/fill_fields', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ values: [{ fieldId, value: 'x' }] }) }));
  assert.notEqual(refusedWrite.status, 200);
  assert.match(text(f.service, 'parties'), /定作人：山川（/);
});

