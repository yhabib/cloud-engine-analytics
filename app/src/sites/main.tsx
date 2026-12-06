import { render } from "preact";
import { SitesPage } from "./SitesPage.tsx";

const root = document.getElementById("app");
if (!root) throw new Error("sites page: missing element #app");
render(<SitesPage />, root);
