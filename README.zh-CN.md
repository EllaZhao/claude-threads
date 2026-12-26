# threads

Claude Code mod，在侧边面板中跟踪对话里的每个问题，显示其状态、结果和待决策事项。

[English](README.md) · [产品需求](docs/product.zh-CN.md) · [架构](docs/architecture.zh-CN.md)

<img src="docs/images/pane.zh.svg" width="460" alt="Threads 面板示意图：两个问题待处理，一个后台运行，一个已完成">

*示意图，非实际截图。界面默认为中文，可[改为英文](#语言)。*

## 概述

长对话常同时包含多个问题：回答被后续消息淹没，同一回复中的第二项决策被遗漏，独立会话等待授权却无人察觉。`threads` 为每个问题建立一条记录（**thread**），并将需要处理的问题置顶。

- **跟踪：** 每条消息对应一个问题，由 Claude 报告标题、状态和一句话说明。
- **决策：** 一个问题只对应一项决策，Claude 提供的选项以按钮呈现。
- **缺失结果：** 一轮结束时未报告的问题标记为「无结果」。
- **其他会话：** 面板显示子会话的等待状态，并同步 Side chat（桌面应用中的对话分支）中给出的答案。

![工程师、mod 与 AI 的职责分工](docs/diagrams/core-flow.zh.svg)

## 安装

要求 Claude Code 2.1.299 或更高版本。在 Claude Code 终端会话中运行：

```text
/plugin install threads --marketplace EllaZhao/claude-threads
```

或在 shell 中运行：

```bash
claude plugin install threads --marketplace EllaZhao/claude-threads
```

已打开的会话需运行 `/reload-plugins`。更新、停用或卸载时，对 `threads@claude-threads` 执行 `claude plugin update`、`disable` 或 `uninstall`。

mod 可在终端、桌面应用的 Code 标签页和 VS Code 扩展中运行（[支持的环境](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run)）。mod 具有当前用户的权限，不在沙箱中运行。

## 使用

| 任务 | 操作 |
| --- | --- |
| 打开面板 | 发送第一条消息时自动打开；关闭后通过 `/threads` 重新打开 |
| 答复待决策事项 | 在列表中选择选项，或进入详情页回复；也可在主输入框中答复 |
| 获取缺失的结果 | 选择「询问结果」 |
| 处理等待中的子会话 | 选择「打开子会话」，在该会话中授权或回答 |
| 关闭问题 | 进入详情页，选择「归档」 |

如需将某个对话专门用于向其他会话分派任务，参见[分派 prompt](docs/dispatch-prompt.zh-CN.md)。

### 语言

界面默认为中文。如需使用英文，在 shell 中运行以下命令并重启 Claude Code，或在终端会话中通过 `/plugin configure threads@claude-threads` 设置：

```bash
echo '{"language":"English"}' | claude plugin configure threads@claude-threads --values-stdin
```

标题和说明由 Claude 以对话所用的语言撰写。mod 已写入问题的说明保留原来的语言。

### 界面标签

| 标签 | 含义 | 分组 |
| --- | --- | --- |
| 待回答 | 等待答复 | 待处理 |
| 待授权 | 子会话等待授权 | 待处理 |
| 无结果 | 本轮结束但未报告 | 待处理 |
| 排队中 | 尚未交由 Claude 处理 | 进行中 |
| 进行中 | Claude 正在处理 | 进行中 |
| 后台运行 | 本轮结束后仍在执行 | 进行中 |
| 已完成 | 已报告结果 | 已完成 |
| 已归档 | 已手动归档 | 已归档 |

按钮：查看、询问结果、打开子会话、在对话中查看、归档、取消归档、归档会话、返回、发送。

## 数据与隐私

- mod 不发起网络请求，不启动其他程序。
- 会话记录中保存问题的标题、状态、说明，以及每条消息的前 240 个字符。
- `~/.claude/plugins/store/` 保存会话间共享的数据：编号、状态、时间，以及 Side chat 中 Claude 的说明（可能是其回复末尾的提问）。用户输入的原文不会写入该目录，但 Claude 的说明可能复述其中的内容。
- 每条消息附带至少 1,390 个字符的指令，随其他未完成的问题增加，计入 token 用量。

详见[数据与隐私](docs/architecture.zh-CN.md#5-数据与隐私)。

## 限制

- 提醒仅出现在面板和状态栏中，不发送系统通知，也不播放声音。
- 状态由 Claude 报告，可能有误或缺失。Claude 未报告的提问仅在位于回复最后一行时才能识别；面板中的回答尚未送达 Claude 时不识别。非 auto mode 下，调用 `mcp__threads__report` 工具可能需要授权；如需免除确认，将 `"mcp__threads__report"` 加入 `~/.claude/settings.json` 的 `permissions.allow`。
- 仅关联 Claude 在桌面应用的主对话中创建的本地子会话，不支持云端和 SSH 会话。
- 子会话在执行或等待时被强制终止，约 3 分钟后才显示为「已失联」。使用 1.4.7 或更早版本 mod 的子会话会保留最后的状态。
- Side chat 仅向原对话单向同步，且仅限其打开时处于「待回答」或「无结果」状态的问题。
- 通过 Remote Control 从面板发送回复时，Claude 在该轮中无法创建子会话，需改用主输入框。
- 问题超过 50 个时，移除最早的已完成和已归档问题。

## 尚未验证

以下内容已有自动化测试，但未在实际应用中确认：

- 桌面应用：回复末尾未报告的提问在状态栏中的提醒；Claude 是否不再重复已在面板中提出或回答的问题；「询问结果」按钮和对话中的「查看」按钮；选择「归档会话」后，Claude 是否核对未推送的改动和遗留的工作树。
- 移动端：消息记录、对话中的卡片和消息跳转。
- Claude Projects：coordinator 转交的任务。

VS Code 扩展未经任何测试。

## 参与贡献

提交前须通过 `npm run check`。参见[仓库规范](AGENTS.md)、[Git 工作流](docs/git-workflow.md)和[决策记录](docs/decisions.md)。

## 许可证

[MIT](LICENSE)。图标来自 [Lucide](https://lucide.dev)（ISC），部分衍生自 Feather（MIT），见 [LICENSE-lucide.txt](LICENSE-lucide.txt)。
