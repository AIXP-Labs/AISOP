/**
 * AISOP Runtime — AI Standard Operating Protocol V1.0.0
 *
 * Loads .aisop.json files, validates structure, and provides utilities
 * for working with AISOP flow definitions.
 *
 * AISOP supports two flow graph formats:
 *   Mermaid (string):
 *     - name[text]    → process node (rectangle)
 *     - name{text}    → decision node (diamond)
 *     - name((text))  → end node (circle)
 *     - name[aisop.x] → delegate node (calls sub-task x)
 *     - -->            → normal edge (next)
 *     - -->|label|     → branch edge (conditional)
 *     - -.->           → error edge
 *   JSON flow (object):
 *     - { "next": [...] }       → process / fork
 *     - { "branches": {...} }   → decision
 *     - { "delegate_to": "..." } → delegate
 *     - { "wait_for": [...] }   → join
 *     - {}                      → end
 *
 * Zero dependencies beyond Node.js stdlib.
 */

const fs = require("fs");
const path = require("path");
const {isProxy} = require("util").types;

// ── Mermaid Parser ─────────────────────────────────────────

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*(?![\s\S])/;
const STEP_KEY = /^step[1-9][0-9]*(?![\s\S])/;
const CALL = /^RUN aisop\.([A-Za-z_][A-Za-z0-9_]*)(?:[ \t]+->[ \t]*([A-Za-z_][A-Za-z0-9_]*))?$/;
const WS = "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000";
const BAD_WS = "\u001c\u001d\u001e\u001f\u0085\ufeff";
const WS_CLASS = "[" + WS + "]";
const RESERVED_KEYS = new Set([
  "join", "map", "on_error", "retry_policy", "context_filter",
  "output_mapping", "constraints", "execute_mode",
]);
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const record = (obj) => obj !== null && typeof obj === "object" && !Array.isArray(obj);
const dictionary = () => Object.create(null);

function parseCall(step) {
  if (typeof step !== "string") return null;
  const m = CALL.exec(trimWhitespace(step));
  return m && !m[0].includes("\n") ? {target: m[1], store: m[2] || null} : null;
}

function unquote(text) {
  return text.length >= 2 && text[0] === text.at(-1) && ["'", '"'].includes(text[0])
    ? text.slice(1, -1) : text;
}

function trimWhitespace(text, chars = WS) {
  let start = 0, end = text.length;
  while (start < end && chars.includes(text[start])) start++;
  while (end > start && chars.includes(text[end - 1])) end--;
  return text.slice(start, end);
}

function labelEnd(text, start, closing) {
  let pos = start;
  while (pos < text.length && WS.includes(text[pos])) pos++;
  if (pos < text.length && ["'", '"'].includes(text[pos])) {
    const quote = text[pos++];
    let escaped = false;
    while (pos < text.length) {
      const char = text[pos];
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) {
        pos++;
        while (pos < text.length && WS.includes(text[pos])) pos++;
        if (text.startsWith(closing, pos)) return pos;
        throw new Error("Text after quoted label");
      }
      pos++;
    }
    throw new Error("Unclosed quoted label");
  }
  const stack = [];
  for (pos = start; pos < text.length; pos++) {
    if (!stack.length && text.startsWith(closing, pos)) return pos;
    const char = text[pos];
    if ("[{(".includes(char)) stack.push(char);
    else if ("]})".includes(char)) {
      if (!stack.length || "[{("["]})".indexOf(char)] !== stack.pop())
        throw new Error("Unbalanced node shape");
    }
  }
  throw new Error("Unclosed label");
}

function outside(text) {
  const result = new Set();
  let pos = 0;
  while (pos < text.length) {
    const char = text[pos];
    if ("[{(".includes(char)) {
      const left = text.startsWith("((", pos) ? "((" : char;
      const closing = {"[": "]", "{": "}", "(": ")", "((": "))"}[left];
      pos = labelEnd(text, pos + left.length, closing) + closing.length;
      continue;
    }
    if (text.startsWith("-- ", pos)) {
      for (let i = pos; i < pos + 3; i++) result.add(i);
      const end = labelEnd(text, pos + 3, "-->");
      for (let i = end; i < end + 3; i++) result.add(i);
      pos = end + 3;
      continue;
    }
    if (text.startsWith("-->", pos)) {
      for (let i = pos; i < pos + 3; i++) result.add(i);
      pos += 3;
      let cursor = pos;
      while (cursor < text.length && " \t".includes(text[cursor])) cursor++;
      if (text[cursor] === "|") {
        for (let i = pos; i <= cursor; i++) result.add(i);
        const end = labelEnd(text, cursor + 1, "|");
        result.add(end);
        pos = end + 1;
      }
      continue;
    }
    if ("]})".includes(char)) throw new Error("Unbalanced node shape");
    result.add(pos++);
  }
  return result;
}

function badCall(step) {
  // Candidate recognition only; never execute this normalized text.
  const candidate = trimWhitespace(step, WS + BAD_WS), gap = "[" + WS + BAD_WS + "]";
  if (candidate.startsWith("RUN ")
    || new RegExp("^RUN" + gap + "+aisop\\.").test(candidate)
    || new RegExp("^aisop" + WS_CLASS + "*\\[").test(candidate)) return true;
  let pos = 0;
  while (pos < step.length) {
    const boundary = pos === 0 || !/[A-Za-z0-9_]/.test(step[pos - 1]);
    let back = pos - 1;
    while (back >= 0 && step[back] === "\\") back--;
    if (["'", '"'].includes(step[pos]) && boundary && (pos - back - 1) % 2 === 0) {
      const quote = step[pos];
      let end = pos + 1, escaped = false;
      while (end < step.length) {
        if (escaped) escaped = false;
        else if (step[end] === "\\") escaped = true;
        else if (step[end] === quote) break;
        end++;
      }
      if (end < step.length) { pos = end + 1; continue; }
    }
    if (boundary && step.startsWith("RUN aisop.", pos)) return true;
    pos++;
  }
  return false;
}

function endpoints(text) {
  const cuts = [...outside(text)].filter(i => text[i] === "&");
  const parts = [];
  let start = 0;
  for (const end of [...cuts, text.length]) {
    const m = new RegExp("^([^" + WS + "\\[\\]{}()&|]+)([\\s\\S]*)$").exec(trimWhitespace(text.slice(start, end)));
    if (!m) throw new Error("Unsupported endpoint");
    const [, name, tail] = m;
    let label = null, kind = null, rawLabel = null;
    if (tail) {
      for (const [left, right, candidate] of [["((", "))", "end"], ["[", "]", "process"], ["{", "}", "decision"]]) {
        if (tail.startsWith(left)) {
          const closing = labelEnd(tail, left.length, right);
          if (closing + right.length !== tail.length) throw new Error("Unsupported node shape");
          rawLabel = tail.slice(left.length, closing);
          label = unquote(rawLabel); kind = candidate; break;
        }
      }
      if (label === null) throw new Error("Unsupported node shape");
      if (kind === "process" && /^aisop\.[A-Za-z_][A-Za-z0-9_]*$/.test(label)) kind = "delegate";
    }
    parts.push([name, label, kind, rawLabel]); start = end + 1;
  }
  return parts;
}

function mermaidLine(line) {
  const positions = outside(line), segments = [], edges = [];
  let start = 0, pos = 0;
  while (pos < line.length) {
    if (!positions.has(pos)) { pos++; continue; }
    let error = false, label = null, end = null;
    if (line.startsWith("-.->", pos)) { error = true; end = pos + 4; }
    else if (line.startsWith("-->", pos)) {
      end = pos + 3;
      let cursor = end;
      while (cursor < line.length && " \t".includes(line[cursor])) cursor++;
      if (line[cursor] === "|") {
        let closing = cursor + 1;
        while (closing < line.length && !(positions.has(closing) && line[closing] === "|")) closing++;
        if (closing === line.length) throw new Error("Unclosed edge label");
        label = unquote(trimWhitespace(line.slice(cursor + 1, closing))); end = closing + 1;
      }
    } else if (line.startsWith("-- ", pos)) {
      let closing = pos + 3;
      while (closing < line.length && !(positions.has(closing) && line.startsWith("-->", closing))) closing++;
      if (closing === line.length) throw new Error("Unclosed long edge");
      label = unquote(trimWhitespace(line.slice(pos + 3, closing))); end = closing + 3;
    }
    if (end === null) { pos++; continue; }
    segments.push(endpoints(line.slice(start, pos))); edges.push([error, label]);
    start = end; pos = end;
  }
  segments.push(endpoints(line.slice(start)));
  return [segments, edges];
}

function parseMermaidDetails(text, routeConflicts = null) {
  const nodes = dictionary(), types = dictionary(), labels = dictionary(), labelOccurrences = dictionary(), lines = dictionary(), partial = [];
  const firstTargets = routeConflicts === null ? null : new Map();
  const nextTargets = new Map();
  let firstStatement = true;
  for (const [index, raw] of text.split(/\r\n|\n|\r/).entries()) {
    const number = index + 1, line = trimWhitespace(raw);
    if (!line || line.startsWith("%%")) continue;
    const bareHeader = firstStatement && ["graph", "flowchart", "graph;", "flowchart;"].includes(line);
    firstStatement = false;
    if (bareHeader || new RegExp("^(?:graph|flowchart)" + WS_CLASS + "+(?:TD|TB|BT|LR|RL);?$").test(line)) continue;
    let segments, edges;
    try { [segments, edges] = mermaidLine(line); }
    catch { partial.push(number); continue; }
    for (const group of segments) for (const [name, label, kind, rawLabel] of group) {
      if (!own(nodes, name)) nodes[name] = dictionary();
      if (!own(lines, name)) lines[name] = number;
      if (label !== null) {
        types[name] = kind; labels[name] = label;
        if (!own(labelOccurrences, name)) labelOccurrences[name] = [];
        labelOccurrences[name].push([number, label, kind, rawLabel]);
        if (kind === "delegate") nodes[name].delegate_to = label.slice(6);
      }
    }
    for (const [i, [error, label]] of edges.entries()) {
      const targetEntries = segments[i + 1];
      const batchSources = !error && label === null && targetEntries.length >= 8 ? new Set() : null;
      let batchTargets;
      for (const [source] of segments[i]) {
        const node = nodes[source];
        if (batchSources !== null) {
          if (batchSources.has(source)) continue;
          batchSources.add(source);
          if (!own(node, "next")) {
            // A fresh source can reuse one ordered deduplication of this target group.
            batchTargets ??= [...new Set(targetEntries.map(([target]) => target))];
            node.next = batchTargets.slice();
            continue;
          }
        }
        for (const [target] of targetEntries) {
          if (firstTargets !== null && (error || label !== null)) {
            if (!firstTargets.has(source)) firstTargets.set(source, new Map());
            const slots = firstTargets.get(source);
            const first = slots.get(label);
            if (first === undefined) slots.set(label, target);
            else if (first !== null && first !== target) {
              routeConflicts.push([number, source, label]);
              // null marks a slot whose first conflict is already recorded.
              slots.set(label, null);
            }
          }
          if (error) node.error = target;
          else if (label !== null) {
            if (!own(node, "branches")) node.branches = dictionary();
            node.branches[label] = target;
          } else {
            if (!own(node, "next")) node.next = [];
            // Keep short lists cheap; index longer lists once per source.
            if (node.next.length < 8) {
              if (node.next.includes(target)) continue;
            } else {
              let targets = nextTargets.get(source);
              if (targets === undefined) {
                targets = new Set(node.next);
                nextTargets.set(source, targets);
              }
              if (targets.has(target)) continue;
              targets.add(target);
            }
            node.next.push(target);
          }
        }
      }
    }
  }
  return [{nodes, node_types: types, node_labels: labels}, lines, partial, labelOccurrences];
}

function parseMermaid(text) {
  const parsed = parseMermaidDetails(text)[0];
  // Preserve ordinary public objects without using prototype-sensitive assignment.
  const nodes = Object.fromEntries(Object.entries(parsed.nodes).map(([name, node]) => [name,
    Object.fromEntries(Object.entries(node).map(([key, value]) => [key,
      key === "branches" ? Object.fromEntries(Object.entries(value)) : value]))]));
  return {nodes, node_types: Object.fromEntries(Object.entries(parsed.node_types)),
    node_labels: Object.fromEntries(Object.entries(parsed.node_labels))};
}

function inferNodeType(node) {
  if (!node || Object.keys(node).length === 0) return "end";
  if (own(node, "delegate_to")) return "delegate";
  if (own(node, "branches")) return "decision";
  if (own(node, "wait_for")) return "join";
  if (own(node, "next")) return node.next.length > 1 ? "fork" : "process";
  return "end";
}

