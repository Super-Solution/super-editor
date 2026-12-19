# Super Editor React Native

Render and edit version-1 Super Editor documents on iOS and Android. The
binding uses the same Core document validation, operation engine and
annotation, field and suggestion objects as the Web binding. React and
React Native are peer dependencies.

```tsx
import { ReportEditor, ReportView } from '@supersolutions/super-editor-react-native';

// editor is an instance returned by createEditor from super-editor-core.
<ReportView document={editor.getSnapshot()} locale="zh-TW" />;
<ReportEditor editor={editor} locale="zh-TW" />;
```

The app owns safe areas, persistence and permissions. It supplies the
`AnnotationBox`, `FieldBox` and suggestions. A suggestion decision calls
the app's accept or reject handler. The app applies an accepted proposal
through a guarded Core transaction.

Document cards, images and embeds use host renderers. Without a renderer,
the reader displays the available title and alternative text. Hosts must
apply their own URL and media policy before loading an external resource.

## Web differences

Editing focuses one native sheet at a time. Document updates go through
Core and retain the block version guard. List items and table cells keep
the current plain-text schema. For linked fields, clear the field using
its field controls to update both text and the sidecar. Document history
controls restore document text.

The app can use the Core or server export APIs for files. See the
[Expo example](../../../examples/react-native) for a packed native consumer.

Pass `onRefresh` to enable native pull to refresh. Set `refreshing` while
the host fetches a newer revision. The existing document remains readable.

GPL-3.0-or-later. See [LICENSE](LICENSE).
