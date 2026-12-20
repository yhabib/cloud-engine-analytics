// The architecture manifest of the ICP service discovery (`/.well-known/ic-architecture`): it tells
// an AI agent which canister holds the stats. Null when the build has no analytics ID, or when the
// switch (the AGENT_MANIFEST variable of the build) is "off".
export function agentManifest(analyticsId: string, flag: string | undefined): string | null {
  if (!analyticsId || flag?.trim().toLowerCase() === "off") return null;
  const manifest = {
    version: "1.0.0",
    canisters: [
      {
        id: analyticsId,
        name: "analytics",
        role: "backend",
        description:
          "Privacy-first web analytics. Read-only queries: stats, filtered_stats, hourly, overview, realtime, conversions, funnel. Call get_api_doc first.",
      },
    ],
  };
  return `${JSON.stringify(manifest)}\n`;
}
