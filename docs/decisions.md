# Decisions

Why the mod is the way it is, by number. Numbers are permanent: never reuse, renumber or delete one. If a decision changes, add a new one and mark the old `Replaced by #N`. The current behaviour is described in the [architecture](architecture.md); this file is for the reasons.

Status: **In force**, **Tentative** (may change while working on it; record the change here), **Replaced by #N**. An empty cell means: version not recorded (Since), or no cost known (Cost).

| # | Status | Since | Decision | Reason | Cost |
| --- | --- | --- | --- | --- | --- |
| 1 | In force | | Claude reports the status of each thread. The mod does not work it out from the text. | Whether a message answers an open question cannot be told reliably from its words. | Each message carries at least 1,700 characters of instructions, and Claude can judge wrongly. |
| 2 | In force | | A thread still 进行中 when the turn ends turns into 无结果, under 待处理. | A missing report should be visible, not hidden. | A thread Claude did finish shows a gap when it forgot to report. |
| 3 | In force | 1.4.4 | A waiting thread holds one decision. | The second of two questions in one reply gets forgotten. | More rows, and Claude has to split them. |
| 4 | In force | 1.4.0 | Whether a started session waits on the user comes from that session's engine. It is laid over the thread's status and never stored as it. | While a permission dialog is open, no turn runs that could report it. When the session goes on, the thread falls back to what it was. | Two sources for one row. A session that was killed leaves its last state behind. |
| 5 | In force | 1.3.0 | The shared store holds no words the user typed. From a started session it holds no conversation text. | Pass on only what the pane needs. | The pane cannot show what a started session asks. |
| 6 | In force | 1.4.0 | Claude writes the mark that ties a started session to its thread. The hook on `start_session` only watches. | When a hook rewrote the call, other tool calls in the same message lost auto mode's review and had to be sent again (seen once in the desktop app, with an unchanged call as control). | Claude can leave the mark out. The session is then listed, without its waiting state. |
| 7 | In force | | No render hook on the rows of the user's messages. | With one, the desktop app (2.1.321) did not show messages sent while Claude was working. | No status under the message itself. |
| 8 | In force | 1.3.0 | Sessions read the shared store every 5 seconds, and only while something can arrive. | One session has no event for what another one wrote. | Up to about 5 seconds of delay. |
| 9 | In force | 1.3.0 | A side chat passes results to the original session only, and only for threads that were 待回答 or 无结果 when it was opened. A later change in the original session wins. | Both sessions number new threads on their own, so only threads that existed at the branch can be matched. | New questions in a side chat stay there. |
| 10 | In force | | The threads are kept in the session's transcript. | They come back when the session is resumed, and a side chat starts with a copy. | Everything has an upper limit, so that the transcript stays small. |
| 11 | In force | 1.4.3 | Widths are percentages or flexible, never counted from the pane's columns. | The app can then reflow the pane while its edge is dragged. | |
| 12 | In force | 1.4.4 | A message a project's coordinator passes on is not recorded as the user's question. Claude is asked to record the tasks in it. | The coordinator wrote it, not the user. | Depends on Claude reporting. |
| 13 | In force | | The interface is in Chinese. | The first version was made for use in Chinese. | Others have to learn a few labels. |
| 14 | In force | | No network, no other program, no file access, no model calls, no build step, no dependencies at run time. | A mod runs with the user's full permissions, so what it can do should be short enough to read. | |
| 15 | In force | 1.4.5 | Where Claude sets a status without a note after a reply from the pane, a side chat passes on 「Claude 未说明结果」 in place of the reply. | The thread's summary still held the user's words, against decision 5. | |
| 16 | In force | | Figures are SVG, generated from a JSON description kept beside them. | A figure can be compared and corrected as text, and looks the same everywhere. | The tool that draws the status and data figures is not part of this repository. |
| 17 | In force | 1.4.0 | 打开子会话 calls the app's `open_session_in` tool. | A link cannot do it: the desktop app follows only `https` links. | Works only where the app offers that tool. |
| 18 | In force | | Icons on the desktop have fixed colours, chosen for a contrast of at least 3:1 on light and dark. | The app draws an SVG as an image, which does not take over the theme's colours. | They do not follow a custom theme. |
| 19 | In force | | The main figures have one area for each role: the engineer, the mod, the AI in the foreground, the AI in the background. In the architecture figure the last one is all other sessions, and the disk is added. | A user wants to know what is up to them and when. The path of a status does not say that. | Positions are set by hand in the description (`scripts/lanes.mjs`). |
| 20 | In force | | The mod alerts through the pane and the status bar only: no system notification and no sound. Only a decision, a missing result or a waiting started session alerts. | Progress and results can wait until the user looks. | Whoever is away from the window does not learn of it from the mod. |
