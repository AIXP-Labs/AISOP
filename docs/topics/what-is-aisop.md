# What is AISOP?

**AISOP** stands for **AI Standard Operating Protocol**. It is an open protocol for defining structured AI programs. Portable, human-readable definitions describe workflows that span steps, tools, and decisions.

---

## Why AISOP Exists

Modern AI agents face three recurring problems:

1. **Drift** — A free-form prompt produces different behavior across runs, models, or sessions
2. **Opacity** — When an agent loop fails, there is no structural record of what was supposed to happen
3. **Non-portability** — Logic written for one runtime (Cursor, Claude Code, AutoGen, etc.) cannot be lifted to another

AISOP addresses all three by giving AI programs a **structural definition** with explicit control-flow semantics; conformant runtimes must implement those semantics, but model outputs and external side effects are not guaranteed identical.

---

## The Core Idea

An AISOP program is a single `.aisop.json` file containing:

- A **flow graph** (Mermaid or JSON Flow) — the program's control structure
- **Function definitions** — what each node does, step by step
- **`sys.*` system calls** — protocol-reserved primitives for I/O, assertions, code execution, state management
- **Sub-graph composition** — functionally named peer graphs, complete `aisop.<name>` node labels, bare JSON delegate_to, or whole RUN steps (§4.4)

```mermaid
graph TD
    Start[Receive input] --> Validate{Valid?}
    Validate -->|Yes| Process[Process data]
    Validate -->|No| EndError((Error))
    Process --> Confirm[sys.io.confirm before save]
    Confirm --> Save[Persist result]
    Save --> EndOk((Done))
```

The graph above is a topology fragment, not a complete program. It needs both messages and function definitions; a display label is not a sys.io.confirm step. Reference inspection does not execute business operations or guarantee deterministic side effects.

---

## What AISOP Is

- A **format protocol** — defines syntax and execution semantics for `.aisop.json`
- A **dual-representation standard** — Mermaid (human-friendly) and JSON Flow (machine-direct), with shared control-flow semantics
- A **`sys.*` family** — 24 protocol-reserved system calls across 8 namespaces (I/O, run, assert, llm, code, state, event, security)
- An **execution contract** — an active `sys.io.confirm` wait blocks normal continuation at every trust level. The protected operation needs explicit human approval. Waiting failures follow specification §6.2.

---

## What AISOP Is Not

- **Execution** — A conformant executor runs the program. [SoulBot](https://github.com/AIXP-Labs/SoulBot) is an example of a hosting and orchestration framework.
- **Not an application-governance framework** — Consuming protocols such as [AIAP](https://github.com/AIXP-Labs/AIAP) define their own quality, trust and compliance rules without overriding AISOP
- **Not a sandbox** — Tool resolution and permission enforcement happen at the runtime layer
- **Not a prompt template language** — AISOP defines program structure; prompt content is the program author's responsibility

---

## Comparison with Other Approaches

| Approach | What it provides | What AISOP adds |
|----------|-----------------|----------------|
| Free-form prompts | Maximum flexibility | Explicit control-flow structure; no guarantee of identical model outputs or side effects |
| LangGraph / AutoGen | Python-native agent loops | Portable, language-neutral format |
| MCP | Tool invocation protocol | Program-level structure (MCP doesn't define multi-step flow) |
| BPMN 2.0 | Business process modeling | AI-agent-specific primitives (`sys.*`), simpler syntax |
| Anthropic Agent Skills | Markdown-based skill format | Multi-step control flow, branching, error edges |

AISOP is **complementary** to most of these — for example, an AISOP program can call MCP tools and run inside a LangGraph wrapper.

---

## Quick Tour

### Minimal AISOP file

```json
[
  {
    "role": "system",
    "content": {
      "protocol": "AISOP V1.0.0",
      "axiom_0": "Human_Sovereignty_and_Wellbeing",
      "id": "hello",
      "name": "Hello",
      "version": "1.0.0",
      "flow_format": "mermaid"
    }
  },
  {
    "role": "user",
    "content": {
      "instruction": "RUN aisop.main",
      "aisop": {
        "main": "graph TD\n    Start[Greet user] --> EndOk((Done))"
      },
      "functions": {
        "Start": {
          "step1": "sys.io.print('Hello, AISOP!')"
        },
        "EndOk": {
          "step1": "Finish the greeting"
        }
      }
    }
  }
]
```

### What a runtime does with this

1. Parse the Mermaid graph (or accept JSON Flow equivalent)
2. Walk nodes from `Start` through to `EndOk`
3. For each node, classify each step as `sys.*` call, `RUN aisop.*` sub-task, or natural language
4. Dispatch `sys.*` to the runtime's primitive handler
5. Finish the task after executing the terminal node's steps.

The [Python](https://github.com/AIXP-Labs/AISOP/tree/main/reference/python) and [JavaScript](https://github.com/AIXP-Labs/AISOP/tree/main/reference/javascript) references load, check, analyze and build prompts; they do not walk or execute the business flow described above. See specification §4.4 and example_subgraphs.aisop.json for composition; real return, error propagation and human gates require a conformant implementation.

---

## Where to Go Next

| You want to... | Read |
|---------------|------|
| Understand the dual-format equivalence | [Mermaid vs JSON Flow](comparison-mermaid-vs-jsonflow.md) |
| Compare representations and decide what to measure | [Representation Trade-offs](performance-mermaid-vs-jsonflow.md) |
| Read the full normative spec | [`specification/aisop-spec.md`](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md) |
| Inspect a program with the reference tools | [`reference/python/`](https://github.com/AIXP-Labs/AISOP/tree/main/reference/python) or [`reference/javascript/`](https://github.com/AIXP-Labs/AISOP/tree/main/reference/javascript) |
| Understand AISOP's role in the AIXP family | [`GOVERNANCE.md`](https://github.com/AIXP-Labs/AISOP/blob/main/GOVERNANCE.md) |

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev
