# Messaging, agents and resource versions

**Design proposal.** An investigator should be able to start a conversation with a colleague or
an agent, follow a lead in a separate thread and show which evidence informed the resulting report.
The same rules for handling evidence should apply when a workflow does the work.

## Agreed direction

- **One inbox.** People and agents with accounts can participate in the same conversation. Starting
  a direct message takes no folder selection. Quarry places it in a private location automatically.
- **Two ways to act.** An ephemeral agent acts for its caller. An account-backed agent has its own
  workspace identity and grants. Both can delegate work.
- **Keep the transcript.** Each agent manages its own context. Compaction leaves the conversation
  readable, searchable and available to fork at an earlier message.
- **Let the parent assemble the thread.** An agent can start with a blank thread, fork an existing
  one or put selected material into a new one before starting a child.
- **Describe required access by resource and action.** Record the AI deployments a resource requires.
  Keep evidence of what a run actually consumed.
- **Use the last applicable manifest.** Store a complete manifest when it changes. Later commits
  inherit it until another replaces it.
- **Review branch merges through pull requests in Quarry.** The product should let people review
  changes across resource types, including changes to permissions requested and AI deployments.

The names and storage layouts below are proposals. Three questions remain open. Should Catalog
become `VersionControl`? Which runtime should agents use? How far should global branching extend?

## One investigation

Roland messages Atlas about two companies. Atlas reads a public registry. A colleague joins the
investigation. Atlas then needs a confidential filing that only an approved local deployment may
process. Later, an agent running on an external provider asks to read the conversation.

| Point in the conversation | What entered the conversation | What a fork includes |
| --- | --- | --- |
| Message 1 | The question | The question alone |
| Message 2 | Atlas's answer using the public registry at version 48 | The answer and its public source |
| Message 3 | A conclusion drawn from the confidential filing at version 7 | Both sources and the filing's restrictions |
| Message 4 | A summary of the conclusion | The same restrictions, even if the filing is never quoted |

Before retrieving the filing for inference, Quarry checks the acting account, the run's scope and
the deployment. If the current deployment is ineligible, the investigator can continue on an
approved deployment or start a separate restricted investigation. The audience must also be eligible
before Atlas posts the conclusion. A private read by Atlas need never enter the group conversation.

The external agent may read through message 2 if access and policy permit. A request
through message 4 must be refused for that deployment. Asking a local child to paraphrase message 3
doesn't change the restriction. The child's reply and the parent's instructions are also disclosures.

## Threads, sessions and runs

| Concept | Responsibility |
| --- | --- |
| `Messaging.Thread` | Ordered conversation, participants, location and fork origin |
| `Messaging.Message` | Authored content, attachments, references and the run that produced it, if any |
| `Agents.Agent` | Reusable instructions, tools, skills, runtime and model requirements |
| `Agents.Session` | One agent's continuing context, compactions and runtime state |
| `Agents.Run` | One invocation, its requester, acting account, parent run, tool calls and outcome |

**Messaging** would show direct messages, groups, project conversations and accessible agent work.
The shell could open it from a selection in Constellation or a paragraph in Dossier. References
should retain Quarry RIDs and, where the reader needs exact evidence, the source version.

**AI Hub** would manage providers, deployments, policies, agent definitions and usage. Inspecting
a session still requires access to the underlying work. An agent in Automator can have a session
without a user-facing conversation. A conversation between people needs no agent session.

### Candidate records

| Table | What needs to survive a reload |
| --- | --- |
| `messaging.thread` | Thread RID, optional source thread and last inherited message |
| `messaging.participant` | Thread RID, account RID, join time and last read position |
| `messaging.message` | Thread, position, author account, optional producing run, reply target and typed content blocks |
| `agents.agent` | Definition RID, configuration and optional account binding |
| `agents.session` | Agent definition version, acting account, conversation if any and private execution thread if used |
| `agents.compaction` | Session, covered history, summary and inherited restrictions |
| `agents.run` | Session, requester, acting account, triggering message if any, parent run, status and timing |

Store message text and references once. A fork can read the original history through its pinned
position and append its own messages. Before adopting that storage model, decide what happens to
inherited history when the source is purged or access to it is revoked.

### Where threads live

The proposed default is a Library resource. Messaging creates direct and group conversations in a
private internal project and grants access on the individual threads. A conversation started inside
a project can use that location and its inherited grants. A private conversation can be shared into
a project by explicitly choosing a fork point and reviewing the new audience.

Private execution threads could live in hidden folders under an isolated project. Library's
[`hidden` flag](../../platform/kernel/services/Library/resource.repository.ts) affects listings.
[Inherited grants](../../platform/server/migrations/gatekeeper/005_admins_need_grants.sql) still
apply. A hidden folder beneath a shared project would expose its contents to eligible project members.
Use Gatekeeper for access and participant records for conversation state such as last read position.
Decide how invitations, removal and inherited access interact before exposing membership controls.

