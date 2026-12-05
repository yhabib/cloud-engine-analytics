// @ts-check
// The live visitors count next to the site name.
export function liveText(n) {
  return n === 1 ? "1 current visitor" : `${n.toLocaleString("en-US")} current visitors`;
}

export function mountLive(el, { onOpen }) {
  el.title = "Open Realtime";
  el.addEventListener("click", () => onOpen());
  return {
    update(n) {
      if (n === null || n === undefined) {
        el.hidden = true;
        return;
      }
      const doc = el.ownerDocument;
      const dot = doc.createElement("span");
      dot.className = "dash-live-dot";
      dot.setAttribute("aria-hidden", "true");
      const text = doc.createElement("span");
      text.textContent = liveText(n);
      el.replaceChildren(dot, text);
      el.hidden = false;
    },
  };
}
