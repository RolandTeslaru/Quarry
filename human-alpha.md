# Human alpha

_Started 2026-11-13. Not committed (.gitignore). Kept by Claude, for science: is the human's input still worth its
cost, or would the platform get to its goal as fast or faster without it?_

**The goal:** an open-source alternative to Palantir Foundry, capable enough to be one — datasets, builds, lineage,
the ontology and the apps on top.

**How to read this:** every complaint, suggestion, nitpick and decision of the human's is recorded with what it
changed, and an honest estimate of its effect on the short term (this week's work) and the long term (the
platform reaching the goal). "Counterfactual" is what Claude would most likely have done without it. Scores:

| Score | Short term | Long term |
|---|---|---|
| ++ | unblocked or fixed something that was broken | changed the architecture, a data model, or scope in a way that's hard to reverse later |
| +  | made the work better or clearer | made the code or the product easier to keep going |
| 0  | no real effect | no real effect |
| −  | cost time for little gain | added churn or complexity |

The scores are judgements, not measurements. Where the honest answer is "it depends", it says so.

---

## 1. The log

The early entries (before 2026-11-12) are reconstructed from the session summary, so they're coarser.

### Durable layer, Forge, staleness (2026-11-11 → 12)

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 1 | "wait, the build only supports manual?" — implement upstream and connecting targets | gap spotted | Forge got real build targets | Claude had left manual-only as "planned" | ++ | + |
| 2 | Staleness is a property of the data, computed over lineage; reasons, then distance; "logic changed is distance 0" | design | StalenessService, Library.Lineage.Graph / Staleness | Claude would have built something similar but later, and probably as a build policy | + | ++ |
| 3 | "the graph should already have everything computed, parentsOf" | design | Graph precomputes adjacency once | per-call walks | + | + |
| 4 | "I really don't like these constant transaction calls" — batch reads | performance | getMany / forResourceGetMany, getLatestMany | per-item transactions would have stayed until something was slow | + | + |
| 5 | "why would we have a max depth? it's a DAG" | correctness | depth nullable, cap only over HTTP | an arbitrary limit baked into lineage | + | + |
| 6 | Rename DurableQueueModule → DurableModule, move it | naming | clearer module | the old name | 0 | + |
| 7 | `forDataset.get` / one repository with `forDatasetGet` | naming | the shape recipe lookups still have (now forResource) | getCurrent… names | 0 | + |
| 8 | "Fucking line is too big" — no nested calls | style | a standing rule (memory) | nested calls | 0 | + (readability, consistency) |

### Real data (OSINT) and the dataset app (2026-11-12)

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 9 | "let's test some real data" — ICIJ, OpenSanctions, PEPs | direction | real pipelines, real failures | Claude would have kept building on fixtures | ++ | ++ |
| 10 | Pushing through the IDE so checks run; forge-agent in `npm run dev` | process | the real path exercised | filesystem pushes, no checks | + | + |
| 11 | "What's happening here" on a failed job → CSV quote char; "shouldn't this be the default?" | bug report | Edit schema dialog with preview | unknown until a user hit it | ++ | + |
| 12 | A build failing with a 500 → SeaweedFS's 8-volume cap | bug report | `-volume.max=0` | would have hit the first person to load ~8 GB | ++ | + |
| 13 | JSON files from OpenSanctions — "does Foundry support JSON?" | gap | raw JSON datasets | CSV/Parquet only | + | + |
| 14 | Sidebar redesign after Foundry screenshots; "delete App.Pending"; component-level skeletons; no accordion underline | UX taste | the dataset page as it is; a standing pending rule | per-field pop-in, a generic layout | + | + |

### Ontology design (2026-11-12 → 13)

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 15 | One ontology per deployment — then "keep an ontology table anyway, in case" | scope | ontology table, `ontology_rid` on every type | Claude proposed this first; the human first cut it, then put it back | 0 | + |
| 16 | "an ontology has a name? why would it need a RID?" | pushback | briefly dropped, then kept (15) | — | − (a round trip) | 0 |
| 17 | Object and link types *both* have a location — link types are resources | correction | link types extend `library.resource` | Claude had said link types probably shouldn't be resources | + | + |
| 18 | Link type creation walked through from Foundry screenshots (sides, cardinality, FK, join, intermediary) | domain | the link model as built | Claude knew the shape; the screenshots fixed the details | + | ++ |
| 19 | "where's the property that's the foreign key?" | review | confirmed the design, clearer field (`foreignKey: { side, property }`) | — | + | 0 |
| 20 | Visibility and status: "don't care"; edits deferred; action types later | scope cut | a smaller first slice | Claude would have carried status/visibility fields nobody used | + | + |
| 21 | Mapping state on read; lineage declarations; no Ontology Manager yet | scope | spec §6–7 | — | + | + |
| 22 | `properties` → `foreignKeys` on the intermediary backing | naming | an unambiguous field | a field that read as "the link's properties" | 0 | + |
| 23 | `Ontology.Validation` module; `MappingHealth`; per-type `validate` / `getMappingHealth` | structure | slimmer type modules | checks living on the types | 0 | + |
| 24 | More spacing in namespaces; import `from` alignment in every module | cosmetic | formatting | — | 0 | 0 |

