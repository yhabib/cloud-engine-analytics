import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

// A form behind its button. The button opens the form in place, and the focus follows.
export function AddForm(props: {
  label: string;
  open: boolean;
  onOpen: () => void;
  children: ComponentChildren;
  id?: string;
  disabled?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(props.open);

  useEffect(() => {
    if (was.current === props.open) return;
    was.current = props.open;
    const target = props.open ? "input, select, textarea" : "button";
    box.current?.querySelector<HTMLElement>(target)?.focus();
  }, [props.open]);

  return (
    <div class="add-form" id={props.id} ref={box}>
      {props.open ? (
        props.children
      ) : (
        <button
          type="button"
          class="button button--secondary"
          aria-expanded="false"
          disabled={props.disabled}
          onClick={props.onOpen}
        >
          {props.label}
        </button>
      )}
    </div>
  );
}
