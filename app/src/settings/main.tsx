import { render } from "preact";
import { SettingsPage } from "./SettingsPage.tsx";

const root = document.getElementById("app");
if (!root) throw new Error("settings page: missing element #app");
render(<SettingsPage />, root);
