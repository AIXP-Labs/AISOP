/**
 * AISOP V1.0.0 — Test suite for flow_runtime utilities.
 *
 * Offline, no AI needed.
 *
 * Usage: node test_all.js
 *
 * Covers:
 *   1. Mermaid parsing (node shapes, edge types, chained edges)
 *   2. Load & validate .aisop.json files
 *   3. Metadata extraction
 *   4. Task and function listing
 *   5. Flow rendering
 *   6. Prompt building
 *   7. Validation error detection
 *   8. Multiple tasks (main + sub-tasks)
 *   9. All node types (process, decision, end, delegate, fork)
 *  10. JSON flow format
 *  11. Mixed flow format (Mermaid + JSON)
 */

const assert = require("assert");
const path = require("path");
const {
  parseMermaid,
  inferNodeType,
  load,
  validate,
  getMetadata,
  getTasks,
  getFunctions,
  listNodes,
  renderFlow,
  buildPrompt,
  classifyStep,
  parseSysCall,
  evalExpression,
  VALID_SYS_CALLS,
  SYS_ERROR_TYPES,
} = require("./flow_runtime");

// ── Test fixtures ───────────────────────────────────────────

const SIMPLE_FLOW = [
  {
    role: "system",
    content: {
      protocol: "AISOP V1.0.0",
      axiom_0: "Human_Sovereignty_and_Wellbeing",
      id: "test_simple",
      name: "Simple Test",
      version: "1.0.0",
      summary: "A simple test flow",
      flow_format: "mermaid",
      tools: [],
      params: { language: "string", tone: "string" },
      system_prompt: "{system_prompt}",
    },
  },
  {
    role: "user",
    content: {
      instruction: "RUN aisop.main",
      user_input: "{user_input}",
      aisop: {
        main: "graph TD\n    greet[Greet] --> classify{Classify}\n    classify -->|question| search[Search]\n    classify -->|chat| reply[Reply]\n    search --> end_node((End))\n    reply --> end_node",
      },
      functions: {
        greet: { step1: "Say hello" },
        classify: { step1: "Classify intent" },
        search: { step1: "Search info" },
        reply: { step1: "Chat reply" },
        end_node: { step1: "Final output" },
      },
    },
  },
];

const MULTI_TASK_FLOW = [
  {
    role: "system",
    content: {
      protocol: "AISOP V1.0.0",
      axiom_0: "Human_Sovereignty_and_Wellbeing",
      id: "test_multi",
      name: "Multi Task Test",
      version: "1.0.0",
      flow_format: "mermaid",
      system_prompt: "{system_prompt}",
    },
  },
  {
    role: "user",
    content: {
      instruction: "RUN aisop.main",
      user_input: "{user_input}",
      aisop: {
        main: "graph TD\n    start[Start] --> delegate_step[aisop.validation]\n    delegate_step --> finish[Finish]\n    finish --> end_node((End))",
        validation:
          "graph TD\n    check[Check] --> verify[Verify]\n    verify --> done((Done))",
      },
      functions: {
        start: { step1: "Begin" },
        delegate_step: { step1: "Call validation" },
        finish: { step1: "Wrap up" },
        check: { step1: "Check input" },
        verify: { step1: "Verify result" },
      },
    },
  },
];

const PARALLEL_FLOW = [
  {
    role: "system",
    content: {
      protocol: "AISOP V1.0.0",
      axiom_0: "Human_Sovereignty_and_Wellbeing",
      id: "test_parallel",
      name: "Parallel Test",
      version: "1.0.0",
      flow_format: "mermaid",
      system_prompt: "{system_prompt}",
    },
  },
  {
    role: "user",
    content: {
      instruction: "RUN aisop.main",
      user_input: "{user_input}",
      aisop: {
        main: "graph TD\n    prepare[Prepare] --> step_a[Step A]\n    prepare --> step_b[Step B]\n    step_a --> sync[Sync]\n    step_b --> sync\n    sync --> finish[Finish]\n    finish --> end_node((End))",
      },
      functions: {
        prepare: { step1: "Prepare data" },
        step_a: { step1: "Process A" },
        step_b: { step1: "Process B" },
        sync: { step1: "Merge results", join: { merge_strategy: "array" } },
        finish: { step1: "Finalize" },
      },
    },
  },
];

const ERROR_FLOW = [
  {
    role: "system",
    content: {
      protocol: "AISOP V1.0.0",
      axiom_0: "Human_Sovereignty_and_Wellbeing",
      id: "test_error",
      name: "Error Test",
      version: "1.0.0",
      flow_format: "mermaid",
      system_prompt: "{system_prompt}",
    },
  },
  {
    role: "user",
    content: {
      instruction: "RUN aisop.main",
      user_input: "{user_input}",
      aisop: {
        main: "graph TD\n    risky[Risky] --> ok[OK]\n    risky -.-> err[Error Handler]\n    ok --> end_node((End))\n    err --> end_node",
      },
      functions: {
        risky: { step1: "Try something", on_error: { timeout: "err", default: "err" } },
        ok: { step1: "Success" },
        err: { step1: "Handle error" },
      },
    },
  },
];

const JSON_FLOW = [
  {
    role: "system",
    content: {
      protocol: "AISOP V1.0.0",
      axiom_0: "Human_Sovereignty_and_Wellbeing",
      id: "test_jsonflow",
      name: "JSON Flow Test",
      version: "1.0.0",
      flow_format: "jsonflow",
    },
  },
  {
    role: "user",
    content: {
      instruction: "RUN aisop.main",
      user_input: "{user_input}",
      aisop: {
        main: {
          greet: { next: ["classify"] },
          classify: { branches: { question: "search", chat: "reply" } },
          search: { next: ["end"] },
          reply: { next: ["end"] },
          end: {},
        },
      },
      functions: {
        greet: { step1: "Say hello" },
        classify: { step1: "Classify intent" },
        search: { step1: "Search info" },
        reply: { step1: "Chat reply" },
        end: { step1: "Final output" },
      },
    },
  },
];

const MIXED_FLOW = [
  {
    role: "system",
    content: {
      protocol: "AISOP V1.0.0",
      axiom_0: "Human_Sovereignty_and_Wellbeing",
      id: "test_mixed",
      name: "Mixed Flow Test",
      version: "1.0.0",
      flow_format: "hybrid",
    },
  },
  {
    role: "user",
    content: {
      instruction: "RUN aisop.main",
      user_input: "{user_input}",
      aisop: {
        main: "graph TD\n    start[Start] --> delegate[aisop.sub]\n    delegate --> end_node((End))",
        sub: {
          check: { next: ["done"] },
          done: {},
        },
      },
      functions: {
        start: { step1: "Begin" },
        delegate: { step1: "Call sub" },
        check: { step1: "Check" },
        done: { step1: "Done" },
      },
    },
  },
];

// ── Tests ───────────────────────────────────────────────────

function test_parse_mermaid_basic() {
  const result = parseMermaid(
    "graph TD\n    greet[Greet] --> classify{Classify}\n    classify -->|question| search[Search]\n    classify -->|chat| reply[Reply]\n    search --> end_node((End))\n    reply --> end_node"
  );
  assert(result.nodes.greet);
  assert(result.nodes.classify);
  assert.deepStrictEqual(result.nodes.classify.branches, { question: "search", chat: "reply" });
  assert.strictEqual(result.node_types.greet, "process");
  assert.strictEqual(result.node_types.classify, "decision");
  assert.strictEqual(result.node_types.end_node, "end");
  console.log("  [PASS] parseMermaid: basic shapes and edges");
}

function test_parse_mermaid_error_edge() {
  const result = parseMermaid(
    "graph TD\n    risky[Risky] --> ok[OK]\n    risky -.-> err[Error]"
  );
  assert.strictEqual(result.nodes.risky.error, "err");
  console.log("  [PASS] parseMermaid: error edge (-.->)");
}

function test_parse_mermaid_delegate() {
  const result = parseMermaid(
    "graph TD\n    start[Start] --> call[aisop.validation]\n    call --> end_node((End))"
  );
  assert.strictEqual(result.node_types.call, "delegate");
  assert.strictEqual(result.nodes.call.delegate_to, "validation");
  console.log("  [PASS] parseMermaid: delegate node (aisop.sub)");
}

function test_parse_mermaid_chained() {
  const result = parseMermaid(
    "graph TD\n    A[Step A] --> B[Step B] --> C((End))"
  );
  assert(result.nodes.A);
  assert(result.nodes.B);
  assert(result.nodes.C);
  assert.deepStrictEqual(result.nodes.A.next, ["B"]);
  assert.deepStrictEqual(result.nodes.B.next, ["C"]);
  console.log("  [PASS] parseMermaid: chained edges");
}

function test_parse_mermaid_parallel() {
  const result = parseMermaid(
    "graph TD\n    prepare[Prepare] --> step_a[Step A]\n    prepare --> step_b[Step B]"
  );
  assert.deepStrictEqual(result.nodes.prepare.next, ["step_a", "step_b"]);
  console.log("  [PASS] parseMermaid: parallel fork");
}

function test_infer_node_type() {
  assert.strictEqual(inferNodeType({}), "end");
  assert.strictEqual(inferNodeType({ branches: { a: "b" } }), "decision");
  assert.strictEqual(inferNodeType({ delegate_to: "sub" }), "delegate");
  assert.strictEqual(inferNodeType({ next: ["a", "b"] }), "fork");
  assert.strictEqual(inferNodeType({ next: ["a"] }), "process");
  console.log("  [PASS] inferNodeType: all patterns correct");
}

function test_validate_valid() {
  validate(SIMPLE_FLOW);
  validate(MULTI_TASK_FLOW);
  validate(PARALLEL_FLOW);
  validate(ERROR_FLOW);
  validate(JSON_FLOW);
  validate(MIXED_FLOW);
  console.log("  [PASS] validate: all valid flows pass");
}

function test_validate_invalid() {
  let errors = 0;

  // Wrong length
  try { validate([{ role: "system", content: {} }]); } catch (e) { errors++; }

  // Missing role
  try {
    validate([
      { role: "wrong", content: { protocol: "AISOP V1.0.0", axiom_0: "Human_Sovereignty_and_Wellbeing", id: "x", name: "x", version: "1", flow_format: "mermaid" } },
      { role: "user", content: { instruction: "RUN aisop.main", aisop: { main: "graph TD\n    A[X] --> B((Y))" }, functions: {} } },
    ]);
  } catch (e) { errors++; }

  // Missing required metadata
  try {
    validate([
      { role: "system", content: { protocol: "AISOP V1.0.0", axiom_0: "Human_Sovereignty_and_Wellbeing", flow_format: "mermaid" } },
      { role: "user", content: { instruction: "RUN aisop.main", aisop: { main: "graph TD\n    A[X] --> B((Y))" }, functions: {} } },
    ]);
  } catch (e) { errors++; }

  // Missing main task
  try {
    validate([
      { role: "system", content: { protocol: "AISOP V1.0.0", axiom_0: "Human_Sovereignty_and_Wellbeing", id: "x", name: "x", version: "1", flow_format: "mermaid" } },
      { role: "user", content: { instruction: "RUN aisop.main", aisop: { other: "graph TD\n    A[X] --> B((Y))" }, functions: {} } },
    ]);
  } catch (e) { errors++; }

  // Task is not a string or object
  try {
    validate([
      { role: "system", content: { protocol: "AISOP V1.0.0", axiom_0: "Human_Sovereignty_and_Wellbeing", id: "x", name: "x", version: "1", flow_format: "mermaid" } },
      { role: "user", content: { instruction: "RUN aisop.main", aisop: { main: 123 }, functions: {} } },
    ]);
  } catch (e) { errors++; }

  // Wrong axiom_0
  try {
    validate([
      { role: "system", content: { protocol: "AISOP V1.0.0", axiom_0: "wrong", id: "x", name: "x", version: "1", flow_format: "mermaid" } },
      { role: "user", content: { instruction: "RUN aisop.main", aisop: { main: "graph TD\n    A[X] --> B((Y))" }, functions: {} } },
    ]);
  } catch (e) { errors++; }

  // Wrong flow_format
  try {
    validate([
      { role: "system", content: { protocol: "AISOP V1.0.0", axiom_0: "Human_Sovereignty_and_Wellbeing", id: "x", name: "x", version: "1", flow_format: "invalid" } },
      { role: "user", content: { instruction: "RUN aisop.main", aisop: { main: "graph TD\n    A[X] --> B((Y))" }, functions: {} } },
    ]);
  } catch (e) { errors++; }

  assert.strictEqual(errors, 7, `Expected 7 validation errors, got ${errors}`);
  console.log("  [PASS] validate: all invalid inputs rejected");
}

function test_get_metadata() {
  const meta = getMetadata(SIMPLE_FLOW);
  assert.strictEqual(meta.id, "test_simple");
  assert.strictEqual(meta.name, "Simple Test");
  assert.strictEqual(meta.version, "1.0.0");
  assert.strictEqual(meta.axiom_0, "Human_Sovereignty_and_Wellbeing");
  assert.strictEqual(meta.flow_format, "mermaid");
  assert.deepStrictEqual(meta.params, {language: "string", tone: "string"});
  console.log("  [PASS] getMetadata: correct extraction");
}

function test_params() {
  const meta = getMetadata(SIMPLE_FLOW);
  assert(meta.params);
  assert.strictEqual(meta.params.language, "string");
  assert.strictEqual(meta.params.tone, "string");

  const meta2 = getMetadata(MULTI_TASK_FLOW);
  assert.strictEqual(meta2.params, undefined);
  console.log("  [PASS] params: optional field correctly handled");
}

function test_get_tasks() {
  const tasks = getTasks(MULTI_TASK_FLOW);
  assert(tasks.main);
  assert(tasks.validation);
  console.log("  [PASS] getTasks: main and sub-tasks found");
}

function test_get_functions() {
  const funcs = getFunctions(SIMPLE_FLOW);
  assert(funcs.greet);
  assert(funcs.classify);
  assert.strictEqual(Object.keys(funcs).length, 5);
  console.log("  [PASS] getFunctions: correct extraction");
}

function test_list_nodes() {
  const nodes = listNodes(SIMPLE_FLOW);
  const names = nodes.map((n) => n.name);
  const types = {};
  nodes.forEach((n) => (types[n.name] = n.type));
  assert(names.includes("greet"));
  assert(names.includes("classify"));
  assert.strictEqual(types.classify, "decision");
  assert.strictEqual(types.end_node, "end");
  assert.strictEqual(types.greet, "process");
  const cases = [
    {
      declaration: "valueOf --> done((End))",
      first: {name: "valueOf", type: "process", next: ["done"]},
    },
    {
      declaration: "valueOf{Review} --> done((End))",
      first: {name: "valueOf", type: "decision", next: ["done"]},
    },
    {
      declaration: "work --> done",
      first: {name: "work", type: "process", next: ["done"]},
    },
  ];
  for (const {declaration, first} of cases) {
    const data = [
      structuredClone(SIMPLE_FLOW[0]),
      {
        role: "user",
        content: {instruction: "RUN aisop.main", aisop: {main: "graph TD\n" + declaration}, functions: {}},
      },
    ];
    assert.deepStrictEqual(listNodes(data), [first, {name: "done", type: "end"}], declaration);
  }
  console.log("  [PASS] listNodes: correct node listing");
}

function test_list_nodes_subtask() {
  const nodes = listNodes(MULTI_TASK_FLOW, "validation");
  const names = nodes.map((n) => n.name);
  assert(names.includes("check"));
  assert(names.includes("verify"));
  console.log("  [PASS] listNodes: sub-task listing works");
}

function test_parallel_nodes() {
  const nodes = listNodes(PARALLEL_FLOW);
  const prepare = nodes.find((n) => n.name === "prepare");
  assert(prepare);
  assert.strictEqual(prepare.type, "fork");
  assert.deepStrictEqual(prepare.next, ["step_a", "step_b"]);
  console.log("  [PASS] listNodes: parallel fork");
}

