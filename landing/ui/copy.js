const RESET_MS = 1600;
const timers = new WeakMap();

export async function copyFrom(button, { doc, clipboard, setTimer, clearTimer }) {
  const target = doc.getElementById(button.dataset.copy);
  let label = "Copied";
  try {
    if (!target) throw new Error("missing copy target");
    await clipboard.writeText(target.textContent);
  } catch {
    label = "Copy failed";
  }
  button.textContent = label;
  const previous = timers.get(button);
  if (previous !== undefined) clearTimer(previous);
  timers.set(
    button,
    setTimer(() => {
      button.textContent = "Copy";
      timers.delete(button);
    }, RESET_MS),
  );
}

export function init(root, deps = {}) {
  const resolved = {
    doc: deps.doc ?? document,
    clipboard: deps.clipboard ?? navigator.clipboard,
    setTimer: deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
    clearTimer: deps.clearTimer ?? ((id) => clearTimeout(id)),
  };
  root.querySelectorAll("button[data-copy]").forEach((button) => {
    if (button.dataset.copyWired) return;
    button.dataset.copyWired = "true";
    button.addEventListener("click", () => copyFrom(button, resolved));
  });
}

if (typeof document !== "undefined") init(document);
