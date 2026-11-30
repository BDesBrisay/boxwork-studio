import test from "node:test";
import assert from "node:assert/strict";
import { sample, execute, validate } from "../flow.js";
test("boxes can combine the start and an earlier output", async () => {
  const flow = structuredClone(sample);
  flow.steps[1].prompt = "{{input}} | {{box1}}";
  const output = await execute(
    flow,
    async () => "result",
    () => {},
    new AbortController().signal,
  );
  assert.equal(output.get("box2"), flow.input + " | result");
});
test("forward references and duplicate IDs fail before inference", () => {
  const flow = structuredClone(sample);
  flow.steps.reverse();
  assert.throws(() => validate(flow), /unavailable/);
  flow.steps[0].prompt = "ok";
  flow.steps[1].id = flow.steps[0].id;
  assert.throws(() => validate(flow), /duplicate/);
});
