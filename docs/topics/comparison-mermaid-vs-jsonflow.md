# Mermaid vs JSON Flow: Control Flow Comparison

## Overview

| Control Structure | Mermaid | JSON Flow | Notes |
|-------------------|---------|-----------|-------|
| Sequential | Supported | Supported | Equivalent |
| If/else | Supported | Supported | Equivalent |
| Switch (N-way) | Supported | Supported | Equivalent |
| Parallel fork | Supported | Supported | Equivalent |
| Parallel join | Supported | Supported | JSON Flow more explicit |
| Loop | Supported | Supported | Equivalent |
| Sub-task | Supported | Supported | JSON Flow has `delegate_to` |
| Convergence | Supported | Supported | Equivalent |
| Error routing | Supported | Supported | Both have native error edges |

---

The following are topology fragments, not standalone two-message AISOP programs; some omit target definitions. See the reference directories for the complete subgraph example and specification §4.4 for call rules.

Equivalent control-flow meaning does not guarantee identical model outputs or external side effects. The reference parser supports a finite Mermaid subset and does not provide a complete bidirectional converter or runtime execution proof.

## Side-by-Side

### 1. Sequential

**Mermaid:**
```mermaid
graph TD
    greet[Greet] --> classify[Classify] --> reply[Reply] --> end_node((End))
```

**JSON Flow:**
```json
{
  "greet":    { "next": ["classify"] },
  "classify": { "next": ["reply"] },
  "reply":    { "next": ["end_node"] },
  "end_node": {}
}
```

---

### 2. If/else

**Mermaid:**
```mermaid
graph TD
    check{Check?} -->|yes| approve[Approve]
    check -->|no| reject[Reject]
```

**JSON Flow:**
```json
{
  "check": { "branches": { "yes": "approve", "no": "reject" } }
}
```

---

### 3. Switch (N-way)

**Mermaid:**
```mermaid
graph TD
    route{Route?} -->|billing| billing[Billing]
    route -->|tech| tech[Tech]
    route -->|other| general[General]
```

**JSON Flow:**
```json
{
  "route": {
    "branches": { "billing": "billing", "tech": "tech", "other": "general" }
  }
}
```

---

### 4. Parallel Fork

**Mermaid:**
```mermaid
graph TD
    prepare[Prepare] --> step_a[Step A]
    prepare --> step_b[Step B]
```

**JSON Flow:**
```json
{
  "prepare": { "next": ["step_a", "step_b"] }
}
```

---

### 5. Parallel Join

**Mermaid:**
```mermaid
graph TD
    prepare[Prepare] --> step_a[Step A]
    prepare --> step_b[Step B]
    step_a --> sync[Sync]
    step_b --> sync
    sync --> finish((Finish))
```

**JSON Flow:**
```json
{
  "prepare": { "next": ["step_a", "step_b"] },
  "step_a":  { "next": ["sync"] },
  "step_b":  { "next": ["sync"] },
  "sync":    { "wait_for": ["step_a", "step_b"], "next": ["finish"] },
  "finish":  {}
}
```

In either format, `prepare` forks to `step_a` and `step_b`. Those nodes provide separate normal incoming routes to `sync`. Add the following entry to `user.content.functions` to enable the join.

```json
{
  "sync": { "join": { "merge_strategy": "array", "timeout_seconds": 60 } }
}
```

JSON Flow's `wait_for` describes convergence topology. The runtime derives the waiting set from the join's branch association rules. See [§4.3.2](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md#432-node-type-inference) and [§5.2.2](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md#522-join).

---

### 6. Loop

**Mermaid:**
```mermaid
graph TD
    attempt[Attempt] --> check{Quality?}
    check -->|retry| attempt
    check -->|pass| done((Done))
```

**JSON Flow:**
```json
{
  "attempt": { "next": ["check"] },
  "check":   { "branches": { "retry": "attempt", "pass": "done" } }
}
```

---

### 7. Sub-task (Delegate)

**Mermaid:**
```mermaid
graph TD
    prepare[Prepare] --> call_sub[aisop.validation]
    call_sub --> continue_main[Continue]
```

Sub-task (`validation`):
```mermaid
graph TD
    check_input[Check Input] --> verify[Verify]
    verify --> done((Done))
```

**JSON Flow:**

Main task:
```json
{
  "prepare":  { "next": ["call_sub"] },
  "call_sub": { "delegate_to": "validation", "next": ["continue_main"] }
}
```

Sub-task (`validation`):
```json
{
  "check_input": { "next": ["verify"] },
  "verify":      { "next": ["done"] },
  "done":        {}
}
```

Both support sub-task reuse. Mermaid expresses delegation via node label `aisop.<sub>`. JSON Flow uses the `delegate_to` field.

Both formats support whole `RUN aisop.<name>` steps, optionally with ` -> <variable>`, using functional identifiers. Without a same-target explicit step, prepare then call via label or bare delegate_to; otherwise each actually reached explicit step calls once and the node-level declaration adds no call. Evaluate branches after return; keep routes local and propagate errors per §6.12. Static checks do not prove real execution, confirmation or returns.

---

### 8. Convergence

**Mermaid:**
```mermaid
graph TD
    route{Route?} -->|a| handle_a[Handle A]
    route -->|b| handle_b[Handle B]
    route -->|c| handle_c[Handle C]
    handle_a --> merge((Merge))
    handle_b --> merge
    handle_c --> merge
```

**JSON Flow:**
```json
{
  "route":    { "branches": { "a": "handle_a", "b": "handle_b", "c": "handle_c" } },
  "handle_a": { "next": ["merge"] },
  "handle_b": { "next": ["merge"] },
  "handle_c": { "next": ["merge"] },
  "merge":    {}
}
```

---

### 9. Error Routing

**Mermaid:**
```mermaid
graph TD
    risky_step[Risky Step] --> continue_step[Continue]
    risky_step -.-> error_handler[Error Handler]
    error_handler --> end_node((End))
```

**JSON Flow:**
```json
{
  "risky_step": {
    "next": ["continue_step"],
    "error": "error_handler"
  },
  "error_handler": {
    "next": ["end_node"]
  }
}
```

Both have native error routing. Mermaid uses dashed edge `-.->`. JSON Flow uses the `error` field. Both support fine-grained error routing via `on_error` in functions.

---

## Summary

| Dimension | Mermaid | JSON Flow |
|-----------|---------|-----------|
| Purpose | Compact visual notation | Explicit structural fields |
| Token count | Tokenizer, workflow and formatting dependent | Tokenizer, workflow and formatting dependent |
| LLM comprehension | Model/task dependent; not benchmarked here | Model/task dependent; not benchmarked here |
| Machine-readable | Requires Mermaid parser | Native JSON |
| Error handling | `-.->` dashed edge + `on_error` | `error` field + `on_error` |
| Parallel join | Multiple normal incoming edges and `join` in functions | Same join requirements. Optional `wait_for` describes topology only. |
| Sub-task | Whole `aisop.<name>` node label or a whole `RUN aisop.<name>` step | `delegate_to` with a bare graph name or a whole `RUN aisop.<name>` step |
| Visualization | Mermaid rendering for the supported notation | Needs a renderer/converter; not supplied as a full round-trip tool here |

**Design principle**: Both formats share the same function definitions (§5) and metadata format (§2). The only difference is how the flow graph (§4) is expressed — Mermaid string vs JSON flow object. Declare `flow_format: "hybrid"` when both representations appear in one program.

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev
