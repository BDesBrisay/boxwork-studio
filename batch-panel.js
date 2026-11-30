import { batchRecords } from "./batch.js";
const el = (id) => document.getElementById(id);
export function batchPanel({ getFlow, busy, infer, notice }) {
  let results = [];
  function reset() {
    results = [];
    el("batchResult").replaceChildren();
    el("downloadBatch").disabled = true;
  }
  el("loadRows").onchange = async (event) => {
    try {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 2_000_000)
        throw Error("Use a file under 2 MB here or stream it with the CLI.");
      const text = await file.text();
      el("rows").value = text;
      reset();
    } catch (e) {
      notice(e.message);
    } finally {
      event.target.value = "";
    }
  };
  el("rows").oninput = reset;
  el("runBatch").onclick = () =>
    busy(async (signal) => {
      const lines = el("rows").value.split(/\r?\n/),
        count = lines.filter((l) => l.trim()).length;
      if (!count || count > 500)
        throw Error("Enter 1–500 JSON lines, or use the CLI for larger files.");
      const flow = structuredClone(getFlow());
      reset();
      let failed = 0;
      for await (const row of batchRecords(flow, lines, infer, signal)) {
        results.push(row);
        if (!row.ok) failed++;
        el("downloadBatch").disabled = false;
        const details = document.createElement("details"),
          summary = document.createElement("summary"),
          body = document.createElement("pre");
        summary.textContent =
          "Line " +
          row.line +
          " · " +
          (row.ok ? (row.skipped ? "Skipped" : "Completed") : "Failed");
        body.textContent = row.ok
          ? row.skipped
            ? "Skipped"
            : JSON.stringify(row.value, null, 2)
          : row.error;
        details.append(summary, body);
        el("batchResult").append(details);
        notice(
          "Processed " +
            results.length +
            " of " +
            count +
            " · " +
            failed +
            " failed.",
        );
        // Give the browser a chance to paint and process Stop between fast local rows.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    });
  el("downloadBatch").onclick = () => {
    const url = URL.createObjectURL(
      new Blob([results.map((r) => JSON.stringify(r)).join("\n") + "\n"], {
        type: "application/x-ndjson",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "boxwork-results.jsonl";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return { reset };
}
