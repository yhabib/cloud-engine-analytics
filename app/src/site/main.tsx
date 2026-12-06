import { render } from "preact";
import { SitePage } from "./SitePage.tsx";

const root = document.getElementById("app");
if (!root) throw new Error("site page: missing element #app");
render(<SitePage />, root);
