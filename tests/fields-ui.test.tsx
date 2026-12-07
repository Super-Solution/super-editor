// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { act } from 'react';
import { createDocument, createEditor, createFieldBox, createReportService, type FieldBox, type ReportService } from '@supersolutions/super-editor-core';
import { ReportView } from '@supersolutions/super-editor-react';
import { actor, click, withDom } from './helpers/dom.js';

const at = '2026-12-07T00:00:00.000Z', now = () => at, agent = { id: 'drafter', kind: 'agent' as const };
const rig = async () => {
  const editor = createEditor(createDocument({ id: 'contract', title: '承攬契約' }, { now }), { now });
  const seeded = editor.apply({ id: 's', actor: { id: 'seed', kind: 'system' }, baseRevision: 0, operations: [
    { type: 'insertBlock', block: { id: 'a', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '定作人：___（甲方）' }] } } },
    { type: 'insertBlock', block: { id: 'b', parentId: null, citationIds: [], content: { type: 'paragraph', runs: [{ text: '甲方（定作人：___）應給付報酬。承攬人：___' }] } } },
  ] });
  assert.equal(seeded.ok, true);
  const service: ReportService = createReportService(createEditor(seeded.ok ? seeded.document : createDocument({ id: 'x', title: 'x' }), { now }));
  const box: FieldBox = createFieldBox(service, { now });
  const defined = await box.define([
    { blockId: 'a', quote: '___', label: '定作人', group: 'party-a' }, { blockId: 'b', quote: '___', label: '定作人', group: 'party-a' }, { blockId: 'b', quote: '___', occurrence: 2, label: '承攬人' },
  ], agent);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  return { service, box, ids: defined.ok ? defined.value.fields.map(field => field.id) : [] };
};
const layout = (win: { Range: { prototype: Record<string, unknown> } }): void => { win.Range.prototype.getClientRects = () => [{ top: 100, bottom: 120, left: 10, right: 50, width: 40, height: 20 }]; win.Range.prototype.getBoundingClientRect = () => ({ top: 100, bottom: 120, left: 10, right: 50, width: 40, height: 20 }); };

test('the list reaches every blank, a filled linked blank fills the others in one revision, and the page shows the words', async () => {
  await withDom(async (h) => {
    layout(h.dom.window as never);
    const { service, box, ids } = await rig(), writes: number[] = [];
    const view = () => <ReportView document={service.read()} showHeader={false} fields={{ box, actor, onWrite: write => writes.push(write.revision) }} />;
    await h.render(view()); await h.flush();
    const summary = h.document.querySelector<HTMLButtonElement>('.se-field-summary')!;
    assert.equal(summary.textContent, '0 of 3 filled'); assert.equal(summary.getAttribute('aria-expanded'), 'false');
    click(h.dom, summary); await h.flush();
    const items = Array.from(h.document.querySelectorAll<HTMLButtonElement>('.se-field-open'));
    assert.deepEqual(items.map(item => item.textContent), ['定作人: not filled', '定作人: not filled', '承攬人: not filled']);
    click(h.dom, items[0]!); await h.flush();
    const dialog = h.document.querySelector<HTMLElement>('.se-field-box')!;
    assert.equal(dialog.hidden, false); assert.equal(dialog.getAttribute('aria-label'), 'Fill in: 定作人');
    const together = h.document.querySelector<HTMLInputElement>('.se-field-switch')!;
    assert.equal(together.checked, true); assert.match(h.document.querySelector('.se-field-together')!.textContent!, /1 linked/);
    await h.type(h.document.querySelector<HTMLInputElement>('.se-field-input')!, '山川工程有限公司');
    await act(async () => { h.document.querySelector<HTMLButtonElement>('.se-field-primary')!.click(); await new Promise(resolve => setTimeout(resolve, 20)); });
    await h.render(view()); await h.flush();
    assert.equal(service.read().revision, 2, 'both blanks filled in one revision');
    assert.deepEqual(writes, [2]);
    assert.match(h.container.querySelector('[data-block-id="a"]')!.textContent!, /定作人：山川工程有限公司（甲方）/);
    assert.match(h.container.querySelector('[data-block-id="b"]')!.textContent!, /甲方（定作人：山川工程有限公司）/);
    assert.equal(h.document.querySelector<HTMLElement>('.se-field-box')!.hidden, true, 'the box closes after a fill');
    assert.equal(h.document.querySelector('.se-field-summary')!.textContent, '2 of 3 filled');

    // Unchecking the switch fills only this blank and unlinks it.
    click(h.dom, h.document.querySelector('.se-field-summary')); click(h.dom, h.document.querySelectorAll('.se-field-open')[1]!); await h.flush();
    h.document.querySelector<HTMLInputElement>('.se-field-switch')!.click(); await h.flush();
    await h.type(h.document.querySelector<HTMLInputElement>('.se-field-input')!, '東海營造');
    await act(async () => { h.document.querySelector<HTMLButtonElement>('.se-field-primary')!.click(); await new Promise(resolve => setTimeout(resolve, 20)); });
    await h.render(view()); await h.flush();
    assert.match(h.container.querySelector('[data-block-id="b"]')!.textContent!, /甲方（定作人：東海營造）/);
    assert.match(h.container.querySelector('[data-block-id="a"]')!.textContent!, /定作人：山川工程有限公司/, 'the other blank kept its value');
    assert.equal(box.get(ids[1]!)!.linked, false);
  });
});

