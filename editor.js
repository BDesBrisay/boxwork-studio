import { types, sources } from "./contracts.js";
export const element = (tag, text = "") =>
  Object.assign(document.createElement(tag), { textContent: text });
export function choose(label, options, value, change) {
  const field = element("label", label),
    s = element("select");
  for (const [key, text] of options) s.add(new Option(text, key));
  if (value && !Array.from(s.options).some((o) => o.value === value))
    s.add(new Option(value + " (unavailable)", value));
  s.value = value;
  s.onchange = () => change(s.value);
  field.append(s);
  return field;
}
function input(label, value, onchange) {
  const field = element("label", label),
    control = element("input");
  control.value = value;
  control.onchange = () => onchange(control.value);
  field.append(control);
  return field;
}
export function schemaEditor(label, schema, commit) {
  const wrap = element("div");
  wrap.className = "schema";
  wrap.append(
    choose(
      label,
      types.map((t) => [t, t === "list" ? "list of text" : t]),
      schema.type,
      (type) =>
        commit(type === "record" ? { type, fields: "title:text" } : { type }),
    ),
  );
  if (schema.type === "record")
    wrap.append(
      input("Required fields · name:type", schema.fields ?? "", (fields) =>
        commit({ type: "record", fields }),
      ),
    );
  return wrap;
}
export function sourceMap(flow, index) {
  try {
    return sources(flow, index);
  } catch {
    return new Map([["input", flow.inputSchema?.type ?? "text"]]);
  }
}
export function editContract(flow, index, update) {
  const box = flow.steps[index],
    map = sourceMap(flow, index),
    numeric = ["add", "multiply"].includes(box.kind);
  const panel = element("details");
  panel.className = "contract";
  panel.open = Boolean(box.ports);
  panel.append(
    element(
      "summary",
      box.ports
        ? "Inputs: " +
            (box.ports.map((p) => p.name + " (" + p.type + ")").join(", ") ||
              "none") +
            " · Output: " +
            (box.output?.type ?? "text")
        : "Define named inputs and output",
    ),
  );
  if (!box.ports) {
    const b = element("button", "Define contract");
    b.onclick = () => {
      const keys = [
        ...new Set(
          Array.from(box.prompt.matchAll(/{{([^{}]+)}}/g), (m) =>
            m[1].trim(),
          ).filter((k) => k !== "item"),
        ),
      ];
      box.ports = keys.map((k) => ({
        name: k.replaceAll(".", "_"),
        source: k,
        type: map.get(k) ?? "text",
      }));
      box.prompt = box.prompt.replace(
        /{{([^{}]+)}}/g,
        (_, k) => "{{" + k.trim().replaceAll(".", "_") + "}}",
      );
      box.output ??= { type: "text" };
      update();
    };
    panel.append(b);
    return panel;
  }
  for (const [i, p] of box.ports.entries()) {
    const row = element("div");
    row.className = "port";
    const name = input("Input name", p.name, (v) => {
      const old = p.name;
      p.name = v;
      box.prompt = box.prompt.replace(/{{([^{}]+)}}/g, (match, k) =>
        k.trim() === old ? "{{" + v + "}}" : match,
      );
      update();
    });
    const type = choose(
      "Expected type",
      types.map((t) => [t, t]),
      p.type,
      (t) => {
        p.type = t;
        update();
      },
    );
    if (numeric) {
      name.querySelector("input").disabled = true;
      type.querySelector("select").disabled = true;
    }
    row.append(
      name,
      type,
      choose(
        "Source",
        [...map].map(([key, t]) => [key, key + " · " + t]),
        p.source,
        (v) => {
          p.source = v;
          update();
        },
      ),
    );
    if (!numeric) {
      const remove = element("button", "Remove input");
      remove.onclick = () => {
        box.ports.splice(i, 1);
        update();
      };
      row.append(remove);
    }
    panel.append(row);
  }
  if (!numeric) {
    const add = element("button", "Add input");
    add.onclick = () => {
      let n = 1;
      while (box.ports.some((p) => p.name === "arg" + n)) n++;
      box.ports.push({
        name: "arg" + n,
        source: "input",
        type: map.get("input"),
      });
      update();
    };
    panel.append(add);
  }
  const output = schemaEditor(
    "Output type",
    box.output ?? { type: "text" },
    (schema) => {
      box.output = schema;
      update();
    },
  );
  if (numeric) output.querySelector("select").disabled = true;
  panel.append(output);
  return panel;
}