function _inferJsonFlowType(node) { return inferNodeType(node); }
function pointer(value) { return unicodeScalar(String(value), "_AISOP_LOCATION_UNICODE").replace(/~/g, "~0").replace(/\//g, "~1"); }

function listGraphs(data) {
  return Object.entries(data[1].content.aisop).map(([name, body]) =>
    ({name, format: typeof body === "string" ? "mermaid" : "jsonflow"}));
}

function check(data, resolver = null, standalone = false, {strictSysCalls = false} = {}) {
  try {
    return checkStructure(data, resolver, standalone, strictSysCalls === true).sort((a, b) => {
      for (const key of ["location", "code", "severity"]) {
        const order = Buffer.compare(Buffer.from(a[key]), Buffer.from(b[key]));
        if (order) return order;
      }
      return 0;
    });
  }
  catch (error) {
    if (error.code !== "_AISOP_LOCATION_UNICODE") throw error;
    return [{severity: "ERROR", code: "AISOP_E_SUBGRAPH_SHAPE", location: "/", message: "Invalid Unicode in diagnostic key"}];
  }
}

function checkStructure(data, resolver, standalone, strictSysCalls) {
  const issues = [];
  const nodeConfigWarnings = [];
  function issue(suffix, location, message, warning = false) {
    issues.push({severity: warning ? "WARNING" : "ERROR",
      code: (warning ? "AISOP_W_SUBGRAPH_" : "AISOP_E_SUBGRAPH_") + suffix, location, message});
  }
  function shape(location, message) { issue("SHAPE", location, message); }
  if (!Array.isArray(data) || data.length !== 2 || !data.every(record)) {
    shape("/", "Expected exactly two message objects"); return issues;
  }
  for (const [i, role] of ["system", "user"].entries()) {
    if (data[i].role !== role || !record(data[i].content)) shape("/" + role, "Expected role and object content");
  }
  if (issues.length) return issues;
  const meta = data[0].content, user = data[1].content;
  for (const key of ["protocol", "axiom_0", "id", "name", "version", "flow_format"]) {
    if (typeof meta[key] !== "string") shape("/system/content/" + key, "Required string field");
  }
  if (meta.axiom_0 !== "Human_Sovereignty_and_Wellbeing") shape("/system/content/axiom_0", "Invalid foundation value");
  if (!["mermaid", "jsonflow", "hybrid"].includes(meta.flow_format)) issue("FORMAT", "/system/content/flow_format", "Required graph format");
  const loadingMode = !isProxy(meta) && Object.getOwnPropertyDescriptor(meta, "loading_mode");
  if (loadingMode && own(loadingMode, "value") && typeof loadingMode.value !== "string")
    shape("/system/content/loading_mode", "Expected string field");
  if (own(meta, "params")) {
    if (!record(meta.params)) issue("PARAMS", "/system/content/params", "Expected simple parameter type declarations");
    else for (const [name, value] of Object.entries(meta.params)) {
      if (!IDENTIFIER.test(name) || ["null", "true", "false"].includes(name)
        || typeof value !== "string" || !["string", "number", "boolean", "array", "object", "null"].includes(value))
        issue("PARAMS", "/system/content/params/" + pointer(name), "Invalid parameter name or type");
    }
  }
  if (typeof user.instruction !== "string") shape("/user/content/instruction", "Required string field");
  else if (trimWhitespace(user.instruction) !== "RUN aisop.main")
    shape("/user/content/instruction", "Expected RUN aisop.main as the top-level instruction");
  const graphs = user.aisop, functions = user.functions;
  if (!record(graphs) || !own(graphs, "main")) shape("/user/content/aisop", "Expected graph object containing main");
  if (!record(functions)) shape("/user/content/functions", "Expected function object");
  if (!record(graphs) || !own(graphs, "main") || !record(functions)) return issues;
  const steps = dictionary(), mapIterators = dictionary();
  for (const [name, fn] of Object.entries(functions)) {
    const loc = "/user/content/functions/" + pointer(name);
    if (!IDENTIFIER.test(name)) issue("NAME", loc, "Invalid function name");
    if (!record(fn)) { shape(loc, "Expected function object"); continue; }
    steps[name] = [];
    const validSteps = [];
    for (const [key, value] of Object.entries(fn)) {
      if (RESERVED_KEYS.has(key)) {
        if (["join", "map", "on_error"].includes(key) && !record(value)) shape(loc + "/" + key, "Expected configuration object");
        else if (["retry_policy", "context_filter"].includes(key) && !isProxy(value) && !record(value))
          shape(loc + "/" + key, "Expected configuration object");
        else if (key === "output_mapping" && typeof value !== "string")
          shape(loc + "/" + key, "Expected string key");
        else if (key === "constraints" && typeof value !== "string" && !isProxy(value) && !Array.isArray(value))
          shape(loc + "/" + key, "Expected string or array");
        else if ((key === "join" || key === "context_filter") && !isProxy(value)) {
          const names = key === "join" ? ["merge_strategy", "timeout_seconds"] : ["include", "exclude"];
          for (const member of names) {
            const property = Object.getOwnPropertyDescriptor(value, member);
            if (!property || !own(property, "value")) continue;
            const memberValue = property.value;
            let valid;
            if (member === "merge_strategy") {
              valid = typeof memberValue === "string";
            } else if (member === "timeout_seconds") {
              valid = typeof memberValue === "number";
            } else {
              if (isProxy(memberValue)) continue;
              valid = Array.isArray(memberValue) && Object.getOwnPropertyNames(memberValue).every(field => {
                if (!/^(0|[1-9][0-9]*)$/.test(field) || Number(field) >= memberValue.length) return true;
                const item = Object.getOwnPropertyDescriptor(memberValue, field);
                return !own(item, "value") || typeof item.value === "string";
              });
            }
            if (!valid) shape(loc + "/" + key + "/" + member, "Expected listed member type");
          }
        }
        else if (key === "map") {
          const iterator = own(value, "iterator") ? value.iterator : null;
          if (typeof iterator !== "string" || !IDENTIFIER.test(iterator))
            shape(loc + "/map/iterator", "Expected iterator function name");
          else if (!own(functions, iterator))
            shape(loc + "/map/iterator", "Iterator function is not declared");
          else mapIterators[name] = iterator;
          if (!isProxy(value)) {
            const itemsPath = Object.getOwnPropertyDescriptor(value, "items_path");
            if (!itemsPath || !own(itemsPath, "value") || typeof itemsPath.value !== "string")
              shape(loc + "/map/items_path", "Expected items_path string");
          }
        }
        if ((key === "map" || key === "retry_policy") && !isProxy(value) && record(value)) {
          const declared = key === "map"
            ? {concurrency: "number", max_items: "number", on_item_error: "string"}
            : {max_attempts: "number", backoff_factor: "number", correction_prompt: "string", jitter: "boolean"};
          for (const [member, expected] of Object.entries(declared)) {
            const property = Object.getOwnPropertyDescriptor(value, member);
            const invalid = property ? own(property, "value") && typeof property.value !== expected
              : member === "max_attempts";
            if (invalid) shape(loc + "/" + key + "/" + member, "Expected listed member type");
            else if (key === "map" && member === "concurrency" && property && own(property, "value") && property.value > 10)
              shape(loc + "/map/concurrency", "Expected concurrency not greater than 10");
          }
        }
        if (key === "context_filter" && !isProxy(value) && record(value) && own(value, "include") && own(value, "exclude"))
          shape(loc + "/context_filter", "context_filter cannot contain both include and exclude");
        if (key === "execute_mode" && !["inline", "agent"].includes(value)) issue("EXECUTE_MODE", loc + "/" + key, "Expected inline or agent");
        continue;
      }
      if (!STEP_KEY.test(key)) { issue("FUNCTION_KEY", loc + "/" + pointer(key), "Expected stepN or a reserved function key"); continue; }
      if (typeof value !== "string" || !trimWhitespace(value)) { issue("STEP_VALUE", loc + "/" + key, "Expected a nonempty string step"); continue; }
      validSteps.push([key, value]);
    }
    validSteps.sort(([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
    for (const [key, value] of validSteps) {
      const call = parseCall(value);
      if (call) { steps[name].push([key, call]); continue; }
      const stepLocation = loc + "/" + pointer(key), badRun = badCall(value);
      const timeoutSlots = strictSysCalls ? [] : null;
      const [unknownName, badSyntax] = sysCallErrors(value, strictSysCalls, timeoutSlots);
      if (badRun && !badSyntax)
        issue("CALL_SYNTAX", stepLocation, "Expected one whole RUN step");
      if (unknownName) issues.push({severity: "ERROR", code: "AISOP_E_SYS_CALL_UNKNOWN",
        location: stepLocation, message: "Unknown AISOP system call name"});
      if (badSyntax) {
        issue("CALL_SYNTAX", stepLocation, "Expected one whole sys call with valid syntax");
      } else if (!badRun && timeoutSlots && timeoutSlots.length) {
        const timeoutError = confirmTimeoutValueError(timeoutSlots);
        if (timeoutError) issues.push({severity: "ERROR", code: "AISOP_E_SYS_CONFIRM_TIMEOUT_VALUE",
          location: stepLocation, message: timeoutError});
      }
    }
  }
  const details = dictionary(), reuse = dictionary();
  let partialAny = false;
  for (const [graph, body] of Object.entries(graphs)) {
    const loc = "/user/content/aisop/" + pointer(graph);
    if (!IDENTIFIER.test(graph)) issue("NAME", loc, "Invalid graph name");
    const actual = typeof body === "string" ? "mermaid" : "jsonflow";
    if (typeof body !== "string" && !record(body)) { shape(loc, "Expected Mermaid string or JSON flow object"); details[graph] = null; continue; }
    if (["mermaid", "jsonflow"].includes(meta.flow_format) && actual !== meta.flow_format) issue("FORMAT", loc, "Graph does not match flow_format");
    let nodes, types, lines, partial, labelOccurrences = dictionary();
    if (typeof body === "string") {
      const routeConflicts = [];
      const parsed = parseMermaidDetails(body, routeConflicts);
      nodes = parsed[0].nodes; types = parsed[0].node_types; lines = parsed[1]; partial = parsed[2];
      labelOccurrences = parsed[3];
      for (const line of partial) issue("PARSE_PARTIAL", loc + "/line/" + line, "Unsupported Mermaid line", true);
      partialAny = partialAny || partial.length > 0;
      for (const [line, source, label] of routeConflicts) {
        const route = label === null ? "/error" : "/branches/" + pointer(label);
        issue("ROUTE_CONFLICT", loc + "/line/" + line + "/node/" + pointer(source) + route,
          "Mermaid route has multiple targets");
      }
    } else { nodes = body; types = dictionary(); lines = dictionary(); partial = []; }
    if (!Object.keys(nodes).length) { shape(loc, "Graph has no supported nodes"); details[graph] = null; continue; }
    const entry = Object.keys(nodes)[0];
    const entryKnown = !partial.length || Math.min(...partial) > lines[entry];
    const incoming = dictionary();
    for (const name of Object.keys(nodes)) incoming[name] = new Set();
    for (const [name, node] of Object.entries(nodes)) {
      const nl = loc + (typeof body === "string" ? "/line/" + lines[name] + "/node" : "") + "/" + pointer(name);
      if (!IDENTIFIER.test(name)) issue("NAME", nl, "Invalid node name");
      if (!record(node)) { shape(nl, "Expected node object"); continue; }
      if (actual === "jsonflow" && own(node, "execute_mode"))
        issue("NODE_EXECUTE_MODE", nl + "/execute_mode", "execute_mode belongs in the function definition", true);
      if (actual === "jsonflow" && !isProxy(node)) {
        for (const key of Object.getOwnPropertyNames(node)) {
          if (key !== "execute_mode" && RESERVED_KEYS.has(key)) nodeConfigWarnings.push([nl + "/" + key, key]);
        }
      }
      let firstRole, warnedRole = false;
      for (const [labelLine, label, kind, rawLabel] of labelOccurrences[name] || []) {
        const labelLoc = loc + "/line/" + labelLine + "/node/" + pointer(name);
        if (label.startsWith("RUN ")) {
          issue("CALL_SYNTAX", labelLoc, "RUN belongs in a function step, not a node label");
          continue;
        }
        if (kind === "process"
            && trimWhitespace(unquote(trimWhitespace(rawLabel, WS + BAD_WS)), WS + BAD_WS).startsWith("aisop.")) {
          issue("CALL_SYNTAX", labelLoc, "Delegate label requires exactly aisop.<name>");
          continue;
        }
        const role = kind === "delegate" ? label : kind;
        if (firstRole === undefined) firstRole = role;
        else if (!warnedRole && role !== firstRole) {
          issue("ROLE_CONFLICT", labelLoc, "Mermaid node declarations give different roles or delegate targets", true);
          warnedRole = true;
        }
      }
      const end = typeof body === "string" ? types[name] === "end" : Object.keys(node).length === 0;
      const endKnown = typeof body === "string" ? own(types, name) || Object.keys(node).length > 0
        : !Object.keys(node).length || ["next", "branches", "error", "delegate_to", "wait_for"].some(k => own(node, k));
      if (!own(reuse, name)) reuse[name] = [];
      reuse[name].push([entryKnown ? name === entry : null, endKnown ? end : null]);
      const targets = [];
      for (const key of ["next", "wait_for"]) if (own(node, key)) {
        if (!Array.isArray(node[key])) shape(nl + "/" + key, "Expected target list");
        else {
          const values = node[key];
          const firstTarget = targets.length;
          values.forEach((v, i) => targets.push([v, nl + "/" + key + "/" + i, key === "next"]));
          if (actual === "jsonflow" && key === "next") {
            if (firstTarget === targets.length && values.length === 0)
              shape(nl + "/next", "Expected a nonempty next list");
            const seenTargets = new Set();
            for (let index = firstTarget; index < targets.length; index++) {
              const [target, targetLocation] = targets[index];
              if (typeof target !== "string" || !IDENTIFIER.test(target) || !own(nodes, target)) continue;
              if (seenTargets.has(target)) {
                shape(targetLocation, "Repeated next target");
                break;
              }
              seenTargets.add(target);
            }
          }
        }
      }
      if (own(node, "branches")) {
        if (!record(node.branches)) shape(nl + "/branches", "Expected branch object");
        else for (const [k, v] of Object.entries(node.branches)) targets.push([v, nl + "/branches/" + pointer(k), true]);
      }
      if (own(node, "error")) targets.push([node.error, nl + "/error", false]);
      const fn = own(functions, name) ? functions[name] : dictionary();
      if (record(fn) && record(fn.on_error)) for (const [k, v] of Object.entries(fn.on_error))
        targets.push([v, nl + "/functions/on_error/" + pointer(k), false]);
      for (const [target, tl, normal] of targets) {
        if (typeof target !== "string") shape(tl, "Expected target name");
        else if (!own(nodes, target)) { if (!partial.length) issue("LOCAL_EDGE", tl, "Target is not in the current graph"); }
        else if (normal) incoming[target].add(name);
      }
    }
    details[graph] = {nodes, loc, lines, partial: partial.length > 0, incoming};
  }
  const graphNodes = new Set();
  for (const info of Object.values(details)) {
    if (info !== null) for (const name of Object.keys(info.nodes)) graphNodes.add(name);
  }
  for (const [name, fn] of Object.entries(functions)) {
    if (graphNodes.has(name) || isProxy(fn) || !record(fn)) continue;
    const member = Object.getOwnPropertyDescriptor(fn, "on_error");
    if (!member || !own(member, "value") || isProxy(member.value) || !record(member.value)) continue;
    for (const type of DECLARED_ON_ERROR) {
      const target = Object.getOwnPropertyDescriptor(member.value, type);
      if (target && own(target, "value") && typeof target.value !== "string")
        shape("/user/content/functions/" + pointer(name) + "/on_error/" + pointer(type), "Expected target name");
    }
  }
  const edges = dictionary(), inbound = new Set();
  for (const graph of Object.keys(graphs)) edges[graph] = new Set();
  for (const [graph, info] of Object.entries(details)) {
    if (info === null) continue;
    const {nodes, loc, lines, partial, incoming} = info;
    for (const [name, node] of Object.entries(nodes)) {
      if (!record(node)) continue;
      const nl = loc + (Object.keys(lines).length ? "/line/" + lines[name] + "/node" : "") + "/" + pointer(name);
      const fn = own(functions, name) ? functions[name] : dictionary();
      if (!record(fn)) continue;
      let delegate = own(node, "delegate_to") ? node.delegate_to : null;
      if (own(node, "delegate_to") && (typeof delegate !== "string" || !IDENTIFIER.test(delegate))) {
        issue("CALL_SYNTAX", nl + "/delegate_to", "Delegate requires a bare graph name"); delegate = null;
      }
      const join = own(fn, "join") && incoming[name].size > 1, mapped = own(fn, "map");
      if ((delegate && (join || mapped)) || (join && mapped)) issue("CONFLICT", nl, "Delegate, active join and map are mutually exclusive");
      if (mapped) {
        const iterator = mapIterators[name];
        if (iterator && own(steps, iterator) && steps[iterator].length) {
          issue("PARSE_PARTIAL", nl, "Indirect map calls are not expanded", true); partialAny = true;
        }
      }
      const calls = own(steps, name) ? [...steps[name]] : [];
      if (delegate && !calls.some(([, call]) => call.target === delegate)) calls.push(["delegate_to", {target: delegate, store: null}]);
      for (const [key, call] of calls) {
        const cl = nl + (key === "delegate_to" ? "/delegate_to" : "/functions/" + pointer(key));
        const target = call.target;
        if (target === "main") issue("CALL_MAIN", cl, "main is only the top-level entry");
        else if (own(graphs, target)) {
          if (details[target] === null) issue("TARGET", cl, "Local target is invalid; no external fallback");
          else { edges[graph].add(target); inbound.add(target); }
        } else if (standalone) issue("TARGET", cl, "Target missing in standalone program");
        else if (resolver === null) issue("RESOLVER", cl, "No consumer resolver; target not verified", true);
        else {
          try {
            const found = resolver(target);
            if (typeof found !== "boolean") issue("RESOLVER", cl, "Resolver must return a boolean");
            else if (!found) issue("TARGET", cl, "Consumer reports target missing");
          } catch { issue("RESOLVER", cl, "Consumer resolver raised an exception"); }
        }
      }
    }
  }
  for (const [graph, targets] of Object.entries(edges)) for (const target of [...targets].sort()) {
    const pending = [target], seen = new Set();
    while (pending.length) {
      const current = pending.pop();
      if (current === graph) { issue("CYCLE", "/user/content/aisop/" + pointer(graph) + "/calls/" + pointer(target), "Local subgraph call cycle"); break; }
      if (!seen.has(current)) { seen.add(current); pending.push(...edges[current]); }
    }
  }
  if (!partialAny) for (const graph of Object.keys(graphs))
    if (graph !== "main" && !inbound.has(graph)) issue("UNUSED", "/user/content/aisop/" + pointer(graph), "No valid local incoming call", true);
  for (const [name, roles] of Object.entries(reuse)) {
    if (roles.length > 1 && !roles.every(x => x[0] === true) && !roles.every(x => x[1] === true)) {
      if (roles.every(x => x[0] !== null && x[1] !== null)) issue("NODE_REUSE", "/user/content/aisop/node_reuse/" + pointer(name), "Shared function has non-entry/non-end roles", true);
      else issue("PARSE_PARTIAL", "/user/content/aisop/node_reuse/" + pointer(name), "Shared node roles cannot be established", true);
    }
  }
  if (!issues.length) warnProvenBindings(meta, user, issue);
  // New placement warnings must not suppress the optional binding proof.
  for (const [location, key] of nodeConfigWarnings) {
    issue("NODE_RESERVED_KEY", location, key + " belongs in the function definition", true);
  }
  return issues;
}

const MAX_NUMBER = 9007199254740991;
// Restrict static proof to plain data and inspect property descriptors,
// since callers can also pass host objects to check().
function proofFields(value) {
  if (isProxy(value) || !record(value) || ![null, Object.prototype].includes(Object.getPrototypeOf(value)))
    return null;
  const fields = dictionary();
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !descriptor?.enumerable || !own(descriptor, "value")) return null;
    fields[key] = descriptor.value;
  }
  return fields;
}

function proofNames(values) {
  if (isProxy(values) || !Array.isArray(values) || Object.getPrototypeOf(values) !== Array.prototype
      || Reflect.ownKeys(values).length !== values.length + 1) return null;
  const names = [];
  for (let index = 0; index < values.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(values, index);
    const value = descriptor?.value;
    if (!descriptor?.enumerable || typeof value !== "string" || !IDENTIFIER.test(value)) return null;
    names.push(value);
  }
  return names;
}

function warnProvenBindings(meta, user, issue) {
  // Prove missing bindings only in closed, directly declared JSON flow.
  const header = proofFields(meta), content = proofFields(user);
  if (!header || !content) return;
  const headerFields = ["protocol", "axiom_0", "id", "name", "version", "flow_format", "params"];
  if (Object.keys(header).some(key => !headerFields.includes(key)) || Object.keys(content).length !== 3
      || !["instruction", "aisop", "functions"].every(key => own(content, key))
      || content.instruction !== "RUN aisop.main") return;
  const graphs = proofFields(content.aisop), functions = proofFields(content.functions);
  const params = own(header, "params") ? proofFields(header.params) : dictionary();
  if (!graphs || !functions || !params || Object.keys(graphs).length !== 1) return;
  const main = proofFields(graphs.main);
  if (!main) return;

  const pureConfig = ["context_filter", "output_mapping", "execute_mode"];
  const reservedInputs = ["system_prompt", "user_input", "state", "params", "current_item", "null", "true", "false"];
  for (const [name, data] of Object.entries(main)) {
    // An end or plain normal route provides no node result by itself.
    const node = proofFields(data);
    if (!node) continue;
    const nodeKeys = Object.keys(node);
    if (nodeKeys.length && (nodeKeys.length !== 1 || nodeKeys[0] !== "next" || !proofNames(node.next)?.length)) continue;
    const fn = own(functions, name) ? proofFields(functions[name]) : dictionary();
    if (!fn || Object.keys(fn).some(key => !pureConfig.includes(key))
        || (own(fn, "execute_mode") && fn.execute_mode !== "inline")) continue;
    const mapping = fn.output_mapping;
    if (own(fn, "output_mapping") && (typeof mapping !== "string" || !IDENTIFIER.test(mapping))) continue;

    const filter = own(fn, "context_filter") ? proofFields(fn.context_filter) : dictionary();
    if (!filter) continue;
    const modes = Object.keys(filter);
    if (modes.length > 1) continue;
    const mode = modes[0];
    if (modes.length && !["include", "exclude"].includes(mode)) continue;
    const names = modes.length ? proofNames(filter[mode]) : [];
    if (!names) continue;

    const location = "/user/content/functions/" + pointer(name);
    if (mapping !== undefined)
      issue("OUTPUT_MAPPING", location + "/output_mapping",
        "Configuration-only inline node has no explicit output to map", true);

    // A single terminal entry has no other invocation, predecessor or producer.
    // This diagnosis only describes the declared inputs of a fresh run.
    if (Object.keys(main).length !== 1 || Object.keys(functions).length !== 1 || nodeKeys.length) continue;
    names.forEach((field, index) => {
      if (!own(params, field) && !reservedInputs.includes(field))
        issue("CONTEXT_FILTER", location + "/context_filter/" + mode + "/" + index,
          "Filtered name has no declared input at the fresh main entry", true);
    });
  }
}

function reject(code) { const error = new Error(code); error.code = code; throw error; }
function unicodeScalar(value, code) {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) reject(code);
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) reject(code);
  }
  return value;
}
function freshJsonTree(data) {
  // Private entry: only the new standard-decoder tree, never caller objects.
  const pending = [data];
  while (pending.length) {
    const value = pending.pop();
    if (typeof value === "string") unicodeScalar(value, "AISOP_E_JSON_INPUT");
    else if (typeof value === "number") {
      if (!Number.isFinite(value) || Math.abs(value) > MAX_NUMBER) reject("AISOP_E_JSON_INPUT");
    } else if (Array.isArray(value)) {
      for (const child of value) pending.push(child);
    } else if (value !== null && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        unicodeScalar(key, "AISOP_E_JSON_INPUT"); pending.push(child);
      }
    }
  }
}
function uniqueJsonKeys(text) {
  const stack = [];
  let pos = 0;
  while (pos < text.length) {
    const before = pos, c = text[pos];
    if (c === '"') {
      const start = pos++;
      let escaped = false;
      while (pos < text.length) {
        if (escaped) escaped = false;
        else if (text[pos] === "\\") escaped = true;
        else if (text[pos] === '"') break;
        pos++;
      }
      if (pos === text.length) throw new Error("JSON scanner invariant");
      pos++;
      const frame = stack.at(-1);
      if (frame && frame.object && frame.key) {
        const key = JSON.parse(text.slice(start, pos));
        if (frame.keys.has(key)) reject("AISOP_E_JSON_INPUT");
        frame.keys.add(key); frame.key = false;
      }
    } else if (c === "{" || c === "[") {
      stack.push({object: c === "{", key: c === "{", keys: new Set()}); pos++;
    } else if (c === "}" || c === "]") {
      const frame = stack.pop();
      if (!frame || frame.object !== (c === "}")) throw new Error("JSON scanner invariant");
      pos++;
    } else {
      if (c === "," && stack.length && stack.at(-1).object) stack.at(-1).key = true;
      pos++;
    }
    if (pos <= before) throw new Error("JSON scanner did not advance");
  }
  if (stack.length) throw new Error("JSON scanner invariant");
}
function load(filePath, {strictSysCalls = false} = {}) {
  const bytes = fs.readFileSync(filePath); // Native IO errors retain their identity.
  let text, data;
  try { text = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes); }
  catch (error) { if (error instanceof TypeError) reject("AISOP_E_JSON_INPUT"); throw error; }
  if (text.startsWith("\ufeff")) text = text.slice(1);
  try { data = JSON.parse(text); }
  catch (error) { if (error instanceof SyntaxError) reject("AISOP_E_JSON_INPUT"); throw error; }
  uniqueJsonKeys(text);
  freshJsonTree(data);
  validate(data, {strictSysCalls}); // Do not map structural AISOP errors to JSON_INPUT.
  return data;
}

