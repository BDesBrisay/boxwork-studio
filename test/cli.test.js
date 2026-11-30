import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { quote } from "../examples.js";

test("exported workflows run as local commands and return an error status for mixed batch results", async () => {
  const dir = await mkdtemp(join(tmpdir(), "boxwork-cli-"));
  try {
    const file = join(dir, "workflow.json");
    await writeFile(file, JSON.stringify(quote));
    const cli = fileURLToPath(new URL("../cli.js", import.meta.url));
    const invoke = (args, input) =>
      spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
    const tests = invoke(["test", file]);
    assert.equal(tests.status, 0, tests.stderr);
    const row = JSON.stringify({ job: "Expo", copies: 4, price: 2 });
    const one = invoke(["run", file, "--input", "-", "--trace"], row);
    assert.equal(one.status, 0, one.stderr);
    assert.equal(JSON.parse(one.stdout).steps[0].value, 8);
    const many = invoke(
      ["batch", file, "--input", "-"],
      ["bad", row].join("\n"),
    );
    assert.equal(many.status, 1);
    const results = many.stdout
      .trim()
      .split("\n")
      .map((v) => JSON.parse(v));
    assert.equal(results[0].ok, false);
    assert.equal(results[1].line, 2);
    assert.match(results[1].value, /USD 8/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
