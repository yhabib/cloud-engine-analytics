// A small read-only client for the public `stats` query of the analytics canister.
// It speaks the HTTP interface of the Internet Computer directly: CBOR for the envelope, Candid for the
// arguments and the reply. It does not check the signature of the reply. The numbers are public, and the
// panel only shows them: a wrong answer can do no more than show wrong numbers on this page.
import type { PanelStats } from "./render.ts";

const utf8 = new TextEncoder();
const text = new TextDecoder();

/** The bytes of a principal in text form ("aaaaa-aa"). The first four bytes of the base32 data are a checksum. */
export function principalBytes(id: string): Uint8Array {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of id.toLowerCase().replaceAll("-", "")) {
    const n = alphabet.indexOf(c);
    if (n < 0) throw new Error("bad principal");
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
    }
  }
  return Uint8Array.from(out.slice(4));
}

function leb(n: number): number[] {
  const out: number[] = [];
  let rest = Math.floor(n);
  do {
    const byte = rest % 128;
    rest = Math.floor(rest / 128);
    out.push(rest > 0 ? byte | 128 : byte);
  } while (rest > 0);
  return out;
}

/** The Candid field ID of a label. */
export function fieldId(label: string): number {
  let h = 0;
  for (const c of utf8.encode(label)) h = (Math.imul(h, 223) + c) >>> 0;
  return h;
}

/** The Candid arguments (text, nat, nat). */
export function encodeArgs(site: string, from: number, to: number): Uint8Array {
  const name = utf8.encode(site);
  return Uint8Array.from([
    ...utf8.encode("DIDL"),
    0,
    3,
    0x71,
    0x7d,
    0x7d,
    ...leb(name.length),
    ...name,
    ...leb(from),
    ...leb(to),
  ]);
}

/** A decoded Candid value. A record and a variant are objects with the field ID as the key. */
export type Value = null | boolean | number | string | Uint8Array | Value[] | { [id: number]: Value };

type Type = { op: number; of?: number; fields?: [number, number][] };

/** The values of a Candid message. It reads the types from the message, so a new field in the reply is no problem. */
export function decodeCandid(bytes: Uint8Array): Value[] {
  let at = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byte = () => {
    if (at >= bytes.length) throw new Error("short candid message");
    return bytes[at++];
  };
  const uleb = () => {
    let n = 0;
    let scale = 1;
    for (;;) {
      const b = byte();
      n += (b & 127) * scale;
      scale *= 128;
      if (b < 128) return n;
    }
  };
  // A signed LEB128 number. The type codes and the counts of this client fit a JS number.
  const sleb = () => {
    let n = 0;
    let scale = 1;
    for (;;) {
      const b = byte();
      n += (b & 127) * scale;
      scale *= 128;
      if (b < 128) return b & 64 ? n - scale : n;
    }
  };
  const take = (length: number) => {
    if (at + length > bytes.length) throw new Error("short candid message");
    at += length;
    return bytes.subarray(at - length, at);
  };

  if (text.decode(take(4)) !== "DIDL") throw new Error("not a candid message");
  const types: Type[] = [];
  for (let n = uleb(); n > 0; n--) {
    const op = sleb();
    if (op === -18 || op === -19) types.push({ op, of: sleb() });
    else if (op === -20 || op === -21) {
      const fields: [number, number][] = [];
      for (let f = uleb(); f > 0; f--) fields.push([uleb(), sleb()]);
      types.push({ op, fields });
    } else throw new Error(`candid type ${op} is not supported`);
  }

  const FIXED: Record<number, (o: number) => number> = {
    [-5]: (o) => view.getUint8(o),
    [-6]: (o) => view.getUint16(o, true),
    [-7]: (o) => view.getUint32(o, true),
    [-8]: (o) => Number(view.getBigUint64(o, true)),
    [-9]: (o) => view.getInt8(o),
    [-10]: (o) => view.getInt16(o, true),
    [-11]: (o) => view.getInt32(o, true),
    [-12]: (o) => Number(view.getBigInt64(o, true)),
    [-13]: (o) => view.getFloat32(o, true),
    [-14]: (o) => view.getFloat64(o, true),
  };
  const SIZE: Record<number, number> = {
    [-5]: 1,
    [-6]: 2,
    [-7]: 4,
    [-8]: 8,
    [-9]: 1,
    [-10]: 2,
    [-11]: 4,
    [-12]: 8,
    [-13]: 4,
    [-14]: 8,
  };

  const read = (type: number, depth: number): Value => {
    if (depth > 64) throw new Error("candid value is too deep");
    if (type >= 0) {
      const t = types[type];
      if (!t) throw new Error("bad candid type");
      if (t.op === -18) return byte() ? read(t.of as number, depth + 1) : null;
      if (t.op === -19) {
        const length = uleb();
        // Each item of a stats reply takes one byte or more. A longer count is a broken message, not a long loop.
        if (length > bytes.length - at) throw new Error("bad candid length");
        const items: Value[] = [];
        for (let i = 0; i < length; i++) items.push(read(t.of as number, depth + 1));
        return items;
      }
      const fields = t.fields as [number, number][];
      const out: { [id: number]: Value } = {};
      if (t.op === -20) {
        for (const [id, of] of fields) out[id] = read(of, depth + 1);
      } else {
        const field = fields[uleb()];
        if (!field) throw new Error("bad candid variant");
        out[field[0]] = read(field[1], depth + 1);
      }
      return out;
    }
    if (type === -1 || type === -16) return null;
    if (type === -2) return byte() !== 0;
    if (type === -3) return uleb();
    if (type === -4) return sleb();
    if (type === -15) return text.decode(take(uleb()));
    if (type === -24) return byte() ? take(uleb()).slice() : null;
    const size = SIZE[type];
    if (!size) throw new Error(`candid type ${type} is not supported`);
    const offset = at;
    take(size);
    return FIXED[type](offset);
  };

  const args: number[] = [];
  for (let n = uleb(); n > 0; n--) args.push(sleb());
  return args.map((type) => read(type, 0));
}

