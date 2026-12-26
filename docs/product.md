# threads: product requirements

[简体中文](product.zh-CN.md) · [README](../README.md) · [Architecture](architecture.md)

## 1. Background

Claude Code organizes work by session and by step. It has no list of the questions inside one conversation, which causes four problems:

| Problem | Effect |
| --- | --- |
| Answers and open questions scroll out of view | Requests without a clear answer are missed |
| One reply contains several decisions | Only the first one is answered |
| A started session stops for approval | The main conversation gives no indication |
| A question is settled in a side chat | It still appears open in the original conversation |

**Target users:** engineers who handle several unrelated questions in one conversation, delegate some of them to other sessions, or use side chats. The mod offers little for a single task at a time.

## 2. Goals and non-goals

**Goals**

- Show the status and result of every question in a conversation.
- Make every pending decision visible and answerable in one step.
- Expose missing results instead of hiding them.
- Require no action beyond normal use of the conversation.

**Non-goals**

- Approving or answering on behalf of the user.
- Deciding when to start a session or which model to use. A [dispatch prompt](dispatch-prompt.md) can set this for one conversation.
- A board across conversations or projects.
- Linking cloud or SSH sessions.

## 3. Core flow

![Responsibilities of the engineer, the mod and the AI](diagrams/core-flow.en.svg)

| Role | Responsibility |
| --- | --- |
| Engineer (the user) | Submits questions, decides, approves, reviews results |
| threads mod | Records questions, updates the list, raises alerts by fixed rules |
| AI, foreground (main session) | Matches messages to questions, processes them, reports, starts sessions |
| AI, background (started sessions) | Executes delegated tasks and returns the result of each turn |

### Alerts

The labels are given by their English names; the README lists the [labels in the interface](../README.md#interface-labels).

| Condition | Label | Handled in |
| --- | --- | --- |
| Claude requests a decision, or ends its reply with a question it did not report | Needs an answer | The pane or the main prompt box |
| A turn ended, was interrupted or failed without a report | No result | The pane |
| A started session requires approval or an answer | Needs approval, Needs an answer | The started session |

An alert moves the thread to the top of the pane and updates the count in the status bar. All other changes update the list only. There is no system notification and no sound, and a closed pane does not reopen by itself.

## 4. Requirements

| ID | Requirement | Acceptance criterion |
| --- | --- | --- |
| R1 | Record every message typed by the user as a thread | The message appears in the pane when it is sent |
| R2 | Report a status and a result in every turn | After the turn, the thread is **Done**, **Needs an answer**, **In background** or **No result**, unless a subagent is still running |
| R3 | One decision per thread | A reply with two decisions produces two threads labelled **Needs an answer** |
| R4 | Answer from the list | Selecting an option sends it and moves the thread out of **Needs attention**, unless a started session of that thread is also waiting |
| R5 | Show waiting sessions | The thread moves to **Needs attention** within about 5 seconds, without a turn in the main conversation |
| R6 | Synchronize side chats | A thread labelled **Needs an answer** or **No result** shows the result from the side chat in the original pane, unless it has changed there in the meantime |
| R7 | Keep typed text local to its session | The shared store contains no text typed by the user and no conversation text from started sessions |
| R8 | Request a missing result | **Request result** asks Claude for the result and moves the thread to **In progress** |
| R9 | Leave archiving to the user | Only the user archives a thread or restores it; a report cannot |
| R10 | Keep threads with the conversation | Resuming a session restores its threads |
| R11 | Never block the conversation | An error in the mod does not stop a message, a turn or a tool call |

## 5. Related features

| | Unit tracked | Scope |
| --- | --- | --- |
| threads | Question or decision | One conversation, its started sessions and side chats |
| [Task list](https://code.claude.com/docs/en/interactive-mode#task-list) | Step in Claude's plan | One session |
| [Agent view](https://code.claude.com/docs/en/agent-view) | Background session | All background sessions on the computer |
| [Projects](https://code.claude.com/docs/en/claude-projects) | Session for a task | One project |

The features can be combined. In a project session that runs on the local computer, the mod tracks the questions inside that session.

## 6. Risks and open questions

| Risk | Current handling |
| --- | --- |
| Claude reports a wrong status or none | Missing reports are marked, and an unreported question at the end of a reply is recognized; how often a status is wrong has not been measured |
| Claude omits the line that links a started session | The session is listed, but its waiting state is not shown |
| Instructions add at least 1,390 characters to each message | Whether they can be shortened further without losing accuracy is open |
| Behavior in the running app is only partly confirmed | See [Not yet verified](../README.md#not-yet-verified) |

The mod collects no usage data, so the requirements are checked by tests and by hand. The reasons behind the design are in the [decisions](decisions.md).
