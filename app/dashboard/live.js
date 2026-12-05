// @ts-check
// The live visitors count next to the site name.
/** @param {number} n */
export function liveText(n) {
  return n === 1 ? "1 current visitor" : `${n.toLocaleString("en-US")} current visitors`;
}

/**
 * @param {HTMLElement} el
 * @param {{ onOpen: () => void }} options
 */
export function mountLive(el, { onOpen }) {
  el.title = "Open Realtime";
  el.addEventListener("click", () => onOpen());
  return {
    /** @param {number | null | undefined} n */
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
      text.textContent = liveText(/** @type {number} */ (n));
      el.replaceChildren(dot, text);
      el.hidden = false;
    },
  };
}
