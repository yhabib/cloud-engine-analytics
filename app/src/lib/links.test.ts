import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { addSiteLink, canisterParam, opensAddSite, shareLink } from "./links.ts";
import { parseRoute } from "./shared.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
const addSiteLinks: { canister: string | null; href: string }[] = read("add-site-links.json");
const shareLinks: { site: string; origin: string; canister: string | null; url: string }[] = read("share-links.json");

describe("add-site link", () => {
  test("addSiteLink writes every fixture row", () => {
    for (const { canister, href } of addSiteLinks) expect(addSiteLink(canister)).toBe(href);
  });
  test("every fixture link opens the add form", () => {
    for (const { canister, href } of addSiteLinks) {
      const url = new URL(href, "https://x.icp.net");
      expect(url.pathname).toBe("/settings/");
      expect(opensAddSite(url.hash)).toBe(true);
      expect(url.searchParams.get("canister")).toBe(canister);
    }
  });
  test("opensAddSite only accepts exactly #add-site", () => {
    for (const h of ["", "#", "#owners", "#add-site-x"]) expect(opensAddSite(h)).toBe(false);
  });
});

describe("share link", () => {
  test("shareLink writes every fixture row", () => {
    for (const row of shareLinks) {
      expect(shareLink(row.site, { origin: row.origin, canister: row.canister })).toBe(row.url);
    }
    expect(shareLink("landing", { origin: "https://abc.icp0.io", canister: "" })).toBe(
      "https://abc.icp0.io/site/?id=landing",
    );
  });
  test("the site page reads every fixture row back", () => {
    for (const row of shareLinks) {
      const url = new URL(row.url);
      expect(parseRoute(url.pathname, url.search)).toEqual({ name: "site", site: row.site });
      expect(url.searchParams.get("canister")).toBe(row.canister);
    }
  });
});

test("canisterParam reads a trimmed canister parameter", () => {
  expect(canisterParam("", true)).toBeNull();
  expect(canisterParam("?canister=", true)).toBeNull();
  expect(canisterParam("?id=x&canister=%20aaaaa-aa%20", true)).toBe("aaaaa-aa");
});

test("canisterParam is null when the parameter is not allowed", () => {
  expect(canisterParam("?canister=aaaaa-aa", false)).toBeNull();
});
