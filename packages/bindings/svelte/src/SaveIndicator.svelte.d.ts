// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { SaveOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Saved, saving, unsaved, failed, offline or in conflict. */
declare const SaveIndicator: Component<SaveOptions & { class?: string; style?: string; handle?: PanelHandle<SaveOptions> | null }, {}, 'handle'>;
export default SaveIndicator;
