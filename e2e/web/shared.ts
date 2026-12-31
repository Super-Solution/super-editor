// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
/** The document and the switches every framework page of the browser test shares. */
import { b, createDocument, createEditor, type Editor } from '@supersolutions/super-editor-core';
import '@supersolutions/super-editor-ui/styles.css';

const at = '2026-10-05T12:00:00.000Z';
export function seed(): Editor {
  const editor = createEditor(createDocument({ id: 'doc', title: 'Browser check' }, { now: () => at }), { now: () => at });
  const blocks = [b.heading('h', 2, 'Summary'), b.paragraph('p1', 'alpha beta'), b.list('todo', ['one', 'two'], { style: 'todo', checked: [false, false] }), b.heading('h2', 2, 'Risks'), b.paragraph('p2', 'gamma delta')];
  const result = editor.apply({ id: 'seed', actor: { id: 'h', kind: 'human' }, baseRevision: 0, operations: blocks.map((block) => ({ type: 'insertBlock' as const, block })) });
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return editor;
}
export type Switches = { readOnly(value: boolean): void; dark(value: boolean): void; rename(undo: string): void; unmount(): void; notify?(message: string): void };
declare global { interface Window { editor: Editor; switches: Switches } }