function validate(data, {strictSysCalls = false} = {}) {
  const diagnostics = check(data, null, false, {strictSysCalls});
  const errors = diagnostics.filter(item => item.severity === "ERROR");
  if (errors.length) throw new Error(errors[0].code + " at " + errors[0].location + ": " + errors[0].message);
}

// ── Metadata ────────────────────────────────────────────────

function getMetadata(data) {
  return data[0].content;
}

function getTasks(data) {
  return (data[1].content || {}).aisop || {};
}

function getFunctions(data) {
  return (data[1].content || {}).functions || {};
}

// ── Flow Analysis ───────────────────────────────────────────

function listNodes(data, task = "main") {
  const tasks = getTasks(data);
  const taskBody = tasks[task];
  if (!taskBody) return [];

  // Mermaid format (string)
  if (typeof taskBody === "string") {
    const parsed = parseMermaid(taskBody);
    const nodesDict = parsed.nodes;
    const shapeTypes = parsed.node_types;

    const result = [];
    for (const [name, node] of Object.entries(nodesDict)) {
      let ntype = own(shapeTypes, name) ? shapeTypes[name] : inferNodeType(node);
      if (node.next && node.next.length > 1 && ntype === "process") ntype = "fork";

      const info = { name, type: ntype };
      if (node.next) info.next = node.next;
      if (node.branches) info.branches = node.branches;
      if (node.delegate_to) info.delegate_to = node.delegate_to;
      if (node.error) info.error = node.error;
      result.push(info);
    }
    return result;
  }

  // JSON flow format (object)
  if (typeof taskBody === "object") {
    const result = [];
    for (const [name, node] of Object.entries(taskBody)) {
      const info = { name, type: _inferJsonFlowType(node) };
      for (const key of ["next", "branches", "delegate_to", "error", "wait_for"]) {
        if (key in node) info[key] = node[key];
      }
      result.push(info);
    }
    return result;
  }

  return [];
}

