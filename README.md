# threads

A Claude Code mod that tracks every question in a conversation in a side pane, with its status, its result and any pending decision.

[简体中文](README.zh-CN.md) · [Product requirements](docs/product.md) · [Architecture](docs/architecture.md)

<img src="docs/images/pane.en.svg" width="460" alt="Illustration of the Threads pane: two threads need attention, one is running in the background, one is done">

*Illustration, not a screenshot. The interface is in Chinese unless [English is selected](#language).*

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
| Request a missing result | Select **Request result** |
| Handle a waiting session | Select **Open session**, then approve or answer in that session |
| Close a thread | Open it and select **Archive** |

To use one conversation only for dispatching work to other sessions, see the [dispatch prompt](docs/dispatch-prompt.md).

### Language

The interface is in Chinese by default. To use English, run this in a shell and restart Claude Code, or set the option with `/plugin configure threads@claude-threads` in a terminal session:

```bash
echo '{"language":"English"}' | claude plugin configure threads@claude-threads --values-stdin
```

Titles and notes are written by Claude in the language of the conversation. Notes that the mod has already added to a thread keep their language.

### Interface labels

The English interface and the documents use the English names below.

| Label | English name | Meaning | Group |
| --- | --- | --- | --- |
| 待回答 | Needs an answer | Waiting for an answer | 待处理 (Needs attention) |
| 待授权 | Needs approval | A started session is waiting for approval | 待处理 (Needs attention) |
| 无结果 | No result | The turn ended without a report | 待处理 (Needs attention) |
| 排队中 | Queued | Not yet passed to Claude | 进行中 (In progress) |
| 进行中 | In progress | Claude is working on it | 进行中 (In progress) |
| 后台运行 | In background | Work continues after the turn | 进行中 (In progress) |
| 已完成 | Done | A result was reported | 已完成 (Done) |
| 已归档 | Archived | Archived by hand | 已归档 (Archived) |

Buttons: 查看 (View), 询问结果 (Request result), 打开子会话 (Open session), 在对话中查看 (Show in conversation), 归档 (Archive), 取消归档 (Unarchive), 归档会话 (Archive session), 返回 (Back), 发送 (Send).

## Data and privacy

- The mod makes no network request and starts no program.
- The session transcript keeps thread titles, statuses, notes and the first 240 characters of each message.
- `~/.claude/plugins/store/` holds what sessions share: ids, statuses, times and, for side chats, Claude's note. Typed text is never copied there, but Claude's note may repeat parts of it.
- Each message carries at least 1,700 additional characters of instructions, more with other open threads. They count toward token usage.

Details: [data and privacy](docs/architecture.md#5-data-and-privacy).

## Limitations

- Alerts appear only in the pane and the status bar. There is no system notification and no sound.
- Statuses come from Claude and can be wrong or missing. Outside auto mode, the tool `mcp__threads__report` may need approval.
- Only local sessions that Claude starts from the main conversation in the desktop app are linked. Cloud and SSH sessions are not.
- A started session that is killed while it works or waits is shown as out of reach only after about 3 minutes. One that runs version 1.4.7 or earlier of the mod keeps its last state.
- Side chats synchronize one way, to the original conversation, and only for threads labelled **Needs an answer** or **No result** when the side chat was opened.
- When a reply is sent from the pane over Remote Control, Claude cannot start a session in that turn. Use the main prompt box instead.
- Above 50 threads, the earliest finished and archived ones are removed.

## Not yet verified

Covered by automated tests, but not confirmed in the running app:

- Desktop app: appearance of the **Needs approval** row, the **Open session** button, list buttons, pane resizing and side chat results.
- English interface: appearance of the longer labels in a narrow pane.
- Started sessions: detection of a killed session, and that a session waiting for approval is not taken for one.
- Mobile: message recording, cards in the conversation and jumping to a message.
- Claude Projects: tasks passed on by the coordinator.

The VS Code extension has not been tested at all.

## Contributing

`npm run check` must pass before a commit. See the [repository rules](AGENTS.md), the [git workflow](docs/git-workflow.md) and the [decisions](docs/decisions.md).

## License

[MIT](LICENSE). Icons are from [Lucide](https://lucide.dev) (ISC), some derived from Feather (MIT); see [LICENSE-lucide.txt](LICENSE-lucide.txt).
