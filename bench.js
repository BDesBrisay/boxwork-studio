import { format } from "./contracts.js";
import { element } from "./editor.js";
const el = (id) => document.getElementById(id);
export function workbench({
  getFlow,
  getId,
  getInput,
  getSources,
  append,
  infer,
  busy,
  notice,
}) {
  let branch = null,
    owner;
  function save() {
    try {
      localStorage.setItem("boxwork-bench:" + owner, JSON.stringify(branch));
    } catch {
      notice("Could not save the workbench on this device.");
    }
  }
  function render() {
    if (owner !== getId()) {
      owner = getId();
      branch = null;
      el("ask").value = "";
      try {
        const data = JSON.parse(localStorage.getItem("boxwork-bench:" + owner));
        if (data && Array.isArray(data.turns)) branch = data;
      } catch {}
    }
    const options = el("benchSource"),
      prior = options.value;
    options.replaceChildren();
    for (const source of getSources()) options.add(new Option(source, source));
    if (
      branch &&
      !Array.from(options.options).some((o) => o.value === branch.source)
    )
      options.add(new Option(branch.source + " · snapshot", branch.source));
    if (branch) options.value = branch.source;
    else if ([...options.options].some((o) => o.value === prior))
      options.value = prior;
    options.disabled = Boolean(branch);
    el("history").replaceChildren();
    if (branch) {
      const details = element("details");
      details.append(
        element("summary", "Original material · " + branch.source),
        element("pre", branch.initial),
      );
      el("history").append(details);
    }
    for (const turn of branch?.turns ?? []) {
      const article = element("article");
      article.append(element("h3", turn.ask), element("pre", turn.answer));
      el("history").append(article);
    }
    el("keep").disabled = !branch?.turns.length;
    el("clearBench").disabled = !branch;
  }
  function context() {
    if (branch) return branch;
    const source = el("benchSource").value || "input";
    const initial = getInput(source);
    return {
      source,
      type: initial.type,
      initial: format(initial.value),
      turns: [],
    };
  }
  el("suggest").onclick = () =>
    busy(async (signal) => {
      const c = context(),
        latest = c.turns.at(-1)?.answer ?? c.initial,
        goal = el("ask").value.trim();
      const idea = await infer(
        "You are helping a person build a text workflow. Suggest ONE concrete transformation to do next with the material below. Write the instruction in one sentence.\nGoal: " +
          (goal || "Find a useful next step") +
          "\nMaterial:\n" +
          latest,
        signal,
      );
      if (!idea.trim()) throw Error("The model returned an empty suggestion.");
      el("ask").value = idea.trim();
      notice("Suggested step is ready to edit or try.");
    });
  el("tryStep").onclick = () =>
    busy(async (signal) => {
      const ask = el("ask").value.trim();
      if (!ask) throw Error("Describe the step you want to try.");
      const c = context();
      if (c.turns.length >= 40)
        throw Error("A workbench sequence can hold up to 40 steps.");
      const material = c.turns.at(-1)?.answer ?? c.initial;
      const answer = await infer(ask + "\n\nMaterial:\n" + material, signal);
      if (!answer.trim()) throw Error("The model returned an empty answer.");
      c.turns.push({ ask, answer });
      branch = c;
      save();
      el("ask").value = "";
      render();
      notice("Step complete. Continue from this answer or keep the sequence.");
    });
  el("clearBench").onclick = () => {
    branch = null;
    save();
    render();
    notice("Started a fresh workbench.");
  };
  el("keep").onclick = () => {
    try {
      if (!branch?.turns.length) return;
      const flow = getFlow();
      if (flow.steps.length + branch.turns.length > 40)
        throw Error("The sequence would exceed 40 boxes.");
      const next = structuredClone(flow);
      let source = branch.source,
        type = branch.type;
      for (const turn of branch.turns) {
        const id =
          "box" +
          (1 + Math.max(...next.steps.map((s) => Number(s.id.slice(3)))));
        next.steps.push({
          id,
          kind: "ai",
          name: turn.ask.slice(0, 64),
          instruction: turn.ask,
          prompt: "{{material}}",
          ports: [{ name: "material", source, type }],
          output: { type: "text" },
        });
        source = id;
        type = "text";
      }
      append(next);
      branch = null;
      save();
      render();
      notice(
        "Sequence added. Future runs use the inputs wired to these boxes.",
      );
    } catch (e) {
      notice(e.message);
    }
  };
  return { render };
}
