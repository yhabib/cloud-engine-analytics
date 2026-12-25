// The menu of the header on a phone. The nav is a popover: the browser opens it, closes it on Escape and gives
// the focus back. This script adds the state of the button and closes the menu in the other cases.

const button = document.querySelector<HTMLButtonElement>("[popovertarget='land-nav']");
const nav = document.getElementById("land-nav");

if (button && nav && "popover" in HTMLElement.prototype) {
  const close = (): void => {
    if (nav.matches(":popover-open")) nav.hidePopover();
  };
  button.setAttribute("aria-expanded", "false");
  nav.addEventListener("beforetoggle", (event) => {
    button.setAttribute("aria-expanded", String((event as ToggleEvent).newState === "open"));
  });
  // Safari does not focus a button on a click, and Escape gives the focus back only to a focused element.
  button.addEventListener("click", () => button.focus());
  nav.addEventListener("click", (event) => {
    if ((event.target as Element).closest("a")) close();
  });
  // Safari before iOS 18.3 does not close a popover on a tap outside.
  document.addEventListener("pointerdown", (event) => {
    const target = event.target as Node;
    if (!nav.contains(target) && !button.contains(target)) close();
  });
  matchMedia("(min-width: 901px)").addEventListener("change", close);
}
