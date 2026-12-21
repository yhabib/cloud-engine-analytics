import test from "node:test";
import assert from "node:assert/strict";
import {
  createClient,
  decodeCandid,
  decodeCbor,
  encodeArgs,
  encodeQuery,
  fieldId,
  principalBytes,
  statsOfReply,
} from "./query.ts";

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => Number.parseInt(h, 16));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

// The fixtures come from the Candid and CBOR encoders of @icp-sdk/core. OK is `variant { ok : Stats; err : text }`
// with the fields of a `stats` reply that the panel reads, and fields of other types that it must pass over:
// text, vec, opt, bool, float64, nat8, nat64, int, int16, principal and null.
const TYPES =
  "4449444c0b6c0485aab4c5027deeccf3b7037ddda8f18b097deba3dd9d0f7d6c05dcecb0027d85aab4c5027deeccf3b7037ddda8f18b097deba3dd9d0f7d6d016e716c029f93c60271eeccf3b7037d6d046c02dcecb0027dffecb6d4057d6d066e076c10fbca017df080a2437cc4a7c9a10100b3b0dac3036897b58d930402ac97f89d047eeaca8a9e047db8a5a8c8040387b7cee204718495a7ed047f93d0e1f70478fc889ee10776c7e1abfb077bae96dcea0b058bea90a10e729fb5fdbd0e086b029cc20109e58eb40271010a";
const OK = `${TYPES}00c8a201ff7ef0a204c909ac020c010002c7a20102030201c8a2017fc80180010001aba20100076c616e64696e670000000000010000feff0702012f09062f646f63732f01000000000000f83f0101c8a20128`;
const ERR = `${TYPES}010e6e6f7420617574686f72697a6564`;

const want = {
  from: 20779,
  to: 20808,
  total: { views: 1225, sessions: 300, visitors: 70000, bounces: 12 },
  days: [
    { day: 20807, views: 3, sessions: 2, visitors: 2, bounces: 1 },
    { day: 20808, views: 200, sessions: 128, visitors: 127, bounces: 0 },
  ],
};

test("the arguments and the principal have the bytes of the reference encoder", () => {
  assert.equal(hex(encodeArgs("landing", 20779, 20808)), "4449444c0003717d7d076c616e64696e67aba201c8a201");
  assert.equal(hex(principalBytes("rrkah-fqaaa-aaaaa-aaaaq-cai")), "00000000000000010101");
  assert.equal(hex(principalBytes("aaaaa-aa")), "");
  assert.throws(() => principalBytes("not a principal!"));
  assert.equal(fieldId("ok"), 24860);
  assert.equal(fieldId("err"), 5048165);
});

test("a stats reply gives the range, the total and the days", () => {
  assert.deepEqual(statsOfReply(bytes(OK)), want);
});

test("the decoder reads each type of the reply", () => {
  const [result] = decodeCandid(bytes(OK)) as [{ [id: number]: { [id: number]: unknown } }];
  const stats = result[fieldId("ok")];
  assert.equal(stats[fieldId("site")], "landing");
  assert.deepEqual(stats[fieldId("paths")], [
    { [fieldId("key")]: "/", [fieldId("views")]: 9 },
    { [fieldId("key")]: "/docs/", [fieldId("views")]: 1 },
  ]);
  assert.deepEqual(stats[fieldId("durations")], [{ [fieldId("day")]: 20808, [fieldId("seconds")]: 40 }]);
  assert.equal(stats[fieldId("none")], null);
  assert.equal(stats[fieldId("flag")], true);
  assert.equal(stats[fieldId("ratio")], 1.5);
  assert.equal(stats[fieldId("small")], 7);
  assert.equal(stats[fieldId("wide")], 2 ** 40);
  assert.equal(stats[fieldId("minus")], -129);
  assert.equal(stats[fieldId("short")], -2);
  assert.deepEqual(stats[fieldId("owner")], new Uint8Array(0));
  assert.equal(stats[fieldId("unit")], null);
});

