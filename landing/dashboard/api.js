import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";
import { AuthClient } from "@icp-sdk/auth/client";

const II_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";
const DEFAULT_PROVIDER = "https://id.ai";

// Hand-written to match canister/analytics.did (only the methods the dashboard calls).
export const idlFactory = ({ IDL }) => {
  const Count = IDL.Record({ sessions: IDL.Nat, views: IDL.Nat, visitors: IDL.Nat });
  const Row = IDL.Record({ key: IDL.Text, sessions: IDL.Nat, views: IDL.Nat, visitors: IDL.Nat });
  const DayRow = IDL.Record({ day: IDL.Nat, sessions: IDL.Nat, views: IDL.Nat, visitors: IDL.Nat });
  const EventRow = IDL.Record({ count: IDL.Nat, name: IDL.Text });
  const Stats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    events: IDL.Vec(EventRow),
    from: IDL.Nat,
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
  });
  const SiteInfo = IDL.Record({ id: IDL.Text, isPublic: IDL.Bool, origins: IDL.Vec(IDL.Text) });
  return IDL.Service({
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Stats], ["query"]),
    list_sites: IDL.Func([], [IDL.Vec(SiteInfo)], ["query"]),
    list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
  });
};

const num = (n) => Number(n);
const count = (c) => ({ views: num(c.views), sessions: num(c.sessions), visitors: num(c.visitors) });
const row = (r) => ({ key: r.key, ...count(r) });

function toStats(s) {
  return {
    site: s.site,
    from: num(s.from),
    to: num(s.to),
    total: count(s.total),
    days: s.days.map((d) => ({ day: num(d.day), ...count(d) })),
    paths: s.paths.map(row),
    referrers: s.referrers.map(row),
    utmSources: s.utmSources.map(row),
    devices: s.devices.map(row),
    browsers: s.browsers.map(row),
    oses: s.oses.map(row),
    languages: s.languages.map(row),
    timeZones: s.timeZones.map(row),
    events: s.events.map((e) => ({ name: e.name, count: num(e.count) })),
  };
}

const toSite = (s) => ({ id: s.id, origins: [...s.origins], isPublic: Boolean(s.isPublic) });

// Keeps the canister's trap text, e.g. from
// `... Reject text: Canister trapped: not an owner`.
function toError(e) {
  const raw = String((e && (e.message ?? e.reject_message)) ?? e ?? "");
  const m = raw.match(/Reject text:\s*([\s\S]*?)(?:\n|$)/i);
  let text = (m ? m[1] : raw).trim();
  const trap = text.match(/trapped(?: explicitly)?:\s*([\s\S]*)$/i);
  if (trap) text = trap[1].trim();
  return new Error(text || "request failed");
}

async function call(fn) {
  try {
    return await fn();
  } catch (e) {
    throw toError(e);
  }
}

export function createClient({ canisterId, identity, host, actor } = {}) {
  let real = actor;
  const getActor = async () => {
    if (!real) {
      const agent = await HttpAgent.create({
        host: host ?? window.location.origin,
        ...(identity ? { identity } : {}),
      });
      real = Actor.createActor(idlFactory, { agent, canisterId });
    }
    return real;
  };
  return {
    stats: (site, from, to) =>
      call(async () => toStats(await (await getActor()).stats(site, BigInt(from), BigInt(to)))),
    listSites: () => call(async () => (await (await getActor()).list_sites()).map(toSite)),
    listPublicSites: () => call(async () => [...(await (await getActor()).list_public_sites())]),
  };
}

export async function createAuth({ identityProvider = DEFAULT_PROVIDER } = {}) {
  const options =
    identityProvider === DEFAULT_PROVIDER
      ? {}
      : {
          identityProvider: {
            authorizeUrl: `${String(identityProvider).replace(/\/+$/, "")}/authorize`,
            canisterId: II_CANISTER_ID,
          },
        };
  const client = new AuthClient(options);
  await client.ready();
  let current = client.isAuthenticated() ? await client.getIdentity() : null;
  return {
    isAuthenticated: () => current !== null && client.isAuthenticated(),
    identity: () => (client.isAuthenticated() ? current : null),
    principal: () => (client.isAuthenticated() ? (client.getPrincipal()?.toText() ?? null) : null),
    async login() {
      try {
        current = await client.signIn();
      } catch (e) {
        throw new Error(String((e && e.message) || "Sign-in failed"));
      }
    },
    async logout() {
      await client.signOut();
      current = null;
    },
  };
}
