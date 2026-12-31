// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import type { Browser, Page } from 'playwright';
import { compile } from 'svelte/compiler';
import { build, type Plugin } from 'vite';
import { launch, root, serveDirectory, type Demo } from './helpers.js';

/**
 * The editor and panels in a real browser, once per way of using them without React: the DOM functions, the Vue, Svelte and Solid
 * packages and the web component. The pages import the built packages, so run `npm run build` first.
 */
let browser: Browser | null = null, site: Demo;
const PAGES = ['dom', 'vue', 'svelte', 'solid', 'element'] as const;

/** Just enough of a Svelte plugin: the published components are plain .svelte files. */
const svelte: Plugin = {
  name: 'svelte-minimal',
  transform(source, id) {
    if (!id.endsWith('.svelte')) return null;
    const out = compile(source, { filename: id, css: 'injected', runes: true });
    return { code: out.js.code, map: out.js.map };
  },
};

before(async () => {
  browser = await launch();
  if (!browser) return;
  const out = mkdtempSync(join(tmpdir(), 'super-editor-web-'));
  await build({
    root: join(root, 'e2e/web'), configFile: false, logLevel: 'error', plugins: [svelte],
    build: { outDir: out, emptyOutDir: true, rollupOptions: { input: Object.fromEntries(PAGES.map((name) => [name, join(root, 'e2e/web', `${name}.html`)])) } },
  });
  site = await serveDirectory(out);
});
after(async () => { await browser?.close(); await site?.close(); });

