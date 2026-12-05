import { parsePatterns } from "./paths";

export type Config = { site: string; endpoint: string; hashRoutes: boolean; patterns: string[] };

export function readConfig(script: { getAttribute(name: string): string | null } | null): Config | null {
  const site = script?.getAttribute("data-site-id")?.trim();
  const url = script?.getAttribute("data-canister-url")?.trim();
  const hashRoutes = script?.getAttribute("data-hash-routes")?.trim() !== "false";
  return site && url
    ? {
        site,
        endpoint: url.replace(/\/+$/, "") + "/e?site=" + encodeURIComponent(site),
        hashRoutes,
        patterns: parsePatterns(script?.getAttribute("data-path-patterns")),
      }
    : null;
}

export function isLocalhost(hostname: string): boolean {
  return (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.startsWith("127.") ||
    hostname === "0.0.0.0" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}
