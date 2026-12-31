// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { OutlineOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Sections and headings, following the scroll position. */
declare const Outline: Component<OutlineOptions & { class?: string; style?: string; handle?: PanelHandle<OutlineOptions> | null }, {}, 'handle'>;
export default Outline;
