import { validate } from "./flow.js";

function dependencies(box) {
  const refs = box.ports
    ? box.ports.map((p) => p.source)
    : Array.from(box.prompt.matchAll(/{{([^{}]+)}}/g), (m) =>
        m[1].trim(),
      ).filter((k) => k !== "item");
  return [
    ...new Set(
      [...refs, box.each, box.when].filter(Boolean).map((r) => r.split(".")[0]),
    ),
  ];
}
export function drawMap(container, flow, session, onOpen) {
  const nodes = [
    {
      id: "input",
      name: "Starting material",
      type: flow.inputSchema?.type ?? "text",
      deps: [],
      layer: 0,
    },
  ];
  const known = new Map([["input", 0]]);
  for (const box of flow.steps) {
    const deps = dependencies(box);
    const layer = 1 + Math.max(0, ...deps.map((id) => known.get(id) ?? 0));
    known.set(box.id, layer);
    nodes.push({
      id: box.id,
      name: box.name || box.id,
      type: box.output?.type ?? "text",
      layer,
      deps,
    });
  }
  const layers = new Map(nodes.map((n) => [n.id, n.layer]));
  const longSources = [
    ...new Set(
      nodes.flatMap((n) => n.deps.filter((d) => n.layer - layers.get(d) > 1)),
    ),
  ];
  const topMargin = longSources.length
    ? 28 + 8 * Math.min(6, longSources.length)
    : 16;
  const rowCount = new Map(),
    positions = new Map();
  for (const n of nodes) {
    const row = rowCount.get(n.layer) ?? 0;
    rowCount.set(n.layer, row + 1);
    positions.set(n.id, { x: 20 + n.layer * 248, y: topMargin + row * 84 });
  }
  const board = document.createElement("div");
  board.className = "wiring-board";
  const width = 232 + 248 * Math.max(...rowCount.keys()),
    height = topMargin + 84 * Math.max(...rowCount.values());
  board.style.width = width + "px";
  board.style.height = height + "px";
  const ns = "http://www.w3.org/2000/svg",
    wires = document.createElementNS(ns, "svg");
  wires.setAttribute("width", width);
  wires.setAttribute("height", height);
  wires.setAttribute("aria-hidden", "true");
  board.append(wires);
  for (const n of nodes) {
    const pos = positions.get(n.id);
    for (const parent of n.deps) {
      const start = positions.get(parent);
      if (!start || start.x >= pos.x) continue;
      const x = start.x + 190,
        y = start.y + 30,
        endY = pos.y + 30,
        middle = (x + pos.x) / 2;
      const path = document.createElementNS(ns, "path");
      const bypass = n.layer - layers.get(parent) > 1;
      const lane = 10 + 8 * (longSources.indexOf(parent) % 6);
      path.setAttribute(
        "d",
        bypass
          ? `M ${x} ${y} H ${x + 12} V ${lane} H ${pos.x - 12} V ${endY} H ${pos.x}`
          : "M " +
              x +
              " " +
              y +
              " C " +
              middle +
              " " +
              y +
              " " +
              middle +
              " " +
              endY +
              " " +
              pos.x +
              " " +
              endY,
      );
      wires.append(path);
    }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "map-node";
    const visited = session?.values.has(n.id);
    b.dataset.visited = String(Boolean(visited));
    b.dataset.target = n.id;
    b.style.left = pos.x + "px";
    b.style.top = pos.y + "px";
    const name = document.createElement("strong"),
      type = document.createElement("small");
    name.textContent = n.name;
    type.textContent =
      n.type +
      (session?.skipped.has(n.id)
        ? " · skipped"
        : visited
          ? " · evaluated"
          : "");
    b.append(name, type);
    b.title = n.name + (n.deps.length ? " · reads " + n.deps.join(", ") : "");
    b.onclick = () => onOpen(n.id);
    board.append(b);
  }
  // Preserve the user's horizontal position as a run advances.
  const left = container.scrollLeft,
    top = container.scrollTop;
  container.replaceChildren(board);
  container.scrollLeft = left;
  container.scrollTop = top;
  try {
    validate(flow);
    return "Wiring valid";
  } catch (e) {
    return e.message;
  }
}
