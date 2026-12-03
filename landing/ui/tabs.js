export function nextTabIndex(current, key, count) {
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

function wire(tabs) {
  const tabEls = [...tabs.querySelectorAll('[role="tab"]')];
  const select = (index, focus) => {
    tabEls.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.setAttribute("tabindex", on ? "0" : "-1");
      const panel = document.getElementById(tab.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
    });
    if (focus) tabEls[index].focus();
  };
  tabEls.forEach((tab, i) => {
    tab.addEventListener("click", () => select(i, false));
    tab.addEventListener("keydown", (event) => {
      const next = nextTabIndex(i, event.key, tabEls.length);
      if (next === null) return;
      event.preventDefault();
      select(next, true);
    });
  });
}

export function init(root) {
  root.querySelectorAll("[data-tabs]").forEach((tabs) => {
    if (tabs.dataset.tabsWired) return;
    tabs.dataset.tabsWired = "true";
    wire(tabs);
  });
}

if (typeof document !== "undefined") init(document);
