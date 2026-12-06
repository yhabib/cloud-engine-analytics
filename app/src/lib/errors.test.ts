import { errorExamples, trapText } from "@cloud-engine-analytics/shared/fixtures/errors.mjs";
import { describe, expect, it } from "vitest";
import { errorMessage, isNotAuthorized, isUnknownSite } from "./errors.ts";
import { createClient } from "./shared.ts";

const SHAPES = [
  (t: string) =>
    `The replica returned a rejection error:\n  Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: ${t}\n  Error code: IC0503`,
  (t: string) => `Call failed:\n  Reject text: Canister trapped: ${t}\n`,
  (t: string) => `Reject text: Canister trapped explicitly: ${t}`,
];

describe("errors contract", () => {
  it("the fixture has 5 examples with all fields", () => {
    const examples = errorExamples();
    expect(examples).toHaveLength(5);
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
  }

  it("helpers classify auth and unknown site errors", () => {
    expect(isNotAuthorized(new Error("not authorized"))).toBe(true);
    expect(isNotAuthorized(new Error("boom"))).toBe(false);
    expect(isUnknownSite(new Error("unknown site"))).toBe(true);
    expect(isUnknownSite(new Error("boom"))).toBe(false);
    expect(errorMessage(null)).toBe("Something went wrong.");
  });
});
