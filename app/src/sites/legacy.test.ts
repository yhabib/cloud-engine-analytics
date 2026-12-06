import { expect, test } from "vitest";
import fixtures from "../../../shared/fixtures/legacy-sites.json";
import { legacyRedirect } from "./legacy.ts";

test.each(fixtures)("redirects $from to $to", ({ from, to }) => {
  expect(legacyRedirect(new URL(from, "https://app.example"))).toBe(to);
});

test("preserves the fragment after the query parameters", () => {
  expect(legacyRedirect(new URL("https://app.example/sites/landing?range=7d#x"))).toBe("/site/?id=landing&range=7d#x");
});

test.each(["/", "/site/?id=landing", "/settings/"])("leaves %s alone", (path) => {
  expect(legacyRedirect(new URL(path, "https://app.example"))).toBeNull();
});
