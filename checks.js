import { nextBox, startRun } from "./flow.js";
import { lookup, sources } from "./contracts.js";

export function checkDefinitions(cases = []) {
  if (!Array.isArray(cases) || cases.length > 100)
    throw Error("Use up to 100 test cases per workflow.");
  for (const item of cases) {
    if (
      !item ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      typeof item.input !== "string" ||
      typeof item.target !== "string" ||
      !/^box[1-9]\d*(\.[A-Za-z_][A-Za-z0-9_]*)?$/.test(item.target)
    )
      throw Error("Each case needs a name, input and target block.");
    if (!["equals", "contains", "produced", "skipped"].includes(item.mode))
      throw Error("Unknown case assertion.");
    if (item.mode === "equals" && !Object.hasOwn(item, "expected"))
      throw Error("Provide the expected result.");
    if (
      item.mode === "contains" &&
      (typeof item.expected !== "string" || !item.expected.length)
    )
      throw Error("Provide the text to look for.");
  }
}
function equal(a, b) {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
  );
}
export async function runCase(flow, item, infer, signal) {
  try {
    checkDefinitions([item]);
    const run = startRun({ ...flow, input: item.input });
    const [id] = item.target.split(".");
    if (!run.flow.steps.some((box) => box.id === id))
      throw Error("Target block " + id + " is missing.");
    if (!sources(flow).has(item.target))
      throw Error("Unknown output field " + item.target + ".");
    let step;
    do {
      step = await nextBox(run, infer, signal);
    } while (step.box.id !== id);
    // A skipped text block still supplies an empty string to old workflows.
    const value = step.skipped ? undefined : lookup(run.values, item.target);
    let passed;
    switch (item.mode) {
      case "equals":
        passed = equal(value, item.expected);
        break;
      case "contains":
        passed = typeof value === "string" && value.includes(item.expected);
        break;
      case "produced":
        passed = !step.skipped;
        break;
      case "skipped":
        passed = step.skipped;
        break;
    }
    return {
      name: item.name,
      target: item.target,
      passed,
      mode: item.mode,
      expected: item.expected,
      skipped: step.skipped,
      actual: value,
    };
  } catch (error) {
    signal.throwIfAborted();
    return {
      name: item.name,
      target: item.target,
      passed: false,
      error: error.message,
    };
  }
}
