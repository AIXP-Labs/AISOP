# AISOP Ecosystem Governance

The AI Standard Operating Protocol (AISOP) is the **format layer** of the AIXP protocol family. It independently defines the syntax and execution semantics of `.aisop.json` files, including Axiom 0 and confirmation requirements. It does not itself implement application governance, a sandbox or an execution service.

## The Tripartite Chain as an Ecosystem View

The following format, governance and execution roles describe an ecosystem division of responsibility, not a required dependency chain or exclusive list of implementations. **This repository** (`AISOP-Protocol`) maintains the aisop.dev format specification under Apache 2.0. Other projects govern their own contracts; they do not override AISOP syntax, execution semantics or Axiom 0.

### 1. The Seed Layer (`aisop.dev`) — *This repository*

The origin of the format.

- **Responsibility**: Defines the underlying `.aisop.json` language specification, Mermaid graph parsing rules, JSON Flow equivalence, the System/User execution model, and the `sys.*` system call family.
- **Philosophy**: Foundational and host-neutral. Defines Axiom 0 and execution requirements while leaving application-specific policy and concrete enforcement to consumers and implementations.
- **License**: Apache 2.0 — unified across the AIXP protocol family.

### 2. A Consuming Governance Protocol (`aiap.dev`)

A governance example within AIXP, not an authority above the AISOP specification.

