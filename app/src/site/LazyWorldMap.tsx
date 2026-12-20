import type { ComponentType } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { CountryRow } from "../lib/countries.ts";
import { MAP_VIEWBOX } from "../lib/map.ts";
import type { Filter } from "../lib/shared.ts";

export type WorldMapProps = {
  places: readonly CountryRow[];
  onFilter?: (filter: Filter) => void;
  filterOf?: (code: string) => Filter | undefined;
};

type WorldMapComponent = ComponentType<WorldMapProps>;

let loaded: WorldMapComponent | null = null;
let pending: Promise<WorldMapComponent> | null = null;

function loadWorldMap(): Promise<WorldMapComponent> {
  if (!pending) {
    pending = import("./WorldMap.tsx").then(
      (mod) => {
        loaded = mod.WorldMap;
        return mod.WorldMap;
      },
      (err) => {
        pending = null;
        throw err;
      },
    );
  }
  return pending;
}

export function LazyWorldMap(props: WorldMapProps) {
  const [MapComponent, setMapComponent] = useState<WorldMapComponent | null>(() => loaded);
  const [failed, setFailed] = useState(false);

  const frame = useRef<HTMLDivElement>(null);

  // The map code loads when its tab opens, or a moment before: when the pointer or the focus is on the tab.
  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    const load = () =>
      loadWorldMap().then(
        (comp) => {
          if (!cancelled) setMapComponent(() => comp);
        },
        () => {
          if (!cancelled) setFailed(true);
        },
      );
    const panel = frame.current?.closest<HTMLElement>('[role="tabpanel"]');
    if (!panel?.hidden) {
      load();
      return () => {
        cancelled = true;
      };
    }
    const tab = document.getElementById(panel.getAttribute("aria-labelledby") ?? "");
    const opened = new MutationObserver(() => !panel.hidden && load());
    opened.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    tab?.addEventListener("pointerenter", load);
    tab?.addEventListener("focus", load);
    return () => {
      cancelled = true;
      opened.disconnect();
      tab?.removeEventListener("pointerenter", load);
      tab?.removeEventListener("focus", load);
    };
  }, []);

  if (MapComponent) {
    return <MapComponent {...props} />;
  }

  if (failed) {
    return <p class="ledger-note">The map did not load. The list beside it holds the same numbers.</p>;
  }

  return (
    <>
      <div class="map" ref={frame}>
        <svg class="map-svg" viewBox={MAP_VIEWBOX} aria-hidden="true" />
      </div>
      {/* The room of the legend, so that the map arrives with no movement. */}
      {props.places.some((place) => place.key) && (
        <div class="map-legend map-legend--wait" aria-hidden="true">
          <span>0</span>
          <i />
          <span>000 visitors</span>
          {props.onFilter && <span class="map-legend-hint">Click a country to filter</span>}
        </div>
      )}
    </>
  );
}
