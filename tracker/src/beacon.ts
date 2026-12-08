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
};

export function encode(b: Beacon): string {
  const pairs: [string, string][] = [..."nprumcflz"].map((k) => [k, b[k as "n"]]);
  if (b.v && typeof b.v === "string") pairs.push(["v", b.v]);
  return "" + new URLSearchParams(pairs);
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
