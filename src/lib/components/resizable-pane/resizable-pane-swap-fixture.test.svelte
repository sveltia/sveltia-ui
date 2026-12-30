<!--
  @component
  Test fixture: a `<ResizablePaneGroup>` with three panes, any of which, or any of the handles
  between them, can be replaced with another one in a single update.
-->
<script>
  import ResizableHandle from './resizable-handle.svelte';
  import ResizablePaneGroup from './resizable-pane-group.svelte';
  import ResizablePane from './resizable-pane.svelte';

  /**
   * @type {{
   * first?: number,
   * alternate?: boolean,
   * third?: boolean,
   * handle1?: number,
   * handle2?: number,
   * onResize?: (detail: { sizes: number[] }) => void,
   * }}
   */
  const {
    first = 0,
    alternate = false,
    third = true,
    handle1 = 0,
    handle2 = 0,
    onResize = undefined,
  } = $props();
</script>

<div style="width: 508px; height: 300px;">
  <ResizablePaneGroup {onResize}>
    {#key first}
      <ResizablePane class="first-{first}" defaultSize={20}>First</ResizablePane>
    {/key}
    {#key handle1}
      <ResizableHandle ariaLabel="Handle 1" />
    {/key}
    {#if alternate}
      <ResizablePane class="other" defaultSize={50}>Other</ResizablePane>
    {:else}
      <ResizablePane class="second" defaultSize={50}>Second</ResizablePane>
    {/if}
    {#if third}
      {#key handle2}
        <ResizableHandle ariaLabel="Handle 2" />
      {/key}
      <ResizablePane class="third">Third</ResizablePane>
    {/if}
  </ResizablePaneGroup>
</div>
