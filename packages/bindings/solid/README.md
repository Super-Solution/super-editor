# @supersolutions/super-editor-solid

Super Editor for Solid 2: the interactive editor, the read view and the panels, without React.

```sh
npm install @supersolutions/super-editor-solid @supersolutions/super-editor-core @supersolutions/super-editor-ui
```

```tsx
import { createDocument, createEditor } from '@supersolutions/super-editor-core';
import { Outline, ReportEditor, StatusBar, useEditor } from '@supersolutions/super-editor-solid';
import '@supersolutions/super-editor-ui/styles.css';

export default function Report() {
  const editor = createEditor(createDocument({ id: 'report-1', title: 'Macro weekly' }));
  const report = useEditor(editor); // a signal
  return <>
    <Outline document={report()} />
    <ReportEditor editor={editor} />
    <StatusBar document={report()} />
  </>;
}
```

- `ref` is called with what was mounted: `ref={(handle) => handle?.interaction}` (selection, commands), or the toaster on `Toasts`.
- `class` and `style` go on the component's element.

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
