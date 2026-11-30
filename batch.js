import { startRun, nextBox } from "./flow.js";

export async function runRecord(flow, infer, signal, trace = false) {
  const state = startRun(flow),
    steps = [];
  let last;
  while (state.index < state.flow.steps.length) {
    const { box, value, skipped } = await nextBox(state, infer, signal);
    last = { id: box.id, skipped, value };
    if (trace) steps.push(last);
  }
  return trace ? { ...last, steps } : last;
}
export async function* batchRecords(
  flow,
  lines,
  infer,
  signal,
  { trace = false } = {},
) {
  let line = 0;
  for await (const raw of lines) {
    signal.throwIfAborted();
    line++;
    if (!raw.trim()) continue;
    try {
      const value = JSON.parse(raw),
        text = (flow.inputSchema?.type ?? "text") === "text";
      if (text && typeof value !== "string")
        throw Error("Text workflows need a JSON string per line.");
      const result = await runRecord(
        { ...flow, input: text ? value : JSON.stringify(value) },
        infer,
        signal,
        trace,
      );
      yield { line, ok: true, ...result };
    } catch (e) {
      signal.throwIfAborted();
      yield { line, ok: false, error: e.message };
    }
  }
}
