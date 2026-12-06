import { expect, test } from "vitest";
import { errorText } from "./errors.ts";

test("errorText reads the message of an error or of an object", () => {
  expect(errorText(new Error("boom"))).toBe("boom");
  expect(errorText({ message: "from object" })).toBe("from object");
});

test("errorText falls back to the value or a generic text", () => {
  expect(errorText("plain")).toBe("plain");
  expect(errorText(new Error(""))).toBe("Error");
  expect(errorText(null)).toBe("Something went wrong.");
  expect(errorText(undefined)).toBe("Something went wrong.");
});
