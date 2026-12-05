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
  const pairs: [string, string][] = [
    ["n", b.n],
    ["p", b.p],
    ["r", b.r],
    ["u", b.u],
    ["m", b.m],
    ["c", b.c],
    ["f", b.f],
    ["l", b.l],
    ["z", b.z],
  ];
  if (typeof b.v === "string" && b.v !== "") pairs.push(["v", b.v]);
  return new URLSearchParams(pairs).toString();
}

export function send(endpoint: string, beacon: Beacon): boolean {
  try {
    return navigator.sendBeacon(endpoint, encode(beacon));
  } catch {
    return false;
  }
}
