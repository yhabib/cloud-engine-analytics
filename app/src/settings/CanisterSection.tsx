import { useEffect, useState } from "preact/hooks";
import { LoadError } from "../components/LoadError.tsx";
import { MemoryText } from "../components/MemoryWarning.tsx";
import { formatBytes, formatCycles } from "../lib/canister-status.ts";
import { errorDetails } from "../lib/errors.ts";
import { memoryShare, memoryWarning } from "../lib/memory.ts";
import type { FullClient } from "../lib/shared.ts";

export function CanisterSection({ client }: { client: FullClient }) {
  const [r, setR] = useState<Awaited<ReturnType<FullClient["resources"]>> | null>(null);
  const [error, setError] = useState("");
  // null: not read yet.
  const [version, setVersion] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt only triggers the load
  useEffect(() => {
    let live = true;
    setR(null);
    setError("");
    client.resources().then(
      (res) => live && setR(res),
      (e) => live && setError(errorDetails(e)),
    );
    client.version().then(
      (v) => live && setVersion(v.trim()),
      () => live && setVersion(""),
    );
    return () => {
      live = false;
    };
  }, [client, attempt]);

  const share = r ? memoryShare(r) : null;
  return (
    <section id="canister-section" class="settings__section" data-canister-section aria-labelledby="canister-heading">
      <h2 class="settings__heading" id="canister-heading">
        Canister
      </h2>
      {error && (
        <LoadError
          text="The memory of the canister did not load."
          error={error}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {/* The list has its place before the answer. Only the values wait. */}
      {!error && (
        <div class="card">
          <div class="card__body">
            <p class="field__hint">
              The backend reserves memory in large steps. This number includes free space, and it never goes down.
            </p>
            <dl class="canister-info" aria-busy={r ? undefined : "true"}>
              <div class="canister-info__item">
                <dt>Memory reserved</dt>
                <dd>
                  {r ? formatBytes(r.memoryBytes) : <span class="wait-block" />}
                  {share !== null ? ` (${Math.round(share * 100)}%)` : ""}
                </dd>
              </div>
              {(!r || r.memoryLimitBytes !== null) && (
                <div class="canister-info__item">
                  <dt>Memory limit</dt>
                  <dd>{r?.memoryLimitBytes != null ? formatBytes(r.memoryLimitBytes) : <span class="wait-block" />}</dd>
                </div>
              )}
              {version !== "" && (
                <div class="canister-info__item">
                  <dt>Backend version</dt>
                  <dd>{version ?? <span class="wait-block" />}</dd>
                </div>
              )}
              {/* A cloud engine holds 0 cycles by design: only a balance is worth a line. */}
              {r && r.cycles > 0 && (
                <div class="canister-info__item">
                  <dt>Cycles</dt>
                  <dd>{formatCycles(r.cycles)}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
      {r && memoryWarning(r) && (
        <p class="canister-info__warning">
          <MemoryText r={r} />
        </p>
      )}
    </section>
  );
}
