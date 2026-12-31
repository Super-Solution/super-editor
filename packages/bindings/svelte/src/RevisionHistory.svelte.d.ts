// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { RevisionHistoryOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Revisions with Restore and Compare. */
declare const RevisionHistory: Component<RevisionHistoryOptions & { class?: string; style?: string; handle?: PanelHandle<RevisionHistoryOptions> | null }, {}, 'handle'>;
export default RevisionHistory;
