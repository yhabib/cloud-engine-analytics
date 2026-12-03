export type Config = { site: string; endpoint: string };

export function readConfig(
  script: { getAttribute(name: string): string | null } | null,
): Config | null {
  const site = script?.getAttribute("data-site-id")?.trim();
  const url = script?.getAttribute("data-canister-url")?.trim();
  return site && url ? { site, endpoint: url.replace(/\/+$/, "") + "/e?site=" + encodeURIComponent(site) } : null;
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
