import { recordFields, readValue } from "./contracts.js";
let generator;
async function loadModel() {
  if (generator) return;
  const { pipeline, env } = await import(
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js"
  );
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  generator = await pipeline(
    "text-generation",
    "HuggingFaceTB/SmolLM2-135M-Instruct",
    {
      dtype: "q4",
      device: "wasm",
      progress_callback: (p) => {
        if (p.status === "progress" && Number.isFinite(p.progress))
          self.postMessage({
            status: "Loading " + p.file + " · " + Math.round(p.progress) + "%",
          });
      },
    },
  );
}
async function write(prompt, options = {}) {
  const out = await generator([{ role: "user", content: prompt }], {
    max_new_tokens: 120,
    do_sample: false,
    ...options,
  });
  return out[0].generated_text.at(-1).content;
}
async function chooseToken(prompt, choices) {
  const labels = choices.flatMap((word) => [word, " " + word]),
    ids = labels.flatMap((word) => {
      const encoded = generator.tokenizer.encode(word, {
        add_special_tokens: false,
      });
      return encoded.length === 1 ? encoded : [];
    });
  if (!ids.length) throw Error("The model could not encode these choices.");
  const restrict = (_, logits) => {
    const scores = ids.map((id) => logits.data[id]);
    logits.data.fill(-Infinity);
    ids.forEach((id, i) => {
      logits.data[id] = scores[i];
    });
    return logits;
  };
  const answer = await write(prompt, {
    max_new_tokens: 1,
    logits_processor: [restrict],
  });
  return answer.trim();
}
async function booleanAnswer(prompt) {
  return (
    (await chooseToken(prompt + "\nAnswer Yes or No.", ["Yes", "No"])) === "Yes"
  );
}
async function choiceAnswer(prompt, choices) {
  const letters = choices.map((_, i) => String.fromCharCode(65 + i));
  const menu = choices.map((v, i) => letters[i] + ". " + v).join("\n");
  const answer = await chooseToken(
    prompt +
      "\nChoose the single best answer:\n" +
      menu +
      "\nAnswer with its letter.",
    letters,
  );
  return choices[letters.indexOf(answer)];
}
async function structured(prompt, output) {
  if (output.type === "boolean")
    return JSON.stringify(await booleanAnswer(prompt));
  if (output.type !== "record") return write(prompt);
  // Serialize records ourselves. The small model answers one field at a time.
  const pairs = [];
  for (const [key, { type, choices }] of recordFields(output)) {
    self.postMessage({ status: "Generating field " + key + "…" });
    const instruction =
      prompt + "\nFor this step, provide only the value for " + key + ".";
    let value;
    if (choices) value = await choiceAnswer(instruction, choices);
    else if (type === "boolean") value = await booleanAnswer(instruction);
    else if (type === "number")
      value = readValue(
        (
          await write(instruction + " Answer with a single JSON number.", {
            max_new_tokens: 20,
          })
        ).trim(),
        { type },
        key,
      );
    else
      value = (
        await write(
          instruction + " Use a short direct answer without a label.",
          { max_new_tokens: 48 },
        )
      ).trim();
    pairs.push([key, value]);
  }
  return JSON.stringify(Object.fromEntries(pairs));
}
self.onmessage = async ({ data }) => {
  try {
    await loadModel();
    self.postMessage({ status: "Writing on this device…" });
    const text = await structured(data.prompt, data.output ?? { type: "text" });
    self.postMessage({ text });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
