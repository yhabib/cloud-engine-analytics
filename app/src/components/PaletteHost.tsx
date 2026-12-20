import { useEffect, useState } from "preact/hooks";
import { isPaletteKey } from "../lib/palette.ts";
import type { Palette, PaletteProps } from "./Palette.tsx";

type Body = typeof Palette;
let loaded: Body | null = null;
// The palette comes with its first open, so a page costs only this file.
const load = () => import("./Palette.tsx").then((m) => (loaded = m.Palette));

// The open state of the palette, with Ctrl+K and Cmd+K. `show` is for the "Jump to" button.
export function usePalette(): { open: boolean; show: () => void; hide: () => void } {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteKey(e)) return;
      // The browser must not take the key. Another open dialog keeps the page as it is.
      e.preventDefault();
      if (document.querySelector("dialog[open]:not(.palette)")) return;
      setOpen((now) => !now);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return { open, show: () => setOpen(true), hide: () => setOpen(false) };
}

export function PaletteHost(props: PaletteProps & { open: boolean }) {
  const { open, ...rest } = props;
  const [Loaded, setLoaded] = useState<Body | null>(() => loaded);
  useEffect(() => {
    if (!open || Loaded) return;
    let live = true;
    load().then(
      (c) => live && setLoaded(() => c),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [open, Loaded]);
  return open && Loaded ? <Loaded {...rest} /> : null;
}
