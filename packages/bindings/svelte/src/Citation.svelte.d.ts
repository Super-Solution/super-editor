// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { CitationOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** An inline citation marker with a hover card. */
declare const Citation: Component<CitationOptions & { class?: string; style?: string; handle?: PanelHandle<CitationOptions> | null }, {}, 'handle'>;
export default Citation;