function renderFlow(data, task = "main") {
  const tasks = getTasks(data);
  if (!own(tasks, task)) return "(empty)";
  const taskBody = tasks[task];
  if (typeof taskBody === "string") return taskBody;
  if (typeof taskBody === "object") return JSON.stringify(taskBody, null, 2);
  return "(empty)";
}

// ── sys.* System Call Parsing ─────────────────────────────────

// Matches sys calls: sys.io.confirm('msg') -> var
// BEGIN GENERATED SYS NAME UCD
// Unicode 15.0.0. Regenerate with reference/generate_sys_name_unicode.py.
const SYS_NAME_UCD_RANGES = [
    [0x30, 0x39, 1], [0x41, 0x5A, 1], [0x61, 0x7A, 1],
    [0xAA, 0xAA, 1], [0xB5, 0xB5, 1], [0xBA, 0xBA, 1],
    [0xC0, 0xD6, 1], [0xD8, 0xF6, 1], [0xF8, 0x2C1, 1],
    [0x2C6, 0x2D1, 1], [0x2E0, 0x2E4, 1], [0x2EC, 0x2EC, 1],
    [0x2EE, 0x2EE, 1], [0x300, 0x36F, 2], [0x370, 0x374, 1],
    [0x376, 0x377, 1], [0x37A, 0x37D, 1], [0x37F, 0x37F, 1],
    [0x386, 0x386, 1], [0x388, 0x38A, 1], [0x38C, 0x38C, 1],
    [0x38E, 0x3A1, 1], [0x3A3, 0x3F5, 1], [0x3F7, 0x481, 1],
    [0x483, 0x487, 2], [0x48A, 0x52F, 1], [0x531, 0x556, 1],
    [0x559, 0x559, 1], [0x560, 0x588, 1], [0x591, 0x5BD, 2],
    [0x5BF, 0x5BF, 2], [0x5C1, 0x5C2, 2], [0x5C4, 0x5C5, 2],
    [0x5C7, 0x5C7, 2], [0x5D0, 0x5EA, 1], [0x5EF, 0x5F2, 1],
    [0x610, 0x61A, 2], [0x620, 0x64A, 1], [0x64B, 0x65F, 2],
    [0x660, 0x669, 1], [0x66E, 0x66F, 1], [0x670, 0x670, 2],
    [0x671, 0x6D3, 1], [0x6D5, 0x6D5, 1], [0x6D6, 0x6DC, 2],
    [0x6DF, 0x6E4, 2], [0x6E5, 0x6E6, 1], [0x6E7, 0x6E8, 2],
    [0x6EA, 0x6ED, 2], [0x6EE, 0x6FC, 1], [0x6FF, 0x6FF, 1],
    [0x710, 0x710, 1], [0x711, 0x711, 2], [0x712, 0x72F, 1],
    [0x730, 0x74A, 2], [0x74D, 0x7A5, 1], [0x7A6, 0x7B0, 2],
    [0x7B1, 0x7B1, 1], [0x7C0, 0x7EA, 1], [0x7EB, 0x7F3, 2],
    [0x7F4, 0x7F5, 1], [0x7FA, 0x7FA, 1], [0x7FD, 0x7FD, 2],
    [0x800, 0x815, 1], [0x816, 0x819, 2], [0x81A, 0x81A, 1],
    [0x81B, 0x823, 2], [0x824, 0x824, 1], [0x825, 0x827, 2],
    [0x828, 0x828, 1], [0x829, 0x82D, 2], [0x840, 0x858, 1],
    [0x859, 0x85B, 2], [0x860, 0x86A, 1], [0x870, 0x887, 1],
    [0x889, 0x88E, 1], [0x898, 0x89F, 2], [0x8A0, 0x8C9, 1],
    [0x8CA, 0x8E1, 2], [0x8E3, 0x903, 2], [0x904, 0x939, 1],
    [0x93A, 0x93C, 2], [0x93D, 0x93D, 1], [0x93E, 0x94F, 2],
    [0x950, 0x950, 1], [0x951, 0x957, 2], [0x958, 0x961, 1],
    [0x962, 0x963, 2], [0x966, 0x96F, 1], [0x971, 0x980, 1],
    [0x981, 0x983, 2], [0x985, 0x98C, 1], [0x98F, 0x990, 1],
    [0x993, 0x9A8, 1], [0x9AA, 0x9B0, 1], [0x9B2, 0x9B2, 1],
    [0x9B6, 0x9B9, 1], [0x9BC, 0x9BC, 2], [0x9BD, 0x9BD, 1],
    [0x9BE, 0x9C4, 2], [0x9C7, 0x9C8, 2], [0x9CB, 0x9CD, 2],
    [0x9CE, 0x9CE, 1], [0x9D7, 0x9D7, 2], [0x9DC, 0x9DD, 1],
    [0x9DF, 0x9E1, 1], [0x9E2, 0x9E3, 2], [0x9E6, 0x9F1, 1],
    [0x9FC, 0x9FC, 1], [0x9FE, 0x9FE, 2], [0xA01, 0xA03, 2],
    [0xA05, 0xA0A, 1], [0xA0F, 0xA10, 1], [0xA13, 0xA28, 1],
    [0xA2A, 0xA30, 1], [0xA32, 0xA33, 1], [0xA35, 0xA36, 1],
    [0xA38, 0xA39, 1], [0xA3C, 0xA3C, 2], [0xA3E, 0xA42, 2],
    [0xA47, 0xA48, 2], [0xA4B, 0xA4D, 2], [0xA51, 0xA51, 2],
    [0xA59, 0xA5C, 1], [0xA5E, 0xA5E, 1], [0xA66, 0xA6F, 1],
    [0xA70, 0xA71, 2], [0xA72, 0xA74, 1], [0xA75, 0xA75, 2],
    [0xA81, 0xA83, 2], [0xA85, 0xA8D, 1], [0xA8F, 0xA91, 1],
    [0xA93, 0xAA8, 1], [0xAAA, 0xAB0, 1], [0xAB2, 0xAB3, 1],
    [0xAB5, 0xAB9, 1], [0xABC, 0xABC, 2], [0xABD, 0xABD, 1],
    [0xABE, 0xAC5, 2], [0xAC7, 0xAC9, 2], [0xACB, 0xACD, 2],
    [0xAD0, 0xAD0, 1], [0xAE0, 0xAE1, 1], [0xAE2, 0xAE3, 2],
    [0xAE6, 0xAEF, 1], [0xAF9, 0xAF9, 1], [0xAFA, 0xAFF, 2],
    [0xB01, 0xB03, 2], [0xB05, 0xB0C, 1], [0xB0F, 0xB10, 1],
    [0xB13, 0xB28, 1], [0xB2A, 0xB30, 1], [0xB32, 0xB33, 1],
    [0xB35, 0xB39, 1], [0xB3C, 0xB3C, 2], [0xB3D, 0xB3D, 1],
    [0xB3E, 0xB44, 2], [0xB47, 0xB48, 2], [0xB4B, 0xB4D, 2],
    [0xB55, 0xB57, 2], [0xB5C, 0xB5D, 1], [0xB5F, 0xB61, 1],
    [0xB62, 0xB63, 2], [0xB66, 0xB6F, 1], [0xB71, 0xB71, 1],
    [0xB82, 0xB82, 2], [0xB83, 0xB83, 1], [0xB85, 0xB8A, 1],
    [0xB8E, 0xB90, 1], [0xB92, 0xB95, 1], [0xB99, 0xB9A, 1],
    [0xB9C, 0xB9C, 1], [0xB9E, 0xB9F, 1], [0xBA3, 0xBA4, 1],
    [0xBA8, 0xBAA, 1], [0xBAE, 0xBB9, 1], [0xBBE, 0xBC2, 2],
    [0xBC6, 0xBC8, 2], [0xBCA, 0xBCD, 2], [0xBD0, 0xBD0, 1],
    [0xBD7, 0xBD7, 2], [0xBE6, 0xBEF, 1], [0xC00, 0xC04, 2],
    [0xC05, 0xC0C, 1], [0xC0E, 0xC10, 1], [0xC12, 0xC28, 1],
    [0xC2A, 0xC39, 1], [0xC3C, 0xC3C, 2], [0xC3D, 0xC3D, 1],
    [0xC3E, 0xC44, 2], [0xC46, 0xC48, 2], [0xC4A, 0xC4D, 2],
    [0xC55, 0xC56, 2], [0xC58, 0xC5A, 1], [0xC5D, 0xC5D, 1],
    [0xC60, 0xC61, 1], [0xC62, 0xC63, 2], [0xC66, 0xC6F, 1],
    [0xC80, 0xC80, 1], [0xC81, 0xC83, 2], [0xC85, 0xC8C, 1],
    [0xC8E, 0xC90, 1], [0xC92, 0xCA8, 1], [0xCAA, 0xCB3, 1],
    [0xCB5, 0xCB9, 1], [0xCBC, 0xCBC, 2], [0xCBD, 0xCBD, 1],
    [0xCBE, 0xCC4, 2], [0xCC6, 0xCC8, 2], [0xCCA, 0xCCD, 2],
    [0xCD5, 0xCD6, 2], [0xCDD, 0xCDE, 1], [0xCE0, 0xCE1, 1],
    [0xCE2, 0xCE3, 2], [0xCE6, 0xCEF, 1], [0xCF1, 0xCF2, 1],
    [0xCF3, 0xCF3, 2], [0xD00, 0xD03, 2], [0xD04, 0xD0C, 1],
    [0xD0E, 0xD10, 1], [0xD12, 0xD3A, 1], [0xD3B, 0xD3C, 2],
    [0xD3D, 0xD3D, 1], [0xD3E, 0xD44, 2], [0xD46, 0xD48, 2],
    [0xD4A, 0xD4D, 2], [0xD4E, 0xD4E, 1], [0xD54, 0xD56, 1],
    [0xD57, 0xD57, 2], [0xD5F, 0xD61, 1], [0xD62, 0xD63, 2],
    [0xD66, 0xD6F, 1], [0xD7A, 0xD7F, 1], [0xD81, 0xD83, 2],
    [0xD85, 0xD96, 1], [0xD9A, 0xDB1, 1], [0xDB3, 0xDBB, 1],
    [0xDBD, 0xDBD, 1], [0xDC0, 0xDC6, 1], [0xDCA, 0xDCA, 2],
    [0xDCF, 0xDD4, 2], [0xDD6, 0xDD6, 2], [0xDD8, 0xDDF, 2],
    [0xDE6, 0xDEF, 1], [0xDF2, 0xDF3, 2], [0xE01, 0xE30, 1],
    [0xE31, 0xE31, 2], [0xE32, 0xE33, 1], [0xE34, 0xE3A, 2],
    [0xE40, 0xE46, 1], [0xE47, 0xE4E, 2], [0xE50, 0xE59, 1],
    [0xE81, 0xE82, 1], [0xE84, 0xE84, 1], [0xE86, 0xE8A, 1],
    [0xE8C, 0xEA3, 1], [0xEA5, 0xEA5, 1], [0xEA7, 0xEB0, 1],
    [0xEB1, 0xEB1, 2], [0xEB2, 0xEB3, 1], [0xEB4, 0xEBC, 2],
    [0xEBD, 0xEBD, 1], [0xEC0, 0xEC4, 1], [0xEC6, 0xEC6, 1],
    [0xEC8, 0xECE, 2], [0xED0, 0xED9, 1], [0xEDC, 0xEDF, 1],
    [0xF00, 0xF00, 1], [0xF18, 0xF19, 2], [0xF20, 0xF29, 1],
    [0xF35, 0xF35, 2], [0xF37, 0xF37, 2], [0xF39, 0xF39, 2],
    [0xF3E, 0xF3F, 2], [0xF40, 0xF47, 1], [0xF49, 0xF6C, 1],
    [0xF71, 0xF84, 2], [0xF86, 0xF87, 2], [0xF88, 0xF8C, 1],
    [0xF8D, 0xF97, 2], [0xF99, 0xFBC, 2], [0xFC6, 0xFC6, 2],
    [0x1000, 0x102A, 1], [0x102B, 0x103E, 2], [0x103F, 0x1049, 1],
    [0x1050, 0x1055, 1], [0x1056, 0x1059, 2], [0x105A, 0x105D, 1],
    [0x105E, 0x1060, 2], [0x1061, 0x1061, 1], [0x1062, 0x1064, 2],
    [0x1065, 0x1066, 1], [0x1067, 0x106D, 2], [0x106E, 0x1070, 1],
    [0x1071, 0x1074, 2], [0x1075, 0x1081, 1], [0x1082, 0x108D, 2],
    [0x108E, 0x108E, 1], [0x108F, 0x108F, 2], [0x1090, 0x1099, 1],
    [0x109A, 0x109D, 2], [0x10A0, 0x10C5, 1], [0x10C7, 0x10C7, 1],
    [0x10CD, 0x10CD, 1], [0x10D0, 0x10FA, 1], [0x10FC, 0x1248, 1],
    [0x124A, 0x124D, 1], [0x1250, 0x1256, 1], [0x1258, 0x1258, 1],
    [0x125A, 0x125D, 1], [0x1260, 0x1288, 1], [0x128A, 0x128D, 1],
    [0x1290, 0x12B0, 1], [0x12B2, 0x12B5, 1], [0x12B8, 0x12BE, 1],
    [0x12C0, 0x12C0, 1], [0x12C2, 0x12C5, 1], [0x12C8, 0x12D6, 1],
    [0x12D8, 0x1310, 1], [0x1312, 0x1315, 1], [0x1318, 0x135A, 1],
    [0x135D, 0x135F, 2], [0x1380, 0x138F, 1], [0x13A0, 0x13F5, 1],
    [0x13F8, 0x13FD, 1], [0x1401, 0x166C, 1], [0x166F, 0x167F, 1],
    [0x1681, 0x169A, 1], [0x16A0, 0x16EA, 1], [0x16F1, 0x16F8, 1],
    [0x1700, 0x1711, 1], [0x1712, 0x1715, 2], [0x171F, 0x1731, 1],
    [0x1732, 0x1734, 2], [0x1740, 0x1751, 1], [0x1752, 0x1753, 2],
    [0x1760, 0x176C, 1], [0x176E, 0x1770, 1], [0x1772, 0x1773, 2],
    [0x1780, 0x17B3, 1], [0x17B4, 0x17D3, 2], [0x17D7, 0x17D7, 1],
    [0x17DC, 0x17DC, 1], [0x17DD, 0x17DD, 2], [0x17E0, 0x17E9, 1],
    [0x180B, 0x180D, 2], [0x180F, 0x180F, 2], [0x1810, 0x1819, 1],
    [0x1820, 0x1878, 1], [0x1880, 0x1884, 1], [0x1885, 0x1886, 2],
    [0x1887, 0x18A8, 1], [0x18A9, 0x18A9, 2], [0x18AA, 0x18AA, 1],
    [0x18B0, 0x18F5, 1], [0x1900, 0x191E, 1], [0x1920, 0x192B, 2],
    [0x1930, 0x193B, 2], [0x1946, 0x196D, 1], [0x1970, 0x1974, 1],
    [0x1980, 0x19AB, 1], [0x19B0, 0x19C9, 1], [0x19D0, 0x19D9, 1],
    [0x1A00, 0x1A16, 1], [0x1A17, 0x1A1B, 2], [0x1A20, 0x1A54, 1],
    [0x1A55, 0x1A5E, 2], [0x1A60, 0x1A7C, 2], [0x1A7F, 0x1A7F, 2],
    [0x1A80, 0x1A89, 1], [0x1A90, 0x1A99, 1], [0x1AA7, 0x1AA7, 1],
    [0x1AB0, 0x1ABD, 2], [0x1ABF, 0x1ACE, 2], [0x1B00, 0x1B04, 2],
    [0x1B05, 0x1B33, 1], [0x1B34, 0x1B44, 2], [0x1B45, 0x1B4C, 1],
    [0x1B50, 0x1B59, 1], [0x1B6B, 0x1B73, 2], [0x1B80, 0x1B82, 2],
    [0x1B83, 0x1BA0, 1], [0x1BA1, 0x1BAD, 2], [0x1BAE, 0x1BE5, 1],
    [0x1BE6, 0x1BF3, 2], [0x1C00, 0x1C23, 1], [0x1C24, 0x1C37, 2],
    [0x1C40, 0x1C49, 1], [0x1C4D, 0x1C7D, 1], [0x1C80, 0x1C88, 1],
    [0x1C90, 0x1CBA, 1], [0x1CBD, 0x1CBF, 1], [0x1CD0, 0x1CD2, 2],
    [0x1CD4, 0x1CE8, 2], [0x1CE9, 0x1CEC, 1], [0x1CED, 0x1CED, 2],
    [0x1CEE, 0x1CF3, 1], [0x1CF4, 0x1CF4, 2], [0x1CF5, 0x1CF6, 1],
    [0x1CF7, 0x1CF9, 2], [0x1CFA, 0x1CFA, 1], [0x1D00, 0x1DBF, 1],
    [0x1DC0, 0x1DFF, 2], [0x1E00, 0x1F15, 1], [0x1F18, 0x1F1D, 1],
    [0x1F20, 0x1F45, 1], [0x1F48, 0x1F4D, 1], [0x1F50, 0x1F57, 1],
    [0x1F59, 0x1F59, 1], [0x1F5B, 0x1F5B, 1], [0x1F5D, 0x1F5D, 1],
    [0x1F5F, 0x1F7D, 1], [0x1F80, 0x1FB4, 1], [0x1FB6, 0x1FBC, 1],
    [0x1FBE, 0x1FBE, 1], [0x1FC2, 0x1FC4, 1], [0x1FC6, 0x1FCC, 1],
    [0x1FD0, 0x1FD3, 1], [0x1FD6, 0x1FDB, 1], [0x1FE0, 0x1FEC, 1],
    [0x1FF2, 0x1FF4, 1], [0x1FF6, 0x1FFC, 1], [0x2071, 0x2071, 1],
    [0x207F, 0x207F, 1], [0x2090, 0x209C, 1], [0x20D0, 0x20DC, 2],
    [0x20E1, 0x20E1, 2], [0x20E5, 0x20F0, 2], [0x2102, 0x2102, 1],
    [0x2107, 0x2107, 1], [0x210A, 0x2113, 1], [0x2115, 0x2115, 1],
    [0x2119, 0x211D, 1], [0x2124, 0x2124, 1], [0x2126, 0x2126, 1],
    [0x2128, 0x2128, 1], [0x212A, 0x212D, 1], [0x212F, 0x2139, 1],
    [0x213C, 0x213F, 1], [0x2145, 0x2149, 1], [0x214E, 0x214E, 1],
    [0x2183, 0x2184, 1], [0x2C00, 0x2CE4, 1], [0x2CEB, 0x2CEE, 1],
    [0x2CEF, 0x2CF1, 2], [0x2CF2, 0x2CF3, 1], [0x2D00, 0x2D25, 1],
    [0x2D27, 0x2D27, 1], [0x2D2D, 0x2D2D, 1], [0x2D30, 0x2D67, 1],
    [0x2D6F, 0x2D6F, 1], [0x2D7F, 0x2D7F, 2], [0x2D80, 0x2D96, 1],
    [0x2DA0, 0x2DA6, 1], [0x2DA8, 0x2DAE, 1], [0x2DB0, 0x2DB6, 1],
    [0x2DB8, 0x2DBE, 1], [0x2DC0, 0x2DC6, 1], [0x2DC8, 0x2DCE, 1],
    [0x2DD0, 0x2DD6, 1], [0x2DD8, 0x2DDE, 1], [0x2DE0, 0x2DFF, 2],
    [0x2E2F, 0x2E2F, 1], [0x3005, 0x3006, 1], [0x302A, 0x302F, 2],
    [0x3031, 0x3035, 1], [0x303B, 0x303C, 1], [0x3041, 0x3096, 1],
    [0x3099, 0x309A, 2], [0x309D, 0x309F, 1], [0x30A1, 0x30FA, 1],
    [0x30FC, 0x30FF, 1], [0x3105, 0x312F, 1], [0x3131, 0x318E, 1],
    [0x31A0, 0x31BF, 1], [0x31F0, 0x31FF, 1], [0x3400, 0x4DBF, 1],
    [0x4E00, 0xA48C, 1], [0xA4D0, 0xA4FD, 1], [0xA500, 0xA60C, 1],
    [0xA610, 0xA62B, 1], [0xA640, 0xA66E, 1], [0xA66F, 0xA66F, 2],
    [0xA674, 0xA67D, 2], [0xA67F, 0xA69D, 1], [0xA69E, 0xA69F, 2],
    [0xA6A0, 0xA6E5, 1], [0xA6F0, 0xA6F1, 2], [0xA717, 0xA71F, 1],
    [0xA722, 0xA788, 1], [0xA78B, 0xA7CA, 1], [0xA7D0, 0xA7D1, 1],
    [0xA7D3, 0xA7D3, 1], [0xA7D5, 0xA7D9, 1], [0xA7F2, 0xA801, 1],
    [0xA802, 0xA802, 2], [0xA803, 0xA805, 1], [0xA806, 0xA806, 2],
    [0xA807, 0xA80A, 1], [0xA80B, 0xA80B, 2], [0xA80C, 0xA822, 1],
    [0xA823, 0xA827, 2], [0xA82C, 0xA82C, 2], [0xA840, 0xA873, 1],
    [0xA880, 0xA881, 2], [0xA882, 0xA8B3, 1], [0xA8B4, 0xA8C5, 2],
    [0xA8D0, 0xA8D9, 1], [0xA8E0, 0xA8F1, 2], [0xA8F2, 0xA8F7, 1],
    [0xA8FB, 0xA8FB, 1], [0xA8FD, 0xA8FE, 1], [0xA8FF, 0xA8FF, 2],
    [0xA900, 0xA925, 1], [0xA926, 0xA92D, 2], [0xA930, 0xA946, 1],
    [0xA947, 0xA953, 2], [0xA960, 0xA97C, 1], [0xA980, 0xA983, 2],
    [0xA984, 0xA9B2, 1], [0xA9B3, 0xA9C0, 2], [0xA9CF, 0xA9D9, 1],
    [0xA9E0, 0xA9E4, 1], [0xA9E5, 0xA9E5, 2], [0xA9E6, 0xA9FE, 1],
    [0xAA00, 0xAA28, 1], [0xAA29, 0xAA36, 2], [0xAA40, 0xAA42, 1],
    [0xAA43, 0xAA43, 2], [0xAA44, 0xAA4B, 1], [0xAA4C, 0xAA4D, 2],
    [0xAA50, 0xAA59, 1], [0xAA60, 0xAA76, 1], [0xAA7A, 0xAA7A, 1],
    [0xAA7B, 0xAA7D, 2], [0xAA7E, 0xAAAF, 1], [0xAAB0, 0xAAB0, 2],
    [0xAAB1, 0xAAB1, 1], [0xAAB2, 0xAAB4, 2], [0xAAB5, 0xAAB6, 1],
    [0xAAB7, 0xAAB8, 2], [0xAAB9, 0xAABD, 1], [0xAABE, 0xAABF, 2],
    [0xAAC0, 0xAAC0, 1], [0xAAC1, 0xAAC1, 2], [0xAAC2, 0xAAC2, 1],
    [0xAADB, 0xAADD, 1], [0xAAE0, 0xAAEA, 1], [0xAAEB, 0xAAEF, 2],
    [0xAAF2, 0xAAF4, 1], [0xAAF5, 0xAAF6, 2], [0xAB01, 0xAB06, 1],
    [0xAB09, 0xAB0E, 1], [0xAB11, 0xAB16, 1], [0xAB20, 0xAB26, 1],
    [0xAB28, 0xAB2E, 1], [0xAB30, 0xAB5A, 1], [0xAB5C, 0xAB69, 1],
    [0xAB70, 0xABE2, 1], [0xABE3, 0xABEA, 2], [0xABEC, 0xABED, 2],
    [0xABF0, 0xABF9, 1], [0xAC00, 0xD7A3, 1], [0xD7B0, 0xD7C6, 1],
    [0xD7CB, 0xD7FB, 1], [0xF900, 0xFA6D, 1], [0xFA70, 0xFAD9, 1],
    [0xFB00, 0xFB06, 1], [0xFB13, 0xFB17, 1], [0xFB1D, 0xFB1D, 1],
    [0xFB1E, 0xFB1E, 2], [0xFB1F, 0xFB28, 1], [0xFB2A, 0xFB36, 1],
    [0xFB38, 0xFB3C, 1], [0xFB3E, 0xFB3E, 1], [0xFB40, 0xFB41, 1],
    [0xFB43, 0xFB44, 1], [0xFB46, 0xFBB1, 1], [0xFBD3, 0xFD3D, 1],
    [0xFD50, 0xFD8F, 1], [0xFD92, 0xFDC7, 1], [0xFDF0, 0xFDFB, 1],
    [0xFE00, 0xFE0F, 2], [0xFE20, 0xFE2F, 2], [0xFE70, 0xFE74, 1],
    [0xFE76, 0xFEFC, 1], [0xFF10, 0xFF19, 1], [0xFF21, 0xFF3A, 1],
    [0xFF41, 0xFF5A, 1], [0xFF66, 0xFFBE, 1], [0xFFC2, 0xFFC7, 1],
    [0xFFCA, 0xFFCF, 1], [0xFFD2, 0xFFD7, 1], [0xFFDA, 0xFFDC, 1],
    [0x10000, 0x1000B, 1], [0x1000D, 0x10026, 1], [0x10028, 0x1003A, 1],
    [0x1003C, 0x1003D, 1], [0x1003F, 0x1004D, 1], [0x10050, 0x1005D, 1],
    [0x10080, 0x100FA, 1], [0x101FD, 0x101FD, 2], [0x10280, 0x1029C, 1],
    [0x102A0, 0x102D0, 1], [0x102E0, 0x102E0, 2], [0x10300, 0x1031F, 1],
    [0x1032D, 0x10340, 1], [0x10342, 0x10349, 1], [0x10350, 0x10375, 1],
    [0x10376, 0x1037A, 2], [0x10380, 0x1039D, 1], [0x103A0, 0x103C3, 1],
    [0x103C8, 0x103CF, 1], [0x10400, 0x1049D, 1], [0x104A0, 0x104A9, 1],
    [0x104B0, 0x104D3, 1], [0x104D8, 0x104FB, 1], [0x10500, 0x10527, 1],
    [0x10530, 0x10563, 1], [0x10570, 0x1057A, 1], [0x1057C, 0x1058A, 1],
    [0x1058C, 0x10592, 1], [0x10594, 0x10595, 1], [0x10597, 0x105A1, 1],
    [0x105A3, 0x105B1, 1], [0x105B3, 0x105B9, 1], [0x105BB, 0x105BC, 1],
    [0x10600, 0x10736, 1], [0x10740, 0x10755, 1], [0x10760, 0x10767, 1],
    [0x10780, 0x10785, 1], [0x10787, 0x107B0, 1], [0x107B2, 0x107BA, 1],
    [0x10800, 0x10805, 1], [0x10808, 0x10808, 1], [0x1080A, 0x10835, 1],
    [0x10837, 0x10838, 1], [0x1083C, 0x1083C, 1], [0x1083F, 0x10855, 1],
    [0x10860, 0x10876, 1], [0x10880, 0x1089E, 1], [0x108E0, 0x108F2, 1],
    [0x108F4, 0x108F5, 1], [0x10900, 0x10915, 1], [0x10920, 0x10939, 1],
    [0x10980, 0x109B7, 1], [0x109BE, 0x109BF, 1], [0x10A00, 0x10A00, 1],
    [0x10A01, 0x10A03, 2], [0x10A05, 0x10A06, 2], [0x10A0C, 0x10A0F, 2],
    [0x10A10, 0x10A13, 1], [0x10A15, 0x10A17, 1], [0x10A19, 0x10A35, 1],
    [0x10A38, 0x10A3A, 2], [0x10A3F, 0x10A3F, 2], [0x10A60, 0x10A7C, 1],
    [0x10A80, 0x10A9C, 1], [0x10AC0, 0x10AC7, 1], [0x10AC9, 0x10AE4, 1],
    [0x10AE5, 0x10AE6, 2], [0x10B00, 0x10B35, 1], [0x10B40, 0x10B55, 1],
    [0x10B60, 0x10B72, 1], [0x10B80, 0x10B91, 1], [0x10C00, 0x10C48, 1],
    [0x10C80, 0x10CB2, 1], [0x10CC0, 0x10CF2, 1], [0x10D00, 0x10D23, 1],
    [0x10D24, 0x10D27, 2], [0x10D30, 0x10D39, 1], [0x10E80, 0x10EA9, 1],
    [0x10EAB, 0x10EAC, 2], [0x10EB0, 0x10EB1, 1], [0x10EFD, 0x10EFF, 2],
    [0x10F00, 0x10F1C, 1], [0x10F27, 0x10F27, 1], [0x10F30, 0x10F45, 1],
    [0x10F46, 0x10F50, 2], [0x10F70, 0x10F81, 1], [0x10F82, 0x10F85, 2],
    [0x10FB0, 0x10FC4, 1], [0x10FE0, 0x10FF6, 1], [0x11000, 0x11002, 2],
    [0x11003, 0x11037, 1], [0x11038, 0x11046, 2], [0x11066, 0x1106F, 1],
    [0x11070, 0x11070, 2], [0x11071, 0x11072, 1], [0x11073, 0x11074, 2],
    [0x11075, 0x11075, 1], [0x1107F, 0x11082, 2], [0x11083, 0x110AF, 1],
    [0x110B0, 0x110BA, 2], [0x110C2, 0x110C2, 2], [0x110D0, 0x110E8, 1],
    [0x110F0, 0x110F9, 1], [0x11100, 0x11102, 2], [0x11103, 0x11126, 1],
    [0x11127, 0x11134, 2], [0x11136, 0x1113F, 1], [0x11144, 0x11144, 1],
    [0x11145, 0x11146, 2], [0x11147, 0x11147, 1], [0x11150, 0x11172, 1],
    [0x11173, 0x11173, 2], [0x11176, 0x11176, 1], [0x11180, 0x11182, 2],
    [0x11183, 0x111B2, 1], [0x111B3, 0x111C0, 2], [0x111C1, 0x111C4, 1],
    [0x111C9, 0x111CC, 2], [0x111CE, 0x111CF, 2], [0x111D0, 0x111DA, 1],
    [0x111DC, 0x111DC, 1], [0x11200, 0x11211, 1], [0x11213, 0x1122B, 1],
    [0x1122C, 0x11237, 2], [0x1123E, 0x1123E, 2], [0x1123F, 0x11240, 1],
    [0x11241, 0x11241, 2], [0x11280, 0x11286, 1], [0x11288, 0x11288, 1],
    [0x1128A, 0x1128D, 1], [0x1128F, 0x1129D, 1], [0x1129F, 0x112A8, 1],
    [0x112B0, 0x112DE, 1], [0x112DF, 0x112EA, 2], [0x112F0, 0x112F9, 1],
    [0x11300, 0x11303, 2], [0x11305, 0x1130C, 1], [0x1130F, 0x11310, 1],
    [0x11313, 0x11328, 1], [0x1132A, 0x11330, 1], [0x11332, 0x11333, 1],
    [0x11335, 0x11339, 1], [0x1133B, 0x1133C, 2], [0x1133D, 0x1133D, 1],
    [0x1133E, 0x11344, 2], [0x11347, 0x11348, 2], [0x1134B, 0x1134D, 2],
    [0x11350, 0x11350, 1], [0x11357, 0x11357, 2], [0x1135D, 0x11361, 1],
    [0x11362, 0x11363, 2], [0x11366, 0x1136C, 2], [0x11370, 0x11374, 2],
    [0x11400, 0x11434, 1], [0x11435, 0x11446, 2], [0x11447, 0x1144A, 1],
    [0x11450, 0x11459, 1], [0x1145E, 0x1145E, 2], [0x1145F, 0x11461, 1],
    [0x11480, 0x114AF, 1], [0x114B0, 0x114C3, 2], [0x114C4, 0x114C5, 1],
    [0x114C7, 0x114C7, 1], [0x114D0, 0x114D9, 1], [0x11580, 0x115AE, 1],
    [0x115AF, 0x115B5, 2], [0x115B8, 0x115C0, 2], [0x115D8, 0x115DB, 1],
    [0x115DC, 0x115DD, 2], [0x11600, 0x1162F, 1], [0x11630, 0x11640, 2],
    [0x11644, 0x11644, 1], [0x11650, 0x11659, 1], [0x11680, 0x116AA, 1],
    [0x116AB, 0x116B7, 2], [0x116B8, 0x116B8, 1], [0x116C0, 0x116C9, 1],
    [0x11700, 0x1171A, 1], [0x1171D, 0x1172B, 2], [0x11730, 0x11739, 1],
    [0x11740, 0x11746, 1], [0x11800, 0x1182B, 1], [0x1182C, 0x1183A, 2],
    [0x118A0, 0x118E9, 1], [0x118FF, 0x11906, 1], [0x11909, 0x11909, 1],
    [0x1190C, 0x11913, 1], [0x11915, 0x11916, 1], [0x11918, 0x1192F, 1],
    [0x11930, 0x11935, 2], [0x11937, 0x11938, 2], [0x1193B, 0x1193E, 2],
    [0x1193F, 0x1193F, 1], [0x11940, 0x11940, 2], [0x11941, 0x11941, 1],
    [0x11942, 0x11943, 2], [0x11950, 0x11959, 1], [0x119A0, 0x119A7, 1],
    [0x119AA, 0x119D0, 1], [0x119D1, 0x119D7, 2], [0x119DA, 0x119E0, 2],
    [0x119E1, 0x119E1, 1], [0x119E3, 0x119E3, 1], [0x119E4, 0x119E4, 2],
    [0x11A00, 0x11A00, 1], [0x11A01, 0x11A0A, 2], [0x11A0B, 0x11A32, 1],
    [0x11A33, 0x11A39, 2], [0x11A3A, 0x11A3A, 1], [0x11A3B, 0x11A3E, 2],
    [0x11A47, 0x11A47, 2], [0x11A50, 0x11A50, 1], [0x11A51, 0x11A5B, 2],
    [0x11A5C, 0x11A89, 1], [0x11A8A, 0x11A99, 2], [0x11A9D, 0x11A9D, 1],
    [0x11AB0, 0x11AF8, 1], [0x11C00, 0x11C08, 1], [0x11C0A, 0x11C2E, 1],
    [0x11C2F, 0x11C36, 2], [0x11C38, 0x11C3F, 2], [0x11C40, 0x11C40, 1],
    [0x11C50, 0x11C59, 1], [0x11C72, 0x11C8F, 1], [0x11C92, 0x11CA7, 2],
    [0x11CA9, 0x11CB6, 2], [0x11D00, 0x11D06, 1], [0x11D08, 0x11D09, 1],
    [0x11D0B, 0x11D30, 1], [0x11D31, 0x11D36, 2], [0x11D3A, 0x11D3A, 2],
    [0x11D3C, 0x11D3D, 2], [0x11D3F, 0x11D45, 2], [0x11D46, 0x11D46, 1],
    [0x11D47, 0x11D47, 2], [0x11D50, 0x11D59, 1], [0x11D60, 0x11D65, 1],
    [0x11D67, 0x11D68, 1], [0x11D6A, 0x11D89, 1], [0x11D8A, 0x11D8E, 2],
    [0x11D90, 0x11D91, 2], [0x11D93, 0x11D97, 2], [0x11D98, 0x11D98, 1],
    [0x11DA0, 0x11DA9, 1], [0x11EE0, 0x11EF2, 1], [0x11EF3, 0x11EF6, 2],
    [0x11F00, 0x11F01, 2], [0x11F02, 0x11F02, 1], [0x11F03, 0x11F03, 2],
    [0x11F04, 0x11F10, 1], [0x11F12, 0x11F33, 1], [0x11F34, 0x11F3A, 2],
    [0x11F3E, 0x11F42, 2], [0x11F50, 0x11F59, 1], [0x11FB0, 0x11FB0, 1],
    [0x12000, 0x12399, 1], [0x12480, 0x12543, 1], [0x12F90, 0x12FF0, 1],
    [0x13000, 0x1342F, 1], [0x13440, 0x13440, 2], [0x13441, 0x13446, 1],
    [0x13447, 0x13455, 2], [0x14400, 0x14646, 1], [0x16800, 0x16A38, 1],
    [0x16A40, 0x16A5E, 1], [0x16A60, 0x16A69, 1], [0x16A70, 0x16ABE, 1],
    [0x16AC0, 0x16AC9, 1], [0x16AD0, 0x16AED, 1], [0x16AF0, 0x16AF4, 2],
    [0x16B00, 0x16B2F, 1], [0x16B30, 0x16B36, 2], [0x16B40, 0x16B43, 1],
    [0x16B50, 0x16B59, 1], [0x16B63, 0x16B77, 1], [0x16B7D, 0x16B8F, 1],
    [0x16E40, 0x16E7F, 1], [0x16F00, 0x16F4A, 1], [0x16F4F, 0x16F4F, 2],
    [0x16F50, 0x16F50, 1], [0x16F51, 0x16F87, 2], [0x16F8F, 0x16F92, 2],
    [0x16F93, 0x16F9F, 1], [0x16FE0, 0x16FE1, 1], [0x16FE3, 0x16FE3, 1],
    [0x16FE4, 0x16FE4, 2], [0x16FF0, 0x16FF1, 2], [0x17000, 0x187F7, 1],
    [0x18800, 0x18CD5, 1], [0x18D00, 0x18D08, 1], [0x1AFF0, 0x1AFF3, 1],
    [0x1AFF5, 0x1AFFB, 1], [0x1AFFD, 0x1AFFE, 1], [0x1B000, 0x1B122, 1],
    [0x1B132, 0x1B132, 1], [0x1B150, 0x1B152, 1], [0x1B155, 0x1B155, 1],
    [0x1B164, 0x1B167, 1], [0x1B170, 0x1B2FB, 1], [0x1BC00, 0x1BC6A, 1],
    [0x1BC70, 0x1BC7C, 1], [0x1BC80, 0x1BC88, 1], [0x1BC90, 0x1BC99, 1],
    [0x1BC9D, 0x1BC9E, 2], [0x1CF00, 0x1CF2D, 2], [0x1CF30, 0x1CF46, 2],
    [0x1D165, 0x1D169, 2], [0x1D16D, 0x1D172, 2], [0x1D17B, 0x1D182, 2],
    [0x1D185, 0x1D18B, 2], [0x1D1AA, 0x1D1AD, 2], [0x1D242, 0x1D244, 2],
    [0x1D400, 0x1D454, 1], [0x1D456, 0x1D49C, 1], [0x1D49E, 0x1D49F, 1],
    [0x1D4A2, 0x1D4A2, 1], [0x1D4A5, 0x1D4A6, 1], [0x1D4A9, 0x1D4AC, 1],
    [0x1D4AE, 0x1D4B9, 1], [0x1D4BB, 0x1D4BB, 1], [0x1D4BD, 0x1D4C3, 1],
    [0x1D4C5, 0x1D505, 1], [0x1D507, 0x1D50A, 1], [0x1D50D, 0x1D514, 1],
    [0x1D516, 0x1D51C, 1], [0x1D51E, 0x1D539, 1], [0x1D53B, 0x1D53E, 1],
    [0x1D540, 0x1D544, 1], [0x1D546, 0x1D546, 1], [0x1D54A, 0x1D550, 1],
    [0x1D552, 0x1D6A5, 1], [0x1D6A8, 0x1D6C0, 1], [0x1D6C2, 0x1D6DA, 1],
    [0x1D6DC, 0x1D6FA, 1], [0x1D6FC, 0x1D714, 1], [0x1D716, 0x1D734, 1],
    [0x1D736, 0x1D74E, 1], [0x1D750, 0x1D76E, 1], [0x1D770, 0x1D788, 1],
    [0x1D78A, 0x1D7A8, 1], [0x1D7AA, 0x1D7C2, 1], [0x1D7C4, 0x1D7CB, 1],
    [0x1D7CE, 0x1D7FF, 1], [0x1DA00, 0x1DA36, 2], [0x1DA3B, 0x1DA6C, 2],
    [0x1DA75, 0x1DA75, 2], [0x1DA84, 0x1DA84, 2], [0x1DA9B, 0x1DA9F, 2],
    [0x1DAA1, 0x1DAAF, 2], [0x1DF00, 0x1DF1E, 1], [0x1DF25, 0x1DF2A, 1],
    [0x1E000, 0x1E006, 2], [0x1E008, 0x1E018, 2], [0x1E01B, 0x1E021, 2],
    [0x1E023, 0x1E024, 2], [0x1E026, 0x1E02A, 2], [0x1E030, 0x1E06D, 1],
    [0x1E08F, 0x1E08F, 2], [0x1E100, 0x1E12C, 1], [0x1E130, 0x1E136, 2],
    [0x1E137, 0x1E13D, 1], [0x1E140, 0x1E149, 1], [0x1E14E, 0x1E14E, 1],
    [0x1E290, 0x1E2AD, 1], [0x1E2AE, 0x1E2AE, 2], [0x1E2C0, 0x1E2EB, 1],
    [0x1E2EC, 0x1E2EF, 2], [0x1E2F0, 0x1E2F9, 1], [0x1E4D0, 0x1E4EB, 1],
    [0x1E4EC, 0x1E4EF, 2], [0x1E4F0, 0x1E4F9, 1], [0x1E7E0, 0x1E7E6, 1],
    [0x1E7E8, 0x1E7EB, 1], [0x1E7ED, 0x1E7EE, 1], [0x1E7F0, 0x1E7FE, 1],
    [0x1E800, 0x1E8C4, 1], [0x1E8D0, 0x1E8D6, 2], [0x1E900, 0x1E943, 1],
    [0x1E944, 0x1E94A, 2], [0x1E94B, 0x1E94B, 1], [0x1E950, 0x1E959, 1],
    [0x1EE00, 0x1EE03, 1], [0x1EE05, 0x1EE1F, 1], [0x1EE21, 0x1EE22, 1],
    [0x1EE24, 0x1EE24, 1], [0x1EE27, 0x1EE27, 1], [0x1EE29, 0x1EE32, 1],
    [0x1EE34, 0x1EE37, 1], [0x1EE39, 0x1EE39, 1], [0x1EE3B, 0x1EE3B, 1],
    [0x1EE42, 0x1EE42, 1], [0x1EE47, 0x1EE47, 1], [0x1EE49, 0x1EE49, 1],
    [0x1EE4B, 0x1EE4B, 1], [0x1EE4D, 0x1EE4F, 1], [0x1EE51, 0x1EE52, 1],
    [0x1EE54, 0x1EE54, 1], [0x1EE57, 0x1EE57, 1], [0x1EE59, 0x1EE59, 1],
    [0x1EE5B, 0x1EE5B, 1], [0x1EE5D, 0x1EE5D, 1], [0x1EE5F, 0x1EE5F, 1],
    [0x1EE61, 0x1EE62, 1], [0x1EE64, 0x1EE64, 1], [0x1EE67, 0x1EE6A, 1],
    [0x1EE6C, 0x1EE72, 1], [0x1EE74, 0x1EE77, 1], [0x1EE79, 0x1EE7C, 1],
    [0x1EE7E, 0x1EE7E, 1], [0x1EE80, 0x1EE89, 1], [0x1EE8B, 0x1EE9B, 1],
    [0x1EEA1, 0x1EEA3, 1], [0x1EEA5, 0x1EEA9, 1], [0x1EEAB, 0x1EEBB, 1],
    [0x1FBF0, 0x1FBF9, 1], [0x20000, 0x2A6DF, 1], [0x2A700, 0x2B739, 1],
    [0x2B740, 0x2B81D, 1], [0x2B820, 0x2CEA1, 1], [0x2CEB0, 0x2EBE0, 1],
    [0x2F800, 0x2FA1D, 1], [0x30000, 0x3134A, 1], [0x31350, 0x323AF, 1],
    [0xE0100, 0xE01EF, 2],
];
// END GENERATED SYS NAME UCD
const SYS_JOIN_CONTROLS = "\u200c\u200d";
const SYS_CALL_RE = /^(sys(?:\.\w+){1,3})\((.*)?\)[ \t]*(?:->[ \t]*(\w+))?$/;
const SYS_CALL_QUOTED_LINE_SEPARATOR_RE = /^(sys(?:\.\w+){1,3})\(([^\r\n]*)\)[ \t]*(?:->[ \t]*(\w+))?$/;

