import { describe, expect, it } from "vitest";
import { channelOf, channelRows, sourceName } from "./channels.ts";
import { MAX_FILTER_KEYS } from "./filters.ts";

describe("channelOf", () => {
  it("puts a host in its channel", () => {
    expect(channelOf("chatgpt.com")).toBe("AI assistants");
    expect(channelOf("www.perplexity.ai")).toBe("AI assistants");
    expect(channelOf("www.google.de")).toBe("Search");
    expect(channelOf("google.co.uk")).toBe("Search");
    expect(channelOf("yandex.ru")).toBe("Search");
    expect(channelOf("search.brave.com")).toBe("Search");
    expect(channelOf("t.co")).toBe("Social");
    expect(channelOf("old.reddit.com")).toBe("Social");
    expect(channelOf("news.ycombinator.com")).toBe("Social");
    expect(channelOf("outlook.live.com")).toBe("Email");
    expect(channelOf("mail.example.org")).toBe("Email");
    expect(channelOf("")).toBe("Direct");
    expect(channelOf("(none)")).toBe("Direct");
    expect(channelOf("example.org")).toBe("Referral");
  });

  it("checks the assistant and the mail of Google before the Google search rule", () => {
    expect(channelOf("gemini.google.com")).toBe("AI assistants");
    expect(channelOf("mail.google.com")).toBe("Email");
    expect(channelOf("copilot.microsoft.com")).toBe("AI assistants");
  });

  it("does not match a host that only ends with the letters of a known one", () => {
    expect(channelOf("notreddit.com")).toBe("Referral");
    expect(channelOf("brave.com")).toBe("Referral");
    expect(channelOf("google.example.org")).toBe("Referral");
    expect(channelOf("mygoogle.com")).toBe("Referral");
    expect(channelOf("ft.co")).toBe("Referral");
  });

  it("ignores the case, a www prefix and a port", () => {
    expect(channelOf("WWW.Google.com")).toBe("Search");
    expect(channelOf("claude.ai:443")).toBe("AI assistants");
  });
});

describe("sourceName", () => {
  it("names the known hosts and keeps the others", () => {
    expect(sourceName("t.co")).toBe("X");
    expect(sourceName("x.com")).toBe("X");
    expect(sourceName("news.ycombinator.com")).toBe("Hacker News");
    expect(sourceName("www.google.fr")).toBe("Google");
    expect(sourceName("(none)")).toBe("Direct");
    expect(sourceName("example.org")).toBe("example.org");
    expect(sourceName("mail.example.org")).toBe("mail.example.org");
  });
});

describe("channelRows", () => {
  const referrers = [
    { key: "(none)", visitors: 40 },
    { key: "t.co", visitors: 12 },
    { key: "news.ycombinator.com", visitors: 30 },
    { key: "www.google.com", visitors: 25 },
    { key: "chatgpt.com", visitors: 5 },
    { key: "example.org", visitors: 3 },
  ];

  it("sums the visitors of each channel, most first, and keeps the total", () => {
    const rows = channelRows(referrers);
    expect(rows.map((r) => [r.channel, r.visitors])).toEqual([
      ["Social", 42],
      ["Direct", 40],
      ["Search", 25],
      ["AI assistants", 5],
      ["Referral", 3],
    ]);
    expect(rows.reduce((sum, r) => sum + r.visitors, 0)).toBe(referrers.reduce((sum, r) => sum + r.visitors, 0));
  });

  it("gives the row keys of a channel for the filter, most visitors first", () => {
    const social = channelRows(referrers).find((r) => r.channel === "Social");
    expect(social?.keys).toEqual(["news.ycombinator.com", "t.co"]);
    expect(channelRows(referrers).find((r) => r.channel === "Direct")?.keys).toEqual(["(none)"]);
  });

  it("keeps the filter inside the key limit", () => {
    const many = Array.from({ length: MAX_FILTER_KEYS + 6 }, (_, i) => ({ key: `site-${i}.example`, visitors: i + 1 }));
    const [referral] = channelRows(many);
    expect(referral.keys).toHaveLength(MAX_FILTER_KEYS);
    expect(referral.keys[0]).toBe(`site-${MAX_FILTER_KEYS + 5}.example`);
    expect(referral.visitors).toBe(many.reduce((sum, r) => sum + r.visitors, 0));
  });

  it("returns no row for no referrer", () => {
    expect(channelRows([])).toEqual([]);
  });
});
