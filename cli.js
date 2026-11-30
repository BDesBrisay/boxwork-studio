#!/usr/bin/env node
import { createReadStream } from "node:fs";
import { readFile as read } from "node:fs/promises";
import { once } from "node:events";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline";
import { runRecord, batchRecords } from "./batch.js";
import { runCase, checkDefinitions } from "./checks.js";
import { generate } from "./ollama.js";

const help = `Usage: node cli.js run WORKFLOW.json [--input FILE|-] [--trace]
       node cli.js batch WORKFLOW.json --input DATA.jsonl|- [--trace]
       node cli.js test WORKFLOW.json

run reads plain text for text inputs and JSON for typed inputs.
batch accepts one JSON value per line and emits one JSON result per record.
test executes the cases saved in the workflow. Failures exit with status 1.`;
async function print(value) {
  if (!process.stdout.write(JSON.stringify(value) + "\n"))
    await once(process.stdout, "drain");
}
async function main() {
  const {
    positionals: [command, file, ...extras],
    values,
  } = parseArgs({
    allowPositionals: true,
    options: {
      input: { type: "string" },
      trace: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  if (!["run", "batch", "test"].includes(command) || !file || extras.length)
    throw Error(help);
  const flow = JSON.parse(await read(file, "utf8"));
  const signal = new AbortController().signal;
  if (command === "test") {
    if (values.input || values.trace)
      throw Error("test accepts only a workflow file.");
    checkDefinitions(flow.cases);
    if (!flow.cases?.length) throw Error("This workflow has no saved cases.");
    for (const item of flow.cases) {
      const result = await runCase(flow, item, generate, signal);
      await print(result);
      if (!result.passed) process.exitCode = 1;
    }
    return;
  }
  if (command === "run") {
    if (values.input) {
      if (values.input === "-") {
        process.stdin.setEncoding("utf8");
        let text = "";
        for await (const part of process.stdin) text += part;
        flow.input = text;
      } else flow.input = await read(values.input, "utf8");
    }
    await print(await runRecord(flow, generate, signal, values.trace));
    return;
  }
  if (!values.input) throw Error("batch needs --input FILE or --input -");
  const stream =
    values.input === "-"
      ? process.stdin
      : createReadStream(values.input, { encoding: "utf8" });
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  for await (const row of batchRecords(flow, lines, generate, signal, {
    trace: values.trace,
  })) {
    await print(row);
    if (!row.ok) process.exitCode = 1;
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
