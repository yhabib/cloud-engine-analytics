import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { csvFileName, csvText, filterRows } from "./details.ts";
import { dayOfIso } from "./shared.ts";

describe("csvText", () => {
  test("matches the CSV fixture byte for byte", () => {
    const csv = csvText(
      ["Page", "Visitors", "Share (%)"],
      [
        ["/plain", 1200, 40],
        ["/with,comma", 900, 30],
        ['/with"quote', 450, 15],
        ["/with\nnewline", 300, 10],
        ["=1+1", 150, 5],
      ],
    );
    expect(new TextEncoder().encode(csv)).toEqual(
      new Uint8Array(readFileSync(new URL("./fixtures/details.csv", import.meta.url))),
    );
  });

  test("quotes CRLF within a field", () => {
    expect(csvText(["Page"], [["first\r\nsecond"]])).toBe('Page\r\n"first\r\nsecond"\r\n');
  });

  test("guards formula prefixes in text, including fields that also require quoting", () => {
    expect(csvText(["Value"], [["=1"], ["+1"], ["-1"], ["@x"], ["\tx"], ["\rx"], ["=a,b"], [-1]])).toBe(
      "Value\r\n'=1\r\n'+1\r\n'-1\r\n'@x\r\n'\tx\r\n\"'\rx\"\r\n\"'=a,b\"\r\n-1\r\n",
    );
  });

  test("writes a header when there are no rows", () => {
    expect(csvText(["Page", "Visitors"], [])).toBe("Page,Visitors\r\n");
  });
});

describe("csvFileName", () => {
  const from = dayOfIso("2026-11-06") ?? 0;
  const to = dayOfIso("2026-12-05") ?? 0;

  test("uses the site, dimension and UTC date range", () => {
    expect(csvFileName("landing", "top-pages", from, to)).toBe("landing-top-pages-2026-11-06-2026-12-05.csv");
  });

  test("replaces each unsafe site character", () => {
    expect(csvFileName("my/ site.v1_test", "systems", from, to)).toBe(
      "my--site.v1_test-systems-2026-11-06-2026-12-05.csv",
    );
  });
});

describe("csvFileName with site days", () => {
  test("names the file with the dates of the site, as isoOfDay gives them", () => {
    // Day numbers of a Pacific/Auckland site: its local dates, not the UTC dates of the same instants.
    const from = dayOfIso("2026-12-01") as number;
    const to = dayOfIso("2026-12-07") as number;
    expect(csvFileName("landing", "pages", from, to)).toBe("landing-pages-2026-12-01-2026-12-07.csv");
    expect(csvFileName("landing", "pages", to, to)).toBe("landing-pages-2026-12-07-2026-12-07.csv");
  });
});

describe("filterRows", () => {
  const rows = [
    { name: "Windows", value: 300 },
    { name: "macOS", value: 120 },
    { name: "ChromeOS", value: 30 },
  ];

  test("matches case-insensitive substrings and trims the query", () => {
    expect(filterRows(rows, "  oS ")).toEqual([rows[1], rows[2]]);
  });

  test("shows all rows for an empty query", () => {
    expect(filterRows(rows, "")).toEqual(rows);
    expect(filterRows(rows, "  ")).toEqual(rows);
  });
});