const VALID_SYS_CALLS = new Set([
  "sys.io.confirm", "sys.io.input", "sys.io.select",
  "sys.io.notify", "sys.io.print", "sys.io.read", "sys.io.write",
  "sys.run", "sys.run.timeout", "sys.run.bg",
  "sys.assert",
  "sys.llm", "sys.llm.json", "sys.llm.classify",
  "sys.code.exec", "sys.code.eval",
  "sys.state.get", "sys.state.set", "sys.state.save", "sys.state.load",
  "sys.event.emit", "sys.event.wait",
  "sys.security.audit", "sys.security.redact",
]);

const SYS_ERROR_TYPES = new Set([
  "confirm_rejected", "confirm_timeout", "assertion_error",
  "command_error", "command_timeout", "io_error", "input_unavailable",
]);

const DECLARED_ON_ERROR = new Set([
  ...SYS_ERROR_TYPES, "default", "subgraph_not_found", "output_mapping_error", "join_merge_conflict",
]);

function sysNameKind(code) {
  if (code < 128) return Number((65 <= code && code <= 90)
      || (97 <= code && code <= 122) || (48 <= code && code <= 57));
  let low = 0, high = SYS_NAME_UCD_RANGES.length;
  while (low < high) {
    const index = Math.floor((low + high) / 2);
    const [first, last, kind] = SYS_NAME_UCD_RANGES[index];
    if (code < first) high = index;
    else if (code > last) low = index + 1;
    else return kind;
  }
  return 0;
}

