import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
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

  useEffect(() => {
    if (loaded) return;
    let cancelled = false;
    loadWorldMap().then(
      (comp) => {
        if (!cancelled) setMapComponent(() => comp);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (MapComponent) {
    return <MapComponent {...props} />;
  }

  if (failed) {
    return <p class="ledger-note">The map did not load. The list beside it holds the same numbers.</p>;
  }

  return (
    <div class="map">
      <svg class="map-svg" viewBox={MAP_VIEWBOX} aria-hidden="true" />
    </div>
  );
}
