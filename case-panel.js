import { format, lookup } from "./contracts.js";
import { sourceMap, element } from "./editor.js";
import { runCase, checkDefinitions } from "./checks.js";
const el = (id) => document.getElementById(id);
export function casePanel({ getFlow, getRun, saveCases, busy, infer, notice }) {
  let reports = [];
  function targets() {
    const select = el("caseTarget"),
      previous = select.value,
      s = getRun();
    select.replaceChildren();
    if (s)
      for (const key of sourceMap(s.flow, s.index).keys()) {
        if (key.split(".")[0] !== "input") select.add(new Option(key, key));
      }
    if ([...select.options].some((o) => o.value === previous))
      select.value = previous;
    else if (s?.index) select.value = s.flow.steps[s.index - 1].id;
    el("saveCase").disabled = !select.value;
  }
  function render() {
    targets();
    const flow = getFlow(),
      list = el("caseList");
    list.replaceChildren();
    for (const [i, item] of (flow.cases ?? []).entries()) {
      const card = element("article");
      card.className = "test-item";
      const row = element("div");
      row.className = "test-row";
      row.append(element("strong", item.name));
      const report = reports[i];
      if (report) {
        const status = element("span", report.passed ? "Passed" : "Failed");
        status.className = report.passed ? "pass" : "fail";
        row.append(status);
      }
      const remove = element("button", "Remove");
      remove.onclick = () => {
        flow.cases.splice(i, 1);
        reports = [];
        saveCases();
        render();
      };
      row.append(remove);
      const details = element("details");
      details.append(
        element("summary", item.target + " · " + item.mode),
        element("h4", "Case input"),
        element("pre", item.input),
      );
      if (Object.hasOwn(item, "expected"))
        details.append(
          element("h4", "Expected"),
          element("pre", format(item.expected)),
        );
      if (report) {
        details.append(
          element("h4", report.error ? "Error" : "Actual"),
          element(
            "pre",
            report.error ??
              (report.skipped ? "Skipped" : format(report.actual)),
          ),
        );
        if (!report.passed) details.open = true;
      }
      card.append(row, details);
      list.append(card);
    }
    el("testAll").disabled = !flow.cases?.length;
    el("caseSubstring").hidden = el("caseMode").value !== "contains";
  }
  el("caseMode").onchange = render;
  el("saveCase").onclick = () => {
    try {
      const flow = getFlow(),
        run = getRun(),
        target = el("caseTarget").value,
        mode = el("caseMode").value;
      if (!run || !target) throw Error("Run a box first to capture a case.");
      const skipped = run.skipped.has(target.split(".")[0]);
      if (mode !== "skipped" && skipped)
        throw Error("Choose the skipped assertion for this output.");
      if (mode === "skipped" && !skipped)
        throw Error("This box produced a value.");
      const item = {
        name:
          el("caseName").value.trim() ||
          "Example " + ((flow.cases?.length ?? 0) + 1),
        target,
        input: run.flow.input,
        mode,
      };
      if (mode === "equals") item.expected = lookup(run.values, target);
      if (mode === "contains") {
        const value = lookup(run.values, target);
        item.expected = el("containsText").value;
        if (
          typeof value !== "string" ||
          !item.expected ||
          !value.includes(item.expected)
        )
          throw Error("Enter a phrase present in this text output.");
      }
      const cases = [...(flow.cases ?? []), item];
      checkDefinitions(cases);
      flow.cases = cases;
      reports = [];
      saveCases();
      el("caseName").value = "";
      render();
      notice("Saved case: " + item.name);
    } catch (e) {
      notice(e.message);
    }
  };
  el("testAll").onclick = () =>
    busy(async (signal) => {
      const flow = structuredClone(getFlow());
      reports = [];
      render();
      for (const item of flow.cases) {
        notice("Testing " + item.name + "…");
        reports.push(await runCase(flow, item, infer, signal));
        render();
      }
      notice(
        reports.filter((r) => r.passed).length +
          " of " +
          reports.length +
          " cases passed.",
      );
    });
  return {
    render,
    reset() {
      reports = [];
      render();
    },
  };
}