async function open(name: string): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${site.url}${name}.html`);
  await page.locator('#editor p.se-paragraph').first().waitFor();
  return { page, errors, close: () => context.close() };
}
const textOf = (page: Page, id: string): Promise<string> => page.evaluate((blockId) => {
  const content = window.editor.getSnapshot().blocks.find((block) => block.id === blockId)?.content;
  return content && 'runs' in content ? content.runs.map((run) => run.text).join('') : '';
}, id);
const until = async (check: () => Promise<boolean>, what: string): Promise<void> => {
  for (let attempt = 0; attempt < 100; attempt++) { if (await check()) return; await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.fail(what);
};

for (const name of PAGES) {
  test(`${name}: edit, "/" menu, undo, settings and unmount`, async (t) => {
    if (!browser) return t.skip('no Chromium');
    const { page, errors, close } = await open(name);
    try {
      const whole = name !== 'element';
      // Click a paragraph, type, and the document and everything showing it follow.
      const paragraph = page.locator('#editor [data-block-id="p1"]');
      await paragraph.click();
      await page.locator('#editor [contenteditable=true]').first().waitFor();
      await page.keyboard.press('End');
      await page.keyboard.type(' typed');
      await until(async () => (await textOf(page, 'p1')) === 'alpha beta typed', 'the typed text reaches the document');
      if (whole) await until(async () => (await page.locator('#view').innerText()).includes('alpha beta typed'), 'the read view follows');

      // The "/" menu inserts a heading.
      await page.keyboard.press('Enter');
      await page.keyboard.type('/heading');
      await page.locator('[role=listbox]').waitFor();
      await page.keyboard.press('Enter');
      await page.keyboard.type('Inserted');
      await until(async () => page.evaluate(() => window.editor.getSnapshot().blocks.some((block) => block.content.type === 'heading' && block.content.text === 'Inserted')), 'the slash menu inserted a heading');
      if (whole) await until(async () => (await page.locator('#outline').innerText()).includes('Inserted'), 'the outline follows');

      // Undo from the bar above the document.
      const before = await page.evaluate(() => window.editor.getSnapshot().revision);
      await page.locator('#editor .se-controls button', { hasText: 'Undo' }).click();
      await until(async () => (await page.evaluate(() => window.editor.getSnapshot().revision)) > before, 'undo ran');

      // A to-do can be ticked.
      await page.locator('#editor [data-block-id="todo"] input[type=checkbox]').first().click();
      await until(async () => page.evaluate(() => { const content = window.editor.getSnapshot().blocks.find((block) => block.id === 'todo')!.content; return content.type === 'list' && content.checked?.[0] === true; }), 'the to-do is ticked');

      // An agent's edit shows up without the editor being rebuilt.
      await page.evaluate(() => {
        const report = window.editor.getSnapshot(), block = report.blocks.find((entry) => entry.id === 'p2')!;
        window.editor.apply({ id: 'agent-edit', actor: { id: 'agent', kind: 'agent' }, baseRevision: report.revision, operations: [{ type: 'updateBlock', blockId: 'p2', expectedVersion: block.version, content: { type: 'paragraph', runs: [{ text: 'from the agent' }] } }] });
      });
      await until(async () => (await page.locator('#editor').innerText()).includes('from the agent'), 'the editor shows the agent edit');

      // Settings change in place.
      await page.evaluate(() => window.switches.rename('Step back'));
      await page.locator('#editor .se-controls button', { hasText: 'Step back' }).waitFor();
      await page.evaluate(() => window.switches.dark(true));
      if (name === 'element') await page.locator('#editor .se-editor[data-se-theme="dark"]').waitFor();
      else await page.locator('#editor .se-editor[data-se-theme="dark"]').waitFor();
      await page.evaluate(() => window.switches.readOnly(true));
      if (name === 'element') await page.locator('#editor .se-editor').waitFor({ state: 'detached' });
      else {
        await page.locator('#editor .se-editor[data-se-readonly]').waitFor();
        await page.locator('#editor [data-block-id="p1"]').click();
        assert.equal(await page.locator('#editor [contenteditable=true]').count(), 0, 'read-only opens no field');
      }
      await page.evaluate(() => window.switches.readOnly(false));
      await page.locator('#editor .se-surface').waitFor();

      if (whole) {
        await page.evaluate(() => window.switches.notify!('Saved it'));
        await page.locator('.se-toast', { hasText: 'Saved it' }).waitFor();
      }

      await page.evaluate(() => window.switches.unmount());
      await page.locator('.se-editor').waitFor({ state: 'detached' });
      assert.equal(await page.locator('.se-toasts, .se-outline, .se-status-bar, .super-editor-document').count(), 0, 'nothing is left behind');
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('menus and dialogs of the DOM editor: block menu, selection, drag, link, image address, chart, shortcuts, conflict', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open('dom');
  try {
    const count = (): Promise<number> => page.evaluate(() => window.editor.getSnapshot().blocks.length);
    const order = (): Promise<string[]> => page.evaluate(() => window.editor.getSnapshot().blocks.map((block) => block.id));
    const own = (id: string) => page.locator(`#editor [data-block-id="${id}"]`);
    await page.evaluate(() => {
      const report = window.editor.getSnapshot();
      window.editor.apply({ id: 'add-chart', actor: { id: 'agent', kind: 'agent' }, baseRevision: report.revision, operations: [{ type: 'insertBlock', block: { id: 'c', parentId: null, citationIds: [], content: { type: 'chart', spec: { kind: 'bar', title: 'Sales', labels: ['a', 'b'], series: [{ name: 's', values: [1, 2] }] } } } }] });
    });
    await own('c').locator('svg').first().waitFor();

    // The block menu, from the handle in the margin.
    const handle = async (id: string) => { await own(id).hover(); const node = page.locator('#editor .se-gutter [aria-haspopup="menu"]'); await node.waitFor(); return node; };
    const before = await count();
    await (await handle('p1')).click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await until(async () => (await count()) === before + 1, 'the block menu duplicates');

    // Several blocks selected with Shift+click, then deleted from their toolbar.
    // The menu hands the keyboard back to the document a tick after it closes; only then does Esc clear the selection.
    await until(async () => page.evaluate(() => !!document.activeElement?.closest('[data-se-surface]')), 'the document has the keyboard again');
    await page.keyboard.press('Escape');
    await until(async () => (await page.locator('#editor [data-se-selecting]').count()) === 0, 'nothing is selected');
    await own('h2').click({ modifiers: ['Shift'] });
    await own('p2').click({ modifiers: ['Shift'] });
    await page.locator('.se-selection-toolbar').waitFor();
    assert.equal(await page.locator('.se-toolbar-count').textContent(), '2 blocks selected');
    const two = await count();
    await page.locator('.se-selection-toolbar button[aria-label="Delete"]').click();
    await until(async () => (await count()) === two - 2, 'the selection toolbar deletes');
    await page.evaluate(() => { window.editor.undo({ id: 'h', kind: 'human' }, window.editor.getSnapshot().revision); });
    await until(async () => (await count()) === two, 'undone');

    // Drag a block by its handle above the first heading.
    const grip = (await (await handle('p2')).boundingBox())!, target = (await own('h').boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + 40, grip.y - 40, { steps: 5 });
    await page.mouse.move(target.x + 40, target.y + 2, { steps: 10 });
    await page.mouse.up();
    await until(async () => (await order()).indexOf('p2') < (await order()).indexOf('h'), 'drag and drop moves the block');

    // A link on selected words.
    await own('p1').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Home');
    await page.locator('.se-format-toolbar').waitFor();
    await page.keyboard.press('Control+k');
    await page.locator('.se-link-editor input').fill('https://example.com/x');
    await page.keyboard.press('Enter');
    await until(async () => page.evaluate(() => JSON.stringify(window.editor.getSnapshot().blocks.find((block) => block.id === 'p1')!.content).includes('https://example.com/x')), 'the link is on the words');

    // "/image" asks for an address.
    await page.route('https://example.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' }));
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/image');
    await page.locator('[role=listbox]').waitFor();
    await page.keyboard.press('Enter');
    await page.locator('.se-link-editor input').fill('https://example.com/pic.png');
    await page.keyboard.press('Enter');
    await until(async () => page.evaluate(() => window.editor.getSnapshot().blocks.some((block) => block.content.type === 'image')), 'an image block is inserted');

    // The chart editor.
    await own('c').locator('.se-chart-plot, svg').first().dblclick();
    const title = page.locator('[data-se-chart="title"]');
    await title.waitFor();
    await title.fill('Revenue');
    await title.press('Enter');
    await until(async () => page.evaluate(() => { const content = window.editor.getSnapshot().blocks.find((block) => block.id === 'c')!.content; return content.type === 'chart' && content.spec.title === 'Revenue'; }), 'the chart title changes');
    await page.keyboard.press('Escape');

    // Keyboard shortcuts, open and closed.
    await page.locator('#editor .se-controls button', { hasText: 'Keyboard shortcuts' }).click();
    await page.getByRole('dialog').filter({ hasText: 'Bold' }).waitFor();
    await page.keyboard.press('Escape');
    await until(async () => (await page.locator('.se-shortcuts').count()) === 0, 'the dialog closes');

    // Someone else changes the paragraph being typed in: nothing is lost, and the person chooses.
    await own('p1').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' mine');
    await page.evaluate(() => {
      const report = window.editor.getSnapshot(), block = report.blocks.find((entry) => entry.id === 'p1')!;
      window.editor.apply({ id: 'theirs', actor: { id: 'agent', kind: 'agent' }, baseRevision: report.revision, operations: [{ type: 'updateBlock', blockId: 'p1', expectedVersion: block.version, content: { type: 'paragraph', runs: [{ text: 'theirs' }] } }] });
    });
    await page.locator('[data-se-conflict]').waitFor();
    await page.locator('[data-se-conflict] button').last().click();
    await until(async () => (await textOf(page, 'p1')) === 'theirs', 'the latest text is used');
    await until(async () => (await page.locator('[data-se-conflict]').count()) === 0, 'the notice goes');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
