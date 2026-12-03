export type Beacon = { n: string; p: string; r: string; u: string; l: string; z: string };

export function encode(b: Beacon): string {
  return new URLSearchParams([
    ["n", b.n],
    ["p", b.p],
    ["r", b.r],
    ["u", b.u],
    ["l", b.l],
    ["z", b.z],
  ]).toString();
}

export function send(endpoint: string, beacon: Beacon): boolean {
  try {
    return navigator.sendBeacon(endpoint, encode(beacon));
  } catch {
    return false;
  }
}
