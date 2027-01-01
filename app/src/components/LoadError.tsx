import { isPlainError } from "../lib/errors.ts";

// A panel of the site page that did not load. An error with a plain text of its own says what to do: it has no Retry.
export function PanelError(props: { text: string; error: string; onRetry: () => void }) {
  return isPlainError(props.error) ? (
    <p class="panel-empty" role="alert">
      {props.error}
    </p>
  ) : (
    <div class="panel-empty">
      <LoadError {...props} />
    </div>
  );
}

// A load that failed: one plain sentence, "Retry", and the technical text behind "Details".
// `block`: in the place of the content of a page, as a panel. Else a part of a panel or a card.
export function LoadError(props: {
  text: string;
  error: string;
  onRetry: () => void;
  retryLabel?: string;
  block?: boolean;
}) {
  const { text, error, onRetry, retryLabel, block } = props;
  return (
    <div class={block ? "dashboard__state dashboard__state--error" : "load-error"} role="alert">
      <p class={block ? "state-lead" : "load-error__text"}>{text}</p>
      <button type="button" class={block ? "button" : "button button--sm"} aria-label={retryLabel} onClick={onRetry}>
        Retry
      </button>
      <details class="state-details">
        <summary>Details</summary>
        <p>{error}</p>
      </details>
    </div>
  );
}
