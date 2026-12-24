# Dispatch prompt

[简体中文](dispatch-prompt.zh-CN.md) · [README](../README.md)

The mod contains no dispatch rules. To use a conversation only for assigning work to other sessions, send this as its first message:

> This conversation only dispatches tasks; do not do the work here. For each request, first determine which existing task it belongs to. If there is one, forward the request to that task's session with SendMessage. If not, start a new session. Separate sessions are explicitly requested, so no confirmation is needed. Select the model by difficulty: Haiku for lookups and mechanical edits, Sonnet for routine implementation, Opus for complex design and debugging, and the current model only where the strongest judgment is required. Answer directly if a few tool calls are enough. When a started session needs input, it asks in text and ends its turn instead of opening a dialog; it uses the permission mode of this conversation. Keep one thread per task in Threads, titled with the name of the task.
