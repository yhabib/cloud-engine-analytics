import type { Utm } from "./utm";

export type Props = Record<string, string | number | boolean>;

export type Beacon = {
  type: "pageview" | "event";
  site: string;
  session: string;
  path: string;
  referrer: string | null;
  utm: Utm;
  tz: string;
  width: number;
  name?: string;
  props?: Props;
};

export function send(endpoint: string, beacon: Beacon): boolean {
  try {
    return navigator.sendBeacon(endpoint, JSON.stringify(beacon));
  } catch {
    return false;
  }
}
