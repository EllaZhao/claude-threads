# threads

A Claude Code mod that tracks every question in a conversation in a side pane, with its status, its result and any pending decision.

[简体中文](README.zh-CN.md) · [Product requirements](docs/product.md) · [Architecture](docs/architecture.md)

<img src="docs/images/pane.en.svg" width="460" alt="Illustration of the Threads pane: two threads need attention, one is running in the background, one is done">

*Illustration, not a screenshot. The interface is in Chinese only; see [Interface labels](#interface-labels).*

## Overview

Long conversations mix several questions. Answers scroll out of view, one of two decisions in a reply is missed, and a separate session waits for approval unnoticed. `threads` keeps one entry, a **thread**, for each question and lists those that need attention first.

- **Tracking:** each message becomes a thread; Claude reports a title, a status and a one-sentence note.
- **Decisions:** one thread per decision, with Claude's options as buttons.
- **Missing results:** a thread without a report at the end of a turn is marked as having no result.
- **Other sessions:** the pane shows when a session started for a thread is waiting, and takes over answers given in a side chat (a branch of the conversation in the desktop app).

![Responsibilities of the engineer, the mod and the AI](docs/diagrams/core-flow.en.svg)

## Installation

Requires Claude Code 2.1.299 or later. In a Claude Code terminal session:

```text
/plugin install threads --marketplace EllaZhao/claude-threads
```

Or from a shell:

```bash
claude plugin install threads --marketplace EllaZhao/claude-threads
```

Run `/reload-plugins` in sessions that are already open. To update, disable or remove the mod, use `claude plugin update`, `disable` or `uninstall` with `threads@claude-threads`.

Mods run in the terminal, the Code tab of the desktop app and the VS Code extension ([supported environments](https://code.claude.com/docs/en/plugins/mods/overview#where-mods-run)). A mod has the permissions of the current user and is not sandboxed.

## Usage

| Task | Action |
| --- | --- |
| Open the pane | It opens with the first message; `/threads` opens it again |
| Answer a decision | Select an option in the list, or open the thread and reply; an answer in the main prompt box also works |
| Request a missing result | Select 询问结果 |
| Handle a waiting session | Select 打开子会话, then approve or answer in that session |
| Close a thread | Open it and select 归档 |

To use one conversation only for dispatching work to other sessions, see the [dispatch prompt](docs/dispatch-prompt.md).

### Interface labels

| Label | Meaning | Group |
| --- | --- | --- |
| 待回答 | Waiting for an answer | 待处理 (needs attention) |
| 待授权 | A started session is waiting for approval | 待处理 (needs attention) |
| 无结果 | The turn ended without a report | 待处理 (needs attention) |
| 排队中 | Not yet passed to Claude | 进行中 (in progress) |
| 进行中 | Claude is working on it | 进行中 (in progress) |
| 后台运行 | Work continues after the turn | 进行中 (in progress) |
| 已完成 | A result was reported | 已完成 (done) |
| 已归档 | Archived by hand | 已归档 (archived) |

Buttons: 查看 (view), 询问结果 (request the result), 打开子会话 (open the started session), 在对话中查看 (show in the conversation), 归档 (archive), 取消归档 (unarchive), 归档会话 (archive the session), 返回 (back), 发送 (send).

## Data and privacy

- The mod makes no network request and starts no program.
- The session transcript keeps thread titles, statuses, notes and the first 240 characters of each message.
- `~/.claude/plugins/store/` holds what sessions share: ids, statuses, times and, for side chats, Claude's note. Typed text is never copied there, but Claude's note may repeat parts of it.
- Each message carries at least 1,700 additional characters of instructions, more with other open threads. They count toward token usage.

Details: [data and privacy](docs/architecture.md#5-data-and-privacy).

## Limitations

- The interface is in Chinese only.
- Alerts appear only in the pane and the status bar. There is no system notification and no sound.
- Statuses come from Claude and can be wrong or missing. Outside auto mode, the tool `mcp__threads__report` may need approval.
- Only local sessions that Claude starts from the main conversation in the desktop app are linked. Cloud and SSH sessions are not.
- A started session that is killed keeps its last state until its thread is archived or the session is opened again.
- Side chats synchronize one way, to the original conversation, and only for threads that were 待回答 or 无结果 when the side chat was opened.
- When a reply is sent from the pane over Remote Control, Claude cannot start a session in that turn. Use the main prompt box instead.
- Above 50 threads, the earliest finished and archived ones are removed.

## Not yet verified

Covered by automated tests, but not confirmed in the running app:

- Desktop app: appearance of the 待授权 row, the 打开子会话 button, list buttons, pane resizing and side chat results.
- Mobile: message recording, cards in the conversation and jumping to a message.
- Claude Projects: tasks passed on by the coordinator.

The VS Code extension has not been tested at all.

## Contributing

`npm run check` must pass before a commit. See the [repository rules](AGENTS.md), the [git workflow](docs/git-workflow.md) and the [decisions](docs/decisions.md).

## License

[MIT](LICENSE). Icons are from [Lucide](https://lucide.dev) (ISC), some derived from Feather (MIT); see [LICENSE-lucide.txt](LICENSE-lucide.txt).
