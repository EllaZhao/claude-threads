# threads：架构

[English](architecture.md) · [README](../README.zh-CN.md) · [产品需求](product.zh-CN.md)

本文面向维护者和审查者，说明 mod 的结构、主要流程和数据边界。实现细节见代码注释，设计依据见[决策记录](decisions.md)，界面规范见 [DESIGN.md](../DESIGN.md)。

## 1. 概览

![会话的组成部分与会话间共享的数据](diagrams/architecture.zh.svg)

Claude Code 在每个会话中将 mod 作为一个 hook 模块加载，没有独立进程。会话之间不直接调用，仅通过 shared store（每 5 秒读取一次的本机文件）交换数据。

| 术语 | 含义 |
| --- | --- |
| Thread（问题） | 对话中的一个问题或请求。在 [Claude Projects](https://code.claude.com/docs/en/claude-projects) 中，该词指整个会话 |
| 主会话 | 面板中列出该问题的会话 |
| 子会话 | Claude 通过 `start_session` 工具为某个问题创建的本地会话。Subagent 则在同一会话内运行 |
| Side chat | 桌面应用中的会话分支，启动时复制**原会话**的问题列表 |
| Mark | 用于关联子会话与问题的文本行：`[threads] parent=… key=…` |
| Shared store | mod 在本机的 `$.store` 文件，供所有会话读取 |
| 说明 | Claude 为问题报告的一句话，或回复末尾未报告的提问 |

## 2. 约束

| 约束 | 原因 |
| --- | --- |
| Claude Code 2.1.299 或更高版本 | 早期版本不支持所用的[间距和字号](https://code.claude.com/docs/en/plugins/mods/interface) |
| 不发起网络请求，不启动进程、访问文件或调用模型 | mod 具有用户权限，且不在沙箱中运行 |
| 无构建步骤，无运行时依赖 | 确保安装的代码与审查的代码一致 |
| 不修改其他工具调用 | 改写调用曾影响同一消息中其他调用的 auto mode 审查（决策 6） |
| mod 出错时不阻断消息、轮次或工具调用 | mod 仅提供辅助功能 |

`npm run check` 强制执行模块边界，并按名称检索禁用的调用。

## 3. 模块

依赖为单向：`register.tsx` → `board.ts`、`icons.ts` → `types/index.d.ts`。`register.tsx` 和 `board.ts` 还使用 `words.ts`，`board.ts` 还使用 `question.ts`。

| 文件 | 职责 |
| --- | --- |
| `hooks/register.tsx` | Hook、存储、timer、`report` 工具、给 Claude 的指令、界面渲染 |
| `hooks/board.ts` | 状态模型：纯函数，不调用引擎 |
| `hooks/question.ts` | 识别回复末尾的提问 |
| `hooks/icons.ts` | 图标路径与颜色 |
| `hooks/words.ts` | 中文和英文的界面文字，由 `plugin.json` 中的 `language` 选项选定 |
| `types/index.d.ts` | 存储状态的类型定义 |
| `tests/` | 状态模型测试，以及基于模拟引擎的 hook 与渲染测试 |

- 问题的所有变更均通过 `register.tsx` 中的 `save` 写入。
- `board.ts` 中的函数返回新对象，不修改输入。
- 记录操作在 `quietly` 中执行，出错时仅记录错误，不向外抛出。

## 4. 主要流程

### 4.1 记录与匹配

1. `prompt.submit` 为用户输入的消息创建问题。初始标题取消息开头，并去除正文之前的附件路径；仅含附件时使用文件名。命令以及来自脚本、其他会话和系统的消息不予记录。
2. mod 附加给 Claude 的指令，包括问题编号、其他未完成的问题和待回答的提问。指令要求 Claude 随第一批工具调用报告概括任务的标题，以替换初始标题。
3. 引擎不提供统一编号，因此由 `session.append` 根据文本将送达的消息与排队中的问题匹配。

从面板发送的回复不会触发 mod 自身的 `prompt.submit` hook，因此直接更新问题，且不附带指令。回复以问题的标题和编号开头；无论选用哪种语言，中文和英文两种格式均可识别。

### 4.2 状态模型

![问题的状态流转](diagrams/status-flow.zh.svg)

| 状态 | 标签 | 分组 | 设置方 |
| --- | --- | --- | --- |
| `queued` | 排队中 | 进行中 | 新消息或面板回复 |
| `working` | 进行中 | 进行中 | 消息送达，或 Claude 报告 |
| `background` | 后台运行 | 进行中 | Claude 报告 |
| `waiting` | 待回答 | 待处理 | Claude 报告，或回复末尾有未报告的提问 |
| `miss` | 无结果 | 待处理 | 一轮结束、中断或出错，且未报告 |
| `done` | 已完成 | 已完成 | Claude 报告，或取消归档 |
| `resolved` | 已归档 | 已归档 | 仅限用户 |

图中为常规路径。报告可从任意状态设置 `working`、`background`、`waiting` 或 `done`，从面板回复会使任意问题回到 `queued`，用户可在任意状态下归档。

一轮正常结束且回复末尾有未报告的提问时，该轮对应的问题设为 `waiting`，已报告为 `done` 的也不例外（决策 24）。面板中的回答尚未送达 Claude 时，不作此处理（决策 26）。

一轮正常结束且 subagent 仍在运行时，问题保持 `working`。Side chat 的结果也可更新状态（见 4.5 节）。

### 4.3 `report` 工具

Claude 调用 `mcp__threads__report` 更新问题（`id`）、将其并入另一问题（`into`）或新增问题（`from` 指明其拆分来源）。每个条目包含标题、状态、说明和最多四个选项，其中一项可标为推荐。无效值会被忽略，包括 `resolved` 状态。

调用结果会列出已在面板中回答但尚未送达的问题，以及本轮之前已在等待回答的问题，并告知 Claude 不要重复提问；确需再次提问时，应将后者重新报告为 `waiting`（决策 26）。

### 4.4 子会话

1. Claude 在新会话的 prompt 末尾写入 mark，`start_session` hook 读取 mark 并将会话关联至问题。后续通过 `SendMessage` 向该会话发送消息时，也会将其关联至当前轮次的问题。
2. 子会话从首条 prompt 中读取 mark，并将其引擎状态写入 shared store。
3. 主会话读取该状态；子会话等待期间，对应问题显示在「待处理」中。
4. 应用将子会话的报告转交主会话时，mod 告知 Claude 这些报告所属的问题。

等待状态仅在渲染面板时叠加，不改变已存储的状态（决策 4）。缺少 mark 时，会话关联至当前轮次的问题，且不显示其状态。子会话每分钟更新一次执行或等待状态；若 3 分钟未更新，主会话将其显示为「已失联」，不再视为等待（决策 21）。

### 4.5 Side chat

对于打开时处于「待回答」或「无结果」的问题，Side chat 写入其状态和 Claude 的说明。仅当原会话中的问题在此期间未发生变化时，原会话才接受该结果（决策 9）。同步为单向。

### 4.6 Projects

在本机运行的项目会话中，mod 移除 Projects 在用户消息外添加的封装。Coordinator 的消息不记录为问题，由 Claude 按指令为其中的任务创建问题（决策 12）。

## 5. 数据与隐私

![输入原文与报告的存储位置](diagrams/data-flow.zh.svg)

| 位置 | 内容 | 保留时间 |
| --- | --- | --- |
| 会话记录 | 问题的标题、状态、说明、选项、每条消息的前 240 个字符、关联的会话 | 与会话记录一致 |
| `~/.claude/plugins/store/`，Side chat | 会话与问题编号、状态、说明、时间 | 30 天；过期条目在会话首次写入时清除 |
| `~/.claude/plugins/store/`，子会话 | 会话编号、键、引擎状态、等待类型、时间 | 30 天；过期条目在会话首次写入时清除 |
| 会话内存 | 未发送的回复、面板状态、诊断信息 | 会话结束即清除 |

- 用户输入的原文不会复制到 shared store，但 Claude 的说明可能复述其中的内容。
- mod 不通过网络发送数据；其指令和工具结果属于与 Claude 的对话内容。
- 问题超过 50 个时，按创建顺序移除已完成和已归档的问题；未完成的问题，以及子会话处于等待状态的问题，不会被移除。
- 存储值带有版本号（`board-1`）。提升版本号会丢弃现有会话的问题，因此新增字段均为可选。

## 6. Hook 与调用

| Hook | 用途 |
| --- | --- |
| `session.start`、`session.attach`、`session.state`、`session.end` | 注册命令、工具和 timer，打开面板，跟踪引擎状态 |
| `prompt.submit`、`session.append` | 记录并匹配消息 |
| `turn.start`、`turn.complete` | 开始处理问题，标记缺失的结果 |
| `tool.call`：`start_session`、`SendMessage`、`send_message` | 关联子会话，只读 |
| `tool.run`：`mcp__threads__report` | 应用报告 |
| `command.run`：`/threads` | 打开面板 |
| `ui.render` | 渲染面板和报告卡片 |

「打开子会话」调用应用的 `open_session_in` 工具（决策 17）。选项、回复、「询问结果」和「归档会话」以用户名义提交消息，且仅在点击或按下 Enter 后执行。「归档会话」要求 Claude 先核对该会话的改动已提交并推送、工作树和分支已清理，否则仅列出未完成的项（决策 23）。问题标题以标签形式传递给 Claude，不作为指令。

## 7. 验证

| 检查 | 范围 |
| --- | --- |
| `claude plugin test .` | 基于模拟引擎的状态模型、hook、存储、timer 和渲染 |
| `claude plugin validate .` | 清单、hook 和类型 |
| `npm run check` | 上述两项，以及 [AGENTS.md](../AGENTS.md#4-before-a-commit) 所列的仓库检查 |
| `report`（`diagnostics: true`） | 运行中会话的 mod 状态 |

自动化测试不覆盖实际应用中的显示效果，见[尚未验证](../README.zh-CN.md#尚未验证)。
