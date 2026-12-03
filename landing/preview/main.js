import { createClient } from "../dashboard/api.js";
import { todayDay } from "../dashboard/range.js";
import { loadPreview } from "./load.js";

const el = document.getElementById("preview");
if (el) loadPreview(el, { createClient, todayDay });
