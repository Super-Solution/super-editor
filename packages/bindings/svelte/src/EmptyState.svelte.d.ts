// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { EmptyStateOptions, PanelHandle } from '@supersolutions/super-editor-ui';

/** A centred "nothing here yet" message. */
declare const EmptyState: Component<EmptyStateOptions & { class?: string; style?: string; handle?: PanelHandle<EmptyStateOptions> | null }, {}, 'handle'>;
export default EmptyState;
