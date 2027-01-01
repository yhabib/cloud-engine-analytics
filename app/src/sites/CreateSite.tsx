import { useEffect, useRef, useState } from "preact/hooks";
import { errorMessage } from "../lib/errors.ts";
import { type FullClient, sitePath } from "../lib/shared.ts";
import { invalidField, keptError, validateCreate } from "../lib/validate.ts";

// The first site of a dashboard. `claimed`: the identity became the owner on this page a moment ago.
export function CreateSite({
  client,
  canister,
  claimed,
}: {
  client: FullClient;
  canister?: string;
  claimed?: boolean;
}) {
  const [id, setId] = useState("");
  const [origins, setOrigins] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  // The setup code step is gone, and the focus with it: the next step takes the focus.
  useEffect(() => {
    if (claimed) first.current?.focus();
  }, [claimed]);

  const edit = (nextId: string, nextOrigins: string) => {
    setId(nextId);
    setOrigins(nextOrigins);
    if (error) setError(keptError(error, validateCreate(nextId, nextOrigins, [])));
  };

  const check = validateCreate(id, origins, []);
  const onSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (busy) return;
    if ("error" in check) {
      setError(check.error);
      return;
    }
    setError("");
    setBusy(true);
    try {
      await client.addSite(check.id, check.origins);
    } catch (err) {
      setBusy(false);
      setError(errorMessage(err));
      return;
    }
    window.location.assign(sitePath(check.id, { canister }));
  };

  return (
    <div class="first-site">
      {claimed && (
        <p class="first-site__done" role="status" data-claimed>
          You are the owner.
        </p>
      )}
      <div class="panel first-site__panel">
        <h2 class="panel-title">Add your first site</h2>
        <form class="settings__form" data-form="create-site" noValidate onSubmit={onSubmit}>
          <div class="field">
            <label class="field__label" for="create-site-id">
              Site ID
            </label>
            <input
              ref={first}
              class="input"
              id="create-site-id"
              name="id"
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              placeholder="my-site"
              aria-describedby="create-site-id-hint"
              aria-invalid={invalidField(error, check, "id")}
              value={id}
              onInput={(e) => edit((e.currentTarget as HTMLInputElement).value, origins)}
            />
            <span class="field__hint" id="create-site-id-hint">
              A short name: lowercase letters, digits and hyphens.
            </span>
          </div>
          <div class="field">
            <label class="field__label" for="create-site-origins">
              Origins
            </label>
            <textarea
              class="input"
              id="create-site-origins"
              name="origins"
              rows={2}
              autocapitalize="off"
              spellcheck={false}
              placeholder="https://example.com"
              aria-describedby="create-site-origins-hint"
              aria-invalid={invalidField(error, check, "origins")}
              value={origins}
              onInput={(e) => edit(id, (e.currentTarget as HTMLTextAreaElement).value)}
            />
            <span class="field__hint" id="create-site-origins-hint">
              The addresses of your site, one per line. Only visits from these addresses count.
            </span>
          </div>
          <p class="settings__error" data-form-error role="alert">
            {error}
          </p>
          <button type="submit" class="button button--primary" disabled={busy}>
            Create site
          </button>
        </form>
      </div>
    </div>
  );
}