function test_error_routing_nodes() {
  const nodes = listNodes(ERROR_FLOW);
  const risky = nodes.find((n) => n.name === "risky");
  assert(risky);
  assert.strictEqual(risky.error, "err");
  console.log("  [PASS] listNodes: error routing");
}

function test_delegate_nodes() {
  const nodes = listNodes(MULTI_TASK_FLOW);
  const delegate = nodes.find((n) => n.name === "delegate_step");
  assert(delegate);
  assert.strictEqual(delegate.type, "delegate");
  assert.strictEqual(delegate.delegate_to, "validation");
  console.log("  [PASS] listNodes: delegate node");
}

function test_render_flow() {
  const output = renderFlow(SIMPLE_FLOW);
  assert(output.includes("greet"));
  assert(output.includes("classify"));
  console.log("  [PASS] renderFlow: returns Mermaid");
}

function test_build_prompt() {
  const prompt = buildPrompt(SIMPLE_FLOW, "hello world", "You are a bot");
  const parsed = JSON.parse(prompt);
  assert.strictEqual(parsed[0].content.system_prompt, "You are a bot");
  assert.strictEqual(parsed[1].content.user_input, "hello world");
  console.log("  [PASS] buildPrompt: variable substitution works");
}

function test_load_file() {
  const filePath = path.join(__dirname, "example.aisop.json");
  const data = load(filePath);
  assert(Array.isArray(data));
  assert.strictEqual(data.length, 2);
  console.log("  [PASS] load: file loading works");
}

function test_load_example() {
  const filePath = path.join(__dirname, "example.aisop.json");
  const data = load(filePath);
  const meta = getMetadata(data);
  assert.strictEqual(meta.protocol, "AISOP V1.0.0");
  assert.strictEqual(meta.axiom_0, "Human_Sovereignty_and_Wellbeing");
  assert.strictEqual(meta.flow_format, "mermaid");
  const nodes = listNodes(data);
  assert(nodes.length > 0);
  console.log("  [PASS] load: example.aisop.json valid");
}

function test_load_example_syscalls() {
  const filePath = path.join(__dirname, "example_syscalls.aisop.json");
  const data = load(filePath);
  const meta = getMetadata(data);
  assert.strictEqual(meta.protocol, "AISOP V1.0.0");
  const tasks = getTasks(data);
  assert("main" in tasks);
  const funcs = getFunctions(data);
  assert("validate" in funcs);
  assert("deploy" in funcs);
  // Verify syscall steps are classifiable
  assert.strictEqual(classifyStep(funcs.validate.step1), "sys_call");
  console.log("  [PASS] load: example_syscalls.aisop.json valid");
}

function test_json_flow_validate() {
  validate(JSON_FLOW);
  console.log("  [PASS] json_flow: validation passes");
}

function test_json_flow_list_nodes() {
  const nodes = listNodes(JSON_FLOW);
  const names = nodes.map((n) => n.name);
  const types = {};
  nodes.forEach((n) => (types[n.name] = n.type));
  assert(names.includes("greet"));
  assert(names.includes("classify"));
  assert.strictEqual(types.classify, "decision");
  assert.strictEqual(types.end, "end");
  assert.strictEqual(types.greet, "process");
  console.log("  [PASS] json_flow: list_nodes correct");
}

function test_json_flow_render() {
  const output = renderFlow(JSON_FLOW);
  assert(output.includes("greet"));
  assert(output.includes("classify"));
  console.log("  [PASS] json_flow: render_flow correct");
}

function test_mixed_flow_validate() {
  validate(MIXED_FLOW);
  console.log("  [PASS] mixed_flow: validation passes");
}

function test_mixed_flow_list_nodes() {
  const mainNodes = listNodes(MIXED_FLOW, "main");
  const subNodes = listNodes(MIXED_FLOW, "sub");
  const mainNames = mainNodes.map((n) => n.name);
  const subNames = subNodes.map((n) => n.name);
  assert(mainNames.includes("start"));
  assert(subNames.includes("check"));
  const subTypes = {};
  subNodes.forEach((n) => (subTypes[n.name] = n.type));
  assert.strictEqual(subTypes.done, "end");
  console.log("  [PASS] mixed_flow: list_nodes both formats");
}

// ── Run ─────────────────────────────────────────────────────

console.log("AISOP V1.0.0 — Testing all utilities (JavaScript):\n");
test_parse_mermaid_basic();
test_parse_mermaid_error_edge();
test_parse_mermaid_delegate();
test_parse_mermaid_chained();
test_parse_mermaid_parallel();
test_infer_node_type();
test_validate_valid();
test_validate_invalid();
test_get_metadata();
test_params();
test_get_tasks();
test_get_functions();
test_list_nodes();
test_list_nodes_subtask();
test_parallel_nodes();
test_error_routing_nodes();
test_delegate_nodes();
test_render_flow();
test_build_prompt();
test_load_file();
test_load_example();
test_load_example_syscalls();
test_json_flow_validate();
test_json_flow_list_nodes();
test_json_flow_render();
test_mixed_flow_validate();
test_mixed_flow_list_nodes();
console.log("\nAll tests passed!");

// ── sys.* System Call Tests ─────────────────────────────────

function test_classify_step_sys_call() {
  assert.strictEqual(classifyStep("sys.io.confirm('Delete?')"), "sys_call");
  assert.strictEqual(classifyStep("sys.assert('x != null', 'fail')"), "sys_call");
  assert.strictEqual(classifyStep("sys.run('ls')"), "sys_call");
  assert.strictEqual(classifyStep("sys.code.exec('python', 'print(1)')"), "sys_call");
  console.log("  [PASS] classifyStep: sys.* detected");
}

function test_classify_step_sub_task() {
  assert.strictEqual(classifyStep("RUN aisop.extract_keywords"), "sub_task");
  assert.strictEqual(classifyStep("RUN aisop.main"), "sub_task");
  console.log("  [PASS] classifyStep: RUN aisop.* detected");
}

function test_classify_step_natural_language() {
  assert.strictEqual(classifyStep("Say hello to the user"), "natural_language");
  assert.strictEqual(classifyStep("Classify user intent"), "natural_language");
  console.log("  [PASS] classifyStep: natural language detected");
}

function test_parse_sys_call_confirm() {
  const result = parseSysCall("sys.io.confirm('Delete all data?')");
  assert(result !== null);
  assert.strictEqual(result.name, "sys.io.confirm");
  assert(result.args.includes("Delete all data?"));
  assert.strictEqual(result.store, null);
  console.log("  [PASS] parseSysCall: sys.io.confirm parsed");
}

function test_parse_sys_call_with_store() {
  const result = parseSysCall("sys.io.input('Enter path') -> target_path");
  assert(result !== null);
  assert.strictEqual(result.name, "sys.io.input");
  assert.strictEqual(result.store, "target_path");
  console.log("  [PASS] parseSysCall: -> store_var parsed");
}

function test_parse_sys_call_nested() {
  const result = parseSysCall("sys.code.exec('python', 'data.sort()')");
  assert(result !== null);
  assert.strictEqual(result.name, "sys.code.exec");
  assert(result.args.includes("python"));
  console.log("  [PASS] parseSysCall: three-level name parsed");
}

function test_parse_sys_call_invalid() {
  assert.strictEqual(parseSysCall("Say hello"), null);
  assert.strictEqual(parseSysCall("RUN aisop.main"), null);
  console.log("  [PASS] parseSysCall: non-sys returns null");
}

function test_eval_expression_comparison() {
  const ctx = { count: 5, threshold: 3 };
  assert.strictEqual(evalExpression("count > 0", ctx), true);
  assert.strictEqual(evalExpression("count == 5", ctx), true);
  assert.strictEqual(evalExpression("count < threshold", ctx), false);
  assert.strictEqual(evalExpression("threshold >= 3", ctx), true);
  console.log("  [PASS] evalExpression: comparisons work");
}

function test_eval_expression_null_check() {
  const ctx = { account_id: "abc123" };
  assert.strictEqual(evalExpression("account_id != null", ctx), true);
  const ctx2 = { account_id: null };
  assert.strictEqual(evalExpression("account_id != null", ctx2), false);
  assert.strictEqual(evalExpression("account_id == null", ctx2), true);
  console.log("  [PASS] evalExpression: null checks work");
}

function test_eval_expression_logical_and() {
  const ctx = { a: 5, b: 10, c: 3 };
  assert.strictEqual(evalExpression("a > 0 && b > 0", ctx), true);
  assert.strictEqual(evalExpression("a > 0 && b < 0", ctx), false);
  assert.strictEqual(evalExpression("a > 0 && b > 0 && c == 3", ctx), true);
  console.log("  [PASS] evalExpression: && operator works");
}

function test_eval_expression_logical_or() {
  const ctx = { status: 0, fallback: 1 };
  assert.strictEqual(evalExpression("status > 0 || fallback > 0", ctx), true);
  assert.strictEqual(evalExpression("status > 0 || fallback < 0", ctx), false);
  assert.strictEqual(evalExpression("status == 0 || fallback == 0", ctx), true);
  console.log("  [PASS] evalExpression: || operator works");
}

function test_eval_expression_logical_not() {
  const ctx = { done: false, active: true };
  assert.strictEqual(evalExpression("!done", ctx), true);
  assert.strictEqual(evalExpression("!active", ctx), false);
  console.log("  [PASS] evalExpression: ! operator works");
}

function test_eval_expression_combined_logic() {
  const ctx = { x: 5, y: 0, z: 10 };
  assert.strictEqual(evalExpression("x > 0 && y > 0 || z > 0", ctx), true);
  assert.strictEqual(evalExpression("x > 0 && y == 0 || z < 0", ctx), true);
  console.log("  [PASS] evalExpression: combined && || works");
}

function test_parse_sys_call_validation() {
  const {check} = require("./flow_runtime");
  const r1 = parseSysCall("sys.io.confirm('ok?')");
  assert(r1 !== null);
  assert.strictEqual(r1.valid, true);

  const r2 = parseSysCall("sys.io.destroy('all')");
  assert(r2 !== null);
  assert.strictEqual(r2.valid, false);

  const r3 = parseSysCall("sys.run.bg('npm start') -> handle");
  assert(r3 !== null);
  assert.strictEqual(r3.valid, true);
  const padded = "\u00a0sys.io.notify(\u2003'Ready'\u3000)\t->\tresult\u202f";
  assert.strictEqual(classifyStep(padded), "sys_call");
  assert.deepStrictEqual(parseSysCall(padded), {name: "sys.io.notify", args: "'Ready'", store: "result", valid: true});
  for (const separator of ["\u0085", "\ufeff", "\u00a0"]) {
    assert.strictEqual(parseSysCall("sys.io.notify('Ready') ->" + separator + "result"), null);
  }
  assert.strictEqual(parseSysCall("\ufeffsys.io.notify('Ready')"), null);

  const program = load(path.join(__dirname, "example.aisop.json"));
  const functions = program[1].content.functions;
  const node = Object.keys(functions)[0];
  for (const text of [padded, "Describe sys.io.nofity in the report"]) {
    functions[node].step1 = text;
    assert(!check(program).some(item => item.severity === "ERROR"));
  }
  functions[node].step1 = "\u2003sys.io.nofity('Ready')";
  assert.deepStrictEqual(check(program).find(item => item.message === "Unknown AISOP system call name"), {
    severity: "ERROR", code: "AISOP_E_SYS_CALL_UNKNOWN",
    location: "/user/content/functions/" + node + "/step1", message: "Unknown AISOP system call name"
  });
  assert.throws(() => validate(program), /Unknown AISOP system call name/);
  console.log("  [PASS] W handling and unknown system calls through check/validate");
}

