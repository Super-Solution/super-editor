// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import { useCallback, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Text, View, useColorScheme } from 'react-native';
import { transaction, type Actor, type Block, type Editor, type EditorIssue, type FieldBox, type FieldPlace, type FieldRecord } from '@supersolutions/super-editor-core';
import { applyBlockDraft, applyFieldDraft, canEdit, openBlockDraft, openFieldDraft, type BlockDraft, type FieldDraft } from './edit-model.js';
import { editorLabels, type EditorInteractionLabels } from './editor-labels.js';
import { BlockSheet, EditorButton, FieldSheet } from './editor-sheet.js';
import { resolveReaderTheme } from './reader-model.js';
import type { NativeFieldsConfig, ReportViewProps } from './reader-types.js';
import { ReportView } from './report-view.js';

export type EditorFeedback = {
  kind: 'success' | 'warning' | 'error' | 'conflict';
  message: string;
  issues?: readonly EditorIssue[];
};

export type ReportEditorProps = Omit<ReportViewProps, 'document' | 'renderBlockActions' | 'fields'> & {
  editor: Editor;
  actor?: Actor;
  readOnly?: boolean;
  fields?: NativeFieldsConfig & { actor?: Actor };
  interactionLabels?: Partial<EditorInteractionLabels>;
  onConflict?: (issues: readonly EditorIssue[]) => void;
  onFeedback?: (feedback: EditorFeedback) => void;
};

const fallbackActor: Actor = { id: 'local-human', kind: 'human' };
const editorKeys = new WeakMap<Editor, number>();
let nextEditorKey = 0;
type ActiveDraft = { kind: 'block'; value: BlockDraft }
  | { kind: 'field'; value: FieldDraft; box: FieldBox; actor: Actor };

/** One open draft at a time, scoped to the editor instance and current actor. */
export function ReportEditor(props: ReportEditorProps): ReactNode {
  let key = editorKeys.get(props.editor);
  if (key === undefined) {
    key = ++nextEditorKey;
    editorKeys.set(props.editor, key);
  }
  return <EditorSession key={`${key}:${props.actor?.kind ?? ''}:${props.actor?.id ?? ''}:${props.readOnly ? 'read' : 'edit'}`} {...props} />;
}

