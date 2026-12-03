import { describe, expect, it } from "vitest";
import { readUtmSource } from "./utm";

describe("readUtmSource", () => {
  it("returns an empty string for an empty search", () => {
    expect(readUtmSource("")).toBe("");
  });
  it("reads utm_source and ignores other parameters", () => {
    expect(readUtmSource("?a=1&utm_medium=m&utm_source=news&utm_term=t")).toBe("news");
  });
  it("returns an empty string when utm_source is empty or absent", () => {
    expect(readUtmSource("?utm_source=")).toBe("");
    expect(readUtmSource("?utm_medium=m")).toBe("");
  });
  it("decodes values and works without the leading ?", () => {
    expect(readUtmSource("utm_source=a+b%26c")).toBe("a b&c");
  });
});
