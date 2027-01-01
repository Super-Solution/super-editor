// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import { renderToString } from 'react-dom/server';
import { createDocument } from '@supersolutions/super-editor-core';
import { ReportView } from '@supersolutions/super-editor-react';

// The README builds the document inside a component, so a server render and the browser stamp it at different times.
test('a document stamped again in the browser hydrates without an error', async () => {
  const report = (at: string) => createDocument({ id: 'doc', title: 'Doc' }, { now: () => at });
  const html = renderToString(<ReportView document={report('2026-10-05T12:00:00.000Z')} />);
  const dom = new JSDOM(`<!doctype html><body><div id="app">${html}</div></body>`, { pretendToBeVisual: true });
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true })) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { hydrateRoot } = await import('react-dom/client');
  const errors: unknown[] = [];
  let root!: ReturnType<typeof hydrateRoot>;
  await act(async () => { root = hydrateRoot(dom.window.document.getElementById('app')!, <ReportView document={report('2026-10-05T12:00:01.000Z')} />, { onRecoverableError: (error) => errors.push(error) }); });
  assert.deepEqual(errors, []);
  await act(async () => root.unmount());
});
