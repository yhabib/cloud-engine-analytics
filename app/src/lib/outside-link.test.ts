import { describe, expect, it } from "vitest";
import { outsideLinkAttrs } from "./outside-link.ts";

const PAGE = "https://app.example.com/site/?id=a";
const OUT = { target: "_blank", rel: "noopener" };

describe("outsideLinkAttrs", () => {
  it("opens an other-host https link in a new tab", () => {
    expect(outsideLinkAttrs("https://github.com/x/y", PAGE)).toEqual(OUT);
  });
  it("keeps a same-host absolute link in the tab", () => {
    expect(outsideLinkAttrs("https://app.example.com/settings/", PAGE)).toEqual({});
  });
  it.each(["/", "/site/?id=x", "#x"])("keeps %s in the tab", (href) => {
    expect(outsideLinkAttrs(href, PAGE)).toEqual({});
  });
  it("ignores a mailto link", () => {
    expect(outsideLinkAttrs("mailto:a@other.com", PAGE)).toEqual({});
  });
  it("returns nothing for an empty pageUrl", () => {
    expect(outsideLinkAttrs("https://github.com/x/y", "")).toEqual({});
    expect(outsideLinkAttrs("/", "")).toEqual({});
  });
});
