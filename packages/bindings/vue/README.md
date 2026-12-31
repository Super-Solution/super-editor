# @supersolutions/super-editor-vue

Super Editor for Vue 3: the interactive editor, the read view and the panels, without React.

```sh
npm install @supersolutions/super-editor-vue @supersolutions/super-editor-core @supersolutions/super-editor-ui
```

```vue
<script setup lang="ts">
import { createDocument, createEditor } from '@supersolutions/super-editor-core';
import { Outline, ReportEditor, StatusBar, useEditor } from '@supersolutions/super-editor-vue';
import '@supersolutions/super-editor-ui/styles.css';

const editor = createEditor(createDocument({ id: 'report-1', title: 'Macro weekly' }));
const report = useEditor(editor);
</script>

<template>
  <Outline :document="report" />
  <ReportEditor :editor="editor" />
  <StatusBar :document="report" />
</template>
```

- Callbacks are listeners or props: `@conflict`, `@feedback`, `:upload-image="upload"`. Flags work bare: `<ReportEditor :editor="editor" read-only />`.
- A template ref gives `handle`: `editorRef.value?.handle?.interaction` (selection, commands), `toastsRef.value?.handle?.success('Saved')`.
- `class`, `style`, `id`, `data-*` and `aria-*` go on the component's element.

## Components

| Component | What it is |
| --- | --- |
| `ReportEditor` | The interactive editor: in-place editing, `/` menu, drag and drop, block selection, shortcuts, formatting toolbar, history. Every part has an opt-out option |
| `ReportView` | A read-only document that follows `document`; also annotations, suggested changes and fillable fields |
| `Outline`, `StatusBar`, `SaveIndicator`, `DocumentHeader` | Around the document |
| `FindReplace` | Mod+F and Mod+H |
| `RevisionHistory`, `ProposalReview` | History with Restore and Compare; accept or reject an agent's change |
| `Toasts`, `EmptyState`, `EmptyDocumentState`, `Citation` | Notices, empty states, a citation hover card |

Plus `useEditor(editor)` (the live document), `useAnnotations(box)`, `useFields(box)` and `zhTW` (Traditional Chinese: pass `zhTW.editor` to `ReportEditor`).

The options are those of `mountReportEditor`, `mountReportView` and the `mount…` panels of `@supersolutions/super-editor-ui`, which these
components wrap; no React is installed. `blockRenderers`, `chartRenderers` and `renderBlockActions` return DOM nodes. They draw in the
browser; a server render gives an empty element. Very long documents are not virtualized (the React view is above 300 blocks).

License: GPL-3.0-or-later. Closed-source use needs a commercial license from SUPER SOLUTION LABS INC (contact@supersolution.io).
