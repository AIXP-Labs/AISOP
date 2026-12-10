# AISOP V1.0.0 — JavaScript Reference Implementation

No third-party runtime dependencies; Node.js built-in modules only. These are inspection/checking utilities, not a business-flow executor.

## Files

| File | Description |
|------|-------------|
| `flow_runtime.js` | Core library — Mermaid + JSON Flow parser, loader, validator, flow analyzer, prompt builder |
| `run.js` | CLI tool — inspect definitions and build prompts; does not execute the flow |
| `test_all.js` | Reference suite covering Mermaid and JSON Flow, mixed flows, flow patterns, system-call parsing, expressions, raw JSON input, and diagnostic and API boundaries |
| `example.aisop.json` | Example flow file — greeting assistant |
| `example_syscalls.aisop.json` | Illustrative deployment fixture with sys.* calls and host prerequisites |
| `example_subgraphs.aisop.json` | Complete hybrid subgraph/delegation/store example, identical in both directories |
| `package.json` | npm package metadata |

## Source Checkout

Run these commands from the repository root. The source checkout contains the CLI, examples, and test suite.

```bash
# Inspect a flow file
cd reference/javascript
node run.js example.aisop.json

# Inspect with strict SYS admission
node run.js --strict-sys-calls example.aisop.json

# Build a prompt
node run.js example.aisop.json --prompt "hello"

# Run tests
node test_all.js
```

Use `--strict-sys-calls` as the first argument to enable strict SYS syntax checks before file inspection or `--prompt`. A later occurrence of `--strict-sys-calls` produces usage exit status 2 before loading the program unless it is the input immediately after `--prompt`. When no file is specified in strict mode, the CLI uses the example beside the script. In strict mode, the argument immediately after `--prompt` is user input, so a literal `--test` there is included in the prompt. Strict mode accepts at most one nonempty file path. It reports a usage error with exit status 2 for extra arguments or an empty path, before loading the program. When `--test` selects the test suite in strict mode, use it as the only argument after `--strict-sys-calls`. The CLI loads and inspects the program. Executing it requires a host.

Run the reference suite directly with `node test_all.js`, as CI does. The `--test` option in `run.js` runs the suite beside that script and returns its numeric exit status.

### Output Privacy

Default inspection displays program metadata, flow graphs and function definitions, which can include configuration. With `--prompt`, the CLI prints the full assembled JSON, including supplied user input. Errors and stack traces can contain local paths. Command arguments may remain in shell history or process listings. Use synthetic input and redact credentials, personal information and unrelated business data before sharing output. Static checks, local hashes and resolver claims do not establish trust or perform automatic redaction; `.gitignore` does not remove already-tracked secrets.

## Requirements

- The repository CI configuration covers Python 3.10-3.15 and Node.js 24 on ubuntu-24.04 and windows-2022. A configured matrix is not evidence of a successful workflow run. The library uses `Array.prototype.at`; no minimum earlier Node.js version is certified here, and `package.json` has no engines constraint.
- Running the library and tests requires no npm installation and no third-party runtime packages.
- The optional repository documentation site needs compatible MkDocs, Material theme and Pymdown Extensions tooling; these are separate from Node.js runtime requirements. A skipped site build is not a passing build.

## Installed Package API

With a locally obtained tarball, install the library from the directory containing the artifact.

```bash
npm install --offline --no-audit --no-fund --ignore-scripts ./aisop-protocol-1.0.0.tgz
```

```javascript
const { parseSysCall } = require("aisop-protocol");

const parsed = parseSysCall("sys.io.confirm('Proceed?')");
console.log(parsed.name);
```

The installed CommonJS package resolves to `flow_runtime.js`. The relative imports below and the CLI and test commands above are for a source checkout. Compare artifacts using the dated Revision and a source fingerprint when available. See [compatibility and migration](../compatibility.md) for validation scope.

## API

```javascript
const { load, validate, getMetadata, getTasks, getFunctions, listNodes, renderFlow, buildPrompt, parseMermaid } = require("./flow_runtime");

const data = load("example.aisop.json");
const meta = getMetadata(data);
const nodes = listNodes(data, "main");
const prompt = buildPrompt(data, "hello world");
```

`renderFlow(data, task)` displays a graph declared under that name. A missing graph returns `(empty)`.

