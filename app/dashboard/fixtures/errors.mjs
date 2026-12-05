// Test helper: reads the shared trap-text fixture of the analytics canister.
// Not bundled. The format is documented in canister/test/fixtures/errors.mo.
import { readFileSync } from "node:fs";

const FIXTURE = new URL("../../../canister/test/fixtures/errors.mo", import.meta.url);

export function errorExamples() {
  const examples = [];
  let current = null;
  for (const line of readFileSync(FIXTURE, "utf8").split("\n")) {
    const m = /^\s*(\w+) = "([^"]*)";$/.exec(line);
    if (!m) continue;
    if (m[1] === "title") {
      current = { title: m[2], text: "", methods: "", message: "" };
      examples.push(current);
    } else if (current) {
      current[m[1]] = m[2];
    }
  }
  return examples;
}

export function trapText(title) {
  const example = errorExamples().find((e) => e.title === title);
  if (!example) throw new Error(`no error example with title ${title}`);
  return example.text;
}
