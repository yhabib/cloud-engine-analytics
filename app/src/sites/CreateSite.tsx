import { useState } from "preact/hooks";
import { errorMessage } from "../lib/errors.ts";
import { type FullClient, sitePath } from "../lib/shared.ts";
import { validateCreate } from "../lib/validate.ts";

export function CreateSite({ client, canister }: { client: FullClient; canister?: string }) {
  const [id, setId] = useState("");
  const [origins, setOrigins] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (busy) return;
    const check = validateCreate(id, origins, []);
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
    <div class="card onboarding">
      <div class="card__header">
        <h2 class="card__title">Create your first site</h2>
      </div>
      <div class="card__body">
        <form class="settings__form" data-form="create-site" noValidate onSubmit={onSubmit}>
          <div class="field">
            <label class="field__label" for="create-site-id">
              Site ID
            </label>
            <input
              class="input"
              id="create-site-id"
              name="id"
              type="text"
              autocomplete="off"
              spellcheck={false}
              aria-describedby="create-site-id-hint"
              value={id}
              onInput={(e) => setId((e.currentTarget as HTMLInputElement).value)}
            />
            <span class="field__hint" id="create-site-id-hint">
              A short name for this site, used in the tracking snippet. Lowercase letters, digits and hyphens, up to 64
              characters.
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
              rows={3}
              aria-describedby="create-site-origins-hint"
              value={origins}
              onInput={(e) => setOrigins((e.currentTarget as HTMLTextAreaElement).value)}
            />
            <span class="field__hint" id="create-site-origins-hint">
              The addresses your site is served from, one per line, like https://example.com. Visits from other
              addresses are not counted.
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
