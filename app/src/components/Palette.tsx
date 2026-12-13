import { Fragment } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { matchCommands, type PaletteCommand } from "../lib/palette.ts";

// The command palette: a native modal <dialog> with a search field and a list of commands.
// Nothing heavy is imported, so it can load as a lazy chunk.
export function Palette(props: { open: boolean; onClose: () => void; commands: PaletteCommand[] }) {
  const { open, onClose, commands } = props;
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);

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

  const items = matchCommands(commands, query);
  const selected = Math.min(at, Math.max(0, items.length - 1));
  const itemId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    if (open) ref.current?.querySelector(`[id="${itemId(selected)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, selected, items.length]);

  const run = (c: PaletteCommand | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      setAt((selected + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(items[selected]);
    }
  };

  let group = "";
  return (
    <dialog
      ref={ref}
      class="pal"
      aria-label="Jump to"
      onClose={onClose}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        const dialog = ref.current;
        if (!dialog || event.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        const { clientX: x, clientY: y } = event;
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) onClose();
      }}
    >
      <div class="pal-in">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items.length ? itemId(selected) : undefined}
          placeholder="Jump to a site, a period, a filter…"
          autocomplete="off"
          spellcheck={false}
          value={query}
          onInput={(event) => {
            setQuery(event.currentTarget.value);
            setAt(0);
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div class="pal-list" id={listId} role="listbox" aria-label="Commands">
        {items.length === 0 && <p class="pal-empty">Nothing matches. Try a site name, a period, or a page path.</p>}
        {items.map((c, i) => {
          const heading = c.group !== group;
          group = c.group;
          return (
            <Fragment key={c.id}>
              {heading && (
                <div class="pal-group" role="presentation">
                  {c.group}
                </div>
              )}
              <button
                type="button"
                class="pal-item"
                role="option"
                id={itemId(i)}
                aria-selected={i === selected}
                onClick={() => run(c)}
                onPointerMove={() => {
                  if (i !== selected) setAt(i);
                }}
              >
                <span>{c.label}</span>
                {c.hint && <em>{c.hint}</em>}
                {c.key && <kbd>{c.key}</kbd>}
              </button>
            </Fragment>
          );
        })}
      </div>
      <div class="pal-foot">
        <span>↑ ↓ move</span>
        <span>↵ run</span>
        <span>Single keys work on the page too.</span>
      </div>
    </dialog>
  );
}
