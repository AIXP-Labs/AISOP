> **Source of truth:** This document is mirrored for the documentation site. The authoritative version lives in [`/adrs/adr-002-sys-io-confirm-immutability.md`](https://github.com/AIXP-Labs/AISOP/blob/main/adrs/adr-002-sys-io-confirm-immutability.md). Edits MUST go to the authoritative file first.

# ADR-002: `sys.io.confirm` Immutability as the Execution-Layer Guarantee of Axiom 0

**Status**: Accepted
**Date**: 2026-04-15
**Deciders**: AISOP maintainers

> **Current V1.0.0 confirmation outcomes.** Under [specification §6.2](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md#62-sysioconfirm--human-confirmation--inviolable), an active `sys.io.confirm` wait blocks normal continuation at every trust level. Continuation on the success path requires explicit human approval of the presented operation and its relevant parameters, including selection of a provided option when `options` is present. The step or wait can fail, for example because of an invalid explicit timeout, expiry, an unavailable interface, cancellation, or a host-ended wait whose outcome can be reported. Failure grants no approval. On a permitted failure path, the same protected operation requires fresh explicit human approval for its relevant parameters. The interface form may vary. The decision and audit requirements still apply, and a notification or event does not satisfy a reached confirmation. The original decision and dated clarifications are retained below.

## Context

Axiom 0 ("Human Sovereignty and Wellbeing") is a normative principle — but principles without enforcement mechanisms drift over time. Every protocol that aspires to long-term safety needs at least one execution-layer construct that:

- Is **mechanically verifiable** (not just declarative text)
- Cannot be silently bypassed by trust-level escalation
- Preserves human authority at the point where it matters most: irreversible decisions

The candidate constructs that could carry this weight in AISOP:

- A blocking I/O primitive requiring human acknowledgment before continuation
- An assertion mechanism that halts execution on failure
- A formal proof system over the program graph
- A trust-level registry with maintainer-controlled escalation

## Decision

> **Original decision.** Apply [specification §6.2](https://github.com/AIXP-Labs/AISOP/blob/main/specification/aisop-spec.md#62-sysioconfirm--human-confirmation--inviolable) for the current failure and success outcomes of an active wait.

`sys.io.confirm` is the **inviolable** execution-layer guarantee of Axiom 0:

1. `sys.io.confirm` is **forced-blocking**. It cannot return until the human operator responds.
2. **No trust level may bypass it.** Even at the highest trust tier, `sys.io.confirm` blocks.
3. **No protocol revision may add a bypass mechanism.** Any future ADR proposing such a bypass is automatically rejected as a violation of Axiom 0.
4. **No silent degradation.** Implementations must not substitute `sys.io.confirm` with auto-confirm, timeout-pass-through, or default-yes behavior.
5. **Audit trail required.** Every `sys.io.confirm` invocation must be observable in the execution trace.

## Rationale

> Tests of human confirmation require an executing host. See the [reference implementation scope](#current-reference-implementation-scope-2026-11-15) for checker coverage.

- **One inviolable primitive is enough.** A protocol that has even a single guaranteed human-in-the-loop point at irreversible decisions cannot be trivially weaponized.
- **Trust-level bypass would defeat the purpose.** A "skip confirm at T4" rule would force the question of who controls the trust level — and that authority becomes the new attack surface.
- **Mechanical enforcement is verifiable.** Reference implementations can include a test that asserts no code path returns from `sys.io.confirm` without a real human response.
- **The guarantee is minimal.** It does not constrain creativity, performance, or sophistication — it only protects the moment of human decision.

## Consequences

> The original consequences describe an execution implementation. The host may use any interface form that meets the current decision and audit requirements.

### Positive

- AISOP programs gain a verifiable safety floor that does not depend on prompt engineering or LLM compliance
- Reference implementations can mechanically assert this property in test suites
- AIAP governance (in AIAP-Protocol) can build quality rules on top of this guarantee (e.g., MF32 in AIAP_Standard.core)
- Long-term protocol evolution has a fixed point: any change must preserve this invariant

### Negative

- Programs that legitimately want unattended automation must use other primitives (e.g., `sys.io.notify`, `sys.event.emit`) and design around the human checkpoint
- Implementations must invest in a real human-confirmation UI (cannot stub it out)

### Neutral

- The specific UX of confirmation (text prompt, dialog, voice, etc.) is implementation-defined; only the blocking semantics are normative

## Current Reference Implementation Scope (2026-11-15)

Mechanical tests of the guarantee above require an implementation that actually executes confirmation and records the human response. The two reference libraries in this repository only load, check, analyze and build prompts; they do not implement a confirmation UI or demonstrate this runtime guarantee through their static suites. A passing checker is not evidence that a human gate occurred. This clarification does not weaken any decision or confirmation requirement above.

## Alternatives Considered

### Alternative 1: Trust-level bypass at T4

Rejected. Adding a trust-level bypass shifts the safety boundary from `sys.io.confirm` itself to the trust-level assignment process — which then becomes the new weak link.

### Alternative 2: Timeout-with-default-action

Rejected. Any non-blocking semantics break the "human authority at irreversible decisions" guarantee. A timeout with auto-proceed is functionally equivalent to no confirmation.

### Alternative 3: Multiple inviolable primitives

Considered for `sys.security.audit`, `sys.assert`, etc. — rejected for v1.0.0 to keep the inviolable surface minimal. Future ADRs may add additional inviolable primitives if a clear case emerges.

## References

- Specification: `specification/aisop-spec.md` §sys.io.confirm
- Related: AIAP_Standard.core MF32 (AIAP-side enforcement of this invariant)
- Related: ADR-003 (Step Mode Exclusivity) — prevents `sys.io.confirm` from being smuggled in as natural-language text
- CODE_OF_CONDUCT.md — explicit rejection of any change that weakens this guarantee

Clarification: The assertion mechanism listed in Context is a historical alternative, not a statement that every current sys.assert failure immediately terminates the whole program. Current assertion and error-routing semantics are defined in specification §§6.5 and 6.12. The decision that sys.io.confirm is inviolable is unchanged.

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev

## Clarification — 2026-11-21

Under specification §6.2, an active confirmation wait blocks normal continuation. Normal continuation requires explicit human approval. An explicit rejection during an active wait raises `confirm_rejected`. An expired wait, a confirmation that cannot be presented, a human cancellation, or a host-ended wait whose outcome can still be reported raises `confirm_timeout` with `expired`, `no_interface`, `cancelled`, or `host_ended`, respectively.

An error path carries no approval. Performing the same protected operation on that path requires fresh explicit human approval covering the operation and its relevant parameters. Static checking provides no evidence that a live human gate occurred.

## Clarification — 2026-12-08

Under specification §6.2, a `sys.io.confirm` step with a static error is not dispatched or presented, and execution does not continue past it. For a call admitted by the applicable static checks, an explicit `timeout` whose value is invalid under §6.2, including a missing bare-name binding, fails the step before presentation, with an error type defined by the host or consumer protocol rather than `confirm_timeout`. This applies even when the confirmation cannot be presented. A decision that does not count for the wait raises no `confirm_rejected`. None of these outcomes grants approval; a path entered through any failure of the step remains subject to the restriction on the protected operation, and the audit trail records the outcome. The decision that `sys.io.confirm` is inviolable is unchanged.
