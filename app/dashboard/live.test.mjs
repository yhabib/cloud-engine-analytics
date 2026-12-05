import test from "node:test";
import assert from "node:assert/strict";
import { liveText, mountLive } from "./live.js";

test("liveText", () => {
  assert.equal(liveText(0), "0 current visitors");
  assert.equal(liveText(1), "1 current visitor");
  assert.equal(liveText(2), "2 current visitors");
  assert.equal(liveText(1234), "1,234 current visitors");
});

function fake() {
  const doc = {
    createElement: () => ({
      className: "",
      textContent: "",
      attrs: {},
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
    }),
  };
  return {
    ownerDocument: doc,
    hidden: true,
    title: "",
    children: [],
    listeners: {},
    replaceChildren(...c) {
      this.children = c;
    },
    addEventListener(t, f) {
      this.listeners[t] = f;
    },
  };
}

test("mountLive hides, shows the dot and text, and opens on click", () => {
  const el = fake();
  let opened = 0;
  const live = mountLive(el, { onOpen: () => opened++ });
  assert.equal(el.title, "Open Realtime");
  live.update(5);
  assert.equal(el.hidden, false);
  assert.equal(el.children[0].className, "dash-live-dot");
  assert.equal(el.children[0].attrs["aria-hidden"], "true");
  assert.equal(el.children[1].textContent, "5 current visitors");
  live.update(null);
  assert.equal(el.hidden, true);
  live.update(2);
  live.update(undefined);
  assert.equal(el.hidden, true);
  el.listeners.click();
  assert.equal(opened, 1);
});
