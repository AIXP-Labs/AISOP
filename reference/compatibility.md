# AISOP V1.0.0 compatibility checklist

See [deferred protocol items](../DEFERRED.md) for open protocol questions and the conditions for reconsidering them.

This checklist covers stage-two batches two and three of **V1.0.0 — 2026-11-20 Revision**, static validation in **V1.0.0 — 2026-11-21 Revision**, and the consolidated [V1.0.0 — 2026-12-09 Revision](../CHANGELOG.md#v100--2026-12-09-revision). The December sections retain their per-change comparison baselines, including the 2026-12-07 and 2026-12-08 snapshots. The [retrospective notes](#december-2026-retrospective-clarifications) record four clarifications. Use the revision identifier or source-tree fingerprint to distinguish revisions that share the V1.0.0 version number.

- [Batch two](#static-behavior-and-public-diagnostics) compares with the first-batch reference baseline `1cd1b1e813d342d4d7fea2d69e65d16f784bf605ab9dd7f064aea15d23b501ad`.
- [Batch three](#stage-two-batch-three-compatibility) compares with the second-batch reference baseline `22a4931db2305bd5b7e0c17f2be0b7f2981520a6f96a73c80f3bc0843c6506c2`.

For an authorized publication, record the release date, immutable source revision or source-tree fingerprint, applicable compatibility comparison, and artifact digests for the authorized channels. Use the distribution record to establish the status of any earlier official V1.0.0 artifact and apply the existing [versioning rules](../GOVERNANCE.md#versioning). Refer open versioning questions to the maintainers.

## Reference checker coverage

The reference checkers provide static diagnostics for the rules they implement. `check()` works on program data. `validate()` raises on static errors and permits warnings. `load()` first applies the program-file input rules, then validates the parsed data. Use separate evidence from the intended executor for protocol admission, loading behavior, runtime parameter binding and execution, including human confirmation.

The December checks have the following boundaries in both default and [optional strict SYS](#optional-strict-sys-call-checks) modes, except for the additional SYS checks described below.

- **Metadata.** The references require string values for `protocol`, `id`, `name` and `version` without deciding protocol-version support or checking the semantic-version form. The static checks require a string when `loading_mode` is declared. Unknown strings are accepted and §2 defines the normal loading fallback. The reference checker does not run programs or observe which file, graph or function is first used. Fields such as `tools`, `system_prompt` and `user_input` do not establish host capabilities.
- **Function configuration.** The references check the declared outer types of `join`, `map`, `on_error`, `retry_policy`, `context_filter`, `output_mapping`, and `constraints`, and the presence of a declared iterator function when `map` is provided. The [December checks](#december-static-reference-checks) reject a `context_filter` containing both `include` and `exclude`. See [function configuration outer types](#function-configuration-outer-types) for the added diagnostics. See [join and context filter member types](#join-and-context-filter-member-types) for the declared type checks of those members. See [map and retry member types](#map-and-retry-member-types) for the corresponding scalar member checks. Runtime interpretation, join behavior, and collection availability require execution evidence. The [limited mapping and filter-name warnings](#static-checking-and-public-errors) apply only when their structural preconditions are met.
- **Unlisted members.** Extra members in the message, `system` or `user` objects do not receive a diagnostic solely because they are unlisted. A JSON Flow node member outside the five connection fields in §4.3.1 receives no placement diagnostic unless its name matches a [reserved function key](#reserved-json-flow-node-keys). Use the specification and the intended executor's admission rules when judging the input.
- **SYS syntax.** Default and strict modes reject the basic malformed whole-call forms for clearly identified registered calls. The strict opt-in additionally checks portable result receivers, outer argument slots, repeated named arguments and supported `sys.io.confirm` timeout literals. Runtime binding, timing and decisions require separate executor evidence.

The reference expression evaluators reject raw U+0000 and U+001F inside quoted strings and accept their Unicode escapes. Both references accepted raw and escaped U+007F, U+0085 and U+009F inside quoted strings in the tested cases. U+0085 outside a quoted string produced `AISOP_E_EXPR_SYNTAX`.

## Confirmation presentation checks

This non-normative checklist illustrates the existing [§6.2 confirmation rules](../specification/aisop-spec.md#62-sysioconfirm--human-confirmation--inviolable). To check an existing confirmation interface, compare what the human can perceive with the original operation, relevant parameters and choices. Include ordinary text, legible right-to-left text and shaping characters. Also test two distinct options that appear alike, invisible characters such as U+200B, and a directional override such as U+202E where it affects the meaning of the display. For an existing visible annotation or accessible label, check that it preserves the meaning and remains associated with the correct original value and option. Keep the displayed content and the submitted choice separate when comparing results. Deleting characters, trimming or normalizing displayed text may hide differences between original values. This checklist does not define a comparison rule for confirmation responses.

Compare before and after on the same monotonic clock. Record the confirmation handler, first presentation ready to receive a decision, decision arrival and the deadline, if any. Include an arrival at the old exact deadline when presentation takes longer on the comparison run. When evaluating an interface change intended to preserve the existing set of approvals, look for decisions that newly count after a change to the waiting window, use of another interface or a different error route. Investigate those differences separately. Include a retry with a fresh wait and its own decision, an old response incorrectly attributed to that new wait, and an invalid explicit timeout before presentation. Distinguish genuine inability to present from a loading or logging failure, or from a host ending an already active wait. Use the observed outcome and existing error rules. Keep evidence of the original value, presentation and decision linked with sensitive content minimized under §6.2.

The reference checkers do not render confirmation or observe a human decision. Static diagnostics, synthetic timing traces and actual renderer or assistive-technology results are separate evidence. Verify the display and input channels on the intended host before making a claim about what people can perceive there.

**确认呈现检查。** 本检查表是非规范性说明，示例以现行 [§6.2 确认规则](../specification/aisop-spec_CN.md#62-sysioconfirm--人类确认-不可侵犯) 为准。检查已有确认界面时，将用户能感知的内容与原操作、相关参数和选项对照。覆盖普通文本、可辨认的从右到左文字和影响字形的字符。另测两个外观相同的不同选项、U+200B 等不可见字符，以及影响显示含义时的 U+202E 等方向覆盖字符。对界面已有的显式标注或无障碍标签，核对含义，并确认仍关联到正确原值和选项。分别比较所呈现内容和实际提交的选项。删字符、去首尾空白或规范化显示文字可能掩盖原值差异。本检查表不规定确认答复的匹配规则。

前后使用同一单调时钟。记录进入确认处理器、呈现就绪并可接收决策、决策到达及存在时的截止。对照轮呈现较慢时，专测原截止等号到达。如果界面改动的目标是保留原有批准范围，比较等待窗口、备用界面或错误路由的变化是否使原本无效的决定变得有效，并单独追查这些差异。覆盖重试的新等待及其独立决定、错误关联到新等待的旧响应，以及先于呈现的非法显式超时。区分确实无法呈现、加载或记录故障、宿主终止已激活的等待，按观察到的结果及现有错误规则核对。依 §6.2 最小化敏感内容，并保留原值、呈现与决定的可追溯关联。

参考检查器不渲染确认，也不观察人的决定。静态诊断、合成时钟轨迹和真实渲染或辅助技术结果是各自独立的证据。对用户实际能感知的内容作出结论前，在目标宿主核实显示和输入通道。

## Reserved JSON Flow node keys

Under [§4.3.1](../specification/aisop-spec.md#431-node-structure), both reference checkers report `AISOP_W_SUBGRAPH_NODE_RESERVED_KEY` for a direct `constraints`, `context_filter`, `join`, `map`, `on_error`, `output_mapping` or `retry_policy` member on a JSON Flow node. This includes JSON Flow graphs in hybrid programs. A direct `execute_mode` still uses `AISOP_W_SUBGRAPH_NODE_EXECUTE_MODE`. Each warning names the original field at `/user/content/aisop/<graph>/<node>/<key>`. Default and strict modes both report these warnings. The warning checks placement without interpreting the value. To configure a function, use its function definition and the existing value rules.

Compare with an intermediate V1.0.0 source snapshot (source-tree SHA-256 `18e4dfcd803542dc42ff30e6b5975a31a6010f42698e7f8c7d655745f27284f8`). Placement warnings alone preserve program acceptance and all prior diagnostics. The references retain the existing treatment of unrelated members and node roles. See the [deferred protocol items](../DEFERRED.md#carried-forward) for remaining nonempty node cases outside the [reserved-only main rule](#reserved-only-main-node-completion-compatibility) and any proposal to make the placement a static error.

## Reserved-only main node completion compatibility

Compare with an intermediate V1.0.0 source snapshot (source-tree SHA-256 `ead55e4b6ecf86f3a238d8f2263c8d73fbb2563c155c62d876dcb3c0a3a4d0ba`). The earlier [§4.3.2](../specification/aisop-spec.md#432-node-type-inference) left a nonempty node with no connection fields without a defined successful outcome. In JSON Flow `main`, a reached node containing only reserved function keys completes its sole live path after the ordinary node succeeds. The path does not gain successors from the misplaced members. Resolve retries and routing under the existing function and graph rules. Static terminal roles and the placement warnings follow their existing rules.

A host that skipped the function or rejected this previously undefined path can use the existing node execution sequence and then complete the graph when no live branch remains and no failure remains to be routed. To author an explicit end in a single path for older hosts, use an empty node object and keep any required function configuration on the function. Review shared-node roles after replacing the object because this can change the static role used by §4.4 rule 11.

The 237 frozen known programs from the November 21 and December 8 baselines contain 25 JSON Flow graphs and no nonempty node without connection fields. This revision changes no checker code or static diagnostics. Controlled execution traces cover the completion boundary and existing failures. Runtime compatibility with earlier hosts is unverified.

## Function configuration outer types

Under §5.2, the default and strict reference checkers report `AISOP_E_SUBGRAPH_SHAPE` at an invalid outer field in a function definition, including an unreferenced function. `output_mapping` requires a string, `constraints` a string or array, and `retry_policy` and `context_filter` objects. This revision checks those outer types. Existing member checks, including `context_filter` include/exclude mutual exclusion, still apply. JSON Flow and hybrid node members keep the placement rules in [§4.3.1](../specification/aisop-spec.md#431-node-structure).

If a program used an invalid outer type, supply the declared type or omit the optional configuration after reviewing the effect. Review any array elements, object members, and referenced names under their own rules. Program-file inputs are JSON. The JavaScript data API leaves proxy-valued object or array configuration opaque, since inspecting it can fail independently of the program's JSON shape.

The comparison uses 237 frozen known programs from the 2026-11-21 and 2026-12-08 baselines. The immediate pre-change source-tree SHA-256 is `2b977a996da3bf89bd9855ba0e939df40170fe757ab4a552e7583fc74c3c0778`. Both reference checkers retained the same 59 passing inputs in each comparable mode, with no changed diagnostics on the frozen cohort. Runtime compatibility with earlier hosts is unverified for this revision.

## Metadata and graph format

Compare the V1.0.0 message structure, `system`/`user` tables and graph-format rules. The message-object and table extension policy does not apply to graph nodes or function configuration. The program `version` is still a required string; the SemVer recommendation does not add a static check. `protocol` and `loading_mode` retain their current rules.

A reached graph uses the existing interpretation of strings as Mermaid and objects as JSON Flow under its declared format. The existing first-use and failure rules still apply. See [ADR-001](../adrs/adr-001-mermaid-as-primary-format.md) for the implementation support declaration. Twenty constructed fixtures retained full ordered diagnostics and applicable entry names in 160 projections. Archived SoulRun SDK 1.0.2 runs in 722 cover both single-format entries and two hybrid call directions; runtime compatibility with earlier hosts is unverified apart from those builds and cases.

## Map path resolution

Compare the V1.0.0 map member type rules and the prior §5.2.3 collection text. That text selected the program's explicit collection source but did not define the path traversal or the time of resolution. A current-run state key is read separately from a visible binding. Subsequent segments read own object members. Re-read the collection on each attempt and use the node failure path without dispatch if the path is invalid or the final value is not an array. Empty arrays keep the successful zero-item behavior. If an older host used a same-name fallback or carried a collection over from an earlier attempt, supply the explicit path and check any retry-dependent workflow.

The reference checkers retain their existing missing or non-string diagnostics. The path traces exercise a JSON-only model rather than program execution in an earlier host. Runtime compatibility with earlier hosts is unverified apart from any tested builds and cases named in these notes.

## Map collection path shape

A function's `map` object requires an `items_path` string under [§5.2.3](../specification/aisop-spec.md#523-map). Both checkers report `AISOP_E_SUBGRAPH_SHAPE` at the `items_path` member if it is missing or has another JSON type. The iterator and other diagnostics are independent. Supply a string identifying the intended collection and verify its interpretation in the target executor. This check establishes only the declared type and presence. It does not resolve the path, read the collection, or certify that an arbitrary string refers to a collection.

The direct comparison baseline is the function configuration outer types revision (source-tree SHA-256 `871c2177480838e9ceeb0bc46cc7401d31861c92bd3f9670570ba401511bb429`). In the 237 known programs frozen for the 2026-11-21 and 2026-12-08 baseline comparison, two function map objects were present and both had an `items_path` string. Compared with the direct baseline, both checkers retained the same passing inputs and ordered diagnostics on the frozen cohort. Runtime compatibility with earlier hosts is unverified for this revision.

## Mermaid role warning

Both static reference checks warn once per node per Mermaid graph at the first comparable explicit process, decision, end, or delegate declaration that conflicts in role or delegate target. Bare references and call-syntax errors do not participate. Independent graphs can reuse node names. Unify the conflicting declarations after checking the intended role or delegate target. The warning preserves parsing and routing.

The map collection path shape revision (source-tree SHA-256 `520eb100f32756144e466bb2bc5a193548a143300403ead28078ddd9e654adf4`) is the direct baseline. The synthetic A cohort contains 5,923 inputs. The warning-only comparison retained all 5,786 passing inputs in both modes, with 137 warnings across 117 inputs per mode. All earlier ordered diagnostics, parsed graph views and projected routes remained identical within each language. In the separate 237-input frozen known-program cohort, both references retained all 59 passing inputs with identical diagnostics. Runtime compatibility with earlier hosts is unverified for this revision.

## Join topology

Compare the prior V1.0.0 JSON Flow rule in §4.3.2, which already used the function configuration and normal incoming edges as the join conditions. Keep every `wait_for` name graph-local. An empty list does not disable a qualifying join, and a list of names does not create a join by itself. If a consumer inferred participants from that list, use the active graph and its actual incoming branches instead.

Twelve targeted graphs, covering absent and present `join`, absent/empty/local/missing `wait_for`, normal versus error edges, and the existing delegation and map conflicts, retain identical ordered diagnostics in the default and optional strict profiles of both reference checkers. This revision changes no checker code. Runtime compatibility with earlier hosts is unverified apart from any tested builds and cases named in these notes.

## Join and context filter member types

If present in a function definition, `join.merge_strategy` requires a string, `join.timeout_seconds` a number, and `context_filter.include` and `context_filter.exclude` arrays of strings. Both reference checkers report `AISOP_E_SUBGRAPH_SHAPE` at the invalid member, including on unreferenced functions. The existing mutual-exclusion diagnostic is separate. Use a value of the declared JSON type or omit the optional member after reviewing the resulting behavior. This check does not resolve the configured join strategy or change timing.

The direct baseline is the Mermaid role warning revision (source-tree SHA-256 `4f130ae1a9307cf8355a9f48dc2e420e294c9821d5dc26c82f60327e427ad81b`). Both modes retain the same 59 accepted programs and complete ordered diagnostics on the 237 frozen known programs. Runtime compatibility with earlier hosts is unverified for this revision.

### Map and retry member types

The reference checkers report `AISOP_E_SUBGRAPH_SHAPE` in default and strict modes at the affected function configuration member. [§5.2.3](../specification/aisop-spec.md#523-map) lists number types for `map.concurrency` and `map.max_items`, and a string type for `map.on_item_error`. [§5.2.5](../specification/aisop-spec.md#525-retry_policy) requires a number at `retry_policy.max_attempts`, and lists a number for `backoff_factor`, a string for `correction_prompt`, and a boolean for `jitter`. Type and required-member checks include unreferenced function definitions. Supply the declared type, or omit an optional member after reviewing the existing behavior. The new checks cover presence and types. Range, runtime scheduling and retry interpretation retain their existing boundaries.

The direct baseline is the join and context filter member types revision, source-tree SHA-256 `f1ec6894e77650e528de93ff3b378e68f62e42855ef01019b69eb1a78903f263`. Across the frozen 237 known inputs, the two map objects and 11 retry policies conform to the checked declarations. The frozen cohort preserves ordered diagnostics and the 59 passing inputs. Runtime compatibility with earlier hosts is unverified.

### Declared error handler target types

For a function without a graph-node occurrence, the references report `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/functions/<function>/on_error/<type>` when the value of `default` or one of the [standard error types](../specification/aisop-spec.md#612-standard-error-types) is present and is not a string. Use a string handler name for a listed key. For functions used by a graph, existing graph-local diagnostics keep their locations and also check custom error types. The added shape check does not resolve a target for a function with no graph-node occurrence or assign meanings to consumer-specific entries.

The direct baseline is the map and retry member types revision, source-tree SHA-256 `b26bb2a6d12a768f30e6949cd8df2c8cdb5fa6e66df1f800786ac8b7330bb9ae`. In 237 frozen inputs, all 89 occurrences of these declared handler keys already have string values. Five previously rejected inputs contain 150 non-string values under other keys. The ordered diagnostics for the frozen cohort and its 59 passing inputs are preserved. Runtime compatibility with earlier hosts is unverified.

### Map concurrency ceiling

In default and strict modes, the reference checkers report `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/functions/<function>/map/concurrency` when a numeric value exceeds the maximum of 10 in [§5.2.3](../specification/aisop-spec.md#523-map). This includes unreferenced functions. Supply a number at or below 10, or omit the optional member to use the declared default of 1. Existing type diagnostics remain in effect. Runtime scheduling requires executor evidence.

The direct baseline is the declared error handler target types revision, source-tree SHA-256 `953eb43cb10131cce558151109a5aa4deb5124953ae40cd0334c4f4b6718ad83`. The two map configurations in the 237 frozen inputs use 3 and 2. The cohort preserves ordered diagnostics and the 59 passing inputs. Runtime compatibility with earlier hosts is unverified.

### Terminal roles in the shared-node warning

Both references recognize empty JSON Flow objects and circular Mermaid nodes as terminal when evaluating the shared-node warning in §4.4 rule 11. An unclassified terminal role may require a partial-parse warning when the entry and terminal exemptions cannot be established. This text describes the existing reference check and makes no assertion about runtime branch termination.

## December 2026 retrospective clarifications

The December 9 documentation correction compares with the December 8 confirmation-runtime source tree. The preceding English specification in that baseline has SHA-256 `1aa50d55e5c035ee1737dd3b992744e30b45b8ac7781bae6e3bdc258a2e38302` and its Chinese counterpart has SHA-256 `2cad91394b04886e855563b0310ce8328039d665e0aef1ad21a3433d985eeb9e`. The corrections below record clarifications already present in those specifications. Earlier executor behavior remains unverified apart from the observations stated here.

| Clarification | Comparison and migration |
| --- | --- |
| [Expression strings](../specification/aisop-spec.md#611-expression-engine) | The earlier phrase “Raw source control characters are invalid” was replaced with an explicit rule for unescaped U+0000–U+001F inside a quoted expression string. Use supported Unicode escapes for control data. The reference probes above compare raw and escaped endpoint values and selected C1 characters. |
| [Map concurrency](../specification/aisop-spec.md#523-map) | The §5.2 overview previously said “Iterate over a collection in parallel.” The more specific §5.2.3 rule already states default concurrency one and ceiling ten. Hosts and programs should follow the configured concurrency. Static comparisons cover reference diagnostics, while actual scheduling remains an executor check. |
| [Error-only node in an ordinary JSON Flow main graph](../specification/aisop-spec.md#433-error-routing) | The preceding text specified final-failure routing and left successful completion of this node shape unstated. In an ordinary `main` graph without concurrent branches, execute the node's steps and complete the graph on success. Keep the ordinary error routing on final failure. Hosts that reject this shape or treat it as an immediate end should check both paths. This clarification covers that ordinary graph case. |
| [Assertion and state read blocking](../specification/aisop-spec.md#61-overview) | The preceding ordinary blocking row omitted `sys.assert` and `sys.state.get`. The assertion revision classifies its wait as ordinary blocking. Isolated host observations covered the assertion path but found a gap in how ordinary evaluation failures were reported. The later state-read revision covers the reached, enabled state read. Its separate observed case used the same owner and read back the state before advancing. Check both calls on the intended executor, including the assertion failure path and the relevant state binding. |

## Comparing the Python and JavaScript references

Compare acceptance and ordered diagnostics with the same input, checker options and resolver behavior. Record diagnostic code, severity, location and order. Record parser depth or resource failures separately because environment limits can differ between the [Python](python/README.md) and [JavaScript](javascript/README.md) references.

Compare returned data, inspection views and generated text within the same language when checking changes between revisions. Across languages, these outputs can differ even when acceptance and diagnostics agree. The [system-call parse example](#static-behavior-and-public-diagnostics) shows one public helper difference. In the [December comparison](#december-static-reference-checks), the same 45 of 5,923 frozen documents showed differences in their low-level graph views in both the 2026-11-21 baseline and the December reference pair. Their static acceptance and ordered diagnostics agreed across the two languages. The count describes that frozen corpus and comparison, with executor behavior outside its scope.

## Static validation migration

These notes cover the static reference checkers for **V1.0.0 — 2026-11-21 Revision**. The historical comparisons below keep their original baselines.

- **Top-level instruction.** Use `RUN aisop.main`. The reference checkers continue to accept the existing leading and trailing W whitespace. A different target, extra syntax, unsupported whitespace, or a missing or non-string instruction is reported as `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/instruction`.
- **Map configuration and iterator.** A function can omit `map`. When provided, a value such as `null`, an array, or a string produces `AISOP_E_SUBGRAPH_SHAPE` at `/user/content/functions/<function>/map`. Within a map object, a missing iterator, a non-string or invalid iterator name, or an iterator name absent from `functions` produces the same code at `/user/content/functions/<function>/map/iterator`. Put the logic in a function declared in `functions` and reference its valid name. A graph with the same name in `aisop` is not a function declaration, and an inline object is not an iterator name. Coverage of `items_path` and `on_item_error` is outside this check.
- **Mermaid routes.** For the same graph and source node, different targets on a single conditional label or error outlet produce `AISOP_E_SUBGRAPH_ROUTE_CONFLICT` at the first declaration with a different target for that outlet. Unsupported lines may produce a partial-parse warning. They supply no routing evidence and do not suppress conflicts established by fully parsed lines. Choose one correct target for an outlet. Use distinct conditional labels only for genuinely different conditions. Same-target repetitions, normal parallel forks, and low-level parse views retain their existing behavior.
- **JSON Flow `next`.** The field can be omitted and has no default. An explicit array must be nonempty and contain distinct valid node names declared in the graph. An empty array produces `AISOP_E_SUBGRAPH_SHAPE` at the node's `/next` path. The first repeated valid local target produces the same code at `/next/<original zero-based index>`. Existing diagnostics for invalid targets are preserved. Validation reports errors without sorting, deduplicating, or supplying targets. Array order determines the declared target order. Parallel branches may complete in a different order. Omit the field where no direct successor is intended, or use distinct nodes or an explicit loop to model required repeated work. These checks apply to JSON Flow graphs in `hybrid` programs and still apply when another field takes precedence in node type inference. These JSON Flow `next` checks do not apply to Mermaid graphs, including Mermaid graphs in `hybrid` programs.

The `load()` entry point checks strict file input before static validation. The `check()` entry point reports static diagnostics. Low-level parsing and node-listing helpers provide inspection views. These reference checks do not execute the program. Compatibility with earlier host execution remains unverified.

## December static reference checks

These notes record static checks on the 2026-12-07 reference snapshot. The [2026-12-09 Revision](../CHANGELOG.md#v100--2026-12-09-revision) consolidates the December changes. Each comparison retains its original baseline.

In default mode, each reference was compared with its counterpart in the 2026-11-21 Revision (commit `b6a7485273a7e9b4a950a73225ba99d857c66e4a`) on Windows. The comparison used 5,923 frozen documents, 237 distinct programs, 143 system-call fixtures, 1,003 targeted `execute_mode` samples, and the six bundled example paths. Within each language, the compared parsing and node-listing views, ordered diagnostics, acceptance, and applicable file-load results agreed, except for 901 additional `AISOP_W_SUBGRAPH_NODE_EXECUTE_MODE` warnings in the targeted samples. The compared default CLI outputs for the bundled examples also agreed.

- **Mermaid entry and partial parsing.** The reference checkers preserve the first occurrence of each node name, including a bare endpoint whose shape is declared later. An unsupported line adds no node or edge to their parsed views. If such a line precedes the first parsed node, the entry roles for that graph remain unknown to the checkers. For a name shared across graphs, the checkers first apply the all-entry and all-terminal exemptions from §4.4 rule 11. If neither exemption can be established, they report `AISOP_W_SUBGRAPH_NODE_REUSE` when all roles are known and `AISOP_W_SUBGRAPH_PARSE_PARTIAL` when a role is unknown. In either case the shared-node warning is at `/user/content/aisop/node_reuse/<name>`, separately from any unsupported-line warning.
- **Mermaid ordinary edges.** The references deduplicate repeated targets from the same source and retain first-occurrence order. Conditional and error routes retain their existing checks. The structural suite covers short lists, larger target groups, shared destinations and a fixed-size grouped graph. Elapsed time and peak memory depend on the input and environment. Record them separately from structural agreement when qualifying a deployment.
- **JSON Flow dispatch mode.** Put `execute_mode` in the function definition, such as `functions.review.execute_mode`. A direct field on a JSON Flow node reports `AISOP_W_SUBGRAPH_NODE_EXECUTE_MODE` at `/user/content/aisop/<graph>/<node>/execute_mode`. This warning alone allows `validate()` and `load()` to succeed. A malformed mode at its valid function location still has its existing diagnostic.

- **Context filtering.** A function `context_filter` that contains both `include` and `exclude` reports `AISOP_E_SUBGRAPH_SHAPE` in the reference checkers. This applies even when the lists are empty or the function is unused. Choose one key. This diagnostic applies in both default and strict SYS modes.

## Scope of the December comparisons

- **Context filtering.** The frozen default projections listed above showed no newly rejected inputs after adding the mutual-exclusion check. The constructed cases with both keys supplied were rejected in default and strict modes.
- **Mermaid entry.** The December 8 comparison covered 10 constructed cases and 298 archived graphs. It identified 24 cases in which the first node name differed from the first node with a declared shape. Two of those cases passed the default static checks.
- **Evidence boundary.** Counts for distinct known programs exclude synthetic matrices, fixtures, and targeted samples. Runtime compatibility with earlier executors remains unverified beyond the tested builds and cases described in [host behavior and migration](#host-behavior-and-migration).

## Registered whole-call admission

Compare this dated revision against the loading and first-use revision (source-tree SHA-256 `11f76dd63ccd4be8f02b6bbb7fe2fc064b7d996701a768cb433b95b25c51e628`). Both references keep the same 59 default accepts in the 237 frozen known programs. The default profile adds 34 syntax diagnostics across 10 already rejected inputs. Strict projections remain identical. Constructed malformed statements may newly fail at the function step. Use a complete registered call and place comments in a separate step. Existing runtime rules for valid confirmations still apply. These static findings do not establish host presentation, timing, decision handling or protected dispatch.

## String selection matching

Compare the V1.0.0 selection option lists revision. It preserves invalid final submission and duplicate-option behavior; matching rules for string values were unspecified. An otherwise valid string choice and a string option match only on identical decoded Unicode scalar sequences. A host that previously normalized case, space, or Unicode spelling should match the selected value exactly. An interface may still associate a choice identifier with its actual value before the comparison. An invalid final submission follows the existing `invalid_choice` path. Confirmation decisions and comparisons involving other option value types keep their existing scope.

The model covers exact values, Unicode combining forms, decoded escapes, and identifier resolution. Runtime compatibility with earlier hosts is unverified apart from named builds and cases in these notes.

## Boolean and null selection matching

Compare with the accepted local V1.0.0 source tree `ead55e4b6ecf86f3a238d8f2263c8d73fbb2563c155c62d876dcb3c0a3a4d0ba`. The earlier [string selection matching](#string-selection-matching) rule remains in effect. [§6.3](../specification/aisop-spec.md#63-other-sysio-calls) also matches booleans by value and `null` with `null`. Check a mixed option list in both orders. A defined match is sufficient. A list that has no defined match and contains a pair whose comparison remains unspecified requires separate host evidence before concluding that the choice is invalid.

When the interface submits an identifier, resolve it against the current wait before comparing its option value. Use otherwise valid submissions of boolean values and of `null` to check the new comparisons. Check selected `null` with `->` separately from an interaction that has no final submission or ends without a binding. A display string such as `"false"` carries no implied boolean conversion under these rules. That revision left cross-type, numeric and container comparisons unspecified. See [numeric selection matching](#numeric-selection-matching) for the later rule for two numbers. Keep these checks separate from confirmation and from the [§6.11](../specification/aisop-spec.md#611-expression-engine) expression operators.

The reference checkers validate the call syntax. Synthetic traces cover the added comparison and binding rules. Earlier host behavior is unverified for this revision.

## Numeric selection matching

Compare with the accepted local V1.0.0 source tree `1743c4974385f351b2be4467c3c188e950613c2e9d04ad71ca91a9be1ee5d38e`. Under [§6.3](../specification/aisop-spec.md#63-other-sysio-calls), compare two numbers by their decoded binary64 values within §1's finite magnitude bound. Decimal spellings can decode to the same number. Include a small positive or negative literal that rounds to zero, an adjacent nonzero subnormal, adjacent decoded finite values, and the safe magnitude bound after rounding. Positive and negative zero match each other. The rule gives no tie-break between distinct options that compare equal and does not prescribe a zero sign for a result binding.

Resolve a submitted option identifier against the current wait before comparing its value. Compare the typed operands directly. In a mixed list, a defined match suffices. A remaining comparison between different types or involving an array or object stays unspecified. Test a textual `"1"` and boolean `true` alongside the number `1` without applying numeric coercion in this comparison. An out-of-domain number does not enter this comparison. Follow the existing domain and input rules for rejecting an invalid program file or handling runtime input. This revision adds no reason value for a failure outside its comparison scope.

The reference checkers do not execute the comparison. Synthetic traces cover the parsed boundaries, mixed options and identifier mapping. Earlier host behavior is unverified for this revision.

## Selection option compatibility

Compare with the intermediate V1.0.0 [confirmation runtime update](#confirmation-runtime-compatibility). For a `sys.io.select` call that would otherwise reach the selection interaction, repeated option items alone do not cause rejection or prevent the interaction. A final submission outside the valid options still raises `input_unavailable` with reason `invalid_choice`; an explicit empty list still has no valid final submission. This revision does not define presentation order or deduplication.

The reference suites require zero diagnostics in the default and optional strict profiles for duplicate options in `sys.io.confirm` and `sys.io.select`, and for empty option lists in both calls. These constructed static checks do not establish execution or interaction behavior in a host. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Mermaid circular end successor compatibility

Compare with the V1.0.0 JavaScript test runner status revision. Previously §4.2.1 called the circle an end that terminates the task, while §5.3 applied the success-route selection rule to a node with Mermaid labeled arrows. For an unambiguous circular end in a fully supported Mermaid graph, follow the end role after successful steps and applicable output validation. Do not select its normal or conditional outgoing edges. Use a decision or process node followed by a separate circle when a successor must execute. Existing static checks continue to include those declared edges. If a step fails, apply ordinary retry and final failure routing, including an applicable error edge. The scope of explicit end nodes in parallel branches and roles in partially parsed graphs stays open.

The frozen 237 known programs include 298 Mermaid graphs, of which 284 are fully supported under the reference parser. None of those graphs declares an unambiguous circle with a normal or conditional successor. The 59 default accepted programs remain the same. Ten constructed static examples compare complete diagnostics and the exposed circle view, and abstract execution traces check the class of outcome. They do not run a graph or establish its runtime reachability. Earlier-host compatibility is unverified apart from tested cases and builds named in these notes.

## Mermaid successful path compatibility

Compare with the V1.0.0 iterator retry routing revision. The earlier Mermaid rectangle description did not determine how a successful branch continues when it has no normal or conditional successor. In a graph entirely within the supported subset, a rectangle with an unambiguous process or delegate role completes its applicable behavior and output validation before ending only that branch. A waiting join records termination rather than a product. Other branches remain live, and the graph completes only when no live branch or unrouted failure remains. A dashed error route is used only on final failure under the existing priority and retry rules.

A host that stopped live siblings when such a rectangle succeeded must preserve them. Add an explicit normal or conditional edge to represent an intended successor. A rectangle covered by this rule does not acquire circle behavior or a new static node classification. Bare-name nodes, explicit end nodes, uncertain roles and partially parsed graphs remain outside the clarification. Reference projections and controlled path models do not establish behavior in older executor builds. Runtime compatibility with earlier hosts is unverified apart from any tested builds and cases named in these notes.

## Join results and path compatibility

The comparison baseline is the intermediate V1.0.0 [confirmation runtime update](#confirmation-runtime-compatibility). When a successful JSON Flow `error`, `delegate_to` or `wait_for` node has neither `next` nor `branches`, its current path ends after the applicable node behavior. A run with another live branch continues. A join waiting for that path treats the terminal state as termination. Executors that previously ended the entire graph at such a node should preserve live sibling branches. Explicit `next` or `branches` still uses the existing routing rules.

`array` follows the producing fork's declared target order when known, with the valid-arrival fallback when no unique producing fork is known. Under `first`, the first valid business result completes the join, with tied arrivals resolved by branch order. A host that waited for all branches under `first` may resume sooner, while branch cancellation remains the host's responsibility. Preserve the existing strict deadline and same-instance retry rules. Treat explicit `null` as a business result and keep absent output and synthetic timeout entries distinct. A non-object business result supplied to `merge` now reaches the existing `join_merge_conflict` route. Use `array` to retain non-object branch outputs, or emit an object if merging is intended.

Frozen semantic traces cover the declared and fallback orders, tied arrivals, the deadline boundary, terminal paths, `null`, missing output, and failed merge publication. The reference checkers do not execute these behaviors. Runtime compatibility with earlier hosts is unverified apart from the tested builds and cases named in these notes.

## Confirmed signal termination compatibility

Compare this revision with the accepted local V1.0.0 worktree (baseline acceptance record SHA-256 `843c4595e7f1962cbb0a5fcb6c99fc5467b5778c144553f2bd07f40dcbd91e44`). The applicable host or consumer protocol contract retains its defined outcomes for completions without a known final numeric exit status. A host already providing the same-node, handle-filtered wait applies `command_error` at that wait if it receives a matching completion that confirms a signal terminated the process, a final numeric exit status is unavailable, and the contract defines no outcome for that completion. Update such an unspecified path to use the existing wait-step error route without a return binding.

Known numeric statuses retain their existing interpretation. Signal identifiers and reports that a signal was sent leave the terminal cause unestablished on their own. Signal reporting and representation remain host capabilities. An expired, denied or otherwise failed wait keeps its existing failure, and a previously successful launch stays successful. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Background process exit compatibility

Compare this revision with the accepted local V1.0.0 worktree after the December background launch and completion rules (baseline acceptance record SHA-256 `078e5a615975e00745c783d8006b59d66e2d254112b4ecc1f050084d7c7c99bc`). When a host already provides the handle-filtered `process_done` wait, and that wait receives the host’s matching completion for the process in the same node execution, a known numeric final status 0 keeps the usual event result; a known non-zero final status raises the existing `command_error` at the wait. Hosts that previously returned a successful event result for that non-zero status should route it through the existing wait-step error rules. The original successful launch stays successful.

Program-emitted events named `process_done` do not establish process completion under this rule. A failed or expired wait follows its existing failure path. The numeric-status revision left a simultaneous delivery and expiry to the host. The later [matched process completion deadline rule](#matched-process-completion-deadline-compatibility) defines the established tie in a still-pending supported wait. The numeric exit rule applies to a matching completion received under the applicable wait rules. This numeric-status revision left missing final numeric statuses to the applicable host or consumer protocol contract. The later [confirmed signal termination rule](#confirmed-signal-termination-compatibility) gives a fallback for a confirmed signal termination when that contract defines no outcome. Permission and approval remain prerequisites under the existing runtime rules. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Sequential state read compatibility

Compare with the accepted local V1.0.0 baseline (acceptance record SHA-256 `d30e8d335c127c456080bebf692bae5abe68b19538536257b65f7c0d5396e38b`). For an authorized successful read of the same exact key and the same state scope on the same path in one run, after a successful `sys.state.set` and with no intervening modification or restoration, `sys.state.get` returns the stored value. An enqueue acknowledgment alone leaves the write pending. Apply existing permissions, failure and retry rules where applicable. This rule concerns the value actually stored. Hosts retain their existing state scope resolution, missing-key policy and scheduling outside that path.

One program in the 237-program frozen corpus, B0003, contains one direct `sys.state.set` step and one direct `sys.state.get` step. The calls address `deploy_completed`, and the declared `deploy --> verify` edge places the write in the predecessor and the read in the successor. This is static evidence of the intended sequence. The complete ordered diagnostics are unchanged in both profiles of each reference checker. The ordered cases for a single key use controlled model observations. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Checkpoint restoration compatibility

Compare with the accepted local V1.0.0 baseline (acceptance record SHA-256 `bdba2880c838ccfbc7543f74b7082fddb9e60f3575e94666b74f6c41a567446b`). If a host continued the calling path while a permitted restoration was pending, wait for the restoration outcome. Transfer execution to the next step at the saved position on success. Apply existing retry and error routing when applicable. The §6.1 table leaves `sys.state.load` unclassified. Permission, explicit request, checkpoint data, host storage behavior, and scheduling outside the calling path remain governed by their existing rules.

The 237-program frozen corpus has zero direct `sys.state.load` steps. Its complete ordered diagnostics are unchanged in both profiles of each reference checker. Targeted static fixtures exercise direct calls, adjacent steps and earlier syntax failures. Controlled model traces check pending, transfer and failure behavior. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## State save blocking compatibility

Compare with the accepted local V1.0.0 worktree (baseline acceptance record SHA-256 `98a70302be71c391a2dde7be2cb393500e8a3bceb2f6bd2e689c9ac6048bb62a`). If an executor previously scheduled a following step or node after queuing a `sys.state.save` request while the checkpoint save outcome was still pending, wait for that outcome before that continuation. Apply the existing retry and error routes on failure. Runnable siblings retain their existing scheduling rules. The existing checkpoint payload and storage contract retain their scope.

The 237-program frozen corpus has one direct `sys.state.save` step, in B0003. It retains zero diagnostics in both profiles of each reference checker, and the complete ordered projections are unchanged. The corpus contains no direct `sys.state.load` step. These results describe static checking.

Authorized `sys.state.load` still restores from the step after the saved checkpoint position under its existing contract. The blocking table leaves restoration unclassified. Cross-branch visibility, overlapping writes, storage durability and state error types retain their existing scope. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## State set blocking compatibility

Compare with the accepted local V1.0.0 worktree (baseline acceptance record SHA-256 `09d0a0e4b1e80d9dd8395dcfebb79224116b11ad1cfaba26a22fa6167fe7bc22`). If an executor previously scheduled a following step or node while the `sys.state.set` call on that path was still pending, wait for the call's outcome before that continuation. Apply existing error and retry routing on failure. Runnable sibling paths remain subject to existing scheduling rules. Cross-branch visibility, overlapping writes and durability retain their existing scope.

In the 237-program frozen corpus, B0003 was the sole program with a direct `sys.state.set` step. It retained zero diagnostics in both profiles of each reference checker. The full ordered projections were unchanged. These results describe static checking.

The existing checkpoint and restoration rules still apply to `sys.state.save` and `sys.state.load`. Error types, authorization and scheduling outside the calling path retain their earlier scope. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Background launch and completion compatibility

Compare with the intermediate V1.0.0 [confirmation runtime update](#confirmation-runtime-compatibility). A failed attempted `sys.run.bg` launch raises the existing `command_error` before publishing a process handle. Once the handle is returned, the launch outcome stays successful. Executors that delayed or revised that call's outcome based on eventual process completion should settle it when the handle is returned. The runtime approval rules of §6.2 continue to apply.

An executor already offering the handle-filtered `process_done` wait makes a prior matching completion immediately available to a later wait for that handle in the same node execution. Hosts that previously dropped the matching completion at wait setup or on an immediately expiring timeout should preserve access to that completion. Other pre-wait event retention remains a host capability. Event wait errors and the downstream interpretation of a reported non-zero exit retain their existing scope.

The Python and JavaScript reference checkers continue to validate static syntax. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Conditional route compatibility

The earlier V1.0.0 rules listed graph labels and post-delegate evaluation but left ambiguous matching and the missing-selection outcome open. Compare exact code points of the already parsed label. A selected label takes its route alone. If no declared label matches, use the ordered `next` targets when present. More than one selected declared label, or no match and no `next`, fails the node attempt without a mapped write. Preserve an earlier binding; use existing node retries, the default error handler or the graph error edge. The revision adds no standard error type. Split a combined side path and continuation into an explicit next fork if both should run.

The isolated candidate compared 24 reference projections and 17 conditional-route model traces. Those traces cover syntax and specified outputs; they do not establish performance or host implementation coverage. Runtime compatibility with earlier hosts is unverified apart from any tested builds and cases named in these notes.

## Fallback join membership

Compare the V1.0.0 join branch association revision. It kept an existing association stable and specified a time origin when a producing fork could not be identified, leaving the waiting set and new-instance eligibility open. In that case a valid unassociated arrival forms a sealed instance for its own branch, retaining its identity on continuation. An older host that grouped branches without a known producing activation may now resume its successor once per separate instance. Use an identifiable fork when the program intends one shared aggregate. Existing known-fork joins, strictly earlier arrivals and retry boundaries remain applicable.

A reachability-only grouping can wait for another branch blocked on an event emitted only by this join's continuation. The model covers that counterexample as well as loops, simultaneous arrivals and attempts to rebind a late branch. Runtime compatibility with earlier hosts is unverified apart from builds and cases named in these notes.

## Join branch association compatibility

Compare with the V1.0.0 deferred-topic revision that follows the join membership revision. Within a graph call, record the association of each branch separately for each join node. Establish it before awaiting the branch or counting its arrival. When the wait ends, retain the association until the graph call ends. An arrival that is late for its associated instance cannot start or count toward a second instance with a later deadline. A host that previously reclassified an expired arrival under another instance should use the existing association before applying the receiving instance's time checks. Different join nodes, fresh fork branch identities and separate graph calls retain independent scopes. This outcome does not require a particular storage format.

A fallback instance may only use a valid arrival associated with it for its clock origin. That revision left membership selection open when no producing fork could be uniquely identified. The later [fallback join membership](#fallback-join-membership) rule defines new fallback openings and preserves existing associations. Deterministic model traces cover old and new deadlines, early completion, retry and loops, nested branches, and separate calls. Runtime compatibility with earlier hosts is unverified apart from the tested builds and cases named in these notes.

## Join membership compatibility

The comparison baseline is the intermediate V1.0.0 [confirmation runtime update](#confirmation-runtime-compatibility). The reference checkers already count distinct normal sources and disregard routing errors when evaluating active joins. Each fork target starts a separate branch. When a join has a uniquely identified producing fork, its wait follows the still-reachable branches of that fork in the same graph call. A host that previously mixed distinct call or activation identities should preserve them separately. A path that continues from the completed join continues the branch that produced the fork. Existing rules for late arrival, deadlines and same-instance retries still apply.

Controlled membership traces distinguish forks, nested branches, graph calls, repeated arrivals, and completed instances. These are model traces, not executor runs. This revision leaves overlapping fallback membership without a uniquely identified producing fork outside its new membership rule. Runtime compatibility with earlier hosts is unverified apart from the tested builds and cases named in these notes.

## Iterator error-routing cross-references

Compare with the December 9 V1.0.0 retry-route revision. The older §6.12 summary called `retry_policy` node-scoped and named only node output as a source of `output_mapping_error`. The corrected references point to the already-defined map item policy and graph-node routing. Check that a final item failure reaches the enclosing map first and that only a failed enclosing graph-node attempt uses its own graph handlers. Reference checks and runtime requirements remain unchanged. Runtime compatibility with earlier builds has the same scope as the [iterator policy](#map-iterator-policy-compatibility) and [output mapping](#iterator-output-mapping) notes.

## Map iterator policy compatibility

Compare with the intermediate V1.0.0 source snapshot after the iterator mapping and retry-rounding clarifications (source-tree SHA-256 `31620345b29d7c378724718bbf5b6684c30a790c7049608cf20d97a9b1547de5`). A reached iterator invocation now applies its own declared mode and retry policy to the item. A host that ignored either declaration must honor it. An unsupported declared mode follows the existing stop rule and is not an item outcome. A final item error reaches the enclosing map's `on_item_error`; the iterator invocation itself does not resolve graph-node `on_error` targets. A host that jumped directly to such a target or retried all siblings for a local retry changes its result. To route a failed enclosing map, use `on_item_error: "fail"` and the enclosing graph node's handler. A program needing per-item graph handlers can call an explicit subgraph containing those handlers. An item retry maintains its input position and filter scope, and any confirmation reached again requires a fresh decision. Reference checkers retain their static acceptance rules. Runtime compatibility with earlier hosts remains unverified apart from tested builds and cases identified in these notes.

## Map item policy compatibility

Compare the V1.0.0 iterator policy revision. It defined the handling of final item failures under the enclosing map's policy, leaving other `on_item_error` strings without a portable fallback. Use exact matching for the three standard values. A defined host or consumer policy for a different string still applies. Without one, preserve the item failure and follow `fail`; never silently continue as if the item had succeeded. An empty collection and a map whose items succeed still use the normal success rules. Existing value-type diagnostics are unchanged.

The frozen 237-program survey checks declared maps directly; the static checkers and deterministic policy traces cover distinct behaviors. Runtime compatibility with earlier hosts is unverified apart from named builds and cases in these notes.

## Iterator output mapping

Compare the V1.0.0 explicit mapping and map-item failure rules. Under [§5.2.7](../specification/aisop-spec.md#527-output_mapping), a map iterator that declares `output_mapping` validates each invocation's explicit output after successful behavior and steps and before storing. A missing or ambiguous explicit output uses the existing `output_mapping_error` reason. A failed check leaves any prior binding intact. If that is the invocation's final outcome, the enclosing map applies its `on_item_error` policy. A host that ignored a declared iterator mapping, reported `no_value` for a missing mapped output, or kept successful mappings solely within an item changes its result. Use the existing outer `skip`, `collect` or `fail` policy for final item failures. Keep explicit pass-through and filters for values read after the map, and separately verify any iterator-local policy on the intended host.

The reference checkers retain their static acceptance rules. Fourteen deterministic model cases cover per-item mapping, validation failure, and enclosing policy. Runtime compatibility with earlier hosts is unverified apart from any tested builds and cases named in these notes.

## Retry timer capacity

Compare the retry rounding revision. It defines the numerical minimum and forbids starting too soon; the scheduling failure path for a valid minimum was open. A finite valid duration can exceed what one timer can represent. A host can meet it through multiple waits. When it cannot establish the minimum, apply the existing host or consumer failure rule for that inability, if present. In its absence, report the original failure as final once no retry remains pending. A stopped run still follows its own rules. A host that silently clamps a valid minimum to a shorter delay must preserve the full minimum or follow the scheduling failure path. Neither numeric field acceptance nor the number or duration of supported timers is standardized here.

The deterministic scheduler model exercises short and segmented waits, capacity failure, a pending retry, and a whole-run stop. Runtime compatibility with earlier hosts is unverified apart from named builds and cases in these notes.

## Retry delay numeric boundary

Compare the V1.0.0 retry backoff and mapped outputs revision. It defined an exponent and jitter, leaving an invalid computed delay without an outcome. This revision accepts the same JSON values and defines only the behavior when a retry is otherwise due. If the base or the sum including selected jitter falls outside the nonnegative finite binary64 range, preserve the original failure and follow its final failure route. Hosts that retried immediately, clamped the value or raised a different error for an invalid delay should follow that route instead. Zero remains valid. A retry on a coarser clock must wait long enough to meet a positive minimum. Apply the range check before arithmetic or timer rounding. An executor whose floating-point power operation underflows to zero still honors the positive mathematical minimum when scheduling. Host timer capacity for valid delays remains outside this clarification.

Fifteen deterministic arithmetic and routing traces cover the boundary, including an in-range base whose jittered minimum is out of range. These are model traces. Runtime compatibility with earlier hosts is unverified apart from any tested builds and cases named in these notes.

## Retry and mapped-output compatibility

Compare with the intermediate V1.0.0 [confirmation runtime update](#confirmation-runtime-compatibility). The former equality `wait = factor^attempt seconds` conflicted with adding jitter. Use the new minimum `factor^n` from failure time, with the first failed attempt counted as 1. When jitter is enabled, add 0 to 50% of that same base. A host that used attempt 0, used the next attempt's number, or scheduled before the minimum should update its scheduler. With no `backoff_factor`, the policy sets no minimum. These changes use the existing numeric field types, the stated concurrency limit and the existing acceptance of retry-policy inputs.

For an authorized successful explicit `output_mapping`, store one whole value in place of the previous value under the same key. Hosts that merged values from two mapped writes or raised an error just because the key was already present should store one complete value. Where writes overlap or their order is unspecified, the winner stays unspecified. Existing input scope, validation, node error routing and retry rules apply to the writes.

The Python and JavaScript reference checkers continue to validate static shape. Runtime compatibility with earlier hosts is unverified, apart from any tested builds and cases named in these notes.

## Matched process completion deadline compatibility

Compare with an intermediate V1.0.0 source snapshot (source-tree SHA-256 `1743c4974385f351b2be4467c3c188e950613c2e9d04ad71ca91a9be1ee5d38e`). [§6.8](../specification/aisop-spec.md#68-other-system-calls) keeps access to a matching completion that occurred before this wait began, including for an immediately expiring wait. For a still-pending supported wait for the handle in the same node execution, establish the actual deadline and the otherwise valid delivery time to that wait on a common time basis. Equality uses the existing expiry outcome, without receiving the tied completion as the wait result. A reported process exit time is distinct from valid delivery to the wait.

An executor that consumed the delivery at equality or settled the wait according to callback order now uses the existing wait-expiry path for that established tie. Keep earlier terminal outcomes and choose the expiry outcome before applying the numeric-exit or confirmed-signal result clauses. Keep the established process launch outcome. Where a program needs the completion rather than the expiry outcome, allow more wait time using an allowed value of the host, or handle the wait expiry through the applicable existing error path.

The known-program comparison uses the 237 frozen programs of the November 21 and December 8 baselines. Static checkers keep their prior acceptance and diagnostics. Controlled traces compare both notice orders and preserve pre-wait completions, including immediate expiry. Runtime compatibility with earlier hosts is unverified.

## Command deadline equality

Compare the V1.0.0 command timeout clarification. It defined non-zero exit before the deadline and timeout before exit. This revision defines equality as `command_timeout`, with no return binding. The exit time, when established, is compared independently of notification handling order. A host that took success or `command_error` for an equal-time exit should use the existing timeout route. The change leaves event waits, accepted deadline values and process lifetime under their respective contracts.

Deterministic traces exercise exit before, at and after the deadline with opposite notification orders. These comparisons use exit times established before settlement and do not reopen an already settled attempt. Runtime compatibility with earlier hosts is unverified apart from named builds and cases in these notes.

## Confirmation runtime compatibility

Use the accepted local V1.0.0 worktree as this batch's immediate baseline (local acceptance record SHA-256 `b12bb37e2a15229b25862a517733707768840b356c161d2264d4e0670da3d2ce`). The default and strict reference implementations remain byte-for-byte identical to that baseline. An explicit `timeout` is resolved before presentation under §6.2. For no declared wait deadline, omit the argument. Route a host-specific argument failure through the declared handler or default error edge. After a confirmation failure, performing the same protected operation requires a fresh explicit human approval covering that operation and its relevant parameters, including when the failure path enters another graph or retries. The reference checkers keep the same 59 default accepts and identical diagnostics in both profiles for the 237 frozen known programs from the registered whole-call admission comparison. This establishes static compatibility for that cohort. Runtime regressions use controlled nonproduction outcomes and leave compatibility with earlier hosts unverified. Follow the runtime migration and evidence steps under [host behavior and migration](#host-behavior-and-migration).


## Optional strict SYS call checks

Use `--strict-sys-calls` to check system-call syntax before file inspection or prompt generation. The CLI recognizes the option only as its first argument. A later occurrence produces usage exit status 2 before loading the program unless it is the input immediately after `--prompt`. In strict mode, the value immediately after `--prompt` is input text, even if it is the literal `--test`. Extra arguments outside the accepted strict command forms or an empty file path produce usage exit status 2 before loading the program.

In Python, pass `strict_sys_calls=True` to `check()`, `validate()`, or `load()`. In JavaScript, pass `{strictSysCalls: true}` as the fourth argument to `check()`, as in `check(program, null, false, {strictSysCalls: true})`, or as the second argument to `validate()` or `load()`. For these strict option fields, only the actual boolean `True` in Python or `true` in JavaScript enables the checks. Other values, including `1` and `"yes"`, keep default checks.

Recognized calls use an ASCII result receiver matching `[A-Za-z_][A-Za-z0-9_]*`, with `null`, `true` and `false` reserved. Optional arrows remain optional. The checker rejects identifiable empty argument slots, missing separators between simple arguments, missing values in named slots and repeated identifiable named arguments. For example, `sys.io.confirm('Review', timeout=2, timeout=3)` reports `AISOP_E_SUBGRAPH_CALL_SYNTAX` at the function step. Names are case-sensitive. These checks cover definite syntax and leave opaque argument forms to the executor's contract. The low-level `parse_sys_call` and `parseSysCall` inspection helpers keep their existing behavior.

Both modes report `AISOP_E_SUBGRAPH_CALL_SYNTAX` at the function step for a clearly identified registered call with a missing opening parenthesis, unclosed or mismatched argument delimiters, text after its matching closing parenthesis except for the optional receiver binding, a missing receiver after `->`, or W within a receiver. Strict mode additionally checks the portable receiver form, selected outer argument syntax, duplicate names and unquoted U+2028 or U+2029. A quoted U+2028 or U+2029, an empty argument list and a single trailing comma after a valid argument do not by themselves produce a strict diagnostic. Replace malformed calls with a well-formed complete statement and put human-facing commentary in an appropriate separate step.

For a well-formed `sys.io.confirm` with one statically identifiable `timeout=` literal, the strict check accepts finite parsed numbers of seconds in `0 < timeout <= 9007199254740991`. An invalid type or value produces `AISOP_E_SYS_CONFIRM_TIMEOUT_VALUE` at the function step. File-input errors, call-syntax errors and identifiable duplicate named arguments retain their existing diagnostics.

The timeout value check covers recognized literals. Omitted values, bare variables and ambiguous or opaque slots keep their existing static behavior. The timeout-literal diagnostic requires the optional strict profile. Default inspection and prompt generation apply the [registered whole-call admission rules](#registered-whole-call-admission). Record the host version separately. Verify timeout binding, presentation and waiting for confirmation, deadline handling, and protected dispatch with the actual host. See the confirmation row under [host behavior and migration](#host-behavior-and-migration).

The prefix classifier and low-level system-call parsers provide inspection results. Both parsers can extract an unregistered name that the checkers reject. Both classifiers can label a step beginning with a BOM as natural language even when the checkers reject that step. For a historical non-ASCII receiver, the parsers can disagree while the checkers agree when run in the same mode. Compare checker diagnostics independently of these helper outputs when qualifying an executor.

The `valid` field of a parsed call indicates name registration. For example, the inspection helpers parse the mismatched-delimiter step `sys.io.notify(['ready')` with `valid: true`. Both modes report `AISOP_E_SUBGRAPH_CALL_SYNTAX` at the function step and reject the program. Use admission checks to catch malformed registered calls, and confirm dispatch separately in the intended executor.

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
| Node errors | `output_mapping_error` and `join_merge_conflict` are available as standard types in graph-node `on_error`. The system-call collection remains scoped to system-call errors. Routing matches the error type. The reason is available for observation in the error record. An iterator's final mapping failure reaches the enclosing map's item policy under [§5.2.3](../specification/aisop-spec.md#523-map). |

### Host behavior and migration

| Area | New behavior and runtime compatibility check |
|---|---|
| Map limit and item scope | Check `max_items` before dispatch. An oversized collection starts zero iterations and follows node failure handling. Verify `current_item` in the iterator, including shadowing, filtering and restoration of the outer binding. Record effects already caused by fetching the input. |
| Map results | An explicitly consumed aggregate is an array in input order, with a `status` on each entry. Preserve explicit null as a `value`, and distinguish it from `no_value` and `skipped`. Check the `error.type` field and the omission of an unknown reason. Confirm empty input, the three error strategies and the node's own steps. |
| Join timing and branch outcomes | Check the actual fork instance or first valid arrival used as the timing origin, retry reuse of the deadline, arrival exactly at the deadline, re-entry through an error path and early release of branches that cannot arrive. For an existing join with no branch products or timeout placeholders, check the absence of a `first` value, the empty `array` and `merge` results, and the join's own steps. Log previously committed side effects. |
| Join merge conflicts | Duplicate business keys fail even with equal values. Host-generated timeout placeholders fold into one `error: "timeout"` member in the merged object. Compare a single business `error` key, a real collision with a placeholder, two placeholders and reversed arrival orders. Check that failed merges publish no partial result and execute no join steps. Use `array` to retain individual branch results. |
| Output mapping, filtering and subgraph input | Validate the unique explicit node product before committing a declared mapping. A missing or ambiguous product fails the attempt through the existing retry and error sequence. Keep existing bindings when the mapping fails. Check explicit null, an empty intermediate aggregate, optional input absence and type violations. Migrate implicit subgraph inputs to explicit authorized values under the caller and callee filters. In the full subgraph example, check both authorized transfers of `request_text`, the same-target call count, and the captured result mapped back into the main graph. |
| Confirmation, input and choice | Test expiry, lack of an interface, cancellation and host-ended waits. For the confirmation timeout outcomes specified in §6.2, verify `confirm_timeout` and its reason. Only an explicit refusal uses `confirm_rejected`. Verify actual and absent deadlines, late responses and fresh confirmation on retry. Verify that the protected operation uses the exact parameters presented for the decision and that changing those parameters cannot reuse an earlier approval. For input and select, verify `input_unavailable`, including `invalid_choice` for a final invalid selection, and check that failure creates no return binding. |
| Confirmation admission and invalid choices | Distinguish an executor declining a confirmation before opening a wait from an existing wait ending. Check explicit zero or negative durations and a missing timeout binding against the intended executor. For a declined call, record the actual diagnostic, whether the execution attempt ended, and whether any error route or retry was actually applied. Verify absence of approval, binding and protected dispatch. Also test an explicit empty option list and an unlisted reply. For an unlisted reply, record whether the same wait and deadline remain active. Check that neither case produces an approved selection. Keep this separate from the final-submission rule for `sys.io.select`. |
| I/O reasons and other primitive contracts | Check `io_error` with `not_found`, `permission_denied`, `other` and an omitted unknown reason. Keep the existing error-record contract. Add any further portable primitive contracts individually. |

**Timed confirmation migration.** Some tested legacy executors opened a wait for an explicit negative duration or a missing timeout binding. Other tested builds rejected those inputs before opening a wait, even with timed confirmation capability absent. Use an omitted `timeout` when the intended confirmation has no declared time limit. For a timed confirmation, supply a valid duration or a visible binding and verify that the executor supports the timed capability. Test a valid duration with that capability unavailable separately from a host with no confirmation interface. Preserve the program’s human confirmation when migrating either form.

A host can record `no_interface` after opening a wait and before delivering its prompt. Record wait creation, prompt delivery and deadline start separately. For error routing, capture the actual handler node entry. For a retry that reaches confirmation, capture the fresh wait and its own human decision. Record a proposed error route as a candidate until a node entry is observed.

**Runtime compatibility with earlier hosts is unverified.** Verify these behaviors with the intended executor. Identify the host and its revision and record the same inputs, event order, returned values, bindings, error types and routes, and observable side effects. For the illustrative deployment, verify the actual presentation and decision, dispatch with the approved immutable artifact and target, handle-filtered completion events, and HTTP failure paths without successful verification. Static passes and cross-language static agreement are evidence about the references. The file-operation obligations in the preceding section retain their existing runtime verification plan.

[Protocol specification](../specification/aisop-spec.md) · [Revision history](../CHANGELOG.md)
