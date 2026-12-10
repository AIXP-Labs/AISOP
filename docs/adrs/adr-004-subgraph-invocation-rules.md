> **Source of truth:** This document is mirrored for the documentation site. The authoritative version lives in [`/adrs/adr-004-subgraph-invocation-rules.md`](https://github.com/AIXP-Labs/AISOP/blob/main/adrs/adr-004-subgraph-invocation-rules.md). Edits MUST go to the authoritative file first.

# ADR-004: Subgraph Invocation Rules

**Status**: Accepted
**Date**: 2026-11-15
**Deciders**: AISOP maintainers

> **Current V1.0.0 routing and diagnostics.** Match the exact `on_error` type first, then `default`, then the current graph's Mermaid or JSON Flow error edge. An unhandled subgraph failure propagates to the parent call node. The Python and JavaScript reference libraries expose seven system-call error types through `SYS_ERROR_TYPES`. See the dated clarification below and [specification §6.12](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md#612-standard-error-types).

## Context

Peer aisop graphs already exist, but calling, returning, target resolution and shared-function interpretation need explicit rules independent of any host or derived protocol.

## Decision

> **Original decision.** Use the current ordering above for error routing.

- Graphs remain peers of main; sub_mermaid/sub_jsonflow are descriptions, not new containers. Prefer functional ASCII identifiers.
- Keep Mermaid whole `aisop.<name>` labels, bare JSON `delegate_to` names, and whole `RUN` steps with optional node-local result storage. See [ADR-003](adr-003-step-mode-exclusivity.md).
- Prepare before implicit delegation. Same-target explicit steps locate calls within preparation/result handling; each actually reached step calls once and labels add no extra call. Failure or rejection can prevent later calls.
- Resolve valid local targets first. A standalone file rejects absent targets. Components may use a strict-boolean consumer callback; callback exceptions and non-booleans are errors, and unresolved targets without it warn. A consumer claim is not trust or target-conformance proof.
- Keep parent locals until that parent completes; restrict child context and explicitly define business completion outputs. Do not add a universal return field, global last_result or implicit context merge.
- Keep routing local. An actually missing valid runtime target raises subgraph_not_found; exact on_error, existing category matching, default and Mermaid/JSON error edges precede propagation of unhandled errors to the parent call node. Only an unhandled outermost main error terminates the program. No new category taxonomy, rollback or automatic retry is defined.
- Reject local subgraph call cycles, not ordinary flow loops. Warn about shared names unless all uses are entries or all are terminal, and about graphs with no valid incoming call.
- Keep flow_format required; delegate priority preserves post-call branches. Preserve confirmation at each actual arrival, never reuse approval.
- Keep protocol and package versions at 1.0.0. Record this clarification and stricter validation honestly in CHANGELOG.

## Alternatives

New subgraph containers, prefixed JSON delegates, host-specific directory loading and an execution engine in the reference libraries were rejected as unnecessary scope. Repeated calls are not globally deduplicated.

## Consequences

The reference checker supports a finite Mermaid subset and reports unsupported lines as PARSE_PARTIAL. It cannot prove runtime returns, error propagation, confirmation, actual call counts, cross-file acyclicity or full reachability. Static ERROR is not downgraded by an on_error handler. The six `SYS_ERROR_TYPES` remain a sys-only subset.

## References

- AISOP specification §4.4, §5.2.1, §5.3, §6.9 and §6.12.

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev

## Partial Supersession — 2026-11-16

Only the category-matching portion of the historical error-routing decision above is superseded. Current matching is exact type, default, the current graph's Mermaid/JSON error edge, then the parent caller; only an unhandled outermost main error terminates execution. See specification §5.2.4 and §6.12. Custom error names remain exact matches; no implicit timeout category exists. All other decisions and the original historical text remain in force.

## Clarification — 2026-11-21

The six-item count in Consequences records the historical state. The current Python and JavaScript references expose seven system-call error types in `SYS_ERROR_TYPES`, including `input_unavailable`. Specification §6.12 defines the broader set of standard errors, including the subgraph error `subgraph_not_found` and the node errors `output_mapping_error` and `join_merge_conflict`. Typed `on_error` keys match the exact error type under the 2026-11-16 routing clarification above.
