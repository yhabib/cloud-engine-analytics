import { start } from "./tracker";

export type Tracker = { track(name: string, value?: string): void };

let instance: Tracker | undefined;

export function init(options: {
  siteId: string;
  canisterUrl: string;
  hashRoutes?: boolean;
  pathPatterns?: string[];
}): Tracker {
  if (typeof window === "undefined") return { track() {} };
  if (instance) return instance;
  const attrs: Record<string, string> = {
    "data-site-id": options.siteId,
    "data-canister-url": options.canisterUrl,
  };
  if (options.hashRoutes === false) attrs["data-hash-routes"] = "false";
  if (options.pathPatterns?.length) attrs["data-path-patterns"] = options.pathPatterns.join(" ");
  instance = start(window, {
    getAttribute: (name) => attrs[name] ?? null,
  });
  return instance;
}
