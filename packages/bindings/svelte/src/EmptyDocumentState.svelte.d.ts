// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { EmptyDocumentOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Quick-start buttons for an empty document. */
declare const EmptyDocumentState: Component<EmptyDocumentOptions & { class?: string; style?: string; handle?: PanelHandle<EmptyDocumentOptions> | null }, {}, 'handle'>;
export default EmptyDocumentState;
