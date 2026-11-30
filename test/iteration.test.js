import test from "node:test";
import assert from "node:assert/strict";
import { execute } from "../flow.js";
test("iterate each nonempty line and skip empty inputs", async () => {
  const flow = {
    version: 1,
    name: "List",
    input: "one\n\ntwo",
    steps: [
      {
        id: "box1",
        kind: "text",
        name: "Label",
        each: "input",
        prompt: "- {{item}}",
      },
      {
        id: "box2",
        kind: "text",
        name: "Finish",
        when: "box1",
        prompt: "Targets:\n{{box1}}",
      },
    ],
  };
  const run = () =>
    execute(
      flow,
      async () => {
        throw Error("Unexpected model call");
      },
      () => {},
      new AbortController().signal,
    );
  assert.equal((await run()).get("box2"), "Targets:\n- one\n- two");
  flow.input = "";
  assert.equal((await run()).get("box2"), "");
});
