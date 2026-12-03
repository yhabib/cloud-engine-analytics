import { start } from "./tracker";

export const { track } = start(window, document.currentScript);
