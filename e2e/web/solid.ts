// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { createSignal } from 'solid-js';
import { render } from '@solidjs/web';
import { Outline, ReportEditor, ReportView, StatusBar, Toasts, useEditor, type Toaster } from '@supersolutions/super-editor-solid';
import { seed } from './shared.js';

const editor = window.editor = seed();
const [readOnly, setReadOnly] = createSignal(false), [dark, setDark] = createSignal(false), [undo, setUndo] = createSignal('Undo');
let toasts: Toaster | null = null;
const section = (id: string, child: HTMLElement | null): HTMLElement => { const node = document.createElement('div'); node.id = id; if (child) node.append(child); return node; };
const dispose = render(() => {
  const report = useEditor(editor);
  return [
    section('outline', Outline({ get document() { return report(); } })),
    section('editor', ReportEditor({ editor, get readOnly() { return readOnly(); }, get theme() { return dark() ? 'dark' as const : undefined; }, get interactionLabels() { return { undo: undo() }; } })),
    section('status', StatusBar({ get document() { return report(); } })),
    section('view', ReportView({ get document() { return report(); } })),
    section('toasts', Toasts({ ref: (handle) => { toasts = handle; } })),
  ];
}, document.getElementById('app')!);
window.switches = {
  readOnly: (value) => { setReadOnly(value); },
  dark: (value) => { setDark(value); },
  rename: (value) => { setUndo(value); },
  unmount: () => dispose(),
  notify: (message) => { toasts?.success(message); },
};
