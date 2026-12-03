import { describe, expect, it } from "vitest";
import { readUtm } from "./utm";

describe("readUtm", () => {
  it("returns {} for an empty string", () => {
    expect(readUtm("")).toEqual({});
  });

  it("reads all five parameters", () => {
    expect(
      readUtm("?utm_source=s&utm_medium=m&utm_campaign=c&utm_term=t&utm_content=x"),
    ).toEqual({ source: "s", medium: "m", campaign: "c", term: "t", content: "x" });
  });

  it("ignores other parameters", () => {
    expect(readUtm("?a=1&utm_source=s&ref=z&utm_campaign=c")).toEqual({ source: "s", campaign: "c" });
  });

  it("leaves out empty values", () => {
    expect(readUtm("?utm_source=&utm_medium=m&utm_term")).toEqual({ medium: "m" });
  });

  it("decodes encoded values", () => {
    expect(readUtm("?utm_campaign=spring%20sale%20%26%20more&utm_term=a+b")).toEqual({
      campaign: "spring sale & more",
      term: "a b",
    });
  });

  it("works without the leading ?", () => {
    expect(readUtm("utm_source=s&utm_medium=m")).toEqual({ source: "s", medium: "m" });
  });
});