function test_sys_call_extra_closing_parenthesis() {
  const {check} = require("./flow_runtime");
  const fs = require("fs"), os = require("os");
  const syntax = "AISOP_E_SUBGRAPH_CALL_SYNTAX", unknown = "AISOP_E_SYS_CALL_UNKNOWN";
  const location = "/user/content/functions/greet/step1";
  const cases = [
    ["sys.io.input('Label'))", syntax, "'Label')", null],
    ["sys.io.select('Pick)', options=['a','b']))", syntax, "'Pick)', options=['a','b'])", null],
    ["\tsys.io.input('Label'))\t", syntax, "'Label')", null],
    ["sys.io.input('Label')", null, "'Label'", null],
    ["sys.io.input('Label)') -> answer", null, "'Label)'", "answer"],
    ["sys.llm.json('Extract', schema={items:['a)','b']}) -> result", null, "'Extract', schema={items:['a)','b']}", "result"],
    ["sys.io.input('Label)')\t->\tanswer", null, "'Label)'", "answer"],
    ["sys.not_registered('Label'))", unknown, "'Label')", null],
    ["sys.io.input('Label') )", null, "'Label')", null],
    ["sys.io.input('Label')))", null, "'Label'))", null],
    ["sys.io.input('Label')) -> answer", null, "'Label')", "answer"],
    ["sys.io.input('Label') -> answer))", null, "'Label') -> answer)", null],
    ["sys.io.input('Label'))\u0085", syntax, null, null],
  ];
  const source = fs.readFileSync(path.join(__dirname, "example.aisop.json"), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aisop-tail-"));
  const file = path.join(dir, "sample.json");
  try {
    for (const [step, code, args, store] of cases) {
      const data = JSON.parse(source);
      data[1].content.functions.greet.step1 = step;
      fs.writeFileSync(file, JSON.stringify(data), "utf8");
      const message = code === unknown ? "Unknown AISOP system call name" : "Expected one whole sys call with valid syntax";
      const expected = code ? [{severity: "ERROR", code, location, message}] : [];
      assert.deepStrictEqual(check(data), expected, step);
      assert.deepStrictEqual(check(data, null, true), expected, step);
      const parsed = args === null ? null : {name: step.trim().split("(")[0], args, store, valid: code !== unknown};
      assert.deepStrictEqual(parseSysCall(step), parsed, step);
      if (code === null) {
        assert.strictEqual(validate(data), undefined);
        assert.deepStrictEqual(load(file), data);
      } else {
        for (const op of [() => validate(data), () => load(file)]) {
          assert.throws(op, e => e.constructor === Error && e.message === code + " at " + location + ": " + message);
        }
      }
    }
  } finally {
    fs.rmSync(file, {force: true});
    fs.rmdirSync(dir);
  }
  console.log("  [PASS] sys call extra closing parenthesis");
}

function test_initial_bare_mermaid_headers() {
  for (const header of ["graph", "graph;", "flowchart", "flowchart;"]) {
    const graph = "\t\n %% heading\r\n " + header + " \nStart --> Done((Finish))";
    assert.deepStrictEqual(Object.keys(parseMermaid(graph).nodes), ["Start", "Done"], header);
  }
  for (const graph of ["graph TD\ngraph\nStart --> flowchart", "Start --> flowchart\ngraph"]) {
    const parsed = parseMermaid(graph).nodes;
    assert(Object.prototype.hasOwnProperty.call(parsed, "graph"));
    assert.deepStrictEqual(parsed.Start.next, ["flowchart"]);
  }
  assert.deepStrictEqual(Object.keys(parseMermaid("graph --> flowchart\nend --> subgraph").nodes),
    ["graph", "flowchart", "end", "subgraph"]);
  console.log("  [PASS] bare Mermaid headers are recognized only at the first graph statement");
}

function test_system_call_candidate_diagnostics() {
  const {check} = require("./flow_runtime");
  const program = load(path.join(__dirname, "example.aisop.json"));
  const functions = program[1].content.functions;
  const node = Object.keys(functions)[0];
  const location = "/user/content/functions/" + node + "/step1";
  const syntax = "AISOP_E_SUBGRAPH_CALL_SYNTAX", unknown = "AISOP_E_SYS_CALL_UNKNOWN";
  const cases = [
    ["sys.io.nofity('Ready'); RUN aisop.helper", [syntax, unknown]],
    ["sys.io.notifé('Ready'); RUN aisop.helper", [syntax, unknown]],
    ["sys.io.notify('Ready'); RUN aisop.helper", [syntax]],
    ["sys.io.nofity('RUN aisop.helper')", [unknown]],
    ["sys.io.notify('RUN aisop.helper')", []],
    ["sys.io.nofity('Ready')\ufeff", [syntax, unknown]],
    ["\u0085sys.io.nofity('Ready')", [syntax]],
    ["sys.io.notify('Ready')\u00a0-> result", [syntax]],
    ["sys.io.notify('Ready') ->\u00a0result", [syntax]],
    ["sys.io.notify('Ready')\u00a0->\u00a0result", [syntax]],
    ["sys.io.notify({'nested': [' ->\u00a0result', ')']})\u00a0-> result", [syntax]],
    ["sys.io.notify({'nested': [' ->\u00a0result', ')']})->result", []],
    ["sys.io.notify('Ready') -> café", []],
    ["sys.io.notify('Ready') ->", []],
    ["sys.io.notify \t('Ready')", [syntax]],
    ["sys.io.not\u200cify('Ready')", [syntax]],
    ["sys.io.notify\u200d('Ready')", [syntax]],
    ["sys.io.notify('blend\u200ced\u200d')", []],
    ["Describe sys.io.not\u200cify in the report", []],
    ['sys.io.notify("line\u2028break", options=["a", "b"])', []],
    ['sys.io.notify("bad\\q")', [syntax]],
  ];
  const errors = text => {
    functions[node].step1 = text;
    return check(program).filter(item => item.severity === "ERROR");
  };
  for (const [text, expected] of cases) {
    const diagnostics = errors(text);
    assert.deepStrictEqual(diagnostics.map(item => item.code), expected, text);
    assert(diagnostics.every(item => item.location === location), text);
  }

  for (const name of ["notife\u0301", "notify\u0903", "\u0667\u0301",
                      "\u{10400}", "\u{11f04}", "ｎｏｔｉｆｙ"])
    assert.deepStrictEqual(errors("sys.io." + name + "('Ready')").map(item => item.code), [unknown], name);
  for (const name of ["\u0301notify", "_\u0301notify", "notify\u20dd", "name\u2163",
                      "name\u{2ebf0}", "name\u1c89", "name😀"])
    assert.deepStrictEqual(errors("sys.io." + name + "('Ready')"), [], name);
  assert.strictEqual(parseSysCall('sys.io.notify("line\u2028break")').args, '"line\u2028break"');
  assert.strictEqual(parseSysCall('sys.io.notify("bad\\q")'), null);
  assert.strictEqual(parseSysCall("sys.io.notify('Ready') -> café"), null);
  console.log("  [PASS] system call candidates, ordered diagnostics, and Unicode boundaries");
}

function test_eval_expression_string_with_operators() {
  const ctx = { msg: "ok || error" };
  assert.strictEqual(evalExpression("msg == 'ok || error'", ctx), true);
  assert.strictEqual(evalExpression("msg != 'ok || error'", ctx), false);
  const ctx2 = { status: "a && b" };
  assert.strictEqual(evalExpression("status == 'a && b'", ctx2), true);
  console.log("  [PASS] evalExpression: strings with || && handled correctly");
}

function test_eval_expression_string_comparison() {
  const ctx = { env: "production" };
  assert.strictEqual(evalExpression("env == 'production'", ctx), true);
  assert.strictEqual(evalExpression("env != 'staging'", ctx), true);
  assert.strictEqual(evalExpression("env == 'staging'", ctx), false);
  console.log("  [PASS] evalExpression: string comparison works");
}

function test_valid_sys_calls_count() {
  assert.strictEqual(VALID_SYS_CALLS.size, 24, `Expected 24, got ${VALID_SYS_CALLS.size}`);
  assert(VALID_SYS_CALLS.has("sys.run.bg"));
  assert(VALID_SYS_CALLS.has("sys.io.confirm"));
  assert(VALID_SYS_CALLS.has("sys.security.redact"));
  function inspectCatalog(runtimePath, programs, expectedRegistration) {
    const assert = require("node:assert/strict");
    const modulePath = require.resolve(runtimePath);
    const api = require(modulePath);
    const {VALID_SYS_CALLS: view} = api;
    const expectedOrder = [
      "sys.io.confirm", "sys.io.input", "sys.io.select", "sys.io.notify", "sys.io.print", "sys.io.read", "sys.io.write",
      "sys.run", "sys.run.timeout", "sys.run.bg", "sys.assert",
      "sys.llm", "sys.llm.json", "sys.llm.classify", "sys.code.exec", "sys.code.eval",
      "sys.state.get", "sys.state.set", "sys.state.save", "sys.state.load",
      "sys.event.emit", "sys.event.wait", "sys.security.audit", "sys.security.redact",
    ];
    const names = ["sys.io.print", "sys.io.preview_only"];
    const unknown = {
      severity: "ERROR",
      code: "AISOP_E_SYS_CALL_UNKNOWN",
      location: "/user/content/functions/start/step1",
      message: "Unknown AISOP system call name",
    };
    assert.strictEqual(Object.getPrototypeOf(view), Set.prototype);
    const initialOrder = [...view];
    assert.deepStrictEqual(initialOrder, expectedOrder);

    const states = [];
    function inspectState(state, expectedPublic) {
      const publicView = api.VALID_SYS_CALLS;
      assert.strictEqual(publicView, view, state);
      const membership = [publicView.size, ...names.map(name => publicView.has(name))];
      assert.deepStrictEqual(membership, expectedPublic, state);
      const registration = expectedRegistration[states.length];
      const calls = programs.map((program, i) => {
        const step = program[1].content.functions.start.step1;
        const diagnostics = api.check(program);
        const parsed = api.parseSysCall(step);
        assert.deepStrictEqual(diagnostics, registration[i] ? [] : [unknown], state + " check " + names[i]);
        assert.deepStrictEqual(parsed, {name: names[i], args: "'ok'", store: null, valid: registration[i]},
          state + " parse " + names[i]);
        return {diagnostics, parsed};
      });
      states.push({state, membership, calls});
    }

    inspectState("initial", [24, true, false]);
    assert.strictEqual(view.delete(names[0]), true);
    inspectState("delete", [23, false, false]);
    view.add(names[1]);
    inspectState("add", [24, false, true]);
    console.log(JSON.stringify({event: "sys-call-catalog-completed", module: modulePath, node: process.version, initialOrder, states}));
  }

  const system = {
    protocol: "AISOP V1.0.0",
    axiom_0: "Human_Sovereignty_and_Wellbeing",
    id: "subgraph_test",
    name: "Subgraph Test",
    version: "1.0.0",
    flow_format: "jsonflow",
  };
  const programs = ["sys.io.print('ok')", "sys.io.preview_only('ok')"].map(step1 => [
    {role: "system", content: {...system}},
    {role: "user", content: {instruction: "RUN aisop.main", aisop: {main: {start: {}}}, functions: {start: {step1}}}},
  ]);
  const modulePath = require.resolve("./flow_runtime");
  const registration = [[true, false], [true, false], [true, false]];
  const input = JSON.stringify(programs);
  const args = [
    "--input-type=commonjs", "-e",
    `(${inspectCatalog.toString()})(process.argv[1], JSON.parse(require("node:fs").readFileSync(0, "utf8")), ${JSON.stringify(registration)});`,
    "--", modulePath,
  ];
  const parentOrder = [...VALID_SYS_CALLS];
  const {spawnSync} = require("node:child_process");
  const {isDeepStrictEqual} = require("node:util");
  const child = spawnSync(process.execPath, args, {input, timeout: 30_000});
  if (child.error) {
    if (child.error.code === "ETIMEDOUT") throw new Error("Call catalog child timed out");
    throw new Error("Call catalog child failed to start");
  }
  if (child.signal !== null) throw new Error("Call catalog child was terminated");
  if (child.status !== 0) throw new Error("Call catalog child exited unsuccessfully");

  const proofText = child.stdout?.toString("utf8");
  if (!proofText?.trim()) throw new Error("Call catalog proof is missing");
  let proof;
  try {
    proof = JSON.parse(proofText);
  } catch {
    throw new Error("Call catalog proof is not valid JSON");
  }

  const calls = [
    {
      diagnostics: [],
      parsed: {name: "sys.io.print", args: "'ok'", store: null, valid: true},
    },
    {
      diagnostics: [{
        severity: "ERROR",
        code: "AISOP_E_SYS_CALL_UNKNOWN",
        location: "/user/content/functions/start/step1",
        message: "Unknown AISOP system call name",
      }],
      parsed: {name: "sys.io.preview_only", args: "'ok'", store: null, valid: false},
    },
  ];
  const expectedProof = {
    event: "sys-call-catalog-completed",
    module: modulePath,
    node: process.version,
    initialOrder: parentOrder,
    states: [
      {state: "initial", membership: [24, true, false], calls},
      {state: "delete", membership: [23, false, false], calls},
      {state: "add", membership: [24, false, true], calls},
    ],
  };
  if (!isDeepStrictEqual(proof, expectedProof)) throw new Error("Call catalog proof did not match");
  assert.deepStrictEqual([...VALID_SYS_CALLS], parentOrder);

  console.log("  [PASS] VALID_SYS_CALLS: contains all 24 entries");
}

console.log("\nsys.* System Call Tests:\n");
test_classify_step_sys_call();
test_classify_step_sub_task();
test_classify_step_natural_language();
test_parse_sys_call_confirm();
test_parse_sys_call_with_store();
test_parse_sys_call_nested();
test_parse_sys_call_invalid();
test_eval_expression_comparison();
test_eval_expression_null_check();
test_eval_expression_logical_and();
test_eval_expression_logical_or();
test_eval_expression_logical_not();
test_eval_expression_combined_logic();
test_parse_sys_call_validation();
test_sys_call_extra_closing_parenthesis();
test_initial_bare_mermaid_headers();
test_system_call_candidate_diagnostics();
test_eval_expression_string_with_operators();
test_eval_expression_string_comparison();
test_valid_sys_calls_count();
console.log("\nAll sys.* tests passed!");

// The exact JSON text is mirrored in the Python suite; do not reorder members.
const SUBGRAPH_CASES_TEXT = String.raw`[
{"id":"minimal","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"missing","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"unresolved","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_RESOLVER","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"resolved","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing"}}}}],"standalone":false,"resolver":"true","expected":[]},
{"id":"not_resolved","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing"}}}}],"standalone":false,"resolver":"false","expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"bad_resolver","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing"}}}}],"standalone":false,"resolver":"invalid","expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_RESOLVER","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"resolver_exception","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing"}}}}],"standalone":false,"resolver":"throw","expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_RESOLVER","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"call_syntax","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.x trailing"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"old_index","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"aisop['x']"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"call_main","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.main"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_MAIN","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"local_edge","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["missing"]}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_LOCAL_EDGE","location":"/user/content/aisop/main/start/next/0"}]},
{"id":"format","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FORMAT","location":"/user/content/aisop/main"}]},
{"id":"unused","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_UNUSED","location":"/user/content/aisop/helper"}]},
{"id":"empty_graph","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop/main"}]},
{"id":"single_mermaid","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nDone((End))"},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"partial","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nStart((End))\nstyle Start fill:red"},"functions":{}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/3"}]},
{"id":"error_key","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["done"]},"done":{}}},"functions":{"start":{"on_error":{"subgraph_not_found":"done"}}}}}],"standalone":true,"expected":[]},
{"id":"error_target","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"on_error":{"subgraph_not_found":"absent"}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_LOCAL_EDGE","location":"/user/content/aisop/main/start/functions/on_error/subgraph_not_found"}]},
{"id":"null_input","data":null,"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/"}]},
{"id":"array_message","data":[[],{}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/"}]},
{"id":"null_functions","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":null}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/functions"}]},
{"id":"null_function","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":null}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/functions/start"}]},
{"id":"null_node","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":null}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop/main/start"}]},
{"id":"null_graph","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":null},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop/main"}]},
{"id":"container_not_graph","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"sub":"graph TD\nA((End))"}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop/main/sub"}]},
{"id":"unicode_node","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"中文":{}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_NAME","location":"/user/content/aisop/main/中文"}]},
{"id":"invalid_graph_name","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"bad-name":{"finish":{}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_NAME","location":"/user/content/aisop/bad-name"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_UNUSED","location":"/user/content/aisop/bad-name"}]},
{"id":"missing_main","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop"}]},
{"id":"bad_store","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.x -> bad-name"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"multiline_call","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.x\nextra"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"arbitrary_step_key","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"summary":"RUN aisop.missing"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/summary"}]},
{"id":"metadata_not_step","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow","summary":"RUN aisop.missing"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"reserved_not_step","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"context_filter":{"include":["RUN aisop.missing"]}}}}}],"standalone":true,"expected":[]},
{"id":"local_before_resolver","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"helper"}},"helper":{"done":{}}},"functions":{}}}],"standalone":false,"expected":[],"resolver":"throw","expected_queries":[]},
{"id":"standalone_blocks_resolver","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.ext"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step1"}],"resolver":"throw","expected_queries":[]},
{"id":"explicit_repeats_not_merged","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"ext"}}},"functions":{"start":{"step1":"RUN aisop.ext -> value","step2":"RUN aisop.ext"}}}}],"standalone":false,"expected":[],"resolver":"true","expected_queries":["ext","ext"]},
{"id":"other_target_preparation","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"ext"}}},"functions":{"start":{"step1":"RUN aisop.prepare"}}}}],"standalone":false,"expected":[],"resolver":"true","expected_queries":["prepare","ext"]},
{"id":"shared_call_ownership","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["work"]},"work":{"next":["mainend"]},"mainend":{}},"helper":{"substart":{"next":["work"]},"work":{"next":["subend"]},"subend":{}}},"functions":{"start":{"step1":"RUN aisop.helper"},"work":{"step1":"RUN aisop.ext"}}}}],"standalone":false,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_NODE_REUSE","location":"/user/content/aisop/node_reuse/work"}],"resolver":"true","expected_queries":["ext","ext"]},
{"id":"active_join_suppresses","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"A":{"next":["sync"]},"B":{"next":["sync"]},"sync":{}}},"functions":{"sync":{"step1":"RUN aisop.missing","join":{}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/sync/functions/step1"}]},
{"id":"inactive_join_keeps_call","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"A":{"next":["sync"]},"sync":{}}},"functions":{"sync":{"step1":"RUN aisop.missing","join":{}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/sync/functions/step1"}]},
{"id":"map_suppresses","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"Read the item"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"suppressed_syntax_still_checked","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing trailing","map":{"iterator":"work"}},"work":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"delegate_map_conflict","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"helper"}},"helper":{"done":{}}},"functions":{"start":{"map":{"iterator":"work"}},"work":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CONFLICT","location":"/user/content/aisop/main/start"}]},
{"id":"shared_error_target_local","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"mstart":{"next":["same"]},"same":{},"recover":{}},"helper":{"same":{},"hend":{}}},"functions":{"mstart":{"step1":"RUN aisop.helper"},"same":{"on_error":{"default":"recover"}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_LOCAL_EDGE","location":"/user/content/aisop/helper/same/functions/on_error/default"}]},
{"id":"self_call_cycle","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"helper"}},"helper":{"hn":{}}},"functions":{"hn":{"step1":"RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CYCLE","location":"/user/content/aisop/helper/calls/helper"}]},
{"id":"mutual_call_cycle","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"alpha"}},"alpha":{"a":{}},"beta":{"b":{}}},"functions":{"a":{"step1":"RUN aisop.beta"},"b":{"step1":"RUN aisop.alpha"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CYCLE","location":"/user/content/aisop/alpha/calls/beta"},{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CYCLE","location":"/user/content/aisop/beta/calls/alpha"}]},
{"id":"control_flow_loop","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"A":{"next":["B"]},"B":{"next":["A"]}}},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"all_entry_reuse","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"shared":{"next":["mend"]},"mend":{}},"helper":{"shared":{"next":["send"]},"send":{}}},"functions":{"mend":{"step1":"RUN aisop.helper"}}}}],"standalone":true,"expected":[]},
{"id":"all_end_single_node_reuse","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["shared"]},"shared":{}},"helper":{"shared":{}}},"functions":{"start":{"step1":"RUN aisop.helper"}}}}],"standalone":true,"expected":[]},
{"id":"mixed_role_reuse","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"shared":{"next":["mend"]},"mend":{}},"helper":{"hstart":{"next":["shared"]},"shared":{"next":["hend"]},"hend":{}}},"functions":{"mend":{"step1":"RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_NODE_REUSE","location":"/user/content/aisop/node_reuse/shared"}]},
{"id":"unknown_entry_no_exemption","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nunsupported line\nShared[Read]\nEnd((End))","helper":"graph TD\nShared[Read]\nDone((End))"},"functions":{}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/2"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/node_reuse/Shared"}]},
{"id":"partial_missing_graph_still_error","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nStart[Read]\nstyle Start fill:red"},"functions":{"Start":{"step1":"RUN aisop.missing"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/line/2/node/Start/functions/step1"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/3"}]},
{"id":"quoted_mermaid_tokens","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nA[\"a --> b & c | [x]\"] --> B((End))"},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"quoted_long_edge","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nA -- \"x|& --> y\" --> B((End))"},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"grouped_endpoints","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nA & B --> C & D"},"functions":{}}}],"standalone":true,"expected":[]},
{"id":"run_label_rejected","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nA[RUN aisop.helper]"},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/A"}]},
{"id":"prefixed_delegate_rejected","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"aisop.helper"}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/start/delegate_to"}]},
{"id":"valid_call_store","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"Prepare","step2":"RUN aisop.helper -> result","step3":"Use result"}}}}],"standalone":true,"expected":[]},
{"id":"wait_for_local","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"wait_for":["missing"]}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_LOCAL_EDGE","location":"/user/content/aisop/main/start/wait_for/0"}]},
{"id":"bad_branch_type","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"branches":[]}}},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop/main/start/branches"}]},
{"id":"blank_lines_crlf","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"\r\n\r\ngraph TD\r\nA((End))\r\nstyle A fill:red"},"functions":{}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/5"}]},
{"id":"json_safe_own_keys","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"__proto__":{"next":["toString"]},"toString":{}},"constructor":{"done":{}}},"functions":{"__proto__":{"step1":"RUN aisop.constructor"}}}}],"standalone":true,"expected":[]},
{"id":"end_function_steps_preserved","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"subgraph_test","name":"Subgraph Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["done"]},"done":{}}},"functions":{"done":{"step1":"sys.io.confirm('Confirm completion?')","step2":"Publish final output"}}}}],"standalone":true,"expected":[]}
,
{"id":"rev_apostrophe_node","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nask[Don't stop] --> done((End))"},"functions":{"ask":{"step1":"Read"},"done":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_apostrophe_pipe","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[Read] -->|user's pick| b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_apostrophe_long","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na -- it's ok --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_internal_double","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[He said \"go\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_plan_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"say \\\"go\\\"\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_plan_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"path\\\\\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_plan_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[ \"x ] y\" ] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_plan_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na -- \" x \" --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_plan_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"path\\\"] --> b((End))\nkept((End))"},"functions":{"kept":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/2"}]},
{"id":"rev_empty_partial","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"path\\\"] --> b((End))"},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_SHAPE","location":"/user/content/aisop/main"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/2"}]},
{"id":"rev_missing_handler","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nask[Don't stop] --> done((End))"},"functions":{"ask":{"step1":"Read","on_error":{"default":"missing_handler"}},"done":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_LOCAL_EDGE","location":"/user/content/aisop/main/line/2/node/ask/functions/on_error/default"}]},
{"id":"rev_present_handler","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nask[Don't stop] --> done((End))"},"functions":{"ask":{"step1":"Read","on_error":{"default":"done"}},"done":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_unused_restored","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nask[Don't stop] --> done((End))","helper":"graph TD\nhEnd((End))"},"functions":{"ask":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_UNUSED","location":"/user/content/aisop/helper"}]},
{"id":"rev_delegate_preserved","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nintake[User's request] --> d[aisop.diag]","diag":"graph TD\ndiagEnd((End))"},"functions":{"intake":{"step1":"Read"},"d":{"step1":"Prepare"}}}}],"standalone":true,"expected":[],"resolver":"throw","expected_queries":[]},
{"id":"rev_partial_preserved","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[Don't stop] --> b((End))\nstyle a fill:red"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/3"}]},
{"id":"rev_partial_definite","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[Don't stop] --> b((End))\nstyle a fill:red"},"functions":{"a":{"step1":"RUN aisop.absent"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/line/2/node/a/functions/step1"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/3"}]},
{"id":"rev_cross_graph_error","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[Don't stop] --> b((End))\nstyle a fill:red","helper":"graph TD\nh[Work] --> hend((End))"},"functions":{"a":{"step1":"RUN aisop.helper"},"h":{"on_error":{"default":"absent"}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_LOCAL_EDGE","location":"/user/content/aisop/helper/line/2/node/h/functions/on_error/default"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/3"}]},
{"id":"rev_bad_delegate_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[aisop.helper extra] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"rev_bad_delegate_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[aisop.my-graph] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"rev_bad_delegate_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"aisop.helper extra\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"rev_good_delegate_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[aisop.helper] --> b((End))","helper":"graph TD\nhEnd((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[],"resolver":"throw","expected_queries":[]},
{"id":"rev_good_delegate_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"aisop.helper\"] --> b((End))","helper":"graph TD\nhEnd((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[],"resolver":"throw","expected_queries":[]},
{"id":"rev_ordinary_label_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[Review aisop.helper] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ordinary_label_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na{aisop.helper extra} --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ordinary_label_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na((aisop.helper extra)) --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ordinary_label_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[ \"aisop.helper\" ] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"rev_ordinary_label_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"x\" ] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ordinary_label_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"'x'\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_wrapper_34","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"x\" extra] --> b((End))\nkept((End))"},"functions":{"kept":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/2"}]},
{"id":"rev_bad_wrapper_39","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na['x' extra] --> b((End))\nkept((End))"},"functions":{"kept":{"step1":"Finish"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/2"}]},
{"id":"rev_mixed_0_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch,RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_0_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch,\u00a0RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_0_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch,\ufeffRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_1_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch;RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_1_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch;\u00a0RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_1_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch;\ufeffRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_2_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\uff0cRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_2_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\uff0c\u00a0RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_2_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\uff0c\ufeffRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_3_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\uff1bRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_3_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\uff1b\u00a0RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_3_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\uff1b\ufeffRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_4_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\u3001RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_4_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\u3001\u00a0RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_mixed_4_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Fetch\u3001\ufeffRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_literal_prose","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Explain the literal \"RUN aisop.helper\""}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\tRUN aisop.helper -> result\t"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_10","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\nRUN aisop.helper -> result\n"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_11","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u000bRUN aisop.helper -> result\u000b"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_12","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\fRUN aisop.helper -> result\f"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_13","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\rRUN aisop.helper -> result\r"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_32","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":" RUN aisop.helper -> result "}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_160","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u00a0RUN aisop.helper -> result\u00a0"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_5760","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u1680RUN aisop.helper -> result\u1680"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8192","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2000RUN aisop.helper -> result\u2000"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8193","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2001RUN aisop.helper -> result\u2001"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8194","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2002RUN aisop.helper -> result\u2002"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8195","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2003RUN aisop.helper -> result\u2003"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8196","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2004RUN aisop.helper -> result\u2004"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8197","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2005RUN aisop.helper -> result\u2005"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8198","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2006RUN aisop.helper -> result\u2006"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8199","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2007RUN aisop.helper -> result\u2007"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8200","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2008RUN aisop.helper -> result\u2008"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8201","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2009RUN aisop.helper -> result\u2009"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8202","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u200aRUN aisop.helper -> result\u200a"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8232","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2028RUN aisop.helper -> result\u2028"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8233","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u2029RUN aisop.helper -> result\u2029"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8239","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u202fRUN aisop.helper -> result\u202f"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_8287","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u205fRUN aisop.helper -> result\u205f"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_call_12288","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"\u3000RUN aisop.helper -> result\u3000"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\tTD\n\ta[Read] --> b((End))\t"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_11","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\u000bTD\n\u000ba[Read] --> b((End))\u000b"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_12","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\fTD\n\fa[Read] --> b((End))\f"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_160","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\u00a0TD\n\u00a0a[Read] --> b((End))\u00a0"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_12288","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\u3000TD\n\u3000a[Read] --> b((End))\u3000"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_8232","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\u2028TD\n\u2028a[Read] --> b((End))\u2028"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_ws_graph_8233","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph\u2029TD\n\u2029a[Read] --> b((End))\u2029"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_gap_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\taisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_gap_160","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u00a0aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_gap_12288","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u3000aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_gap_8232","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u2028aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_gap_8233","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u2029aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_double_space","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN  aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_store_gap","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.helper ->\u00a0result"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_boundary_28","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u001cRUN aisop.helper\u001c"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_token_28","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u001caisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_label_data_28","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u001cright\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_boundary_29","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u001dRUN aisop.helper\u001d"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_token_29","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u001daisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_label_data_29","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u001dright\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_boundary_30","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u001eRUN aisop.helper\u001e"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_token_30","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u001eaisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_label_data_30","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u001eright\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_boundary_31","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u001fRUN aisop.helper\u001f"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_token_31","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u001faisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_label_data_31","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u001fright\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_boundary_133","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u0085RUN aisop.helper\u0085"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_token_133","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\u0085aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_label_data_133","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u0085right\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_boundary_65279","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\ufeffRUN aisop.helper\ufeff"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_bad_token_65279","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN\ufeffaisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"rev_label_data_65279","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\ufeffright\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_bad_name_bom","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nbad\ufeffid[Read] --> b((End))"},"functions":{}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_NAME","location":"/user/content/aisop/main/line/2/node/bad\ufeffid"}]},
{"id":"rev_label_space_160","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u00a0right\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_label_space_12288","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u3000right\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_label_space_8232","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u2028right\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"rev_label_space_8233","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"smallfix_test","name":"Small Fix Test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"left\u2029right\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{"step1":"Finish"}}}}],"standalone":true,"expected":[]},
{"id":"semantic_join_local","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"A":{"next":["sync"]},"B":{"next":["sync"]},"sync":{}},"helper":{"done":{}}},"functions":{"sync":{"step1":"RUN aisop.helper","join":{}}}}}],"standalone":true,"expected":[]},
{"id":"semantic_join_cycle","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"A":{"next":["sync"]},"B":{"next":["sync"]},"sync":{}},"helper":{"helper_node":{}}},"functions":{"sync":{"step1":"RUN aisop.helper","join":{}},"helper_node":{"step1":"RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CYCLE","location":"/user/content/aisop/helper/calls/helper"}]},
{"id":"semantic_map_local","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"step1":"RUN aisop.helper","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"Read the item"}}}}],"standalone":true,"expected":[]},
{"id":"semantic_map_default_resolver","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"Read the item"}}}}],"standalone":false,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_RESOLVER","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"semantic_partial_join_step","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart[Read] --> done((End))\nclassDef custom fill:red","helper":{"helper_node":{}}},"functions":{"start":{"step1":"RUN aisop.missing","join":{}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/line/2/node/start/functions/step1"},{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/line/3"}]},
{"id":"semantic_map_indirect","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}},"other":{"other_node":{}}},"functions":{"start":{"step1":"RUN aisop.helper","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"RUN aisop.other"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_PARSE_PARTIAL","location":"/user/content/aisop/main/start"}]},
{"id":"semantic_conflict_and_target","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"delegate_to":"helper"}},"helper":{"done":{}}},"functions":{"start":{"step1":"RUN aisop.missing","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"Read the item"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CONFLICT","location":"/user/content/aisop/main/start"},{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"semantic_map_resolver_false","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"Read the item"}}}}],"standalone":false,"resolver":"false","expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step1"}]},
{"id":"semantic_map_resolver_true","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"semantic_test","name":"Semantic Test","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"RUN aisop.missing","map":{"items_path":"items","iterator":"work"}},"work":{"step1":"Read the item"}}}}],"standalone":false,"resolver":"true","expected":[]},
{"id":"semantic_join_edge_cycle","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"join_edge_cycle","name":"Join Edge Cycle","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"launch":{"delegate_to":"alpha","next":["main_done"]},"main_done":{}},"alpha":{"alpha_entry":{"next":["alpha_left","alpha_right"]},"alpha_left":{"next":["alpha_join"]},"alpha_right":{"next":["alpha_join"]},"alpha_join":{"next":["alpha_done"]},"alpha_done":{}},"beta":{"beta_entry":{"next":["beta_done"]},"beta_done":{}}},"functions":{"alpha_join":{"step1":"RUN aisop.beta","join":{}},"beta_entry":{"step1":"RUN aisop.alpha"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CYCLE","location":"/user/content/aisop/alpha/calls/beta"},{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CYCLE","location":"/user/content/aisop/beta/calls/alpha"}]}
,
{"id":"stage1_step_numeric_order","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step10":"RUN aisop.ten","step2":"RUN aisop.two"}}}}],"standalone":false,"expected":[],"resolver":"true","expected_queries":["two","ten"]},
{"id":"stage1_step_large_order","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step999999999999999999999999999999":"RUN aisop.large","step100":"RUN aisop.middle","step9":"RUN aisop.small"}}}}],"standalone":false,"expected":[],"resolver":"true","expected_queries":["small","middle","large"]},
{"id":"stage1_unknown_step0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step0":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/step0"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_step01","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step01":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/step01"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_Step1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"Step1":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/Step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_summary","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"summary":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/summary"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_step","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/step"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_step1x","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1x":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/step1x"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_stepx2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step-2":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/step-2"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_unknown_step_newline","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1\n":"RUN aisop.missing"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/step1\n"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":null}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":1}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":false}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":{}}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":[]}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":""}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_6","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":" \t\n"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_step_value_7","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u00a0\u3000"}}}}],"standalone":false,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_STEP_VALUE","location":"/user/content/functions/start/step1"}],"resolver":"true","expected_queries":[]},
{"id":"stage1_invalid_unknown_independent","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}},"helper":{"done":{}}},"functions":{"start":{"summary":"RUN aisop.helper","step2":"RUN aisop.missing"}}}}],"standalone":true,"expected":[{"severity":"WARNING","code":"AISOP_W_SUBGRAPH_UNUSED","location":"/user/content/aisop/helper"},{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_TARGET","location":"/user/content/aisop/main/start/functions/step2"},{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/summary"}]},
{"id":"stage1_unknown_confirmation","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"confirm":"sys.io.confirm('Approve?')"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_FUNCTION_KEY","location":"/user/content/functions/start/confirm"}]},
{"id":"stage1_mode_inline","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":"inline"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mode_agent","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":"agent"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mode_missing_zero_steps","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mode_bad_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":null}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":0}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":false}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":[]}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":{}}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":""}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_6","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":"INLINE"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_7","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":"Agent"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_8","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":" agent "}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_bad_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"execute_mode":"inline\n"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/start/execute_mode"}]},
{"id":"stage1_mode_unreachable","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"},"uncalled":{"execute_mode":null}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_EXECUTE_MODE","location":"/user/content/functions/uncalled/execute_mode"}]},
{"id":"stage1_params_empty","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_string","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_number","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"number"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_boolean","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"boolean"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_array","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"array"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_object","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"object"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_null","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"null"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_params_container_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":null}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params"}]},
{"id":"stage1_params_container_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":[]}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params"}]},
{"id":"stage1_params_container_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":0}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params"}]},
{"id":"stage1_params_container_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":false}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params"}]},
{"id":"stage1_params_container_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":"string"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params"}]},
{"id":"stage1_params_value_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":null}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":0}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":true}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":[]}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":{}}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"integer"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_6","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"String"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_7","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":" string "}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_8","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"en"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"friendly"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_value_10","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"value":"production"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/value"}]},
{"id":"stage1_params_name_null","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"null":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/null"}]},
{"id":"stage1_params_name_true","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"true":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/true"}]},
{"id":"stage1_params_name_false","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"false":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/false"}]},
{"id":"stage1_params_name_bad-name","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"bad-name":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/bad-name"}]},
{"id":"stage1_params_name_0name","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"0name":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/0name"}]},
{"id":"stage1_params_name_empty","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_PARAMS","location":"/system/content/params/"}]},
{"id":"stage1_params_own_safe_keys","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow","params":{"__proto__":"object","constructor":"string"}}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_delegate_bad_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[ aisop.helper ] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"stage1_delegate_bad_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[ \"aisop.helper\" ] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"stage1_delegate_bad_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\ufeffaisop.helper] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"stage1_delegate_bad_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[aisop.helper extra] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"stage1_delegate_bad_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[' aisop.helper '] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"stage1_delegate_quote_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\"'aisop.helper'\"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[]},
{"id":"stage1_delegate_quote_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[\" aisop.helper \"] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/aisop/main/line/2/node/a"}]},
{"id":"stage1_delegate_quote_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na[left aisop.helper] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[]},
{"id":"stage1_delegate_quote_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\na['\"aisop.helper\"'] --> b((End))"},"functions":{"a":{"step1":"Read"},"b":{}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_bad_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Explain then RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Prepare.RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u5148\u51c6\u5907\u3002RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u8bf4\u660e\uff1aRUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"\u5148\u51c6\u5907RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Don't deploy RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_6","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"sys.io.print('ok'); RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_7","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say \"unclosed RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_8","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Explain RUN aisop.helper -> 0bad"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Explain RUN aisop.helper.tail"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_bad_10","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say \\\"RUN aisop.helper\\\""}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_literal_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Explain the literal \"RUN aisop.helper\""}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Explain the literal 'RUN aisop.helper'"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"sys.io.print(\"\u8bf4\u660e\uff1aRUN aisop.helper\")"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"fooRUN aisop.helper"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"foo_RUN aisop.helper"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_5","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"https://example.test/file:1.2"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_6","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Don't stop"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_7","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"user's text"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_8","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say \"escaped \\\"RUN aisop.helper\\\" text\""}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_literal_9","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say \"path\\\\\" and continue"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_escape_0","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say \"path\\\\\" RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_escape_1","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say \"path\\\\\\\" RUN aisop.helper\""}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_escape_2","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say 'it\\'s RUN aisop.helper'"}}}}],"standalone":true,"expected":[]},
{"id":"stage1_mixed_escape_3","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say 'path\\\\' RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]},
{"id":"stage1_mixed_escape_4","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"stage1_test","name":"Stage One","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Say 'unfinished RUN aisop.helper"}}}}],"standalone":true,"expected":[{"severity":"ERROR","code":"AISOP_E_SUBGRAPH_CALL_SYNTAX","location":"/user/content/functions/start/step1"}]}
]`;
const SUBGRAPH_CASES = JSON.parse(SUBGRAPH_CASES_TEXT);
const {check, parseCall, listGraphs} = require("./flow_runtime");

function test_subgraph_contract_cases() {
  for (const test of SUBGRAPH_CASES) {
    const queries = [];
    function resolver(target) {
      queries.push(target);
      if (test.resolver === "throw") throw new Error("Expected resolver exception");
      return {true: true, false: false, invalid: "true"}[test.resolver];
    }
    const before = JSON.stringify(test.data);
    const actual = check(test.data, Object.prototype.hasOwnProperty.call(test, "resolver") ? resolver : null, test.standalone);
    const diagnostics = actual.map(({severity, code, location}) => ({severity, code, location}));
    assert(actual.every(item => typeof item.message === "string"), test.id);
    assert.deepStrictEqual(diagnostics, test.expected, test.id);
    assert.strictEqual(JSON.stringify(test.data), before, test.id);
    if (Object.prototype.hasOwnProperty.call(test, "expected_queries")) assert.deepStrictEqual(queries, test.expected_queries, test.id);
  }
  console.log("  [PASS] subgraphs: " + SUBGRAPH_CASES.length + " independent diagnostic cases and resolver positions");
}

const ROUTE_CONFLICT_CASES_TEXT = String.raw`[
{"id":"route_condition_forward","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|same| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"]],"file":true},
{"id":"route_condition_reverse","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| right\nstart -->|same| left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"]]},
{"id":"route_condition_repeat","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|same| left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"same":"left"}}}},
{"id":"route_condition_third","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nthird\nstart -->|same| left\nstart -->|same| left\nstart -->|same| right\nstart -->|same| right\nstart -->|same| third\nstart -->|same| left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/7/node/start/branches/same"]]},
{"id":"route_error_forward","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -.-> left\nstart -.-> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/error"]],"file":true},
{"id":"route_error_reverse","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -.-> right\nstart -.-> left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/error"]]},
{"id":"route_error_repeat","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -.-> left\nstart -.-> left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"error":"left"}}},
{"id":"route_error_third","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nthird\nstart -.-> left\nstart -.-> left\nstart -.-> right\nstart -.-> right\nstart -.-> third\nstart -.-> left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/7/node/start/error"]]},
{"id":"route_sorted_first_error","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|first| left\nstart -.-> left\n%% retained line\n%% retained line\n%% retained line\nstart -->|first| right\nstart -.-> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/10/node/start/error"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/9/node/start/branches/first"]],"file":true},
{"id":"route_error_label_separate","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|error| left\nstart -.-> left\nstart -.-> right\nstart -->|error| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/start/error"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/7/node/start/branches/error"]]},
{"id":"route_distinct_sources_and_labels","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|other| right\nleft -->|same| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"same":"left","other":"right"}},"left":{"next":["right"],"branches":{"same":"right"}}}},
{"id":"route_distinct_graphs","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart --> invoke","helper":"graph TD\nstart -->|same| helper_end"},"functions":{"start":{"step1":"Process the input."},"invoke":{"step1":"RUN aisop.helper"}}}}],"expected":[]},
{"id":"route_group_normal","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart & peer --> right & left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["right","left"]},"peer":{"next":["right","left"]}}},
{"id":"route_group_condition","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart & peer -->|shared| left & right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/peer/branches/shared"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/start/branches/shared"]]},
{"id":"route_group_error","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart & peer -.-> left & right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/peer/error"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/start/error"]]},
{"id":"route_group_condition_sources","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart & peer -->|shared| left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"branches":{"shared":"left"}},"peer":{"branches":{"shared":"left"}}}},
{"id":"route_group_error_sources","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart & peer -.-> left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"error":"left"},"peer":{"error":"left"}}},
{"id":"route_group_condition_same_target","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart -->|shared| left & left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"branches":{"shared":"left"}}}},
{"id":"route_group_error_same_target","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\npeer\nright\nleft\nstart -.-> left & left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"error":"left"}}},
{"id":"route_single_group_normal","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart\nright\nleft\nstart --> right & left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["right","left"]}}},
{"id":"route_single_group_condition","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|shared| left & right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/4/node/start/branches/shared"]]},
{"id":"route_single_group_error","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -.-> left & right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/4/node/start/error"]]},
{"id":"route_short_long","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -- same --> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"]]},
{"id":"route_trim_and_outer_quotes","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->| same | left\nstart -- 'same' --> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"]]},
{"id":"route_quoted_inner_space","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -- ' same ' --> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"same":"left"," same ":"right"}}}},
{"id":"route_pointer_escape","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|route~/ok| left\nstart -->|route~/ok| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/route~0~1ok"]]},
{"id":"route_empty_label_conflict","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|| left\nstart -->|\"\"| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/"]]},
{"id":"route_empty_label_separate","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|| right\nstart -.-> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"":"right"},"error":"right"}}},
{"id":"route_key_proto_repeat","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|__proto__| left\nstart -->|__proto__| left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"__proto__":"left"}}}},
{"id":"route_key_proto_conflict","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|__proto__| left\nstart -->|__proto__| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/__proto__"]]},
{"id":"route_key_constructor_repeat","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|constructor| left\nstart -->|constructor| left"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"constructor":"left"}}}},
{"id":"route_key_constructor_conflict","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|constructor| left\nstart -->|constructor| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/constructor"]]},
{"id":"route_escaped_quote_equal","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|\"a\\\"b\"| left\nstart -- 'a\\\"b' --> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/a\\\"b"]]},
{"id":"route_escaped_quote_distinct","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|\"a\\\"b\"| left\nstart -- 'a\"b' --> right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[],"routes":{"start":{"next":["left"],"branches":{"a\\\"b":"left","a\"b":"right"}}}},
{"id":"route_partial_middle","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nleft[unfinished\nstart -->|same| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/5"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/start/branches/same"]]},
{"id":"route_partial_middle_crlf","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\r\nstart --> left\r\nleft --> right\r\nstart -->|same| left\r\nleft[unfinished\r\nstart -->|same| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/5"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/start/branches/same"]]},
{"id":"route_partial_before","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nleft[unfinished\nstart -->|same| left\nstart -->|same| right"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/4"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/6/node/start/branches/same"]]},
{"id":"route_partial_after","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|same| right\nleft[unfinished"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"],["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/6"]]},
{"id":"route_discard_incomplete_lf","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|same| right --> left[unfinished"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/5"]],"routes":{"start":{"next":["left"],"branches":{"same":"left"}}}},
{"id":"route_discard_incomplete_crlf","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\r\nstart --> left\r\nleft --> right\r\nstart -->|same| left\r\nstart -->|same| right --> left[unfinished"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/5"]],"routes":{"start":{"next":["left"],"branches":{"same":"left"}}}},
{"id":"route_unused_warning","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"route_test","name":"Route test","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|same| right","helper":"graph TD\nhelper_node((End))"},"functions":{"start":{"step1":"Process the input."}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_UNUSED","/user/content/aisop/helper"],["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"]]}
]`;

function test_mermaid_route_conflicts() {
  const fs = require("fs");
  const os = require("os");

  const cases = JSON.parse(ROUTE_CONFLICT_CASES_TEXT);
  for (const test of cases) {
    function assertValidation(action, firstError) {
      if (firstError === undefined) {
        action();
        return;
      }
      const [, code, location] = firstError;
      assert.throws(
        action,
        error => error.constructor === Error && error.message.startsWith(code + " at " + location + ":"),
        test.id,
      );
    }

    for (const standalone of [false, true]) {
      const diagnostics = check(test.data, null, standalone).map(item => [item.severity, item.code, item.location]);
      assert.deepStrictEqual(diagnostics, test.expected, test.id + " standalone=" + standalone);
    }
    const firstError = test.expected.find(issue => issue[0] === "ERROR");
    assertValidation(() => validate(test.data), firstError);
    if (test.file) {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), "aisop-routes-"));
      const filename = path.join(directory, "routes.aisop.json");
      try {
        fs.writeFileSync(filename, JSON.stringify(test.data), "utf8");
        assertValidation(() => load(filename), firstError);
      } finally {
        fs.rmSync(filename, {force: true});
        fs.rmdirSync(directory);
      }
    }
    const nodes = parseMermaid(getTasks(test.data).main).nodes;
    for (const [name, route] of Object.entries(test.routes || {})) {
      assert.deepStrictEqual(JSON.parse(JSON.stringify(nodes[name])), route, test.id + " node " + name);
    }
    if (test.id.startsWith("route_key_")) {
      const key = test.id.includes("_proto_") ? "__proto__" : "constructor";
      assert.strictEqual(Object.getPrototypeOf(nodes.start.branches), Object.prototype, test.id);
      assert(Object.hasOwn(nodes.start.branches, key), test.id);
      assert.strictEqual(Object.getPrototypeOf({}), Object.prototype, test.id);
    }
  }
  console.log("  [PASS] Mermaid routes: " + cases.length + " shared cases");
}

