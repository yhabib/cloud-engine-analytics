import { expect, test } from "vitest";
import { footerVersions } from "./versions.ts";

test("shows both versions", () => {
  expect(footerVersions("0.2.0", "0.1.0")).toBe("App 0.2.0 · Backend 0.1.0");
});

test("shows unknown while the backend version is pending or unavailable", () => {
  expect(footerVersions("0.1.0", null)).toBe("App 0.1.0 · Backend unknown");
});

test("shows only the app version when there is no backend", () => {
  expect(footerVersions("0.1.0")).toBe("App 0.1.0");
});