function sysNameEnd(source) {
  // Join controls are considered only to prove malformed syntax, never to recognize a name.
  if (!source.startsWith("sys.")) return null;
  let pos = 4;
  while (true) {
    let hasCharacter = false, attached = false;
    while (pos < source.length) {
      const code = source.codePointAt(pos);
      if (!SYS_JOIN_CONTROLS.includes(source[pos])) {
        const kind = sysNameKind(code);
        if (source[pos] === "_") attached = false;
        else if (kind === 1) attached = true;
        else if (kind !== 2 || !attached) break;
        hasCharacter = true;
      }
      pos += code > 0xffff ? 2 : 1;
    }
    if (!hasCharacter) return null;
    if (source[pos] !== ".") return pos;
    pos++;
  }
}

function sysArgumentEnd(source, opening) {
  // Locate the real outer ')' without interpreting arguments as values.
  const stack = [")"], closings = {"(": ")", "[": "]", "{": "}"};
  let pos = opening + 1, unquotedSeparator = false;
  while (pos < source.length) {
    const char = source[pos];
    if (char === "'" || char === '"') {
      try { [, pos] = expressionString(source, pos); }
      catch (error) {
        if (error.code !== "AISOP_E_EXPR_SYNTAX") throw error;
        return [null, true, unquotedSeparator];
      }
      continue;
    }
    if (own(closings, char)) stack.push(closings[char]);
    else if (")]}".includes(char)) {
      if (char !== stack.pop()) return [null, false, unquotedSeparator];
      if (!stack.length) return [pos, false, unquotedSeparator];
    } else if ("\u2028\u2029".includes(char)) unquotedSeparator = true;
    pos++;
  }
  return [null, false, unquotedSeparator];
}

