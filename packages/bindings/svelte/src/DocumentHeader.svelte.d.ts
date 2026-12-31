// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { DocumentHeaderOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Editable title with revision, time and length. */
declare const DocumentHeader: Component<DocumentHeaderOptions & { class?: string; style?: string; handle?: PanelHandle<DocumentHeaderOptions> | null }, {}, 'handle'>;
export default DocumentHeader;
