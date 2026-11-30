import { sample, validate, execute } from "./flow.js";
const el = (id) => document.getElementById(id);
const node = (tag, text) =>
  Object.assign(document.createElement(tag), { textContent: text });
let flow = structuredClone(sample),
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
function save() {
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
function openFlow(next) {
  active = crypto.randomUUID();
  flow = next;
  save();
  render();
  el("results").replaceChildren();
  el("status").textContent = "";
}
el("saved").onchange = () => {
  active = el("saved").value;
  flow = library[active];
  save();
  render();
  el("results").replaceChildren();
  el("status").textContent = "";
};
el("newFlow").onclick = () =>
  openFlow({
    version: 1,
    name: "Untitled workflow",
    input: "",
    steps: [
      { id: "box1", name: "First prompt", kind: "ai", prompt: "{{input}}" },
    ],
  });
el("duplicate").onclick = () =>
  openFlow({ ...structuredClone(flow), name: flow.name + " (copy)" });
function render() {
  refreshLibrary();
  el("title").value = flow.name;
  el("input").value = flow.input;
  el("steps").replaceChildren();
  flow.steps.forEach((box, i) => {
    const card = node("section", "");
    card.className = "step";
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
    button("Remove", () => flow.steps.splice(i, 1), flow.steps.length === 1);
    const help = node(
      "small",
      "Available inputs: " +
        ["input", ...flow.steps.slice(0, i).map((s) => s.id)]
          .map((s) => "{{" + s + "}}")
          .join(" · "),
    );
    const options = node("details", "");
    options.append(node("summary", "Repetition and conditions"));
    for (const [field, labelText, empty] of [
      ["each", "Repeat for each nonempty line in", "Run once"],
      ["when", "Only run if this input has text", "Always run"],
    ]) {
      const label = node("label", labelText),
        select = node("select", "");
      select.add(new Option(empty, ""));
      for (const key of ["input", ...flow.steps.slice(0, i).map((s) => s.id)])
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
        "When repeating, use {{item}} for the current line. A skipped box outputs empty text.",
      ),
    );
    card.append(ref, name, prompt, help, options, actions);
    el("steps").append(card);
  });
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
  const id =
    "box" + (1 + Math.max(...flow.steps.map((s) => Number(s.id.slice(3)))));
  flow.steps.push({
    id,
    name: kind === "ai" ? "New prompt" : "New text",
    kind,
    prompt: "{{" + last.id + "}}",
  });
  save();
  render();
}
el("add").onclick = () => add("ai");
el("addText").onclick = () => add("text");
function engineHint() {
  el("engineHint").textContent =
    el("engine").value === "browser"
      ? "The first AI run downloads a 182 MB language model plus its runtime. Prompts run locally."
      : "Launch this repository with npm start and run Ollama locally. The desktop server uses qwen2.5:3b by default.";
}
el("engine").onchange = engineHint;
engineHint();
async function infer(prompt, signal) {
  if (el("engine").value === "ollama") {
    const r = await fetch("./api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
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
    worker.postMessage({ prompt });
  });
}
el("run").onclick = async () => {
  const snapshot = structuredClone(flow);
  controller = new AbortController();
  el("run").disabled = true;
  el("engine").disabled = true;
  el("stop").disabled = false;
  el("results").replaceChildren();
  el("status").textContent = "Running…";
  try {
    await execute(
      snapshot,
      infer,
      (box, value) => {
        const h = node("h3", box.name),
          p = node("pre", value);
        el("results").append(h, p);
      },
      controller.signal,
    );
    el("status").textContent = "Workflow complete.";
  } catch (e) {
    el("status").textContent =
      e.name === "AbortError" ? "Run stopped." : e.message;
  } finally {
    controller = null;
    el("run").disabled = false;
    el("stop").disabled = true;
    el("engine").disabled = false;
  }
};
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
    openFlow(next);
    el("status").textContent = "Workflow imported.";
  } catch (err) {
    el("status").textContent = err.message;
  } finally {
    e.target.value = "";
  }
};
render();
