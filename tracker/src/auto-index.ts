import { listenAutoEvents, parseAutoEvents } from "./auto";
import { start } from "./tracker";

const script = document.currentScript;
const queue = Array.isArray(window.cea?.q) ? window.cea.q : [];
const api = start(window, script);
window.cea = api;
for (const item of queue) {
  if (Array.isArray(item)) api.track(item[0], item[1]);
}
if (Object.values(window.__cea ?? {}).includes(api)) {
  listenAutoEvents(document, window.location, api, parseAutoEvents(script?.getAttribute("data-auto-events")));
}