const JSON_FLOW_NEXT_CASES_TEXT = String.raw`[
{"id":"next_topology_mermaid","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> fork\nfork --> right & left\nright((End))\nleft((End))"},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_topology_jsonflow","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["fork"]},"fork":{"next":["right","left"]},"right":{},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_omitted_terminal","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_omitted_branches","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"branches":{"ready":"left"}},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_serial","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["left"]},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_parallel_order","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["right","left"]},"right":{},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_empty","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":[]}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next"]]},
{"id":"next_empty_with_branches","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":[],"branches":{"ready":"left"}},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next"]]},
{"id":"next_repeat","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["left","left"]},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/1"]]},
{"id":"next_first_repeat_only","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["right","left","right","left"]},"right":{},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/2"]]},
{"id":"next_exact_names","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["left","Left","left"]},"left":{},"Left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/2"]]},
{"id":"next_wrong_container","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":null},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next"]],"skip_view":true},
{"id":"next_wrong_member","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":[null]},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/0"]]},
{"id":"next_unknown_targets","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["missing","missing"]},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/0"],["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/1"]]},
{"id":"next_invalid_declared_name","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["bad-name","bad-name"]},"bad-name":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_NAME","/user/content/aisop/main/bad-name"]]},
{"id":"next_member_then_duplicate","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":[null,"left","left"]},"left":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/0"],["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/2"]]},
{"id":"next_hybrid_positive","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["left"]},"left":{}},"helper":"graph TD\nforeign((End))"},"functions":{"start":{"step1":"RUN aisop.helper"}}}}],"expected":[]},
{"id":"next_hybrid_cross_graph","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["foreign","left","foreign","left"]},"left":{}},"helper":"graph TD\nforeign((End))"},"functions":{"start":{"step1":"RUN aisop.helper"}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/0"],["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/2"],["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/3"]],"resolver":true},
{"id":"next_hybrid_partial","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"hybrid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["foreign","left","foreign","left"]},"left":{}},"helper":"graph TD\nforeign((End))\nforeign[unfinished"},"functions":{"start":{"step1":"RUN aisop.helper"}}}}],"expected":[["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/helper/line/3"],["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/0"],["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/2"],["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/3"]]},
{"id":"next_mismatch_mermaid_declared","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":[]}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_FORMAT","/user/content/aisop/main"],["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next"]]},
{"id":"next_mismatch_jsonflow_declared","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft((End))"},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_FORMAT","/user/content/aisop/main"]]},
{"id":"next_mermaid_normal_dedup","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> right & left\nstart --> right\nstart --> left\nright((End))\nleft((End))"},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[]},
{"id":"next_mermaid_conflict_partial","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"mermaid"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":"graph TD\nstart --> left\nleft --> right\nstart -->|same| left\nstart -->|same| right\nleft[unfinished"},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_ROUTE_CONFLICT","/user/content/aisop/main/line/5/node/start/branches/same"],["WARNING","AISOP_W_SUBGRAPH_PARSE_PARTIAL","/user/content/aisop/main/line/6"]]},
{"id":"next_multiple_errors_order","data":[{"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"next_contract","name":"Next contract","version":"1.0.0","flow_format":"jsonflow"}},{"role":"user","content":{"instruction":"RUN aisop.main","aisop":{"main":{"start":{"next":["right","a","b","c","d","e","f","g","h","missing","right"]},"right":{},"a":{},"b":{},"c":{},"d":{},"e":{},"f":{},"g":{},"h":{}}},"functions":{"start":{"step1":"Read the input."}}}}],"expected":[["ERROR","AISOP_E_SUBGRAPH_SHAPE","/user/content/aisop/main/start/next/10"],["ERROR","AISOP_E_SUBGRAPH_LOCAL_EDGE","/user/content/aisop/main/start/next/9"]]}
]`;


