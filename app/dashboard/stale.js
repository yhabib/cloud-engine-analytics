export function markStale(elements, on) {
  for (const element of elements) {
    if (on) element?.setAttribute("data-stale", "");
    else element?.removeAttribute("data-stale");
  }
}

export function markBusy(element, on) {
  if (on) element?.setAttribute("aria-busy", "true");
  else element?.removeAttribute("aria-busy");
}
