// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
import type { Component } from 'svelte';
import type { ComponentMount } from '@supersolutions/super-editor-ui';

declare const Host: Component<Record<string, unknown> & { mount: ComponentMount<never, unknown>; class?: string; style?: string; handle?: unknown }, {}, 'handle'>;
export default Host;
