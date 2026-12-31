# @supersolutions/super-editor-element

The `<super-editor>` web component: show or edit a research document in any framework or none.

```ts
import { defineSuperEditor } from '@supersolutions/super-editor-element';
import '@supersolutions/super-editor-ui/styles.css';

defineSuperEditor();                        // registers <super-editor>
const el = document.querySelector('super-editor')!;
el.setAttribute('mode', 'edit');            // default is "view"
el.load(reportDocument);                    // false + an `error` event if the document is invalid
el.addEventListener('change', (e) => save(e.detail.document));
```

- Types: `document.querySelector('super-editor')` and `createElement('super-editor')` are typed as `SuperEditorElement`, and `addEventListener('change' | 'error', …)` gives the typed `detail` (a custom tag passed to `defineSuperEditor({ tag })` needs a cast).
- Attributes: `mode="view|edit"`, `editor="basic"`, `readonly`, `theme`, `density`, `locale`, `time-zone`, `actor`, `src`, `credentials`. Events: `change`, `error`, `load`.
- **`mode="edit"` is the interactive editor**: in-place editing, the `/` menu, block selection, drag handles, shortcuts, formatting toolbar and history. `editor="basic"` mounts the classic textarea-per-block editor instead. `data-editor` says which one is in use.
- Other editor options are a property: `el.options = { uploadImage, interactionLabels, onConflict }`. `el.interactive` is the mounted editor's handle (`interaction`: selection and commands).
- Light DOM: load the UI stylesheet once and style with the `--se-*` tokens.
- `el.editor` exposes the core editor for hosts that apply guarded transactions themselves. Persistence stays with the host.
- A `change` listener also sees the toolbar's native `change` events (they bubble): act only when `event.target` is the element.

License: GPL-3.0-or-later. Closed-source use needs a commercial license from SUPER SOLUTION LABS INC (contact@supersolution.io).
