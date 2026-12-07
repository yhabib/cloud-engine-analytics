import { start } from "./tracker";

export type Tracker = { track(name: string, value?: string): void };

export function init(options: {
  siteId: string;
  canisterUrl: string;
  hashRoutes?: boolean;
  allowLocalhost?: boolean;
  pathPatterns?: string[];
}): Tracker {
  if (typeof window === "undefined") return { track() {} };
  const attrs: Record<string, string> = {
    "data-site-id": options.siteId,
    "data-canister-url": options.canisterUrl,
  };
  if (options.hashRoutes === false) attrs["data-hash-routes"] = "false";
  if (options.allowLocalhost === true) attrs["data-allow-localhost"] = "true";
  if (options.pathPatterns?.length) attrs["data-path-patterns"] = options.pathPatterns.join(" ");
  return start(window, {
    getAttribute: (name) => attrs[name] ?? null,
  });
}
