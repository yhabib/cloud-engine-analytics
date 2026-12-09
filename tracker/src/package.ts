import { listenAutoEvents } from "./auto";
import { start } from "./tracker";

export type PropValue = string | number | boolean;
export type TrackProps = Record<string, PropValue>;
export type TrackOptions = {
  value?: string;
  props?: TrackProps;
  revenue?: { amount: number | string; currency: string };
};
export type Tracker = { track(name: string, value?: string | TrackOptions): void };

export function init(options: {
  siteId: string;
  canisterUrl: string;
  hashRoutes?: boolean;
  allowLocalhost?: boolean;
  pathPatterns?: string[];
  autoEvents?: ("outbound" | "downloads")[];
}): Tracker {
  if (typeof window === "undefined") return { track() {} };
  const attrs: Record<string, string> = {
    "data-site-id": options.siteId,
    "data-canister-url": options.canisterUrl,
  };
  if (options.hashRoutes === false) attrs["data-hash-routes"] = "false";
  if (options.allowLocalhost === true) attrs["data-allow-localhost"] = "true";
  if (options.pathPatterns?.length) attrs["data-path-patterns"] = options.pathPatterns.join(" ");
  const tracker = start(window, {
    getAttribute: (name) => attrs[name] ?? null,
  });
  if (options.autoEvents?.length && Object.values(window.__cea ?? {}).includes(tracker)) {
    listenAutoEvents(window.document, window.location, tracker, {
      outbound: options.autoEvents.includes("outbound"),
      downloads: options.autoEvents.includes("downloads"),
    });
  }
  return tracker;
}
