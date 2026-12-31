<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright 2026 SUPER SOLUTION LABS INC -->
<script>
  import { onMount, untrack } from "svelte";

  // Every component of this package is this one with a different `mount`.
  let { mount, class: name, style, handle = $bindable(null), ...options } = $props();

  // Plain data is snapshotted, so a deep change to `$state` is seen; the copy stays the same object until something changes.
  const DEEP = ["document", "labels", "interactionLabels", "diff", "find", "messages", "slashLabels", "revisions", "proposal", "save", "kinds", "surface"];
  const copies = DEEP.map((key) => {
    const copy = $derived($state.snapshot(options[key]));
    return [key, () => copy];
  });

  let host;
  let instance = $state.raw(null);

  // Every prop is read here, so a change to any of them is seen.
  function current() {
    const next = { ...options };
    for (const [key, copy] of copies) if (key in next) next[key] = copy();
    return next;
  }

  onMount(() => {
    instance = mount(host, untrack(current));
    handle = instance.handle;
    return () => {
      instance.destroy();
      instance = null;
      handle = null;
    };
  });

  $effect(() => {
    const next = current();
    const mounted = instance;
    if (!mounted) return;
    untrack(() => {
      mounted.update(next);
      handle = mounted.handle;
    });
  });
</script>

<div bind:this={host} class={name} {style}></div>
