import http from "node:http";
import { jsonFormat } from "./contracts.js";
import { readFile } from "node:fs/promises";
const files = new Map([
  ["/", "index.html"],
  ...[
    "index.html",
    "app.js",
    "flow.js",
    "contracts.js",
    "editor.js",
    "bench.js",
    "examples.js",
    "model-worker.js",
    "style.css",
  ].map((x) => ["/" + x, x]),
]);
const types = { html: "text/html", js: "text/javascript", css: "text/css" };
const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const json = (code, obj) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  };
  if (path === "/api/generate" && req.method === "POST") {
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(
        new URL("http://" + req.headers.host).hostname,
      ) ||
      (req.headers.origin &&
        req.headers.origin !== "http://" + req.headers.host) ||
      req.headers["content-type"] !== "application/json"
    )
      return json(403, { error: "Local requests only." });
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 200000)
          return json(413, { error: "Prompt is too long." });
      }
      const { prompt, output = { type: "text" } } = JSON.parse(body);
      let format;
      try {
        format = jsonFormat(output);
      } catch (e) {
        return json(400, { error: e.message });
      }
      if (typeof prompt !== "string")
        return json(400, { error: "Expected a text prompt." });
      const control = new AbortController();
      res.on("close", () => control.abort());
      const result = await fetch("http://127.0.0.1:11434/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.OLLAMA_MODEL || "qwen2.5:3b",
          prompt,
          stream: false,
          format,
          options: { temperature: 0 },
        }),
        signal: AbortSignal.any([control.signal, AbortSignal.timeout(180000)]),
      });
      const data = await result.json();
      if (!result.ok || typeof data.response !== "string")
        return json(502, { error: data.error || "Ollama returned no text." });
      return json(200, { text: data.response });
    } catch {
      return json(502, {
        error:
          "Could not complete the local request. Check that Ollama is running and the selected model is installed.",
      });
    }
  }
  if (!files.has(path) || req.method !== "GET") {
    res.writeHead(404);
    return res.end();
  }
  const file = files.get(path);
  try {
    const data = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, {
      "Content-Type": types[file.split(".").at(-1)] + "; charset=utf-8",
    });
    res.end(data);
  } catch {
    res.writeHead(500);
    res.end();
  }
});
server.listen(Number(process.env.PORT || 4411), "127.0.0.1", () =>
  console.log("Boxwork: http://127.0.0.1:" + server.address().port),
);
