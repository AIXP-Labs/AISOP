# AISOP V1.0.0 compatibility checklist

This checklist covers stage-two batches two and three of **V1.0.0 — 2026-11-20 Revision**. Use the revision identifier or source-tree fingerprint to distinguish revisions that share the V1.0.0 version number.

- [Batch two](#static-behavior-and-public-diagnostics) compares with the first-batch reference baseline `1cd1b1e813d342d4d7fea2d69e65d16f784bf605ab9dd7f064aea15d23b501ad`.
- [Batch three](#stage-two-batch-three-compatibility) compares with the second-batch reference baseline `22a4931db2305bd5b7e0c17f2be0b7f2981520a6f96a73c80f3bc0843c6506c2`.

For an authorized publication, record the release date, immutable source revision or source-tree fingerprint, applicable compatibility comparison, and artifact digests for the authorized channels. Use the distribution record to establish the status of any earlier official V1.0.0 artifact and apply the existing [versioning rules](../GOVERNANCE.md#versioning). Refer open versioning questions to the maintainers.

## Static validation migration

These notes cover the static reference checkers for **V1.0.0 — 2026-11-21 Revision**. The historical comparisons below keep their original baselines.

- **Top-level instruction.** Use `RUN aisop.main`. The reference checkers continue to accept the existing leading and trailing W whitespace. A different target, extra syntax, unsupported whitespace, or a missing or non-string instruction is reported as `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/instruction`.
- **Map configuration and iterator.** A function can omit `map`. When provided, a value such as `null`, an array, or a string produces `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/functions/<function>/map`. Within a map object, a missing iterator, a non-string or invalid iterator name, or an iterator name absent from `functions` produces the same code at `/user/content/functions/<function>/map/iterator`. Put the logic in a function declared in `functions` and reference its valid name. A graph with the same name in `aisop` is not a function declaration, and an inline object is not an iterator name. Coverage of `items_path` and `on_item_error` is outside this check.
- **Mermaid routes.** For the same graph and source node, different targets on a single conditional label or error outlet produce `AISOP_E_SUBGRAPH_ROUTE_CONFLICT` at the first declaration with a different target for that outlet. Unsupported lines may produce a partial-parse warning. They supply no routing evidence and do not suppress conflicts established by fully parsed lines. Choose one correct target for an outlet. Use distinct conditional labels only for genuinely different conditions. Same-target repetitions, normal parallel forks, and low-level parse views retain their existing behavior.
- **JSON Flow `next`.** The field can be omitted and has no default. An explicit array must be nonempty and contain distinct valid node names declared in the graph. An empty array produces `AISOP_E_SUBGRAPH_SHAPE` at the node's `/next` path. The first repeated valid local target produces the same code at `/next/<original zero-based index>`. Existing diagnostics for invalid targets are preserved. Validation reports errors without sorting, deduplicating, or supplying targets. Array order determines the declared target order. Parallel branches may complete in a different order. Omit the field where no direct successor is intended, or use distinct nodes or an explicit loop to model required repeated work. These checks apply to JSON Flow graphs in `hybrid` programs and still apply when another field takes precedence in node type inference. These JSON Flow `next` checks do not apply to Mermaid graphs, including Mermaid graphs in `hybrid` programs.

The `load()` entry point checks strict file input before static validation. The `check()` entry point reports static diagnostics. Low-level parsing and node-listing helpers provide inspection views. These reference checks do not execute the program. Compatibility with earlier host execution remains unverified.

## Static behavior and public diagnostics

| Change | Compatibility check |
|---|---|
| A directionless first Mermaid header, optionally ending in an ASCII semicolon | Compare graph entry, edges, functional node count and acceptance. After a directional header or graph statement, a bare name remains subject to node grammar. See the [examples and migration](#mermaid-header-compatibility). |
| Unregistered system-call names | Update consumers matching the previous unknown-name use of `AISOP_E_SUBGRAPH_CALL_SYNTAX` to use `AISOP_E_SYS_CALL_UNKNOWN`. For simultaneous RUN syntax and name errors, expect the RUN syntax diagnostic first. The syntax code continues to serve RUN and malformed-call cases. |
| Unicode 15.0.0 name diagnostics | Verify the two reference tables against the same data fingerprint. Check letter, decimal digit, attached mark, version-sensitive code points, leading B and trailing B separately. This boundary applies to static name diagnostics. The public parse helpers keep their existing differences. For example, parsing `sys.io.read('x') -> café` returns a result with `store: café` in Python and returns `null` in JavaScript. These helpers return raw argument text, and `valid` only reports whether the call name is registered. |
| System-call strings and storage gaps | Check single and double quotes, escape decoding, quoted U+2028/U+2029 and both sides of the storage arrow. Whitespace padding outside the whole step and quoted argument data retain their own rules. |

Check older programs in the candidate implementation and new declarations or syntax in a specified older implementation. Record explicit refusal, acceptance without confirmed execution, ignored constructs, different results and missing evidence. Capture the diagnostic code, severity, location and order as applicable. Compare the parsed value and the runtime result separately.

### Mermaid header compatibility

The first nonempty, non-comment graph statement can be a directionless `graph` or `flowchart` header, optionally followed by one ASCII semicolon. A header in this position creates no node. The examples below compare the preceding first-batch references with the second-batch references.

**Existing entry node.** Consider this graph.

```text
graph
start[First] --> graph[Later] --> done((End))
```

Both revisions pass static checking without diagnostics. The node set, edges, types and labels are the same. The preceding revision orders the nodes as `graph, start, done`; this revision orders them as `start, graph, done`. The parsed entry changes from `graph` to `start` under the first-node rule in §4.1. The first operation executed by a host is unverified.

To preserve `graph` as the entry, use a directional header and explicitly declare `graph` as the first node, keeping its original label and links.

```text
graph TD
graph[Later]
start[First] --> graph --> done((End))
```

The preceding and current Python and JavaScript references all accept this form without diagnostics. They preserve the preceding graph's entry, nodes, edges, types and labels.

**Single-node graph.** A graph consisting only of `graph` or only of `flowchart` previously passed with one node. This revision sees only a header, so static checking rejects the graph with `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/aisop/main`. To preserve a single node, put `graph TD` on one line and `graph` on the next, or put `flowchart TD` on one line and `flowchart` on the next. Both forms pass in the preceding and current Python and JavaScript references and retain the sole node as the entry.

**Single-line header with semicolon.** A graph consisting only of `graph;` or only of `flowchart;` is rejected by both revisions. The preceding revision reports `AISOP_E_SUBGRAPH_NAME`; this revision reports `AISOP_E_SUBGRAPH_SHAPE`.

## Executor behavior defined in this revision

| Operation | Result a host implementing this revision must preserve |
|---|---|
| Creating or replacing a file | A successful write exposes a complete new version. A reader of an existing target sees a complete old or new version. |
| Write failure | The failed operation returns `io_error` and leaves the target unchanged by that operation. If another write commits, preserve its complete version. An absent target stays absent if no write creates it successfully. |
| Missing parent directories | Create them within the host's authorized scope. Directories legally created by a failed write may remain. |
| Non-string JSON writes | Write fixed UTF-8 JCS bytes with the agreed bounds for finite binary64 numbers, the Unicode scalar and string-key rules, and the specified key order. A serialization failure leaves the target unchanged. |
| Business text and BOM | Decode UTF-8 strictly, remove only one leading BOM on read, retain internal U+FEFF, and add no BOM on write. A supplied leading U+FEFF is written as data and is removed by the business read rule. Program-file loading continues to use §1. |

The static reference checkers validate declarations and diagnostics. This revision's executor obligations require separate host conformance tests. **Runtime compatibility with earlier hosts is unverified.** Use real file operations, failure injection and concurrent writes for the executor checks. Record the host revision with each result.

## Stage two, batch three compatibility

Compare this batch with the second-batch baseline `22a4931db2305bd5b7e0c17f2be0b7f2981520a6f96a73c80f3bc0843c6506c2`. Both use V1.0.0. Record static acceptance and public diagnostics or API changes separately from execution results.

### Static checking and public errors

| Surface | Compatibility and migration |
|---|---|
| Output mapping and context filters | Compare the reference warnings in their limited cases. With no earlier diagnostics, the checker can prove missing mapped output for an inline configuration-only node in a closed single-main JSON flow, and unavailable filter names for a narrower single-entry case. It does not prove ambiguous output. A warning preserves static acceptance, and the absence of a warning does not certify a mapping or filter. Test ambiguous or missing output, opaque steps, runtime context and externally resolved flow separately. |
| System-call errors | In both Python and JavaScript, `SYS_ERROR_TYPES` contains seven system-call error types, including `input_unavailable`. Consumers that enumerate the set should account for the new member. Check any older host that used the same name for a custom error. |
| Node errors | `output_mapping_error` and `join_merge_conflict` are available as standard types in `on_error`. The system-call collection remains scoped to system-call errors. Routing matches the error type. The reason is available for observation in the error record. |

### Host behavior and migration

| Area | New behavior and runtime compatibility check |
|---|---|
| Map limit and item scope | Check `max_items` before dispatch. An oversized collection starts zero iterations and follows node failure handling. Verify `current_item` in the iterator, including shadowing, filtering and restoration of the outer binding. Record effects already caused by fetching the input. |
| Map results | An explicitly consumed aggregate is an array in input order, with a `status` on each entry. Preserve explicit null as a `value`, and distinguish it from `no_value` and `skipped`. Check the `error.type` field and the omission of an unknown reason. Confirm empty input, the three error strategies and the node's own steps. |
| Join timing and branch outcomes | Check the actual fork instance or first valid arrival used as the timing origin, retry reuse of the deadline, arrival exactly at the deadline, re-entry through an error path and early release of branches that cannot arrive. For an existing join with no branch products or timeout placeholders, check the absence of a `first` value, the empty `array` and `merge` results, and the join's own steps. Log previously committed side effects. |
| Join merge conflicts | Duplicate business keys fail even with equal values. Host-generated timeout placeholders fold into one `error: "timeout"` member in the merged object. Compare a single business `error` key, a real collision with a placeholder, two placeholders and reversed arrival orders. Check that failed merges publish no partial result and execute no join steps. Use `array` to retain individual branch results. |
| Output mapping, filtering and subgraph input | Validate the unique explicit node product before committing a declared mapping. A missing or ambiguous product fails the attempt through the existing retry and error sequence. Keep existing bindings when the mapping fails. Check explicit null, an empty intermediate aggregate, optional input absence and type violations. Migrate implicit subgraph inputs to explicit authorized values under the caller and callee filters. In the full subgraph example, check both authorized transfers of `request_text`, the same-target call count, and the captured result mapped back into the main graph. |
| Confirmation, input and choice | Test expiry, lack of an interface, cancellation and host-ended waits. Newly routed confirmation failures use `confirm_timeout` with reasons. Only an explicit refusal uses `confirm_rejected`. Verify actual and absent deadlines, late responses and fresh confirmation on retry. Verify that the protected operation uses the exact parameters presented for the decision and that changing those parameters cannot reuse an earlier approval. For input and select, verify `input_unavailable`, including `invalid_choice` for a final invalid selection, and check that failure creates no return binding. |
| I/O reasons and other primitive contracts | Check `io_error` with `not_found`, `permission_denied`, `other` and an omitted unknown reason. Keep the existing error-record contract. Add any further portable primitive contracts individually. |

**Runtime compatibility with earlier hosts is unverified.** Use the stage-five SoulRun runtime checks for these behaviors. Identify the host and its revision and record the same inputs, event order, returned values, bindings, error types and routes, and observable side effects. For the illustrative deployment, verify the actual presentation and decision, dispatch with the approved immutable artifact and target, handle-filtered completion events, and HTTP failure paths without successful verification. Static passes and cross-language static agreement are evidence about the references. The file-operation obligations in the preceding section retain their existing runtime verification plan.

[Protocol specification](../specification/aisop-spec.md) · [Revision history](../CHANGELOG.md)
