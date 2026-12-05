// Modal dialog wiring for native <dialog class="dialog"> elements.

export function isBackdropClick(rect: Pick<DOMRect, "left" | "right" | "top" | "bottom">, x: number, y: number) {
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

const wired = new WeakSet<HTMLElement>();
const openers = new WeakMap<HTMLDialogElement, HTMLElement>();

function wireDialog(dialog: HTMLDialogElement) {
  if (wired.has(dialog)) return;
  wired.add(dialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      if (isBackdropClick(dialog.getBoundingClientRect(), event.clientX, event.clientY)) {
        dialog.close();
      }
      return;
    }
    if ((event.target as Element).closest?.("[data-dialog-close]")) dialog.close();
  });
  dialog.addEventListener("close", () => {
    const opener = openers.get(dialog);
    openers.delete(dialog);
    if (opener && opener.isConnected) opener.focus();
  });
}

export function init(root: ParentNode) {
  root.querySelectorAll("dialog").forEach(wireDialog);
  root.querySelectorAll<HTMLElement>("[data-dialog-open]").forEach((button) => {
    if (wired.has(button)) return;
    wired.add(button);
    button.addEventListener("click", () => {
      const dialog = (button.ownerDocument || document).getElementById(
        button.getAttribute("data-dialog-open") as string,
      ) as HTMLDialogElement | null;
      if (!dialog || typeof dialog.showModal !== "function" || dialog.open) return;
      wireDialog(dialog);
      openers.set(dialog, button);
      dialog.showModal();
    });
  });
}

if (typeof document !== "undefined") init(document);
