import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { IDL } from "@icp-sdk/core/candid";
import { Principal } from "@icp-sdk/core/principal";
import { AuthClient } from "@icp-sdk/auth/client";

const II_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";
const DEFAULT_PROVIDER = "https://id.ai";

// Hand-written to match canister/analytics.did (only the methods the dashboard calls).
export const idlFactory = ({ IDL }) => {
  const Count = IDL.Record({
    bounces: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Row = IDL.Record({ key: IDL.Text, sessions: IDL.Nat, views: IDL.Nat, visitors: IDL.Nat });
  const DayRow = IDL.Record({
    bounces: IDL.Nat,
    day: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const EventRow = IDL.Record({ count: IDL.Nat, name: IDL.Text, visitors: IDL.Nat });
  const EventDayRow = IDL.Record({ count: IDL.Nat, day: IDL.Nat, name: IDL.Text, visitors: IDL.Nat });
  const PageRow = IDL.Record({ bounces: IDL.Nat, exits: IDL.Nat, key: IDL.Text, sessions: IDL.Nat, views: IDL.Nat });
  const Stats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    eventDays: IDL.Vec(EventDayRow),
    events: IDL.Vec(EventRow),
    exitPages: IDL.Vec(PageRow),
    from: IDL.Nat,
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    pages: IDL.Vec(PageRow),
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    rejected: IDL.Nat,
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
    utmMediums: IDL.Vec(Row),
    utmCampaigns: IDL.Vec(Row),
    refs: IDL.Vec(Row),
  });
  const SiteInfo = IDL.Record({
    id: IDL.Text,
    isPublic: IDL.Bool,
    origins: IDL.Vec(IDL.Text),
    pathPatterns: IDL.Vec(IDL.Text),
  });
  const HourRow = IDL.Record({
    bounces: IDL.Nat,
    hour: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const SiteHours = IDL.Record({ site: IDL.Text, hours: IDL.Vec(HourRow) });
  const MinuteRow = IDL.Record({ minute: IDL.Nat, views: IDL.Nat, visitors: IDL.Nat });
  const Realtime = IDL.Record({ live: IDL.Nat, minutes: IDL.Vec(MinuteRow) });
  const Resources = IDL.Record({ cycles: IDL.Nat, memoryBytes: IDL.Nat, stableMemoryBytes: IDL.Nat });
  const Result = (T) => IDL.Variant({ ok: T, err: IDL.Text });
  return IDL.Service({
    resources: IDL.Func([], [Resources], ["query"]),
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(Stats)], ["query"]),
    hourly: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(IDL.Vec(HourRow))], ["query"]),
    overview: IDL.Func([IDL.Nat, IDL.Nat], [Result(IDL.Vec(SiteHours))], ["query"]),
    realtime: IDL.Func([IDL.Text], [Result(Realtime)], ["query"]),
    live: IDL.Func([IDL.Text], [Result(IDL.Nat)], ["query"]),
    list_sites: IDL.Func([], [Result(IDL.Vec(SiteInfo))], ["query"]),
    list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
    add_site: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [Result(IDL.Null)], []),
    remove_site: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    set_path_patterns: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [], []),
    set_site_public: IDL.Func([IDL.Text, IDL.Bool], [Result(IDL.Null)], []),
    delete_site_data: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    get_owners: IDL.Func([], [Result(IDL.Vec(IDL.Principal))], ["query"]),
    add_owner: IDL.Func([IDL.Principal], [Result(IDL.Null)], []),
    add_viewer: IDL.Func([IDL.Text, IDL.Principal], [], []),
    list_viewers: IDL.Func([IDL.Text], [IDL.Vec(IDL.Principal)], ["query"]),
    remove_viewer: IDL.Func([IDL.Text, IDL.Principal], [], []),
    remove_owner: IDL.Func([IDL.Principal], [Result(IDL.Null)], []),
  });
};

const num = (n) => Number(n);
const row = (r) => ({
  key: r.key,
  views: num(r.views),
  sessions: num(r.sessions),
  visitors: num(r.visitors),
});
const count = (c) => ({
  views: num(c.views),
  sessions: num(c.sessions),
  visitors: num(c.visitors),
  bounces: num(c.bounces),
});

const pageRow = (p) => ({
  key: p.key,
  views: num(p.views),
  sessions: num(p.sessions),
  exits: num(p.exits),
  bounces: num(p.bounces),
});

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
    utmMediums: s.utmMediums.map(row),
    utmCampaigns: s.utmCampaigns.map(row),
    refs: s.refs.map(row),
    devices: s.devices.map(row),
    browsers: s.browsers.map(row),
    oses: s.oses.map(row),
    languages: s.languages.map(row),
    timeZones: s.timeZones.map(row),
    events: s.events.map((e) => ({ name: e.name, count: num(e.count), visitors: num(e.visitors) })),
    eventDays: s.eventDays.map((e) => ({
      day: num(e.day),
      name: e.name,
      count: num(e.count),
      visitors: num(e.visitors),
    })),
    rejected: num(s.rejected),
    pages: s.pages.map(pageRow),
    exitPages: s.exitPages.map(pageRow),
  };
}

const hourRow = (h) => ({
  hour: num(h.hour),
  views: num(h.views),
  sessions: num(h.sessions),
  visitors: num(h.visitors),
  bounces: num(h.bounces),
});
const toRealtime = (r) => ({
  live: num(r.live),
  minutes: r.minutes.map((m) => ({ minute: num(m.minute), views: num(m.views), visitors: num(m.visitors) })),
});

const toSite = (s) => ({
  id: s.id,
  origins: [...s.origins],
  isPublic: Boolean(s.isPublic),
  pathPatterns: [...(s.pathPatterns ?? [])],
});

// A canister error comes from the `err` of a Result (see `unwrap`). `toError` is for real
// call failures (network errors, or a trap for any other reason): it keeps the trap text, e.g. from
// `... Reject text: Canister trapped: some reason`.
function toError(e) {
  const raw = String((e && (e.message ?? e.reject_message)) ?? e ?? "");
  const m = raw.match(/Reject text:\s*([\s\S]*?)(?:\n|$)/i);
  let text = (m ? m[1] : raw).trim();
  const trap = text.match(/trapped(?: explicitly)?:\s*([\s\S]*)$/i);
  if (trap) text = trap[1].trim();
  return new Error(text || "request failed");
}

// Returns the value of `{ ok }`; throws an Error with the text of `{ err }`.
function unwrap(result) {
  if ("ok" in result) return result.ok;
  throw new Error(result.err);
}

async function call(fn) {
  try {
    return await fn();
  } catch (e) {
    throw toError(e);
  }
}

function parsePrincipal(text) {
  try {
    return Principal.fromText(String(text));
  } catch {
    throw new Error("invalid principal");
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
    resources: () =>
      call(async () => {
        const r = await (await getActor()).resources();
        return {
          cycles: Number(r.cycles),
          stableMemoryBytes: Number(r.stableMemoryBytes),
          memoryBytes: Number(r.memoryBytes),
        };
      }),
    stats: (site, from, to) =>
      call(async () => toStats(unwrap(await (await getActor()).stats(site, BigInt(from), BigInt(to))))),
    hourly: (site, fromHour, toHour) =>
      call(async () =>
        unwrap(await (await getActor()).hourly(site, BigInt(fromHour), BigInt(toHour))).map(hourRow),
      ),
    overview: (fromHour, toHour) =>
      call(async () =>
        unwrap(await (await getActor()).overview(BigInt(fromHour), BigInt(toHour))).map((e) => ({
          site: e.site,
          hours: e.hours.map(hourRow),
        })),
      ),
    realtime: (site) => call(async () => toRealtime(unwrap(await (await getActor()).realtime(site)))),
    live: (site) => call(async () => num(unwrap(await (await getActor()).live(site)))),
    listSites: () => call(async () => unwrap(await (await getActor()).list_sites()).map(toSite)),
    listPublicSites: () => call(async () => [...(await (await getActor()).list_public_sites())]),
    addSite: (id, origins) =>
      call(async () => {
        unwrap(await (await getActor()).add_site(id, origins));
      }),
    removeSite: (id) =>
      call(async () => {
        unwrap(await (await getActor()).remove_site(id));
      }),
    setPathPatterns: (id, patterns) =>
      call(async () => {
        await (await getActor()).set_path_patterns(id, patterns);
      }),
    setSitePublic: (id, isPublic) =>
      call(async () => {
        unwrap(await (await getActor()).set_site_public(id, Boolean(isPublic)));
      }),
    deleteSiteData: (id) =>
      call(async () => {
        unwrap(await (await getActor()).delete_site_data(id));
      }),
    getOwners: () => call(async () => unwrap(await (await getActor()).get_owners()).map((p) => p.toText())),
    addOwner: (principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        unwrap(await (await getActor()).add_owner(p));
      }),
    removeOwner: (principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        unwrap(await (await getActor()).remove_owner(p));
      }),
    listViewers: (site) =>
      call(async () => (await (await getActor()).list_viewers(site)).map((p) => p.toText())),
    addViewer: (site, principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        await (await getActor()).add_viewer(site, p);
      }),
    removeViewer: (site, principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        await (await getActor()).remove_viewer(site, p);
      }),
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
