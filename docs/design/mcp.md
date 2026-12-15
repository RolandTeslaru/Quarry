# Working on a Quarry project over MCP

Connect a Streamable HTTP client to `$QUARRY_SERVER_URL/api/mcp`. Send the current member's
session access token in the `Authorization: Bearer <access-token>` header on each request.
Refresh expired sessions through the regular sign-in flow. The client can act with the member's
permissions, including writes. Use only a trusted client and keep tokens out of prompts and logs.

## Loading skills inside an agent

Use one authenticated client per member session. At connection time, pass the server’s
`instructions` to the agent alongside the host’s own instructions. A tool list by itself does
not convey the server instructions. Keep the skill index available for routing and load a guide
only when its description matches the current task.

| Client | Discover workflows | Load one workflow |
| --- | --- | --- |
| MCP resources | Read `quarry://skills/index` | Read the matching entry’s `uri` as Markdown |
| MCP tools | Call `quarry_skills_list` with `{}` | Call `quarry_skills_read` with `{"name":"quarry-code-workspaces"}` |

Both paths use the same [skill files](../../platform/server/skills). Each directory contains a
`SKILL.md` with a name and a description in YAML frontmatter. The index is built at startup.
Only published guides are addressable. There is no dependency on a local agent installation.

For a JavaScript host using `@langchain/mcp-adapters` 2.x, keep the adapter open for the agent run.
Quarry already prefixes its tool names. Disable the adapter’s additional prefix so the names in
the guides match the names exposed to the model.

```ts
const adapter = new MCPAdapter({
    prefixToolNameWithServerName: false,
    servers: {
        quarry: {
            url,
            headers: { Authorization: `Bearer ${sessionToken}` },
        },
    },
})

const tools  = await adapter.listTools('quarry')
const client = await adapter.getClient('quarry')

const instructions = client?.getInstructions()
const index        = await adapter.readResource('quarry', 'quarry://skills/index')
```

A LangGraph tool node can use the same `tools`. The host decides when to supply instructions
and the selected guide to the model. Close the adapter when the session ends. This interface
uses MCP resources and ordinary tools. It does not advertise the optional native Skills extension.

## Finding a resource

1. Call `quarry_identity_me` to confirm the workspace member and role.
2. Call `quarry_library_list_projects` to find a project RID. If you have an absolute path, pass it
   to `quarry_library_resolve` as `reference` to get the resource RID.
3. Call `quarry_library_tree` with a project or folder `rid`. Set `type` to narrow the results, for
   example `workspace`, `source` or `object-type`. Depth defaults to four. For immediate children
   use `quarry_library_list_children`.
4. Use the resource RID directly. Tools that take `reference` accept an absolute path or RID.
   For creation use the destination container's RID as `parentRid`.
5. Check `quarry_gatekeeper_access` before a change. Each call still enforces the underlying service's
   rules, including permissions on resources it uses through other services.

For paged results, pass `nextOffset` as `offset` or `nextBefore` as `before` until the cursor is null.
A client with deferred tool discovery can load one family at a time.

### Moving a resource to Trash

Use `quarry_library_trash_impact` to see the size of the visible subtree and the downstream resources
that may break. Call `quarry_library_trash` with a path or RID only when removal is intended.
Keep its returned RID. Use `quarry_library_list_trash` and `quarry_library_restore` to recover an entry
before the [retention period](purge.md) ends. Permanent purge is unavailable through MCP.

## From source to dataset

Use `quarry_source_list_definitions` and `quarry_keychain_list_credentials` to pair a connector with an
existing credential. Configure secret values in Keychain. Creating a source gives the Data Connection
service the access it needs to use the chosen credential. The MCP surface has no credential reveal,
grant management or Library purge tools.

Use `quarry_source_get` with a path or RID to inspect connector capabilities and the output folder.
Use the source RID to list tables and preview a small sample, or browse a file prefix. Use
`quarry_source_list_syncs` to inspect the configured location and output. A new sync creates an empty
dataset. Run the sync by passing the following to `quarry_forge_start_build`, substituting the output RID.

```json
{
    "target": {
        "type": "manual",
        "resourceRids": ["<outputDatasetRid>"]
    },
    "forceBuild": true
}
```

A manual build targets only those outputs. An upstream build includes dependencies. Force a refresh
when the external source changed and Quarry cannot observe that change. Follow `build.rid` with
`quarry_forge_get_build`. A successful build with zero jobs leaves the previous versions in place.
Schedules can be created, edited and run. Creating an active schedule affects future builds.

