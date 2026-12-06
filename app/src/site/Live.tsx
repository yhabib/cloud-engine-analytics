// The live count next to the site name: a button that opens Realtime.
export function liveText(n: number): string {
  return n === 1 ? "1 current visitor" : `${n.toLocaleString("en-US")} current visitors`;
}

export function Live(props: { count: number | null; onOpen: () => void }) {
  const { count, onOpen } = props;
  return (
    <button type="button" id="live" class="dash-live" title="Open Realtime" hidden={count === null} onClick={onOpen}>
      {count !== null && (
        <>
          <span class="dash-live-dot" aria-hidden="true" />
          <span>{liveText(count)}</span>
        </>
      )}
    </button>
  );
}
