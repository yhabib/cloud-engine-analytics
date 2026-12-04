// Compact menu: the toggle shows or hides the nav (the CSS keys off aria-expanded).
export function mountNav(toggle, nav) {
  const doc = toggle.ownerDocument;
  const isOpen = () => toggle.getAttribute("aria-expanded") === "true";
  const onDoc = (e) => {
    if (!toggle.contains(e.target) && !nav.contains(e.target)) close();
  };
  const onKey = (e) => {
    if (e.key === "Escape" && isOpen()) {
      close();
      toggle.focus();
    }
  };
  function close() {
    toggle.setAttribute("aria-expanded", "false");
    doc.removeEventListener("click", onDoc);
  }
  function open() {
    toggle.setAttribute("aria-expanded", "true");
    doc.addEventListener("click", onDoc);
    const first = nav.querySelector("a");
    if (first) first.focus();
  }
  toggle.addEventListener("click", () => (isOpen() ? close() : open()));
  toggle.addEventListener("keydown", onKey);
  nav.addEventListener("keydown", onKey);
  nav.addEventListener("click", (e) => {
    let n = e.target;
    while (n && n !== nav) {
      if (n.tagName === "A") return close();
      n = n.parent ?? n.parentNode;
    }
  });
  return { close };
}
