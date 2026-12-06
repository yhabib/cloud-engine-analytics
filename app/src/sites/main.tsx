import { render } from "preact";
import { legacyRedirect } from "./legacy.ts";
import { SitesPage } from "./SitesPage.tsx";

const target = legacyRedirect(location);
if (target !== null) {
  location.replace(target);
} else {
  const root = document.getElementById("app");
  if (!root) throw new Error("sites page: missing element #app");
  render(<SitesPage />, root);
}