### How Atlas starts a child

Give agents the same composable operations people use. A parent can create a thread, write a brief,
copy selected messages from several accessible threads and then start a run with that thread.
Copying keeps the origin thread, exact message or range and applicable restrictions. A peek is a
read of a specific range, subject to the same rules as copying it into context.

Two links answer different questions. A fork records which history the new thread inherited and
where it stops. A parent run records who delegated the task. Delegation can use a fork or a fresh
conversation. Neither link grants access to the other thread. A participant invited later must not
silently gain access to private source history.

An agent session can have a private execution thread for tool calls, results and intermediate work.
An authorized person can inspect progress, add instructions or continue the work. Whether every
session needs such a thread is open. Keep the model's working context separate from both transcripts.

PretzelGraph's assistant already separates history, compaction and model execution into nodes.
Its default workflow sends the compactor's output back to the history overwrite port. In Quarry,
store the summary and the range it covers on the session. Two agents in the same thread can compact
at different points. Neither changes what the other agent or a person can scroll back to.

## Manifests and resource history

Today [Catalog](catalog.md) versions files for Datasets and Mediasets. Its
[heads already target Library resources](../../platform/server/migrations/catalog/006_resource_heads.sql).
[Dossier saves](../../applications/dossier/microservice/src/dossier.repository.ts) use a revision to
detect conflicting edits. A saved revision alone cannot reproduce a reviewed report.

