# AISOP Protocol Documentation

Welcome to the **AI Standard Operating Protocol (AISOP)** documentation.

AISOP is an open protocol for defining structured AI programs using Mermaid or JSON flow graphs. It enables defining multi-step AI programs with visual or structural control flow — branching, parallel execution, sub-tasks, and error handling — all in a single portable JSON format.

---

## What is AISOP?

AISOP is the **format layer** of the AIXP protocol family. An `.aisop.json` file is a JSON array with exactly two messages. The `system` message declares program metadata, including the required `flow_format`. The `user` message defines the instruction, graphs and node functions, and may include `user_input`.

- **Flow graphs** — Mermaid strings or JSON Flow objects. Declare `flow_format: "hybrid"` to mix both in a program.
- **Node functions** — declare steps in natural language or as whole calls, with behavior configured as needed.
- **Optional subgraphs** — call peer graphs via a whole `aisop.<name>` label, a bare graph name in `delegate_to`, or a whole `RUN aisop.<name>` step. See specification §4.4 for preparation, results and errors.
- **Optional expressions** — use the defined grammar for assertions and conditions.
- **Available system calls** — 24 reserved operations across 8 namespaces (I/O, run, assert, llm, code, state, event, security). A program uses only the calls it needs.

The protocol is anchored by **Axiom 0: Human Sovereignty and Wellbeing** — an immutable principle that no version of AISOP may weaken or remove. The execution-layer guarantee of Axiom 0 in AISOP is the immutability of `sys.io.confirm`. While a confirmation wait is active, execution blocks at every trust level. The wait can also end with a failure defined in specification §6.2. The protected operation still requires explicit human approval.

---

## Quick Navigation

### Topics

| Resource | Description |
|----------|-------------|
| [What is AISOP?](topics/what-is-aisop.md) | Understanding the protocol and why it exists |
| [Mermaid vs JSON Flow](topics/comparison-mermaid-vs-jsonflow.md) · [中文](topics/comparison-mermaid-vs-jsonflow_CN.md) | Two equivalent representations |
| [Representation Trade-offs](topics/performance-mermaid-vs-jsonflow.md) · [中文](topics/performance-mermaid-vs-jsonflow_CN.md) | Representation trade-offs and what to measure |

### Architecture Decision Records

| ADR | Description |
|-----|-------------|
| [ADR-001: Mermaid as Primary Format](adrs/adr-001-mermaid-as-primary-format.md) | Why Mermaid + JSON Flow dual representation |
| [ADR-002: `sys.io.confirm` Immutability](adrs/adr-002-sys-io-confirm-immutability.md) | Axiom 0's execution-layer guarantee |
| [ADR-003: Step Mode Exclusivity](adrs/adr-003-step-mode-exclusivity.md) | One step, one mode; mixed calls are non-conformant |
| [ADR-004: Subgraph Invocation Rules](adrs/adr-004-subgraph-invocation-rules.md) | Calls, resolution, ordering and static-check limits |

### Reference Implementations

| Implementation | Repository Path |
|---------------|----------------|
| Python | [`reference/python/`](https://github.com/AIXP-Labs/AISOP/tree/main/reference/python) |
| JavaScript | [`reference/javascript/`](https://github.com/AIXP-Labs/AISOP/tree/main/reference/javascript) |

---

## The AIXP Protocol Family

AISOP is one layer of a multi-protocol family. See [`GOVERNANCE.md`](https://github.com/AIXP-Labs/AISOP/blob/main/GOVERNANCE.md) for full details.

| Layer | Protocol | Repository |
|-------|----------|-----------|
| **Format** *(this repository)* | AISOP — `.aisop.json` syntax & semantics | [AISOP-Protocol](https://github.com/AIXP-Labs/AISOP) |
| Consuming protocol | AIAP — Application governance, quality, compliance | [AIAP-Protocol](https://github.com/AIXP-Labs/AIAP) |
| Runtime/hosting example | SoulBot — Application hosting and orchestration | [SoulBot](https://github.com/AIXP-Labs/SoulBot) |

This is a non-exclusive ecosystem view, not a dependency chain. AISOP defines its own format and execution semantics; consuming protocols and implementations align with it. AISOP neither requires the projects above nor selects a sole executor.

---

## Version and Compatibility

Use the dated Revision and source fingerprint when comparing AISOP V1.0.0 snapshots. The repository links on this page track the `main` branch. For an artifact, use the revision or fingerprint supplied with it.

- [Change history](https://github.com/AIXP-Labs/AISOP/blob/main/CHANGELOG.md) records dated revisions.
- [Compatibility and migration](https://github.com/AIXP-Labs/AISOP/blob/main/reference/compatibility.md) distinguishes static verification from host behavior that remains unverified.

## Specification

The full normative specification is in [`specification/aisop-spec.md`](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md).

For the Chinese version, see [`specification/aisop-spec_CN.md`](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec_CN.md).

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev
