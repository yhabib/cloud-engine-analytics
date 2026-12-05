// @ts-check
import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import { Principal } from "@icp-sdk/core/principal";
import { AuthClient } from "@icp-sdk/auth/client";

const II_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";
const DEFAULT_PROVIDER = "https://id.ai";

/** @typedef {import("../dashboard/types.js").Client} Client */
/** @typedef {import("../dashboard/types.js").Auth} Auth */
/** @typedef {import("../dashboard/types.js").Stats} Stats */
/** @typedef {import("../dashboard/types.js").HourRow} HourRow */
/** @typedef {import("../dashboard/types.js").Realtime} Realtime */
/** @typedef {import("../dashboard/types.js").SiteInfo} SiteInfo */
/** @typedef {import("../dashboard/types.js").Identity} Identity */
/** @typedef {import("@icp-sdk/core/principal").Principal} PrincipalT */

// Raw canister replies: Nat fields arrive as bigint.
/** @typedef {{ key: string, views: bigint, sessions: bigint, visitors: bigint }} RawRow */
/** @typedef {{ views: bigint, sessions: bigint, visitors: bigint, bounces: bigint }} RawCount */
/** @typedef {{ key: string, views: bigint, sessions: bigint, exits: bigint, bounces: bigint }} RawPageRow */
/** @typedef {RawCount & { hour: bigint }} RawHourRow */
/** @typedef {{ site: string, hours: RawHourRow[] }} RawSiteHours */
/** @typedef {{ minute: bigint, views: bigint, visitors: bigint }} RawMinuteRow */
/** @typedef {{ live: bigint, minutes: RawMinuteRow[] }} RawRealtime */
/** @typedef {{ id: string, origins: string[], isPublic: boolean, pathPatterns?: string[] }} RawSite */
/** @typedef {{ name: string, count: bigint, visitors: bigint }} RawEventRow */
/** @typedef {{ day: bigint, name: string, count: bigint, visitors: bigint }} RawEventDayRow */
/**
 * @typedef {{
 *   site: string, from: bigint, to: bigint, total: RawCount,
 *   days: (RawCount & { day: bigint })[],
 *   paths: RawRow[], referrers: RawRow[], utmSources: RawRow[], utmMediums: RawRow[],
 *   utmCampaigns: RawRow[], refs: RawRow[], devices: RawRow[], browsers: RawRow[],
 *   oses: RawRow[], languages: RawRow[], timeZones: RawRow[],
 *   events: RawEventRow[], eventDays: RawEventDayRow[], rejected: bigint,
 *   pages: RawPageRow[], exitPages: RawPageRow[],
 * }} RawStats
 */
/**
 * @template T
 * @typedef {{ ok: T } | { err: string }} Result
 */

/**
 * The methods of the actor that the client calls (Actor.createActor returns an untyped actor).
 * @typedef {{
 *   resources(): Promise<{ cycles: bigint, stableMemoryBytes: bigint, memoryBytes: bigint }>,
 *   stats(site: string, from: bigint, to: bigint): Promise<Result<RawStats>>,
 *   hourly(site: string, from: bigint, to: bigint): Promise<Result<RawHourRow[]>>,
 *   overview(from: bigint, to: bigint): Promise<Result<RawSiteHours[]>>,
 *   realtime(site: string): Promise<Result<RawRealtime>>,
 *   live(site: string): Promise<Result<bigint>>,
 *   list_sites(): Promise<Result<RawSite[]>>,
 *   list_public_sites(): Promise<string[]>,
 *   add_site(id: string, origins: string[]): Promise<Result<null>>,
 *   remove_site(id: string): Promise<Result<null>>,
 *   set_path_patterns(id: string, patterns: string[]): Promise<void>,
 *   set_site_public(id: string, isPublic: boolean): Promise<Result<null>>,
 *   delete_site_data(id: string): Promise<Result<null>>,
 *   get_owners(): Promise<Result<PrincipalT[]>>,
 *   add_owner(p: PrincipalT): Promise<Result<null>>,
 *   remove_owner(p: PrincipalT): Promise<Result<null>>,
 *   list_viewers(site: string): Promise<PrincipalT[]>,
 *   add_viewer(site: string, p: PrincipalT): Promise<void>,
 *   remove_viewer(site: string, p: PrincipalT): Promise<void>,
 * }} CanisterActor
 */

