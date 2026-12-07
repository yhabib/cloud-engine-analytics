export function footerVersions(appVersion: string, backendVersion?: string | null): string {
  const app = `App ${appVersion}`;
  if (backendVersion === undefined) return app;
  return `${app} · Backend ${backendVersion ?? "unknown"}`;
}