test("an err reply and a broken reply throw", () => {
  assert.throws(() => statsOfReply(bytes(ERR)), /not authorized/);
  assert.throws(() => statsOfReply(bytes("4449444c00017d05")), /bad stats reply/);
  assert.throws(() => decodeCandid(bytes("00")), /short candid message|not a candid message/);
  assert.throws(() => decodeCandid(bytes("4449444d0000")), /not a candid message/);
  // Each cut of a good reply is an error, not a wrong answer and not an endless loop.
  const good = bytes(OK);
  for (let cut = 0; cut < good.length; cut++) assert.throws(() => statsOfReply(good.subarray(0, cut)), Error, `${cut}`);
  // A function type is not in a stats reply.
  assert.throws(() => decodeCandid(bytes("4449444c016a00000000")), /not supported/);
  // A vector that names more items than the message can hold.
  assert.throws(() => decodeCandid(bytes("4449444c016d7f0100ffffffff7f")), /bad candid length/);
});

test("the query body is a CBOR envelope with the anonymous sender", () => {
  const body = encodeQuery(principalBytes("rrkah-fqaaa-aaaaa-aaaaq-cai"), "stats", Uint8Array.of(1, 2), 1766000000000);
  assert.equal(hex(body.subarray(0, 3)), "d9d9f7");
  const { content } = decodeCbor(body) as { content: Record<string, unknown> };
  assert.deepEqual(Object.keys(content), [
    "request_type",
    "canister_id",
    "method_name",
    "arg",
    "sender",
    "ingress_expiry",
  ]);
  assert.equal(content.request_type, "query");
  assert.equal(content.method_name, "stats");
  assert.equal(hex(content.canister_id as Uint8Array), "00000000000000010101");
  assert.deepEqual(content.arg, Uint8Array.of(1, 2));
  assert.deepEqual(content.sender, Uint8Array.of(4));
  assert.equal(content.ingress_expiry, 1766000000000 * 1e6);
});

test("the CBOR reader reads an answer of fixed and of indefinite length", () => {
  const fixed =
    "d9d9f7a366737461747573677265706c696564657265706c79a163617267430102036a7369676e61747572657381a26974696d657374616d701b188217a4b1570000697369676e61747572654400000000";
  const answer = decodeCbor(bytes(fixed)) as { status: string; reply: { arg: Uint8Array }; signatures: unknown[] };
  assert.equal(answer.status, "replied");
  assert.deepEqual(answer.reply.arg, Uint8Array.of(1, 2, 3));
  assert.equal(answer.signatures.length, 1);
  // {_ "status": "replied", "reply": {_ "arg": (_ h'01', h'0203')}, "list": [_ 1, -2, true, false, null]}
  const open =
    "bf66737461747573677265706c696564657265706c79bf636172675f41014202 03ffff646c6973749f0121f5f4f6ffff".replaceAll(
      " ",
      "",
    );
  const loose = decodeCbor(bytes(open)) as { status: string; reply: { arg: Uint8Array }; list: unknown[] };
  assert.equal(loose.status, "replied");
  assert.deepEqual(loose.reply.arg, Uint8Array.of(1, 2, 3));
  assert.deepEqual(loose.list, [1, -2, true, false, null]);
  assert.throws(() => decodeCbor(bytes("ff")), /bad cbor break/);
  assert.throws(() => decodeCbor(bytes("a1")), /short cbor message/);
  assert.throws(() => decodeCbor(bytes("5803")), /short cbor message/);
  assert.throws(() => decodeCbor(bytes("81".repeat(40))), /too deep/);
});

function fakeFetch(status: number, body: Uint8Array) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body as BodyInit, { status });
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

const replied = (arg: string) => {
  const head = "d9d9f7a266737461747573677265706c696564657265706c79a163617267";
  const length = (arg.length / 2).toString(16).padStart(4, "0");
  return bytes(`${head}59${length}${arg}`);
};

