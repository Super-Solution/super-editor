// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { FindReplaceOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Find and replace (Mod+F, Mod+H). */
declare const FindReplace: Component<FindReplaceOptions & { class?: string; style?: string; handle?: PanelHandle<FindReplaceOptions> | null }, {}, 'handle'>;
export default FindReplace;
