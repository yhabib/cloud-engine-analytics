import { useId, useState } from "preact/hooks";
import { docsPart } from "../lib/docs-url.ts";
import { type AutoEvent, installSnippet } from "../lib/onboarding.ts";
import { outsideLinkAttrs } from "../lib/outside-link.ts";
import { CommandBlock } from "./CopyButton.tsx";

const EVENTS: { event: AutoEvent; label: string }[] = [
  { event: "outbound", label: "Clicks on outbound links" },
  { event: "downloads", label: "Downloads" },
];

// The script tag of a site, with the choice of what it measures. The choice is not stored.
export function InstallTag(props: { site: string; canisterId: string | null }) {
  const id = useId();
  const [auto, setAuto] = useState(false);
  const [picked, setPicked] = useState<AutoEvent[]>([]);
  const { protocol, host, origin } = window.location;
  const snippet = installSnippet({
    site: props.site,
    canisterId: props.canisterId,
    trackerUrl: `${origin}/tracker.js`,
    location: { protocol, host },
    auto,
    events: picked,
  });
  const docs = docsPart("docs-auto-events");
  return (
    <div class="install-tag">
      <fieldset class="install-tag__choices">
        <legend>What the tag measures</legend>
        <label class="install-tag__choice">
          <input
            type="radio"
            name={`${id}-script`}
            checked={!auto}
            onChange={() => setAuto(false)}
            aria-labelledby={`${id}-views`}
            aria-describedby={`${id}-views-hint`}
          />
          <span id={`${id}-views`}>Page views</span>
          <span class="install-tag__hint" id={`${id}-views-hint`}>
            The smallest script, <code>tracker.js</code>.
          </span>
        </label>
        <label class="install-tag__choice">
          <input
            type="radio"
            name={`${id}-script`}
            checked={auto}
            onChange={() => setAuto(true)}
            aria-labelledby={`${id}-auto`}
            aria-describedby={`${id}-auto-hint`}
          />
          <span id={`${id}-auto`}>Page views, time on page and scroll depth</span>
          <span class="install-tag__hint" id={`${id}-auto-hint`}>
            The script <code>tracker.auto.js</code>. It sends one more beacon when the visitor leaves the page.
          </span>
        </label>
        <div class="install-tag__events">
          {EVENTS.map(({ event, label }) => (
            <label key={event} class="install-tag__choice">
              <input
                type="checkbox"
                disabled={!auto}
                // With "Page views" the tag has no events, so no box shows a tick.
                checked={auto && picked.includes(event)}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  setPicked((list) => (on ? [...list, event] : list.filter((x) => x !== event)));
                }}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <CommandBlock name="snippet" text={snippet} />
      <a class="install-tag__docs" href={docs} {...outsideLinkAttrs(docs)}>
        About the two scripts
      </a>
    </div>
  );
}
