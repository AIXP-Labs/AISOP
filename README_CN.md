# AISOP — AI 标准作业协议

[English README](README.md)

[![Apache 2.0 License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

**AISOP V1.0.0 是用可移植的 `.aisop.json` 文件定义 AI 程序的开放协议。** Mermaid 或 JSON Flow 流程图决定执行路径，节点函数定义每一步要做什么。

[快速开始](#quick-start) · [完整示例](#program-example) · [流图格式](#graph-formats) · [项目资源](#repository-layout)

[英文规范](specification/aisop-spec.md) · [中文规范](specification/aisop-spec_CN.md) · [兼容与迁移](reference/compatibility.md) · [修订历史](CHANGELOG.md)

<a id="quick-start"></a>

## 快速开始

在仓库根目录使用 Python 3.10 或更高版本，或使用已验证的 Node.js 24 环境。运行下列源码命令无需通过 pip 或 npm 安装依赖。

### 检查随附程序

```bash
python reference/python/run.py reference/python/example.aisop.json
node reference/javascript/run.js reference/javascript/example.aisop.json
```

预期看到 `Protocol: AISOP V1.0.0`、`ID: greeting_assistant`、`Task: main` 和 `Functions (5):`。CLI 检查定义并显示元数据、流程图和函数。实际执行（含分支选择和真人确认）需要符合 AISOP 且具备程序所用能力的宿主。

### 预览交给宿主的输入

```bash
python reference/python/run.py reference/python/example.aisop.json --prompt "hello"
node reference/javascript/run.js reference/javascript/example.aisop.json --prompt "hello"
```

输出是包含两条消息的 JSON 数组。`user` 消息中的输入为 `"user_input": "hello"`，`system` 消息保留示例原有的 `{system_prompt}` 占位符。请使用合成输入，分享前[复核并脱敏输出](SECURITY.md#minimize-sensitive-data)。

### 查看静态诊断

CLI 概览采用组件模式，缺失本地子图产生警告时仍可能通过。如果要查看诊断，并将未解析的本地子图判为错误，请使用 [Python 指南](reference/python/README.md#subgraph-check-api)或 [JavaScript 指南](reference/javascript/README.md#subgraph-check-api)中的独立检查 API。将可选参数 `--strict-sys-calls` 放在 `run.py` 或 `run.js` 后的第一个参数位置，用于增加 [SYS 语法检查](reference/compatibility.md#optional-strict-sys-call-checks)。CLI 仍按组件模式检查子图。

### 运行参考测试

```bash
python reference/python/test_all.py
node reference/javascript/test_all.js
```

## 文件格式

`.aisop.json` 文件包含按顺序排列的两条消息，`system` 在前，`user` 在后。

| 位置 | 内容 |
|----------|----------|
| [`system.content`](specification/aisop-spec_CN.md#2-system--程序元数据) | 协议和程序元数据，包含必填的 `flow_format` |
| [`user.content.instruction`](specification/aisop-spec_CN.md#3-user--指令与流程) | 校验仅忽略首尾属于固定空白集合 W 的字符，剩余内容须为 `RUN aisop.main` |
| [`user.content.aisop`](specification/aisop-spec_CN.md#4-aisop--流程图) | `main` 主图及可选的命名子图 |
| [`user.content.functions`](specification/aisop-spec_CN.md#5-functions--函数定义) | 各命名函数的步骤与可选配置 |

<a id="program-example"></a>

## 快速示例

这个完整程序将请求分为用法说明和闲聊回复两个分支，无需外部工具调用。将示例保存到源码根目录，文件名为 `readme-greeter.aisop.json`，然后任选一条参考 CLI 命令检查。

```json
[
  {
    "role": "system",
    "content": {
      "protocol": "AISOP V1.0.0",
      "axiom_0": "Human_Sovereignty_and_Wellbeing",
      "id": "readme_greeter",
      "name": "问候助手",
      "version": "1.0.0",
      "flow_format": "mermaid"
    }
  },
  {
    "role": "user",
    "content": {
      "instruction": "RUN aisop.main",
      "user_input": "{user_input}",
      "aisop": {
        "main": "graph TD\n    greet[问候] --> route{判断请求}\n    route -->|help| explain[说明用法]\n    route -->|chat| reply[闲聊回复]\n    explain --> end_node((结束))\n    reply --> end_node"
      },
      "functions": {
        "greet": {
          "step1": "向用户问好"
        },
        "route": {
          "step1": "如果用户询问本程序的用法，选择 help。其他输入一律选择 chat。"
        },
        "explain": {
          "step1": "简要说明本程序如何选择分支"
        },
        "reply": {
          "step1": "给出友好的闲聊回复"
        },
        "end_node": {
          "step1": "输出最终回复"
        }
      }
    }
  }
]
```

```bash
python reference/python/run.py --strict-sys-calls readme-greeter.aisop.json
node reference/javascript/run.js --strict-sys-calls readme-greeter.aisop.json
```

预期看到 `ID: readme_greeter` 和 `Task: main`。下方的 Mermaid 图与 `aisop.main` 相同，已将 JSON 字符串中的换行转义展开。

```mermaid
graph TD
    greet[问候] --> route{判断请求}
    route -->|help| explain[说明用法]
    route -->|chat| reply[闲聊回复]
    explain --> end_node((结束))
    reply --> end_node
```

## 核心特性

- **子图。** 节点可通过 Mermaid 标签或 JSON Flow 的 `delegate_to` 委派子图。整步 `RUN aisop.<name> -> <variable>` 可绑定被调用方显式产出的业务完成值。 [子图调用](specification/aisop-spec_CN.md#44-子图与调用)
- **执行策略。** 函数配置涵盖汇聚、迭代、错误、重试、上下文过滤、输出映射、约束及执行模式。 [函数保留键](specification/aisop-spec_CN.md#52-保留键)
- **系统调用。** 协议定义 I/O、真人确认、断言、模型及代码调用和状态操作。沿 `sys.io.confirm` 的成功路径继续需要人的明确批准。 [系统调用](specification/aisop-spec_CN.md#6-sys--系统调用) · [真人确认](specification/aisop-spec_CN.md#62-sysioconfirm--人类确认-不可侵犯)
- **输入替换。** 协议只在规定的字段中替换 `{system_prompt}` 和 `{user_input}`。 [变量替换](specification/aisop-spec_CN.md#7-变量替换)

<a id="graph-formats"></a>

## 流图格式

在 `system.content.flow_format` 中选择 `"mermaid"`、`"jsonflow"` 或 `"hybrid"`。混用两种图时须使用 `"hybrid"`。

### Mermaid（字符串）

在受支持的 Mermaid 子集中，按书写顺序首次出现的节点名就是入口，即使当时还未声明形状。见[规范 §4.2](specification/aisop-spec_CN.md#42-mermaid-格式)。

| 形状 | 语法 | 含义 |
|------|------|------|
| 矩形 | `name[text]` | 处理 — 执行后继续 |
| 菱形 | `name{text}` | 决策 — 条件分支 |
| 圆形 | `name((text))` | 结束 — 执行该节点定义的步骤。在单路径执行中，结束节点成功后完成当前图。[并行分支的处理仍待定](DEFERRED.md#carried-forward) |
| 矩形 | `name[aisop.sub]` | 委派 — 调用子任务 |

| 边 | 语法 | 含义 |
|----|------|------|
| 实线箭头 | `-->` | 正常流程（下一步） |
| 标签箭头 | `-->\|label\|` | 分支（条件） |
| 虚线箭头 | `-.->` | 错误路由 |

### JSON Flow（对象）

要把完整示例从 Mermaid 改为 JSON Flow，将 `system.content.flow_format` 设为 `"jsonflow"`，并用下方对象替换 `user.content.aisop.main`。函数定义保持原样。第一项 `greet` 决定入口。序列化时保留节点键的声明顺序。见[规范 §4.3](specification/aisop-spec_CN.md#43-json-flow-格式)。

```json
{
  "greet": {"next": ["route"]},
  "route": {"branches": {"help": "explain", "chat": "reply"}},
  "explain": {"next": ["end_node"]},
  "reply": {"next": ["end_node"]},
  "end_node": {}
}
```

| 字段 | 类型 | 含义 |
|------|------|------|
| `next` | string[] | 可省略，无默认值。若声明，必须是非空数组，元素为本图已声明且互不相同的有效节点名。数组中的次序确定目标的声明顺序。1 个 = 顺序，2 个及以上 = 并行分叉。 |
| `branches` | object | 条件分支：`{标签: 目标}` |
| `error` | string | 错误处理节点 |
| `delegate_to` | string | 按名称调用子任务 |
| `wait_for` | string[] | 可选，用于描述汇聚拓扑。启用 join 需要函数级 `join` 配置，以及来自至少两个不同源节点的正常入边。拓扑规则和 join 如何确定等待分支见[§4.3.2](specification/aisop-spec_CN.md#432-节点类型推断)和[§5.2.2](specification/aisop-spec_CN.md#522-join)。 |
| `{}` | — | 结束 — 执行该节点定义的步骤。在单路径执行中，结束节点成功后完成当前图。[并行分支的处理仍待定](DEFERRED.md#carried-forward) |

## 控制流模式

下表展示可组合的片段。多个正常入边可以形成收敛，只有配置了函数级 `join` 才按汇聚规则等待分支。

| 模式 | Mermaid（§4.2） | JSON Flow（§4.3） | 函数（§5） / sys（§6） |
|------|----------------|------------------|-----------|
| 顺序 | `A --> B` | `"next": ["B"]` | — |
| 二分支 | `A -->\|yes\| B`, `A -->\|no\| C` | `"branches": {"yes": "B", "no": "C"}` | — |
| 多分支 | `A -->\|label\| B`, ... | `"branches": {"label": "B", ...}` | — |
| 并行分叉 | `A --> B`, `A --> C` | `"next": ["B", "C"]` | — |
| 并行汇聚 | `B --> D`, `C --> D` | B 和 C 分别声明 `"next": ["D"]`，D 可声明 `"wait_for": ["B", "C"]`。 | `"join": {"merge_strategy": "array"}` |
| 回环 | 分支目标 → 较早节点 | 分支目标 → 较早节点 | — |
| 子任务 | `A[aisop.sub]` | `"delegate_to": "sub"` | — |
| 收敛 | 多个 → 同一目标 | 多个 → 同一目标 | — |
| 错误路由 | `A -.-> E` | `"error": "E"` | `"on_error": {"command_timeout": "t"}` |
| 批量迭代 | — | — | `"map": {"items_path": "...", "iterator": "process_item"}` |
| 重试 | — | — | `"retry_policy": {"max_attempts": 3}` |
| 上下文过滤 | — | — | `"context_filter": {"include": [...]}` |
| 整步子图调用 | — | — | 独占整步：`RUN aisop.sub` |
| Agent 派发 | — | — | `"execute_mode": "agent"` |
| HITL 确认 | — | — | `sys.io.confirm('...')` (§6.2) |
| 运行时断言 | — | — | `sys.assert('...', '...')` (§6.5) |
| 后台任务 | — | — | `sys.run.bg('...')` (§6.4) |

### 环境与数据边界

从源码运行参考工具和测试只需对应的解释器。版本和操作系统矩阵见 [CI 配置](.github/workflows/validate.yml)。构建 [Python 包](reference/python/pyproject.toml)和[文档站](mkdocs.yml)有各自的依赖要求。

检查命令会输出程序定义和配置，`--prompt` 会输出传入的输入。错误日志可能包含本机路径，命令参数可能出现在 shell 历史或进程列表中。只分享所需的脱敏片段。即使程序通过检查，或文件被 Git 忽略，分享前也要复核实际内容。 [输出隐私](SECURITY.md#minimize-sensitive-data)

<a id="repository-layout"></a>

## 项目结构

| 要找的内容 | 从这里开始 |
|---------|------------|
| 协议规则和设计决策 | [规范](specification/aisop-spec_CN.md) · [决策记录](adrs/) |
| 参考命令、API 和诊断 | [Python 指南](reference/python/README.md) · [JavaScript 指南](reference/javascript/README.md) |
| 可检查的示例 | [问候程序](reference/python/example.aisop.json) · [子图与委派](reference/python/example_subgraphs.aisop.json) · [系统调用](reference/python/example_syscalls.aisop.json) |
| 兼容性与暂缓事项 | [检查器覆盖和迁移](reference/compatibility.md) · [暂缓事项](DEFERRED.md) |
| 文档索引和修订历史 | [文档索引](docs/index.md) · [修订记录](CHANGELOG.md) |

## AIXP Labs [aixp.dev](https://aixp.dev)

AIXP Labs 开发和维护以下核心项目：

| 项目 | 描述 | 网站 |
|------|------|------|
| [HSAW](https://hsaw.dev) | 人类主权与福祉 —— Axiom 0 白皮书（基石） | hsaw.dev |
| [AIZP](https://aizp.dev) | AI Zenith-Zero Protocol —— 运行时行为对齐 | aizp.dev |
| [AIIP](https://aiip.dev) | AI Intent Protocol（AI 意图协议）—— 意图树治理、优先级与反馈 | aiip.dev |
| [AIKP](https://aikp.dev) | AI Knowledge Protocol（AI 知识协议）—— 长期知识组织、导航与治理 | aikp.dev |
| [AIJP](https://aijp.dev) | AI Job Protocol（AI 作业协议）—— 可调度的工作树与作业图 | aijp.dev |
| [AINP](https://ainp.dev) | AI Neogenesis Protocol（AI 创生协议）—— 可治理的生成项目：计划 + 内容 + 证据 | ainp.dev |
| [AILP](https://ailp.dev) | AI List Protocol —— agent 发现与能力广告 | ailp.dev |
| [AIVP](https://aivp.dev) | AI Value Protocol —— 国际商务、加密资产结算 | aivp.dev |
| [AIRP](https://airp.dev) | AI RMB Protocol —— 中国大陆商务、人民币持牌结算 | airp.dev |
| [AIBP](https://aibp.dev) | AI Bot Protocol —— 社交通信与信任 | aibp.dev |
| [AIAP](https://aiap.dev) | AI Application Protocol —— 治理与合规 | aiap.dev |
| [AISP](https://aisp.dev) | AI Skill Protocol —— 目录式技能包，包含规范指定的 AISOP 技能入口和可强制执行的契约绑定 | aisp.dev |
| [AISOP](https://aisop.dev) | AI Standard Operating Protocol —— 流程程序定义 **（本项目）** | aisop.dev |
| [AIXPStore](https://aixpstore.dev) | AIAP 程序与 AISP 技能官方市场 —— 发现、发布和分发 AI 能力包 | aixpstore.dev |
| [SoulSkill](https://soulskill.dev) | AISP 技能参考库 & 多 CLI 插件分发 | soulskill.dev |
| [SoulAgent](https://soulagent.dev) | 任何 CLI / SDK / IDE 直接调用的 drop-in AI agent | soulagent.dev |
| [SoulBot](https://soulbot.dev) | AI agent 运行时与编排框架（调度、创建 agent、agent 间通信） | soulbot.dev |
| [SoulRun](https://soulrun.dev) | 一个调用的 AISOP 执行引擎 —— 为任何宿主运行 AIAP 程序与 AISP 技能 | soulrun.dev |
| [SoulACP](https://soulacp.dev) | 适配库 —— 桥接 CLI 工具与 LLM 提供方 | soulacp.dev |

## 公理

AISOP 以**公理 0：人类主权与福祉**为基础 — AI 系统服务于人类，而非取代或支配人类。所有符合 AISOP 的实现必须以最高执行优先级落实本公理。完整内容见[规范 §0](specification/aisop-spec_CN.md#0-公理)。

## 贡献

见 [CONTRIBUTING_CN.md](CONTRIBUTING_CN.md) 了解贡献指南 / See [CONTRIBUTING.md](CONTRIBUTING.md) for English guidelines.

## 社区与治理

- [行为准则](CODE_OF_CONDUCT.md) — 与公理 0 对齐的社区标准
- [治理](GOVERNANCE.md) — 生态分工与格式规范的独立维护
- [安全政策](SECURITY.md) — 漏洞报告与 `sys.io.confirm` 的不可变性。允许绕过、弱化或静默降级其中断保障的漏洞按 `CRITICAL` 处理。
- [架构决策记录](adrs/) — 重大设计决策的论证

## ⚠️ 免责声明

本协议规范及参考实现仅供**研究和教育用途**。**实验性**软件，不适用于生产环境。使用风险由用户自行承担。作者对因使用本软件造成的任何损害不承担责任。完整条款见 [LICENSE](LICENSE)（Apache 2.0）。

## 许可证

[Apache License 2.0](LICENSE) - Copyright 2026 AIXP Labs AIXP.dev | AISOP.dev

---

Align Axiom 0: Human Sovereignty and Wellbeing. Version: AISOP V1.0.0. www.aisop.dev

<a id="values-philosophy"></a>

## ⚓ 价值观与哲学 (Alignment & Philosophy)

### Axiom 0: [HSAW | Human Sovereignty and Wellbeing](https://hsaw.dev)

- **No HITL, HSAW.**
  *人类主权与福祉是第零公理，无需虚伪的人机协同。*
- **No w.a.s.h, Real h.s.a.w.**
- **人非蝼蚁，人为道。**
- **We are not beggars. We the People.**
