export type PropValue = string | number | boolean;

export type Beacon = {
  n: string;
  p: string;
  r: string;
  u: string;
  m: string;
  c: string;
  f: string;
  l: string;
  z: string;
  v?: string;
  props?: Record<string, PropValue>;
};

export function encodeBody(
  pairs: [string, string][],
  v?: string | { value?: string; props?: Record<string, PropValue> },
): string {
  let n = pairs.length;
  if (pairs[0][1]) {
    const val = typeof v === "string" ? v : v?.value;
    if (val && typeof val === "string") pairs.push(["v", val]);
    n = pairs.length;
    const props = typeof v === "object" ? v?.props : 0;
    if (props && typeof props === "object") {
      for (const [k, x] of Object.entries(props)) {
        const t = typeof x;
        if (t === "string" || t === "boolean" || (t === "number" && isFinite(x as number)))
          pairs.push(["k." + k, "" + x]);
      }
    }
  }
  for (;;) {
    const body = "" + new URLSearchParams(pairs);
    if (body.length <= 2048 || pairs.length <= n) return body;
    pairs.pop();
  }
}

export function encode(b: Beacon): string {
  return encodeBody(
    [..."nprumcflz"].map((k) => [k, b[k as "n"]]),
    { value: b.v, props: b.props },
  );
}

export function send(endpoint: string, beacon: Beacon): boolean {
  return post(endpoint, encode(beacon));
}

export function post(endpoint: string, body: string): boolean {
  const fallback = (): boolean => {
    try {
      return navigator.sendBeacon(endpoint, body);
    } catch {
      return false;
    }
  };
  try {
    fetch(endpoint, { method: "POST", body, keepalive: true, mode: "cors", credentials: "omit" }).catch(fallback);
    return true;
  } catch {
    return fallback();
  }
}
