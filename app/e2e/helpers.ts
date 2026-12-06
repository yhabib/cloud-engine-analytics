import { expect, test as base, type Page } from "@playwright/test";

// A button that is visible and has no accessible name: found in the page, by the
// same rules as the accessibility tree (aria-label, aria-labelledby, text, title).
async function unnamedButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const nameOf = (el: Element): string => {
      const labelledby = el.getAttribute("aria-labelledby");
      if (labelledby) {
        const text = labelledby
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ")
          .trim();
        if (text) return text;
      }
      const label = el.getAttribute("aria-label")?.trim();
      if (label) return label;
      const text = (el as HTMLElement).innerText?.trim() || el.textContent?.trim();
      if (text) return text;
      const img = el.querySelector("img[alt]")?.getAttribute("alt")?.trim();
      if (img) return img;
      return el.getAttribute("title")?.trim() ?? "";
    };
    return [...document.querySelectorAll('button, [role="button"]')]
      .filter((el) => visible(el) && !el.closest("[hidden], [inert]") && nameOf(el) === "")
      .map((el) => el.outerHTML.slice(0, 160));
  });
}

type Fixtures = { problems: string[] };
export const test = base.extend<Fixtures>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      seen.set(page, problems);
      page.on("console", (m) => {
        // The browser logs "Failed to load resource" for every 404; the response handler reports it.
        if (m.type() === "error" && !(expected404.has(page) && /status of 404/.test(m.text()))) {
          problems.push(`console error: ${m.text()}`);
        }
      });
      page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
      page.on("response", (r) => {
        if (r.status() === 404 && !expected404.has(page)) problems.push(`404: ${r.url()}`);
      });
      await use(problems);
      const unnamed = await unnamedButtons(page).catch(() => []);
      for (const b of unnamed) problems.push(`button without a name: ${b}`);
      expect(problems, "problems seen during the test").toEqual([]);
    },
    { auto: true },
  ],
});

// Pages where a test expects a 404 (the 404 page itself, and the "Failed to load resource" it logs).
const expected404 = new WeakSet<Page>();

// Declares that this test opens a path that does not exist: its 404 is not a problem.
export function expect404(page: Page) {
  expected404.add(page);
}

const seen = new WeakMap<Page, string[]>();

// Runs one step of a test, then fails right there when a problem was seen so far.
export async function step<T>(page: Page, name: string, fn: () => Promise<T>): Promise<T> {
  const result = await test.step(name, fn);
  const unnamed = await unnamedButtons(page);
  expect([...(seen.get(page) ?? []), ...unnamed.map((b) => `button without a name: ${b}`)], `after: ${name}`).toEqual(
    [],
  );
  return result;
}

export { expect };
