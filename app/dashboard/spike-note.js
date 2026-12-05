// The note under the metric row for a spike day bar.
// Pure module: no DOM.
import { html } from "@cloud-engine-analytics/shared/ui/html.js";
import { formatMetric, unitOf } from "@cloud-engine-analytics/shared/metrics.js";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function spikeNoteHtml({ day, value, median, metric, top }) {
  const weekday = WEEKDAYS[(((Number(day) + 4) % 7) + 7) % 7];
  const m = Number(median) || 0;
  const how = m > 0 ? `${((Number(value) || 0) / m).toFixed(1)}× the usual` : "well above the usual";
  const first = html`Spike: ${how} ${weekday} (median ${formatMetric(m, metric)} ${unitOf(m, metric)}).`;
  let second;
  if (top === undefined) second = html`Loading the top source and page…`;
  else if (top === null) second = html`The top source and page could not be loaded.`;
  else {
    const name = (v) => (v == null ? "none" : v);
    second = html`Top source: ${name(top.source)} · Top page: ${name(top.page)}`;
  }
  return html`${first}<br>${second}`;
}
