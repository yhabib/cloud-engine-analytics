import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@cloud-engine-analytics/shared/api.js";
import { errorMessage } from "./controller.js";
import { errorExamples, trapText } from "@cloud-engine-analytics/shared/fixtures/errors.mjs";

const SHAPES = [
  (t) =>
    `The replica returned a rejection error:\n  Reject code: 5\n  Reject text: Canister aaaaa-aa trapped: ${t}\n  Error code: IC0503`,
  (t) => `Call failed:\n  Reject text: Canister trapped: ${t}\n`,
  (t) => `Reject text: Canister trapped explicitly: ${t}`,
];

test("the fixture has 5 examples with all fields", () => {
  const examples = errorExamples();
  assert.equal(examples.length, 5);
  for (const e of examples) {
    for (const field of ["title", "text", "methods", "message"]) {
      assert.equal(typeof e[field], "string");
      assert.notEqual(e[field], "", `${e.title}.${field}`);
    }
  }
});

test("trapText throws for an unknown title", () => {
  assert.throws(() => trapText("nope"), /nope/);
  assert.equal(trapText("notAuthorized"), "not authorized");
});

for (const example of errorExamples()) {
  SHAPES.forEach((shape, i) => {
    test(`api unwraps ${example.title} from reject shape ${i + 1}`, async () => {
      const actor = {
        stats: async () => {
          throw new Error(shape(example.text));
        },
      };
      await assert.rejects(
        createClient({ actor }).stats("s", 1, 2),
        (e) => e instanceof Error && e.message === example.text,
      );
    });
  });

  test(`errorMessage shows the dashboard text for ${example.title}`, () => {
    assert.equal(errorMessage(new Error(example.text)), example.message);
  });
}
