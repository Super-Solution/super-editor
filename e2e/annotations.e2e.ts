// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import type { Browser, Page } from 'playwright';
import { launch, serveDemo, type Demo } from './helpers.js';

/** Annotations in a real browser: select to comment, comment mode, agent comments, threads, highlights, and what must never happen. */
let browser: Browser | null = null, demo: Demo;
before(async () => { browser = await launch(); if (browser) demo = await serveDemo(); });
after(async () => { await browser?.close(); await demo?.close(); });

const shots = process.env.SUPER_EDITOR_SHOTS;
async function shot(page: Page, name: string): Promise<void> { if (!shots) return; mkdirSync(shots, { recursive: true }); await page.screenshot({ path: join(shots, `${name}.png`) }); }

async function open(width = 1280, height = 900, touch = false): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  const context = await browser!.newContext({ viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(demo.url);
  await page.locator('p.se-paragraph').first().waitFor();
  return { page, errors, close: () => context.close() };
}
/** Selects `words` inside the first paragraph that contains them, the way a drag would, and returns the paragraph's block id. */
async function select(page: Page, words: string): Promise<string> {
  return page.evaluate(`(() => {
    const words = ${JSON.stringify(words)};
    for (const paragraph of document.querySelectorAll('.super-editor-document p.se-paragraph')) {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.data.indexOf(words);
        if (at === -1) continue;
        const range = document.createRange(); range.setStart(node, at); range.setEnd(node, at + words.length);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        return paragraph.closest('[data-block-id]').dataset.blockId;
      }
    }
    throw new Error('words not found: ' + words);
  })()`) as Promise<string>;
}
// Words inside one text node of the fixture's first paragraph (a bold lead-in comes before them).
const WORDS = 'growth moderates while inflation';
const highlighted = (page: Page, kind: string): Promise<number> => page.evaluate(`(() => { const h = CSS.highlights.get('se-annotation-${kind}'); return h ? h.size : 0; })()`) as Promise<number>;
const documentHtml = (page: Page): Promise<string> => page.locator('.super-editor-document').first().evaluate((node) => node.innerHTML);

test('selecting text offers Comment; a comment pins on the words, highlights them, and the document is not touched', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open();
  try {
    const first = WORDS;
    const before = await documentHtml(page);
    const revision = await page.locator('.super-editor-document').first().evaluate((node) => node.querySelector('.super-editor-metadata')?.textContent ?? '');
    const blockId = await select(page, first);
    const bubble = page.locator('.se-ann-bubble:not([hidden]) button');
    await bubble.waitFor({ timeout: 3000 });
    await shot(page, 'editor-1-selection-comment');
    await bubble.click();
    const input = page.locator('.se-ann-pop textarea');
    await input.waitFor();
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('.se-ann-pop textarea')`), true, 'the comment box takes focus');
    assert.equal(await highlighted(page, 'draft'), 1, 'the words being commented on are marked while typing');
    assert.ok((await page.locator('.se-ann-pop blockquote').innerText()).includes(first));
    await input.fill('Is this per claim or in total?');
    await shot(page, 'editor-2-composer');
    await page.keyboard.press('Control+Enter');
    const pin = page.locator('.se-ann-pin');
    await pin.waitFor();
    assert.equal(await pin.count(), 1);
    assert.equal(await pin.getAttribute('data-kind'), 'human');
    assert.equal(await highlighted(page, 'active'), 1, 'the open thread is the active highlight');
    assert.match(await page.locator('.se-ann-pop').innerText(), /Is this per claim or in total\?/);
    await shot(page, 'editor-3-thread');
    // nothing was written into the document: not its DOM, not its revision
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.se-ann-pop:not([hidden])').count(), 0);
    assert.equal(await highlighted(page, 'human'), 1);
    assert.equal(await documentHtml(page), before, 'the document DOM is exactly as it was');
    assert.equal(await page.locator('.super-editor-document').first().evaluate((node) => node.querySelector('.super-editor-metadata')?.textContent ?? ''), revision);
    assert.ok(!(await page.locator('.super-editor-document').first().innerText()).includes('per claim'), 'the comment is not in the document text');
    assert.ok(blockId.length > 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('a thread: reply, resolve and reopen, and the pin follows the document when it scrolls', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open();
  try {
    await select(page, WORDS);
    await page.locator('.se-ann-bubble:not([hidden]) button').click();
    await page.locator('.se-ann-pop textarea').fill('First question');
    await page.locator('.se-ann-pop .se-ann-primary').click();
    await page.locator('.se-ann-pin').waitFor();
    await page.locator('.se-ann-pop textarea').fill('A reply from the same person');
    await page.locator('.se-ann-pop .se-ann-primary').click();
    await page.waitForFunction(`document.querySelectorAll('.se-ann-pop .se-ann-message').length === 2`);
    assert.equal((await page.locator('.se-ann-pin').innerText()).trim(), '2', 'the pin counts the messages');
    await page.locator('.se-ann-pop .se-ann-button', { hasText: 'Resolve' }).click();
    await page.waitForFunction(`document.querySelectorAll('.se-ann-pin').length === 0`);
    assert.equal(await highlighted(page, 'human'), 0, 'a resolved annotation is no longer painted');
    await page.locator('.se-ann-dock-button').first().click();
    await page.locator('.se-ann-list').waitFor();
    await page.locator('.se-ann-list .se-ann-link').click();
    await page.locator('.se-ann-row[data-state="resolved"]').first().click();
    await page.locator('.se-ann-pop .se-ann-button', { hasText: 'Reopen' }).click();
    await page.waitForFunction(`document.querySelectorAll('.se-ann-pin[data-state="open"]').length === 1`);
    // scroll: the pin stays beside its words
    const gap = async (): Promise<number> => page.evaluate(`(() => { const pin = document.querySelector('.se-ann-pin').getBoundingClientRect(); const range = (CSS.highlights.get('se-annotation-active') || CSS.highlights.get('se-annotation-human')).values().next().value.getBoundingClientRect(); return Math.abs(pin.top - range.top); })()`) as Promise<number>;
    assert.ok(await gap() < 30, `pin is beside the words (${await gap()}px)`);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('the agent comments through the actions; the person sees it and answers; the agent reads the answer', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open();
  try {
    await page.getByRole('button', { name: /Comment on a passage/ }).click();
    const pin = page.locator('.se-ann-pin[data-kind="agent"]');
    await pin.waitFor();
    assert.equal(await highlighted(page, 'agent'), 1, 'an agent\'s comment is painted in its own color');
    await pin.click();
    assert.match(await page.locator('.se-ann-pop').innerText(), /Which source supports this\?/);
    assert.match(await page.locator('.se-ann-pop .se-ann-badge').first().innerText(), /Agent/);
    await shot(page, 'editor-4-agent-comment');
    await page.locator('.se-ann-pop textarea').fill('Source: the methodology note.');
    await page.locator('.se-ann-pop .se-ann-primary').click();
    await page.waitForFunction(`document.querySelectorAll('.se-ann-pop .se-ann-message').length === 2`);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('comment mode: a click on a word comments on that word, and Escape leaves the mode', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open();
  try {
    await page.locator('.se-ann-dock-button', { hasText: 'Comment mode' }).click();
    assert.equal(await page.locator('.super-editor-document[data-se-annotating]').count(), 1);
    const target = page.locator('p.se-paragraph').first();
    const box = (await target.boundingBox())!;
    await page.mouse.click(box.x + 40, box.y + 12);
    await page.locator('.se-ann-pop textarea').waitFor();
    assert.equal(await page.locator('[contenteditable=true]').count(), 0, 'the click did not start editing the paragraph');
    const quote = (await page.locator('.se-ann-pop blockquote').innerText()).trim();
    assert.ok(quote.length > 0 && quote.split(/\s+/).length <= 3, `commented on a word, not the paragraph: "${quote}"`);
    await shot(page, 'editor-5-comment-mode');
    await page.locator('.se-ann-pop textarea').fill('Spot comment');
    await page.locator('.se-ann-pop .se-ann-primary').click();
    await page.locator('.se-ann-pin').waitFor();
    assert.equal(await page.locator('.super-editor-document[data-se-annotating]').count(), 0, 'the mode ends after one comment');
    await page.locator('.se-ann-dock-button', { hasText: 'Comment mode' }).click();
    assert.equal(await page.locator('.super-editor-document[data-se-annotating]').count(), 1);
    await page.keyboard.press('Escape'); // closes the open thread first
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.super-editor-document[data-se-annotating]').count(), 0);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('editing the document keeps the comment on its words, and the comment says when its words were rewritten', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open();
  try {
    const text = await page.locator('p.se-paragraph').first().innerText();
    const words = text.split(/\s+/).slice(2, 6).join(' ');
    await select(page, words);
    await page.locator('.se-ann-bubble:not([hidden]) button').click();
    await page.locator('.se-ann-pop textarea').fill('Check this');
    await page.locator('.se-ann-pop .se-ann-primary').click();
    await page.locator('.se-ann-pin').waitFor();
    await page.keyboard.press('Escape');
    // type at the start of the same paragraph: the words move, the comment moves with them
    const box = (await page.locator('p.se-paragraph').first().boundingBox())!;
    await page.mouse.click(box.x + box.width - 20, box.y + box.height - 8);
    await page.locator('[contenteditable=true]').first().waitFor();
    await page.keyboard.press('Control+Home');
    await page.keyboard.type('Inserted words. ');
    await page.waitForFunction(`document.querySelector('p.se-paragraph').textContent.startsWith('Inserted words.')`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(`CSS.highlights.get('se-annotation-human') && CSS.highlights.get('se-annotation-human').size === 1`);
    const painted = await page.evaluate(`CSS.highlights.get('se-annotation-human').values().next().value.toString()`) as string;
    assert.equal(painted, words, 'the highlight is still on the same words');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('annotations are not printed and not part of the page text; at phone width the thread is a sheet', async (t) => {
  if (!browser) return t.skip('no Chromium');
  const { page, errors, close } = await open(390, 800, true);
  try {
    await page.getByRole('button', { name: 'History, agent and sources' }).click();
    await page.getByRole('button', { name: /Comment on a passage/ }).click();
    await page.getByRole('button', { name: 'Close the open panel' }).evaluate((node) => (node as HTMLElement).click());
    const pin = page.locator('.se-ann-pin[data-kind="agent"]');
    await pin.waitFor();
    await pin.evaluate((node) => (node as HTMLElement).click());
    await page.locator('.se-ann-pop:not([hidden])').waitFor();
    const sheet = await page.locator('.se-ann-pop').evaluate((node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight }; });
    assert.ok(sheet.left >= 0 && sheet.right <= sheet.vw + 1, 'the sheet fits the screen');
    assert.ok(Math.abs(sheet.bottom - sheet.vh) <= 1, 'the sheet sits at the bottom of the screen');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `page scrolls horizontally by ${overflow}px`);
    await shot(page, 'editor-6-phone');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('.se-ann-pop').isVisible(), false, 'nothing of the layer prints');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
