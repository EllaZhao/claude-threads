# Branches, commits and pushing

[AGENTS.md](../AGENTS.md) holds the summary. The gate is `npm run check`.

## 1. Branches

1. Commit to `main`, unless the maintainer asks for a branch or a pull request.
2. Work that runs in parallel gets a worktree in `.worktrees/<task>/` on branch `wt/<task>`, at most 5 at once and only for tasks that touch different files. One coordinating session creates, merges and removes them; a session working in one does not push or switch branches.
3. After a merge, run the gate in the main checkout, then remove the worktree and delete the branch with `git branch -d`.
4. Contributions from outside come as pull requests.
5. Where the installed mod is a link to the checkout (decision 25), a change that takes more than one step is made in a worktree, so that unfinished code does not run in other sessions.

## 2. Before a commit

1. Run `npm run check`. If it fails or cannot run, do not commit.
2. One change per commit. Sort what `git status` lists into "this commit" and "not this commit", and stage path by path. No `git add -A`, `git add .` or `git commit -a`.
3. No `--no-verify`. If a hook refuses, stop and report it.
4. If the mod's behaviour changes, raise `version` in `.claude-plugin/plugin.json` and correct the documents that describe it, in the same commit.

## 3. Message

```text
type(scope): imperative subject

Optional body: why, side effects, how it was checked.
```

1. Types: `feat` `fix` `refactor` `docs` `chore` `ci` `test` `build` `perf` `revert` `style`.
2. Scope: the module or subject, such as `board`, `pane`, `report`, `sessions`, `side-chat`, `projects`, `store`, `readme`, `architecture`, `decisions`, `diagrams`, `tests`, `hooks`, `release`.
3. ASCII only. First line up to 100 characters, body lines up to 120.
4. Give the reason first. Name a decision by number, such as `decision 6`.
5. No attribution or tool lines, such as `Co-Authored-By`, `Made-with` or `Generated with`; none in pull requests either.

## 4. Hooks

Once per clone, after reading the two files in [.githooks](../.githooks):

```bash
npm run setup:hooks
```

It sets `core.hooksPath` for this clone only. `pre-commit` runs the repository checks on the staged files, then the gate on the files on disk, unstaged changes included. `commit-msg` checks types, form, length, ASCII and attribution lines; the rest of section 3 is up to the author. To undo it, run `git config --local --unset core.hooksPath`.

To refuse private names as well, list them, one a line, in `tasks/private-names.txt`. Git ignores that folder.

## 5. Pushing

1. Push only what the maintainer has reviewed. An answer about one push does not cover the next.
2. After pushing, confirm that the push arrived and that the [check](../.github/workflows/check.yml) is green before reporting the work as done.

## 6. Ask first

These lose history or someone else's work: `git push --force` or rewriting pushed commits, `git reset --hard`, `git checkout -- .`, `git clean -fd`, `git branch -D`, deleting or creating `.git` anew, deleting the repository on GitHub, changing who can see it.
