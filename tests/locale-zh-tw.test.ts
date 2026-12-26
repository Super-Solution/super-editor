// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createDocument, createEditor } from '@supersolutions/super-editor-core';
import { defaultInteractionLabels, zhTW } from '@supersolutions/super-editor-react';
import { createInteraction, createSlashCatalog, defaultChartLabels, defaultLabels, INPUT_RULE_DOCS, SLASH_GROUPS, translator, TURN_INTO_TARGETS, zhTW as ui } from '@supersolutions/super-editor-ui';

const messages = ui.interaction.messages;
const sources = new URL('../packages/ui/src/interaction/', import.meta.url);
const read = (name: string): string => readFileSync(new URL(name, sources), 'utf8');

/** Every English string the interaction sources hand to `messages`, found where they are written. */
function sourceKeys(): string[] {
  const keys = new Set<string>();
  const quoted = String.raw`'((?:[^'\\\n]|\\.)*)'`;
  for (const name of readdirSync(sources)) {
    if (!name.endsWith('.ts') || name === 'messages.ts' || name === 'catalog.ts') continue;
    const text = read(name);
    for (const pattern of [String.raw`(?:summary|message|description|group):\s*${quoted}`, String.raw`\bt\(${quoted}`]) for (const match of text.matchAll(new RegExp(pattern, 'g'))) keys.add(match[1]!);
    for (const call of text.matchAll(/(?:counted|blocksSummary)\(([^;]*?)\)/g)) for (const match of call[1]!.matchAll(/'((?:[^'\\]|\\.)*)'/g)) if (match[1]!.includes(' ')) keys.add(match[1]!);
  }
  const paste = read('html-paste.ts');
  const table = paste.slice(paste.indexOf('const WARNING_TEXT'), paste.indexOf('const WARNING_LIMITS'));
  for (const match of table.matchAll(/'((?:[^'\\]|\\.)*)'/g)) if (match[1]!.includes(' ')) keys.add(match[1]!);
  return [...keys];
}

/** The same shape, so a key that is missing from the translation is named. */
function paths(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, entry]) => entry && typeof entry === 'object' ? paths(entry, `${prefix}${key}.`) : [`${prefix}${key}`]);
}

test('zh-TW translates every string of the interaction layer', () => {
  const keys = [...sourceKeys(), ...TURN_INTO_TARGETS.map((entry) => entry.label), ...INPUT_RULE_DOCS.map((rule) => rule.result), ...SLASH_GROUPS];
  assert.ok(keys.length > 100, String(keys.length));
  assert.deepEqual(keys.filter((key) => !(key in messages)), []);
});

test('zh-TW keeps only placeholders the English text has', () => {
  const names = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!);
  assert.deepEqual(Object.entries(messages).filter(([key, value]) => typeof value === 'string' && names(value).some((name) => !names(key).includes(name))), []);
});

test('zh-TW covers every label and every slash menu entry', () => {
  assert.deepEqual(paths(ui.labels).sort(), paths(defaultLabels).sort());
  assert.deepEqual(Object.keys(ui.labels.chart.kindNames).sort(), Object.keys(defaultChartLabels.kindNames).sort());
  assert.deepEqual(Object.keys(zhTW.interactionLabels).sort(), Object.keys(defaultInteractionLabels).sort());
  assert.deepEqual(Object.keys(ui.interaction.slashLabels).sort(), createSlashCatalog().map((item) => item.id).sort());
});

test('zh-TW starts new blocks with translated words the document accepts', () => {
  const context = { now: '2026-01-02T03:04:05.000Z', input: 'https://example.com/a.png', t: translator(messages) };
  for (const item of createSlashCatalog()) {
    const content = item.create(context);
    const editor = createEditor(createDocument({ id: 'doc', title: 'T' }));
    const result = editor.apply({ id: 'x', actor: { id: 'p', kind: 'human' }, baseRevision: 0, operations: [{ type: 'insertBlock', block: { id: 'b', parentId: null, citationIds: [], content } }] });
    assert.equal(result.ok, true, `${item.id}: ${JSON.stringify(result)}`);
    assert.doesNotMatch(JSON.stringify(content), /Column \d|Placeholder data|Data as of|"Metric"|Series A/, item.id);
  }
});

test('zh-TW menu shows translated entries and still finds them by their English words', () => {
  const interaction = createInteraction(createEditor(createDocument({ id: 'doc', title: 'T' })), { actor: { id: 'p', kind: 'human' }, ...ui.interaction });
  const table = interaction.slash.items().find((item) => item.id === 'table')!;
  assert.equal(table.label, '表格');
  assert.ok(table.keywords.includes('grid') && table.keywords.includes('表格'));
  assert.equal(interaction.t('Turn into'), '轉換成');
  interaction.destroy();
});
