import { describe, expect, it, vi } from "vitest";
import { classifyClick, listenAutoEvents, parseAutoEvents } from "./auto";

const enabled = { outbound: true, downloads: true };
const disabled = { outbound: false, downloads: false };

describe("parseAutoEvents", () => {
  it.each(["outbound,downloads", " DOWNLOADS   Outbound ", ", outbound,\tdownloads\n,unknown "])(
    "enables both events for %j",
    (attr) => expect(parseAutoEvents(attr)).toEqual(enabled),
  );

  it("ignores unknown tokens and matches whole tokens", () => {
    expect(parseAutoEvents("outbound, download, downloads-extra")).toEqual({ outbound: true, downloads: false });
    expect(parseAutoEvents("downloads outbound-links")).toEqual({ outbound: false, downloads: true });
  });

  it.each([undefined, null, "", " , ", "other"])("disables both events for %j", (attr) => {
    expect(parseAutoEvents(attr)).toEqual(disabled);
  });
});

describe("classifyClick", () => {
  it.each([
    ["https://example.com/files/Report%202026.PDF?x=1", ["download", "Report 2026.PDF"]],
    ["https://Docs.Example.org/a?b=1", ["outbound", "docs.example.org"]],
    ["https://docs.example.org/files/report.pdf", ["download", "report.pdf"]],
    ["https://example.com/files/bad%FF.pdf", ["download", "bad%FF.pdf"]],
    ["http://example.com:8080/a", ["outbound", "example.com:8080"]],
    ["https://example.com/a", null],
    ["https://example.com/a?file=report.pdf", null],
    ["https://example.com/report.pdf/more", null],
    ["mailto:user@example.org", null],
    ["tel:123", null],
    ["javascript:void(0)", null],
    ["ftp://example.org/file.pdf", null],
    ["invalid", null],
  ])("classifies %s", (href, expected) => {
    expect(classifyClick(href, "example.com", enabled)).toEqual(expected);
  });

  it("cuts the decoded filename to 64 characters", () => {
    const prefix = "a".repeat(63);
    expect(classifyClick(`https://example.com/${prefix}%20file.pdf`, "example.com", enabled)).toEqual([
      "download",
      prefix + " ",
    ]);
  });

  it("keeps whole Unicode characters at the filename limit", () => {
    const prefix = "a".repeat(63) + "📄";
    expect(classifyClick(`https://example.com/${encodeURIComponent(prefix)}.pdf`, "example.com", enabled)).toEqual([
      "download",
      prefix,
    ]);
  });

  it("compares the host including its port", () => {
    expect(classifyClick("http://example.com:8080/a", "example.com:8080", enabled)).toBeNull();
  });

  it("only considers enabled events", () => {
    expect(
      classifyClick("https://docs.example.org/report.pdf", "example.com", { ...enabled, downloads: false }),
    ).toEqual(["outbound", "docs.example.org"]);
    expect(classifyClick("https://docs.example.org/a", "example.com", { ...enabled, outbound: false })).toBeNull();
  });
});

describe("listenAutoEvents", () => {
  function setup(opts = enabled) {
    const doc = { addEventListener: vi.fn() };
    const location = { host: "example.com" };
    const tracker = { track: vi.fn() };
    listenAutoEvents(doc, location, tracker, opts);
    return { doc, location, tracker };
  }

  it("captures primary clicks and middle auxclicks on nested link targets", () => {
    const { doc, tracker } = setup();
    const [[click, onClick, clickCapture], [auxclick, onAuxclick, auxCapture]] = doc.addEventListener.mock.calls;
    expect([click, clickCapture, auxclick, auxCapture]).toEqual(["click", true, "auxclick", true]);
    const closest = vi.fn(() => ({ href: "https://other.example/report.pdf" }));
    const preventDefault = vi.fn();
    const event = { target: { closest }, defaultPrevented: true, preventDefault };
    onClick({ ...event, type: "click", button: 0 });
    onClick({ ...event, type: "click", button: 1 });
    onAuxclick({ ...event, type: "auxclick", button: 0 });
    onAuxclick({ ...event, type: "auxclick", button: 1 });
    onAuxclick({ ...event, type: "auxclick", button: 2 });
    expect(closest.mock.calls).toEqual([["a"], ["a"]]);
    expect(tracker.track.mock.calls).toEqual([
      ["download", "report.pdf"],
      ["download", "report.pdf"],
    ]);
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("skips SVG hrefs and targets without an anchor", () => {
    const { doc, tracker } = setup();
    const [, onClick] = doc.addEventListener.mock.calls[0];
    const event = { type: "click", button: 0 };
    onClick({ ...event, target: { closest: () => ({ href: { baseVal: "https://other.example/" } }) } });
    onClick({ ...event, target: { closest: () => null } });
    onClick({ ...event, target: {} });
    expect(tracker.track).not.toHaveBeenCalled();
  });

  it("attaches once per tracker even when loaded by another bundle", async () => {
    const { doc, location, tracker } = setup();
    vi.resetModules();
    const otherBundle = await import("./auto");
    otherBundle.listenAutoEvents(doc, location, tracker, enabled);
    expect(doc.addEventListener).toHaveBeenCalledTimes(2);
    expect(Object.keys(tracker)).toEqual(["track"]);
  });

  it("does nothing with both options off and can opt in later", () => {
    const { doc, location, tracker } = setup(disabled);
    expect(doc.addEventListener).not.toHaveBeenCalled();
    listenAutoEvents(doc, location, tracker, enabled);
    expect(doc.addEventListener).toHaveBeenCalledTimes(2);
  });
});
