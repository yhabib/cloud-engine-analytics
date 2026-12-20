// The live count in the control bar: a button that opens Realtime, pressed while Realtime shows.
export function liveText(n: number): string {
  return `${n.toLocaleString("en-US")} online`;
}

export function Live(props: { count: number | null; pressed: boolean; onToggle: () => void }) {
  const { count, pressed, onToggle } = props;
  return (
    <button
      type="button"
      id="live"
      class="dash-live"
      title={pressed ? "Close Realtime" : "Open Realtime (R)"}
      aria-pressed={pressed}
      hidden={count === null}
      onClick={onToggle}
    >
      {count !== null && (
        <>
          <span class="dash-live-dot" aria-hidden="true" />
          <span>
            {count.toLocaleString("en-US")}
            <span class="dash-live-word"> online</span>
          </span>
        </>
      )}
    </button>
  );
}
