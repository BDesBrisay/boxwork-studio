import { validate, startRun, nextBox, nextBoxNumber } from "./flow.js";
import { quote, triage } from "./examples.js";
import { format, lookup, readValue } from "./contracts.js";
import { schemaEditor, editContract, sourceMap } from "./editor.js";
import { workbench } from "./bench.js";
import { batchPanel } from "./batch-panel.js";
import { casePanel } from "./case-panel.js";
import { drawMap } from "./map.js";
import { checkDefinitions } from "./checks.js";
const el = (id) => document.getElementById(id);
const node = (tag, text) =>
  Object.assign(document.createElement(tag), { textContent: text });
let flow = structuredClone(quote),
  worker,
  controller;
try {
  const saved = JSON.parse(localStorage.getItem("boxwork-v1"));
  validate(saved);
  flow = saved;
} catch {}
let active = "first",
  library = { first: flow };
try {
  const saved = JSON.parse(localStorage.getItem("boxwork-library-v1"));
  if (saved && Object.hasOwn(saved.flows, saved.active)) {
    for (const value of Object.values(saved.flows))
      validate(value, { draft: true });
    library = saved.flows;
    active = saved.active;
    flow = library[active];
  }
} catch {}
function refreshLibrary() {
  const select = el("saved");
  select.replaceChildren();
  for (const [id, item] of Object.entries(library)) {
    select.add(new Option(item.name || "Untitled workflow", id));
  }
  select.value = active;
}
let session = null;
function invalidate() {
  session = null;
  el("results").replaceChildren();
  el("status").textContent = "";
}
function persist() {
  try {
    library[active] = flow;
    localStorage.setItem(
      "boxwork-library-v1",
      JSON.stringify({ active, flows: library }),
    );
    refreshLibrary();
  } catch {
    el("status").textContent =
      "Browser storage is full. Export your workflow to keep it.";
  }
}
function mapView() {
  el("mapTitle").textContent = flow.name || "Untitled workflow";
  const status = drawMap(el("wireMap"), flow, session, (id) => {
    const target =
      id === "input"
        ? el("input")
        : el("steps").querySelector('[data-node="' + id + '"]');
    if (!target) return;
    if (id !== "input") target.querySelector(".contract").open = true;
    target.scrollIntoView({ block: "center" });
    (target.querySelector("input") ?? target).focus({ preventScroll: true });
  });
  el("wiringStatus").textContent = status;
  el("wiringStatus").dataset.valid = String(status === "Wiring valid");
}
function save() {
  invalidate();
  batch.reset();
  persist();
  mapView();
  cases.reset();
  bench.render();
}
function openFlow(next) {
  el("rows").value = "";
  active = crypto.randomUUID();
  flow = next;
  save();
  render();
  el("results").replaceChildren();
  el("status").textContent = "";
}
el("saved").onchange = () => {
  el("rows").value = "";
  active = el("saved").value;
  flow = library[active];
  save();
  render();
  el("results").replaceChildren();
  el("status").textContent = "";
};
el("triageExample").onclick = () => openFlow(structuredClone(triage));
el("example").onclick = () => openFlow(structuredClone(quote));
el("newFlow").onclick = () =>
  openFlow({
    version: 1,
    name: "Untitled workflow",
    input: "",
    steps: [
      {
        id: "box1",
        name: "First prompt",
        kind: "ai",
        ports: [{ name: "source", source: "input", type: "text" }],
        output: { type: "text" },
        prompt: "{{source}}",
      },
    ],
  });
el("duplicate").onclick = () =>
  openFlow({ ...structuredClone(flow), name: flow.name + " (copy)" });
