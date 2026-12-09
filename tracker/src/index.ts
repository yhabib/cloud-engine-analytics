import { start, type TrackValue } from "./tracker";

declare global {
  interface Window {
    cea?: {
      q?: [string, TrackValue?][];
      track: (name: string, value?: TrackValue) => void;
    };
  }
}

const queue = Array.isArray(window.cea?.q) ? window.cea.q : [];
const api = start(window, document.currentScript);
window.cea = api;
for (const item of queue) {
  if (Array.isArray(item)) api.track(item[0], item[1]);
}
