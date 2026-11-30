import {
  checkSchema,
  format,
  lookup,
  readValue,
  schemaHint,
  sources,
  validatePorts,
} from "./contracts.js";
export const sample = {
  version: 1,
  name: "From rough note to announcement",
  input:
    "Saturday repair café, 10 am at the library. Bring one broken household item. Volunteer fixers welcome.",
  steps: [
    {
      id: "box1",
      name: "Write the invitation",
      kind: "ai",
      prompt:
        "Write a warm, two-sentence invitation using these facts:\n{{input}}",
    },
    {
      id: "box2",
      name: "Prepare the notice",
      kind: "text",
      prompt: "COMMUNITY NOTICE\n\n{{box1}}",
    },
  ],
};

export function nextBoxNumber(flow) {
  const used = Math.max(0, ...flow.steps.map((s) => Number(s.id.slice(3))));
  return Math.max(
    used + 1,
    Number.isSafeInteger(flow.nextId) ? flow.nextId : 1,
  );
}
export function validate(flow, { draft = false } = {}) {
  if (
    flow?.version !== 1 ||
    typeof flow.name !== "string" ||
    typeof flow.input !== "string" ||
    !Array.isArray(flow.steps) ||
    !flow.steps.length ||
    flow.steps.length > 40
  )
    throw Error("A workflow needs 1–40 boxes and version 1.");
  const ids = new Set();
  for (const box of flow.steps) {
    if (
      !box ||
      !/^box[1-9]\d{0,8}$/.test(box.id) ||
      ids.has(box.id) ||
      !["text", "ai", "multiply", "add"].includes(box.kind) ||
      typeof box.prompt !== "string" ||
      typeof box.name !== "string"
    )
      throw Error("Invalid or duplicate box.");
    ids.add(box.id);
  }
  if (draft) return;
  checkSchema(flow.inputSchema ?? { type: "text" });
  for (const [index, box] of flow.steps.entries()) {
    try {
      const map = sources(flow, index),
        output = box.output ?? { type: "text" };
      checkSchema(output);
      const allowed = box.ports !== undefined ? validatePorts(box, map) : map;
      for (const ref of [box.each, box.when])
        if (ref && !map.has(ref)) throw Error("unavailable input: " + ref);
      if (
        box.each &&
        (!["text", "list"].includes(map.get(box.each)) ||
          output.type !== "text")
      )
        throw Error(
          "Repeating requires a text or list source and a text output.",
        );
      if (["multiply", "add"].includes(box.kind)) {
        if (
          box.ports?.length !== 2 ||
          !["a", "b"].every((name) =>
            box.ports.some((p) => p.name === name && p.type === "number"),
          ) ||
          output.type !== "number"
        )
          throw Error(
            "Arithmetic needs numeric a and b inputs and returns a number.",
          );
      }
      for (const [, key] of box.prompt.matchAll(/{{([^{}]+)}}/g))
        if (!allowed.has(key.trim()) && !(box.each && key.trim() === "item"))
          throw Error("unavailable input: " + key.trim());
    } catch (e) {
      throw Error(box.name + ": " + e.message);
    }
  }
}
export function startRun(flow) {
  validate(flow);
  const snapshot = structuredClone(flow);
  return {
    flow: snapshot,
    index: 0,
    skipped: new Set(),
    values: new Map([
      [
        "input",
        readValue(
          snapshot.input,
          snapshot.inputSchema ?? { type: "text" },
          "Starting material",
        ),
      ],
    ]),
  };
}
function hasValue(value) {
  return (
    value !== undefined &&
    value !== false &&
    (typeof value === "string"
      ? Boolean(value.trim())
      : Array.isArray(value)
        ? value.length > 0
        : true)
  );
}
export async function nextBox(run, infer, signal) {
  const box = run.flow.steps[run.index];
  if (!box) return;
  const values = run.values,
    output = box.output ?? { type: "text" };
  signal.throwIfAborted();
  try {
    let value = output.type === "text" ? "" : undefined;
    const guard =
      box.when && values.get(box.when.split(".")[0]) !== undefined
        ? lookup(values, box.when)
        : undefined;
    const skipped = Boolean(box.when && !hasValue(guard));
    if (!skipped) {
      const bound = new Map(
        (box.ports ?? []).map((p) => [p.name, lookup(values, p.source)]),
      );
      const process = async (item) => {
        signal.throwIfAborted();
        if (box.kind === "multiply" || box.kind === "add") {
          const a = bound.get("a"),
            b = bound.get("b"),
            n = box.kind === "multiply" ? a * b : a + b;
          // Use the Makehouse operation registry's two-decimal arithmetic convention.
          if (
            !Number.isFinite(n) ||
            Math.abs(n) > Number.MAX_SAFE_INTEGER / 100
          )
            throw Error("Calculated value is outside the supported range.");
          return Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
        }
        let prompt = box.prompt.replace(/{{([^{}]+)}}/g, (_, raw) => {
          const key = raw.trim();
          return key === "item"
            ? item
            : format(box.ports ? bound.get(key) : lookup(values, key));
        });
        if (box.kind === "ai") {
          if (box.instruction)
            prompt = box.instruction + "\n\nMaterial:\n" + prompt;
          const instruction = prompt;
          if (output.type !== "text")
            prompt +=
              "\nReturn only " +
              schemaHint(output) +
              ". Do not use Markdown fences.";
          prompt = await infer(prompt, signal, output, instruction);
        }
        return readValue(prompt, output, "Output");
      };
      if (box.each) {
        const source = lookup(values, box.each);
        const rows = Array.isArray(source)
          ? source
          : source.split(/\r?\n/).filter((line) => line.trim());
        if (rows.length > 100) throw Error("Use at most 100 items per box.");
        const results = [];
        for (const row of rows) results.push(await process(row));
        value = results.join("\n");
      } else value = await process("");
    }
    signal.throwIfAborted();
    values.set(box.id, value);
    if (skipped) run.skipped.add(box.id);
    run.index++;
    return { box, value, skipped };
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw Error(box.name + ": " + e.message);
  }
}
export async function execute(flow, infer, onBox, signal) {
  const run = startRun(flow);
  while (run.index < flow.steps.length) {
    const { box, value } = await nextBox(run, infer, signal);
    onBox(box, value);
  }
  return run.values;
}
