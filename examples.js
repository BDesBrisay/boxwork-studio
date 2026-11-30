export const quote = {
  version: 1,
  name: "Print run estimate",
  inputSchema: {
    type: "record",
    fields: "job:text, copies:number, price:number",
  },
  input:
    '{\n  "job": "Night market posters",\n  "copies": 120,\n  "price": 2.5\n}',
  steps: [
    {
      id: "box1",
      name: "Calculate print cost",
      kind: "multiply",
      prompt: "",
      ports: [
        { name: "a", source: "input.copies", type: "number" },
        { name: "b", source: "input.price", type: "number" },
      ],
      output: { type: "number" },
    },
    {
      id: "box2",
      name: "Write the estimate",
      kind: "text",
      ports: [
        { name: "job", source: "input.job", type: "text" },
        { name: "total", source: "box1", type: "number" },
      ],
      prompt: "{{job}}\nPrint estimate: USD {{total}}",
      output: { type: "text" },
    },
  ],
};