## Subgraph Check API

From `reference/javascript`, load the bundled example and run the standalone check.

```javascript
const { check, listGraphs, load, parseCall } = require("./flow_runtime");

const program = load("example_subgraphs.aisop.json");
const issues = check(program, null, true);
console.log(issues); // []

const call = parseCall("RUN aisop.extract_keywords -> keywords");
const graphs = listGraphs(program);
```

`parseCall()` returns an object with `target` and `store`, or `null` if the step is not a matching whole call. `listGraphs()` takes a structurally valid definition and lists its graphs in declaration order as `name`/`format` pairs.

The default component check (`check(program)`) warns about absent local targets when no resolver is supplied. The standalone check (`check(program, null, true)`) reports them as errors and uses only local targets. A component resolver must return `true` to confirm an external target. A `false` result, an exception or a non-boolean result produces an error. Local targets take precedence, and invalid local graphs cannot use an external fallback. The checker queries the resolver at most once per static call position. A matching label adds no call, and repeated explicit steps remain separate.

`load()` checks the original file and calls `validate()`. `validate()` runs the component check without a resolver and raises `Error` only for errors. Use `check()` to obtain diagnostic records, including warnings. `parseMermaid()` retains `nodes`, `node_types` and `node_labels`. The parser supports five documented arrows, grouped endpoints and quoted labels, and keeps standalone nodes. Delegate priority preserves return-time branches. `check()` performs static analysis.

### Strict SYS Syntax

