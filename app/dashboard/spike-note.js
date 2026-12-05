// The note under the metric row for a spike day bar.
// Pure module: no DOM.
import { escape } from "../lib/escape.js";
import { formatMetric, unitOf } from "./metrics.js";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function spikeNoteHtml({ day, value, median, metric, top }) {
  const weekday = WEEKDAYS[(((Number(day) + 4) % 7) + 7) % 7];
  const m = Number(median) || 0;
  const how = m > 0 ? `${((Number(value) || 0) / m).toFixed(1)}× the usual` : "well above the usual";
  const first = `Spike: ${how} ${weekday} (median ${escape(formatMetric(m, metric))} ${escape(unitOf(m, metric))}).`;
  let second;
  if (top === undefined) second = "Loading the top source and page…";
  else if (top === null) second = "The top source and page could not be loaded.";
  else {
    const name = (v) => (v == null ? "none" : escape(v));
    second = `Top source: ${name(top.source)} · Top page: ${name(top.page)}`;
  }
  return `${first}<br>${second}`;
}
