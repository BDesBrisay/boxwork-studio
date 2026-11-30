import test from "node:test";
import assert from "node:assert/strict";
import { quote, triage } from "../examples.js";
import { batchRecords } from "../batch.js";
import { runCase } from "../checks.js";
const signal = new AbortController().signal;
test("each case uses its own input; expected and stale block failures are visible", async () => {
  const f = structuredClone(quote);
  for (const c of f.cases)
    assert.ok((await runCase(f, c, null, signal)).passed);
  const c = { ...f.cases[0], expected: 299 };
  assert.equal((await runCase(f, c, null, signal)).actual, 300);
  assert.equal((await runCase(f, c, null, signal)).passed, false);
  assert.match(
    (await runCase(f, { ...c, target: "box99" }, null, signal)).error,
    /missing/,
  );
  assert.equal(f.input, quote.input);
});
test("cases support phrases, record fields, and a genuine condition skip", async () => {
  const infer = async () =>
    '{"category":"praise","needs_reply":false,"summary":"Great print"}';
  for (const [target, mode, expected] of [
    ["box1.category", "equals", "praise"],
    ["box2", "contains", "Great"],
    ["box2", "produced", undefined],
    ["box3", "skipped", undefined],
  ]) {
    assert.ok(
      (
        await runCase(
          triage,
          { name: "Praise", input: "Great print", target, mode, expected },
          infer,
          signal,
        )
      ).passed,
    );
  }
});
test("a record field typo fails even if its parent block was skipped", async () => {
  const flow = structuredClone(triage);
  const item = {
    name: "Missing field",
    target: "box3.foo",
    input: "Thanks",
    mode: "skipped",
  };
  assert.equal(
    (
      await runCase(
        flow,
        item,
        async () =>
          '{"category":"praise","needs_reply":false,"summary":"Thanks"}',
        signal,
      )
    ).passed,
    false,
  );
});
test("batch carries line numbers, isolates bad records and shares the normal trace", async () => {
  const lines = [
      quote.input.replaceAll("\n", ""),
      "",
      "not JSON",
      JSON.stringify({ job: "Flyers", copies: 8, price: 1.5 }),
    ],
    out = [];
  for await (const row of batchRecords(quote, lines, null, signal, {
    trace: true,
  }))
    out.push(row);
  assert.deepEqual(
    out.map((r) => [r.line, r.ok]),
    [
      [1, true],
      [3, false],
      [4, true],
    ],
  );
  assert.equal(out[2].steps[0].value, 12);
  assert.match(out[2].value, /USD 12/);
});
test("cancellation stops a batch before the next record", async () => {
  const c = new AbortController(),
    rows = batchRecords(quote, [quote.input, quote.input], null, c.signal);
  await rows.next();
  c.abort();
  await assert.rejects(rows.next(), { name: "AbortError" });
});

test("choice fields share the same accepted values in the runner and Ollama schema", async () => {
  const { readValue, jsonFormat } = await import("../contracts.js");
  const schema = {
    type: "record",
    fields: "category:bug|request|praise, urgent:boolean",
  };
  assert.deepEqual(jsonFormat(schema).properties.category.enum, [
    "bug",
    "request",
    "praise",
  ]);
  assert.equal(
    readValue('{"category":"bug","urgent":false}', schema, "Reply").category,
    "bug",
  );
  assert.throws(
    () => readValue('{"category":"unknown","urgent":true}', schema, "Reply"),
    /one of/,
  );
  assert.throws(
    () => jsonFormat({ type: "record", fields: "category:bug|bug" }),
    /different/,
  );
});