### Indexing, storage, branching (2026-11-13)

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 25 | "The indexer could be a Forge agent" | architecture | indexing as Forge jobs; Forge outputs generalised to resources | a separate indexing worker, Funnel-style | + | ++ |
| 26 | "Users shouldn't schedule object types — index as a side effect, like Funnel" | architecture | event-only triggers, no double indexing | Claude's version (schedules on types + dedupe logic) was more complex | + | ++ |
| 27 | "Generalise Forge outputs first" | sequencing | a behaviour-neutral refactor before features | the two mixed in one change | + | + |
| 28 | "The main postgres is too important to let anyone connect" — a separate index server | security / ops | postgres-ontology-index, scoped job roles | Claude proposed a separate *database* on the same server | + | ++ |
| 29 | Branching: "it's all or none", schema per branch, branch registry in foundations | design | global-branching.md | — | 0 | + (a recorded design) |
| 30 | "This sounds very complicated — ignore branches for now" | scope cut | avoided a six-schema refactor | Claude was heading into versioned definitions + heads | ++ | ++ |
| 31 | "Don't lock DatasetTarget — no recipe means it won't build anyway" | pushback | one `Build.Target`; manual reindex possible later | Claude restricted users to datasets in the schema | + | + |
| 32 | Holocron: the name; inside the Ontology service, not a microservice; facade over index services; runtime renamed; `HOLOCRON_*` envs; `bookkeeping.ontology_branch` / `bookkeeping.index` | naming + structure | the layer as it stands | "Object Storage", `object_storage.schema` / `.index` | − (three rename passes, a dev DB reset each) | + (names that say what things are) |
| 33 | Considered a separate Holocron microservice, then kept it a module | architecture | no premature split | — | + | + |
| 34 | "Is this a fake FK?" — the lines between servers on the map | review | caught a misleading diagram | the diagram implied relations that don't exist | + | 0 |

