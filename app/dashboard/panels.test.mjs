import test from "node:test";
import assert from "node:assert/strict";
import * as panels from "./panels.js";
import { renderLoading as renderLoadingHtml, renderError as renderErrorHtml } from "./panels.js";
const renderLoading = (...args) => String(renderLoadingHtml(...args));
const renderError = (...args) => String(renderErrorHtml(...args));

test("the old report is gone", () => {
  assert.deepEqual(Object.keys(panels).sort(), ["renderError", "renderLoading"]);
});

test("loading and error states", () => {
  assert.match(renderLoading(), /aria-busy="true"/);
  assert.match(renderLoading(), /Loading…/);
  assert.doesNotMatch(renderLoading(), /role=/);
  const err = renderError("<script>bad</script>");
  assert.ok(!err.includes("<script>"));
  assert.match(err, /role="alert"/);
  assert.ok(err.includes('<button type="button" class="button" data-action="retry">Retry</button>'));
});
