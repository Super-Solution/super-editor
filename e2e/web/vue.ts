// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { createApp, defineComponent, h, reactive, ref, shallowRef } from 'vue';
import { Outline, ReportEditor, ReportView, StatusBar, Toasts, useEditor, type SuperEditorExposed, type Toaster } from '@supersolutions/super-editor-vue';
import { seed } from './shared.js';

const editor = window.editor = seed();
const readOnly = ref(false), dark = ref(false), words = reactive({ undo: 'Undo' });
const toasts = shallowRef<SuperEditorExposed<Toaster> | null>(null);
const App = defineComponent({
  setup() {
    const report = useEditor(editor);
    return () => [
      h('div', { id: 'outline' }, [h(Outline, { document: report.value })]),
      h('div', { id: 'editor' }, [h(ReportEditor, { editor, readOnly: readOnly.value, ...(dark.value ? { theme: 'dark' as const } : {}), interactionLabels: words })]),
      h('div', { id: 'status' }, [h(StatusBar, { document: report.value })]),
      h('div', { id: 'view' }, [h(ReportView, { document: report.value })]),
      h('div', { id: 'toasts' }, [h(Toasts, { ref: ((value: unknown) => { toasts.value = value as SuperEditorExposed<Toaster>; }) as never })]),
    ];
  },
});
const app = createApp(App);
app.mount('#app');
window.switches = {
  readOnly: (value) => { readOnly.value = value; },
  dark: (value) => { dark.value = value; },
  // A change inside a reactive object must reach the editor.
  rename: (undo) => { words.undo = undo; },
  unmount: () => app.unmount(),
  notify: (message) => { toasts.value?.handle?.success(message); },
};
