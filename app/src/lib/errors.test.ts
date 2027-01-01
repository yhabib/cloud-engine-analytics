import { errorExamples, trapText } from "@cloud-engine-analytics/shared/fixtures/errors.mjs";
import { describe, expect, it } from "vitest";
import {
  errorDetails,
  errorMessage,
  errorText,
  FILTER_RANGE_TOO_LARGE,
  isNotAuthorized,
  isPlainError,
  isUnknownSite,
  NO_ANSWER,
} from "./errors.ts";
import { createClient } from "./shared.ts";

const SHAPES = [
  (t: string) =>
    `The replica returned a rejection error:\n  Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: ${t}\n  Error code: IC0503`,
  (t: string) => `Call failed:\n  Reject text: Canister trapped: ${t}\n`,
  (t: string) => `Reject text: Canister trapped explicitly: ${t}`,
];

describe("errors contract", () => {
  it("the fixture has 16 examples with all fields", () => {
    const examples = errorExamples();
    expect(examples).toHaveLength(16);
    for (const e of examples) {
      for (const field of ["title", "text", "methods", "message"] as const) {
        expect(typeof e[field]).toBe("string");
        expect(e[field], `${e.title}.${field}`).not.toBe("");
      }
    }
  });

  it("trapText throws for an unknown title", () => {
    expect(() => trapText("nope")).toThrow(/nope/);
    expect(trapText("notAuthorized")).toBe("not authorized");
  });

  for (const example of errorExamples()) {
    SHAPES.forEach((shape, i) => {
      it(`api unwraps ${example.title} from reject shape ${i + 1}`, async () => {
        const actor = {
          stats: async () => {
            throw new Error(shape(example.text));
          },
        };
        await expect(createClient({ actor }).stats("s", 1, 2)).rejects.toThrow(example.text);
      });
    });

    it(`errorMessage shows the dashboard text for ${example.title}`, () => {
      expect(errorMessage(new Error(example.text))).toBe(example.message);
    });

    it(`errorText preserves the settings text for ${example.title}`, () => {
      expect(errorText(new Error(example.text))).toBe(example.text);
    });
  }

  it("helpers classify auth and unknown site errors", () => {
    expect(isNotAuthorized(new Error("not authorized"))).toBe(true);
    expect(isNotAuthorized(new Error("boom"))).toBe(false);
    expect(isUnknownSite(new Error("unknown site"))).toBe(true);
    expect(isUnknownSite(new Error("boom"))).toBe(false);
    expect(errorMessage(null)).toBe("Something went wrong.");
  });
});

describe("errorText", () => {
  it("reads the message of an error or of an object", () => {
    expect(errorText(new Error("boom"))).toBe("boom");
    expect(errorText({ message: "from object" })).toBe("from object");
  });

  it("falls back to the value or a generic text", () => {
    expect(errorText("plain")).toBe("plain");
    expect(errorText(new Error(""))).toBe("Error");
    expect(errorText(null)).toBe("Something went wrong.");
    expect(errorText(undefined)).toBe("Something went wrong.");
  });
});

describe("a backend that does not answer", () => {
  const raw = "Failed to fetch HTTP request: TypeError: Failed to fetch";
  it("gets one plain sentence, and the raw text stays for Details", () => {
    expect(errorText(new Error(raw))).toBe(NO_ANSWER);
    expect(errorText(new Error("HTTP request failed: Status: 503"))).toBe(NO_ANSWER);
    expect(errorDetails(new Error(raw))).toBe(raw);
  });

  it("a text that says what to do is plain, a technical text is not", () => {
    expect(isPlainError(FILTER_RANGE_TOO_LARGE)).toBe(true);
    expect(isPlainError(raw)).toBe(false);
  });
});
