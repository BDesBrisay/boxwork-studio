let generator;
self.onmessage = async ({ data }) => {
  try {
    if (!generator) {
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
                status:
                  "Loading " + p.file + " · " + Math.round(p.progress) + "%",
              });
          },
        },
      );
    }
    self.postMessage({ status: "Writing on this device…" });
    const out = await generator([{ role: "user", content: data.prompt }], {
      max_new_tokens: 120,
      do_sample: false,
    });
    self.postMessage({ text: out[0].generated_text.at(-1).content });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