function changed() {
  save();
  render();
}
function render() {
  refreshLibrary();
  el("title").value = flow.name;
  el("input").value = flow.input;
  el("inputContract").replaceChildren(
    schemaEditor(
      "Starting material type",
      flow.inputSchema ?? { type: "text" },
      (v) => {
        flow.inputSchema = v;
        changed();
      },
    ),
  );
  const expanded = new Set(
    [...el("steps").querySelectorAll(".contract[open]")].map(
      (p) => p.dataset.box,
    ),
  );
  el("steps").replaceChildren();
  flow.steps.forEach((box, i) => {
    const card = node("section", "");
    card.className = "step";
    card.dataset.node = box.id;
    const ref = node("small", box.kind.toUpperCase() + " · {{" + box.id + "}}");
    ref.className = "badge";
    const name = node("input", "");
    name.value = box.name;
    name.setAttribute("aria-label", "Box name");
    name.oninput = () => {
      box.name = name.value;
      save();
    };
    const prompt = node("textarea", "");
    prompt.rows = 3;
    prompt.value = box.prompt;
    prompt.setAttribute(
      "aria-label",
      box.kind === "ai" ? "Prompt" : "Text template",
    );
    prompt.oninput = () => {
      box.prompt = prompt.value;
      save();
    };
    const actions = node("div", "");
    actions.className = "actions";
    function button(label, action, disabled = false) {
      const b = node("button", label);
      b.disabled = disabled;
      b.onclick = () => {
        action();
        save();
        render();
      };
      actions.append(b);
    }
    button(
      "Move up",
      () => flow.steps.splice(i - 1, 0, flow.steps.splice(i, 1)[0]),
      i === 0,
    );
    button(
      "Move down",
      () => flow.steps.splice(i + 1, 0, flow.steps.splice(i, 1)[0]),
      i === flow.steps.length - 1,
    );
    button(
      "Remove",
      () => {
        flow.nextId = nextBoxNumber(flow);
        flow.steps.splice(i, 1);
      },
      flow.steps.length === 1,
    );
    const help = node(
      "small",
      "Available inputs: " +
        (box.ports
          ? box.ports.map((p) => p.name)
          : [...sourceMap(flow, i).keys()]
        )
          .map((s) => "{{" + s + "}}")
          .join(" · "),
    );
    const options = node("details", "");
    options.append(node("summary", "Repetition and conditions"));
    for (const [field, labelText, empty] of [
      ["each", "Repeat over lines or list items in", "Run once"],
      ["when", "Run when this input is true or has content", "Always run"],
    ]) {
      const label = node("label", labelText),
        select = node("select", "");
      select.add(new Option(empty, ""));
      for (const key of sourceMap(flow, i).keys())
        select.add(new Option(key, key));
      if (
        box[field] &&
        !Array.from(select.options).some((o) => o.value === box[field])
      )
        select.add(new Option(box[field] + " (unavailable)", box[field]));
      select.value = box[field] || "";
      select.onchange = () => {
        box[field] = select.value;
        save();
      };
      label.append(select);
      options.append(label);
    }
    options.append(
      node(
        "small",
        "Use {{item}} for the current line or list item. Skipped text outputs are empty. Other skipped outputs have no value.",
      ),
    );
    card.append(ref, name);
    if (box.instruction !== undefined) {
      const instruction = node("label", "Agent instruction"),
        field = node("textarea", "");
      field.value = box.instruction;
      field.oninput = () => {
        box.instruction = field.value;
        save();
      };
      instruction.append(field);
      card.append(instruction);
    }
    if (!["multiply", "add"].includes(box.kind)) card.append(prompt, help);
    const contract = editContract(flow, i, changed);
    contract.dataset.box = box.id;
    contract.open = expanded.has(box.id);
    card.append(contract, options, actions);
    el("steps").append(card);
  });
  bench.render();
  cases.render();
  mapView();
}
for (const [id, key] of [
  ["title", "name"],
  ["input", "input"],
])
  el(id).oninput = () => {
    flow[key] = el(id).value;
    save();
  };
