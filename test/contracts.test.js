import test from "node:test";
import assert from "node:assert/strict";
import { quote } from "../examples.js";
import { startRun, nextBox, validate } from "../flow.js";
import { readValue, jsonFormat } from "../contracts.js";
const signal = new AbortController().signal;
const fixture = () => structuredClone(quote);
test("record fields and checkpointed arithmetic are typed at runtime", async () => {
  const run = startRun(fixture());
  assert.equal((await nextBox(run, null, signal)).value, 300);
  assert.equal(run.index, 1);
  assert.equal(
    (await nextBox(run, null, signal)).value,
    "Night market posters\nPrint estimate: USD 300",
  );
  assert.equal(run.index, 2);
});
test("reject wrong input, invalid wiring, and undeclared fields", () => {
  const f = fixture();
  f.steps[0].ports[0].source = "input.job";
  assert.throws(() => startRun(f), /expects number/);
  assert.throws(
    () =>
      readValue(
        '{"job":"x","copies":"1","price":2}',
        quote.inputSchema,
        "Ticket",
      ),
    /copies/,
  );
  assert.throws(
    () =>
      readValue(
        '{"job":"x","copies":1,"price":2,"other":1}',
        quote.inputSchema,
        "Ticket",
      ),
    /undeclared/,
  );
  assert.throws(() => readValue("[1]", { type: "list" }, "Items"), /strings/);
  assert.deepEqual(jsonFormat(quote.inputSchema).required, [
    "job",
    "copies",
    "price",
  ]);
});
test("bad AI output fails on its own box; retry keeps prior results", async () => {
  const f = fixture();
  f.steps[1].kind = "ai";
  f.steps[1].output = { type: "record", fields: "approved:boolean" };
  const run = startRun(f);
  await nextBox(run, null, signal);
  await assert.rejects(
    nextBox(run, async () => '{"approved":"no"}', signal),
    /Write the estimate.*approved/,
  );
  assert.equal(run.values.has("box2"), false);
  assert.equal(run.index, 1);
  assert.equal(run.values.get("box1"), 300);
  assert.deepEqual(
    (await nextBox(run, async () => '{"approved":false}', signal)).value,
    { approved: false },
  );
});
test("named inputs are explicit and text-only legacy workflows remain readable", () => {
  const f = fixture();
  f.steps[1].prompt = "{{box1}}";
  assert.throws(() => validate(f), /unavailable/);
});
test("literal braces in a saved agent instruction survive replay", async () => {
  const f = fixture();
  const b = f.steps[1];
  b.kind = "ai";
  b.instruction = "Include {{literal}}";
  b.prompt = "{{job}}";
  const run = startRun(f);
  await nextBox(run, null, signal);
  const { value } = await nextBox(run, async (prompt) => prompt, signal);
  assert.equal(value, "Include {{literal}}\n\nMaterial:\nNight market posters");
});
test("a false boolean skips a conditioned block while zero remains usable", async () => {
  for (const [source, type, expected] of [
    ["false", "boolean", ""],
    ["0", "number", "ran"],
  ]) {
    const run = startRun({
      version: 1,
      name: "Check condition",
      input: source,
      inputSchema: { type },
      steps: [
        {
          id: "box1",
          kind: "text",
          name: "Conditional",
          prompt: "ran",
          when: "input",
        },
      ],
    });
    assert.equal((await nextBox(run, null, signal)).value, expected);
  }
});
