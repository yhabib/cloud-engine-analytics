import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef } from "preact/hooks";

// A native modal <dialog>. The children are the body and the footer; they exist only while it is open.
export function Dialog(props: { open: boolean; onClose: () => void; title: string; children?: ComponentChildren }) {
  const { open, onClose, title, children } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes it; Escape closes it natively
    <dialog
      ref={ref}
      class="dialog"
      aria-labelledby={titleId}
      // Escape and dialog.close() end here; the parent stops rendering the children.
      onClose={onClose}
      onClick={(event) => {
        const dialog = ref.current;
        if (!dialog || event.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        const { clientX: x, clientY: y } = event;
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) onClose();
      }}
    >
      <div class="dialog__header">
        <h3 class="dialog__title" id={titleId}>
          {title}
        </h3>
      </div>
      {open && children}
    </dialog>
  );
}
