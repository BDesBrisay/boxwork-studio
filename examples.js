export const quote = {
  version: 1,
  name: "Print run estimate",
  inputSchema: {
    type: "record",
    fields: "job:text, copies:number, price:number",
  },
  input:
    '{\n  "job": "Night market posters",\n  "copies": 120,\n  "price": 2.5\n}',
  cases: [
    {
      name: "Standard poster run",
      input: '{"job":"Night market posters","copies":120,"price":2.5}',
      target: "box1",
      mode: "equals",
      expected: 300,
    },
    {
      name: "Zero copies",
      input: '{"job":"Cancelled order","copies":0,"price":2.5}',
      target: "box1",
      mode: "equals",
      expected: 0,
    },
  ],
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

export const triage = {
  version: 1,
  name: "Customer feedback triage",
  input:
    "I paid for the print export yesterday, but clicking Download opens a blank tab. Could someone send me the file?",
  steps: [
    {
      id: "box1",
      name: "Classify feedback",
      kind: "ai",
      ports: [{ name: "message", type: "text", source: "input" }],
      prompt:
        "Classify this customer message. Choose category from bug, request or praise. Set needs_reply to true for a direct request for help. Write a concise summary.\n{{message}}",
      output: {
        type: "record",
        fields:
          "category:bug|request|praise, needs_reply:boolean, summary:text",
      },
    },
    {
      id: "box2",
      name: "Prepare support note",
      kind: "text",
      ports: [
        { name: "category", source: "box1.category", type: "text" },
        { name: "summary", source: "box1.summary", type: "text" },
      ],
      prompt: "[{{category}}] {{summary}}",
      output: { type: "text" },
    },
    {
      id: "box3",
      name: "Draft a reply",
      kind: "ai",
      when: "box1.needs_reply",
      ports: [
        { name: "message", source: "input", type: "text" },
        { name: "issue", source: "box2", type: "text" },
      ],
      prompt:
        "Draft a short reply acknowledging the issue. Avoid promising a fix or delivery time.\nCustomer: {{message}}\nIssue: {{issue}}",
      output: { type: "text" },
    },
  ],
};
