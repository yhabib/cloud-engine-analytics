import { expect, test, vi } from "vitest";
import { languageName } from "./languages.ts";

test.each([
  ["", "Unknown"],
  ["(none)", "Unknown"],
  ["en", "English"],
  ["en-US", "American English"],
  ["de", "German"],
  ["en_US", "en_US"],
  ["qaa", "qaa"],
])("names language %j as %j", (key, name) => {
  expect(languageName(key)).toBe(name);
});

test("returns the key if there is no display name", () => {
  const of = vi.spyOn(Intl.DisplayNames.prototype, "of").mockReturnValue(undefined);
  try {
    expect(languageName("en")).toBe("en");
  } finally {
    of.mockRestore();
  }
});
