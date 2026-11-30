# Boxwork

Build reusable workflows from typed blocks, or try an idea one instruction at a time. [Open Boxwork](https://bdesbrisay.github.io/boxwork-studio/) · [Give feedback](https://bdesbrisay.github.io/vibe-launches/feedback/boxwork/)

## Try the print estimate

Run the first box to multiply 120 copies by 2.50. Its output is the number 300. Run the next box to turn that number and the job name into a client note. The example is also available under **My workflows**.

Expand a block's contract to inspect its named inputs, sources, and output. Sources can be the starting material, a prior block, or a required field on a record. Types are text, finite number, boolean, list of text, or record with explicitly declared text, number, and boolean fields. Record fields use `job:text, copies:number`. The runner checks connections before calling a model and checks each output before passing it downstream. Only valid completed blocks advance the cursor. Edits reset the cursor. Earlier version 1 text workflows can still run and import. **Define contract** adds named inputs to an existing block.

Addition and multiplication use Makehouse's two-decimal calculation convention. Templates and prompts can repeat over lines or list entries with `{{item}}`. A false boolean, empty text, empty list or missing value skips a conditioned block. Numeric zero is a valid value. A skipped text block yields empty text. Other skipped outputs are absent.

## Use the agent workbench

Choose starting material or an output from the run desk. Write a request or ask the model to suggest the next step. **Try step** uses the selected value. Follow-ups use the previous answer. **Keep sequence as boxes** converts the instructions into linked AI blocks that can run again on new inputs. The local workbench stores the original material and answers for that workflow. Export JSON includes the workflow definition and its starting material.

## Run locally

Use Node 22 or later.

```sh
npm start
npm test
```

Open [localhost:4411](http://127.0.0.1:4411/). For local Ollama, install the model with `ollama pull qwen2.5:3b`, then choose **Local Ollama** in the run desk. Set `OLLAMA_MODEL` to use a different installed model. The local server sends the block's JSON schema to Ollama for structured generation. The GitHub Pages app uses a browser worker with SmolLM2-135M-Instruct, a 182 MB first-use model download plus its runtime. Both engines validate returned values using the same contracts. An invalid result reports the block and field and can be retried.