function test_json_flow_next() {
  const fs = require("fs");
  const os = require("os");
  const cases = JSON.parse(JSON_FLOW_NEXT_CASES_TEXT);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "aisop-next-"));
  const filename = path.join(directory, "next.aisop.json");
  const diagnostics = issues => issues.map(item => [item.severity, item.code, item.location]);

  try {
    for (const test of cases) {
      const raw = JSON.stringify(test.data);
      fs.writeFileSync(filename, raw, "utf8");

      for (const standalone of [false, true]) {
        const data = JSON.parse(raw);
        assert.deepStrictEqual(diagnostics(check(data, null, standalone)), test.expected, test.id);
        assert.deepStrictEqual(data, test.data, test.id);
      }

      if (test.resolver) {
        const resolverCalls = [];
        const data = JSON.parse(raw);
        const issues = check(data, target => { resolverCalls.push(target); return true; });
        assert.deepStrictEqual(diagnostics(issues), test.expected, test.id);
        assert.deepStrictEqual(resolverCalls, [], test.id);
        assert.deepStrictEqual(data, test.data, test.id);
      }

      const data = JSON.parse(raw);
      const first = test.expected.find(issue => issue[0] === "ERROR");
      for (const action of [() => validate(data), () => load(filename)]) {
        if (first) {
          assert.throws(
            action,
            error => error.constructor === Error && error.message.startsWith(first[1] + " at " + first[2] + ":"),
            test.id,
          );
        } else {
          assert.doesNotThrow(action, test.id);
        }
      }
      assert.deepStrictEqual(data, test.data, test.id);
      assert.strictEqual(fs.readFileSync(filename, "utf8"), raw, test.id);
    }
  } finally {
    fs.rmSync(filename, {force: true});
    fs.rmdirSync(directory);
  }
  console.log("  [PASS] JSON Flow next: " + cases.length + " shared cases");
}


function test_json_flow_next_host_arrays() {
  const test = JSON.parse(JSON_FLOW_NEXT_CASES_TEXT).find(entry => entry.id === "next_serial");
  const location = "/user/content/aisop/main/start/next";
  const inputs = [
    [["left"], null],
    [[], ""],
    [["left", "left"], "/1"],
    [new Array(2), null],
    [[, "left", , "left"], "/3"],
  ];
  for (const [host, suffix] of inputs) {
    Object.defineProperty(host, "entries", {value: null});
    const descriptors = Object.getOwnPropertyDescriptors(host);
    const data = JSON.parse(JSON.stringify(test.data));
    const node = data[1].content.aisop.main.start;
    node.next = host;
    const expected = suffix === null ? [] : [["ERROR", "AISOP_E_SUBGRAPH_SHAPE", location + suffix]];
    for (const standalone of [false, true]) {
      const diagnostics = check(data, null, standalone).map(item => [item.severity, item.code, item.location]);
      assert.deepStrictEqual(diagnostics, expected);
    }
    if (suffix === null) {
      assert.strictEqual(validate(data), undefined);
    } else {
      assert.throws(
        () => validate(data),
        error => error.constructor === Error && error.message.startsWith("AISOP_E_SUBGRAPH_SHAPE at " + location + suffix + ":"),
      );
    }
    assert.strictEqual(node.next, host);
    assert.deepStrictEqual(Object.getOwnPropertyDescriptors(host), descriptors);
  }
  console.log("  [PASS] JSON Flow next: 5 host array cases");
}


function test_subgraph_call_api() {
  assert.deepStrictEqual(parseCall(" RUN aisop.extract -> result "), {target: "extract", store: "result"});
  assert.deepStrictEqual(parseCall("RUN aisop.extract"), {target: "extract", store: null});
  for (const value of [null, [], "RUN aisop.中文", "RUN aisop.x extra", "RUN aisop.x -> 0bad", "RUN aisop.x\nRUN aisop.y"])
    assert.strictEqual(parseCall(value), null);
  const data = JSON.parse(SUBGRAPH_CASES_TEXT)[12].data;
  assert.deepStrictEqual(listGraphs(data), [{name: "main", format: "jsonflow"}, {name: "helper", format: "jsonflow"}]);
  for (const test of SUBGRAPH_CASES) {
    if (test.id.startsWith("rev_ws_call_")) {
      assert.deepStrictEqual(parseCall(test.data[1].content.functions.start.step1), {target: "helper", store: "result"}, test.id);
    } else if (["rev_bad_gap_", "rev_bad_boundary_", "rev_bad_token_", "rev_mixed_"].some(prefix => test.id.startsWith(prefix)) || ["rev_bad_double_space", "rev_bad_store_gap"].includes(test.id)) {
      assert.strictEqual(parseCall(test.data[1].content.functions.start.step1), null, test.id);
    }
  }
  console.log("  [PASS] subgraphs: call and graph-list APIs");
}

function test_subgraph_mermaid_subset() {
  for (const [edge, key] of [["-->", "next"], ["-->|yes|", "branches"], ["--> |yes|", "branches"], ["-- yes -->", "branches"], ["-.->", "error"]]) {
    const parsed = parseMermaid("graph TD\nA[Read] " + edge + " B((End))");
    assert.deepStrictEqual(parsed.nodes.A[key], key === "next" ? ["B"] : key === "branches" ? {yes: "B"} : "B");
    assert.strictEqual(parsed.node_types.B, "end");
  }
  const grouped = parseMermaid("graph TD\nA & B --> C & D").nodes;
  assert.deepStrictEqual(grouped.A.next, ["C", "D"]);
  assert.deepStrictEqual(grouped.B.next, ["C", "D"]);
  const quoted = parseMermaid('graph TD\nA["a --> b & c | [x]"] --> B((End))');
  assert.strictEqual(quoted.node_labels.A, "a --> b & c | [x]");
  assert.deepStrictEqual(Object.keys(parseMermaid("graph TD\nOnly((End))").nodes), ["Only"]);
  for (const [id, label] of [
    ["rev_plan_1", "say \\\"go\\\""],
    ["rev_plan_2", "path\\\\"],
    ["rev_plan_3", ' "x ] y" '],
    ["rev_internal_double", 'He said "go"'],
    ["rev_apostrophe_long", null],
  ]) {
    const test = SUBGRAPH_CASES.find(item => item.id === id);
    const parsed = parseMermaid(test.data[1].content.aisop.main);
    assert.deepStrictEqual(Object.keys(parsed.nodes), ["a", "b"], id);
    if (label !== null) {
      assert.strictEqual(parsed.node_labels.a, label, id);
      assert.deepStrictEqual(parsed.nodes.a.next, ["b"], id);
    } else assert.deepStrictEqual(parsed.nodes.a.branches, {"it's ok": "b"}, id);
  }
  for (const [id, label] of [["rev_plan_4", " x "], ["rev_apostrophe_pipe", "user's pick"]]) {
    const test = SUBGRAPH_CASES.find(item => item.id === id);
    const parsed = parseMermaid(test.data[1].content.aisop.main);
    assert.deepStrictEqual(Object.keys(parsed.nodes), ["a", "b"], id);
    assert.deepStrictEqual(parsed.nodes.a.branches, {[label]: "b"}, id);
  }
  const partial = SUBGRAPH_CASES.find(item => item.id === "rev_plan_5");
  assert.deepStrictEqual(Object.keys(parseMermaid(partial.data[1].content.aisop.main).nodes), ["kept"]);
  for (const test of SUBGRAPH_CASES) {
    if (test.id.startsWith("rev_label_space_") || test.id.startsWith("rev_label_data_")) {
      const point = Number(test.id.split("_").at(-1));
      const parsed = parseMermaid(test.data[1].content.aisop.main);
      assert.strictEqual(parsed.node_labels.a, "left" + String.fromCodePoint(point) + "right", test.id);
      assert.deepStrictEqual(parsed.nodes.a.next, ["b"], test.id);
    } else if (test.id.startsWith("rev_ws_graph_")) {
      const parsed = parseMermaid(test.data[1].content.aisop.main);
      assert.deepStrictEqual(Object.keys(parsed.nodes), ["a", "b"], test.id);
      assert.deepStrictEqual(parsed.nodes.a.next, ["b"], test.id);
    }
  }
  const data = JSON.parse(JSON.stringify(SUBGRAPH_CASES.find(item => item.id === "rev_plan_1").data));
  const graphs = data[1].content.aisop;
  for (const endpoint of ['a[x][y]', 'a["x"] extra[y]', 'a{x}{y}', 'a((First))((Second))']) {
    graphs.main = "graph TD\na --> b((End))\n" + endpoint;
    assert.deepStrictEqual(parseMermaid(graphs.main).node_labels, {b: "End"}, endpoint);
    const issues = check(data, null, true);
    assert.deepStrictEqual(issues.map(item => [item.code, item.location]), [
      ["AISOP_W_SUBGRAPH_PARSE_PARTIAL", "/user/content/aisop/main/line/3"]
    ], endpoint);
  }

  graphs.main = "graph TD\na[list [1] ok] --> b((f(x)))";
  assert.deepStrictEqual(parseMermaid(graphs.main).node_labels, {a: "list [1] ok", b: "f(x)"});
  assert.deepStrictEqual(check(data, null, true), []);

  graphs.main = "graph TD\na --> b((End))\na[RUN aisop.helper]\na[aisop.helper extra]\na[Last]";
  assert.deepStrictEqual(parseMermaid(graphs.main).node_labels, {a: "Last", b: "End"});
  const issues = check(data, null, true);
  assert.deepStrictEqual(issues.map(item => [item.code, item.location]), [
    ["AISOP_E_SUBGRAPH_CALL_SYNTAX", "/user/content/aisop/main/line/3/node/a"],
    ["AISOP_E_SUBGRAPH_CALL_SYNTAX", "/user/content/aisop/main/line/4/node/a"]
  ]);
  graphs.main = "graph TD\na --> b((End))\na[First]\na[Last]";
  assert.deepStrictEqual(parseMermaid(graphs.main).node_labels, {a: "Last", b: "End"});
  assert.deepStrictEqual(check(data, null, true), []);
  console.log("  [PASS] subgraphs: arrows, groups, shapes and every label occurrence");
}

function test_subgraph_safe_keys() {
  const parsed = parseMermaid('graph TD\n__proto__[Start] --> constructor[Work]\nconstructor -- "__proto__" --> toString[Handler]\n__proto__ -.-> toString');
  const nodes = parsed.nodes;
  for (const key of ["__proto__", "constructor", "toString"]) assert(Object.prototype.hasOwnProperty.call(nodes, key));
  assert.deepStrictEqual(nodes.__proto__.next, ["constructor"]);
  assert.strictEqual(nodes.__proto__.error, "toString");
  assert(Object.prototype.hasOwnProperty.call(nodes.constructor.branches, "__proto__"));
  assert.strictEqual(nodes.constructor.branches.__proto__, "toString");
  const test = SUBGRAPH_CASES.find(item => item.id === "json_safe_own_keys");
  assert(Object.prototype.hasOwnProperty.call(test.data[1].content.aisop.main, "__proto__"));
  for (const target of [Object.prototype, Object, Object.prototype.toString])
    for (const key of ["next", "error", "branches"]) assert(!Object.prototype.hasOwnProperty.call(target, key), key);
  assert.strictEqual(Object.getPrototypeOf({}), Object.prototype);
  console.log("  [PASS] subgraphs: safe keys preserve next, error and branches");
}

function test_subgraph_validate_warning_boundary() {
  const warning = SUBGRAPH_CASES.find(item => item.id === "unused").data;
  assert.strictEqual(validate(warning), undefined);
  assert(check(warning).some(item => item.severity === "WARNING"));
  assert.throws(() => validate(SUBGRAPH_CASES.find(item => item.id === "call_syntax").data), Error);
  for (const id of ["rev_plan_1", "rev_plan_2", "rev_plan_3", "rev_plan_4", "rev_plan_5", "rev_present_handler"])
    assert.doesNotThrow(() => validate(SUBGRAPH_CASES.find(item => item.id === id).data), id);
  for (const id of ["rev_empty_partial", "rev_missing_handler"])
    assert.throws(() => validate(SUBGRAPH_CASES.find(item => item.id === id).data), Error, id);
  console.log("  [PASS] subgraphs: validate raises only for errors");
}

function test_subgraph_invalid_local_no_fallback() {
  const data = JSON.parse(SUBGRAPH_CASES_TEXT)[1].data;
  data[1].content.aisop.missing = null;
  const queries = [];
  const result = check(data, target => {queries.push(target); return true;});
  assert.strictEqual(queries.length, 0);
  assert(result.some(item => item.code === "AISOP_E_SUBGRAPH_TARGET"));
  assert(result.some(item => item.code === "AISOP_E_SUBGRAPH_SHAPE"));
  console.log("  [PASS] subgraphs: invalid local graph cannot use external fallback");
}

function test_subgraph_delegate_branches() {
  for (const [body, fmt] of [[{Start: {delegate_to: "helper", branches: {ok: "End"}}, End: {}}, "jsonflow"],
    ["graph TD\nStart[aisop.helper] -->|ok| End((End))", "hybrid"]]) {
    const data = JSON.parse(SUBGRAPH_CASES_TEXT)[0].data;
    data[0].content.flow_format = fmt;
    data[1].content.aisop = {main: body, helper: {done: {}}};
    assert.deepStrictEqual(check(data, null, true), []);
    const info = listNodes(data)[0];
    assert.strictEqual(info.type, "delegate");
    assert.deepStrictEqual(info.branches, {ok: "End"});
  }
  console.log("  [PASS] subgraphs: delegation precedes but preserves branches");
}

function test_subgraph_join_calls_counted() {
  const data = JSON.parse(SUBGRAPH_CASES_TEXT)[0].data;
  data[1].content.aisop = {main: {A: {next: ["sync"]}, B: {next: ["sync"]}, sync: {}}, helper: {done: {}}};
  data[1].content.functions = {sync: {step1: "RUN aisop.helper", join: {}}};
  const queries = [];
  const result = check(data, target => {queries.push(target); return true;});
  assert.strictEqual(queries.length, 0);
  assert.deepStrictEqual(result, []);
  for (const id of ["semantic_join_local", "semantic_map_local", "semantic_map_default_resolver", "semantic_map_indirect"])
    assert.doesNotThrow(() => validate(SUBGRAPH_CASES.find(item => item.id === id).data), id);
  for (const id of ["delegate_map_conflict", "semantic_join_cycle", "semantic_conflict_and_target", "semantic_join_edge_cycle"])
    assert.throws(() => validate(SUBGRAPH_CASES.find(item => item.id === id).data), Error, id);
  const cycle = SUBGRAPH_CASES.find(item => item.id === "semantic_join_edge_cycle").data;
  const withoutJoin = JSON.parse(JSON.stringify(cycle));
  withoutJoin[1].content.functions.alpha_join.step1 = "Read the merged result";
  assert.deepStrictEqual(check(withoutJoin, null, true).map(({severity, code, location}) => ({severity, code, location})), [
    {severity: "WARNING", code: "AISOP_W_SUBGRAPH_UNUSED", location: "/user/content/aisop/beta"}
  ]);
  assert.doesNotThrow(() => validate(withoutJoin));
  const withoutBack = JSON.parse(JSON.stringify(cycle));
  withoutBack[1].content.functions.beta_entry.step1 = "Read the context";
  assert.deepStrictEqual(check(withoutBack, null, true), []);
  assert.doesNotThrow(() => validate(withoutBack));
  console.log("  [PASS] subgraphs: join/map steps count as references; error and warning boundaries remain");
}

function test_example_config_status_literal() {
  const fs = require("fs"), path = require("path");
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, "example_syscalls.aisop.json"), "utf8"));
  const step = data[1].content.functions.validate.step4;
  assert.strictEqual(step, "sys.assert('config_status == \"valid\"', 'Invalid configuration')");
  assert.strictEqual(evalExpression('config_status == "valid"', {config_status: "valid"}), true);
  assert.strictEqual(evalExpression('config_status == "valid"', {config_status: "invalid"}), false);
  console.log("  [PASS] example: config_status compares with a quoted string");
}
function test_stage1_static_contract() {
  for (const [id, suffix] of [
    ["stage1_unknown_confirmation", "FUNCTION_KEY"],
    ["stage1_step_value_0", "STEP_VALUE"],
    ["stage1_mode_unreachable", "EXECUTE_MODE"],
    ["stage1_params_value_8", "PARAMS"],
    ["stage1_delegate_bad_0", "CALL_SYNTAX"],
    ["stage1_mixed_bad_5", "CALL_SYNTAX"],
  ]) {
    const test = SUBGRAPH_CASES.find(item => item.id === id);
    assert.throws(() => validate(test.data), error => error.message.startsWith("AISOP_E_SUBGRAPH_" + suffix), id);
  }
  for (const id of ["stage1_mode_missing_zero_steps", "stage1_mode_agent", "stage1_params_null", "stage1_params_own_safe_keys", "stage1_mixed_literal_0"])
    assert.doesNotThrow(() => validate(SUBGRAPH_CASES.find(item => item.id === id).data), id);
  const test = SUBGRAPH_CASES.find(item => item.id === "stage1_delegate_quote_0");
  const parsed = parseMermaid(test.data[1].content.aisop.main);
  assert.strictEqual(parsed.node_labels.a, "'aisop.helper'");
  assert(!Object.prototype.hasOwnProperty.call(parsed.nodes.a, "delegate_to"));
  assert.deepStrictEqual(Object.keys(parsed).sort(), ["node_labels", "node_types", "nodes"]);
  console.log("  [PASS] stage one: strict fields, validate boundary and original label projection");
}


// Common inputs stay ASCII-escaped in source; decoding belongs to the tests.
const EXPRESSION_CASES_TEXT = String.raw`[
{"id":"probe_01_missing","expression":"account_id != null","context":{},"error":"AISOP_E_EXPR_UNDEFINED"},
{"id":"probe_02_null","expression":"account_id != null","context":{"account_id":null},"value":false},
{"id":"probe_03_unquoted","expression":"config_status == valid","context":{"config_status":"valid"},"error":"AISOP_E_EXPR_UNDEFINED"},
{"id":"probe_04_quoted","expression":"config_status == \"valid\"","context":{"config_status":"valid"},"value":true},
{"id":"probe_05_bool_number","expression":"1 == true","context":{},"value":false},
{"id":"probe_06_exponent","expression":"1e3 == 1000","context":{},"value":true},
{"id":"probe_07_bare_array","expression":"items","context":{"items":[]},"error":"AISOP_E_EXPR_TYPE"},
{"id":"probe_08_prototype","expression":"x.constructor","context":{"x":{}},"error":"AISOP_E_EXPR_UNDEFINED"},
{"id":"probe_09_unary","expression":"!a == b","context":{"a":true,"b":false},"value":true},
{"id":"probe_10_operators","expression":"s == 'a&&b'","context":{"s":"a&&b"},"value":true},
{"id":"probe_11_quote","expression":"s == 'it\\'s'","context":{"s":"it's"},"value":true},
{"id":"probe_12_deployment","expression":"was_deployed == true","context":{"was_deployed":true},"value":true},
{"id":"unary_precedence","expression":"!a == b","context":{"a":true,"b":1},"value":false},
{"id":"not_number","expression":"!a","context":{"a":1},"error":"AISOP_E_EXPR_TYPE"},
{"id":"not_twice","expression":"!!a","context":{"a":true},"value":true},
{"id":"not_null","expression":"!a","context":{"a":null},"error":"AISOP_E_EXPR_TYPE"},
{"id":"logical_and_type","expression":"true && 1","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"logical_or_type","expression":"false || 0","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"and_left_type","expression":"0 && missing","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"or_left_type","expression":"1 || missing","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"final_string","expression":"'ok'","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"final_number","expression":"1","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"final_object","expression":"x","context":{"x":{}},"error":"AISOP_E_EXPR_TYPE"},
{"id":"final_null","expression":"null","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"short_and","expression":"false && missing","context":{},"value":false},
{"id":"short_or","expression":"true || missing.value","context":{},"value":true},
{"id":"priority","expression":"true || false && false","context":{},"value":true},
{"id":"comparison_priority","expression":"1 == 1 && 2 > 1 || false","context":{},"value":true},
{"id":"left_missing","expression":"missing || true","context":{},"error":"AISOP_E_EXPR_UNDEFINED"},
{"id":"member_missing","expression":"x.value == null","context":{"x":{}},"error":"AISOP_E_EXPR_UNDEFINED"},
{"id":"null_receiver","expression":"x.value == null","context":{"x":null},"error":"AISOP_E_EXPR_TYPE"},
{"id":"array_receiver","expression":"items.length == 0","context":{"items":[]},"error":"AISOP_E_EXPR_TYPE"},
{"id":"nested_own","expression":"x.value == 1","context":{"x":{"value":1}},"value":true},
{"id":"member_keyword","expression":"x.true == false","context":{"x":{"true":false}},"value":true},
{"id":"own_prototype_name","expression":"x.constructor == 'data'","context":{"x":{"constructor":"data"}},"value":true},
{"id":"root_keyword","expression":"true","context":{"true":false},"value":true},
{"id":"ordinary_True","expression":"True","context":{"True":true},"value":true},
{"id":"ordinary_None","expression":"None == null","context":{"None":null},"value":true},
{"id":"ordinary_undefined","expression":"undefined","context":{"undefined":false},"value":false},
{"id":"keyword_prefix","expression":"true_value","context":{"true_value":true},"value":true},
{"id":"null_context","expression":"true","context":null,"value":true},
{"id":"root_array","expression":"true","context":[],"error":"AISOP_E_EXPR_TYPE"},
{"id":"root_string","expression":"true","context":"x","error":"AISOP_E_EXPR_TYPE"},
{"id":"root_boolean","expression":"true","context":false,"error":"AISOP_E_EXPR_TYPE"},
{"id":"root_number","expression":"true","context":1,"error":"AISOP_E_EXPR_TYPE"},
{"id":"different_types","expression":"'1' != 1","context":{},"value":true},
{"id":"object_null","expression":"x == null","context":{"x":{}},"value":false},
{"id":"array_null","expression":"x != null","context":{"x":[]},"value":true},
{"id":"null_null","expression":"null == null","context":{},"value":true},
{"id":"same_object_kind","expression":"a == b","context":{"a":{},"b":{}},"error":"AISOP_E_EXPR_TYPE"},
{"id":"same_array_kind","expression":"a != b","context":{"a":[],"b":[]},"error":"AISOP_E_EXPR_TYPE"},
{"id":"different_containers","expression":"a == b","context":{"a":{},"b":[]},"value":false},
{"id":"string_order","expression":"'a' < 'b'","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"bool_order","expression":"true > false","context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"negative_zero","expression":"-0 == 0","context":{},"value":true},
{"id":"decimal","expression":"0.1 == 0.1","context":{},"value":true},
{"id":"underflow","expression":"1e-400 == 0","context":{},"value":true},
{"id":"max_literal","expression":"9007199254740991 == 9007199254740991","context":{},"value":true},
{"id":"min_literal","expression":"-9007199254740991 < 0","context":{},"value":true},
{"id":"max_context","expression":"x == 9007199254740991","context":{"x":9007199254740991},"value":true},
{"id":"range_context","expression":"x == 0","context":{"x":9007199254740992},"error":"AISOP_E_EXPR_RANGE"},
{"id":"min_range_context","expression":"x < 0","context":{"x":-9007199254740992},"error":"AISOP_E_EXPR_RANGE"},
{"id":"lazy_bad_context","expression":"true || x","context":{"x":"\ud800"},"value":true},
{"id":"lazy_context_range","expression":"false && x","context":{"x":1e+300},"value":false},
{"id":"bad_context_unicode","expression":"s == 'x'","context":{"s":"\ud800"},"error":"AISOP_E_EXPR_TYPE"},
{"id":"paired_context","expression":"s == '\ud83d\ude00'","context":{"s":"\ud83d\ude00"},"value":true},
{"id":"data_control","expression":"s == '\\u0000\\n'","context":{"s":"\u0000\n"},"value":true},
{"id":"unicode_escape","expression":"s == '\\u4e2d\\u6587'","context":{"s":"\u4e2d\u6587"},"value":true},
{"id":"paired_escape","expression":"s == '\\ud83d\\ude00'","context":{"s":"\ud83d\ude00"},"value":true},
{"id":"backslash","expression":"s == 'a\\\\b'","context":{"s":"a\\b"},"value":true},
{"id":"double_quote","expression":"s == \"a\\\"b\"","context":{"s":"a\"b"},"value":true},
{"id":"all_escapes","expression":"s == \"\\b\\f\\n\\r\\t\\/\"","context":{"s":"\b\f\n\r\t/"},"value":true},
{"id":"single_double_quote","expression":"s == 'a\"b'","context":{"s":"a\"b"},"value":true},
{"id":"no_normalization","expression":"s == '\u00e9'","context":{"s":"e\u0301"},"value":false},
{"id":"no_casefold","expression":"s == 'X'","context":{"s":"x"},"value":false},
{"id":"space_W","expression":"\u1680 true \u3000","context":{},"value":true},
{"id":"bom_B","expression":"\ufefftrue","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"zero_width_B","expression":"true\u200b","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"empty","expression":"","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"W_only","expression":" \t","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"parentheses","expression":"(true)","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"arithmetic","expression":"1 + 1 == 2","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"function","expression":"fn()","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"index","expression":"x[0] == 1","context":{"x":[1]},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"assignment","expression":"x = true","context":{"x":true},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"chained","expression":"1 < 2 < 3","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"dangling","expression":"true &&","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"extra_token","expression":"true false","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"lone_not","expression":"!","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"unknown_escape","expression":"'a\\q' == 'a'","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"unclosed_string","expression":"'abc","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"raw_control","expression":"s == 'a\nb'","context":{"s":"a\nb"},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"lone_literal","expression":"'\\ud800' == 'x'","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"bad_low_literal","expression":"'\\udc00' == 'x'","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"raw_lone_literal","expression":"'\ud800' == 'x'","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"lazy_syntax","expression":"true || fn()","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"lazy_literal","expression":"true || '\\q'","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"lazy_literal_range","expression":"true || 1e300 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"hex","expression":"0x10 == 16","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"plus","expression":"+1 == 1","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"leading_zero","expression":"01 == 1","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"underscore","expression":"1_0 == 10","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"fraction_no_lead","expression":".5 == 0.5","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"fraction_no_tail","expression":"1. == 1","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"null_member","expression":"null.x == 1","context":{},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"bad_dot","expression":"x. == 1","context":{"x":{}},"error":"AISOP_E_EXPR_SYNTAX"},
{"id":"not_source","expression":1,"context":{},"error":"AISOP_E_EXPR_TYPE"},
{"id":"range_9007199254740992","expression":"9007199254740992 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"range_-9007199254740992","expression":"-9007199254740992 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"range_9007199254740992.0","expression":"9007199254740992.0 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"range_9.007199254740992e15","expression":"9.007199254740992e15 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"range_1e20","expression":"1e20 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"range_1e300","expression":"1e300 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"},
{"id":"range_1e309","expression":"1e309 == 0","context":{},"error":"AISOP_E_EXPR_RANGE"}
]`;
const RAW_JSON_CASES_TEXT = String.raw`[
{"id":"minimal","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_1","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":0}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_2","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":-0}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_3","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1.5}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_4","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":0.1}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_5","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1e3}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_6","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1e-400}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_7","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":9007199254740991}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_8","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":-9007199254740991}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_9","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":9.007199254740991e15}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_10","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":true}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_11","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":null}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_12","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"\u4e2d\u6587\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_13","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"\\ud83d\\ude00\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_14","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"__proto__\":{\"x\":1},\"constructor\":\"data\"}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_15","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":[{\"a\":1},{\"a\":2}]}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_16","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"a\":{\"a\":1},\"b\":[{\"a\":2}]}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"accept_17","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"a\":\"comma,brace} and escaped \\\" quote\",\"b\":[[],{}]}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true},
{"id":"reject_18","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":9007199254740992}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_19","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":-9007199254740992}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_20","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":9007199254740992.0}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_21","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":9.007199254740992e15}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_22","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1e20}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_23","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1e300}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_24","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1e309}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_25","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":NaN}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_26","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":Infinity}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_27","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":-Infinity}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_28","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":01}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_29","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":+1}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_30","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":0x10}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_31","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":1_0}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_32","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"\\ud800\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_33","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"\\udc00\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_34","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"\\ud800\":1}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_35","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"a\":1,\"a\":2}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_36","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"a\":1,\"\\u0061\":2}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_37","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"a\":{\"x\":1,\"x\":2}}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_38","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"__proto__\":1,\"__proto__\":2}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"reject_39","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"\ud83d\ude00\":1,\"\\ud83d\\ude00\":2}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"single_bom","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true,"prefix_hex":"efbbbf"},
{"id":"double_bom","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT","prefix_hex":"efbbbfefbbbf"},
{"id":"internal_bom","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"a\\ufeffb\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true,"probe":"a\ufeffb"},
{"id":"bad_utf8_prefix","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT","prefix_hex":"ff"},
{"id":"bad_utf8_string","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"<BAD>\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT","replace_hex":"c328"},
{"id":"truncated_utf8","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT","suffix_hex":"e282"},
{"id":"utf8_surrogate","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":\"<BAD>\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT","replace_hex":"eda080"},
{"id":"trailing","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]x","error":"AISOP_E_JSON_INPUT"},
{"id":"trailing_comma","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{},}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_JSON_INPUT"},
{"id":"mode_structure","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"execute_mode\":null}}}}]","error":"AISOP_E_SUBGRAPH_EXECUTE_MODE"},
{"id":"params_structure","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"params\":null}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","error":"AISOP_E_SUBGRAPH_PARAMS"},
{"id":"key_structure","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\"}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"typo\":\"Read\"}}}}]","error":"AISOP_E_SUBGRAPH_FUNCTION_KEY"},
{"id":"root_structure","text":"null","error":"AISOP_E_SUBGRAPH_SHAPE"},
{"id":"case_sensitive","text":"[{\"role\":\"system\",\"content\":{\"protocol\":\"AISOP V1.0.0\",\"axiom_0\":\"Human_Sovereignty_and_Wellbeing\",\"id\":\"strict_input\",\"name\":\"Strict Input\",\"version\":\"1.0.0\",\"flow_format\":\"jsonflow\",\"_probe\":{\"a\":1,\"A\":2,\"\u00e9\":3,\"e\\u0301\":4}}},{\"role\":\"user\",\"content\":{\"instruction\":\"RUN aisop.main\",\"aisop\":{\"main\":{\"start\":{}}},\"functions\":{\"start\":{\"step1\":\"Read\"}}}}]","ok":true}
]`;
const EXPRESSION_CASES = JSON.parse(EXPRESSION_CASES_TEXT);
const RAW_JSON_CASES = JSON.parse(RAW_JSON_CASES_TEXT);

function test_stage2_expression_contract() {
  for (const test of EXPRESSION_CASES) {
    let result;
    try { result = evalExpression(test.expression, test.context); }
    catch (error) {
      assert(error instanceof Error && test.error, test.id);
      assert.strictEqual(error.code, test.error, test.id);
      assert.strictEqual(error.message, test.error, test.id);
      continue;
    }
    assert(Object.prototype.hasOwnProperty.call(test, "value"), test.id);
    assert.strictEqual(typeof result, "boolean", test.id);
    assert.strictEqual(result, test.value, test.id);
  }
  assert.strictEqual(evalExpression("true"), true);
  console.log("  [PASS] stage two: " + EXPRESSION_CASES.length + " shared expression cases");
}