The proposal extends [the Dossier branching design](global-branching.md#8-branching-a-single-resource).
Applications own drafts, editing and how to interpret a change. Catalog owns committed history,
branch heads, sequence numbers, authors and provenance. A committed transaction identifies a version.
An open or aborted transaction never advances the head.

| Resource | What its application could commit |
| --- | --- |
| Dataset or mediaset | File changes through the existing upload protocol |
| Dossier or Constellation | A snapshot of the document |
| Agent or automation | A definition and its declared requirements |
| Code workspace | A reference to a Git commit and the declarations published for it |
| Thread | An ordered message or batch of messages with source references |

Messaging could store its own rows keyed to a Catalog transaction, following the
[Mediaset transaction and target constraint](../../platform/server/migrations/mediasets/003_item_mediaset.sql).
Short writes should commit in PostgreSQL without uploading a file or renewing a lease. The
[service transaction](service-transactions.md) should commit the content, applicable manifest change,
provenance and head advance together. The precise mapping between message and transaction sequences
is open. A fork must identify its last included message even when several share a commit.

### What a manifest says

Use one resource map keyed by RID with the required Gatekeeper action. Include required deployment
references where the definition uses AI. Each application can declare additional requirements in its
own contract. Forge still needs directional inputs and outputs for planning. Its
[`getJobScope`](../../libraries/shared/domain/Forge/Recipe.ts) shows how to derive an access map.

Keep three questions distinct.

| Question | Record |
| --- | --- |
| What does this definition require? | Declared resource actions and possible deployments for the version |
| What actually informed this result? | Observed source versions, message ranges, runs and deployments used |
| What may this caller do now? | Current grants, execution scope, markings and deployment policy |

A sync needs write access to its source, even though it reads data from it. An action alone cannot
describe information flow. Keep the observed dependencies of a particular run with its results.
Running an unchanged automation twice against different data should leave its definition untouched.
A thread accumulates dependencies as content enters it. A private tool result affects the session
immediately and follows any derived answer into the thread.

### Resolving the last applicable manifest

One possible table is `catalog.manifest(transaction_rid PRIMARY KEY, content jsonb)`, with a foreign
key to the owning transaction. Each row is a complete replacement. An absent row means inherit.
An explicit empty manifest clears the declaration. Before the first declaration, no requirements
have been declared. That absence grants no authority.

| Commit | Stored manifest | Effective manifest |
| --- | --- | --- |
| main 1 | A | A |
| main 2 | — | A |
| main 3 | B | B |
| review 1, based on main 2 | — | A |
| main 4 | Explicitly empty | Empty |

Resolve the nearest manifest on the selected commit's first-parent history. On a linear branch this
is the latest committed declaration at or before the requested sequence. At a branch point follow
the pinned base, never the parent's current head. A merge should record the manifest for the
resulting content explicitly if it differs from the destination's. Keep the merge source as ancestry.

This avoids copying unchanged JSON and avoids replaying individual changes on each read. Revisit
snapshots plus incremental changes if measurements show large, frequently changing manifests.
Removing a requirement from a new version cannot declassify previously derived information.

### Branches, forks and pull requests

A branch keeps the resource RID and therefore its access boundary. A thread fork has a new RID,
a pinned origin and its own audience. For the first document merge, the proposed operation is to
commit the selected source snapshot on the destination. Show intervening destination changes that
would be replaced. A restore similarly creates a new commit. Reviewed commits stay addressable.

Quarry's pull requests would pin the proposed source and destination commits. Each owning app can
show its own diff. The common review shows changed dependencies, newly requested permissions,
markings and model deployments. If a reviewed head moves, show what changed before merging.
Start with single-resource review. A global branch could later group a Dossier, dataset, agent
and automation into one proposal. The rules for partial merges and conflicts across apps remain open.

[Lineage](lineage.md) can continue serving the current graph per branch. Historical evidence needs
pinned sources on the commit or run. A live mention in a report may resolve differently tomorrow.
For a reproducible report, decide which representations to preserve and for how long.

## Authority and AI policy

An account-backed agent such as Atlas has an Identity member account with its own grants, following
[Holocron's account](../../libraries/shared/domain/Holocron/index.ts). Record who requested the run
separately. An ephemeral child acts for its caller, including Atlas when Atlas delegates. Giving an
agent a task never gives the requester all of the agent's read access.

The [PAT proposal](access-tokens.md) gives each service a default permission and exact RID overrides.
An omitted service denies access. Each service in a composed operation checks its part. The caller's
grants remain the ceiling. The same scope vocabulary could serve PATs, jobs, automations and agents.
MCP currently uses session tokens. PAT issuance and management remain deferred.

Today [delegates](../../platform/kernel/auth/principal.ts) carry no scope, and
[database principal switching](../../platform/kernel/db/transactional/principal-scope.ts) applies
scope only for users. Before scoped delegation, carry the caller's cap through child runs and minted
tokens. Enforce it in both [Gatekeeper and row policies](gatekeeper-and-rls.md). A principal could
carry the execution and manifest references so ordinary service calls retain their current shape.

Gatekeeper checks access to the source. Before disclosing information, also check the destination
against the restrictions of the material being sent. This includes model requests, summaries,
embeddings, agent memory, copied messages, tool arguments, exports and replies to other threads.
Keep live links distinct from copied facts. A link can resolve under the reader's permissions.
Generated prose can reveal the underlying fact even after all links are removed.

### AI Hub and inference

Separate the model, the provider and the configured deployment. An administrator could register
an inference endpoint running on a rented GPU, its model revision, region and Keychain credential.
The administrator decides which markings permit that deployment. The same model served through a
different provider, router or fallback may have different eligibility.

For managed inference, each node declares how to derive requirements from its fields. Automator
aggregates these for the exact revision being deployed or run, including draft runs, nested graphs,
subagents, fallbacks and compaction models. A dynamic choice needs an enforceable set of allowed
deployments. The actual choice must satisfy the declaration and current workspace, project and
data restrictions before any content is sent.

A central inference gateway could enforce those checks, resolve credentials and record usage.
For strict projects, external CLIs, arbitrary HTTP nodes and user code need enforceable network
and credential controls. Until those exist, a manifest alone cannot guarantee where data goes.
The current [Kubes guide](kubes.md) leaves network reachability to cluster configuration.

## Automator and latency

The starting proposal is a DAG editor with branching, parallel work, explicit loops, approvals
and an Invoke Agent node. An agent could also call an automation as a tool. Preserve the parent
run and its restrictions in both directions. Decide whether users need to author arbitrary cycles
before taking on PretzelGraph's full signal scheduling model.

Candidates for agent execution include a native loop, LangGraph, a visually authored workflow
and a Claude Code integration. Keep thread identity, session history and policy in Quarry.
PretzelGraph compiles per queued execution, including nested workflows, and its language model
node accumulates streamed chunks before returning. That alone cannot establish which engine is faster.

Measure cold and warm runs with the same model, tools and prompt. Separate queue wait, compilation,
time to first provider token, time to first visible token and overhead between tool calls. Measure
manifest resolution and policy checks separately. Consider maintaining effective markings at the
session head if reconstructing them is expensive. Recheck policy before each disclosure and avoid
walking the dependency graph for every streamed token.

## A first end-to-end check

Use the investigation above to exercise one private thread, two deployments and one restricted
dataset. Show that a fork before the restricted answer can use the external deployment, a later fork
retains the restriction and a summary cannot bypass it. Reopen the original thread after compaction
and read every message. Repeat through a delegated agent with narrower access.

This would test the shared decisions before committing to a general workflow engine or global
branching. Follow the [engineering principles](../engineering/principles.md) when extracting the
common pieces. The next application should have fewer decisions to make.
