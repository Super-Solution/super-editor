// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
'use client';
import { useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LIMITS, stats } from '@supersolutions/super-editor-core';
import type { Actor, ApplyResult, Editor, ResearchDocument } from '@supersolutions/super-editor-core';
import { localId, plural, template } from '@supersolutions/super-editor-ui';
import type { PartialLabels } from '@supersolutions/super-editor-ui';
import { useLabels } from '../render/context.js';
import { absoluteTime, relativeTime, useNow } from './hooks.js';

export type DocumentHeaderProps = {
  document: ResearchDocument;
  /** When set, committing a new title applies a `setTitle` transaction through this editor. */
  editor?: Editor;
  actor?: Actor;
  /** Called after the title is committed (or instead of an editor, for hosts that save elsewhere). */
  onTitleChange?: (title: string) => void;
  /** Called with the apply result when the editor path is used, so the host can toast conflicts. */
  onResult?: (result: ApplyResult) => void;
  /** Force read-only. Default: editable when an `editor` or `onTitleChange` is given. */
  editable?: boolean;
  /** Extra meta items after revision, update time and word count (kind badge, owner, tags). */
  meta?: ReactNode;
  /** Right-aligned actions (export, share). */
  actions?: ReactNode;
  now?: number;
  locale?: string;
  labels?: PartialLabels;
  className?: string;
};
const defaultActor: Actor = { id: 'local-human', kind: 'human' };

/** Editable title (Enter saves, Esc reverts) and a meta line with revision, time and length. */
export function DocumentHeader({ document, editor, actor = defaultActor, onTitleChange, onResult, editable, meta, actions, now: fixedNow, locale, labels: override, className }: DocumentHeaderProps): ReactNode {
  const labels = useLabels(override), inputId = useId();
  const canEdit = editable ?? (editor !== undefined || onTitleChange !== undefined);
  const [draft, setDraft] = useState(document.title), focused = useRef(false), cancelled = useRef(false), field = useRef<HTMLTextAreaElement>(null);
  // The title wraps instead of clipping: the field grows with its text (CSS `field-sizing` where supported, measured height elsewhere).
  useLayoutEffect(() => {
    const node = field.current;
    if (!node || (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content'))) return;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight}px`;
  }, [draft, canEdit]);
  // Follow the document unless the reader is typing.
  useEffect(() => { if (!focused.current) setDraft(document.title); }, [document.title]);
  const ticking = useNow(fixedNow === undefined, 60_000), now = fixedNow ?? ticking;
  const deferred = useDeferredValue(document);
  const words = useMemo(() => stats(deferred).words, [deferred]);
  const commit = (): void => {
    focused.current = false;
    // Escape blurs the field; that blur must not save the half-typed draft.
    if (cancelled.current) { cancelled.current = false; setDraft(document.title); return; }
    const title = draft.trim().slice(0, LIMITS.title);
    if (title === document.title) { setDraft(document.title); return; }
    if (!title) { setDraft(document.title); return; }
    if (editor) {
      const snapshot = editor.getSnapshot();
      const result = editor.apply({ id: localId('human'), actor, baseRevision: snapshot.revision, operations: [{ type: 'setTitle', title }] });
      onResult?.(result);
      if (!result.ok) setDraft(document.title);
    }
    onTitleChange?.(title);
  };
  return <header className={`se-doc-header${className ? ` ${className}` : ''}`}>
    <div className="se-doc-header-main">
      {canEdit
        ? <h1 className="se-doc-title"><textarea ref={field} id={inputId} className="se-doc-title-input" rows={1} value={draft} maxLength={LIMITS.title} placeholder={labels.header.titlePlaceholder} aria-label={labels.header.titleLabel} spellCheck
          onFocus={() => { focused.current = true; }} onChange={(event) => setDraft(event.target.value.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run)))} onBlur={commit}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); (event.target as HTMLTextAreaElement).blur(); } else if (event.key === 'Escape') { cancelled.current = true; setDraft(document.title); (event.target as HTMLTextAreaElement).blur(); cancelled.current = false; } }} /></h1>
        : <h1 className="se-doc-title">{document.title || labels.header.titlePlaceholder}</h1>}
      <p className="se-doc-meta">
        <span>{template(labels.header.revision, { revision: document.revision })}</span>
        <span><time suppressHydrationWarning dateTime={document.updatedAt} title={absoluteTime(document.updatedAt, locale)}>{template(labels.header.updated, { time: relativeTime(document.updatedAt, now, labels.save.justNow, locale) })}</time></span>
        <span>{plural(words, labels.status.word, labels.status.words)}</span>
        {meta}
      </p>
    </div>
    {actions ? <div className="se-doc-actions">{actions}</div> : null}
  </header>;
}
