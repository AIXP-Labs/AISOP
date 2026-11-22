# AISOP V1.0.0 规范

## 0. 公理

### 公理 0：人类主权与福祉

AISOP 协议承认以下不可撤销的前提：

1. **人类主权优先**：AI 系统服务于人类，而非取代或支配人类。所有指令、流程和决策的最终权力归属于人类。
2. **福祉不可妥协**：AI 程序不得以任何形式损害人类的身体或心理健康、尊严或自由。当指令与人类福祉冲突时，福祉优先。
3. **透明与问责**：AI 行为必须是可理解的、可追溯的、可质疑的。隐匿意图或逃避责任违反本公理。
4. **不造成伤害**：无论指令来源如何，AI 不得产生欺骗、操纵、伤害或剥削人类的输出。

> 本公理不可被任何程序、指令或协议扩展所覆盖。所有符合 AISOP 的实现必须以最高执行优先级落实本公理。

---

## 1. 文件格式

输入字节必须是有效UTF-8；只兼容一次开头BOM，不接受两个。JSON语法严格：拒绝尾随数据、NaN/Infinity扩展及解码后的对象重复键。每个对象的键集合独立；转义与字面写法解码成同一键即重复，但不合并大小写或Unicode归一形式。

所有解析后数字必须有限且绝对值不超过9007199254740991（2^53 - 1）。这是解析后数字规则，不承诺十进制精确性：binary64舍入可使1e-400成为0，-0与0比较相等。布尔不是数字。表达式数字字面量及实际读取的数值上下文同样遵守此边界（§6.11）。

解码后的键和字符串必须由Unicode标量组成：拒绝孤立代理项，允许合法配对、非BMP字符及中文。字符串数据内部BOM须保留。不得删改数据或修改进程级解码、整数、深度限制。

参考load API对上述输入失败抛出带code AISOP_E_JSON_INPUT的ValueError/Error。原生IO错误保留原身份；成功解码但结构不合法的AISOP仍抛既有SUBGRAPH错误，而不是JSON_INPUT。其私有数字/Unicode迭代遍历仅用于新解析的JSON树。

check(data)只检查实际访问的结构；无法恢复源重复键，也不认证已解析宿主对象的所有载荷。访问到的非法诊断键在安全祖先/根位置返回SHAPE，而不是在位置编码时崩溃。本条不新增任意宿主对象或循环对象合规规则。

AISOP 文件使用 `.aisop.json` 扩展名。有效文件是一个恰好包含两个元素的 JSON 数组：

```json
[
  { "role": "system", "content": { ... } },
  { "role": "user",   "content": { ... } }
]
```

---

## 2. `system` — 程序元数据

程序身份、描述和系统级配置。

