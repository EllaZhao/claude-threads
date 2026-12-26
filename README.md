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

The documents use the names of the English interface:

| Label | Meaning | Group |
| --- | --- | --- |
| Needs an answer | Waiting for an answer | Needs attention |
| Needs approval | A started session is waiting for approval | Needs attention |
| No result | The turn ended without a report | Needs attention |
| Queued | Not yet passed to Claude | In progress |
| In progress | Claude is working on it | In progress |
| In background | Work continues after the turn | In progress |
| Done | A result was reported | Done |
| Archived | Archived by hand | Archived |

Buttons: View, Request result, Open session, Show in conversation, Archive, Unarchive, Archive session, Back, Send.

## Data and privacy

- The mod makes no network request and starts no program.
- The session transcript keeps thread titles, statuses, notes and the first 240 characters of each message.
- `~/.claude/plugins/store/` holds what sessions share: ids, statuses, times and, for side chats, Claude's note, which can be the question at the end of its reply. Typed text is never copied there, but Claude's note may repeat parts of it.
- Each message carries at least 1,390 additional characters of instructions, more with other open threads. They count toward token usage.

Details: [data and privacy](docs/architecture.md#5-data-and-privacy).

## Limitations

- Alerts appear only in the pane and the status bar. There is no system notification and no sound.
- Statuses come from Claude and can be wrong or missing. A question that Claude did not report is recognized only in the last line of a reply, and not while an answer given in the pane still waits to be delivered. Outside auto mode, the tool `mcp__threads__report` may need approval; to allow it without asking, add `"mcp__threads__report"` to `permissions.allow` in `~/.claude/settings.json`.
- Only local sessions that Claude starts from the main conversation in the desktop app are linked. Cloud and SSH sessions are not.
- A started session that is killed while it works or waits is shown as out of reach only after about 3 minutes. One that runs version 1.4.7 or earlier of the mod keeps its last state.
- Side chats synchronize one way, to the original conversation, and only for threads labelled **Needs an answer** or **No result** when the side chat was opened.
- When a reply is sent from the pane over Remote Control, Claude cannot start a session in that turn. Use the main prompt box instead.
- Above 50 threads, the earliest finished and archived ones are removed.

## Not yet verified

Covered by automated tests, but not confirmed in the running app:

- Desktop app: the status bar alert for an unreported question at the end of a reply; whether Claude refrains from asking again what was asked or answered in the pane; the **Request result** button and the **View** button in the conversation; whether Claude checks for unpushed work and leftover worktrees after **Archive session**.
- Mobile: message recording, cards in the conversation and jumping to a message.
- Claude Projects: tasks passed on by the coordinator.

The VS Code extension has not been tested at all.

## Contributing

`npm run check` must pass before a commit. See the [repository rules](AGENTS.md), the [git workflow](docs/git-workflow.md) and the [decisions](docs/decisions.md).

## License

[MIT](LICENSE). Icons are from [Lucide](https://lucide.dev) (ISC), some derived from Feather (MIT); see [LICENSE-lucide.txt](LICENSE-lucide.txt).
