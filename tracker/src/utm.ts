export function readUtm(search: string): { u: string; m: string; c: string; f: string } {
  const q = new URLSearchParams(search);
  const get = (name: string) => q.get(name) || "";
  return { u: get("utm_source"), m: get("utm_medium"), c: get("utm_campaign"), f: get("ref") };
}
