import { type CanisterResources, engineMeters } from "../lib/canister-status.ts";
import { docsUrl } from "../lib/docs-url.ts";
import { geoDocsUrl, geoTableState } from "../lib/geo-table.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";

export function CanisterStatus({ resources, geoVersion }: { resources: CanisterResources; geoVersion: string | null }) {
  const geo = geoVersion === null ? null : geoTableState(geoVersion, new Date());
  const href = geoDocsUrl(docsUrl());
  return (
    <section class="engine" data-canister-status aria-label="Engine">
      <h2 class="engine__title">Engine</h2>
      {engineMeters(resources).map((m) => (
        <div class="engine__meter" data-engine-meter key={m.label}>
          <div class="engine__top">
            <span>{m.label}</span>
            <b>{m.value}</b>
          </div>
          <div class="engine__track">
            <i
              class={m.warn ? "engine__fill engine__fill--warn" : "engine__fill"}
              style={{ width: `${Math.min(100, Math.max(0, m.share * 100))}%` }}
            />
          </div>
          <p class="engine__note">{m.note}</p>
        </div>
      ))}
      {geo && (
        <div class="engine__geo" data-geo-table>
          <div class="engine__top">
            <span>Country table</span>
            <b>{geo.kind === "none" ? "None" : geo.version}</b>
          </div>
          {geo.kind !== "fresh" && (
            <p class="engine__note engine__note--warn" data-geo-notice>
              {geo.kind === "stale"
                ? `The country table is from ${geo.version}. Update it each month.`
                : "No country table: countries come from the time zone."}{" "}
              <a href={href} {...outsideLinkAttrs(href)}>
                How to update
              </a>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
