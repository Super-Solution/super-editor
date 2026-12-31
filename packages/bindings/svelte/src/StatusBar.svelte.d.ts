// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { StatusBarOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** Words, reading time, revision and save state. */
declare const StatusBar: Component<StatusBarOptions & { class?: string; style?: string; handle?: PanelHandle<StatusBarOptions> | null }, {}, 'handle'>;
export default StatusBar;