function cborHead(major: number, n: number): number[] {
  if (n < 24) return [(major << 5) | n];
  if (n < 256) return [(major << 5) | 24, n];
  if (n < 65536) return [(major << 5) | 25, n >> 8, n & 255];
  return [(major << 5) | 26, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

const cborText = (s: string) => {
  const b = utf8.encode(s);
  return [...cborHead(3, b.length), ...b];
};
const cborBytes = (b: Uint8Array) => [...cborHead(2, b.length), ...b];

/** The CBOR body of an anonymous query call. */
export function encodeQuery(canister: Uint8Array, method: string, arg: Uint8Array, expiryMs: number): Uint8Array {
  const expiry = new Uint8Array(9);
  expiry[0] = 0x1b;
  new DataView(expiry.buffer).setBigUint64(1, BigInt(Math.floor(expiryMs)) * 1000000n);
  return Uint8Array.from([
    0xd9,
    0xd9,
    0xf7,
    0xa1,
    ...cborText("content"),
    0xa6,
    ...cborText("request_type"),
    ...cborText("query"),
    ...cborText("canister_id"),
    ...cborBytes(canister),
    ...cborText("method_name"),
    ...cborText(method),
    ...cborText("arg"),
    ...cborBytes(arg),
    ...cborText("sender"),
    ...cborBytes(Uint8Array.of(4)),
    ...cborText("ingress_expiry"),
    ...expiry,
  ]);
}

export type Cbor = null | boolean | number | string | Uint8Array | Cbor[] | { [key: string]: Cbor };

/** A CBOR value. Only the parts that a query answer uses: numbers, byte and text strings, arrays, maps. */
export function decodeCbor(bytes: Uint8Array): Cbor {
  let at = 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const need = (length: number) => {
    if (at + length > bytes.length) throw new Error("short cbor message");
  };
  const BREAK = Symbol("break");
  const item = (depth: number): Cbor | typeof BREAK => {
    if (depth > 32) throw new Error("cbor value is too deep");
    need(1);
    const first = bytes[at++];
    const major = first >> 5;
    const info = first & 31;
    let n = info;
    if (info === 24) {
      need(1);
      n = bytes[at++];
    } else if (info === 25) {
      need(2);
      n = view.getUint16(at);
      at += 2;
    } else if (info === 26) {
      need(4);
      n = view.getUint32(at);
      at += 4;
    } else if (info === 27) {
      need(8);
      n = Number(view.getBigUint64(at));
      at += 8;
    } else if (info === 31) {
      // A value of indefinite length: its items follow until a break byte.
      if (major === 7) return BREAK;
      n = Number.POSITIVE_INFINITY;
    } else if (info > 27) throw new Error("bad cbor head");
    if (major === 0) return n;
    if (major === 1) return -1 - n;
    if (major === 2 || major === 3) {
      let part: Uint8Array;
      if (n === Number.POSITIVE_INFINITY) {
        const chunks: number[] = [];
        for (let chunk = item(depth + 1); chunk !== BREAK; chunk = item(depth + 1)) {
          chunks.push(...(typeof chunk === "string" ? utf8.encode(chunk) : (chunk as Uint8Array)));
        }
        part = Uint8Array.from(chunks);
      } else {
        need(n);
        at += n;
        part = bytes.subarray(at - n, at);
      }
      return major === 2 ? part : text.decode(part);
    }
    if (major === 4) {
      const items: Cbor[] = [];
      for (let i = 0; i < n; i++) {
        const value = item(depth + 1);
        if (value === BREAK) break;
        items.push(value);
      }
      return items;
    }
    if (major === 5) {
      const map: { [key: string]: Cbor } = Object.create(null);
      for (let i = 0; i < n; i++) {
        const key = item(depth + 1);
        if (key === BREAK) break;
        map[String(key)] = read(depth + 1);
      }
      return map;
    }
    if (major === 6) return read(depth + 1);
    return info === 21 ? true : info === 20 ? false : null;
  };
  const read = (depth: number): Cbor => {
    const value = item(depth);
    if (value === BREAK) throw new Error("bad cbor break");
    return value;
  };
  return read(0);
}

const ID = {
  ok: fieldId("ok"),
  err: fieldId("err"),
  from: fieldId("from"),
  to: fieldId("to"),
  total: fieldId("total"),
  days: fieldId("days"),
  day: fieldId("day"),
  views: fieldId("views"),
  sessions: fieldId("sessions"),
  visitors: fieldId("visitors"),
  bounces: fieldId("bounces"),
};

const isRecord = (v: Value | undefined): v is { [id: number]: Value } =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);
const count = (v: Value | undefined): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The part of a `stats` reply that the panel shows. It throws on an `err` reply. */
export function statsOfReply(arg: Uint8Array): PanelStats {
  const [result] = decodeCandid(arg);
  if (!isRecord(result)) throw new Error("bad stats reply");
  const stats = result[ID.ok];
  if (!isRecord(stats)) throw new Error(typeof result[ID.err] === "string" ? (result[ID.err] as string) : "no stats");
  const counts = (v: Value | undefined) => {
    const r = isRecord(v) ? v : {};
    return {
      views: count(r[ID.views]),
      sessions: count(r[ID.sessions]),
      visitors: count(r[ID.visitors]),
      bounces: count(r[ID.bounces]),
    };
  };
  const days = Array.isArray(stats[ID.days]) ? (stats[ID.days] as Value[]) : [];
  return {
    from: count(stats[ID.from]),
    to: count(stats[ID.to]),
    total: counts(stats[ID.total]),
    days: days.filter(isRecord).map((d) => ({ day: count(d[ID.day]), ...counts(d) })),
  };
}

export interface QueryDeps {
  fetch: typeof fetch;
  now(): number;
  /** The origin of the HTTP gateway. An empty string means this page. */
  host?: string;
}

/** The same shape as `createClient` of the shared API, with only the `stats` method. */
export function createClient(
  { canisterId }: { canisterId: string },
  deps: QueryDeps = { fetch: (...args) => fetch(...args), now: () => Date.now() },
): { stats(site: string, from: number, to: number): Promise<PanelStats> } {
  return {
    async stats(site, from, to) {
      const ask = (nowMs: number) =>
        deps.fetch(`${deps.host ?? ""}/api/v3/canister/${canisterId}/query`, {
          method: "POST",
          headers: { "Content-Type": "application/cbor" },
          body: encodeQuery(
            principalBytes(canisterId),
            "stats",
            encodeArgs(site, from, to),
            nowMs + 4 * 60 * 1000,
          ) as BodyInit,
        });
      let response = await ask(deps.now());
      if (!response.ok) {
        // A wrong clock of the visitor gives an expiry that the network refuses. One more try with the time of the server.
        const serverMs = Date.parse(response.headers.get("Date") ?? "");
        if (Number.isFinite(serverMs)) response = await ask(serverMs);
      }
      if (!response.ok) throw new Error(`query failed: ${response.status}`);
      const answer = decodeCbor(new Uint8Array(await response.arrayBuffer()));
      const reply = isMap(answer) && answer.status === "replied" && isMap(answer.reply) ? answer.reply.arg : null;
      if (!(reply instanceof Uint8Array)) throw new Error("query rejected");
      // The range is the one that the page asked for: the panel makes one slot for each day of it.
      return { ...statsOfReply(reply), from, to };
    },
  };
}

const isMap = (v: Cbor): v is { [key: string]: Cbor } =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);
