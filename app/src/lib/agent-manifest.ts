// The architecture manifest of the ICP service discovery (`/.well-known/ic-architecture`): it tells
// an AI agent which canister holds the stats. It is off by default: null unless the switch (the
// AGENT_MANIFEST variable of the build) is "on" and the build has an analytics ID. To publish the file
// is to accept the ICP MCP App Operator Terms, so only the operator of the app turns it on.
export function agentManifest(analyticsId: string, flag: string | undefined): string | null {
  if (!analyticsId || flag?.trim().toLowerCase() !== "on") return null;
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
