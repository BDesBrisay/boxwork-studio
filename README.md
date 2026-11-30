# Boxwork

Compose reusable AI workflows from editable prompt and text boxes. A box can reference the original input and the outputs of any earlier box.

[Open Boxwork](https://bdesbrisay.github.io/boxwork-studio/) · [Give feedback](https://bdesbrisay.github.io/vibe-launches/feedback/boxwork/)

The hosted app downloads SmolLM2-135M-Instruct for on-device inference (allow a few minutes on first use). For stronger local inference, install Ollama, run `ollama pull qwen2.5:3b`, then `npm start` and select Local Ollama. Set `OLLAMA_MODEL` to use a different installed model. Run entirely custom sequences, combine multiple prior outputs, skip a box when an input is empty, or run one prompt per line using `{{item}}`. The library supports multiple named workflows. Each run is manual. Definitions and input save in browser storage. Import and export versioned JSON to move between devices.

## Run locally

```sh
npm start
```

Open [localhost:4411](http://127.0.0.1:4411/). Run `node --test` with Node 22 or later for the core tests. GitHub Pages serves the static app from the main branch.
