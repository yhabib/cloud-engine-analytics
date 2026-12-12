import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";

// A component loaded on first use; it renders nothing until its chunk is in.
export function lazy<P extends object>(load: () => Promise<ComponentType<P>>) {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  return function Lazy(props: P) {
    const [Comp, setComp] = useState<ComponentType<P> | null>(() => loaded);
    useEffect(() => {
      if (loaded) return;
      let live = true;
      pending ??= load().then(
        (c) => {
          loaded = c;
          return c;
        },
        (err) => {
          pending = null;
          throw err;
        },
      );
      pending.then(
        (c) => {
          if (live) setComp(() => c);
        },
        () => {},
      );
      return () => {
        live = false;
      };
    }, []);
    return Comp ? <Comp {...props} /> : null;
  };
}