function add(kind) {
  if (flow.steps.length >= 40) {
    el("status").textContent = "This workflow already has 40 boxes.";
    return;
  }
  const last = flow.steps.at(-1);
  const id = "box" + nextBoxNumber(flow);
  const type = last.output?.type ?? "text",
    arithmetic = ["add", "multiply"].includes(kind);
  const numbers = [...sourceMap(flow, flow.steps.length)]
    .filter(([, t]) => t === "number")
    .map(([k]) => k);
  flow.steps.push({
    id,
    name: arithmetic
      ? kind === "add"
        ? "Add values"
        : "Multiply values"
      : kind === "ai"
        ? "New prompt"
        : "New text",
    kind,
    ports: arithmetic
      ? ["a", "b"].map((name, i) => ({
          name,
          source: numbers[i] ?? numbers[0] ?? "input",
          type: "number",
        }))
      : [{ name: "source", source: last.id, type }],
    output: { type: arithmetic ? "number" : "text" },
    prompt: arithmetic ? "" : "{{source}}",
  });
  save();
  render();
}
el("add").onclick = () => add("ai");
el("addText").onclick = () => add("text");
el("addMath").onchange = () => {
  const kind = el("addMath").value;
  if (kind) add(kind);
  el("addMath").value = "";
};
function engineHint() {
  el("engineHint").textContent =
    el("engine").value === "browser"
      ? "The first AI run downloads a 182 MB language model plus its runtime. Prompts run locally."
      : "Launch this repository with npm start and run Ollama locally. The desktop server uses qwen2.5:3b by default.";
}
el("engine").onchange = engineHint;
engineHint();
async function infer(
  prompt,
  signal,
  output = { type: "text" },
  instruction = prompt,
) {
  if (el("engine").value === "ollama") {
    const r = await fetch("./api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, output }),
      signal,
    });
    if (!r.headers.get("content-type")?.includes("application/json"))
      throw Error(
        "Ollama requires the local Boxwork server. Use the browser model on the hosted site.",
      );
    const data = await r.json();
    if (!r.ok) throw Error(data.error);
    return data.text;
  }
  worker ??= new Worker("./model-worker.js", { type: "module" });
  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", abort);
    const abort = () => {
      worker?.terminate();
      worker = null;
      cleanup();
      reject(new DOMException("Stopped", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = (e) => {
      worker?.terminate();
      worker = null;
      cleanup();
      reject(Error(e.message || "Model worker failed to load."));
    };
    worker.onmessage = ({ data }) => {
      if (data.status) {
        el("status").textContent = data.status;
        return;
      }
      cleanup();
      data.error ? reject(Error(data.error)) : resolve(data.text);
    };
    worker.postMessage({
      prompt:
        output.type === "record" || output.type === "boolean"
          ? instruction
          : prompt,
      output,
    });
  });
}
const notice = (message) => (el("status").textContent = message);
async function busy(task) {
  if (controller) return;
  controller = new AbortController();
  const signal = controller.signal;
  el("editorPanel").inert = true;
  el("testPanel").inert = true;
  el("wireMap").inert = true;
  el("batchPanel").inert = true;
  el("run").disabled = true;
  el("stepRun").disabled = true;
  el("engine").disabled = true;
  el("benchControls").inert = true;
  el("transfer").inert = true;
  el("stop").disabled = false;
  notice("Working…");
  try {
    await task(signal);
  } catch (e) {
    notice(e.name === "AbortError" ? "Stopped." : e.message);
  } finally {
    controller = null;
    el("editorPanel").inert = false;
    el("testPanel").inert = false;
    el("wireMap").inert = false;
    el("batchPanel").inert = false;
    el("run").disabled = false;
    el("stepRun").disabled = false;
    el("engine").disabled = false;
    el("benchControls").inert = false;
    el("transfer").inert = false;
    el("stop").disabled = true;
    bench.render();
    cases.render();
    mapView();
  }
}
function runSteps(all) {
  return busy(async (signal) => {
    if (all || !session || session.index === session.flow.steps.length) {
      el("results").replaceChildren();
      session = null;
      session = startRun(flow);
    }
    do {
      const { box, value, skipped } = await nextBox(session, infer, signal);
      mapView();
      el("results").append(
        node("h3", box.name),
        node("pre", skipped ? "Skipped" : format(value)),
      );
    } while (all && session.index < session.flow.steps.length);
    notice(
      session.index === session.flow.steps.length
        ? "Workflow complete."
        : "Completed " +
            session.index +
            " of " +
            session.flow.steps.length +
            ". Next: " +
            session.flow.steps[session.index].name,
    );
  });
}
el("run").onclick = () => runSteps(true);
el("stepRun").onclick = () => runSteps(false);
for (const button of document.querySelectorAll("[data-tool]")) {
  button.onclick = () => {
    for (const tab of document.querySelectorAll("[data-tool]")) {
      const selected = tab === button;
      el(tab.dataset.tool).hidden = !selected;
      tab.setAttribute("aria-pressed", String(selected));
    }
  };
}
const batch = batchPanel({ getFlow: () => flow, busy, infer, notice });
const cases = casePanel({
  getFlow: () => flow,
  getRun: () => session,
  saveCases: persist,
  busy,
  infer,
  notice,
});
const bench = workbench({
  getId: () => active,
  getFlow: () => flow,
  getSources: () =>
    [...sourceMap(flow, session?.index ?? 0).keys()].filter(
      (k) => !session || session.values.get(k.split(".")[0]) !== undefined,
    ),
  getInput: (source) => {
    const values =
      session?.values ??
      new Map([
        [
          "input",
          readValue(
            flow.input,
            flow.inputSchema ?? { type: "text" },
            "Starting material",
          ),
        ],
      ]);
    return {
      type: sourceMap(flow, session?.index ?? 0).get(source),
      value: lookup(values, source),
    };
  },
  append: (next) => {
    validate(next);
    flow = next;
    changed();
  },
  infer,
  busy,
  notice,
});
el("stop").onclick = () => controller?.abort();
el("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(flow, null, 2)], { type: "application/json" }),
  );
  a.download = "boxwork-flow.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
el("import").onchange = async (e) => {
  try {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 1e6) throw Error("Choose a workflow smaller than 1 MB.");
    const next = JSON.parse(await file.text());
    validate(next);
    checkDefinitions(next.cases);
    openFlow(next);
    el("status").textContent = "Workflow imported.";
  } catch (err) {
    el("status").textContent = err.message;
  } finally {
    e.target.value = "";
  }
};
render();
