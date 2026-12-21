import { useEffect, useId, useRef, useState } from "preact/hooks";

const COPY_RESET_MS = 2000;

// Copies `text`. The label says "Copied" (or "Copy failed") for a moment, and a status line says it to a screen reader.
// label: the name for a screen reader, when "Copy" alone does not say what it copies.
export function CopyButton(props: { text: string; class?: string; describedBy?: string; label?: string }) {
  const [label, setLabel] = useState("Copy");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <button
        type="button"
        class={`button ${props.class ?? "button--secondary"} button--sm`}
        aria-describedby={props.describedBy}
        aria-label={props.label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(props.text);
            setLabel("Copied");
          } catch {
            setLabel("Copy failed");
          }
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setLabel("Copy"), COPY_RESET_MS);
        }}
      >
        {label}
      </button>
      {label !== "Copy" && (
        <span class="visually-hidden" role="status">
          {label}
        </span>
      )}
    </>
  );
}

// A command or a snippet to copy. The text wraps, so each part of it shows at any width. Copy gives the one line.
export function CommandBlock(props: { text: string; name?: "command" | "snippet" }) {
  const id = useId();
  return (
    <div class="command">
      <pre class="snippet" id={id}>
        <code {...(props.name ? { [`data-${props.name}`]: true } : {})}>{props.text}</code>
      </pre>
      <CopyButton text={props.text} describedBy={id} />
    </div>
  );
}
