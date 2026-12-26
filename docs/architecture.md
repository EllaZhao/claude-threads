# threads: architecture

[简体中文](architecture.zh-CN.md) · [README](../README.md) · [Product requirements](product.md)

This document describes the structure, main flows and data boundaries of the mod, for maintainers and reviewers. Implementation details are in the code comments, design reasons in the [decisions](decisions.md) and interface rules in [DESIGN.md](../DESIGN.md).

## 1. Overview

![Components of a session and data shared between sessions](diagrams/architecture.en.svg)

Claude Code loads the mod into each session as one hooks module. There is no separate process. Sessions do not call each other: they exchange data through the shared store, a local file that is read every 5 seconds.

| Term | Meaning |
| --- | --- |
| Thread | One question or request in a conversation. In [Claude Projects](https://code.claude.com/docs/en/claude-projects), the same word means a whole session |
| Main session | The session whose pane lists the thread |
| Started session | A local session that Claude creates for a thread with the `start_session` tool. A subagent, in contrast, works inside the same session |
| Side chat | A branch of a session in the desktop app; it starts with a copy of the threads of the **original session** |
| Mark | The line `[threads] parent=… key=…` that links a started session to its thread |
| Shared store | The `$.store` file of the mod on the local computer, read by every session |
| Note | The one sentence that Claude reports for a thread, or the unreported question at the end of its reply |

## 2. Constraints

| Constraint | Reason |
| --- | --- |
| Claude Code 2.1.299 or later | Earlier versions do not support the [spacing and text sizes](https://code.claude.com/docs/en/plugins/mods/interface) used |
| No network requests, processes, file access or model calls | A mod has the user's permissions and is not sandboxed |
| No build step and no runtime dependencies | The installed code is the reviewed code |
| No changes to tool calls of others | A rewritten call affected the auto-mode review of other calls (decision 6) |
| Errors in the mod do not block a message, a turn or a tool call | The mod is an auxiliary function |

`npm run check` enforces the module boundaries and searches for forbidden calls by name.

## 3. Modules

Dependencies run in one direction: `register.tsx` → `board.ts`, `icons.ts` → `types/index.d.ts`. `register.tsx` and `board.ts` also use `words.ts`, and `board.ts` uses `question.ts`.

| File | Responsibility |
| --- | --- |
| `hooks/register.tsx` | Hooks, storage, timer, report tool, instructions to Claude, rendering |
| `hooks/board.ts` | State model: pure functions without engine calls |
| `hooks/question.ts` | Recognition of a question at the end of a reply |
| `hooks/icons.ts` | Icon paths and colors |
| `hooks/words.ts` | Interface text in Chinese and English; the option `language` in `plugin.json` selects one |
| `types/index.d.ts` | Types of the stored state |
| `tests/` | Tests of the model, and of hooks and rendering on a simulated engine |

- All changes to threads go through `save` in `register.tsx`.
- Functions in `board.ts` return new objects and never modify their input.
- Bookkeeping runs in `quietly`, which records an error instead of throwing it.

## 4. Main flows

### 4.1 Recording and matching

1. `prompt.submit` creates a thread for a message typed by the user. Its initial title is the start of the message without the paths of files attached ahead of the text; a message with files only is named after them. Commands and messages from scripts, other sessions or the system are not recorded.
2. The mod attaches instructions for Claude: the thread's id, other open threads and pending questions. They ask Claude to report a title that names the task with its first tool calls; it replaces the initial title.
3. `session.append` matches the delivered message to its queued thread by text, because the engine provides no common id.

Replies sent from the pane do not trigger the mod's own `prompt.submit` hook. They update the thread directly and carry no instructions. They open with the title and id of the thread; the Chinese and the English form are both recognized, whichever language is selected.

### 4.2 Status model

![Status transitions of a thread](diagrams/status-flow.en.svg)

| Status | Label (English name) | Group | Set by |
| --- | --- | --- | --- |
| `queued` | Queued | In progress | New message or reply from the pane |
| `working` | In progress | In progress | Delivery of the message, or a report |
| `background` | In background | In progress | Report |
| `waiting` | Needs an answer | Needs attention | Report, or an unreported question at the end of a reply |
| `miss` | No result | Needs attention | End, interruption or failure of a turn without a report |
| `done` | Done | Done | Report, or unarchiving |
| `resolved` | Archived | Archived | User only |

The [README](../README.md#interface-labels) lists the labels as the pane shows them. The figure shows the usual path. From any status, a report can set `working`, `background`, `waiting` or `done`, a reply from the pane returns any thread to `queued`, and the user can archive a thread in any status.

When a turn ends normally with a question that was not reported, the thread of that turn is set to `waiting`, even if it was reported as `done` (decision 24). This does not apply while an answer given in the pane still waits to be delivered (decision 26).

Threads stay `working` when a turn ends normally while a subagent is still running. Results from a side chat can also set a status (section 4.5).

### 4.3 Report tool

Claude calls `mcp__threads__report` to change a thread (`id`), join it to another (`into`) or add one (`from` names the thread it was split from). An entry contains a title, a status, a note and up to four options, one of them recommended. Invalid values are ignored, including the status `resolved`.

The result of the call names the threads whose questions were answered in the pane but not yet delivered, and those that were waiting before the turn, and tells Claude not to ask for them again, or else to report the waiting ones once more (decision 26).

### 4.4 Started sessions

1. Claude ends the prompt of the new session with the mark. The hook on `start_session` reads it and links the session to the thread. A later `SendMessage` to that session links it to the thread of the current turn as well.
2. The started session reads the mark from its first prompt and writes its engine state to the shared store.
3. The main session reads the state. While the started session waits, its thread is shown in **Needs attention**.
4. When the app passes reports of started sessions to the main session, the mod tells Claude which threads they belong to.

The waiting state is overlaid when the pane is rendered and does not change the stored status (decision 4). Without a mark, the session is linked to the thread of the current turn and its state is not shown. A started session renews a busy or waiting state every minute. If it stops doing so for 3 minutes, the main session shows it as out of reach and no longer as waiting (decision 21).

### 4.5 Side chats

A side chat writes the status and Claude's note for threads labelled **Needs an answer** or **No result** when it was opened. The original session accepts a result only if the thread has not changed there in the meantime (decision 9). Synchronization is one-way.

### 4.6 Projects

In a project session on the local computer, the mod removes the wrapper that Projects adds around the user's messages. Messages from the coordinator are not recorded as questions; Claude is instructed to create threads for the tasks they contain (decision 12).

## 5. Data and privacy

![Storage locations of typed text and reports](diagrams/data-flow.en.svg)

| Location | Content | Retention |
| --- | --- | --- |
| Session transcript | Threads: title, status, note, options, first 240 characters of each message, linked sessions | Same as the transcript |
| `~/.claude/plugins/store/`, side chat | Session and thread ids, status, note, time | 30 days; older entries are removed at the first write of a session |
| `~/.claude/plugins/store/`, started session | Session ids, key, engine state, type of wait, time | 30 days; older entries are removed at the first write of a session |
| Memory of the session | Unsent reply, state of the pane, diagnostics | Until the session ends |

- Text typed by the user is never copied to the shared store. Claude's note may repeat parts of it.
- The mod sends nothing over the network. Its instructions and tool results are part of the conversation with Claude.
- Above 50 threads, finished and archived ones are removed in order of creation. Open threads and threads with a waiting started session are never removed.
- Stored values carry a version (`board-1`). Raising it discards the threads of existing sessions, so new fields are added as optional.

## 6. Hooks and calls

| Hook | Purpose |
| --- | --- |
| `session.start`, `session.attach`, `session.state`, `session.end` | Register the command, tool and timer; open the pane; track the engine state |
| `prompt.submit`, `session.append` | Record and match messages |
| `turn.start`, `turn.complete` | Start threads and mark missing results |
| `tool.call` on `start_session`, `SendMessage`, `send_message` | Link started sessions; read-only |
| `tool.run` on `mcp__threads__report` | Apply reports |
| `command.run` on `/threads` | Open the pane |
| `ui.render` | Draw the pane and the report card |

**Open session** calls the app's `open_session_in` tool (decision 17). Options, replies, **Request result** and **Archive session** submit a message in the user's name, and only after a click or Enter. **Archive session** asks Claude to check first that the session's changes are committed and pushed and its worktrees and branches cleaned up, and otherwise to list what is left (decision 23). Thread titles are passed to Claude as labels, not as instructions.

## 7. Verification

| Check | Scope |
| --- | --- |
| `claude plugin test .` | State model, hooks, storage, timer and rendering on a simulated engine |
| `claude plugin validate .` | Manifest, hooks and types |
| `npm run check` | Both of the above and the repository checks listed in [AGENTS.md](../AGENTS.md#4-before-a-commit) |
| `report` with `diagnostics: true` | State of the mod in a running session |

Automated tests do not cover the appearance in the running app. See [Not yet verified](../README.md#not-yet-verified).
