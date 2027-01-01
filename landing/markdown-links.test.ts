import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "https://github.com/yhabib/cloud-engine-analytics";

const withoutFences = (md: string): string => md.replace(/^( *)```[\s\S]*?^\1```.*$/gm, "");

/** The anchors that GitHub gives to a Markdown text: one for each heading, and each `<a id>`. */
export function anchors(md: string): Set<string> {
  const text = withoutFences(md);
  const found = new Set([...text.matchAll(/<a id="([^"]+)">/g)].map((m) => m[1]));
  const seen = new Map<string, number>();
  for (const [, title] of text.matchAll(/^#{1,6} (.+)$/gm)) {
    const slug = title
      .trim()
      .toLowerCase()
      .replace(/\]\([^)]*\)/g, "")
      .replace(/[^\p{L}\p{N}_ -]/gu, "")
      .replaceAll(" ", "-");
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    found.add(n ? `${slug}-${n}` : slug);
  }
  return found;
}

/** The targets of the Markdown links and images, and the bare links to this repository. */
export function links(md: string): string[] {
  const text = withoutFences(md).replace(/`[^`\n]*`/g, "");
  const inline = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
  const bare = [...text.matchAll(/(?<!\]\()https:\/\/github\.com\/yhabib\/cloud-engine-analytics[^\s)]*/g)];
  return [...inline, ...bare.map((m) => m[0].replace(/[.,]+$/, ""))];
}

function problem(file: string, link: string): string | null {
  // A link to a file or a heading of the main branch is checked like a relative link.
  const own = link.startsWith(REPO) ? link.slice(REPO.length) : null;
  let target = link;
  let from = dirname(join(root, file));
  if (own !== null) {
    const path = own.match(/^\/(?:blob|tree)\/main\/(.*)$/)?.[1] ?? (own.startsWith("#") ? `README.md${own}` : null);
    if (path === null) return null;
    target = path;
    from = root;
  } else if (/^[a-z]+:/i.test(link)) return null;
  const [path, hash] = target.split("#");
  const full = path ? resolve(from, path) : join(root, file);
  if (!existsSync(full)) return `no file ${relative(root, full)}`;
  if (!hash) return null;
  if (statSync(full).isDirectory()) return `an anchor on the folder ${path}`;
  return anchors(readFileSync(full, "utf8")).has(hash) ? null : `no heading #${hash} in ${relative(root, full)}`;
}

test("anchors gives the slugs of GitHub", () => {
  const md =
    '# A `b` CLI\n\n## The app\'s (own) part\n\n## Same\n\n## Same\n\n```sh\n# comment\n```\n\n<a id="old"></a>\n';
  assert.deepEqual([...anchors(md)].sort(), ["a-b-cli", "old", "same", "same-1", "the-apps-own-part"]);
});

test("problem flags a missing file and a missing heading", () => {
  assert.match(problem("README.md", "docs/none.md") ?? "", /no file/);
  assert.match(problem("README.md", "#none") ?? "", /no heading/);
  assert.match(problem("docs/install.md", "canister.md#none") ?? "", /no heading/);
  assert.match(problem("README.md", `${REPO}#none`) ?? "", /no heading/);
  assert.equal(problem("docs/install.md", "../README.md#upgrade"), null);
  assert.equal(problem("README.md", "https://example.org/#none"), null);
});

const files = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "ROADMAP.md",
  "tracker/README.md",
  ...readdirSync(join(root, "docs"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => `docs/${f}`),
];

test("each Markdown link goes to a file and a heading that exist", () => {
  const problems = files.flatMap((file) => {
    const found = links(readFileSync(join(root, file), "utf8"));
    assert.ok(found.length > 0, `${file} has no link`);
    return found.flatMap((link) => {
      const p = problem(file, link);
      return p ? [`${file}: ${link}: ${p}`] : [];
    });
  });
  assert.deepEqual(problems, []);
});

test("the README keeps the anchors that other pages link to", () => {
  const found = anchors(readFileSync(join(root, "README.md"), "utf8"));
  for (const id of [
    "what-the-user-gets",
    "install-the-app-on-your-engine",
    "add-the-script-tag",
    "upgrade",
    "cost",
    "tracker",
    "outbound-links-and-downloads",
    "keep-your-own-visits-out",
    "test-on-localhost",
    "sites",
    "memory",
    "limits-and-abuse",
    "what-the-canister-stores",
    "countries-from-ip",
    "newer-engines",
  ])
    assert.ok(found.has(id), id);
});
