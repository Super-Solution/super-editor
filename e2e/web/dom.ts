// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { mountOutline, mountReportEditor, mountReportView, mountStatusBar, mountToasts, defaultInteractionLabels } from '@supersolutions/super-editor-ui';
import { seed } from './shared.js';

const editor = window.editor = seed();
const app = document.getElementById('app')!;
const host = (name: string): HTMLElement => { const node = document.createElement('div'); node.id = name; app.append(node); return node; };
const outline = mountOutline(host('outline'), { document: editor.getSnapshot() });
const main = mountReportEditor(host('editor'), editor);
const status = mountStatusBar(host('status'), { document: editor.getSnapshot() });
const view = mountReportView(host('view'), editor.getSnapshot());
const toasts = mountToasts(host('toasts'));
const off = editor.subscribe(() => { const report = editor.getSnapshot(); outline.update({ document: report }); status.update({ document: report }); view.update(report); });
window.switches = {
  readOnly: (value) => main.update({ readOnly: value }),
  dark: (value) => main.update({ theme: value ? 'dark' : undefined }),
  rename: (undo) => main.update({ interactionLabels: { ...defaultInteractionLabels, undo } }),
  unmount: () => { off(); outline.destroy(); main.destroy(); status.destroy(); view.destroy(); toasts.destroy(); },
  notify: (message) => { toasts.success(message); },
};