test('clicking a blank on the page opens it, Escape closes it, and a read-only document cannot be changed', async () => {
  await withDom(async (h) => {
    layout(h.dom.window as never);
    const { service, box } = await rig();
    await h.render(<ReportView document={service.read()} showHeader={false} fields={{ box, actor, readOnly: true, dock: false }} />); await h.flush();
    assert.equal(h.document.querySelector('.se-field-dock'), null, 'no list when the host turns it off');
    const target = h.container.querySelector('[data-block-id="a"]')!;
    target.dispatchEvent(new h.dom.window.MouseEvent('click', { bubbles: true, clientX: 20, clientY: 110 }));
    await h.flush();
    const dialog = h.document.querySelector<HTMLElement>('.se-field-box')!;
    assert.equal(dialog.hidden, false);
    assert.equal(h.document.querySelector<HTMLInputElement>('.se-field-input')!.disabled, true);
    dialog.dispatchEvent(new h.dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await h.flush();
    assert.equal(dialog.hidden, true);
    assert.equal(service.read().revision, 1);
  });
});

test('a refused write is shown in the box and the layer is removed with the view', async () => {
  await withDom(async (h) => {
    layout(h.dom.window as never);
    const { service, box, ids } = await rig(), errors: string[] = [];
    await h.render(<ReportView document={service.read()} showHeader={false} fields={{ box, actor, onError: issues => errors.push(...issues.map(issue => issue.code)) }} />); await h.flush();
    // The words of the second blank are edited away by hand: it cannot be filled any more.
    const b = service.read().blocks.find(block => block.id === 'b')!;
    assert.equal(service.apply({ id: 'edit', actor, baseRevision: 1, operations: [{ type: 'updateBlock', blockId: 'b', expectedVersion: b.version, content: { type: 'paragraph', runs: [{ text: '甲方應給付報酬。' }] } }] }).ok, true);
    await h.render(<ReportView document={service.read()} showHeader={false} fields={{ box, actor, onError: issues => errors.push(...issues.map(issue => issue.code)) }} />); await h.flush();
    click(h.dom, h.document.querySelector('.se-field-summary')); await h.flush();
    const lost = Array.from(h.document.querySelectorAll<HTMLButtonElement>('.se-field-open')).filter(item => item.dataset.state === 'lost');
    assert.equal(lost.length, 2, 'both blanks of that block lost their words');
    assert.equal(box.get(ids[2]!)!.value, '');
    await h.render(<div />);
    assert.equal(h.document.querySelectorAll('.se-field-portal').length, 0);
  });
});