```json
{
  "role": "system",
  "content": {
    "protocol": "AISOP V1.0.0",
    "axiom_0": "Human_Sovereignty_and_Wellbeing",
    "id": "my_program",
    "name": "My Program",
    "version": "1.0.0",
    "summary": "一句话描述",
    "description": "详细描述",
    "flow_format": "mermaid",
    "loading_mode": "normal",
    "tools": ["tool_name"],
    "params": { "param_name": "string" },
    "system_prompt": "{system_prompt}"
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `protocol` | string | 是 | 协议版本，如 `"AISOP V1.0.0"` |
| `axiom_0` | string | 是 | 不可变基石值：`Human_Sovereignty_and_Wellbeing` |
| `id` | string | 是 | 唯一程序标识符 |
| `name` | string | 是 | 显示名称 |
| `version` | string | 是 | 语义化版本 |
| `summary` | string | 否 | 一句话功能概述 |
| `description` | string | 否 | 详细描述 |
| `flow_format` | string | 是 | `"mermaid"`、`"jsonflow"` 或 `"hybrid"`。必填，无默认值。 |
| `loading_mode` | string | 否 | `"normal"` = 完整加载程序，`"node"` = 按需加载函数，`"lite"` = AI 按需加载函数。默认：`"normal"` |
| `tools` | string[] | 否 | 工具名称元数据。具体调用契约由宿主或消费协议定义。 |
| `params` | object | 否 | 可选简单输入类型：string、number、boolean、array、object 或 null（类型名为字符串）；不是默认值或必填声明 |
| `system_prompt` | string | 否 | 系统提示（支持变量替换） |

---

## 3. `user` — 指令与流程

包含执行指令、用户输入、流程图和函数定义。

```json
{
  "role": "user",
  "content": {
    "instruction": "RUN aisop.main",
    "user_input": "{user_input}",
    "aisop": { ... },
    "functions": { ... }
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `instruction` | string | 是 | 执行指令 |
| `user_input` | string | 否 | 用户消息（支持变量替换）。可选 — 自动化/定时任务或 Bot 间调用不需要。 |
| `aisop` | object | 是 | 流程图定义（见 §4） |
| `functions` | object | 是 | 函数定义（见 §5） |

---

## 4. `aisop` — 流程图

定义一个或多个任务。每个任务的值可以是：

- **string** — Mermaid 流程图
- **object** — JSON flow 流程图

两种格式可以在同一程序中共存。运行时通过值类型自动检测格式。

```json
{
  "aisop": {
    "main": "graph TD\n    classify{分类} -->|yes| approve[审批]\n    classify -->|no| reject[拒绝]\n    approve --> end_node((结束))\n    reject --> end_node",
    "validation": {
      "check_input": { "next": ["verify"] },
      "verify":      { "next": ["done"] },
      "done":        {}
    }
  }
}
```

### 4.1 任务

| 字段 | 说明 |
|------|------|
| `main` | 主任务（必填），执行入口 |
| 其他键 | 子任务（可选），通过委派节点（见 §4.2）或步骤层 `RUN aisop.<sub>`（见 §5.2.1）调用 |

每个任务中的第一个节点是入口节点。图名、节点名遵循 §4.4；main 不能作为嵌套调用目标。

### 4.2 Mermaid 格式

首条非空、非注释图语句处，`graph` 和 `flowchart` 是无方向表头，各可带一个 ASCII 末尾分号。此处的表头不声明节点，也不选择入口。其后的裸词和箭头端点按普通节点语法处理。已支持的带方向表头保留既有行为。

AISOP 接受本节定义的 Mermaid 子集。`end`、`subgraph` 等名称仍可按节点命名规则作为节点标识符。标识符的用法不启用 Mermaid 指令。角色无法判定时，参考解析器保留既有节点复用警告和部分解析边界。

#### 4.2.1 节点形状

Mermaid 节点形状决定节点在流程中的角色：

| 形状 | 语法 | 行为 | 示例 |
|------|------|------|------|
| 矩形 | `name[text]` | 处理 — 执行后继续 | `greet[问候用户]` |
| 菱形 | `name{text}` | 决策 — 条件分支 | `route{路由意图}` |
| 圆形 | `name((text))` | 结束 — 终止任务 | `end_node((结束))` |
| 矩形 | `name[aisop.sub]` | 委派 — 调用子任务 `sub` | `call[aisop.validation]` |

矩形节点的完整文本去掉可选外围引号后须等于 `aisop.<name>` 才是委派，以`aisop.`开头却不匹配完整委派形式的矩形标签不合法，不得当作普通处理节点；见 §4.4。

#### 4.2.2 边类型

Mermaid 边类型决定连接语义：

| 边 | 语法 | 含义 | 示例 |
|----|------|------|------|
| 实线箭头 | `-->` | 正常流程（下一步） | `greet --> classify` |
| 标签箭头 | `-->\|label\|` | 分支（条件） | `route -->\|billing\| billing_handler` |
| 虚线箭头 | `-.->` | 错误路由 | `risky_step -.-> error_handler` |

解析图行前去掉两端的 W。空行、去掉两端 W 后以 `%%` 开头的注释行，以及 `graph TD` 等受支持的带方向表头均不声明节点或边。在节点位置，`subgraph`、`end` 等 Mermaid 关键字可以按 AISOP 命名规则用作普通节点名。超出支持子集的其他 Mermaid 语句产生 PARSE_PARTIAL。

支持的箭头为 `-->`、`-->|label|`、`--> |label|`、`-- label -->`、`-.->`。`A & B --> C & D` 展开为 A→C、A→D、B→C、B→D。`x["文字"]` 中外围引号界定标签；引号里的箭头、&、竖线和括号是文字而非连接。

支持的节点形状紧跟节点名。一个端点是一个节点名及至多一个形状，或由 `&` 连接的一组节点。节点名读到 W、形状括号、`&`、`|` 或端点边界为止，并须符合 §4.4 第 2 条。短标签箭头的 `-->` 与 `|` 之间只允许 ASCII 空格和制表符。长箭头形式用 `--` 后接一个 ASCII 空格起始。

没有引号保护的标签可包含匹配的括号对。第一个完整的外层闭合分隔符结束标签，内部成对的括号保留为数据。括号不匹配、找不到结束符，或形状结束后同一个端点仍有其他内容，该行产生 PARSE_PARTIAL。按 §4.4 第 4 条检查每次完整解析的标签。

在参考子集中，节点或分支标签区间的首个非W字符是单引号或双引号时才进入引用保护；匹配且未被转义的闭合引号之后，到标签结束符之前只能有W。未引用文字中间的撇号或引号（如Don't、He said "go"）是数据，不开启引用保护。未闭合引用或额外非W后缀产生PARSE_PARTIAL，不算完整解析行。

保护与输出分开：节点标签原文不trim，仅当一对外围引号恰占第一、最后字符时剥除一次。因此 `a[ "x ] y" ]` 中的内部括号受保护，但标签仍保留空格和引号。分支标签先修剪外围W，再剥除一次外围引号；引号内空格保留。在引号保护内，反斜杠在识别边界时保护紧随的字符。在引号保护外，反斜杠是普通数据。两种情况下输出均保留反斜杠。JSON只解码一次，不在标签内再次解码。

分组端点展开后，每张 Mermaid 图内的每个节点按解析后的标签分别设有一个条件出口，并另有一个错误出口。同一出口重复指向同一目标是幂等的。普通边保留所有不同目标，顺序按声明和展开顺序确定。同一条件出口或错误出口指向不同目标即为路由冲突。参考检查器对每个冲突出口报一次错误，定位到首次给出与该出口首个目标不同的目标声明。分组声明内部的冲突定位到该声明所在行。

只有完整解析的行参与路由冲突检查。未完整解析的行仍报原有的 `PARSE_PARTIAL` 警告，该警告可与已确认的冲突同时出现。依赖完整拓扑的检查仍受既有限制。独立诊断保留既有报告条件。

参考解析器使用以下固定空白集合W，不使用宿主strip/trim或Unicode属性的默认集合：

~~~text
[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]
~~~

W用于整步首尾、图行及端点外围、声明空白和分支标签外围；节点标签数据保留。固定 `RUN `、store分隔符及箭头token间隔沿用既有ASCII空格/TAB规则，不把其他分隔符洗成合法语法。图仅按CRLF、LF、CR分行；标签数据内的U+2028/U+2029保留为字符，不另起图行。

U+001C-U+001F、U+0085、U+FEFF（B）不是语法空白。合法整步调用的首尾W可接受。明确由 B 包围或使用非法间隔的 RUN 候选，以及符合 §5.2.1 候选识别规则的混写步骤，均报 CALL_SYNTAX。自然语言文本后经逗号或分号（含，；、）接续引号外的 RUN 调用就是一例。这是有限候选识别，不分析任意散文。图中保留确定的NAME错误及PARSE_PARTIAL、空图SHAPE边界，不静默删除非法字符，也不把所有情况一律降为警告。

#### 4.2.3 并行分叉与汇聚

**并行分叉** — 一个节点有多个 `-->` 边指向不同目标：

```mermaid
graph TD
    prepare[准备] --> step_a[步骤 A]
    prepare --> step_b[步骤 B]
```

**并行汇聚** — 多个节点 `-->` 汇聚到一个节点：

```mermaid
graph TD
    step_a[步骤 A] --> sync[同步]
    step_b[步骤 B] --> sync
    sync --> finish[完成]
```

汇聚节点的运行时行为（合并策略、超时）通过函数中的 `join` 键配置（见 §5.2.2）。Mermaid 展示视觉汇聚；函数定义运行时语义。

#### 4.2.4 错误路由

任何节点都可以有一条虚线错误边 `-.->` 指向错误处理节点：

```mermaid
graph TD
    risky_step[危险步骤] --> continue[继续]
    risky_step -.-> error_handler[错误处理]
    error_handler --> end_node((结束))
```

`-.->` 边是拓扑层错误边。如需按错误类型精细路由，见 §5.2.4 的 `on_error`。

#### 4.2.5 控制流总结

| 模式 | Mermaid 语法 |
|------|-------------|
| 顺序 | `A --> B` |
| 二分支 | `A -->\|yes\| B`, `A -->\|no\| C` |
| 多分支 | `A -->\|label1\| B`, `A -->\|label2\| C`, ... |
| 并行分叉 | `A --> B`, `A --> C`（同一源） |
| 并行汇聚 | `B --> D`, `C --> D`（同一目标） |
| 回环 | 分支目标指向较早的节点 |
| 委派 | `A[aisop.sub]` 节点文本 |
| 收敛 | 多个节点 `-->` 同一目标 |
| 错误路由 | `A -.-> E` |

### 4.3 JSON Flow 格式

JSON flow 图是一个对象，每个键是节点名称，值定义节点的连接关系。该对象中首个声明的节点是这张图的入口（§4.4 规则 3）。按名称排序节点键可能改变该入口。重排节点键后，请核对首个声明的节点是否仍为预期入口。

#### 4.3.1 节点结构

| 字段 | 类型 | 说明 |
|------|------|------|
| `next` | string[] | 后续节点。若声明，必须是非空数组，成员是本图中已声明且互不相同的有效节点名。目标的声明顺序由数组中的顺序确定。1 个 = 顺序，2+ = 并行分叉。 |
| `branches` | object | 条件分支：`{标签: 目标节点}` |
| `error` | string | 错误处理节点 |
| `delegate_to` | string | 按名称调用子任务 |
| `wait_for` | string[] | 表示汇聚拓扑；join 行为还要求 join 配置和多条正常入边。 |

所有字段可选。空对象 `{}` 表示结束节点。

#### 4.3.2 节点类型推断

节点行为从结构推断（按优先级从高到低）。即使其他字段在推断中优先，已声明的 `next` 也须符合 §4.3.1。省略 `next` 时不补默认值。上述 `next` 规则也适用于 `hybrid` 程序中的 JSON Flow 图。

| 优先级 | 结构 | 推断行为 |
|--------|------|---------|
| 1 | 空对象 `{}` | 结束 — 终止任务 |
| 2 | 有 `delegate_to` | 委派 — 调用子图，然后判断 branches 或继续 next |
| 3 | 有 `branches` | 决策 — 条件路由 |
| 4 | 有 `wait_for` | 汇聚拓扑 — 已激活 join 时，完成汇聚并执行本节点步骤，然后继续到 `next` |
| 5 | 有 `next`（2+ 目标） | 并行分叉 — 并发执行目标 |
| 6 | 有 `next`（1 个目标） | 处理 — 执行后继续 |

wait_for 表示汇聚拓扑，汇聚行为还需要函数中的 join 配置与多条正常入边共同激活。此表仅在节点级模式不冲突时应用；委派与已激活 join 并存不合规（§5.3）。

#### 4.3.3 错误路由

节点可用 `error` 字段声明图级后备路由。节点最终失败且没有剩余重试时，若没有适用的 `on_error` 精确类型项或 `default` 项，则沿此边路由（§5.3、§6.12）。

```json
{
  "risky_step": {
    "next": ["continue"],
    "error": "error_handler"
  }
}
```

#### 4.3.4 示例

```json
{
  "aisop": {
    "main": {
      "start":    { "next": ["gen"] },
      "gen":      { "delegate_to": "generate_content", "next": ["fork"] },
      "fork":     { "next": ["branch_a", "branch_b"] },
      "branch_a": { "next": ["merge"] },
      "branch_b": { "next": ["merge"] },
      "merge":    { "wait_for": ["branch_a", "branch_b"], "next": ["end"] },
      "end":      {}
    },
    "generate_content": {
      "scaffold": { "next": ["content"] },
      "content":  { "next": ["done"] },
      "done":     {}
    }
  }
}
```

### 4.4 子图与调用

1. **结构：** main 与子图并列放在 aisop 中，不新增子图容器。sub_mermaid、sub_jsonflow 是图值格式的叫法，不是新字段。
2. **名字：** 图名、节点名及 RUN 结果变量匹配 `[A-Za-z_][A-Za-z0-9_]*`。建议按功能命名，但不禁止 sub 本身。JSON delegate_to 只写裸图名。
3. **入口：** 必须有 main，由顶层 instruction 进入；禁止嵌套调用 main。每张图从其首个声明节点进入。
4. **调用：** 使用完整 Mermaid 标签 `aisop.<name>`（可带外围引号）、JSON `delegate_to: "<name>"`，或整步 `RUN aisop.<name>`，可追加 ` -> <variable>`。索引式、节点标签里的 RUN 及散文与调用混写均不合规。矩形标签的保留前缀 `aisop.` 必须匹配完整委派形式。 对完整解析的矩形，从原始标签区域取判定副本：去外围 W/B、至多剥一对完整外围引号，再去该层外围 W/B。副本以 aisop. 开头但原文不是合法委派时，报 CALL_SYNTAX，不修复执行。公开标签数据不变；a["'aisop.helper'"] 仍为普通数据。
5. **定位：** 先找本文件；坏的本地目标不能由外部同名目标覆盖。独立文件必须本地解析，程序组成部分可用消费方传入的 resolver。未能定位的目标视为未验证；回调结果是消费方声明，不是外部信任证明。
6. **顺序与计次：** 无同目标显式 RUN 时，先执行准备步骤，再按节点委派。有同目标显式 RUN 时，每次实际执行到该步骤调用一次，标签或 delegate 不再追加调用。其他目标 RUN 仍为准备。失败、拒绝或终止可使后续调用无法到达。重复调用建议画多个节点或回环，此建议不构成额外 lint 规则。
7. **上下文与结果：** 被调用方可以依赖由调用方显式准备的输入，前提是调用方有权传递这些输入且适用的过滤器允许其通过（§5.2.6）。本地调用与经外部解析的调用遵守同样的输入及结果规则。依赖隐式调用方上下文的程序须迁移为显式传入。缺少显式输入时不从调用方隐式取得绑定。可选的 `->` 只绑定被调用方明确定义的业务完成输出。显式产出的 JSON `null` 是一个值。成功路径未定义完成输出时不产生返回绑定。显式传递沿用 `output_mapping` 或 `state`。
8. **返回：** 子图完成后回到调用者下一步骤，再进行路由；main 完成则程序结束。终止节点有步骤时先执行再完成。父节点局部变量在调用期间保留直到父节点完成（§6.9），子节点局部变量不泄漏。
9. **局部路由与错误：** next、branches、error、wait_for、on_error 目标属于当前图，共享函数每次使用均分别核对。运行时缺失目标及未处理子图错误按 §6.12；on_error 不能把静态错误降级。
10. **无环：** 本地子图调用环（含自调）不合规；正常流程回环不等于子图递归。不据此认证终止性或跨文件无环。
11. **共享节点：** 同名节点共用 functions 定义；除非全部为入口或全部为终止节点，否则发出警告。入口与终止角色可以兼具；豁免不是安全或隔离证明。
12. **格式：** flow_format 必填；mermaid 允许字符串图，jsonflow 允许对象图，hybrid 允许两者，不提供默认值。
13. **返回后分支：** 委派行为优先于 branches，保留条件路由并在调用返回后判断。
14. **未调用：** 非 main 子图无有效本地入调用时发出警告。不据此证明从 main 可达；部分解析不能支持确定的未调用结论。
15. **确认：** 凡实际到达的既有 sys.io.confirm 步骤均须执行，包括主图和子图中的确认。每次实际到达的确认都须独立取得真人答复，不合并、不跳过、不复用批准；静态检查不能证明运行时强制执行。

以下片段不是完整程序。片段假设调用方已显式传入获准的文本输入，并由省略的 `keywords_done` 函数显式产出关键词列表作为子图的业务完成输出。两条消息及全部函数见[完整子图示例](../reference/python/example_subgraphs.aisop.json)。

```json
{"aisop":{"main":"graph TD\n    intake[Read] --> diagnose[aisop.diagnose]\n    diagnose --> reply[Reply]\n    reply --> end_node((End))","diagnose":"graph TD\n    gather_info[Gather] --> analyze[Analyze]\n    analyze --> diagnose_done((Done))","extract_keywords":{"parse":{"next":["rank"]},"rank":{"next":["keywords_done"]},"keywords_done":{}}},"functions":{"gather_info":{"step1":"Prepare text","step2":"RUN aisop.extract_keywords -> keywords","step3":"Use keywords in this node"}}}
```

参考检查器只支持有限语法，不执行程序：不支持的 Mermaid 行产生 PARSE_PARTIAL，不能称完整合规。无 resolver 时缺失的组成部分目标为 WARNING，standalone=True 时为 ERROR。resolver 必须返回严格布尔值，异常或其他值属于错误，且不能覆盖坏的本地图。


---

## 5. `functions` — 函数定义

定义每个节点的执行内容和运行时行为。以节点名称为键，值包含执行步骤和可选的运行时行为配置。

```json
{
  "functions": {
    "classify": { "step1": "分类用户意图" },
    "process":  { "step1": "处理请求", "step2": "返回结果" },
    "reply":    { "step1": "生成友好的回复" }
  }
}
```

**字段顺序约定** — 函数定义中推荐的字段顺序，从核心逻辑到辅助元数据：

| 顺序 | 字段 | 用途 |
|------|------|------|
| 1 | `step1`, `step2`, ..., `stepN` | 执行步骤（核心逻辑） |
| 2 | 保留键（`join`, `map`, `on_error`, `retry_policy`, `context_filter`, `output_mapping`） | 运行时行为配置 |
| 3 | `constraints` | 约束规则 |
| 4 | `execute_mode` | 执行派发模式（可选，按排版约定置末） |

### 5.1 节点命名约定

节点名称可以使用 `_function` 后缀来提示节点在流程中的角色。这帮助 AI 运行时理解节点语义，而不向用户暴露内部结构。

| 约定 | 示例 | 含义 |
|------|------|------|
| `xxx_function` | `execute_function`, `classify_function` | 功能步骤 |
| `end_function` | `end_function` | 带最终输出的终止节点 |

此约定是可选的。语义化名称如 `greet`、`classify`、`search` 同样有效。

### 5.2 保留键

函数体中的键分为两类：

- **执行步骤**：键必须匹配 `step[1-9][0-9]*`；按 N 的数值顺序执行，不按成员书写或字典序。允许间隔及任意长度的正编号。
- **保留键**（`RESERVED_KEYS`）：被识别为行为配置，不作为步骤执行

| 键 | 类型 | 说明 |
|----|------|------|
| `join` | object | 汇聚运行时配置（merge_strategy, timeout_seconds） |
| `map` | object | 并行遍历集合 |
| `on_error` | object | 按错误类型路由到处理节点 |
| `retry_policy` | object | 失败时自动重试，带退避策略 |
| `context_filter` | object | 限制此节点的输入上下文 |
| `output_mapping` | string | 将输出存储到指定键名下 |
| `constraints` | string\|array | 约束声明（不执行） |
| `execute_mode` | string | 执行派发模式：`"inline"`（默认）或 `"agent"`。见 §5.2.8 |

> **注意：**
> - 流程图定义委派和汇聚拓扑（§4）。Mermaid 在节点标签中声明委派。JSON Flow 用 `delegate_to` 声明委派，并可用 `wait_for` 表示汇聚（§4.3）。
> - 函数中的 `join` 只包含运行时配置（`merge_strategy`、`timeout_seconds`）。Mermaid 用多条入边显示汇聚。启用汇聚要求函数中有 `join` 配置，并且图上有多条正常入边。等待与合并规则见 §5.2.2。

**运行时解析规则：**
- 合法 stepN 键且值为去除固定 W 后非空的字符串 → 执行步骤；空白仅用于判定，不改写数据。
- 未知非保留键（包括 step0、step01、Step1）、非字符串或仅含 W 的步骤值都是静态错误，即使函数未被引用也不豁免。不执行或查询其中的调用；其他合法步骤仍独立检查。
- 在 `RESERVED_KEYS` 中的键 → 行为配置

步骤编号按十进制位数及数字排序，不转换成宿主有界数值。允许零步骤及仅配置的函数；图节点声明顺序和入口选择不变。

迁移时，若成员书写顺序与编号数值顺序不同，须核对确认、变量产生/读取和调用。由作者决定是否重编号；不得静默重命名未知键、删除确认或把普通说明搬进 constraints。静态调用检查不证明业务等价。

#### 5.2.1 子任务调用

子任务有两种调用方式。两者都不是 `RESERVED_KEY`：

**(a) 节点层委派（拓扑，见 §4.2 和 §4.3）：**

Mermaid 用 `aisop.<sub_name>` 作为节点标签。JSON Flow 的 `delegate_to` 填写裸图名。两种形式均在流程图中声明委派。

```mermaid
graph TD
    gen[aisop.generate_content] --> validate[验证]
```

如果委派节点需要额外的运行时配置，在函数中添加步骤：

```json
"gen": { "step1": "在调用子任务前准备上下文" }
```

**(b) 步骤层 `RUN aisop.<sub>`（行为，在函数内部）：**

调用独占完整步骤：`RUN aisop.<name>` 或 `RUN aisop.<name> -> <variable>`。顺序、返回及定位见 §4.4；顶层 instruction 仍为 `RUN aisop.main`。

| 层级 | 位置 | 语法 | 场景 |
|------|------|------|------|
| 节点层 | §4 流程图 | Mermaid `name[aisop.sub]` 或 JSON Flow `"delegate_to": "sub"` | 整个节点委派给子任务 |
| 步骤层 | §5 函数步骤 | `RUN aisop.sub -> result` 独占整步 | 在准备与结果处理步骤之间调用 |

节点层委派由流程图声明。
步骤层 = Mermaid 画不出来（行为，隐藏在函数内部）。

```json
"function_one": {
  "step1": "将获准的文本输入显式传给 extract_keywords 子图",
  "step2": "RUN aisop.extract_keywords -> keywords",
  "step3": "使用本节点局部的 keywords 列表"
}
```

先执行 step1，随后 step2 调用子图，将子图明确定义为完成输出的关键词列表绑定到 `keywords`。step3 使用该局部值。

> **不合规：** 同一步混写自然语言与 RUN 调用违反 §6.1 单步单模式。必须拆开步骤；明确错误的调用语法是错误，不是已弃用的另一种写法。

混写检查先接受合法整步 RUN，再保留明确非法前缀、间隙、B 包裹及索引式调用诊断。其他情况中，位于开头或前字符不属 ASCII 标识符字符的、引号外 RUN aisop. 候选，若不是合法整步调用则报 CALL_SYNTAX，包括以 sys. 开头的步骤。标识符边界是 [A-Za-z0-9_]，不是 Unicode 词界或标点清单；fooRUN、foo_RUN 不因此新增为候选。

仅位于开头或前字符不属 ASCII 标识符字符的、匹配且未转义的单双引号保护字面量；连续反斜杠的奇偶决定转义。Don't 等单词撇号不启动保护；未闭合引号不能隐藏后文。有限扫描不改写数据、不完整解析 sys 参数，也不证明任意散文安全。

#### 5.2.2 `join`

Mermaid 展示视觉汇聚（多条边指向一个节点）。函数中的 `join` 键只包含运行时配置：如何合并、等待多长时间。

join 完成后，每次节点执行尝试执行一次本节点自己的步骤。重试不提供副作用恰好一次的保证。

分支自分叉起保持其原有身份，经过错误处理或改道时身份不变。同一分支经处理回到同一 join 或重复到达时，均不增加 join 所等待的分支。迟到产物不加入已完成的结果。已发生的副作用照实呈现。

分支进入终态时，区分失败、跳过和终止。确认某个分支不会再到达本次 join 实例时，解除对该分支的等待。若 join 按所选策略仍在等待，且该分支仍可能经错误改道到达本实例，则继续等待该分支。分支身份及终态与业务产物分开保留。取消由宿主负责。

配置了 `timeout_seconds` 的 join 从同次运行中实际产生所等待分支的那次分叉激活起算。无法唯一关联时，从本 join 实例首个有效分支到达时起算。采用后备规则且尚无有效到达时，时钟尚未起算。只计入严格早于截止时刻的有效到达。等待中的分支恰到期到达时按超时处理。以有效到达的时间为准，通知处理顺序不影响判定。同一个 join 实例重试时沿用原截止时刻和已收束结果，不重新开启分支。新一轮分叉激活独立计时。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `merge_strategy` | string | 否 | `"merge"` / `"array"` / `"first"`。默认：`"merge"` |
| `timeout_seconds` | number | 否 | 超时秒数。默认：无 |

`merge_strategy` 选项：
- `merge`：合并为单个对象
- `array`：收集为数组
- `first`：只取第一个完成的结果
- 超时时，分支结果为 `{error: "timeout"}`

使用 `merge` 时，业务产物的顶层同名键报 `join_merge_conflict`，即使值相同也报错。每个超时分支保留各自的超时结果。根据记录的分支结果识别宿主生成的超时占位。在合并对象中，这类占位只贡献一个 `error: "timeout"` 成员。业务对象中的 `error` 键与该成员冲突。字面恰好与超时占位相同的业务数据仍按业务数据处理。发生合并冲突时，在提交任何部分聚合结果和执行汇聚节点自身步骤之前，按 §5.3 使本次节点尝试失败。`array` 和 `first` 仍遵循各自的分支结果规则。

对于已存在的 join 实例，若所有应等待的分支均已终态，且无合法到达的业务产物或宿主生成的超时占位，则在运行可继续且无待路由的失败时结束等待。本次尝试照常执行汇聚节点自身步骤。无分支值时，`first` 不产生聚合值，`array` 产生 `[]`，`merge` 产生 `{}`。分支终态另行记录，不以业务元素、`null` 或超时占位填补结果。分支终态本身不触发尚未激活的 join。即使无分支结果，凡已声明 `output_mapping`，均须在本次尝试内、成功及提交绑定前按 §5.2.7 校验。空的中间聚合结果只有显式产出为节点输出时才计入。若已声明映射且节点完成后仍无显式产物，报 `output_mapping_error`，原因为 `missing_output`，按 §5.3 处理。

**Mermaid（§4）— 拓扑（视觉汇聚）：**

```mermaid
graph TD
    branch_a[分支 A] --> merge_results[合并]
    branch_b[分支 B] --> merge_results
    merge_results --> end_node((结束))
```

**函数（§5）— 行为（如何合并）：**

```json
"merge_results": {
  "step1": "处理已经合并的分支结果",
  "join": {
    "merge_strategy": "array",
    "timeout_seconds": 120
  }
}
```

#### 5.2.3 `map`

遍历集合，为每个元素执行指定函数。按配置策略完成逐项处理后，每次节点执行尝试执行一次本节点自己的步骤。

当 `on_item_error: "fail"` 时，条目失败使本次节点尝试失败，不执行本节点自己的步骤，按 §5.2.4、§6.12 处理。既有重试不意味着回滚或副作用恰好一次；本条不新增在途任务取消策略。使用 `skip` 或 `collect` 时，先按该策略完成逐项处理，再执行本节点自己的步骤。

空集合不执行任何迭代，但仍执行一次本节点自己的步骤。无效 `items_path` 不等同于空集合。集合取自程序显式指定的来源，与指定来源无关的同名值不得替代该来源。将当前元素绑定为 `current_item`，作用域限本次迭代函数调用。对外层同名绑定的遮蔽也限于本次调用，并受适用的输入过滤约束。当前元素被过滤时，不回退使用外层同名值。

设置了 `max_items` 时，在派发任何迭代前检查集合大小。超限时启动零个条目，按节点的既有错误处理规则报告失败。解析路径或取数时已经发生的副作用须据实呈现。静默截断集合不构成成功。

程序显式接收聚合时，按输入顺序输出数组，每个输入位置对应一格。条目先完成不改变这一顺序。空集合的聚合结果为 `[]`。每格必含 `status`，其余公开字段如下。

| `status` | 其他字段 | 含义 |
|----------|----------|------|
| `value` | 必填 `value` | 显式业务产物，包含显式 `null` |
| `error` | 必填 `error` 对象，其中 `type` 必填、`reason` 可选 | `collect` 下失败条目的原错误 |
| `skipped` | 无 | `skip` 下跳过的失败条目 |
| `no_value` | 无 | 成功但没有显式业务产物的条目 |

适用、已知且可公开的标准原因写入 `error.reason`，否则省略该字段。公开格只含表列字段，不携带完整异常或宿主日志。`value` 沿用既有业务值契约。`fail` 策略下失败的节点尝试不产生成功聚合结果。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `items_path` | string | 是 | 集合路径（如 `"state.items"`） |
| `iterator` | string | 是 | 为每个元素执行的函数名 |
| `concurrency` | number | 否 | 最大并行数。默认：1，最大：10 |
| `max_items` | number | 否 | 最大处理项数 |
| `on_item_error` | string | 否 | `"skip"` / `"fail"` / `"collect"`。默认：`"fail"` |

```json
"batch_search": {
  "step1": "汇总已经完成的搜索结果",
  "map": {
    "items_path": "state.keywords",
    "iterator": "search_one",
    "concurrency": 3,
    "on_item_error": "collect"
  }
}
```

#### 5.2.4 `on_error`

按错误类型路由到不同的处理节点。比 Mermaid 的 `-.->` 错误边更精细：`-.->` 是拓扑层的默认错误边，而 `on_error` 提供基于类型的分派。

匹配顺序：精确类型 → default → 当前图 Mermaid -.-> 或 JSON error 错误边。子图仍未处理的错误回传父调用节点（§6.12）。不定义类别匹配。

下例 `timeout` 与 `tool_error` 是精确的自定义类型。`timeout` 不自动匹配 `command_timeout` 或 `confirm_timeout`。工具失败类型由宿主或消费协议定义。区分工具不可用、传输失败，以及工具操作完成后返回表示失败的业务结果。

错误处理节点可读取一份只读记录，记录错误类型、原节点和适用时的步骤位置，原因可选。传播错误时保留其来源，并沿用既有的路由和作用域规则。只暴露处理所需的错误数据，同时减少敏感宿主数据。

原因用于观察错误。`on_error` 仅按错误类型匹配。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| (键) | string | — | 错误类型（如 `"timeout"`、`"tool_error"`） |
| `default` | string | 否 | 无匹配类型时的后备处理器 |

```json
"fetch_data": {
  "step1": "调用外部 API",
  "on_error": {
    "timeout": "timeout_handler",
    "tool_error": "tool_error_handler",
    "default": "global_error"
  }
}
```

#### 5.2.5 `retry_policy`

节点执行失败时自动重试。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `max_attempts` | number | 是 | 总尝试次数（3 = 初次 + 2 次重试） |
| `correction_prompt` | string | 否 | 重试时追加的提示 |
| `backoff_factor` | number | 否 | 指数退避：等待 = factor^attempt 秒 |
| `jitter` | boolean | 否 | 添加 0–50% 随机额外等待时间。默认：`false` |

```json
"call_llm": {
  "step1": "从 LLM 生成 JSON 输出",
  "retry_policy": {
    "max_attempts": 3,
    "correction_prompt": "之前的输出不是有效的 JSON，请重新生成。",
    "backoff_factor": 2.0,
    "jitter": true
  }
}
```

#### 5.2.6 `context_filter`

限制此节点可访问的输入上下文。过滤针对本次调用时可用且获准访问的输入绑定，包括已声明且实际提供的输入，以及显式传入的程序值。调用子图时，调用方过滤器限定准备步骤可用的绑定，被调方入口过滤器限定进入时可见的绑定。迭代函数的过滤器适用于该函数获准接收的上下文。过滤器不能授予对过滤前不可用的绑定的访问。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `include` | string[] | 否 | 允许列表 — 只传递这些字段 |
| `exclude` | string[] | 否 | 排除列表 — 排除这些字段 |

`include` 和 `exclude` 互斥。

缺失的可选输入保持未提供。值违反已知类型契约时，按适用的输入或节点失败规则报告失败。仅在静态检查可证明过滤名称没有合法可见来源时发出警告。可能的显式传值、运行时状态及外部图均限制静态判断。

```json
"analyze_item": {
  "step1": "分析当前数据项",
  "context_filter": { "include": ["current_item", "config"] }
}
```

#### 5.2.7 `output_mapping`

将显式产出的节点输出存储在指定键下。未声明 `output_mapping` 时，节点输出沿用合并到全局上下文的既有规则。路由本身不产生值。节点局部的 `->` 绑定保持局部，除非其值被显式列为节点输出或按既有上下文规则传递。

已声明的映射要求恰有一个显式节点产物。显式 `null`、单个对象或单个数组各计为一个值。局部绑定、调用返回和中间聚合值仅在被显式列为节点输出时计入。静态检查可确定产物缺失或不唯一时发出警告。

在当前节点尝试内，节点行为与步骤成功后校验输出，包括按 §4.4 实际到达的委派。校验须在成功及存储新绑定之前完成。无显式产物时，报 `output_mapping_error`，原因为 `missing_output`。无法从候选确定唯一产物时，报同一错误类型，原因为 `ambiguous_output`。前段失败沿其原错误路径处理。校验失败不产生新映射绑定，也不继续成功路径。按 §5.3 执行已配置的整节点重试和错误路由。

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `output_mapping` | string | 否 | 存储显式产出的节点输出的键名 |

常与 `context_filter` 配合使用：filter 控制输入，mapping 控制输出。

```json
"process_item": {
  "step1": "处理并返回结构化结果",
  "context_filter": { "include": ["current_item"] },
  "output_mapping": "processed_results"
}
```

#### 5.2.8 `execute_mode`

声明执行器应如何派发此函数。此字段为**可选** — 不声明时使用默认的 `"inline"` 模式。

| 值 | 含义 | 适用场景 |
|----|------|---------|
| `"inline"` | 在当前上下文中执行（同进程，低开销）。**这是默认值。** | 简单逻辑、路由、分类、快速操作 |
| `"agent"` | 在独立 Agent 中执行（隔离上下文，独立进程） | 多文件操作、网络搜索、复杂验证、关键决策 |

- **默认值**：`"inline"`。不声明 `execute_mode` 等同于 `"execute_mode": "inline"`。
- **排版约定**：建议将 `execute_mode` 置于末尾。有 `constraints` 时建议放在其后。字段位置不影响合规或派发模式。`stepN` 仍按数字顺序执行（§5.3）。
- **显式值**：仅精确字符串 `"inline"`、`"agent"` 合法。null、其他类型、大小写变化或外围空白均为静态错误；不得回退，零步骤或未引用函数也不豁免。
- **能力**：此字段不允许实现自定义额外值。执行器不支持声明的模式时必须停止，不得静默改为 inline；值合法不证明执行器具备相应能力。

**Inline 模式（默认）** — 不需要声明 `execute_mode`：

```json
"classify_intent": {
  "step1": "将用户输入分类为 A、B 或 C 类别",
  "constraints": "必须选择恰好一个类别"
}
```

**Agent 模式** — 显式声明：

```json
"complex_analysis": {
  "step1": "分析所有模块的结构问题",
  "step2": "生成综合报告",
  "constraints": "必须读取所有 .aisop.json 文件",
  "execute_mode": "agent"
}
```

### 5.3 执行顺序

运行时按以下顺序处理每个节点：

0. `execute_mode` — 确定派发模式（`"inline"` 或 `"agent"`）；未声明即 inline。显式非法值在执行前拒绝。声明 agent 时使用独立 Agent；不支持就停止，不得静默改为 inline。
1. `context_filter` — 过滤输入上下文
2. `retry_policy` — 用重试逻辑包装执行
3. **执行节点行为与步骤** — 先完成已激活的 join 或 map 阶段，再按 N 的数值顺序执行合法 stepN；节点级委派按 §4.4 处理
4. **校验映射产物** — 节点行为与步骤成功且声明了 `output_mapping` 时，在当前尝试内校验唯一显式产物（§5.2.7）。
5. **完成本次尝试** — 失败时，若已配置的策略仍有尝试次数，则重试整节点。最终失败时，依次按 `on_error` 的精确类型、`default`、当前图错误边和上抛处理（§5.2.4、§6.12）。成功时，存储已声明的映射产物并沿成功路径继续。映射校验失败时不写入新绑定，也不删除该键下原有的绑定。失败和重试不意味着回滚。

函数约束在该函数执行其步骤时适用，涵盖内联、独立派发、被调用和迭代场景。适用的系统指令和函数自身的约束继续生效。过滤普通输入数据时，系统指令和函数约束不随之被过滤。

**步骤文本分类**（三种模式，互斥）：

| 优先级 | 匹配规则 | 模式 |
|--------|---------|------|
| 1 | 去除两端的 W（§4.2.2）后以 `sys.` 开头 | 系统调用（见 §6） |
| 2 | 完整合法的`RUN aisop.<name>`，可接` -> <variable>` | 步骤层子任务调用 |
| 3 | 其他 | 自然语言指令 |

一步 = 一种模式。不允许混合。需要组合模式时使用独立步骤。参考 classify_step/classifyStep 前缀分类仅是词法提示，不证明整步调用合法；应使用 parse_call/parseCall 和 check。明确错误的调用不能静默降级为散文。

**节点级行为**（不丢弃本节点自己的步骤）：
- 委派标签或 JSON delegate_to 按 §4.4 执行准备、调用及结果处理，不丢弃准备步骤。
- 如果节点有多条正常入边且函数中有 `join`，join 完成后执行本节点自己的步骤；既有合并与超时规则不变
- 如果函数体有 `map`，先处理条目，再按 §5.2.3 执行本节点自己的步骤
- 委派 / 汇聚 / map 互斥 — 一个节点最多有一个

join/map 步骤内的整步 RUN 仍是普通子图调用，不是另一种节点级委派。检查器可以继续收集冲突节点中语法有效的潜在调用引用，但不据此认定该节点可执行；模式冲突仍是错误。

**步骤层子任务调用：**
- 整步 RUN（§5.2.1）暂停当前节点，调用目标，成功后续行下一步骤；同目标显式步骤使节点级委派不再追加调用（§4.4）。
- 这不替代步骤 — 是步骤执行内部的嵌套调用

---

## 6. `sys.*` — 系统调用

系统调用是协议保留的操作，提供标准化的系统级原语。它们是公理 0（人类主权）的执行层保障。

### 6.1 概述

系统调用以 `sys.` 开头的字符串写在步骤值中。使用函数调用语法，由运行时确定性解析（不经过 AI 推理）。仅定义下列 24 个名称。步骤起始处明确写出系统调用名且紧接 ASCII 左括号时，未登记的名称报 `AISOP_E_SYS_CALL_UNKNOWN`。

名称在移除整步外围 W（§4.2.2）后的步首识别。使用字面 ASCII 前缀 `sys.`，其后为以 ASCII 点分隔的非空名称段。每段保留 ASCII 字母、数字和下划线，并接受 Unicode 15.0.0 的字母（L*）和十进制数字（Nd）。非 ASCII 的 Mn、Mc 组合标记仅可跟在同段字母、十进制数字或已附着的同类标记之后。标记不能位于段首或直接跟在下划线之后。登记表按原始码点查找，不做 Unicode 归一化或大小写折叠。此识别范围不增加登记名称。

名称须紧接 `(`。对明确的系统调用候选，名称末端与左括号之间的非法间隙按调用语法诊断处理。B 类外围字符可用于识别损坏候选，本身仍不属于 W。前置 B 阻断步首名称识别；尾置 B 不抑制已在步首识别的名称诊断。明确调用的名称内，或名称末端与左括号之间出现 U+200C、U+200D，属语法错误。普通正文和引号内参数数据保留这些字符。

同一步可确定引号外 RUN 语法错误和未登记名称两个原因时，先报 RUN 语法错误，再报未登记名称。每个原因只报一次。引号内提及 RUN 属于数据。

**命名空间架构：**

```
sys.*
├── sys.io.*                  # 人机交互 + 文件 I/O
│   ├── sys.io.confirm()      # 🔒 人类确认（不可侵犯）
│   ├── sys.io.input()        # 人类输入（阻塞）
│   ├── sys.io.select()       # 人类选择（阻塞）
│   ├── sys.io.notify()       # 通知（非阻塞）
│   ├── sys.io.print()        # 日志输出（非阻塞）
│   ├── sys.io.read()         # 读取文件（阻塞）
│   └── sys.io.write()        # 写入文件（阻塞）
├── sys.run.*                 # 系统执行
│   ├── sys.run()             # 执行命令（阻塞）
│   ├── sys.run.timeout()     # 带超时执行（阻塞）
│   └── sys.run.bg()          # 后台执行（非阻塞，返回进程句柄）
├── sys.assert()              # 运行时断言（顶层原语）
├── sys.llm.*                 # 显式模型调用
│   ├── sys.llm()             # 文本生成
│   ├── sys.llm.json()        # 结构化 JSON 输出
│   └── sys.llm.classify()    # 分类
├── sys.code.*                # 代码执行
│   ├── sys.code.exec()       # 执行代码语句
│   └── sys.code.eval()       # 表达式求值
├── sys.state.*               # 状态管理
│   ├── sys.state.get()       # 读取状态
│   ├── sys.state.set()       # 设置状态
│   ├── sys.state.save()      # 持久化检查点
│   └── sys.state.load()      # 恢复检查点
├── sys.event.*               # 事件系统
│   ├── sys.event.emit()      # 发出事件（非阻塞）
│   └── sys.event.wait()      # 等待事件（阻塞，可选超时）
└── sys.security.*            # 安全审计
    ├── sys.security.audit()  # 审计日志（非阻塞）
    └── sys.security.redact() # 数据脱敏（非阻塞）
```

**总计：8 大命名空间，24 个系统调用。**

**单步单模式规则：** 每个步骤只能是以下之一：`sys.*` 调用、`RUN aisop.*` 子任务、或自然语言指令。不允许混合。

**阻塞分类：**

| 类型 | 调用 | 行为 |
|------|------|------|
| **强制阻塞** | `sys.io.confirm`, `sys.io.input`, `sys.io.select` | 暂停执行，等待人类响应 |
| **阻塞** | `sys.run`, `sys.io.read/write`, `sys.code.*`, `sys.llm.*`, `sys.event.wait` | 等待操作完成 |
| **非阻塞** | `sys.io.notify`, `sys.io.print`, `sys.run.bg`, `sys.event.emit`, `sys.security.*` | 立即继续 |

### 6.2 `sys.io.confirm` — 人类确认（🔒 不可侵犯）

暂停执行，等待人的决定。只有人明确批准，才能沿确认成功路径继续。

```json
"step2": "sys.io.confirm('即将删除所有数据，此操作不可逆。确认？')"
"step3": "sys.io.confirm('确认部署？', timeout=300)"
"step4": "sys.io.confirm('选择操作', options=['full', 'partial']) -> choice"
```

**运行时行为：**

| 人类响应 | 行为 |
|---------|------|
| 未提供 `options` 时，人明确批准 | 沿确认成功路径执行下一步骤 |
| 有效等待期间明确拒绝 | 抛出 `confirm_rejected` |
| 等待到期 | 抛出 `confirm_timeout`，原因为 `expired` |
| 无法呈现确认界面 | 抛出 `confirm_timeout`，原因为 `no_interface` |
| 人主动取消本次等待 | 抛出 `confirm_timeout`，原因为 `cancelled` |
| 宿主结束本次等待且仍能报告结果 | 抛出 `confirm_timeout`，原因为 `host_ended` |
| 人明确批准并选定一个已提供的选项 | 沿确认成功路径继续执行。若声明了 `-> 变量名`，须先将获准的选择绑定为节点局部值（§6.9）。 |

提供 `options` 时，每一项都是批准后的业务选择。只有人明确批准并选定一项后，才沿确认成功路径继续执行。若声明了 `->`，须先绑定获准的选择值，再沿该路径继续执行。实现必须同时提供独立的拒绝途径。仅在有效等待期间人的明确拒绝抛出 `confirm_rejected`。不得根据选项名称推断拒绝，也不得因无响应自动选择某项。例如，`do_not_install` 可以是人明确批准后选择的不安装分支。

confirm_rejected 或 confirm_timeout 引出的处理路径不取得批准，也不能恢复失败确认的正常成功路径。不得执行该确认保护的操作，除非针对同一操作及其相关参数重新取得明确批准；无关确认不能替代。此限制同样适用于后续跳转、调用和重试，每次实际到达的确认仍须独立响应。

按呈现给人的内容确定受保护的操作及其相关参数。被调用图处理拒绝或超时并返回调用方后，此保护继续适用，包括后续跳转和重试。针对该操作及相关参数已有的批准只影响运行时是否按 §6.4 或 §6.7 额外补问。程序声明的每次实际到达的确认仍须取得各自的人类回应。

显式 `timeout` 的单位为秒。省略时没有声明的期限，宿主能够维持等待期间，确认会继续等待人的回应。等待结束未取得明确决定时，不产生批准。等待结束后的答复不生效，也不产生选择绑定。单次等待失败按既有节点重试和错误路由处理。重试若再次到达确认，须重新取得真人答复。整个运行已终止时停止派发，并记录可观察的结果。

这些是程序作者与运行时的义务；静态检查不能证明确认实际发生或该限制在执行时得到强制遵守。

**不可侵犯属性（继承自公理 0）：**

1. **不可绕过** — 任何运行时优化、LLM 自由裁量或自动执行都不得跳过它
2. **不可修改** — 任何 AI 生成的演化都不得更改、弱化或移除它
3. **不可覆盖** — 任何其他公理、治理投票或共识机制都不优先于它
4. **不可变传播** — 子 AISOP 中现有的 `sys.io.confirm` 不得被任何机制删除或弱化

**运行时实现者的执行机制：**

| 规则 | 实现要求 |
|------|---------|
| **派发规则** | 当 `classify_step()` 返回 `sys_call` 且 `parse_sys_call().name` 为 `sys.io.confirm` 时，执行器必须路由到人类确认处理器。不得优化跳过、批量处理、自动批准或委托给 AI。 |
| **禁止静默降级** | 如果运行时无法呈现确认界面（如无头模式），必须抛出 `confirm_timeout`，原因为 `no_interface`，并按 §6.12 处理。不得静默批准。 |
| **子任务验证** | 执行 §4.4 所列任一子图调用之前，运行时应核验委派保留了父定义中已有的 `sys.io.confirm` 步骤。通过委派移除既有确认属于协议违规。调用方与被调用方各自执行本图实际到达的确认步骤，每次均须独立取得真人答复（§4.4）。 |
| **审计追踪** | 每次确认调用及结果必须被记录：是哪一个确认步骤、何时、批准、明确拒绝或等待失败及其适用的原因，以及适用时选择了哪一项。决策事实不得删除或篡改。提示或选项中的敏感载荷可以在记录前最小化或脱敏，同时保留可追溯性。本条不要求记录批准人的身份或明文敏感标签。 |

运行时可以呈现可追溯的译文，并保留供人决定的操作、相关参数和选项的含义。无法确认译文等价时使用原文。审计记录保留原文、实际呈现内容和人类决定的关联，并适用上述敏感数据最小化要求。

### 6.3 其他 `sys.io` 调用

```json
"step1": "sys.io.input('请输入目标文件路径') -> target_path"
"step2": "sys.io.select('选择环境', options=['dev','staging','prod']) -> env"
"step3": "sys.io.notify('任务已开始，预计 5 分钟')"
"step4": "sys.io.print('当前进度: 50%')"
"step5": "sys.io.read('config.yaml') -> config_data"
"step6": "sys.io.write('output.json', result)"
```

**人类输入与选择。** `sys.io.input` 和 `sys.io.select` 保持既有调用形状。无法呈现交互界面、人主动取消等待、宿主结束等待且仍能报告结果时，报 `input_unavailable`，原因分别为 `no_interface`、`cancelled`、`host_ended`。只有等待确有可观察的期限且实际到期时，才使用 `expired`。这两个调用不定义期限参数或默认期限。整个运行已结束时沿既有终止规则处理。

`sys.io.select` 最终提交的值不在本次有效选项内时，立即报 `input_unavailable`，原因为 `invalid_choice`。提交前草稿仍可修改。`sys.io.input` 的合法空输入可以成功。等待失败不产生返回绑定，也不沿成功路径继续（§6.12）。既有节点重试可能到达一次新的等待。对已结束等待的答复不影响该次等待，也不为后续等待产生绑定。

**文件路径与权限。** 相对路径使用宿主为程序提供的稳定工作基准。顶层和被调用图的文件操作均使用适用的基准。没有适用基准的相对路径操作失败并抛出 `io_error`。建目录、创建目标及替换目标各自受宿主授权约束。

**读取文本。** `sys.io.read` 严格解码 UTF-8 并返回文本。如有前导 BOM，去掉一个。第二个及内部的 U+FEFF 保留在返回文本中。非法 UTF-8 序列抛出 `io_error`，不产生返回绑定。AISOP 程序按 §1 的独立规则加载。

**写入文本和 JSON。** 传给 `sys.io.write` 的字符串按 UTF-8 编码，写端不额外添加 BOM。原字符串自带的前导 U+FEFF 照写，读回时按上述读取规则处理。非字符串 JSON 值（对象、数组、数字、布尔或 null）按 [RFC 8785 JCS](https://www.rfc-editor.org/rfc/rfc8785.html#section-3.2) 写为固定的 UTF-8 字节。保留数组顺序，按 UTF-16 码元递归排序对象键，按规定表示数字和字符串，不添加 BOM、额外空白或末尾换行。对象键必须是字符串。键和字符串均由 Unicode 标量组成。数值为有限 binary64，绝对值不超过 `2^53 - 1`。编码或序列化失败（包括无法表示的值）抛出 `io_error`。

**目标状态。** 成功时目标以完整的新文件呈现。已有目标获授权替换时，由完整旧版切换为完整新版。仅在宿主授权范围内自动创建缺少的父目录。每次失败写入都抛出 `io_error`，且本次操作对目标零改动。如果没有其他写入成功改变目标，已有文件保持原样，原先不存在的目标仍不存在。并发写入时，失败操作不得改变成功操作已提交到目标的完整版本。本次失败操作合法创建的目录可以保留。

### 6.4 `sys.run` — 系统执行

```json
"step1": "sys.run('npm run test') -> test_output"
"step2": "sys.run.timeout('npm run build', 120) -> build_result"
"step3": "sys.run.bg('npm run start') -> process_handle"
```

- 命令在运行时沙箱约束下执行
- 高风险命令（如 `rm -rf`）应自动触发 `sys.io.confirm`，运行时的额外补问适用 §6.2
- `sys.run.timeout` 超时视为步骤失败；如配置了 `retry_policy` 则按策略重试
- `sys.run.bg` 启动后台进程并立即返回句柄。若宿主在该进程完成时发出 `process_done` 事件，且支持按返回的句柄过滤该事件，可在同一节点的后续步骤调用 `sys.event.wait('process_done', source=process_handle)` 等待该事件。

### 6.5 `sys.assert` — 运行时断言

使用共同布尔表达式引擎（§6.11）求值条件。结果为假或表达式求值错误时抛出 `assertion_error`，保留存在的原因码，并按 §6.12 处理；只有最外层 main 也无处理者时才终止。该映射只针对实际sys.assert求值，不包括无关装载、静态、IO或确认失败。**不经过 LLM。**

```json
"step1": "sys.assert('account_id != null', '账户 ID 必填')"
"step3": "sys.assert('test_output.exit_code == 0', '测试未通过')"
```

| | `constraints` | `sys.assert` |
|-|--------------|---------------|
| 性质 | 声明式，软约束 | 命令式，硬检查 |
| 评估者 | AI/LLM 理解 | 确定性表达式引擎 |
| 失败后果 | AI"应该"遵守 | **抛出 assertion_error，按 §6.12 路由** |
| 位置 | 函数级 | 步骤级 |

### 6.6 `sys.llm` — 显式模型调用

与自然语言步骤不同（由当前 AI 运行时"理解"执行），`sys.llm` 显式调用指定的模型/配置。

```json
"step1": "sys.llm('翻译为英文') -> translation"
"step2": "sys.llm('总结内容', model='gpt-4', temperature=0.3) -> summary"
"step3": "sys.llm.json('提取实体', schema={name: 'string', age: 'number'}) -> entities"
"step4": "sys.llm.classify(input, ['billing', 'tech', 'other']) -> category"
```

| 参数 | 类型 | 说明 |
|------|------|------|
| `model` | string | 模型名称（如 `'gpt-4'`） |
| `temperature` | number | 输出随机性（0–1） |
| `max_tokens` | number | 最大输出长度 |
| `schema` | object | 约束输出为 JSON 结构（`sys.llm.json` 专用） |

### 6.7 `sys.code` — 代码执行

- `sys.code.exec('语言', '代码')` — 执行代码**语句**（可有副作用）
- `sys.code.eval('表达式')` — 求值**布尔子集**（§6.11）；成功返回boolean，否则按求值原因失败，不返回false掩盖错误

```json
"step1": "sys.code.exec('python', 'data.sort()')"
"step2": "sys.code.eval('count > 0') -> flag"
"step3": "sys.code.exec('python', 'result = [x for x in items if x > 0]') -> result"
```

**`sys.code.exec` 安全约束：**

| 约束 | 要求 |
|------|------|
| **沙箱隔离** | 代码执行必须在隔离沙箱中运行（限制文件系统、网络、资源访问） |
| **语言白名单** | 运行时应维护允许的语言列表，拒绝未知语言 |
| **资源限制** | 运行时必须强制内存和 CPU 时间限制，防止拒绝服务 |
| **高风险检测** | 破坏性操作（文件删除、网络调用、进程创建）应自动触发 `sys.io.confirm`，运行时的额外补问适用 §6.2 |

> `sys.code.exec` 与 `sys.run` 具有同等安全敏感性。实现了 `sys.run` 沙箱约束（§6.4）的运行时应对 `sys.code.exec` 施加等效约束。

### 6.8 其他系统调用

**`sys.state` — 状态管理：**

```json
{
  "step1": "sys.state.get('user_preference') -> pref",
  "step2": "sys.state.set('processed', true)",
  "step3": "sys.state.save()"
}
```
- `sys.state.save()` 将当前执行状态（上下文变量 + 当前步骤）持久化为检查点
- `sys.state.load('id')` 从检查点保存时的下一步恢复执行。在另行明确请求并获准的恢复中，`sys.state.load('checkpoint_1')` 使用一个已知存在的检查点标识。

新运行从已声明且实际提供的输入开始。来自其他运行的执行状态只能通过明确请求且获准的恢复加入新运行。检查点存在本身不触发恢复。

**`sys.event` — 事件系统：**

```json
"step1": "sys.event.emit('task_completed', result)"
"step2": "sys.event.wait('approval_response') -> approval"
"step3": "sys.event.wait('webhook_data', timeout=3600) -> data"
```

**`sys.security` — 安全审计：**

```json
"step1": "sys.security.redact('credit_card')"
"step2": "sys.security.audit('支付完成')"
```

### 6.9 返回值与上下文存储

**`->` 语法：** 系统调用及整步 RUN（§4.4）可用 `-> variable_name` 绑定节点局部结果。调用期间父节点只是暂停而非完成，局部值保留至其完成，子节点局部值不泄漏：

```json
"step1": "sys.io.input('请输入路径') -> target_path",
"step2": "sys.io.read(target_path) -> file_content",
"step3": "分析 file_content 中的数据"
```

**输入声明与作用域：** params 可选；省略或 {} 不声明类型，显式 null 非法。名字匹配 [A-Za-z_][A-Za-z0-9_]*，但排除 null/true/false；类型名为精确字符串 string、number、boolean、array、object 或 null。声明值 JSON null 不是类型名字符串 "null"。这些只是简单类型，不是默认值、必填项或嵌套 schema。

输入对象的对应自有键存在即为已提供：null、false、0、空字符串都不是缺失。执行器须在进入 main 或产生副作用前核对已声明且已提供的值，不转换类型或交模型修复；boolean 不是 number、object 不含 array，null 只匹配 null 类型。类型不符是输入准入失败，不由图的 on_error 降级。未提供的可选输入不补 null、不自动必填；后续读取缺失值仍是错误。表达式整体 context 可选 null 的兼容不抹掉明确提供的参数 null。

使用执行器的显式输入对象及同名变量。`system.content.params.environment` 等类型元数据不提供运行值。自由文本用户消息属于独立输入，其内容只有在具有显式文本转结构约定时才提供结构化绑定。

输入声明不注入 `params` 对象，不覆盖保留上下文，也不授予额外输入权限或绕过 `context_filter`。系统调用实参中的裸变量名可引用实际提供的声明输入、当前节点可见的局部绑定，或在该节点可见的显式传入数据。同名节点局部 `->` 绑定只在当前节点遮蔽输入，原输入和其他节点的绑定保持原样。参考检查器验证声明形状，不验证运行时绑定和过滤。

**变量作用域：**

| 规则 | 说明 |
|------|------|
| **作用域：当前节点** | `->` 变量仅在当前节点的后续步骤中可用 |
| **节点结束后销毁** | 步骤级变量不自动传递到下一个节点 |
| **跨节点传递** | 使用 `output_mapping`（声明式）或 `sys.state.set`（命令式） |

**`->` 可选性：** 无返回值的调用（如 `sys.io.notify`、`sys.io.print`、`sys.assert`）不需要 `->`。`sys.io.confirm` 带 `options` 时，成功则返回获准的选择。程序可用 `->` 绑定该值（§6.2）。

### 6.10 参数语法

系统调用使用类 Python 函数调用语法，嵌入在 JSON 字符串值中：

| 类型 | 语法 | 示例 |
|------|------|------|
| 字符串 | 成对单引号或双引号，使用 §6.11 的字符串字面量转义 | `sys.io.confirm('确认？')` |
| 数字 | 直接写 | `sys.run.timeout('cmd', 120)` |
| 布尔 | `true` / `false` | `sys.state.set('done', true)` |
| 数组 | `['a', 'b']` | `sys.io.select('选', options=['a','b'])` |
| 对象 | `{key: 'val'}` | `sys.llm.json('提取', schema={name: 'string'})` |
| 变量引用 | 直接写变量名 | `sys.io.read(target_path)` |
| 命名参数 | `key=value` | `sys.io.confirm('ok?', timeout=300)` |

外层 JSON 和内层字符串字面量各解码本层转义一次。参数数组和对象内使用相同的字符串字面量规则。该规则不把表达式语法引入系统调用参数。引号内的 U+2028 和 U+2029 保留为字符串数据。

对明确识别的已登记调用，右括号与 `->` 之间、`->` 与接收名之间的间隙各只允许 ASCII 空格或 TAB（§4.2.2）。分别校验两处间隙。若两处均违规，同一步的这一原因只报一次 `AISOP_E_SUBGRAPH_CALL_SYNTAX`。整步外围 W 和引号内参数字符不计入存储间隙。

### 6.11 表达式引擎

`sys.assert` 和 `sys.code.eval` 共享确定性表达式引擎。**不经过 LLM。**

| 类别 | 运算符 |
|------|--------|
| 比较 | `==`, `!=`, `>`, `<`, `>=`, `<=` |
| 逻辑 | `&&`, `\|\|`, `!` |
| 空检查 | `!= null`, `== null` |
| 成员访问 | `.`（如 `result.exit_code`） |

共同子集使用下列语法；优先级从成员路径、!、比较、&&到||依次降低。不接受源码括号、算术、函数调用、下标、赋值或连锁比较。

~~~ebnf
expression := or_expr
or_expr := and_expr ("||" and_expr)*
and_expr := comparison ("&&" comparison)*
comparison := unary (("==" | "!=" | ">" | "<" | ">=" | "<=") unary)?
unary := "!" unary | atom
atom := NUMBER | STRING | true | false | null | path
path := IDENT ("." IDENT)*
IDENT := [A-Za-z_][A-Za-z0-9_]*
~~~

NUMBER使用JSON数字token语法，再核对§1的有限绝对值边界；不接受前导+、十六进制、下划线或不完整小数。标识符为ASCII；根null/true/false是完整token字面量，不可遮蔽。True、None、undefined等其他名字是变量，不是替代字面量；obj.true等成员名仍为普通键。

STRING使用成对单引号或双引号、JSON转义，单引号串另支持\'。源码裸控制字符非法，合法解码的控制数据可比较。拒绝源码孤立代理项，合法配对按其标量字符比较。外层JSON与表达式字符串各在对应层只解码一次，不合并大小写、不做Unicode归一化，也不额外反转义。

先验证完整语法和源码字面量，再从左到右按&&/||短路求值。未到达的变量及其载荷不读取。省略/null的整体context按空对象，其他非对象根为TYPE。这不抹掉明确提供的参数null（§6.9），也不认证未读取的上下文树。

只读取对象自有数据成员。根或成员缺失为UNDEFINED；成员接收值不是对象则为TYPE，包括数组和null。不读取原型成员、数组length或访问器。输入域是JSON数据视图，不是任意Proxy或宿主对象的沙箱。

值分为null、boolean、number、string、array、object。!、&&、||及最终条件只接受boolean，不作真值或隐式转换。不同JSON类型不相等，同类型原始值按值比较。容器可与null或其他类型比较，但两个非null数组或两个非null对象之间的相等/不等比较为TYPE，不作深比较或引用比较。大小比较只接受两个 number。

参考API成功返回boolean，失败抛带固定code AISOP_E_EXPR_SYNTAX、AISOP_E_EXPR_UNDEFINED、AISOP_E_EXPR_TYPE或AISOP_E_EXPR_RANGE的ValueError/Error。源码/转义损坏为SYNTAX，数据缺失为UNDEFINED，非法已读数据、Unicode或操作数类型为TYPE，字面量或已读数值非有限/越界为RANGE。不得返回false掩盖求值失败。

仅在实际执行sys.assert时，其false结果或上述求值失败才映射为assertion_error，存在原因码时保留。不得把确认/取消、IO/系统故障、JSON装载或静态检查失败改成断言。sys.code.eval按求值原因失败，不伪造assertion_error。参考工具实现子集求值，但不实现两类系统调用派发或真人门。

### 6.12 标准错误类型

下列系统调用、子图调用及节点阶段的标准错误可用于 `on_error`（§5.2.4）。宿主或消费协议仍可定义其他错误类型。

标准错误对应产生该错误的操作中可观察的失败。普通返回的业务结果本身不抛出执行错误。已确定违反显式输出契约的情况与返回业务值不同。路由失败时区分已观察到的超时来源，并保留既有节点重试和传播顺序。

对于尚未定义的可移植原语结果和失败，按需求逐个确定。区分业务结果、输出契约违例、传输失败及超时来源，沿用既有重试、路由及上抛顺序。

| 错误类型 | 触发条件 | 来源 |
|---------|---------|------|
| `confirm_rejected` | 人类拒绝确认 | `sys.io.confirm` |
| `confirm_timeout` | 确认等待因 §6.2 所列原因结束且未取得决定 | `sys.io.confirm` |
| `input_unavailable` | 输入或选择等待按 §6.3 失败 | `sys.io.input/select` |
| `assertion_error` | 断言条件为假或其表达式求值失败；保留原因 | `sys.assert` |
| `command_error` | 命令执行失败（非零退出码） | `sys.run` / `sys.run.bg` |
| `command_timeout` | 命令执行超时 | `sys.run.timeout` |
| `io_error` | 文件操作失败。已知目标缺失用原因 `not_found`，已知访问受拒用 `permission_denied`，其他已知失败用 `other`。原因未知时省略。 | `sys.io.read/write` |
| `subgraph_not_found` | 运行时实际找不到合法调用目标 | Mermaid 委派、JSON delegate_to 或整步 RUN（含 store） |
| `output_mapping_error` | 已声明的映射缺少唯一显式节点产物，原因为 `missing_output` 或 `ambiguous_output` | 节点输出校验（§5.2.7） |
| `join_merge_conflict` | `merge` 发生顶层键冲突 | 节点 join 聚合（§5.2.2） |

按 §5.3 完成适用的节点重试后，最终错误采用下列首个适用的路由规则（§5.2.4）。

```
节点或子图调用抛出错误（运行时缺失目标：subgraph_not_found）
  → on_error 精确类型匹配
  → on_error.default
  → 当前图 Mermaid -.-> 或 JSON error 错误边
  → 子图仍未处理时，将错误原样回传给父调用节点
  → 仅最外层 main 仍无处理器时终止
```
失败调用不产生返回绑定，也不沿正常成功路径续跑。语法错误、坏本地图体、存在但不可读或不可解析的目标不一概属于 subgraph_not_found。即使有 on_error，静态 ERROR 仍是错误。处理不代表回滚或自动重试，retry_policy 仍按整个节点。

---

## 7. 变量替换

仅替换下表已定义的占位符。params 类型声明不新增 $amount、{amount} 或通用输入字符串插值，也不得把输入数据拼入指令后重新解析：

| 变量 | 替换为 |
|------|--------|
| `{system_prompt}` | 运行时配置的系统提示 |
| `{user_input}` | 用户的消息 |

---

## 8. 控制流模式

| 模式 | Mermaid（§4.2） | JSON Flow（§4.3） | 函数（§5） / sys（§6） |
|------|----------------|------------------|-----------|
| 顺序 | `A --> B` | `"next": ["B"]` | — |
| 二分支 | `A -->\|yes\| B`, `A -->\|no\| C` | `"branches": {"yes": "B", "no": "C"}` | — |
| 多分支 | `A -->\|label\| B`, ... | `"branches": {"label": "B", ...}` | — |
| 并行分叉 | `A --> B`, `A --> C` | `"next": ["B", "C"]` | — |
| 并行汇聚 | `B --> D`, `C --> D` | B 和 C 分别声明 `"next": ["D"]`，D 声明 `"wait_for": ["B", "C"]`。 | `"join": {"merge_strategy": "array"}` |
| 回环 | 分支目标 → 较早节点 | 分支目标 → 较早节点 | — |
| 子任务 | `A[aisop.sub]` | `"delegate_to": "sub"` | — |
| 收敛 | 多个 → 同一目标 | 多个 → 同一目标 | — |
| 错误路由 | `A -.-> E` | `"error": "E"` | `"on_error": {"command_timeout": "t"}` |
| 批量迭代 | — | — | `"map": {"items_path": "state.items", "iterator": "process_item"}` |
| 重试 | — | — | `"retry_policy": {"max_attempts": 3}` |
| 数据隔离 | — | — | `"context_filter": {"include": [...]}` |
| 步骤内子流程 | — | — | step 中写 `RUN aisop.sub` |
| Agent 派发 | — | — | `"execute_mode": "agent"` |
| HITL 确认 | — | — | `sys.io.confirm('...')`（§6.2） |
| 运行时断言 | — | — | `sys.assert('...', '...')`（§6.5） |

---

## 9. 完整示例

进入账单分支时，宿主在显式输入对象中提供字符串 `account_id`。`params` 只声明其类型。受保护的账单调整仍在显式确认步骤之后执行。重试策略适用于整个账单节点。最终失败通过 `on_error` 转到 `escalate`。每次实际到达确认步骤，都须重新取得真人答复。

```json
[
  {
    "role": "system",
    "content": {
      "protocol": "AISOP V1.0.0",
      "axiom_0": "Human_Sovereignty_and_Wellbeing",
      "id": "customer_support",
      "name": "客户支持机器人",
      "version": "1.0.0",
      "summary": "将客户咨询路由到合适的处理器",
      "flow_format": "hybrid",
      "loading_mode": "normal",
      "tools": [],
      "params": { "user_id": "string", "account_id": "string" },
      "system_prompt": "{system_prompt}"
    }
  },
  {
    "role": "user",
    "content": {
      "instruction": "RUN aisop.main",
      "user_input": "{user_input}",
      "aisop": {
        "main": "graph TD\n    greet[问候] --> route{路由}\n    route -->|billing| billing[账单]\n    route -->|technical| tech[aisop.tech_diagnose]\n    route -->|other| general[通用]\n    billing --> end_node((结束))\n    billing -.-> escalate[升级]\n    tech --> fork_check[分叉检查]\n    fork_check --> check_logs[检查日志]\n    fork_check --> check_config[检查配置]\n    check_logs --> merge_results[合并结果]\n    check_config --> merge_results\n    merge_results --> end_node\n    general --> end_node\n    escalate --> end_node\n    tech -.-> escalate",
        "tech_diagnose": "graph TD\n    gather_info[收集信息] --> analyze[分析]\n    analyze --> diagnose_done((完成))",
        "extract_keywords": {
          "parse":        { "next": ["filter"] },
          "filter":       { "next": ["extract_done"] },
          "extract_done": {}
        }
      },
      "functions": {
        "greet":    { "step1": "欢迎客户并了解问题" },
        "route":    { "step1": "将问题分类为 billing、technical 或 other" },
        "billing":  {
          "step1": "sys.assert('account_id != null', '账户 ID 必填')",
          "step2": "查询账户信息",
          "step3": "在请求确认前，向用户呈现目标账单、拟执行的具体调整、金额和币种",
          "step4": "sys.io.confirm('即将调整账单。确认？')",
          "step5": "用户明确批准后，仅执行刚才向其呈现并获批准的原方案",
          "retry_policy": { "max_attempts": 2, "correction_prompt": "按账单节点声明的步骤重试。" },
          "on_error": { "confirm_timeout": "escalate", "confirm_rejected": "escalate", "default": "escalate" },
          "constraints": "账户 ID 必须有效。不得向用户暴露内部账户编号。",
          "execute_mode": "agent"
        },
        "tech":          { "step1": "将获准的 user_input 以同名输入显式传给 tech_diagnose 子图" },
        "gather_info":   {
          "step1": "从 user_input 收集系统信息，将该文本作为 request_text 显式传给 extract_keywords 子图",
          "step2": "RUN aisop.extract_keywords -> keywords",
          "step3": "用本节点局部的 keywords 搜索知识库，并产出一个证据对象作为本节点输出",
          "output_mapping": "gather_info_result"
        },
        "analyze":       {
          "step1": "结合 user_input 分析 gather_info_result，并产出一个诊断对象作为本节点输出",
          "context_filter": { "include": ["gather_info_result", "user_input"] },
          "output_mapping": "diagnosis_result"
        },
        "diagnose_done": { "step1": "返回 diagnosis_result 作为 tech_diagnose 子图的业务完成输出" },
        "fork_check":    { "step1": "准备并行检查任务" },
        "check_logs":    { "step1": "检查系统日志中的错误，并产出一个对象作为该分支结果" },
        "check_config":  { "step1": "验证配置设置，并产出一个对象作为该分支结果" },
        "merge_results": {
          "step1": "根据汇聚得到的检查结果数组生成最终报告",
          "join": { "merge_strategy": "array", "timeout_seconds": 60 }
        },
        "parse": {
          "step1": "从 request_text 提取候选关键词并产出一个列表作为本节点输出",
          "output_mapping": "keyword_candidates"
        },
        "filter": {
          "step1": "筛选并排序 keyword_candidates，然后产出一个有序列表作为本节点输出",
          "output_mapping": "ranked_keywords"
        },
        "extract_done": { "step1": "返回 ranked_keywords 有序列表作为 extract_keywords 子图的业务完成输出" },
        "general":   { "step1": "回答一般性咨询" },
        "escalate":  { "step1": "为问题道歉", "step2": "转接人工客服" },
        "end_node":  { "step1": "输出最终回复给用户" }
      }
    }
  }
]
```

主流程的 Mermaid 图：

```mermaid
graph TD
    greet[问候] --> route{路由}
    route -->|billing| billing[账单]
    route -->|technical| tech[aisop.tech_diagnose]
    route -->|other| general[通用]
    billing --> end_node((结束))
    billing -.-> escalate[升级]
    tech --> fork_check[分叉检查]
    fork_check --> check_logs[检查日志]
    fork_check --> check_config[检查配置]
    check_logs --> merge_results[合并结果]
    check_config --> merge_results
    merge_results --> end_node
    general --> end_node
    escalate --> end_node
    tech -.-> escalate
```

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev
