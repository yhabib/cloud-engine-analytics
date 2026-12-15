const RESET_MS = 1600;
type CopyButton = Pick<HTMLElement, "dataset" | "textContent">;
type TimerId = ReturnType<typeof setTimeout>;
const timers = new WeakMap<CopyButton, TimerId>();

export interface CopyDeps {
  doc: Pick<Document, "getElementById">;
  clipboard: Pick<Clipboard, "writeText">;
  setTimer: (fn: () => void, ms: number) => TimerId;
  clearTimer: (id: TimerId) => void;
}

export async function copyFrom(button: CopyButton, { doc, clipboard, setTimer, clearTimer }: CopyDeps) {
  const target = doc.getElementById(button.dataset.copy as string);
  const idle = (button.dataset.copyLabel ??= button.textContent ?? "Copy");
  let label = "Copied";
  try {
    if (!target) throw new Error("missing copy target");
    await clipboard.writeText(target.textContent as string);
  } catch {
    label = "Copy failed";
  }
  button.textContent = label;
  const previous = timers.get(button);
  if (previous !== undefined) clearTimer(previous);
  timers.set(
    button,
    setTimer(() => {
      button.textContent = idle;
      timers.delete(button);
    }, RESET_MS),
  );
}

export function init(root: ParentNode, deps: Partial<CopyDeps> = {}) {
  const resolved: CopyDeps = {
    doc: deps.doc ?? document,
    clipboard: deps.clipboard ?? navigator.clipboard,
    setTimer: deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
    clearTimer: deps.clearTimer ?? ((id) => clearTimeout(id)),
  };
  root.querySelectorAll<HTMLButtonElement>("button[data-copy]").forEach((button) => {
    if (button.dataset.copyWired) return;
    button.dataset.copyWired = "true";
    button.addEventListener("click", () => copyFrom(button, resolved));
  });
}

if (typeof document !== "undefined") init(document);
