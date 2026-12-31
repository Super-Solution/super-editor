// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { readable, type Readable } from 'svelte/store';
import type { AnnotationBox, AnnotationRecord, Editor, FieldBox, FieldRecord, ResearchDocument } from '@supersolutions/super-editor-core';

function live<S extends { subscribe (listener: () => void): () => void }, T> (source: S, read: (source: S) => T): Readable<T> {
  return readable(read(source), (set) => {
    // It may have changed before anyone listened.
    set(read(source));
    return source.subscribe(() => set(read(source)));
  });
}
/** The editor's document as a store: `const report = useEditor(editor)`, then `$report.title`. */
export function useEditor (editor: Editor): Readable<ResearchDocument> {
  return live(editor, (value) => value.getSnapshot());
}
/** The annotations of a box as a store, for a side panel or a count of your own. */
export function useAnnotations (box: AnnotationBox): Readable<readonly AnnotationRecord[]> {
  return live(box, (value) => value.snapshot());
}
/** The fillable fields of a box as a store. */
export function useFields (box: FieldBox): Readable<readonly FieldRecord[]> {
  return live(box, (value) => value.snapshot());
}
