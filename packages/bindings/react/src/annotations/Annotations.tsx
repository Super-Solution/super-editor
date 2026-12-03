// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
'use client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { AnnotationBox, AnnotationRecord, ResearchDocument } from '@supersolutions/super-editor-core';
import { attachAnnotations } from '@supersolutions/super-editor-ui';
import type { AnnotationsHandle, AttachAnnotationsOptions } from '@supersolutions/super-editor-ui';

/** What `annotations` on `ReportView` and `ReportEditor` takes: the box, and how the layer behaves (see `attachAnnotations`). */
export type AnnotationsConfig = Omit<AttachAnnotationsOptions, 'getDocument' | 'container'> & {
  /** Receives the layer's controls (open a thread, start a comment) once it is attached, and null when it is removed. */
  handleRef?: (handle: AnnotationsHandle | null) => void;
};

/**
 * Draws the annotations of a box over the document that contains this component. `ReportView` and `ReportEditor` render it for you
 * when given `annotations`; use it directly to put the layer on a document you render another way. It renders one hidden element and
 * attaches to the nearest document around it, so it must be a child of the document's element.
 */
export function Annotations({ document, ...config }: AnnotationsConfig & { document: ResearchDocument }): ReactNode {
  const anchor = useRef<HTMLSpanElement>(null), latest = useRef(document), handle = useRef<AnnotationsHandle | null>(null);
  latest.current = document;
  const { box, handleRef } = config, key = JSON.stringify([config.actor?.id, config.canAdd, config.dock, config.highlight, config.locale, config.timeZone, config.labels]);
  const configRef = useRef(config);
  configRef.current = config;
  useEffect(() => {
    const root = anchor.current?.closest<HTMLElement>('.super-editor-document');
    if (!root) return;
    const attached = attachAnnotations(root, { ...configRef.current, getDocument: () => latest.current });
    handle.current = attached;
    configRef.current.handleRef?.(attached);
    return () => { attached.destroy(); handle.current = null; configRef.current.handleRef?.(null); };
    // `authorName` and `onAdd` are read through configRef when the layer calls them; the rest decide how it is built.
  }, [box, key, handleRef]);
  useEffect(() => { handle.current?.refresh(); }, [document]);
  return <span ref={anchor} hidden data-se-annotations="" />;
}

/**
 * The annotations of a box, live: re-renders when one is added, answered, resolved or deleted. For a side panel or a count of your own;
 * the layer on the document does not need it.
 */
export function useAnnotations(box: AnnotationBox): readonly AnnotationRecord[] {
  const cache = useRef<{ box: AnnotationBox; version: number; seen: number; value: AnnotationRecord[] } | null>(null);
  const subscribe = (notify: () => void): (() => void) => box.subscribe(() => { if (cache.current) cache.current.version++; notify(); });
  const read = (): AnnotationRecord[] => {
    if (!cache.current || cache.current.box !== box) cache.current = { box, version: 0, seen: -1, value: [] };
    const current = cache.current;
    if (current.seen !== current.version) { current.value = box.snapshot(); current.seen = current.version; }
    return current.value;
  };
  return useSyncExternalStore(subscribe, read, read);
}
