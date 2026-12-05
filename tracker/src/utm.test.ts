import { describe, expect, it } from "vitest";
import { readUtm } from "./utm";

const none = { u: "", m: "", c: "", f: "" };

describe("readUtm", () => {
  it("returns empty strings for an empty search", () => {
    expect(readUtm("")).toEqual(none);
  });
  it("reads each parameter", () => {
    expect(readUtm("?utm_source=news")).toEqual({ ...none, u: "news" });
    expect(readUtm("?utm_medium=email")).toEqual({ ...none, m: "email" });
    expect(readUtm("?utm_campaign=launch")).toEqual({ ...none, c: "launch" });
    expect(readUtm("?ref=ph")).toEqual({ ...none, f: "ph" });
  });
  it("reads all four and ignores other parameters", () => {
    expect(readUtm("?a=1&utm_term=t&utm_source=s&utm_medium=m&utm_campaign=c&ref=r")).toEqual({
      u: "s",
      m: "m",
      c: "c",
      f: "r",
    });
  });
  it("returns empty strings when a parameter is empty", () => {
    expect(readUtm("?utm_source=&utm_medium=&utm_campaign=&ref=")).toEqual(none);
  });
  it("decodes values and works without the leading ?", () => {
    expect(readUtm("utm_source=a+b%26c&utm_medium=x%20y")).toEqual({ ...none, u: "a b&c", m: "x y" });
  });
});