function test_stage2_raw_json_contract() {
  const fs = require("fs"), os = require("os"), path = require("path");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "aisop-json-"));
  try {
    const file = path.join(directory, "strict.aisop.json");
    for (const test of RAW_JSON_CASES) {
      let raw = Buffer.from(test.text, "utf8");
      if (test.replace_hex) {
        const marker = Buffer.from("<BAD>"), at = raw.indexOf(marker);
        assert(at >= 0, test.id);
        raw = Buffer.concat([raw.subarray(0, at), Buffer.from(test.replace_hex, "hex"), raw.subarray(at + marker.length)]);
      }
      raw = Buffer.concat([Buffer.from(test.prefix_hex || "", "hex"), raw, Buffer.from(test.suffix_hex || "", "hex")]);
      fs.writeFileSync(file, raw);
      let data;
      try { data = load(file); }
      catch (error) {
        assert(error instanceof Error && test.error, test.id);
        const actual = error.code || error.message.split(" ", 1)[0];
        assert.strictEqual(actual, test.error, test.id);
        if (actual === "AISOP_E_JSON_INPUT") assert.strictEqual(error.message, error.code, test.id);
        else assert.strictEqual(error.code, undefined, test.id);
        continue;
      }
      assert(test.ok, test.id);
      if (Object.prototype.hasOwnProperty.call(test, "probe"))
        assert.strictEqual(data[0].content._probe, test.probe, test.id);
    }
  } finally { fs.rmSync(directory, {recursive: true, force: true}); }
  console.log("  [PASS] stage two: " + RAW_JSON_CASES.length + " shared raw-byte JSON cases");
}

function test_stage2_api_boundaries() {
  for (const value of [NaN, Infinity, -Infinity, 1e300]) {
    assert.throws(() => evalExpression("x == 0", {x: value}), error => error.code === "AISOP_E_EXPR_RANGE");
    assert.strictEqual(evalExpression("true || x", {x: value}), true);
  }
  assert.strictEqual(evalExpression("s == '\ud83d\ude00'", {s: "\ud83d\ude00"}), true);
  assert.strictEqual(evalExpression("x.__proto__ == 1", {x: JSON.parse('{"__proto__":1}')}), true);
  assert.strictEqual(evalExpression("true || x", {x: new Date()}), true);
  assert.throws(() => evalExpression("x", {x: new Date()}), error => error.code === "AISOP_E_EXPR_TYPE");
  assert.throws(() => evalExpression("x", {x: 1n}), error => error.code === "AISOP_E_EXPR_TYPE");
  let reads = 0;
  const accessor = Object.defineProperty({}, "secret", {get() { reads++; throw new Error("Getter executed"); }});
  assert.throws(() => evalExpression("x.secret", {x: accessor}), error => error.code === "AISOP_E_EXPR_TYPE");
  assert.strictEqual(reads, 0);
  assert.strictEqual(evalExpression("true || x.secret", {x: accessor}), true);
  assert.strictEqual(reads, 0);
  const nullPrototype = Object.create(null); nullPrototype.flag = true;
  assert.strictEqual(evalExpression("flag", nullPrototype), true);
  for (const region of ["functions", "aisop"]) {
    const data = JSON.parse(RAW_JSON_CASES[0].text);
    data[1].content[region]["\ud800"] = {};
    assert.deepStrictEqual(check(data), [{severity: "ERROR", code: "AISOP_E_SUBGRAPH_SHAPE",
      location: "/", message: "Invalid Unicode in diagnostic key"}]);
  }
  const data = JSON.parse(RAW_JSON_CASES[0].text);
  data[0].content._probe = "\ud800";
  assert.deepStrictEqual(check(data), []);
  const fs = require("fs"), os = require("os"), path = require("path");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "aisop-boundary-"));
  try {
    assert.throws(() => load(path.join(directory, "missing.aisop.json")), error => error.code === "ENOENT");
    let nested = "leaf";
    for (let i = 0; i < 128; i++) nested = [nested];
    data[0].content._probe = nested;
    const file = path.join(directory, "nested.aisop.json");
    fs.writeFileSync(file, JSON.stringify(data));
    assert.deepStrictEqual(load(file)[0].content._probe, nested);
  } finally { fs.rmSync(directory, {recursive: true, force: true}); }
  console.log("  [PASS] stage two: actual-value, Unicode-location, native-IO and fresh-tree boundaries");
}

function test_stage3_static_contract() {
  function program(fn) {
    return [
      {role: "system", content: {
        protocol: "AISOP V1.0.0", axiom_0: "Human_Sovereignty_and_Wellbeing",
        id: "binding_proof", name: "Binding proof", version: "1.0.0",
        flow_format: "jsonflow", params: {declared: "string"},
      }},
      {role: "user", content: {
        instruction: "RUN aisop.main", aisop: {main: {start: {}}},
        functions: {start: fn},
      }},
    ];
  }

  const prefix = "/user/content/functions/start";
  const outputWarning = {
    severity: "WARNING", code: "AISOP_W_SUBGRAPH_OUTPUT_MAPPING",
    location: prefix + "/output_mapping",
    message: "Configuration-only inline node has no explicit output to map",
  };
  const filterWarning = {
    severity: "WARNING", code: "AISOP_W_SUBGRAPH_CONTEXT_FILTER",
    location: prefix + "/context_filter/include/1",
    message: "Filtered name has no declared input at the fresh main entry",
  };
  const positive = program({
    output_mapping: "result",
    context_filter: {include: ["declared", "misspelling", "system_prompt", "state"]},
  });
  assert.deepStrictEqual(check(positive), [filterWarning, outputWarning]);
  validate(positive);
  assert.deepStrictEqual(check(program({context_filter: {exclude: ["misspelling"]}})), [{
    ...filterWarning, location: prefix + "/context_filter/exclude/0",
  }]);

  for (const fn of [
    {context_filter: {include: ["declared"]}},
    {output_mapping: "result", step1: "Produce a business result"},
    {output_mapping: "result", execute_mode: "agent"},
    {output_mapping: "result", context_filter: {include: ["dynamic.path"]}},
    {output_mapping: "result", context_filter: {include: ["a"], exclude: ["b"]}},
  ]) assert.deepStrictEqual(check(program(fn)), [], JSON.stringify(fn));


  const mapped = program({output_mapping: "result", map: {items_path: "state.items", iterator: "item"}});
  mapped[1].content.functions.item = {step1: "Process the current item"};
  assert.deepStrictEqual(check(mapped), []);
  assert.doesNotThrow(() => validate(mapped));

  const opaque = program({output_mapping: "result", context_filter: {include: ["field"]}});
  opaque[1].content.user_input = "Supply field through an explicitly agreed input format";
  assert.deepStrictEqual(check(opaque), []);

  const priorContext = program({context_filter: {include: ["field"]}});
  priorContext[1].content.aisop.main = {start: {next: ["later"]}, later: {next: ["start"]}};
  priorContext[1].content.functions.later = {step1: "sys.state.set('field', 'value')"};
  assert.deepStrictEqual(check(priorContext), []);

  const delegate = program({output_mapping: "result"});
  delegate[1].content.aisop = {main: {start: {delegate_to: "part"}}, part: {sub_end: {}}};
  assert.deepStrictEqual(check(delegate), []);

  const invalid = program({output_mapping: "result", step2: 42});
  assert.deepStrictEqual(check(invalid).map(item => item.code), ["AISOP_E_SUBGRAPH_STEP_VALUE"]);

  const hostParams = program({context_filter: {include: ["field"]}});
  hostParams[0].content.params = new Date();
  assert.deepStrictEqual(check(hostParams), []);

  const hostAccessor = program({});
  let reads = 0;
  Object.defineProperty(hostAccessor[1].content.functions.start, "output_mapping", {
    enumerable: true, get() { reads++; return "result"; },
  });
  assert.deepStrictEqual(check(hostAccessor), []);
  assert.strictEqual(reads, 1);

  assert.deepStrictEqual(SYS_ERROR_TYPES, new Set([
    "confirm_rejected", "confirm_timeout", "assertion_error", "command_error",
    "command_timeout", "io_error", "input_unavailable",
  ]));
  console.log("  [PASS] stage three: provable binding warnings and sys-only error set");
}

function test_diagnostic_order() {
  const fs = require("fs");
  const os = require("os");
  const {createHash} = require("crypto");

  function errorDiagnostic(code, location, message) {
    return {severity: "ERROR", code, location, message};
  }

  function assertFirstError(action, expected) {
    const message = expected.code + " at " + expected.location + ": " + expected.message;
    assert.throws(action, error => error.constructor === Error && error.message === message);
  }

  const shapeCode = "AISOP_E_SUBGRAPH_SHAPE";
  const required = "Required string field";
  const graphError = errorDiagnostic(shapeCode, "/user/content/aisop", "Expected graph object containing main");
  const s1Bytes = Buffer.from([
    '[',
    '  {"role":"system","content":{"protocol":"AISOP V1.0.0","axiom_0":"Human_Sovereignty_and_Wellbeing","id":"diagnostic_order","name":"Diagnostic order","version":"1.0.0","flow_format":"jsonflow"}},',
    '  {"role":"user","content":{"functions":{}}}',
    ']',
    '',
  ].join("\n"), "utf8");
  assert.strictEqual(createHash("sha256").update(s1Bytes).digest("hex"),
    "75df917bd96d1ec2f01aa9ff8c9e6f7079ea3cf3686796e31d9fd07313fc4c01");
  const s1 = JSON.parse(s1Bytes.toString("utf8"));
  const s1Expected = [graphError, errorDiagnostic(shapeCode, "/user/content/instruction", required)];
  assert.deepStrictEqual(check(s1), s1Expected);
  assertFirstError(() => validate(s1), s1Expected[0]);

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "aisop-diagnostic-order-"));
  const filename = path.join(directory, "s1.aisop.json");
  try {
    fs.writeFileSync(filename, s1Bytes);
    assertFirstError(() => load(filename), s1Expected[0]);
  } finally {
    fs.rmSync(filename, {force: true});
    fs.rmdirSync(directory);
  }

  const metadata = s1[0].content;
  const s2Metadata = {...metadata};
  delete s2Metadata.axiom_0;
  delete s2Metadata.flow_format;
  const s2 = [
    {role: "system", content: s2Metadata},
    {role: "user", content: {instruction: "RUN aisop.main", aisop: {main: {entry: {delegate_to: "outside"}}}}},
  ];
  const s2Expected = [
    errorDiagnostic(shapeCode, "/system/content/axiom_0", required),
    errorDiagnostic(shapeCode, "/system/content/axiom_0", "Invalid foundation value"),
    errorDiagnostic("AISOP_E_SUBGRAPH_FORMAT", "/system/content/flow_format", "Required graph format"),
    errorDiagnostic(shapeCode, "/system/content/flow_format", required),
    errorDiagnostic(shapeCode, "/user/content/functions", "Expected function object"),
  ];
  let queries = 0;
  assert.deepStrictEqual(check(s2, () => { queries++; return false; }), s2Expected);
  assert.strictEqual(queries, 0);
  assertFirstError(() => validate(s2), s2Expected[0]);

  const s3 = [
    {role: "system", content: {...metadata, params: {"\u{10000}": "string", "\uE000": "string"}}},
    {role: "user", content: {instruction: "RUN aisop.main", aisop: {}, functions: {}}},
  ];
  const paramCode = "AISOP_E_SUBGRAPH_PARAMS";
  const paramMessage = "Invalid parameter name or type";
  const s3Expected = [
    errorDiagnostic(paramCode, "/system/content/params/\uE000", paramMessage),
    errorDiagnostic(paramCode, "/system/content/params/\u{10000}", paramMessage),
    graphError,
  ];
  assert.deepStrictEqual(check(s3), s3Expected);
  assertFirstError(() => validate(s3), s3Expected[0]);
  console.log("  [PASS] diagnostic order: S1/S2/S3 and S1 load");
}

function test_entry_and_map_iterator_contract() {
  function program(instruction = "RUN aisop.main") {
    const data = JSON.parse(JSON.stringify(SUBGRAPH_CASES[0].data));
    data[1].content.instruction = instruction;
    return data;
  }

  function mapProgram(config) {
    const data = program();
    data[1].content.functions.start = {map: config};
    return data;
  }

  function assertInvalid(data, location, message) {
    const code = "AISOP_E_SUBGRAPH_SHAPE";
    assert.deepStrictEqual(check(data), [{severity: "ERROR", code, location, message}]);
    assert.throws(() => validate(data), error => error.message === code + " at " + location + ": " + message);
  }

  const entryLocation = "/user/content/instruction";
  const entryMessage = "Expected RUN aisop.main as the top-level instruction";
  const exteriorWhitespace = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000";
  for (const instruction of ["RUN aisop.main", exteriorWhitespace + "RUN aisop.main" + exteriorWhitespace]) {
    const data = program(instruction);
    assert.deepStrictEqual(check(data), []);
    assert.doesNotThrow(() => validate(data));
  }
  for (const char of "\u001c\u001d\u001e\u001f\u0085\ufeff") {
    for (const instruction of [char + "RUN aisop.main", "RUN aisop.main" + char]) {
      assertInvalid(program(instruction), entryLocation, entryMessage);
    }
  }
  for (const instruction of ["", "Do the work", "run aisop.main", "RUN aisop.Main", "RUN aisop.helper",
    "RUN\taisop.main", "RUN\naisop.main", "RUN  aisop.main", "RUN\u00a0aisop.main", "RUN aisop.main -> result"]) {
    assertInvalid(program(instruction), entryLocation, entryMessage);
  }
  for (const instruction of [null, 7, [], {}]) {
    assertInvalid(program(instruction), entryLocation, "Required string field");
  }
  const missingEntry = program();
  delete missingEntry[1].content.instruction;
  assertInvalid(missingEntry, entryLocation, "Required string field");

  const mapLocation = "/user/content/functions/start/map";
  const iteratorLocation = mapLocation + "/iterator";
  for (const config of [null, [], "item"]) {
    assertInvalid(mapProgram(config), mapLocation, "Expected configuration object");
  }
  assertInvalid(mapProgram({}), iteratorLocation, "Expected iterator function name");
  for (const iterator of [null, 7, ["item"], {name: "item"}, "", " item", "item ", "item-name", "3item"]) {
    assertInvalid(mapProgram({iterator}), iteratorLocation, "Expected iterator function name");
  }
  for (const iterator of ["missing", "constructor", "toString", "__proto__"]) {
    assertInvalid(mapProgram({iterator}), iteratorLocation, "Iterator function is not declared");
  }
  for (const iterator of ["item", "constructor", "toString", "__proto__"]) {
    const data = mapProgram({iterator, items_path: 42});
    Object.defineProperty(data[1].content.functions, iterator, {enumerable: true, value: {}});
    assert.deepStrictEqual(check(data), []);
    assert.doesNotThrow(() => validate(data));
  }

  const badLocalStep = mapProgram({iterator: "missing"});
  badLocalStep[1].content.functions.start.step1 = "RUN aisop.main";
  assert.deepStrictEqual(check(badLocalStep).map(issue => [issue.severity, issue.code, issue.location]), [
    ["ERROR", "AISOP_E_SUBGRAPH_CALL_MAIN", "/user/content/aisop/main/start/functions/step1"],
    ["ERROR", "AISOP_E_SUBGRAPH_SHAPE", iteratorLocation],
  ]);

  const indirect = SUBGRAPH_CASES.find(item => item.id === "semantic_map_indirect").data;
  assert.deepStrictEqual(check(indirect, null, true), [{
    severity: "WARNING", code: "AISOP_W_SUBGRAPH_PARSE_PARTIAL",
    location: "/user/content/aisop/main/start", message: "Indirect map calls are not expanded",
  }]);
  assert.doesNotThrow(() => validate(indirect));
  console.log("  [PASS] subgraphs: top-level instruction and declared map iterator");
}

console.log("\nSubgraph contract tests:\n");
test_subgraph_contract_cases();
test_mermaid_route_conflicts();
test_json_flow_next();
test_json_flow_next_host_arrays();
test_subgraph_call_api();
test_subgraph_mermaid_subset();
test_subgraph_safe_keys();
test_subgraph_validate_warning_boundary();
test_subgraph_invalid_local_no_fallback();
test_subgraph_delegate_branches();
test_subgraph_join_calls_counted();
test_example_config_status_literal();
test_stage1_static_contract();
test_stage2_expression_contract();
test_stage2_raw_json_contract();
test_stage2_api_boundaries();
test_stage3_static_contract();
test_entry_and_map_iterator_contract();
test_diagnostic_order();
console.log("\nAll subgraph tests passed!");
