import { expect, test } from "vitest";
import { copyFrom } from "./ui/copy.ts";

test("copyFrom puts the button label back after the reset", async () => {
  const button = { dataset: { copy: "cmd" } as DOMStringMap, textContent: "Copy tag" };
  const written: string[] = [];
  let reset = () => {};
  const deps = {
    doc: { getElementById: () => ({ textContent: "icp deploy" }) as unknown as HTMLElement },
    clipboard: { writeText: async (text: string) => void written.push(text) },
    setTimer: (fn: () => void) => {
      reset = fn;
      return 0 as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: () => {},
  };
  await copyFrom(button, deps);
  expect(written).toEqual(["icp deploy"]);
  expect(button.textContent).toBe("Copied");
  await copyFrom(button, deps);
  reset();
  expect(button.textContent).toBe("Copy tag");
});
