// One chunk for the Conversions panel and its tabs, so each tab does not pay for its own. The record of the page
// shape is here too: it runs after the report is complete.
export { Conversions } from "./Conversions.tsx";
export { recordShape } from "./shape-record.ts";
