import { useEffect, useState } from "preact/hooks";
import { MemoryText } from "../components/MemoryWarning.tsx";
import { formatBytes } from "../lib/canister-status.ts";
import { errorText } from "../lib/errors.ts";
import { memoryShare, memoryWarning, type MemoryResources } from "../lib/memory.ts";
import type { FullClient } from "../lib/shared.ts";

export function CanisterSection({ client }: { client: FullClient }) {
  const [r, setR] = useState<MemoryResources | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState("");

  useEffect(() => {
    let live = true;
    setR(null);
    setError("");
    client.resources().then(
      (res) => live && setR(res),
      (e) => live && setError(errorText(e)),
    );
    client.version().then(
      (v) => live && setVersion(v.trim()),
      () => live && setVersion(""),
    );
    return () => {
      live = false;
    };
  }, [client]);

  const share = r ? memoryShare(r) : null;
  return (
    <section id="canister-section" class="settings__section" data-canister-section aria-labelledby="canister-heading">
      <h2 class="settings__heading" id="canister-heading">
        Canister
      </h2>
      {error && <p class="settings__error">Could not read the canister memory: {error}</p>}
      {r && (
        <dl class="canister-info">
          <div class="canister-info__item">
            <dt>Memory used</dt>
            <dd>
              {formatBytes(r.memoryBytes)}
              {share !== null ? ` (${Math.round(share * 100)} %)` : ""}
            </dd>
          </div>
          {r.memoryLimitBytes !== null && (
            <div class="canister-info__item">
              <dt>Memory limit</dt>
              <dd>{formatBytes(r.memoryLimitBytes)}</dd>
            </div>
          )}
          {version && (
            <div class="canister-info__item">
              <dt>Backend version</dt>
              <dd>{version}</dd>
            </div>
          )}
        </dl>
      )}
      {r && memoryWarning(r) && (
        <p class="canister-info__warning">
          <MemoryText r={r} />
        </p>
      )}
    </section>
  );
}
