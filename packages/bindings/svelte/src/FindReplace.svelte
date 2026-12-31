<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright 2026 SUPER SOLUTION LABS INC -->
<script>
  import Host from "./Host.svelte";
  import { findReplaceComponent } from "@supersolutions/super-editor-ui";

  let { handle = $bindable(null), ...rest } = $props();
</script>

<Host mount={findReplaceComponent} bind:handle {...rest} />
