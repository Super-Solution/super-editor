// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
'use client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { FieldBox, FieldRecord, ResearchDocument } from '@supersolutions/super-editor-core';
import { attachFields } from '@supersolutions/super-editor-ui';
import type { AttachFieldsOptions, FieldsHandle } from '@supersolutions/super-editor-ui';

/** What `fields` on `ReportView` takes: the box, and how the layer behaves (see `attachFields`). */
export type FieldsConfig = Omit<AttachFieldsOptions, 'getDocument' | 'container'> & {
  /** Receives the layer's controls (open a blank, close) once it is attached, and null when it is removed. */
  handleRef?: (handle: FieldsHandle | null) => void;
};

/**
 * Makes the blanks of a box fillable on the document that contains this component. `ReportView` renders it for you when given `fields`.
 * It renders one hidden element and attaches to the nearest document around it, so it must be a child of the document's element.
 */
export function Fields({ document, ...config }: FieldsConfig & { document: ResearchDocument }): ReactNode {
  const anchor = useRef<HTMLSpanElement>(null), latest = useRef(document), handle = useRef<FieldsHandle | null>(null), configRef = useRef(config);
  latest.current = document; configRef.current = config;
  const { box, handleRef } = config, key = JSON.stringify([config.actor?.id, config.readOnly, config.highlight, typeof config.dock === 'object' ? 'element' : config.dock, config.labels]);
  useEffect(() => {
    const root = anchor.current?.closest<HTMLElement>('.super-editor-document');
    if (!root) return;
    const attached = attachFields(root, {
      ...configRef.current, getDocument: () => latest.current,
      onWrite: write => configRef.current.onWrite?.(write), onError: issues => configRef.current.onError?.(issues),
    });
    handle.current = attached;
    configRef.current.handleRef?.(attached);
    return () => { attached.destroy(); handle.current = null; configRef.current.handleRef?.(null); };
  }, [box, key, handleRef]);
  useEffect(() => { handle.current?.refresh(); }, [document]);
  return <span ref={anchor} hidden data-se-fields="" />;
}

/** The fields of a box, live: re-renders when one is defined, filled, linked or removed. For a side panel or a count of your own. */
export function useFields(box: FieldBox): readonly FieldRecord[] {
  const cache = useRef<{ box: FieldBox; version: number; seen: number; value: FieldRecord[] } | null>(null);
  const subscribe = (notify: () => void): (() => void) => box.subscribe(() => { if (cache.current) cache.current.version++; notify(); });
  const read = (): FieldRecord[] => {
    if (!cache.current || cache.current.box !== box) cache.current = { box, version: 0, seen: -1, value: [] };
    const current = cache.current;
    if (current.seen !== current.version) { current.value = box.snapshot(); current.seen = current.version; }
    return current.value;
  };
  return useSyncExternalStore(subscribe, read, read);
}
