# Rules for working on threads

For every agent and person who changes this repository. Before changing behaviour or structure, read the [architecture](docs/architecture.md), the [decisions](docs/decisions.md) and, for anything visible, [DESIGN.md](DESIGN.md) (in Chinese, like the pane).

## 1. Hard constraints

Change one of these only with the maintainer's agreement, recorded in [decisions](docs/decisions.md).

1. **Local only.** The mod makes no network request, starts no program, reads no file and calls no model. It uses only what the engine passes to it, and stores data only through the engine's `$.state` and `$.store`.
2. **Typed words stay in their own session.** What the user types is kept only in that session's transcript. A side chat shares Claude's note and never the user's words. A started session shares its engine state and no conversation text.
3. **Leave tool calls of others alone.** Hooks on `start_session`, `SendMessage` and the older `send_message` watch and pass the call on unchanged (decision 6).
4. **Never block the user.** An error in the mod's own bookkeeping must not stop a prompt, a turn or a tool call.
5. **Do not guess.** The mod does not decide that a question is answered or a task finished. Claude reports it, or the user archives it (decision 1). The one thing read from a reply is an unreported question at its end (decision 24).
6. **No real data in the repository.** Tests, examples and figures use invented names, ids, paths and conversations. No credentials in any file, commit or issue.
7. **The maintainer reviews before anything is pushed or made public.**

## 2. Terms

The [architecture](docs/architecture.md#1-overview) defines the terms, [DESIGN.md](DESIGN.md) the words of the pane. Use one term for one thing in every document. In Claude Projects, "thread" means a whole session: write "project thread" for that. "The user" is the person at the computer; figures and the product roles say "engineer".

## 3. Interface

- Follow [DESIGN.md](DESIGN.md) for order, spacing, colour, icons and wording. Interface text is in `hooks/words.ts`, in Chinese (the default) and English; change both together (decision 22).
- No width computed from the pane's columns; no render hook on the user's message rows (decisions 7 and 11).
- A change to the look or the structure of the pane needs the maintainer's agreement first, with a picture of before and after.

## 4. Before a commit

```bash
npm run check
```

It checks private content, links, the two language versions, figures against their descriptions, module boundaries (a search for known names), versions and dates in documents, the mod's tests, and `claude plugin validate` with its type errors. It needs Node 22.3 or later and Claude Code, and installs nothing. If it did not run, do not commit and do not report the work as done; say why.

Tests cannot show how the pane looks in an app. Name what was not checked there, and keep the "Not yet verified" list in both READMEs current.

## 5. Documents

| Document | Holds |
| --- | --- |
| [README](README.md) | What a user needs to install and use the mod, its limits, what is not verified |
| [docs/product.md](docs/product.md) | Problem, goals and non-goals, core flow, requirements, risks |
| [docs/architecture.md](docs/architecture.md) | Terms, structure, main flows, data boundaries |
| [DESIGN.md](DESIGN.md) | Look and wording of the pane |
| [docs/dispatch-prompt.md](docs/dispatch-prompt.md) | Opening message for a conversation that only dispatches work |
| [docs/decisions.md](docs/decisions.md) | Why, by number |
| [docs/git-workflow.md](docs/git-workflow.md) | Branches, commits, pushing |

- Where two disagree: this file, then the document that holds the subject, then the decisions. Correct the wrong one in the same change.
- Product and architecture describe the current code and change with it, in the same commit. They state no version of the mod and no date: the version is in `.claude-plugin/plugin.json`, the history in git. Name a version only where it is the point: a requirement, something observed in one version of an app, or since when a decision holds.
- README, product, architecture and dispatch prompt exist in English and Chinese (`*.zh-CN.md`). Write the English first, and change both in one commit. The rules, decisions and workflow are English only, DESIGN.md Chinese only.
- English documents and figures contain no Chinese. They give the labels of the pane by the English names in the [README](README.md#interface-labels). Only the links to the Chinese versions show Chinese; `npm run check` looks for the rest.
- Chinese documents are written in Chinese and keep these terms in English: hook, subagent, prompt, auto mode, coordinator, shared store, mark, timer. Words that the pane shows stay as [DESIGN.md](DESIGN.md) has them.
- State only what the reader of that document needs. Special cases and algorithms go in code comments, reasons in the decisions.
- Write in a neutral, professional register: no colloquial phrases, no second person (the user, or an imperative in instructions). In figures, areas show who acts, so labels carry no subject.
- Figures are SVG in `docs/diagrams/`. The JSON beside each figure describes its boxes and arrows; change both together, in both languages. `core-flow` and `architecture` have one area for each role (decision 19); one JSON holds both languages, and `node scripts/lanes.mjs` draws them. `status-flow` and `data-flow` have one JSON for each language and are drawn with a tool outside this repository (decision 16). The illustration of the pane in `docs/images/` is edited by hand. No mermaid and no text drawings.
- Plans, reviews and notes go in `tasks/`, which is not committed.

## 6. Commits

Full rules: [git workflow](docs/git-workflow.md). In short: commit to `main`; one change per commit; stage path by path; `type(scope): subject` in ASCII; no attribution lines; never skip the hooks.