Pass the output dataset RID as `rid` to preview it directly. To inspect its schema by path or RID,
use `quarry_dataset_get`. To compare snapshots, pass `sequence` on each read. Omit it for latest.
Uploads and schema changes apply to the current head and reject a supplied sequence.
Use `columns` on `quarry_dataset_preview` to select exact names in the desired order. Omit it for all
columns. The returned schema and row values follow that order. To continue, keep the same `columns`
and `sequence` and pass `nextOffset` as `offset` while `hasMore` is true. Long integers travel as strings. Use
`quarry_dataset_get_column_stats` only when a scan is warranted.

For a small local example use `quarry_dataset_create` and `quarry_dataset_upload`. Snapshot replaces
the file set and append adds a new path. Use the returned sequence and schema to verify the commit.
Schema detection is a read. Applying a schema changes the interpretation at the current head.
Media collections have separate `quarry_mediaset_` tools for creation, small uploads, versions, item
listings and item history.

## Editing a Code Workspace

Use the `quarry-code-workspaces` skill for the shared Git and IDE workflow. A Code Workspace starts
from a repository template. `quarry_workspace_create` accepts a destination `parentRid`, a `name` and
an optional `templateId`. The current default and only selectable template is `python-transforms`.
The returned `templateId` identifies the starting files. Inspect the current checkout for its conventions.

`quarry_workspace_open` starts or resumes the caller's [IDE session](code-workspaces/sessions.md).
The returned handle belongs to the current member and expires after 30 minutes. Reopen to renew it.
The first open can take a minute. The agent and VS Code use the same container and Git checkout.
A shell can see the IDE user's files, credentials and network. Grant terminal access only to an
agent you trust with that environment. Keep secrets out of commands, output and logs.

Use the returned handle with `quarry_workspace_exec_command`. Each call runs a fresh Bash process
in `/workspace/repo`. Saved changes persist between calls. Unsaved editor buffers are invisible.
Command execution and patching require write access. CI runs remain readable
with a read-only workspace handle.

```json
{
    "handle": "<workspace handle>",
    "command": "git status --short && git rev-parse HEAD && git ls-files",
    "timeoutSeconds": 15
}
```

Check `exitCode`, `stdout`, `stderr`, `timedOut` and `truncated`. Command timeouts default to 30 seconds
and can be set up to 120 seconds. Output is capped at 12,000 bytes per stream. Use focused commands for
larger results. A timeout ends the command's process group. Files already written remain changed.

For targeted edits use `quarry_workspace_apply_patch` with a unified Git diff. It applies the patch to
the saved files without staging them. Inspect the result with `git diff` and check for untracked files.

```json
{
    "handle": "<workspace handle>",
    "patch": "--- a/example.py\n+++ b/example.py\n@@ -1 +1 @@\n-limit = 5\n+limit = 10\n"
}
```

For an authorized commit or push, run Git through `quarry_workspace_exec_command`. Check `git status --short`,
`git diff` and `git diff --cached` first. Review the intended changes separately from the user's existing
edits and stage only the intended changes. A commit stays local until a push succeeds. Use
`git rev-parse HEAD` to identify the commit.

Match the pushed commit to `quarry_workspace_list_checks`. The repository's CI configuration determines
which checks run and what they publish.

### Python transforms

Use `quarry-python-transforms` for dataset inputs, pipeline discovery and publication. With the
`python-transforms` template, passing `exampleInputRid` at creation adds a sample transform and test.
Confirm publication and obtain output RIDs from `quarry_workspace_list_transforms` before building on main.

## Ontology Studio

Use `quarry_ontology_list_object_types`, `quarry_ontology_list_link_types` and
`quarry_ontology_list_action_types` to find definitions. Each family has create, get and replace tools.
To edit, get the resource, change its `definition` and submit the full definition with the type’s `rid`.
Use mapping health to check the relationship between properties, backing columns and links.

`quarry_ontology_execute_action` takes an action type `rid`, applies its ordered effects and returns edit receipts.
A delete effect removes the selected ontology object. It leaves the backing dataset and Library resources
intact. Inspect `initialization` on `quarry_ontology_get_object_type`. For failed setup use
`quarry_ontology_retry_initialization` with the same RID. Creation and replacement can trigger indexing
automatically. Inspect `quarry_ontology_get_indexation` first.
If a refresh is needed, use `quarry_ontology_start_indexation` and check the pipeline until it settles.

The backing dataset is the source. The merged dataset includes edits processed by its pipeline.
`mergedDatasetRid` identifies the latest pipeline's merged data. Check `liveVersion` against
`latestVersion` before drawing conclusions about what the index serves. Browsing indexed objects and
traversing individual links await the Object Set service.

## Investigating a project

Use `quarry_lineage_trace` for current upstream or downstream edges, then inspect a producer with
`quarry_forge_get_recipe`. Object Explorer and Constellation support creating and inspecting saved
resources. Directory resolves member and group names. Only workspace admins can list audit events.