const SYS_ARG_NUMBER = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?(?![\s\S])/;

function sysArgumentSlotValid(tokens, slotName, seenNames) {
  if (tokens.length === 3 && tokens[0] === "name" && tokens[1] === "=" &&
      (tokens[2] === "name" || tokens[2] === "value")) {
    if (seenNames.has(slotName)) return false;
    seenNames.add(slotName);
    return true;
  }
  // Leave forms outside the admitted argument subset to the caller's contract.
  if (tokens.includes("other")) return true;
  let pos = 0, count = 0;
  while (pos < tokens.length) {
    if (tokens[pos] === "=") return true;
    if (tokens[pos] === "name" && tokens[pos + 1] === "=") {
      pos += 2;
      if (pos === tokens.length) return false;
      if (tokens[pos] === "=") return true;
    }
    pos++;
    count++;
  }
  return count <= 1;
}

function sysArgumentSlotsValid(source, opening, closing, timeoutSlots = null) {
  // The earlier scan already proved balanced delimiters and valid strings.
  const tokens = [], wordPattern = /[A-Za-z0-9_.+-]+/y;
  const seenNames = new Set();
  let slotName = null, timeoutWord = null;

  function finishSlot() {
    if (!sysArgumentSlotValid(tokens, slotName, seenNames)) return false;
    if (timeoutSlots && slotName === "timeout" && tokens[0] === "name" && tokens[1] === "=") {
      const complete = tokens.length === 3 && (tokens[2] === "name" || tokens[2] === "value");
      // An empty marker is a known string/container literal. Null marks an opaque slot.
      timeoutSlots.push(complete ? (timeoutWord ?? "") : null);
    }
    return true;
  }

  let depth = 0, pos = opening + 1;
  while (pos < closing) {
    const char = source[pos];
    if (char === "'" || char === '"') {
      [, pos] = expressionString(source, pos);
      if (depth === 0) tokens.push("value");
      continue;
    }
    if ("([{".includes(char)) {
      if (depth === 0) tokens.push(char === "(" ? "other" : "value");
      depth++;
    } else if (")]}".includes(char)) {
      depth--;
    } else if (depth === 0 && !" \t\r\n".includes(char)) {
      if (char === ",") {
        if (!tokens.length || !finishSlot()) return false;
        tokens.length = 0;
        slotName = null;
        timeoutWord = null;
      } else if (char === "=") {
        tokens.push("=");
      } else {
        wordPattern.lastIndex = pos;
        const word = wordPattern.exec(source);
        if (word) {
          const atom = word[0];
          if (timeoutSlots && slotName === "timeout" && tokens.length === 2 && tokens[1] === "=")
            timeoutWord = atom;
          if (IDENTIFIER.test(atom)) {
            if (!tokens.length) slotName = atom;
            tokens.push("name");
          } else if (SYS_ARG_NUMBER.test(atom)) tokens.push("value");
          else tokens.push("other");
          pos = wordPattern.lastIndex;
          continue;
        }
        tokens.push("other");
      }
    }
    pos++;
  }
  return finishSlot();
}

function confirmTimeoutValueError(slots) {
  if (slots.length !== 1 || slots[0] === null) return null;
  const word = slots[0];
  if (["", "true", "false", "null"].includes(word)) return "Expected a numeric sys.io.confirm timeout";
  if (SYS_ARG_NUMBER.test(word)) {
    const number = Number(word);
    if (!(number > 0 && number <= MAX_NUMBER))
      return "Expected a finite sys.io.confirm timeout in seconds with 0 < timeout <= 9007199254740991";
  }
  return null;
}

