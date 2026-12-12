import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { CountryRow } from "../lib/countries.ts";
import { MAP_VIEWBOX } from "../lib/map.ts";

type WorldMapComponent = ComponentType<{ places: readonly CountryRow[] }>;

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

// The map chunk starts to load with the page, so it downloads while the data loads.
loadWorldMap().catch(() => {});

export function LazyWorldMap(props: { places: readonly CountryRow[] }) {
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
    return <MapComponent places={props.places} />;
  }

  if (failed) {
    return <p class="map-readout">The map did not load. The Countries tab lists the same data.</p>;
  }

  return (
    <div class="map">
      <svg class="map-svg" viewBox={MAP_VIEWBOX} aria-hidden="true" />
      <p class="map-readout" />
    </div>
  );
}
