export const types = ["text", "number", "boolean", "list", "record"];
const scalarTypes = types.slice(0, 3);
const identifier = /^[A-Za-z_][A-Za-z0-9_]{0,48}$/;
export function recordFields(schema) {
  const result = new Map();
  if (schema?.type !== "record") return result;
  if (typeof schema.fields !== "string")
    throw Error("Declare record fields as name:type.");
  for (const raw of schema.fields.split(",")) {
    const [name, definition, ...rest] = raw
      .trim()
      .split(":")
      .map((x) => x.trim());
    const choices = definition?.includes("|")
      ? definition.split("|").map((v) => v.trim())
      : undefined;
    if (
      choices &&
      (choices.length > 12 ||
        choices.some((v) => !v || v.length > 60) ||
        new Set(choices).size !== choices.length)
    )
      throw Error("Use 2–12 different nonempty choices.");
    const type = choices ? "text" : definition;
    if (
      !identifier.test(name) ||
      !scalarTypes.includes(type) ||
      rest.length ||
      result.has(name)
    )
      throw Error(
        "Use unique record fields such as quantity:number, title:text.",
      );
    result.set(name, { type, choices });
  }
  return result;
}
export function fields(schema) {
  return new Map(
    [...recordFields(schema)].map(([name, field]) => [name, field.type]),
  );
}
export function checkSchema(schema) {
  if (!schema || !types.includes(schema.type))
    throw Error("Choose a supported data type.");
  fields(schema);
}
export function format(value) {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}
function matches(value, type) {
  if (type === "text") return typeof value === "string";
  if (type === "number") return Number.isFinite(value);
  if (type === "boolean") return typeof value === "boolean";
  if (type === "list")
    return Array.isArray(value) && value.every((v) => typeof v === "string");
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function readValue(raw, schema, label) {
  checkSchema(schema);
  if (schema.type === "text") return raw;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error(
      label +
        " expected " +
        schema.type +
        " as valid JSON. Received " +
        String(raw).slice(0, 120),
    );
  }
  if (!matches(value, schema.type))
    throw Error(
      label +
        " expected " +
        (schema.type === "list" ? "a JSON list of strings" : schema.type) +
        ".",
    );
  if (schema.type === "record") {
    const declared = recordFields(schema);
    for (const [k, { type, choices }] of declared) {
      if (!Object.hasOwn(value, k) || !matches(value[k], type))
        throw Error(label + " needs field " + k + " of type " + type + ".");
      if (choices && !choices.includes(value[k]))
        throw Error(
          label + " needs " + k + " to be one of " + choices.join(", ") + ".",
        );
    }
    for (const k of Object.keys(value))
      if (!declared.has(k))
        throw Error(label + " received undeclared field " + k + ".");
  }
  return value;
}
export function sources(flow, until = flow.steps.length) {
  const schema = flow.inputSchema ?? { type: "text" };
  const map = new Map();
  function insert(id, s) {
    map.set(id, s.type);
    for (const [key, type] of fields(s)) map.set(id + "." + key, type);
  }
  insert("input", schema);
  for (const step of flow.steps.slice(0, until))
    insert(step.id, step.output ?? { type: "text" });
  return map;
}
export function lookup(values, source) {
  const [root, field] = source.split(".");
  const value = values.get(root);
  if (value === undefined)
    throw Error("No value from " + root + ". It may have been skipped.");
  if (!field) return value;
  if (value === null || !Object.hasOwn(value, field))
    throw Error("No value for " + source + ".");
  return value[field];
}
export function validatePorts(box, map) {
  if (!Array.isArray(box.ports) || box.ports.length > 32)
    throw Error("Declare up to 32 named inputs.");
  const names = new Set();
  for (const port of box.ports) {
    if (
      !port ||
      !identifier.test(port.name) ||
      port.name === "item" ||
      names.has(port.name)
    )
      throw Error(
        "Each input needs a unique name. The name item is reserved for repetition.",
      );
    if (!map.has(port.source))
      throw Error(
        "Unavailable input " + port.source + ". Select an earlier output.",
      );
    if (!types.includes(port.type) || map.get(port.source) !== port.type)
      throw Error(
        port.name +
          " expects " +
          port.type +
          " but " +
          port.source +
          " supplies " +
          map.get(port.source) +
          ".",
      );
    names.add(port.name);
  }
  return names;
}
export function schemaHint(schema) {
  if (schema.type === "record")
    return "a JSON object with exactly these required fields: " + schema.fields;
  if (schema.type === "list") return "a JSON array of strings";
  return "a JSON " + schema.type;
}

export function jsonFormat(schema) {
  checkSchema(schema);
  if (schema.type === "text") return undefined;
  if (schema.type === "list")
    return { type: "array", items: { type: "string" } };
  if (schema.type === "record") {
    const keys = recordFields(schema);
    return {
      type: "object",
      properties: Object.fromEntries(
        [...keys].map(([k, { type, choices }]) => [
          k,
          choices
            ? { type: "string", enum: choices }
            : { type: type === "text" ? "string" : type },
        ]),
      ),
      required: [...keys.keys()],
      additionalProperties: false,
    };
  }
  return { type: schema.type };
}
