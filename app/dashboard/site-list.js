import { escape } from "./chart.js";
import { sitePath } from "./routes.js";

// The sites page: one link per site. `range`, `metric` and `canister` are
// carried into each link only when given.
export function renderSiteList({ sites, range, metric, canister }) {
  const items = sites
    .map((id) => `<li><a class="site-list__link" href="${escape(sitePath(id, { range, metric, canister }))}">${escape(id)}</a></li>`)
    .join("\n");
  return `<div class="dashboard__state" data-site-list>
<ul class="site-list">
${items}
</ul>
</div>`;
}
