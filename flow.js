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
  const known = new Set(["input"]);
  for (const box of flow.steps) {
    if (
      !box ||
      !/^box[1-9]\d{0,8}$/.test(box.id) ||
      known.has(box.id) ||
      !["text", "ai"].includes(box.kind) ||
      typeof box.prompt !== "string" ||
      typeof box.name !== "string"
    )
      throw Error("Invalid or duplicate box.");
    if (draft) {
      known.add(box.id);
      continue;
    }
    for (const ref of [box.each, box.when])
      if (ref && !known.has(ref))
        throw Error(box.name + " refers to an unavailable input: " + ref);
    for (const [, key] of box.prompt.matchAll(/{{([^{}]+)}}/g))
      if (!known.has(key.trim()) && !(box.each && key.trim() === "item"))
        throw Error(
          box.name + " refers to an unavailable input: " + key.trim(),
        );
    known.add(box.id);
  }
}
export async function execute(flow, infer, onBox, signal) {
  validate(flow);
  const values = new Map([["input", flow.input]]);
  for (const box of flow.steps) {
    signal.throwIfAborted();
    const expand = (item) =>
      box.prompt.replace(/{{([^{}]+)}}/g, (_, key) =>
        key.trim() === "item" ? item : values.get(key.trim()),
      );
    const process = async (item) => {
      signal.throwIfAborted();
      const prompt = expand(item);
      return box.kind === "ai" ? await infer(prompt, signal) : prompt;
    };
    let value = "";
    if (!box.when || values.get(box.when).trim()) {
      if (box.each) {
        const rows = values
          .get(box.each)
          .split(/\r?\n/)
          .filter((row) => row.trim());
        if (rows.length > 100)
          throw Error("Use at most 100 nonempty lines per box.");
        const results = [];
        for (const row of rows) results.push(await process(row));
        value = results.join("\n");
      } else value = await process("");
    }
    signal.throwIfAborted();
    values.set(box.id, value);
    onBox(box, value);
  }
  return values;
}