function EditorSession({
  editor, actor = fallbackActor, readOnly = false, fields, interactionLabels, onConflict, onFeedback, onToggleTodo,
  ...viewer
}: ReportEditorProps): ReactNode {
  const report = useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
  const scheme = useColorScheme();
  const colors = useMemo(() => resolveReaderTheme(scheme, viewer.theme), [scheme, viewer.theme]);
  const labels = useMemo(() => editorLabels(viewer.locale, interactionLabels), [viewer.locale, interactionLabels]);
  const [active, setActive] = useState<ActiveDraft>(), [feedback, setFeedback] = useState<EditorFeedback>();
  const fieldActor = fields?.actor ?? actor;
  if (active?.kind === 'field' && (active.box !== fields?.box || active.actor.id !== fieldActor.id || active.actor.kind !== fieldActor.kind)) {
    setActive(undefined);
  }
  const close = () => setActive(undefined);
  function announce(event: EditorFeedback) {
    setFeedback(event);
    // Host notification failures do not change whether an editor write succeeded.
    try { onFeedback?.(event); } catch { /* The native notice still presents the outcome. */ }
    if (event.kind === 'conflict' && event.issues) {
      try { onConflict?.(event.issues); } catch { /* The draft stays in the editor for review. */ }
    }
  }
  function failure(issues: readonly EditorIssue[], draft: boolean): string {
    const conflict = issues.some(issue => issue.code === 'conflict' || (draft && issue.code === 'not-found'));
    const message = conflict ? labels.changed : draft ? labels.failed : labels.historyUnavailable;
    announce({ kind: conflict ? 'conflict' : 'error', message, issues });
    return message;
  }
  function saveBlock(draft: BlockDraft): string {
    const outcome = applyBlockDraft(editor, draft);
    if (!outcome.ok) return failure(outcome.issues, true);
    close();
    announce({ kind: 'success', message: labels.saved });
    return '';
  }
  async function saveField(activeField: Extract<ActiveDraft, { kind: 'field' }>, value: string, follow: boolean): Promise<string> {
    try {
      const outcome = await applyFieldDraft(activeField.box, activeField.value, value, follow, activeField.actor);
      if (!outcome.ok) return failure(outcome.issues, true);
      setActive(current => current === activeField ? undefined : current);
      const skipped = outcome.value.skipped.length;
      announce({ kind: 'success', message: skipped ? labels.fieldSkipped(skipped) : labels.fieldSaved });
      return '';
    } catch {
      announce({ kind: 'error', message: labels.failed });
      return labels.failed;
    }
  }
  function history(action: 'undo' | 'redo') {
    const outcome = editor[action](actor, report.revision);
    if (!outcome.ok) { failure(outcome.issues, false); return; }
    if (fields) {
      const before = fields.box.locate(report), after = fields.box.locate(outcome.document);
      const lost = [...before].filter(([id, place]) => place.state === 'ok' && after.get(id)?.state !== 'ok').length;
      if (lost) { announce({ kind: 'warning', message: labels.historyFieldsLost(lost) }); return; }
    }
    announce({ kind: 'success', message: action === 'undo' ? labels.undone : labels.redone });
  }
  function toggleTodo(blockId: string, index: number, checked: boolean) {
    if (onToggleTodo) { onToggleTodo(blockId, index, checked); return; }
    const block = report.blocks.find(entry => entry.id === blockId);
    if (block?.content.type !== 'list' || block.content.style !== 'todo' || block.content.items[index] === undefined) return;
    const current = editor.getSnapshot().blocks.find(entry => entry.id === blockId);
    if (current?.version !== block.version) {
      failure([{ code: 'conflict', blockId, message: 'The checklist changed before the item could be updated.' }], false);
      return;
    }
    const previous = block.content.checked;
    const content = { ...block.content, checked: block.content.items.map((_, item) => item === index ? checked : !!previous?.[item]) };
    const result = transaction(editor, actor).update(blockId, content).commit();
    if (!result.ok) failure(result.issues, false);
  }

  const renderActions = useCallback((block: Block): ReactNode => canEdit(block) ? <View style={{ alignSelf: 'flex-start', marginBottom: 6 }}>
    <EditorButton label={labels.edit} colors={colors} onPress={() => {
      const value = openBlockDraft(editor, actor, block.id);
      if (value) setActive(current => current ?? { kind: 'block', value });
    }} />
  </View> : null, [editor, actor, labels, colors]);

  const fieldOptions = useMemo((): NativeFieldsConfig | undefined => {
    if (!fields) return undefined;
    if (readOnly) return { box: fields.box };
    return {
      box: fields.box,
      onFieldPress: fields.onFieldPress ?? ((field: FieldRecord, place: FieldPlace) => {
        if (place.state !== 'ok' || field.documentId !== editor.getSnapshot().id) return;
        const value = openFieldDraft(fields.box, field);
        setActive(current => current ?? { kind: 'field', box: fields.box, value, actor: fields.actor ?? actor });
      }),
    };
  }, [fields, readOnly, actor, editor]);

  return <View style={{ flex: 1, backgroundColor: colors.surface }}>
    {!readOnly ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, paddingVertical: 8 }}>
      <EditorButton label={labels.undo} colors={colors} onPress={() => history('undo')} />
      <EditorButton label={labels.redo} colors={colors} onPress={() => history('redo')} />
    </View> : null}
    {feedback ? <Text accessibilityLiveRegion="polite" style={{
      paddingHorizontal: 14, paddingVertical: 5,
      color: feedback.kind === 'success' ? colors.positive : feedback.kind === 'warning' ? colors.warning : colors.danger,
    }}>{feedback.message}</Text> : null}
    <ReportView {...viewer} document={report}
      {...(fieldOptions ? { fields: fieldOptions } : {})}
      {...(!readOnly ? { renderBlockActions: renderActions, onToggleTodo: toggleTodo } : {})} />
    {active?.kind === 'block' ? <BlockSheet initial={active.value} citations={report.citations} save={saveBlock}
      colors={colors} labels={labels} close={close} /> : null}
    {active?.kind === 'field' ? <FieldSheet draft={active.value} save={(value, follow) => saveField(active, value, follow)}
      colors={colors} labels={labels} close={close} /> : null}
  </View>;
}
