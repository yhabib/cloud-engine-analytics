import { start } from "./tracker";
import type { Props } from "./beacon";

export type { Props };

export type Tracker = { track(name: string, props?: Props): void };

let instance: Tracker | undefined;

export function init(options: { siteId: string; canisterUrl: string }): Tracker {
  if (typeof window === "undefined") return { track() {} };
  if (instance) return instance;
  const attrs: Record<string, string> = {
    "data-site-id": options.siteId,
    "data-canister-url": options.canisterUrl,
  };
  instance = start(window, {
    getAttribute: (name) => attrs[name] ?? null,
  });
  return instance;
}