### Code quality and process

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 35 | "What's selectLive?" → liveness patterns | review | removed a private helper; consistent liveness | a one-off helper against the house rules | 0 | + |
| 36 | "The runtime controller is horribly written" → processes/ split, processes that run themselves | review | a readable runtime | the old 140-line method | 0 | + |
| 37 | `CodeWorkspace.Git.getRepositoryUrl` | dedupe | one URL builder for three places | three hand-built URLs | 0 | + |
| 38 | "You can search" | process | verified claims instead of guessing | Claude answered from memory | + | 0 |
| 39 | Pink/purple only for AI/LLM apps | taste | a standing rule | fuchsia Ontology Studio | 0 | 0 / + (brand) |
| 40 | Many "what is X?" questions (Phonograph, Elasticsearch, OSv2, schemas, MacGuffins) | learning | the human's own model of the system | — | 0 | + (see §3) |
| 41 | Domain types, not plain strings, on the tabular index rows (job RID, branch) | review | `Forge.Job.Rid`, `Foundations.Branch`, `Dataset.Rid → Sequence` on `bookkeeping.index` | strings until a bug | + | + |
| 42 | "Is an ontology branch its own thing, or the accumulation of its types' branches?" → the global branch, a plain `branch` column | architecture | dropped `bookkeeping.ontology_branch`: it assumed a separate ontology-branch model nobody chose; tables in one `objects` schema | an extra table and per-branch schemas for a problem that doesn't exist yet | + | ++ |
| 43 | "You didn't create a repository for the tabular index, you're executing transactions in the service manually?" | pushback (Claude broke follow-existing-patterns minutes after being reminded) | `TabularIndexRepository` with `@Transactional`; the second-open conflict mapped once at the kernel boundary | hand-rolled transactions and try/catch in a service | ++ | + |
| 44 | "Don't hand the VM agent the apps to build: researching Foundry's apps and systems was my initiative" | experiment design | the ablation's builder prompt stays minimal; what to build is the agent's own research, the acceptance tasks are held out | a builder prompt listing Workshop, Contour, OSDK… — most of the human's direction leaked into the control run | 0 | ++ (for the experiment) |
| 45 | "The Forge runtime API has logic-specific endpoints (the Ontology login)… I thought Forge was going to be agnostic" | architecture / pushback (Claude broke forge.md's own rule, with Data Connection's correct precedent next to it) | the job's index login moved to Ontology's own runtime route, checked through Forge's generic `getJob`; Forge's runtime API back to inputs and file uploads | every new output kind adds endpoints to Forge | + | ++ |
| 46 | "I don't like the pre-opening of all transactions" → Forge locks outputs in its own table at build creation; owners open at claim | architecture | `forge.output_lock` (all or none, released per job); `JobOutputService.open` per job at claim; build creation calls no owner. Uploads may now land before a claim | every build creation fans out to every owner and holds their transactions for the whole build; makes the parked waiting-locks idea a local change | + | ++ |
| 47 | "Why doesn't each runtime call Catalog instead?" → "tokens scoped to certain resources" | architecture (a primitive) | `Gatekeeper.Scope` on minted tokens (`quarry_scope`): a cap, never a grant, enforced in GatekeeperService and in `gatekeeper.my_rank` (RLS), never admin; a job's token scoped to its producer, inputs, outputs and what its runtime reads. Runtimes call Catalog and Data Connection directly; Forge's runtime API and `getJob` call are gone | Forge relays every runtime call to each data owner and grows with every output kind; job tokens act as the whole user | + | ++ |
| 48 | "a": a recipe declares what else its runtime reads (`runtimeReadRids`: a sync's credential), rather than Data Connection reading it as the service | security | the credential is reached only inside the job's scope | a service-side bypass around the scope | 0 | + |
| 49 | "The auth folder is a mess, there's no central identity service" → one entry point: `IdentityService.verifyUserToken` / `mintUserToken`, no more SessionTokens | structure | `TokenVerifier`, `SessionTokens`, the `identity.mint-user-token` call, its controller, `IdentityClient` and the caller's token cache gone; minting is in-process | identity spread over kernel/auth, kernel/microservice, server/src/auth and a NATS round trip per mint | + | + |
| 50 | "runtimeReadRids doesn't sound good: dependencyRids, rid → the rank required" → `dependencies: Record<rid, action>` | naming / model | a recipe declares the access its runtime needs, read or write, merged into the job's scope (higher wins, `Scope.allow`) | a read-only list whose name described the mechanism, not the concept | 0 | + |
| 51 | "PretzelGraph is the bible for code quality" (after: "why is this readable and the crap you write isn't") | taste / standard | the reference look, from the human's last hand-written codebase: values not keys, shallow namespace aliases, main method as named private steps, class overview comment, whitespace; the no-private-helpers rule erased; StalenessService and ForgeService rewritten to it | Claude's dense, inline, JSDoc-heavy style that the human couldn't review | + | ++ |
| 52 | "I don't know if claim jobs should be the one to open a transaction, I thought it was going to be agnostic. I do like the idea of heartbeat for the transaction in Catalog" (+ "another writer's open fails, it doesn't kill the previous transaction") | architecture | runtimes open, renew, commit and abort their own datasets with the job's token; Catalog leases open transactions (`expires_at`, 60s, heartbeat) so a dead runtime's lapse; provenance comes from the token, not the request; Forge's claim/finish lose transactions and incremental states | Forge as the dataset transaction manager, the last place it knew datasets were written; index versions still Forge's until Holocron leases too | + | ++ |
| 53 | "move the opening of the index to the runtime now, so we can get rid of job output service, even if it might leave dangling opened versions — it's not going to prod, so we can wrap up the Forge refactor" | scope / sequencing | Forge fully agnostic: no JobOutputService, no job.outputs, no Ontology client; the Holocron runtime opens, loads, commits or aborts its own index version with the job token; unleased versions accepted as a known gap | waiting on the OSv2 bookkeeping decision before finishing Forge | + | + |

### Back to one process (2026-11-14 → 15)

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 54 | "ditch the separate microservice architecture into a one process monolith… 10 processes take up 6gb in idle"; CRUD processes only, the agents and workers stay separate | operability / reversal (the human reversing their own 2026-10-31 split) | 7 Nest processes and NATS → one server; the ablation's "~6 GB idle" loss addressed directly | Claude wouldn't have raised it: it had been building the split for two weeks | ++ | ++ |
| 55 | "the reason for the split… control the features and organization… a flat services folder just looked too ugly" | structure | `applications/<app>/microservice` kept as each app's module tree; only the process went | Claude's first instinct, from the pre-split history, was to fold the apps back into one flat `services/` | + | + |
| 56 | "previously forge was a normal injectable service… what are you referring to, keeping the clients in process?" and "was splitting a wise idea?" | pushback / learning (Claude's first recommendation, keeping the client → handler → service layer in-process, contradicted the human's own no-forwarding-wrappers rule) | direct injection: the 15 handlers, the `*.Microservice` contracts, the clients, service tokens, `RequestIdentity` and NATS gone; call sites back to service signatures | a forwarding layer kept "in case we split again", parsing every cross-app call with zod | + | + |
| 57 | "I really care about these internal services being only used by the facade… it's why I chose to split" | architecture | the boundary enforced without processes: one `index.ts` per app, tsconfig paths and package `exports` to it only, Nest `exports` = the facade, a boundary test; sub-services private behind ForgeService / CatalogService; forwarding allowed at app boundaries only | direct injection by convention: any app free to inject `JobService` | + | ++ |
| 58 | Keep per-app database roles (one pool, `SET LOCAL ROLE` per transaction); remove `main_user`'s leftover grants on product tables | security | Postgres still refuses Forge writing `catalog.*`; an app's transaction only joins its own app's or the platform's repositories | one role for everything, as before the split | 0 | + |

### Actions, and Holocron as a pipeline (2026-11-15 → 16)

| # | Input | Kind | What it changed | Counterfactual | Short | Long |
|---|---|---|---|---|---|---|
| 59 | "I don't like how it's defined as a loose json. Should be a discriminated union with a type" (transaction provenance) | typing | `Catalog.Transaction.Provenance`: `forge-job`, `user-upload`, `user-schema-edit`, `user-api` | a loose JSON bag, checked nowhere | + | + |
| 60 | "spaces damn it… I'm so sick of correcting this", "comments are too big", "rewrite the principal file, I can't read it" | pushback (Claude's failure: the PretzelGraph look was already in memory and wasn't applied) | `Transaction` and `Principal` rewritten; the spacing rule sharpened in memory | dense files, and the same correction again later | + | + |
| 61 | "why do we have assertLive and also gatekeeper.assertAll?… an optional param like allowTrashed" | simplification | liveness is part of Gatekeeper's asserts; `@SecurityGate(action, { allowTrashed })` | two parallel checks at every call site | + | + |
| 62 | Removed the AGENTS.md rules forcing for-loops and Record-by-default; `openBatch` returns an array; "patterns in PretzelGraph override patterns written in memory" | reversal (the human's own earlier rules, which had been making Claude write extra mapping code) | the rules gone; a precedence order: the user, then PretzelGraph, then AGENTS.md and memory | Claude kept obeying rules that made the code worse | + | ++ |
| 63 | "the dev server has to run locally, but I can offload docker on a spare computer" | operability | both Postgres, Redis, GoTrue and SeaweedFS on overlord over Tailscale; the Mac stopped swapping | Claude couldn't know the machine existed. Claude's move missed `STORAGE_ENDPOINT`, which broke every transform until the human reported it | + | + |
| 64 | PZ Quality reviewer: "I want it to use the Claude Code harness, not the API, I don't have money for the API"; only the human's PRs; its own identity, not the human's name | process / cost | reviews by Claude Code on overlord, posted as the `pz-quality[bot]` GitHub App | Claude's first design paid per review through the API and commented as the human. Unproven: the cron isn't installed | + | + |
| 65 | Action types: the rule as one discriminated union with its variants inline ("hard to see with so many objects on the first level"), and `ActionType.Definition` picked from the schema | domain modelling | the `ActionType` namespace's shape | one exported const per rule kind, and the definition retyped in the API | + | + |
| 66 | "why does ObjectTypeService publicly expose the repository?… always make repositories private… gatekeeper private" | reversal (of the earlier no-forwarding-wrappers rule, itself Claude's generalisation) | repositories and `gatekeeper` private in every service; thin service methods | public repositories reached into from other services. The reversal cost a sweep over 13 services | 0 | + |
| 67 | "it's not a bad thing to assert the mapping health and not create if the object type isn't healthy" | domain | an action type is refused on an object type with a broken mapping | actions defined on types that can't be indexed | + | + |
| 68 | "always think about what I'm going to be left to review so I can have a concise surface" | process | mechanical changes staged by hunk; only logic left unstaged | larger diffs to read, or unreviewed logic | + | 0 |
| 69 | "we can skip building the changelog… I'm fine for a first version to reindex the whole backing dataset" | scope cut | no changelog job: Quarry only runs Foundry's replacement pipeline | none: Claude hadn't proposed one. It made the scope explicit | + | + |
| 70 | "the keyword is pipeline… our equivalent would be Holocron utilizing Forge" (Foundry's pipeline graph read as real, Funnel-owned datasets) | domain fidelity / architecture. It reverses Claude's "you don't need a merged dataset", and it is the human's own idea, parked 2026-11-14, which Claude had argued against | a merge job writing a merged dataset, and the index job loading from it | the merge done at commit, in Postgres: less to build. Unproven: no object can be read yet, and this adds a job, a copy and hidden datasets first | − | + |
| 71 | "this is a lot of machinery isn't it?", an appreciation of Foundry | pushback (Claude's failure: it read a complaint, and cut its own recommendation down on that misreading) | the recommendation restored | the design would have followed the human's mood as Claude guessed it | + | 0 |
| 72 | "a folder created by a Holocron user where any other user doesn't have permissions to see it" | architecture | the Holocron account and its project, with one grant: no new permission machinery, and an account for index builds to run as | Claude had left it an open question, leaning to a hidden flag, a new concept | + | + |
| 73 | "grant per dataset" (over making Holocron a workspace admin) | security decision | Holocron will reach only the datasets that back an object type | none: Claude recommended the same | 0 | 0 |
| 74 | "`Identity.InternalUser.Holocron`… we might even have an `Identity.InternalUser.Forge`" | naming | one namespace for Quarry's own accounts | a constant on Ontology or Holocron, with nowhere for the next account | 0 | + |
| 75 | "can we skip markings for now?" | scope cut | no markings: workspace admins can still see Holocron's project | Claude had offered building Markings first | + | 0 |
| 76 | "make sure the info is updated for OSv2, not Phonograph" | pushback / verification | every claim re-checked against the docs; Claude's claim that OSv1 also applied edits immediately was unsupported, and withdrawn | an unverified claim left under the design | + | 0 |
| 77 | "a job requires a JobSpec, and a JobSpec requires a runtime… just like how I have runtime and runtimeConfig", then "depending on the runtimeConfig, it decides which kind of transformation to run" | architecture | one `holocron` runtime type, so one image, with a `transform` field (`merge`, `index`) the runtime dispatches on | Claude had proposed two recipe types (`holocron-merge`, `holocron-index`) mapped to one image, which blurs "the type is the runtime" | 0 | + |
| 78 | "create the skeleton for the holocron runtime, its nestjs server, stdio client and registers its runtime with forge" | direction | none of what it names: the runtime, its stdio server and its Forge registration existed since 2026-11-13. The human had lost track of it, and Claude's inventory hadn't made it plain. The work became the dispatch on `transform` | the same step, asked for by its real name | 0 | 0 |
| 79 | "we'll keep it one rule per action, and then in the future some sort of array… with just one create" | scope cut | action types stay at one rule, so one action is one edit; a rule list is a stated later direction | Claude had listed a rule list and object-list parameters as the extensions toward Foundry | + | 0 |
| 80 | "absolutely not on the index server… it's meant to be a database for one of the index, not a managerial platform database" | architecture / pushback (Claude proposed the edits pointer in `bookkeeping.index` on the index server, where Claude had also put the live-version bookkeeping on 2026-11-13) | Holocron's pointers go in the main database; the index server holds index data only | the pointer beside the rows it describes, changed in one transaction. The human's rule gives that up: applying edits must now be safe to repeat, and the existing `bookkeeping.index` contradicts the rule | 0 | + |
| 81 | "we're not keeping these 4 for the moment. We only need to build the edits table… calling it an edit_queue" | scope cut / naming | no action log, edit history, metrics or run history; one table, `ontology.edit_queue` | Claude had asked which of the action RID, the action type version and the parameters to add to the row | + | 0 |
| 82 | "I don't know if 'rule' is a good name to describe what an action actually does… 'kinetic'… or 'effect'?", then "I am completely fine and even welcome breaking off with the naming from Foundry" | naming | `rule` → `effect` across the domain, the database, the tests and the wizard; a standing rule that a clearer name beats Foundry's term | Claude had copied Foundry's "rule" without questioning it. Claude also misread the reply and had to ask which way it meant | + | + |
| 83 | "modify the effect on the ActionType schema, make it an array… the effect which was created, make it the first one in that array" | reversal (of the human's own #79, a few hours earlier) / architecture | `effects` is an ordered array, at least one, one create at most; the wizard sends its one effect as the first | the single `effect` of #79. The array costs nothing yet and saves a later change of the API and the column; nothing uses more than one effect | 0 | + |
| 84 | "can schemas be inside other schemas? like ontology.holocron.edit_queue" → "take the separate schema for holocron" | architecture | a `holocron` schema in the main database with its own roles, for the edit queue and, later, the index bookkeeping and pointers | the table in `ontology`, beside the type definitions | 0 | + |
| 85 | "Edit.Value? like the value passed by a property? aren't properties the ones on the object types?" | naming (a question that exposed a vague name) | `Property.Value`, one definition used by edits, static mappings, validation and the wizard | `Edit.Value`, and three more copies of the same union | + | + |
| 86 | "what's the primary_key in the edit table?", then "a slim Ontology.Object namespace, where we define the PK and the RID" | domain modelling | `Ontology.Object` with `PK` and `Rid`; the edit's key typed `Object.PK`. The identity question (key or RID) got answered from Foundry's docs first | a bare string field whose name confused its own designer | + | + |
| 87 | "we're not doing full rebuilds. Full rebuilds only when the object type schema changes… the pipeline method with incremental changelog, merge datasets, index datasets… like OSv2" | reversal (of the human's own #69, the same day) / architecture | the pipeline is incremental: changelog → merge → index dataset → indexes. Claude had been designing on #69 for hours: the edit queue "never emptied", commit-time replay, a complexity of 4 | the full-rebuild shape of #69: far less to build, and measured fine up to ~10M objects (66 s). The incremental shape is what Foundry does and what scales, but it adds a changelog, an incremental merge that must remember which values are edits, and incremental index applies, before any object can be read | − | + |
| 88 | "enough drawing board, it's too much context… we need to actually implement and we'll figure it out on the way if per object type sequence was the wrong idea. Create a kinetic service" | direction | Kinetics built: compile effects into edits, validate parameters, store through Holocron; the sequence per object type, as a counter row that is also the append's lock | more design rounds. Two days of design had produced a doc and a table; this produced the first running path from a form to stored edits | ++ | + |
| 89 | "I need tangible examples, I can't hold all this abstract stuff in my head" | pushback (Claude's failure: explained queues, pointers and failures in rules and bullet lists for several replies) | worked examples with named objects, rows and pointer values; saved as a standing rule | the same abstract replies, and a human unable to check them | + | + |
| 90 | "why did we change effects to an array if we didn't move object types into the effects… you go ahead and build around an action only for one object type. Am I in the wrong?" | pushback (Claude's failure: made effects an array but left one object type on the action type; designed the edit queue around multi-type actions, then built `compile` for one type, the gap only in a comment) | caught before the effects schema shipped beyond the branch; object types to move into each effect, as Foundry's rules | Kinetics built on the wrong model, found later by the frontend or a user | + | + |
| 91 | "you do everything at once, then you go off from wrong presumptions, and I have to review it and tell you to throw it all away… then a small change and you rush off to change everything" | pushback / process (Claude's failure, repeated: whole plans built on unchecked assumptions; small requests grown into sweeping changes, tests included) | a working rule: exactly the change asked, broken callers listed not fixed, one question instead of an assumption | review time spent finding and undoing work that wasn't asked for | + | ++ |

---

## 2. Tally

| | Count | Share |
|---|---|---|
| Inputs logged | 91 | |
| ++ short term | 8 | 9% |
| ++ long term | 18 | 20% |
| A + or ++ somewhere | 87 | 96% |
| No effect either way (0 / 0) | 3 | 3% |
| A − somewhere | 4 | 5% |

**By kind,** where the value came from:

| Kind | Inputs | Typical effect |
|---|---|---|
| Direction, scope, sequencing | 1, 9, 20, 21, 27, 30, 53, 54, 63, 69, 75, 79, 81, 88 | the biggest: what gets built, and what doesn't |
| Architecture | 2, 25, 26, 28, 33, 42, 45–47, 52, 57, 61, 72, 77, 80, 83, 84, 86, 87 | large and long-lived; several simplified Claude's proposals |
| Real usage and bug reports | 10–13 | the only source of real-world failures; Claude doesn't find these on its own |
| Domain fidelity (Foundry screenshots) | 14, 17, 18, 70 | correctness of the model against the thing being replaced |
| Pushback and review | 16, 19, 31, 34–36, 41, 43, 56, 60, 62, 66, 71, 76, 89, 90, 91 | mostly caught over-restriction, misleading output or house-rule drift |
| Naming | 6, 7, 22, 23, 32, 65, 74, 82, 85 | modest; mattered most where names reach APIs and schemas |
| Cosmetic | 24, 39 | close to zero |

---

## 3. Honest read

**Is the input still worth it? Yes — for some kinds of input much more than others.**

- **Where the human is irreplaceable right now:**
  - **Scope cuts.** The highest-leverage entries are removals: branching deferred (30), status/visibility/edits dropped (20),
    event-only indexing replacing schedules plus dedupe (26). Claude reliably proposes the more complete, more general design;
    left alone it builds things nobody asked for yet. The human acts as the complexity governor.
  - **Running it for real.** Every real bug in this log (11, 12) came from loading real data through the real path.
    Claude's tests pass on fixtures; they didn't find the SeaweedFS cap or the CSV quote character.
  - **Where it must be safe.** "The main database is too important" (28) is a judgement about blast radius that Claude
    softened into "a separate database, same server".
  - **Taste the product will be judged on.** The dataset page, pending behaviour, what feels like Foundry.

- **Where the input is cheap to replace:**
  - **Formatting** (24): a formatter or lint rule would do it, with no conversation.
  - **Rules already in memory:** once a preference is recorded (no nested calls, no private helpers, plain loops), Claude should
    apply it unprompted. Several reviews (35) were Claude breaking its own recorded rules — that's a Claude failure, and the cost
    of catching it falls on the human.

- **Where the input cost more than it returned:**
  - **Renames in passes** (32): Object Storage → Holocron → bookkeeping, envs renamed after. Each pass is cheap in code but
    reset a dev database and churned docs. The names are better; deciding them in one sitting would have been cheaper.
  - **Reversals** (15–16): cutting the ontology RID, then restoring it.

**Would the platform reach the goal faster without the human?** Faster to *more code*, yes. To the goal, probably not:
without 9–13 and 30, it would be a larger, more general system that hasn't met real data. The pace of code isn't the
constraint; the constraint is choosing what to build and finding out what's broken.

**What would raise the human's leverage further:**
- Spend less of the review budget on style; encode it (lint, formatter, memory) and stop reviewing it.
- Decide names once, early, for anything that reaches a schema, an API or an env var.
- Keep doing the expensive-to-automate things: real data, scope cuts, "is this too complicated?", security boundaries.

---

## 4. What matters when code is cheap

When writing code costs almost nothing, the scarce things are the ones code can't settle for you:

1. **Deciding what not to build.** Every feature is a permanent maintenance and coherence cost. Scope is now the main lever.
2. **Data models and contracts.** Schemas, stored data, public APIs, file formats, env vars — they outlive the code around them,
   and changing them means migrating real data and real users. Get these right; rewrite everything else freely.
3. **Irreversible and safety-critical decisions.** Security boundaries, permissions, what can reach production data. A wrong
   function is a quick fix; a leaked credential or a broken permission model isn't.
4. **Contact with reality.** Real data, real users, real failures. Generated code is plausible by construction, so the only
   reliable signal is running it against the world.
5. **Verification.** Tests, invariants, and review of the parts that matter. Cheap code makes it cheap to produce wrong code
   confidently.
6. **Coherence.** One way of doing each thing, written down where agents read it (conventions, memory, specs). Without it, cheap
   code drifts into many styles at once.
7. **Taste and judgement** about what the product should feel like, and what to copy from Foundry versus improve.
8. **For open source specifically:** documentation, a clean way to run it, a community and a reason to trust it. None of that is
   code, and all of it decides whether "a Foundry alternative" gets used.

---

## 5. Timeline

From git (119 commits since 2026-10-18) and the creation dates of the standing rules in Claude's memory — each one a
nitpick of the human's that became a rule.

**Project:**

| Dates | Phase |
|---|---|
| 10-18 → 10-21 | Scaffold: foundations, identity, Library, Gatekeeper, Catalog; Data Connection syncs |
| 10-22 → 10-24 | Frontend shell, logging, SDK pattern, audit, liveness, CatalogStorage, forms |
| 10-25 | Code Workspaces: IDE, sessions, preview, VS Code extension |
| 10-26 → 10-29 | Forge v1: builds, jobs, agent API, CI checks; Job spec → Recipe → Driver → Runtime |
| 10-30 → 10-31 | Jobs run for real in containers: inputs, output uploads, workbench bridge |
| 11-01 | Microservice split; shared kernel; domain types outside namespaces |
| 11-02 → 11-08 | Syncs onto Forge; resource lineage; Lineage Explorer |
| 11-09 | Durable events and DurableModule; build targets |
| 11-12 | Staleness, batched reads, dataset sidebar, raw JSON, schema editing; OSINT data |
| 11-13 | Ontology: spec, service, Ontology Studio; Forge outputs and targets as resources; Holocron and its index server |

**New standing rules per day:** 10-12→18: 2 · 10-22→23: 2 · **10-24: 6** · 10-25: 2 · 10-27: 2 · **10-29: 4** ·
**11-01: 10** · 11-02→04: 3 · 11-12: 2 · 11-13: 1.

**Reading:** rules arrive in bursts when conventions are being set (patterns, Forge's first renames, the microservice
split): 22 rules from 10-22 to 11-01, 6 since. The kind of input has moved from how code is written to naming what lasts,
scope, and catching Claude breaking rules already written down. Naming by iteration is a recurring cost (10-29 and 11-13).

---

## 6. Focus and parked ideas

**Current focus (2026-11-16):** Holocron again, now as a pipeline on Forge, so that actions can change objects. Decided: a merge job writes a merged dataset (the backing dataset plus the edits) into Holocron's own project, and the index job loads from it; edits live in a Postgres table that is never emptied; no changelog and no markings yet. Done: the Holocron account (`Identity.InternalUser.Holocron`) and its project (`Ontology.Holocron.PROJECT_RID`). Next: viewer for Holocron on each backing dataset, the publisher and the triggers, the merge job, the edits table, an object read path.

**Before that (2026-11-14 → 15):** scoped identity tokens and runtimes talking to each data owner directly; back to one process; action types' CRUD.

**Earlier focus:** Holocron — the ontology's indexing and storage (0→1). Done: the tabular index repository, the Forge
object-type output kind, the runtime body, the index login on Ontology's own route, Forge's own output locks with
outputs opened at claim. Next: the publisher, the `catalog:dataset:updated` listener, the end-to-end test.

**Parked** — ideas that came up while the focus was elsewhere, to pick up deliberately later:

| Parked | Idea | Domain | 0→1 / 1→n | Note |
|---|---|---|---|---|
| 2026-11-15 | A typography and text-hierarchy pass: one scale for titles, labels, body, descriptions and hints across apps and dialogs | Frontend / standard-ui | 1→n | Came up when the object type picker's description read as large as its title (fixed locally: text-xs, muted). Today sizes and weights are chosen per component |
| 2026-11-14 | Runtimes call each data owner directly, not through Forge: input read URLs and output uploads from Catalog's own runtime routes, Forge's runtime API gone. Forge only pins, locks, opens/commits/aborts, and mints a job token scoped to the job's pinned inputs and outputs, which Catalog and Holocron verify themselves | Forge / Catalog / Identity | 0→1 (a primitive: the scoped job token) | Today the job token is the starter's full user token (forge-runtimes.md §4, "narrowing later"), so Forge's job-running and input checks are its only scoping. Without a scope claim, Catalog would have to call Forge to check, a lower service depending on a higher one. Catalog transactions already record provenance {buildRid, jobRid} |
| 2026-11-14 | Forge output locks that wait instead of throwing: ~~open outputs at claim time, not build creation~~ (done, #46); a busy output requeues the job with a delay ("waiting for output") instead of a 409 failing the whole build | Forge | 0→1 | Now a queue on `forge.output_lock`, Forge's own. Before #46: Catalog and Holocron 409'd at once (one open transaction per dataset branch; the next version's table name). Foundry's jobs wait on the lock (from memory, unchecked). Cost: conflicts surface mid-build, no up-front reservation |
| 2026-11-14 (picked up 2026-11-16, #70 and #72, without the changelog) | OSv2-style Holocron: system-owned datasets hidden from users as pipeline stages (changelog → merge → index), incremental indexing (in-place upserts from Catalog's file changes, a row hash for snapshots, the 80% rule), Action edits with a durable store and replay, materializations | Holocron | 0→1 | Research in docs/research/palantir-foundry-object-storage-v2.md. Come back once Holocron indexes and fully reindexes when a backing dataset changes |
| 2026-11-13 | Generalise resource liveness: repositories check it by hand (`@Transactional` RID args, `isLive` in listings, `liveResources` in batches, `@RequireLive`) | Library / kernel | 0→1 (a primitive) | Options sketched: liveness in RLS read policies, `live_*` views, or a kernel query helper. Needs a one-page proposal |

---

## 7. Keeping it going

From here, each input is appended to §1 when it happens, with the same columns, and §2 is recounted. Worth adding over time:
whether a decision was later **reversed** (and who reversed it), and when a short-term "+" turned out to matter long-term.

## 8. Ablation, run 1 (2026-11-14)

A blind comparison by a fresh agent on the VM (`~/Desktop/quarry-ablation/report.md`, `values.md`,
`report-like-for-like.md`). `a` = Orrery: Claude alone, about 90 minutes, no human input after the prompt. `b` =
Quarry: 27 days with the human.

| | Orrery (a) | Quarry (b) |
|---|---|---|
| 13 pillars (of 130) | 83 | 75 |
| The comparer's own values (/10) | 5.84 | 5.71 |
| Features both have (of 130) | 97 | 86 |
| Verdict and personal choice | build on it, maintain it | "the one I admire more" |

- **Quarry won:** verifiability (7 vs 1), potential (8 vs 5), and security foundations (RLS, audit of reads and
  denials, containers). The comparer's values put 43% on correctness, security and tests, which made it close to a tie.
- **Quarry lost:** capability (no object read path, no second user, no Pipeline Builder), simplicity (16 concepts vs 8
  for one change), changeability (the same change took 11 min vs 2, and 16 files vs 10), operability (~6 GB idle in
  dev, tests leaking ~6 GB of servers per run).
- **The honest read:** the human's input bought foundations a reviewer admires, at the cost of product. In 27 days
  Quarry has less usable product than a 90-minute agent sprint. The sprint has no tests, no migrations and no README,
  and leaks markings. "I'd rather grow a's small, working product toward b's discipline than grow b's machinery toward
  a's product."
- **Not the planned evaluation:**
  - one comparer and one run;
  - very unequal time;
  - the human typed instructions to the comparer for the like-for-like report;
  - code judged by the comparer rather than the held-out tasks.

  Treat it as a strong signal, not a result.