function sysCallErrors(step, strict, timeoutSlots = null) {
  const trimmed = trimWhitespace(step), source = trimWhitespace(trimmed, WS + BAD_WS);
  const nameEnd = sysNameEnd(source);
  if (nameEnd === null) return [false, false];
  let opening = nameEnd;
  const gapChars = WS + BAD_WS;
  while (opening < source.length && (gapChars + SYS_JOIN_CONTROLS).includes(source[opening])) opening++;
  const name = source.slice(0, nameEnd);
  const registered = VALID_SYS_CALLS.has(name);
  if (source[opening] !== "(") return [false, registered];
  const malformedName = opening !== nameEnd || [...SYS_JOIN_CONTROLS].some(char => name.includes(char));
  const leadingBad = !trimmed.startsWith("sys."), badSyntax = source !== trimmed || malformedName;
  if (leadingBad || malformedName) return [false, badSyntax];
  if (!registered) return [true, badSyntax];

  const [closing, , unquotedSeparator] = sysArgumentEnd(source, opening);
  if (closing === null) return [false, true];
  if (strict) {
    const slots = name === "sys.io.confirm" ? timeoutSlots : null;
    if (unquotedSeparator || !sysArgumentSlotsValid(source, opening, closing, slots)) return [false, true];
  }
  if (closing === source.length - 2 && source[closing + 1] === ")") return [false, true];
  let arrow = closing + 1;
  if (arrow === source.length) return [false, badSyntax];
  while (arrow < source.length && gapChars.includes(source[arrow])) arrow++;
  if (!source.startsWith("->", arrow)) return [false, true];
  let receiver = arrow + 2;
  while (receiver < source.length && gapChars.includes(source[receiver])) receiver++;
  const gaps = source.slice(closing + 1, arrow) + source.slice(arrow + 2, receiver);
  const nameAfterArrow = source.slice(receiver);
  const missingReceiver = !nameAfterArrow || [...nameAfterArrow].some(char => WS.includes(char));
  const badReceiver = strict && (!IDENTIFIER.test(nameAfterArrow) || ["null", "true", "false"].includes(nameAfterArrow));
  return [false, badSyntax || /[^ \t]/.test(gaps) || missingReceiver || badReceiver];
}


/**
 * Classify a step text into one of three modes (§5.3).
 * @param {string} stepText
 * @returns {'sys_call'|'sub_task'|'natural_language'}
 */
function classifyStep(stepText) {
  const stripped = trimWhitespace(stepText);
  if (stripped.startsWith("sys.")) return "sys_call";
  if (stripped.startsWith("RUN aisop.")) return "sub_task";
  return "natural_language";
}

/**
 * Parse a sys.* call from step text (§6.10).
 * @param {string} stepText
 * @returns {{name: string, args: string, store: string|null, valid: boolean}|null}
 */
function parseSysCall(stepText) {
  const source = trimWhitespace(stepText);
  let m = source.match(SYS_CALL_RE);
  const lineSeparatorFallback = !m && /[\u2028\u2029]/.test(source);
  if (lineSeparatorFallback) m = source.match(SYS_CALL_QUOTED_LINE_SEPARATOR_RE);
  if (!m) return null;
  const name = m[1];
  const [closing, invalidString, unquotedSeparator] = sysArgumentEnd(source, name.length);
  if (invalidString) return null;
  if (lineSeparatorFallback && (closing !== name.length + 1 + m[2].length || unquotedSeparator)) return null;
  return {
    name,
    args: trimWhitespace(m[2] || ""),
    store: m[3] || null,
    valid: VALID_SYS_CALLS.has(name),
  };
}

/**
 * Split expression on delimiter, but only outside quoted strings.
 * Returns array of parts if delimiter found outside quotes, else null.
 * @param {string} expr
 * @param {string} delimiter
 * @returns {string[]|null}
 */
function splitOutsideQuotes(expr, delimiter) {
  const parts = [];
  let current = [];
  let inQuote = null; // null, "'", or '"'
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if ((ch === "'" || ch === '"') && inQuote === null) {
      inQuote = ch;
    } else if (ch === inQuote) {
      inQuote = null;
    }
    if (inQuote === null && expr.slice(i, i + delimiter.length) === delimiter) {
      parts.push(current.join(""));
      current = [];
      i += delimiter.length;
      continue;
    }
    current.push(ch);
    i++;
  }
  parts.push(current.join(""));
  return parts.length > 1 ? parts : null;
}

/**
 * Find first occurrence of operator outside quoted strings. Returns -1 if not found.
 * @param {string} expr
 * @param {string} op
 * @returns {number}
 */
function findOperatorOutsideQuotes(expr, op) {
  let inQuote = null;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if ((ch === "'" || ch === '"') && inQuote === null) {
      inQuote = ch;
    } else if (ch === inQuote) {
      inQuote = null;
    }
    if (inQuote === null && expr.slice(i, i + op.length) === op) {
      return i;
    }
  }
  return -1;
}

/**
 * Evaluate a deterministic expression (§6.11).
 * Supports: ==, !=, >, <, >=, <=, &&, ||, !, null checks, member access.
 * Does NOT go through LLM. Respects quoted string boundaries.
 * @param {string} expr
 * @param {object} context
 * @returns {*}
 */
function expressionString(source, start) {
  const quote = source[start], encoded = ['"'];
  let pos = start + 1;
  while (pos < source.length) {
    const c = source[pos];
    if (c === quote) {
      encoded.push('"');
      let value;
      try { value = JSON.parse(encoded.join("")); }
      catch { reject("AISOP_E_EXPR_SYNTAX"); }
      return [unicodeScalar(value, "AISOP_E_EXPR_SYNTAX"), pos + 1];
    }
    if (c.charCodeAt(0) < 32) reject("AISOP_E_EXPR_SYNTAX");
    if (c === "\\") {
      if (pos + 1 >= source.length) reject("AISOP_E_EXPR_SYNTAX");
      const escape = source[pos + 1];
      if (escape === "'" && quote === "'") { encoded.push("'"); pos += 2; continue; }
      if (escape === "u") {
        const digits = source.slice(pos + 2, pos + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(digits)) reject("AISOP_E_EXPR_SYNTAX");
        encoded.push(source.slice(pos, pos + 6)); pos += 6; continue;
      }
      if (!'"\\/bfnrt'.includes(escape)) reject("AISOP_E_EXPR_SYNTAX");
      encoded.push(source.slice(pos, pos + 2)); pos += 2; continue;
    }
    encoded.push(c === '"' ? '\\"' : c); pos++;
  }
  reject("AISOP_E_EXPR_SYNTAX");
}
function dataObject(value) {
  if (!record(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function expressionValue(value) {
  if (value === null) return ["null", null];
  if (typeof value === "boolean") return ["boolean", value];
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_NUMBER) reject("AISOP_E_EXPR_RANGE");
    return ["number", value];
  }
  if (typeof value === "string") return ["string", unicodeScalar(value, "AISOP_E_EXPR_TYPE")];
  if (Array.isArray(value)) return ["array", value];
  if (dataObject(value)) return ["object", value];
  reject("AISOP_E_EXPR_TYPE");
}
function expressionTree(source) {
  const nodes = [], values = [], operators = [];
  const precedence = {"||": 1, "&&": 2, "==": 3, "!=": 3, "<": 3, ">": 3, "<=": 3, ">=": 3};
  function reduce() {
    if (values.length < 2 || !operators.length) throw new Error("Expression parser invariant");
    const right = values.pop(), left = values.pop();
    nodes.push([operators.pop(), left, right]); values.push(nodes.length - 1);
  }
  let pos = 0, operand = true, compared = false;
  while (pos < source.length) {
    if (WS.includes(source[pos])) { pos++; continue; }
    if (operand) {
      let bangs = 0;
      while (pos < source.length && (source[pos] === "!" || WS.includes(source[pos]))) {
        if (source[pos] === "!") bangs++;
        pos++;
      }
      if (pos === source.length) reject("AISOP_E_EXPR_SYNTAX");
      const c = source[pos];
      let node;
      if (["'", '"'].includes(c)) {
        const parsed = expressionString(source, pos); node = ["literal", parsed[0]]; pos = parsed[1];
      } else if ("-0123456789".includes(c)) {
        const m = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(source.slice(pos));
        if (!m) reject("AISOP_E_EXPR_SYNTAX");
        const value = Number(m[0]);
        if (!Number.isFinite(value) || Math.abs(value) > MAX_NUMBER) reject("AISOP_E_EXPR_RANGE");
        node = ["literal", value]; pos += m[0].length;
      } else {
        const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(pos));
        if (!m) reject("AISOP_E_EXPR_SYNTAX");
        const name = m[0]; pos += name.length;
        if (["null", "true", "false"].includes(name)) node = ["literal", {null: null, true: true, false: false}[name]];
        else {
          const parts = [name];
          while (source[pos] === ".") {
            const part = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(pos + 1));
            if (!part) reject("AISOP_E_EXPR_SYNTAX");
            parts.push(part[0]); pos += part[0].length + 1;
          }
          node = ["path", parts];
        }
      }
      nodes.push(node); let index = nodes.length - 1;
      for (let i = 0; i < bangs; i++) { nodes.push(["!", index]); index = nodes.length - 1; }
      values.push(index); operand = false;
    } else {
      const m = /^(?:!=|==|>=|<=|&&|\|\||[<>])/.exec(source.slice(pos));
      if (!m) reject("AISOP_E_EXPR_SYNTAX");
      const op = m[0];
      if (precedence[op] === 3) { if (compared) reject("AISOP_E_EXPR_SYNTAX"); compared = true; }
      else compared = false;
      while (operators.length && precedence[operators.at(-1)] >= precedence[op]) reduce();
      operators.push(op); pos += op.length; operand = true;
    }
  }
  if (operand) reject("AISOP_E_EXPR_SYNTAX");
  while (operators.length) reduce();
  if (values.length !== 1) throw new Error("Expression parser invariant");
  return [nodes, values[0]];
}
function evalExpression(expr, context = null) {
  if (typeof expr !== "string") reject("AISOP_E_EXPR_TYPE");
  if (context === null) context = {};
  if (!dataObject(context)) reject("AISOP_E_EXPR_TYPE");
  const [nodes, root] = expressionTree(expr), results = new Map(), pending = [[root, 0]];
  while (pending.length) {
    const [index, phase] = pending.pop(), node = nodes[index], op = node[0];
    if (op === "literal") results.set(index, expressionValue(node[1]));
    else if (op === "path") {
      let value = context;
      for (const name of node[1]) {
        if (!dataObject(value)) reject("AISOP_E_EXPR_TYPE");
        const member = Object.getOwnPropertyDescriptor(value, name);
        if (!member) reject("AISOP_E_EXPR_UNDEFINED");
        if (!own(member, "value")) reject("AISOP_E_EXPR_TYPE");
        value = member.value;
      }
      results.set(index, expressionValue(value));
    } else if (phase === 0) pending.push([index, 1], [node[1], 0]);
    else if (phase === 1) {
      const [kind, left] = results.get(node[1]);
      if (op === "!") {
        if (kind !== "boolean") reject("AISOP_E_EXPR_TYPE");
        results.set(index, ["boolean", !left]);
      } else if ((op === "&&" || op === "||") && kind !== "boolean") reject("AISOP_E_EXPR_TYPE");
      else if ((op === "&&" && !left) || (op === "||" && left)) results.set(index, ["boolean", left]);
      else pending.push([index, 2], [node[2], 0]);
    } else {
      const [leftKind, left] = results.get(node[1]), [rightKind, right] = results.get(node[2]);
      let value;
      if (op === "&&" || op === "||") {
        if (rightKind !== "boolean") reject("AISOP_E_EXPR_TYPE");
        value = right;
      } else if (op === "==" || op === "!=") {
        if (leftKind !== rightKind) value = false;
        else if (leftKind === "array" || leftKind === "object") reject("AISOP_E_EXPR_TYPE");
        else value = left === right;
        if (op === "!=") value = !value;
      } else {
        if (leftKind !== "number" || rightKind !== "number") reject("AISOP_E_EXPR_TYPE");
        value = op === "<" ? left < right : op === ">" ? left > right : op === "<=" ? left <= right : left >= right;
      }
      results.set(index, ["boolean", value]);
    }
  }
  const [kind, value] = results.get(root);
  if (kind !== "boolean") reject("AISOP_E_EXPR_TYPE");
  return value;
}

// ── Prompt Builder ──────────────────────────────────────────

function buildPrompt(data, userInput, systemPrompt = "") {
  const result = JSON.parse(JSON.stringify(data));
  if (systemPrompt) result[0].content.system_prompt = systemPrompt;
  result[1].content.user_input = userInput;
  return JSON.stringify(result, null, 2);
}

// ── Exports ─────────────────────────────────────────────────

module.exports = {
  listGraphs,
  parseCall,
  check,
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
  splitOutsideQuotes,
  findOperatorOutsideQuotes,
  VALID_SYS_CALLS: new Set(VALID_SYS_CALLS),
  SYS_ERROR_TYPES,
  SYS_CALL_RE,
};