- **Responsibility**: Maintains AIAP package structures and its own quality and governance rules for AISOP-based applications. AIAP and other consuming protocols must align with AISOP rather than redefine its base format.
- **Philosophy**: Rigorous, uncompromising. Ensures that all compliant intelligence adheres to "Human Sovereignty and Wellbeing."
- **License**: Apache 2.0.
- **Repository**: [AIAP-Protocol](https://github.com/AIXP-Labs/AIAP)

### 3. A Runtime and Hosting Project (`soulbot.dev`)

A runtime/hosting example in the ecosystem, not a prerequisite or sole executor for AISOP.

- **Responsibility**: Hosts and orchestrates AISOP-based applications. Concrete parsing, dispatch, sandboxing, memory and permission enforcement belong to the chosen implementation and its contracts; this document does not certify an implementation or prescribe a particular execution service.
- **Philosophy**: Secure, performant, sandboxed.
- **License**: Apache 2.0.
- **Repository**: [SoulBot](https://github.com/AIXP-Labs/SoulBot)

## AISOP Scope (What This Layer Owns)

AISOP is the format layer. It defines:

- **`.aisop.json` schema** — required fields, control flow constructs, error edges
- **Mermaid graph parsing** — node types, edge semantics, sub-graph references
- **JSON Flow equivalence** — corresponding control-flow meaning of the supported Mermaid and JSON Flow forms; parser coverage and conversion capabilities are documented separately
- **Step text classification** — `sys.*` calls, `RUN aisop.*` sub-tasks, natural language
- **`sys.*` system calls** — 24 protocol-reserved primitives across 8 namespaces
- **Deterministic expression engine** — `sys.assert` and conditional evaluation
- **Return value syntax** — `-> variable_name` for `sys.*` and whole RUN results under the specification's node-local rules

AISOP does **not** define:

- Application/package quality rules beyond AISOP's own format conformance (consuming protocols may add them)
- Application trust levels or package-specific permission models
- A concrete runtime sandbox, tool resolver or exclusive executor
- A complete application ethics-enforcement system; Axiom 0 and confirmation requirements remain part of AISOP

## Axiom 0 Immutability

**Axiom 0: "Human Sovereignty and Wellbeing" is immutable.**

No major, minor, or patch release of the AISOP protocol may ever modify, weaken, or deprecate the core alignment to Human Sovereignty and Wellbeing. This constraint is absolute and non-negotiable.

The execution-layer guarantee of Axiom 0 in AISOP is the **`sys.io.confirm` immutability**:

- `sys.io.confirm` is **forced-blocking** at all trust levels
- No protocol revision may add a bypass mechanism, silent-degradation path, or trust-level exception
- Any protocol change request that weakens `sys.io.confirm` semantics will be rejected regardless of performance benefits, commercial pressure, or technical convenience

## Versioning

AISOP protocol version numbers follow Semantic Versioning (SemVer). A published version can also receive [dated revisions](#dated-revisions), which keep its version number and are limited as described in that section. A new version number is assigned as follows:

- **Major**: Breaking changes to the `.aisop.json` schema or `sys.*` semantics
- **Minor**: Backward-compatible additions (new `sys.*` calls, new control flow constructs)
- **Patch**: Bug fixes, documentation corrections, non-normative clarifications

The Axiom 0 immutability constraint supersedes all versioning rules.

### Dated revisions

The [changelog](CHANGELOG.md) records dated protocol revisions. A dated revision is identified by its protocol version and date together with an immutable source revision or source-tree fingerprint. See the [compatibility notes](reference/compatibility.md) for comparison baselines and migration guidance.

Reference package versions and dated protocol revisions are separate identities. A package's registry, name, version and artifact digest identify its published artifact. A source revision or source-tree fingerprint identifies the source of a local checkout or locally built reference package.

A reference package published to a package registry states the protocol version and dated revision it implements. A package version published to a package registry is not reused for different contents.

The Major, Minor and Patch rules above apply when a new version number is assigned. A dated revision is a separate category and is not a Patch release. A Patch release remains limited to bug fixes, documentation corrections and non-normative clarifications; a dated revision is limited to the changes listed below, some of which are normative. Defining an execution outcome that the existing text leaves undefined or open to more than one reading is not a breaking change to `sys.*` semantics under the Major rule above, and rejecting input that the existing declarations already make non-conformant does not change the `.aisop.json` schema.

The changes a dated revision may make are:

1. clarifications of rules that the existing text already implies;
2. optional checks or profiles that take effect only when explicitly enabled;
3. warnings that do not change acceptance;
4. coverage notes, known limitations, and corrections or additions to examples, documentation or this governance document that change no protocol requirement;
5. definitions of execution outcomes that the existing text leaves undefined or open to more than one reading;
6. corrections of a normative requirement that conflicts with another requirement for the same program or that depends on the behavior of a reference implementation;
7. changes to the `sys.io.confirm` rules in §6.2 of the [specification](specification/aisop-spec.md) that can only result in fewer approvals or in stopped execution;
8. rejection of input that the existing declarations already make non-conformant, such as a value of the wrong declared type, a missing required member, a value above a declared maximum or a form that an explicit rule excludes.

A definition under item 5 may make a program non-conformant only if the reference checkers in their default mode already reject that program and the definition makes no known program non-conformant. A rejection under item 8 is allowed only if no known program that the reference checkers accepted in their default mode before the revision is newly rejected. Where it is disputed whether the existing text already makes an input non-conformant, the maintainers rule on each such rejection individually. Apart from these cases, a dated revision must not make a program that conforms to the existing text non-conformant or rejected by the reference checkers in their default mode, except that a change under item 6 or 7 may make such a program non-conformant. Only items 6 and 7 allow a dated revision to change a requirement that the existing text defines; any other such change follows the rules above for a new version number.

The compatibility notes for a revision identify the known programs it measured. Inputs constructed to test a check are not known programs.

Changes to the reference checkers that change only their performance, or only which diagnostics they report for input they already reject in their default mode, are recorded in the changelog and are not limited by this list.

A dated revision adds no `sys.*` call, control-flow construct, program field, standard error type or standard reason value. Such additions require a new version number. Axiom 0 and the `sys.io.confirm` immutability above apply to dated revisions as to every release.

The changelog entry of a dated revision records, directly or through the compatibility notes it links:

- its comparison baseline;
- for each new rejection and each change under items 6 and 7, the chosen reading, the measured effect on known programs and a migration;
- for each change under items 6 and 7, the requirement it replaces;
- for each definition of execution outcomes, the host behaviors that change.

The entry also states that runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases it names.

The limits above on what a dated revision may change, and the records its changelog entry must contain, apply to the dated revision that adds them to this document and to every later dated revision. Earlier V1.0.0 revisions were not bound by them. For example, the 2026-11-15 and 2026-11-16 revisions changed acceptance and execution semantics, and the 2026-11-20 revision added standard error types and reasons. Their changelog entries describe these changes.

## Protocol Steering

These project locations illustrate the roles above; no registration with another protocol or runtime is required to define an AISOP program:

| Domain | Role | Scope |
|--------|------|-------|
| `aisop.dev` | **Format Steward** *(this repository)* | `.aisop.json` specification, field definitions, `sys.*` calls |
| `aiap.dev` | Consuming governance protocol | AIAP package rules, quality standards and security model |
| `soulbot.dev` | Runtime/hosting example | Application hosting and implementation-specific orchestration |

### Decision Process

1. **Proposals**: Submit specification change requests via GitHub Issues
2. **Discussion**: Open discussion period (target governance: 14 days for normative changes; current windows scale with contributor count)
3. **Review**: Maintainers review for Axiom 0 compliance, technical soundness, and backward compatibility
4. **Cross-implementation parity**: Changes affecting `sys.*` semantics or step classification require parallel updates in both Python and JavaScript reference implementations
5. **Documentation**: Normative changes update both the specification and the changelog

## Communication

- **GitHub Issues**: Primary channel for specification discussions and proposals
- **GitHub Discussions**: Community questions and broader conversations

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev
