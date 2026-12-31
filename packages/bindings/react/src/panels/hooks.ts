// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Editor, ResearchDocument } from '@supersolutions/super-editor-core';

/** The editor's current document, re-rendering on every committed revision. */
export function useEditorDocument(editor: Editor): ResearchDocument {
  return useSyncExternalStore(editor.subscribe, editor.getSnapshot, editor.getSnapshot);
}

/** A clock that ticks every `interval` ms while `active`, so relative times ("2 min ago") stay fresh. */
export function useNow(active = true, interval = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [active, interval]);
  return now;
}

export { absoluteTime, relativeTime } from '@supersolutions/super-editor-ui';
