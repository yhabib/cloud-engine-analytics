import { useState } from "preact/hooks";
import { Tabs, type TabSpec } from "../components/Tabs.tsx";
import type { Filter } from "../lib/shared.ts";
import { Events } from "./Events.tsx";
import { Funnels } from "./Funnels.tsx";
import { Goals } from "./Goals.tsx";
import { type NoteRequest, Notes } from "./Notes.tsx";
import type { SiteActions, SiteState } from "./types.ts";

// One panel for what the visitors did: goals, events, funnels and, for an owner, the notes.
export function Conversions(props: {
  state: SiteState;
  actions: SiteActions;
  onFilter?: (filter: Filter) => void;
  noteRequest: NoteRequest | null;
}) {
  const { state, actions, onFilter, noteRequest } = props;
  const realtime = state.range === "realtime";
  const [picked, setPicked] = useState<string | null>(null);
  // An address with a funnel opens on that funnel.
  const [funnelAsked] = useState(() => new URLSearchParams(location.search).has("funnel"));

  // The key N asks for the note of a day: show the Notes tab.
  const [seen, setSeen] = useState<NoteRequest | null>(null);
  if (noteRequest !== seen) {
    setSeen(noteRequest);
    if (noteRequest) setPicked("notes");
  }

  const { goals, funnels } = state;
  const hasGoals = (goals.data?.goals.length ?? 0) > 0;
  const hasFunnels = (funnels.list?.length ?? 0) > 0;
  // A viewer cannot add a goal or a funnel, so an empty tab says nothing to them.
  const tabs: TabSpec[] = [];
  if (!realtime && (state.owner || hasGoals))
    tabs.push({
      id: "goals",
      title: "Goals",
      body: <Goals state={state} onRetry={actions.retry} onFilter={onFilter} />,
    });
  tabs.push({
    id: "events",
    title: "Events",
    body: <Events state={state} onRetry={actions.retry} onSelect={actions.selectEvent} onFilter={onFilter} />,
  });
  if (!realtime && (state.owner || hasFunnels || funnelAsked))
    tabs.push({ id: "funnels", title: "Funnels", body: <Funnels state={state} actions={actions} /> });

  // The first tab with data, else Goals. Goals keeps the place while it loads, so the panel does not jump twice.
  const goalsFirst = hasGoals || (state.owner && (goals.status === "idle" || goals.status === "loading"));
  const hasEvents = (state.stats?.events.length ?? 0) > 0;
  const first = realtime
    ? "events"
    : funnelAsked && (hasFunnels || !funnels.list)
      ? "funnels"
      : goalsFirst
        ? "goals"
        : hasEvents
          ? "events"
          : hasFunnels
            ? "funnels"
            : state.owner
              ? "goals"
              : "events";
  const selected = picked !== null && (picked === "notes" || tabs.some((t) => t.id === picked)) ? picked : first;

  if (state.owner && state.site) {
    tabs.push({
      id: "notes",
      title: "Notes",
      body: (
        <Notes key={state.site} state={state} actions={actions} request={noteRequest} shown={selected === "notes"} />
      ),
    });
  }

  return (
    <Tabs
      title="Conversions"
      name="conversions"
      tabs={tabs}
      selected={selected}
      onSelect={setPicked}
      picked={selected !== first || state.eventProps.event !== null}
      wide
    />
  );
}
