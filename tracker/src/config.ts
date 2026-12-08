import { parseExclude, parsePatterns } from "./paths";

export type Config = {
  site: string;
  endpoint: string;
  hashRoutes: boolean;
  allowLocalhost: boolean;
  patterns: string[];
  exclude: RegExp[];
};

export function readConfig(script: { getAttribute(name: string): string | null } | null): Config | null {
  const site = script?.getAttribute("data-site-id")?.trim();
  const url = script?.getAttribute("data-canister-url")?.trim();
  const hashRoutes = script?.getAttribute("data-hash-routes")?.trim() !== "false";
  const allowLocalhost = script?.getAttribute("data-allow-localhost")?.trim() === "true";
  return site && url
    ? {
        site,
        endpoint: url.replace(/\/+$/, "") + "/e?site=" + encodeURIComponent(site),
        allowLocalhost,
        hashRoutes,
        patterns: parsePatterns(script?.getAttribute("data-path-patterns")),
        exclude: parseExclude(script?.getAttribute("data-exclude")),
      }
    : null;
}

export function isLocalhost(hostname: string): boolean {
  return /^(|(.*\.)?localhost|0\.0\.0\.0|\[?::1]?)$|^127\./.test(hostname);
}
