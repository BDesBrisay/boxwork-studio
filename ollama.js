import { jsonFormat } from "./contracts.js";
export async function generate(prompt, signal, output = { type: "text" }) {
  const response = await fetch("http://127.0.0.1:11434/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL || "qwen2.5:3b",
      prompt,
      stream: false,
      format: jsonFormat(output),
      options: { temperature: 0 },
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
  });
  const data = await response.json();
  if (!response.ok || typeof data.response !== "string")
    throw Error(data.error || "Ollama returned no text.");
  return data.response;
}
