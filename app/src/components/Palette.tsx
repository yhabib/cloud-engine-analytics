import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { matchCommands, type PaletteAct, type PaletteContext, paletteCommands } from "../lib/palette.ts";

// The "Jump to" palette: a native modal dialog with a search field and a list of commands.
export function Palette(props: {
  open: boolean;
  onClose: () => void;
  context: PaletteContext;
  onRun: (act: PaletteAct) => void;
}) {
  const { open, onClose, context, onRun } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const all = useMemo(() => paletteCommands(context), [context]);
  const shown = useMemo(() => matchCommands(all, query), [all, query]);
  const current = Math.min(at, Math.max(0, shown.length - 1));

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery("");
      setAt(0);
      dialog.showModal();
      input.current?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  const move = (to: number) => {
    setAt(to);
    list.current?.querySelectorAll(".pal-item")[to]?.scrollIntoView({ block: "nearest" });
  };
  const run = (i: number) => {
    const command = shown[i];
    onClose();
    if (command) onRun(command.act);
  };

  let group = "";
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the backdrop closes it; Escape closes it natively
    <dialog
      ref={ref}
      class="pal"
      aria-label="Jump to"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (shown.length > 0) move((current + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
        } else if (e.key === "Enter") {
          e.preventDefault();
          run(current);
        }
      }}
    >
      <div class="pal-in">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" stroke-linecap="round" />
        </svg>
        <input
          ref={input}
          type="text"
          placeholder="Jump to a site, a period, a filter…"
          autocomplete="off"
          spellcheck={false}
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={shown.length > 0 ? `${id}-${current}` : undefined}
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setAt(0);
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div class="pal-list" id={`${id}-list`} role="listbox" ref={list}>
        {shown.length === 0 && <p class="pal-empty">Nothing matches. Try a site name, a period, or a page path.</p>}
        {shown.map((c, i) => {
          const heading = c.group !== group ? <div class="pal-group">{c.group}</div> : null;
          group = c.group;
          return (
            <>
              {heading}
              <button
                type="button"
                class="pal-item"
                role="option"
                id={`${id}-${i}`}
                tabIndex={-1}
                aria-selected={i === current}
                onClick={() => run(i)}
                onPointerMove={() => i !== current && setAt(i)}
              >
                <span>{c.label}</span>
                {c.hint && <em>{c.hint}</em>}
                {c.key && <kbd>{c.key}</kbd>}
              </button>
            </>
          );
        })}
      </div>
      <div class="pal-foot">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> move
        </span>
        <span>
          <kbd>↵</kbd> run
        </span>
        <span class="pal-foot-end">Single keys work on the page too.</span>
      </div>
    </dialog>
  );
}