test("the client posts one query to the page origin and returns the stats", async () => {
  const net = fakeFetch(200, replied(OK));
  const client = createClient(
    { canisterId: "rrkah-fqaaa-aaaaa-aaaaq-cai" },
    { fetch: net.fetch, now: () => 1766000000000 },
  );
  assert.deepEqual(await client.stats("landing", 20779, 20808), want);
  assert.equal(net.calls.length, 1);
  const [{ url, init }] = net.calls;
  assert.equal(url, "/api/v3/canister/rrkah-fqaaa-aaaaa-aaaaq-cai/query");
  assert.equal(init.method, "POST");
  assert.deepEqual(init.headers, { "Content-Type": "application/cbor" });
  const { content } = decodeCbor(init.body as Uint8Array) as { content: Record<string, unknown> };
  assert.equal(content.method_name, "stats");
  assert.equal(hex(content.arg as Uint8Array), "4449444c0003717d7d076c616e64696e67aba201c8a201");
  // Four minutes after now, in nanoseconds.
  assert.equal(content.ingress_expiry, (1766000000000 + 240000) * 1e6);
  // The range of the answer is the range of the question, also when the reply names another one.
  assert.deepEqual(await client.stats("landing", 20800, 20808), { ...want, from: 20800 });
});

test("the client throws on an HTTP error, a rejected query and an err reply", async () => {
  const deps = (status: number, body: Uint8Array) => ({ fetch: fakeFetch(status, body).fetch, now: () => 0 });
  const stats = (d: ReturnType<typeof deps>) => createClient({ canisterId: "aaaaa-aa" }, d).stats("landing", 1, 2);
  await assert.rejects(stats(deps(503, new Uint8Array(0))), /query failed: 503/);
  // {"status": "rejected", "reject_code": 3}
  const rejected = bytes("a266737461747573687265 6a65637465646b72656a6563745f636f646503".replaceAll(" ", ""));
  await assert.rejects(stats(deps(200, rejected)), /query rejected/);
  await assert.rejects(stats(deps(200, replied(ERR))), /not authorized/);
  await assert.rejects(stats(deps(200, bytes("01"))), /query rejected/);
});

test("a refused query is sent one more time with the time of the server", async () => {
  const expiries: unknown[] = [];
  const answers = [
    new Response("expired", { status: 400, headers: { Date: "Mon, 21 Dec 2026 12:00:00 GMT" } }),
    new Response(replied(OK) as BodyInit, { status: 200 }),
  ];
  const fetch = (async (_url: string, init: RequestInit) => {
    const { content } = decodeCbor(init.body as Uint8Array) as { content: Record<string, unknown> };
    expiries.push(content.ingress_expiry);
    return answers.shift() as Response;
  }) as typeof globalThis.fetch;
  // The clock of the visitor is one day slow.
  const serverMs = Date.UTC(2026, 11, 21, 12);
  const client = createClient({ canisterId: "aaaaa-aa" }, { fetch, now: () => serverMs - 86400000 });
  assert.deepEqual(await client.stats("landing", 20779, 20808), want);
  assert.deepEqual(expiries, [(serverMs - 86400000 + 240000) * 1e6, (serverMs + 240000) * 1e6]);

  // No Date header: one call only. A second refusal: no third call.
  let calls = 0;
  const refuse = (headers: HeadersInit) =>
    (async () => {
      calls++;
      return new Response("", { status: 400, headers });
    }) as unknown as typeof globalThis.fetch;
  await assert.rejects(createClient({ canisterId: "aaaaa-aa" }, { fetch: refuse({}), now: () => 0 }).stats("x", 1, 2));
  assert.equal(calls, 1);
  calls = 0;
  const dated = refuse({ Date: "Mon, 21 Dec 2026 12:00:00 GMT" });
  await assert.rejects(
    createClient({ canisterId: "aaaaa-aa" }, { fetch: dated, now: () => 0 }).stats("x", 1, 2),
    /400/,
  );
  assert.equal(calls, 2);
});