The default checker applies [registered whole-call admission](../compatibility.md#registered-whole-call-admission) to identifiable registered calls. The strict option adds the portable receiver, argument-slot, duplicate-parameter and timeout-literal checks described in [the compatibility notes](../compatibility.md#optional-strict-sys-call-checks).

`load()` always checks the program file's UTF-8 and JSON input. Use the explicit strict option to also check the registered SYS calls for the supported receiver and outer argument syntax. The same option is available in all three reference APIs. Only the boolean `true` enables the checks. Other values, including `1` and `"yes"`, leave the default checks in effect.

```javascript
const {check, load, validate} = require("./flow_runtime");

const program = load("example_subgraphs.aisop.json", {strictSysCalls: true});
const diagnostics = check(program, null, true, {strictSysCalls: true});
validate(program, {strictSysCalls: true});
```

`load()` and `validate()` validate in component mode without a resolver. Use `check()` for the full diagnostics. The standalone option requires all subgraph targets to be local. In component mode an absent target produces a warning when no resolver is supplied. SYS syntax checks apply in either mode.

For a Mermaid route conflict, `parse_mermaid()` / `parseMermaid()` and `list_nodes()` / `listNodes()` preserve the existing graph view, including the last declared target in the conflicting outlet. Use `check()` to detect route conflicts in component or standalone mode. Both `validate()` and `load()` reject a route conflict.

### Example Scope

`example_subgraphs.aisop.json` shows explicit transfer of the authorized `request_text` through two calls and an explicit return to the caller. The matching node label does not add a second call when the same target is invoked by a reached whole-step call. The result is local until the caller explicitly outputs and maps it.

`example_syscalls.aisop.json` is a deployment fixture for static inspection. A runtime harness must supply the synthetic target, immutable sample artifact, matching health endpoint, synthetic configuration, npm scripts, curl with a shell that provides `/dev/null`, and the result members used in its assertions. The host must emit a `process_done` event for each handle, allow waiting by that handle even if completion comes first, and provide the completion payload's numeric `exit_code`. The health probe expects `sys.run` to expose captured status text as `stdout`. These are fixture prerequisites. Only a current explicit approval of the displayed target, artifact and command permits deployment, and only HTTP 200 with command success permits the healthy result. Verify actual effects in the separate host checks.

### Label and Call Boundaries

A directionless `graph` or `flowchart` header, with an optional ASCII semicolon, is recognized only as the first nonempty, noncomment graph statement. Later bare tokens and arrow endpoints follow the existing node grammar. Mermaid words such as `end` and `subgraph` remain available as node names; this does not add Mermaid directives.

Clearly identified unregistered `sys.` names now report `AISOP_E_SYS_CALL_UNKNOWN`. Update consumers that matched the previous name diagnostic through `AISOP_E_SUBGRAPH_CALL_SYNTAX`. The existing syntax code still covers malformed RUN, delegate and system-call syntax. If an unquoted RUN and an unregistered name both cause diagnostics on one step, the RUN diagnostic precedes the name diagnostic. Each cause appears once. A quoted RUN mention is data.

Name checking uses fixed Unicode 15.0.0 classes from the table embedded in this file's companion reference runtime. Both language tables are generated from the same data. Use Python with `unicodedata.unidata_version == "15.0.0"`, such as Python 3.12, to run `python -B reference/generate_sys_name_unicode.py` from the repository root. The default mode checks both tables and prints the SHA-256 of their normalized range data. Run with `--write` to regenerate. Static system-call name diagnostics use the frozen table independently of the host's Unicode data.

System calls accept the §6.11 single- and double-quoted string literal escapes within their arguments. The parse helper still reports raw argument text. The spaces on either side of a storage arrow keep their own ASCII space/TAB rule. Whole-step W and quoted argument data use their respective existing rules.

Ordinary apostrophes and internal quotes are label data. Quote protection starts at the first non-W quote and requires a matching close followed only by W. Protection is not trimming: node labels retain data padding, while branch-label outer W is trimmed before removing one exact outer quote pair. Backslashes remain in labels after the single JSON decoding; do not unescape twice.

W is the fixed set in specification §4.2.2: U+0009-U+000D, U+0020, U+00A0, U+1680, U+2000-U+200A, U+2028/U+2029, U+202F, U+205F and U+3000. B (U+001C-U+001F, U+0085, U+FEFF) is not syntax whitespace. W boundary padding is accepted; fixed RUN/store/arrow separators are not widened. Graph rows split only on CRLF/LF/CR, not label U+2028/U+2029.

Clearly B-wrapped, indexed or malformed calls remain CALL_SYNTAX. Other unquoted RUN aisop. candidates at the start or after a character outside [A-Za-z0-9_] must be valid whole calls, including inside sys.-prefixed steps; no punctuation list is used. Matched unescaped boundary quotes protect literals, with backslash parity; word apostrophes do not open protection and unmatched quotes do not hide later calls. fooRUN and foo_RUN are not new candidates. This is finite linting, not a full sys parser or trust proof.

For fully parsed rectangular labels, inspect the original label region by trimming W/B, removing at most one complete outer quote pair and trimming that layer's W/B. A reserved aisop. intent that is not a valid original delegate is CALL_SYNTAX, never a repaired call. Public labels are unchanged and a["'aisop.helper'"] remains ordinary data. Incomplete lines remain PARSE_PARTIAL with necessary SHAPE errors; validate still ignores warnings. classify_step/classifyStep is only a prefix hint.

## Function and Parameter Checks

Only step[1-9][0-9]* keys and the eight existing reserved keys are allowed. Steps must be nonempty strings after fixed-W checking. Calls are analyzed in numeric step order using digit lengths and digits, without bounded numeric conversion; graph entry order and input data are unchanged. Unknown keys and invalid step values do not query the resolver or count as references; independent valid steps and UNUSED diagnostics remain.

The top-level `instruction` must be `RUN aisop.main` after removing the fixed W whitespace (§4.2.2) at its beginning and end. A different target, a change to the interior separator or a return binding fails this check. For a `map` object, `iterator` must name a function declared in this program. The checker reports an invalid or undeclared name at the iterator field and keeps valid indirect calls subject to the existing partial-analysis warning.

An absent execute_mode means inline; explicit values must be exact inline/agent strings. Zero-step, configuration-only and unreferenced functions are checked too. A valid agent declaration does not prove executor support; runtimes must not silently downgrade it.

Optional params declares simple string/number/boolean/array/object/null type names, not defaults. Names are ASCII identifiers other than null/true/false; null declarations and old en/friendly/production defaults are invalid. Optional input absence differs from supplied null/false/0/empty strings. Actual input type admission, filtering, local shadowing and agent execution are executor obligations, not performed by check. Existing input channels are unchanged.

## Shared Expressions and Strict JSON Input

eval_expression / evalExpression accepts the boolean subset in specification §6.11: ASCII member paths, JSON-number and string literals, !, one comparison, && and ||. Precedence follows that order; no source parentheses, arithmetic, function calls, indexing or assignment. Parse the entire syntax and source literals before short-circuit evaluation. Unreached variables are not read.

Only boolean is valid for logical operations and the final condition. Different JSON types compare unequal; same-type non-null arrays/objects cannot be equality-compared. Ordering is numeric only. Object paths read own data, not prototype members, array length or getters. Missing values fail; an omitted/null overall context means an empty object, not missing parameter data. This is a JSON-data view, not a proxy sandbox or certification of unread host payloads.

Success returns boolean. ValueError/Error keeps a stable code attribute: AISOP_E_EXPR_SYNTAX for malformed source/escapes, AISOP_E_EXPR_UNDEFINED for missing data, AISOP_E_EXPR_TYPE for operand/read-data types or invalid read Unicode, and AISOP_E_EXPR_RANGE for non-finite/out-of-bound numbers. Errors are never replaced with false.

JSON-number literals and actually read numbers must be finite with absolute value at most 9007199254740991. Python bool is not number, and huge ints are range-checked before conversion. 1e3 and 0.1 are accepted; 1e300/1e309 and M+1 are rejected; binary64 underflow may round 1e-400 to 0. This is not exact decimal/financial arithmetic or an extra raw-number scanner.

Strings support JSON escapes and escaped single quotes in single-quoted literals. Reject source raw controls and lone surrogate halves; legal paired/non-BMP/Chinese values are preserved. Legal decoded control data is comparable. Do not normalize case or Unicode or unescape either JSON/expression layer twice.

load reads bytes as strict UTF-8, tolerates only one leading BOM and preserves internal string BOMs. Standard JSON decoding remains authoritative; decoded duplicate object keys, nonstandard constants, out-of-range/non-finite numbers and lone key/value surrogates fail with code AISOP_E_JSON_INPUT. The private iterative Unicode/number traversal applies only to the freshly parsed tree. JavaScript scans raw text only for duplicate keys, not numeric spellings.

Native IO failures retain their identity; valid JSON with invalid AISOP structure retains its SUBGRAPH rejection instead of becoming JSON_INPUT. check(data) checks visited structure only and cannot recover source duplicate keys. Invalid visited diagnostic keys return SHAPE at a safe ancestor/root, not an encoding crash. This adds no cyclic-host-object conformance rule or general host-object deep scan.

Valid JSON may still be rejected at host parser depth or resource limits. The Python reference maps a parser RecursionError to AISOP_E_JSON_INPUT; thresholds depend on the host and version, and JavaScript may accept the same input. Such rejection alone does not prove invalid JSON syntax. AISOP does not define a uniform acceptance depth.

The reference library does not execute sys.assert: mapping its false result or evaluation error to assertion_error with a reason is an executor obligation. sys.code.eval returns boolean on success or fails with the evaluator reason, not assertion_error. Load/static/IO/confirmation failures are not silently recategorized. Static tests do not prove runtime gates, input binding or side effects.

Migration: review numeric step order and confirmation/value dependencies; do not blindly rename keys or invent defaults. Replace permissive expression coercions, truthiness and missing-as-null assumptions with explicit valid boolean conditions; fix actual strings such as config_status == "valid". Escaped quotes and 1e3 now parse correctly. Review duplicate JSON keys, extensions, numeric range and encoding rather than treating a matching 1.0.0 version as compatibility proof.

## Diagnostic Codes

Each issue has severity (ERROR or WARNING), code, location and message. Locations are input-relative JSON-pointer-style paths; Mermaid line numbers start at 1 in the decoded graph string, including leading blank and declaration lines. Ordering is deterministic by UTF-8 location, code, severity. PARSE_PARTIAL is not full conformance; incomplete topology suppresses only conclusions that depend on missing information.

| Code | Meaning |
|---|---|
| `AISOP_E_SUBGRAPH_SHAPE` | Malformed required object, graph, function or edge/configuration type |
| `AISOP_E_SUBGRAPH_NAME` | Invalid ASCII graph, node or function identifier |
| `AISOP_E_SUBGRAPH_FORMAT` | Missing/invalid flow format or declaration/body mismatch |
| `AISOP_E_SUBGRAPH_FUNCTION_KEY` | Unknown non-reserved function key; not analyzed as a step |
| `AISOP_E_SUBGRAPH_STEP_VALUE` | Non-string or empty/W-only step value |
| `AISOP_E_SUBGRAPH_EXECUTE_MODE` | Invalid explicit dispatch value, including in zero-step/unreferenced functions |
| `AISOP_W_SUBGRAPH_NODE_EXECUTE_MODE` | Direct `execute_mode` on a JSON Flow node; place the field in its function definition |
| `AISOP_W_SUBGRAPH_NODE_RESERVED_KEY` | Other direct reserved function member on a JSON Flow node. Place it in its function definition. |
| `AISOP_E_SUBGRAPH_PARAMS` | Invalid simple parameter declaration or name |
| `AISOP_E_SUBGRAPH_CALL_SYNTAX` | Malformed whole RUN, RUN node label, prefixed/invalid delegate or definite system-call syntax |
| `AISOP_E_SYS_CALL_UNKNOWN` | Unregistered system-call name at the step boundary immediately followed by an ASCII opening parenthesis (see §6.1) |
| `AISOP_E_SYS_CONFIRM_TIMEOUT_VALUE` | Invalid statically identifiable `sys.io.confirm` timeout literal in opt-in strict SYS checks |
| `AISOP_E_SUBGRAPH_CALL_MAIN` | Nested call to main |
| `AISOP_E_SUBGRAPH_LOCAL_EDGE` | Missing current-graph next/branch/error/wait_for/on_error target |
| `AISOP_E_SUBGRAPH_ROUTE_CONFLICT` | Different targets for one conditional label or the error outlet of a Mermaid node, reported at the first conflicting declaration |
| `AISOP_E_SUBGRAPH_TARGET` | Missing standalone/consumer target or invalid local target |
| `AISOP_E_SUBGRAPH_CYCLE` | Local subgraph call cycle; not an ordinary control-flow loop |
| `AISOP_E_SUBGRAPH_CONFLICT` | Delegate, active join and map conflict |
| `AISOP_E_SUBGRAPH_RESOLVER` | Callback exception or non-boolean result |
| `AISOP_W_SUBGRAPH_RESOLVER` | No consumer resolver; absent component target is unverified |
| `AISOP_W_SUBGRAPH_PARSE_PARTIAL` | Unsupported Mermaid line, uncertain shared role or unexpanded indirect map call |
| `AISOP_W_SUBGRAPH_NODE_REUSE` | Shared node is not uniformly entry or uniformly terminal |
| `AISOP_W_SUBGRAPH_UNUSED` | No valid local incoming call; not a main reachability proof |
| `AISOP_W_SUBGRAPH_OUTPUT_MAPPING` | An inline configuration-only node in a closed JSON flow has a declared mapping and no source of explicit node output |
| `AISOP_W_SUBGRAPH_CONTEXT_FILTER` | A filtered name has no declared input at a provable fresh main entry |

The two binding warnings use narrow statically provable cases. The checker makes no claim about output ambiguity arising at runtime, restored state or bindings that depend on unresolved or dynamic producers.

If earlier checks produce any diagnostics, these two optional proof passes are not attempted. They establish only the narrow cases in the diagnostic table. The absence of a warning does not establish that a mapping always has exactly one output or that a runtime filter admits the intended inputs. These static codes are distinct from the runtime error subgraph_not_found. `SYS_ERROR_TYPES` exposes seven system-call error types, including `input_unavailable`. Node errors such as `output_mapping_error` and `join_merge_conflict` remain valid `on_error` keys. The library does not execute calls, return/store results, propagate errors, present human confirmation or implement retries. It does not load external files or run map.iterator helpers; a resolver true is a consumer location claim, not trust or target-conformance proof.

## sys.* System Call API

```javascript
const { classifyStep, parseSysCall, evalExpression } = require("./flow_runtime");

// Step classification (§5.3)
classifyStep("sys.io.confirm('ok?')");      // → "sys_call"
classifyStep("RUN aisop.sub");              // → "sub_task"
classifyStep("Analyze data");              // → "natural_language"

// Parse sys.* calls (§6.10)
const result = parseSysCall("sys.io.input('Enter path') -> target_path");
// → { name: "sys.io.input", args: "'Enter path'", store: "target_path", valid: true }

// Deterministic expression engine (§6.11)
evalExpression("count > 0 && status != null", { count: 5, status: "ok" });  // → true
```

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev
