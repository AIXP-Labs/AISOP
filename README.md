# AISOP — AI Standard Operating Protocol

[中文版 README](README_CN.md)

[![Apache 2.0 License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

**AISOP V1.0.0 is an open protocol for defining AI programs in portable `.aisop.json` files.** A Mermaid or JSON Flow graph defines the execution path, and node functions define what each step does.

[Quick start](#quick-start) · [Complete example](#program-example) · [Flow formats](#graph-formats) · [Project resources](#repository-layout)

[English specification](specification/aisop-spec.md) · [Chinese specification](specification/aisop-spec_CN.md) · [Compatibility and migration](reference/compatibility.md) · [Revision history](CHANGELOG.md)

<a id="quick-start"></a>

## Getting Started

From the repository root, use Python 3.10+ or the verified Node.js 24 environment. The source commands below need no pip or npm installation.

### Inspect the Supplied Program

```bash
python reference/python/run.py reference/python/example.aisop.json
node reference/javascript/run.js reference/javascript/example.aisop.json
```

Expect `Protocol: AISOP V1.0.0`, `ID: greeting_assistant`, `Task: main` and `Functions (5):`. The CLI checks the definition and prints metadata, graphs and functions. Running the program, including branch selection and human confirmation, requires a conformant host with the capabilities the program uses.

### Preview the Host Input

```bash
python reference/python/run.py reference/python/example.aisop.json --prompt "hello"
node reference/javascript/run.js reference/javascript/example.aisop.json --prompt "hello"
```

The output is a two-message JSON array. The `user` message contains `"user_input": "hello"`, and the `system` message retains the example's literal `{system_prompt}`. Use synthetic input and [review and redact the output](SECURITY.md#minimize-sensitive-data) before sharing it.

### Read Static Diagnostics

The CLI overview uses component mode and can succeed when a missing local subgraph produces a warning. To see diagnostics and treat an unresolved local subgraph as an error, use the standalone API in the [Python guide](reference/python/README.md#subgraph-check-api) or [JavaScript guide](reference/javascript/README.md#subgraph-check-api). Pass the optional `--strict-sys-calls` flag as the first argument after `run.py` or `run.js` to add [SYS syntax checks](reference/compatibility.md#optional-strict-sys-call-checks). The CLI still checks subgraphs in component mode.

### Run Reference Tests

```bash
python reference/python/test_all.py
node reference/javascript/test_all.js
```

## File Format

An `.aisop.json` file contains exactly two messages in order, `system` followed by `user`.

| Location | Contents |
|----------|----------|
| [`system.content`](specification/aisop-spec.md#2-system--program-metadata) | Protocol and program metadata, including the required `flow_format` |
| [`user.content.instruction`](specification/aisop-spec.md#3-user--instruction--flow) | `RUN aisop.main`, after validation ignores only leading and trailing characters in the fixed whitespace set W |
| [`user.content.aisop`](specification/aisop-spec.md#4-aisop--flow-graph) | The `main` graph and any named subgraphs |
| [`user.content.functions`](specification/aisop-spec.md#5-functions--function-definitions) | Steps and optional configuration for each named function |

<a id="program-example"></a>

## Quick Example

This complete program routes requests to a usage explanation or a chat reply, without external tool calls. Save the example as `readme-greeter.aisop.json` in the source root, then inspect it with either reference CLI.

```json
[
  {
    "role": "system",
    "content": {
      "protocol": "AISOP V1.0.0",
      "axiom_0": "Human_Sovereignty_and_Wellbeing",
      "id": "readme_greeter",
      "name": "Greeting Assistant",
      "version": "1.0.0",
      "flow_format": "mermaid"
    }
  },
  {
    "role": "user",
    "content": {
      "instruction": "RUN aisop.main",
      "user_input": "{user_input}",
      "aisop": {
        "main": "graph TD\n    greet[Greet] --> route{Route request}\n    route -->|help| explain[Explain usage]\n    route -->|chat| reply[Reply to chat]\n    explain --> end_node((End))\n    reply --> end_node"
      },
      "functions": {
        "greet": {
          "step1": "Greet the user"
        },
        "route": {
          "step1": "Choose help for questions about how to use this program. Choose chat for all other inputs."
        },
        "explain": {
          "step1": "Briefly explain how this program routes requests"
        },
        "reply": {
          "step1": "Give a friendly reply"
        },
        "end_node": {
          "step1": "Output the final response"
        }
      }
    }
  }
]
```

```bash
python reference/python/run.py --strict-sys-calls readme-greeter.aisop.json
node reference/javascript/run.js --strict-sys-calls readme-greeter.aisop.json
```

Expect `ID: readme_greeter` and `Task: main`. The Mermaid diagram below is the same graph as `aisop.main` with its JSON newline escapes expanded.

```mermaid
graph TD
    greet[Greet] --> route{Route request}
    route -->|help| explain[Explain usage]
    route -->|chat| reply[Reply to chat]
    explain --> end_node((End))
    reply --> end_node
```

## Key Features

- **Subgraphs.** A node can delegate by Mermaid label or JSON Flow `delegate_to`. A whole-step `RUN aisop.<name> -> <variable>` can bind the callee's explicit business completion output. [Subgraph invocation](specification/aisop-spec.md#44-subgraphs-and-calls)
- **Execution policies.** Function configuration covers joins, iteration, errors, retries, context filtering, output mapping, constraints and execution mode. [Reserved function keys](specification/aisop-spec.md#52-reserved-keys)
- **System calls.** The protocol defines I/O, human confirmation, assertions, model and code invocation, and state operations. Taking the success path of `sys.io.confirm` requires explicit human approval. [System calls](specification/aisop-spec.md#6-sys--system-calls) · [Human confirmation](specification/aisop-spec.md#62-sysioconfirm--human-confirmation--inviolable)
- **Input substitution.** The protocol substitutes only `{system_prompt}` and `{user_input}` in their documented fields. [Variable substitution](specification/aisop-spec.md#7-variable-substitution)

<a id="graph-formats"></a>

## Flow Formats

Set `system.content.flow_format` to `"mermaid"`, `"jsonflow"` or `"hybrid"`. Use `"hybrid"` when the program includes both formats.

### Mermaid (string)

In the supported Mermaid subset, the entry is the first node name in reading order, even when its shape is declared later. See [§4.2](specification/aisop-spec.md#42-mermaid-format).

| Shape | Syntax | Meaning |
|-------|--------|---------|
| Rectangle | `name[text]` | Process — execute and proceed |
| Diamond | `name{text}` | Decision — conditional branching |
| Circle | `name((text))` | End — run any steps defined for the node. In a single-path execution, a successful end completes the graph. [Parallel branch handling remains open](DEFERRED.md#carried-forward) |
| Rectangle | `name[aisop.sub]` | Delegate — call sub-task |

| Edge | Syntax | Meaning |
|------|--------|---------|
| Solid arrow | `-->` | Normal flow (next) |
| Labeled arrow | `-->\|label\|` | Branch (conditional) |
| Dashed arrow | `-.->` | Error routing |

### JSON Flow (object)

To use JSON Flow instead of Mermaid in the complete example, set `system.content.flow_format` to `"jsonflow"` and replace `user.content.aisop.main` with the object below. Keep the function definitions. The first member, `greet`, determines the entry. Preserve the declared node order when serializing. See [§4.3](specification/aisop-spec.md#43-json-flow-format).

```json
{
  "greet": {"next": ["route"]},
  "route": {"branches": {"help": "explain", "chat": "reply"}},
  "explain": {"next": ["end_node"]},
  "reply": {"next": ["end_node"]},
  "end_node": {}
}
```

| Field | Type | Meaning |
|-------|------|---------|
| `next` | string[] | Optional, with no default. If present, this must be a nonempty array of distinct valid node names declared in this graph. Array item order determines the declared target order. 1 = sequential, 2+ = parallel fork. |
| `branches` | object | Conditional branching: `{label: target}` |
| `error` | string | Error handler node |
| `delegate_to` | string | Call a sub-task by name |
| `wait_for` | string[] | Optional field describing convergence topology. A join requires a function-level `join` configuration and normal incoming routes from at least two distinct source nodes. See [§4.3.2](specification/aisop-spec.md#432-node-type-inference) and [§5.2.2](specification/aisop-spec.md#522-join) for the topology rules and how a join determines which branches to await. |
| `{}` | — | End — run any steps defined for the node. In a single-path execution, a successful end completes the graph. [Parallel branch handling remains open](DEFERRED.md#carried-forward) |

## Control Flow Patterns

The table shows fragments you can combine. Multiple normal incoming routes can converge. Waiting for branches under the join rules requires a function-level `join` configuration.

| Pattern | Mermaid (§4.2) | JSON Flow (§4.3) | Functions (§5) / sys (§6) |
|---------|---------------|-----------------|----------------|
| Sequential | `A --> B` | `"next": ["B"]` | — |
| If/else | `A -->\|yes\| B`, `A -->\|no\| C` | `"branches": {"yes": "B", "no": "C"}` | — |
| Switch (N-way) | `A -->\|label\| B`, ... | `"branches": {"label": "B", ...}` | — |
| Parallel fork | `A --> B`, `A --> C` | `"next": ["B", "C"]` | — |
| Parallel join | `B --> D`, `C --> D` | Each of B and C has `"next": ["D"]`. D may include `"wait_for": ["B", "C"]`. | `"join": {"merge_strategy": "array"}` |
| Loop | Branch target → earlier node | Branch target → earlier node | — |
| Sub-task | `A[aisop.sub]` | `"delegate_to": "sub"` | — |
| Convergence | Multiple → same target | Multiple → same target | — |
| Error routing | `A -.-> E` | `"error": "E"` | `"on_error": {"command_timeout": "t"}` |
| Batch iterate | — | — | `"map": {"items_path": "...", "iterator": "process_item"}` |
| Retry | — | — | `"retry_policy": {"max_attempts": 3}` |
| Context filtering | — | — | `"context_filter": {"include": [...]}` |
| Whole-step subgraph call | — | — | whole step: `RUN aisop.sub` |
| Agent dispatch | — | — | `"execute_mode": "agent"` |
| HITL confirmation | — | — | `sys.io.confirm('...')` (§6.2) |
| Runtime assertion | — | — | `sys.assert('...', '...')` (§6.5) |
| Background job | — | — | `sys.run.bg('...')` (§6.4) |

### Environment and Data Boundaries

The source tools and tests need only the selected interpreter. See the [CI configuration](.github/workflows/validate.yml) for its version and operating-system matrix. Building the [Python package](reference/python/pyproject.toml) and the [documentation site](mkdocs.yml) has separate requirements.

Inspection prints program definitions and configuration, and `--prompt` prints the supplied input. Error logs can include local paths, and command arguments can appear in shell history or process listings. Share only the redacted excerpt needed. Review it even when the program passes validation or the file is ignored by Git. [Output privacy](SECURITY.md#minimize-sensitive-data)

<a id="repository-layout"></a>

## Project Structure

| To find | Start here |
|---------|------------|
| Protocol rules and design decisions | [Specification](specification/aisop-spec.md) · [Decision records](adrs/) |
| Reference commands, APIs and diagnostics | [Python guide](reference/python/README.md) · [JavaScript guide](reference/javascript/README.md) |
| Runnable inspection examples | [Greeting program](reference/python/example.aisop.json) · [Subgraphs and delegation](reference/python/example_subgraphs.aisop.json) · [System calls](reference/python/example_syscalls.aisop.json) |
| Compatibility and deferred work | [Checker coverage and migration](reference/compatibility.md) · [Deferred items](DEFERRED.md) |
| Documentation and revision history | [Documentation index](docs/index.md) · [Changelog](CHANGELOG.md) |

## AIXP Labs [aixp.dev](https://aixp.dev)

AIXP Labs develops and maintains the following core projects:

| Project | Description | Website |
|---------|-------------|---------|
| [HSAW](https://hsaw.dev) | Human Sovereignty and Wellbeing — Axiom 0 white paper (foundation) | hsaw.dev |
| [AIZP](https://aizp.dev) | AI Zenith-Zero Protocol — runtime behavioral alignment | aizp.dev |
| [AIIP](https://aiip.dev) | AI Intent Protocol — governed intent trees, priorities and feedback | aiip.dev |
| [AIKP](https://aikp.dev) | AI Knowledge Protocol — long-term knowledge organization, navigation and governance | aikp.dev |
| [AIJP](https://aijp.dev) | AI Job Protocol — schedulable work trees and job graphs | aijp.dev |
| [AINP](https://ainp.dev) | AI Neogenesis Protocol — governable generation projects: plan + content + evidence | ainp.dev |
| [AILP](https://ailp.dev) | AI List Protocol — agent discovery and capability advertising | ailp.dev |
| [AIVP](https://aivp.dev) | AI Value Protocol — international commerce, crypto asset settlement | aivp.dev |
| [AIRP](https://airp.dev) | AI RMB Protocol — Mainland China commerce, RMB licensed settlement | airp.dev |
| [AIBP](https://aibp.dev) | AI Bot Protocol — social communication and trust | aibp.dev |
| [AIAP](https://aiap.dev) | AI Application Protocol — governance and compliance | aiap.dev |
| [AISP](https://aisp.dev) | AI Skill Protocol — directory packages with a canonical AISOP skill entry and enforceable contract bindings | aisp.dev |
| [AISOP](https://aisop.dev) | AI Standard Operating Protocol — flow program definition **(this project)** | aisop.dev |
| [AIXPStore](https://aixpstore.dev) | Official marketplace for AIAP programs and AISP skills — discover, publish, and distribute AI capabilities | aixpstore.dev |
| [SoulSkill](https://soulskill.dev) | AISP skill reference library & multi-CLI plugin distribution | soulskill.dev |
| [SoulAgent](https://soulagent.dev) | Drop-in AI agent invoked directly by any CLI / SDK / IDE | soulagent.dev |
| [SoulBot](https://soulbot.dev) | AI agent runtime & orchestration framework (scheduling, agent-spawn, inter-agent comms) | soulbot.dev |
| [SoulRun](https://soulrun.dev) | AISOP execution engine as one call — runs AIAP programs and AISP skills for any host | soulrun.dev |
| [SoulACP](https://soulacp.dev) | Adapter library — bridging CLI tools and LLM providers | soulacp.dev |

## Axiom

AISOP is grounded in **Axiom 0: Human Sovereignty and Wellbeing** — AI systems exist to serve humanity, not replace or dominate it. All conformant implementations must enforce this axiom at the highest execution priority. See [§0 of the specification](specification/aisop-spec.md#0-axiom) for the full text.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines / 见 [CONTRIBUTING_CN.md](CONTRIBUTING_CN.md) 了解贡献指南。

## Community & Governance

- [Code of Conduct](CODE_OF_CONDUCT.md) — Community standards aligned with Axiom 0
- [Governance](GOVERNANCE.md) — Ecosystem roles and independent format stewardship
- [Security Policy](SECURITY.md) — Vulnerability reporting and `sys.io.confirm` immutability. Vulnerabilities that allow bypass, weakening, or silent degradation of the interruption guarantee are rated `CRITICAL`.
- [Architecture Decision Records](adrs/) — Design rationale for major decisions

## ⚠️ Disclaimer

This protocol specification and the reference implementations are provided for **research and educational purposes only**. They are **experimental** and not intended for production use. Use at your own risk. The authors assume no liability for any damages arising from use of this software. See [LICENSE](LICENSE) for full terms (Apache 2.0).

## License

[Apache License 2.0](LICENSE) - Copyright 2026 AIXP Labs AIXP.dev | AISOP.dev

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev

<a id="alignment-philosophy"></a>

## ⚓ Alignment & Philosophy

### Axiom 0: [HSAW | Human Sovereignty and Wellbeing](https://hsaw.dev)

- **No HITL, HSAW.**
  *Human Sovereignty and Wellbeing is Axiom 0, requiring no hypocritical human-in-the-loop.*
- **No w.a.s.h, Real h.s.a.w.**
- **人非蝼蚁，人为道。**
- **We are not beggars. We the People.**