/**
 * The client of the dashboard (`Client`) plus the methods only the settings page uses.
 * @typedef {Client & {
 *   resources(): Promise<{ cycles: number, stableMemoryBytes: number, memoryBytes: number }>,
 *   setPathPatterns(id: string, patterns: string[]): Promise<void>,
 *   listViewers(site: string): Promise<string[]>,
 *   addViewer(site: string, principal: string): Promise<void>,
 *   removeViewer(site: string, principal: string): Promise<void>,
 * }} FullClient
 */

// Hand-written to match canister/analytics.did (only the methods the dashboard calls).
/** @param {{ IDL: typeof import("@icp-sdk/core/candid").IDL }} deps */
export const idlFactory = ({ IDL }) => {
  const Count = IDL.Record({
    bounces: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Row = IDL.Record({
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const DayRow = IDL.Record({
    bounces: IDL.Nat,
    day: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const EventRow = IDL.Record({
    count: IDL.Nat,
    name: IDL.Text,
    visitors: IDL.Nat,
  });
  const EventDayRow = IDL.Record({
    count: IDL.Nat,
    day: IDL.Nat,
    name: IDL.Text,
    visitors: IDL.Nat,
  });
  const PageRow = IDL.Record({
    bounces: IDL.Nat,
    exits: IDL.Nat,
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
  });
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
  const MinuteRow = IDL.Record({
    minute: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Realtime = IDL.Record({ live: IDL.Nat, minutes: IDL.Vec(MinuteRow) });
  const Resources = IDL.Record({
    cycles: IDL.Nat,
    memoryBytes: IDL.Nat,
    stableMemoryBytes: IDL.Nat,
  });
  /** @param {import("@icp-sdk/core/candid").IDL.Type} T */
  const Result = (T) => IDL.Variant({ ok: T, err: IDL.Text });
  return IDL.Service({
    resources: IDL.Func([], [Resources], ["query"]),
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(Stats)], ["query"]),
    hourly: IDL.Func(
      [IDL.Text, IDL.Nat, IDL.Nat],
      [Result(IDL.Vec(HourRow))],
      ["query"],
    ),
    overview: IDL.Func(
      [IDL.Nat, IDL.Nat],
      [Result(IDL.Vec(SiteHours))],
      ["query"],
    ),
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

/** @param {bigint | number} n */
const num = (n) => Number(n);
/** @param {RawRow} r */
const row = (r) => ({
  key: r.key,
  views: num(r.views),
  sessions: num(r.sessions),
  visitors: num(r.visitors),
});
/** @param {RawCount} c */
const count = (c) => ({
  views: num(c.views),
  sessions: num(c.sessions),
  visitors: num(c.visitors),
  bounces: num(c.bounces),
});

/** @param {RawPageRow} p */
const pageRow = (p) => ({
  key: p.key,
  views: num(p.views),
  sessions: num(p.sessions),
  exits: num(p.exits),
  bounces: num(p.bounces),
});

/**
 * The result has more fields than `Stats` (utmMediums, pages, ...): the code is right, `Stats` is narrower.
 * @param {RawStats} s
 * @returns {Stats & Record<string, unknown>}
 */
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
    events: s.events.map((e) => ({
      name: e.name,
      count: num(e.count),
      visitors: num(e.visitors),
    })),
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

/** @param {RawHourRow} h @returns {HourRow} */
const hourRow = (h) => ({
  hour: num(h.hour),
  views: num(h.views),
  sessions: num(h.sessions),
  visitors: num(h.visitors),
  bounces: num(h.bounces),
});
/** @param {RawRealtime} r @returns {Realtime} */
const toRealtime = (r) => ({
  live: num(r.live),
  minutes: r.minutes.map((m) => ({
    minute: num(m.minute),
    views: num(m.views),
    visitors: num(m.visitors),
  })),
});

/**
 * Also returns pathPatterns, which `SiteInfo` does not list.
 * @param {RawSite} s
 * @returns {SiteInfo & { pathPatterns: string[] }}
 */
const toSite = (s) => ({
  id: s.id,
  origins: [...s.origins],
  isPublic: Boolean(s.isPublic),
  pathPatterns: [...(s.pathPatterns ?? [])],
});

// A canister error comes from the `err` of a Result (see `unwrap`). `toError` is for real
// call failures (network errors, or a trap for any other reason): it keeps the trap text, e.g. from
// `... Reject text: Canister trapped: some reason`.
/** @param {unknown} e */
function toError(e) {
  // An unknown thrown value: read message / reject_message when present.
  const err =
    /** @type {{ message?: unknown, reject_message?: unknown } | null | undefined} */ (
      e
    );
  const raw = String((err && (err.message ?? err.reject_message)) ?? e ?? "");
  const m = raw.match(/Reject text:\s*([\s\S]*?)(?:\n|$)/i);
  let text = (m ? m[1] : raw).trim();
  const trap = text.match(/trapped(?: explicitly)?:\s*([\s\S]*)$/i);
  if (trap) text = trap[1].trim();
  return new Error(text || "request failed");
}

// Returns the value of `{ ok }`; throws an Error with the text of `{ err }`.
/**
 * @template T
 * @param {Result<T>} result
 * @returns {T}
 */
function unwrap(result) {
  if ("ok" in result) return result.ok;
  throw new Error(result.err);
}

/**
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function call(fn) {
  try {
    return await fn();
  } catch (e) {
    throw toError(e);
  }
}

/** @param {unknown} text */
function parsePrincipal(text) {
  try {
    return Principal.fromText(String(text));
  } catch {
    throw new Error("invalid principal");
  }
}

/**
 * @param {{ canisterId?: string, identity?: unknown, host?: string, actor?: unknown }} [options]
 * @returns {FullClient}
 */
export function createClient({ canisterId, identity, host, actor } = {}) {
  // A fake actor (tests) or the real one; typed by the methods the client calls.
  let real = /** @type {CanisterActor | undefined} */ (actor);
  const getActor = async () => {
    if (!real) {
      const agent = await HttpAgent.create({
        host: host ?? window.location.origin,
        // Callers (settings) pass the identity as unknown; it is an Identity at runtime.
        ...(identity ? { identity: /** @type {Identity} */ (identity) } : {}),
      });
      // The actor from createActor is untyped: cast it to the methods used here.
      real = /** @type {CanisterActor} */ (
        /** @type {unknown} */ (
          Actor.createActor(
            /** @type {import("@icp-sdk/core/candid").IDL.InterfaceFactory} */ (
              /** @type {unknown} */ (idlFactory)
            ),
            { agent, canisterId: /** @type {string} */ (canisterId) },
          )
        )
      );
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
      call(async () =>
        toStats(
          unwrap(
            await (await getActor()).stats(site, BigInt(from), BigInt(to)),
          ),
        ),
      ),
    hourly: (site, fromHour, toHour) =>
      call(async () =>
        unwrap(
          await (
            await getActor()
          ).hourly(site, BigInt(fromHour), BigInt(toHour)),
        ).map(hourRow),
      ),
    overview: (fromHour, toHour) =>
      call(async () =>
        unwrap(
          await (await getActor()).overview(BigInt(fromHour), BigInt(toHour)),
        ).map((e) => ({
          site: e.site,
          hours: e.hours.map(hourRow),
        })),
      ),
    realtime: (site) =>
      call(async () =>
        toRealtime(unwrap(await (await getActor()).realtime(site))),
      ),
    live: (site) =>
      call(async () => num(unwrap(await (await getActor()).live(site)))),
    listSites: () =>
      call(async () =>
        unwrap(await (await getActor()).list_sites()).map(toSite),
      ),
    listPublicSites: () =>
      call(async () => [...(await (await getActor()).list_public_sites())]),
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
    getOwners: () =>
      call(async () =>
        unwrap(await (await getActor()).get_owners()).map((p) => p.toText()),
      ),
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
      call(async () =>
        (await (await getActor()).list_viewers(site)).map((p) => p.toText()),
      ),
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

/** @returns {Promise<Auth>} */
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
    principal: () =>
      client.isAuthenticated()
        ? (client.getPrincipal()?.toText() ?? null)
        : null,
    async login() {
      try {
        current = await client.signIn();
      } catch (e) {
        throw new Error(
          String((e && /** @type {Error} */ (e).message) || "Sign-in failed"),
        );
      }
    },
    async logout() {
      await client.signOut();
      current = null;
    },
  };
}
