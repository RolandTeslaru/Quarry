---
name: quarry-code-workspaces
description: Create a Code Workspace from a template, edit the user's live Git checkout, run commands, and inspect workspace checks.
---

# Work in a Code Workspace

Find an existing workspace with `quarry_library_tree` filtered to `type: "workspace"`. To create one,
pass `parentRid`, `name` and the desired `templateId` to `quarry_workspace_create`. The template supplies
the initial commit. Currently `python-transforms` is the only selectable template and the default.

Open the workspace by RID or absolute Library path with `quarry_workspace_open`. It starts or resumes
the user's IDE and returns a handle and the original `templateId`. Opening can take a minute.
The repository may have changed since creation. Check its README, files and CI configuration before
choosing commands. For Python transform work, load `quarry-python-transforms`.

## Edit the live checkout

1. Pass the handle to `quarry_workspace_exec_command`. Start with `git status --short`, `git rev-parse HEAD`
   and `git ls-files`. Saved changes are shared with the user's IDE. Unsaved editor buffers are invisible.
2. Each call starts a fresh Bash process in `/workspace/repo`. Files persist across calls. Keep directory
   changes and dependent commands together. The shell has the user's credentials. Avoid printing secrets.
3. Use `quarry_workspace_apply_patch` for focused edits. Supply a unified Git diff with context lines,
   `a/` and `b/` paths, hunk headers and a final newline. Use the shell for scripted edits.
4. Check `exitCode`, `timedOut` and `truncated`. Inspect the working tree after an interrupted command.
   Run the relevant repository checks and review `git diff` and new files. Leave edits in the checkout
   when the user requested edits only.

## Commit and push

Use Git through `quarry_workspace_exec_command` when authorized. Review `git status --short`,
`git diff` and `git diff --cached`. Preserve unrelated staged and unstaged work. If edits overlap,
review the intended hunks with the user before including their work.

A commit stays local until pushed. After an authorized push, match the branch and commit SHA to
`quarry_workspace_list_checks`. Follow the repository's CI configuration to determine what a successful
check produces.
