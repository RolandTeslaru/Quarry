# Quarry — Code-writing guidelines

These rules apply to all code written or changed in this repository. Follow them
when implementing features, scaffolding, refactoring, and fixing bugs. Scaffolding
must meet the same standard as finished code.

The user's explicit instructions take precedence. Next comes PretzelGraph
(`~/Desktop/Pretzel/PretzelGraph`), the user's own hand-written code and the
standard for code quality, frontend and backend: a pattern it uses overrides any
rule in this file or in an agent's memory. Before following a rule here that
stops you writing something, check how PretzelGraph does it. Preserve established
Quarry architecture and naming; adapt PretzelGraph's patterns to Quarry's domain
and Blueprint components.

## Local review

Implementing agents must follow [.agents/reviewers/README.md](.agents/reviewers/README.md).
For substantial changes, delegate design review before editing and spawn independent
architecture, craftsmanship and correctness subagents before handoff. Reviewers
never delegate. Use the assigned checkout throughout.

## Hard rule: no defensive noise

Trust the methods, services, pipes and state you call. Write only what the code
actually has to do. If something breaks, it's probably an upstream bug: let it
break downstream, loudly, so it gets noticed and fixed where it starts. Don't
hide it with a guard.

- Don't pre-check what the callee already enforces: existence, type, permission,
  liveness, validity, uniqueness. Let it throw.
- Don't re-parse or re-validate what a pipe, schema or caller already did.
- Don't guard against states your own code can't produce, such as a filter for
  `undefined` on a record entry written together with its key, a `?? []` on a
  value that is always set, or a check on what only your own worker sends.
- Don't hand-write an exception per edge case to reword another layer's error.
  Catch once, at the boundary where an error becomes a result.
- If a lookup is missing, add it to the service that owns the concept. Don't
  rebuild it inline.
- Before adding a check or an edge case anyway, ask the user.
- Build the base logic first. Don't design for a service being down, a lost
  reply, a retry or a crash between two commits while building or restructuring:
  resilience is a separate, later pass.

## Hard rule: plain, readable code

- A service's repositories and its `gatekeeper` are always `private`. Callers,
  controllers included, go through the service's own methods, even thin ones that
  only call the repository and shape the response, as PretzelGraph's services do.
  Never reach into another service's repository. The one exception is a field
  only a decorator uses: it stays non-private, with a comment naming the decorator
  (`readonly audit: AuditService, // @Audit's`).
- No dense one-liners: no ternary inside a template string or an exception, no
  `.map(x => cond ? { ...x, a } : x)`, no object literal with several fields on
  one line. Write `if`/`else`, one field per line.
- Don't mutate through an alias (`const step = steps[i]; step.status = …`).
  Replace the element where everyone can see it.
- A collection of IDs that isn't serialized is a `Set`, checked with `.has` — never
  an array checked with `.includes`. It stays an array only where it's stored as
  JSON or sent over HTTP (`JSON.stringify` drops a `Set`).
- Pass data in the shape it already has. Don't flatten a `Record` with
  `Object.values` to hand it to a helper that could take the `Record`. A callee
  that only iterates takes `Iterable<X>`; never build a `new Set` or `new Map`
  inside an argument.
- Collections looked up by ID are `Record<Id, X>`, read as `things[id]`, never
  `.find(t => t.id === id)`. A repository's results stay an array of objects
  carrying their RIDs; the caller keys them only where it looks them up.
- `map` and `Object.fromEntries` are welcome laid out vertically, one piece per line.
  What's banned is density: several operations, or a new structure, on one line.
- A repository operation's logic lives once, in the set-based plural `xMany` (one
  query); the scalar `x` calls it with one item. Never a loop of scalar calls: each
  `await this.trx…` is a round trip.
- No single-use private methods just to name a step: the step stays inline. A step
  gets its own method only when something else calls it, when it's a large
  self-contained block crowding the main flow (`ForgeJobRunnerService.getHandoff`),
  or when it's a named check (`assertSameFormat`). Pure helpers that don't need
  `this` are module functions below the class.
- Comments: none unless it says why: a constraint, an ordering, a reason the code
  can't show. Never restate the name, signature or code. When one is needed, it's
  one short line.
- Don't accrete. When a change adds to a file, reshape what's there so the file
  reads as one design, rather than bolting the new part on beside the old.

## 1. Inspect before writing

- Read the relevant design documents in `docs/design/` before changing a domain.
- Read neighboring implementations from end to end: domain contract, API client,
  controller, service, repository, SDK, and UI where applicable.
- Before substantial architectural changes, explain the proposed file layout,
  responsibility boundaries, and how the change fits existing patterns.
- Do not introduce a new abstraction merely because it is convenient to generate.
  Explain what concrete problem it solves and why the established pattern is
  insufficient before adding it.
- Preserve unrelated changes. Do not edit PretzelGraph or PretzelCloud while using
  them as references for Quarry.

## 2. Formatting and spacing are requirements

- Use four spaces for indentation in new TypeScript, TSX, JSON, and HTML files.
- Match the surrounding file's quote and semicolon conventions. New frontend
  TypeScript uses single quotes and no semicolons, matching the inspected
  PretzelGraph frontend examples. Do not rewrite unrelated code to enforce this.
- Put each statement on its own line. Never pack multiple assignments, state
  updates, function calls, or control-flow steps onto one line.
- Put each property of a nontrivial object or type on its own line.
- Separate logical steps with blank lines: reading state, validating, making an
  API call, updating state, invalidating queries, and returning a result.
- Separate class members, and top-level functions, with three blank lines. Leave a
  blank line after a class or namespace declaration before its first member, and
  after the signature of a method with several steps.
- Align related type fields, object properties, constructor parameters, the alias
  block and a run of related `const` declarations on their `=` or `:`, following
  the neighboring code. Do not align unrelated statements.
- Never add a formatter (Prettier or similar): it collapses the alignment and the
  three-line spacing.
- Section banners: a class with several groups of methods marks each group with a
  banner filled to column 120 (`// ── Reading ───…`), as `ViewService` does; a long
  method marks its numbered steps the same way (`// ─── 1. Handoff ───…`, as in
  `ForgeJobRunnerService.handle`).
- Keep lines around 120 characters where practical. Break expressions, argument
  lists, and JSX props at natural boundaries. Do not compress code to hit a file
  size or line-count target.
- Short getters and simple expression-bodied functions may remain on one line.
  Functions containing several steps must have readable blocks.
- Do not use nested ternaries for branching logic. Name the intermediate value or
  use explicit `if` or `switch` branches.

```ts
// Avoid
const data = await Source.get(api, rid); setState(s => { s.sources[rid] = data.source }); return data

// Use
const data = await Source.get(api, rid)

setState(state => {
    state.sources[rid] = data.source
})

return data
```

## 3. JSX must expose the component structure

- Use `return (...)` for JSX containing children, conditions, or multiple elements.
- Put meaningful nested elements on separate lines, indented to show ownership.
- Expand components with substantial props or callbacks across multiple lines.
- Keep conditionals and list rendering visibly separate from surrounding content.
- A simple leaf element may stay on one line. Do not put a form, dialog, table,
  component tree, or a long conditional expression on one line.
- Extract meaningful controls, branches, and sections into named components when
  they make the parent easier to understand. Do not extract every trivial element.
- Put nontrivial event-handler logic in a named function before the JSX.
- Give component props a named interface or type when they contain several fields.
  Do not crowd the function signature with a long inline props type.

```tsx
return (
    <FormGroup label='Name' labelFor={inputId}>
        <InputGroup
            id={inputId}
            value={name}
            onChange={handleNameChange}
        />
    </FormGroup>
)
```

## 4. Files have clear responsibilities

- Keep SDK assembly in `sdk.ts`, side-effectful operations in `actions/` (one
  file per group, the root class in `index.ts`), derived reads in `selectors.ts`, and feature UI in `ui/`.
- Split an actions folder by domain entity when one file becomes difficult to
  navigate. Do not create a folder hierarchy without enough code to justify it.
- Keep component rendering, schema/default-value helpers, hooks, and formatting
  utilities separate when they have distinct responsibilities.
- Do not accumulate unrelated components, hooks, domain operations, and utilities
  in a generic `common` file. A barrel may re-export focused implementations.
- Keep route modules focused on route configuration, data preparation, and page
  composition. Feature behavior belongs in its SDK and feature UI.
- Unit tests go in a `tests/` folder beside the code they test
  (`domain/Forge/tests/Build.test.ts`), never next to the source files. A server's
  integration tests stay in its package-level `test/` folder.

## 5. Types and names communicate the domain

- Reuse the domain types and API contracts from `@quarry/shared`.
- `<Domain>.Event` is reserved for realtime events (a channel and its event union, docs/design/realtime.md).
  Anything else named after events gets its own name — Audit's records are `Audit.AccessEvent`.
  A plain `<Domain>.Event` implies the usual transport, Redis. Another transport has its own base namespace that
  domains extend, as they extend `Realtime`: a runtime's stdio messages build on `Stdio` (`Stdio.Event`,
  `Stdio.Request.Base`), and Forge's calls are `Forge.Runtime.Run`.
- A domain concept is a namespace holding its zod `Schema` and its helpers. Its type
  is declared after the namespace — `export type Job = z.infer<typeof Job.Schema>` —
  and written `Forge.Job`, never `Forge.Job.Schema`. Nested concepts do the same
  inside their parent (`Build.Plan`, `Transaction.Opening`).
- Model a concept rather than repeating its shape inline: `Catalog.Transaction.Opening`,
  `Catalog.SignedUrl.Read` / `Write`. Prefer an enum that names its choices over a
  boolean (`Build.OnJobFailure`). Larger pure logic can live in the domain folder's
  `helpers.ts`, re-exported from the namespace (`Build.Plan.create`).
- A name says what something is and who it's for: `PlannedJob`, `enqueueJobs` /
  `withdrawJobs`, `getSignedReadUrls`, `externalInputs`. Avoid names that suggest the
  wrong effect (`startJobs` for something that only queues), and words that need
  context to resolve ("here").
- Name things in the domain's own words, never invented jargon (`actingView`, not
  `inForce`; no `planOne`, `detectAdded`). Name a function after what it takes and
  returns, not the caller's situation (`computeFilesSchema`, not
  `computeAddedFilesSchema`).
- The verb says what happens:
  - `get<Thing>` looks up, reads or derives. Never a bare noun (`getTemplates()`,
    not `templates()`). Functions that already name another verb keep it (`list`,
    `create`, `open`, `preview`). TanStack `query` definitions stay nouns.
  - `compute<Thing>` works something out from its inputs.
  - `assert<Thing>` refuses with an exception.
  - `start<Thing>` fires and forgets (`startBuild`). Something that waits or
    flips a row is a `claim`, `wake` or `mark`.
- Inside a feature service, its own repository is `repository`, and methods don't
  repeat the service's noun: `DatasetService.create`, reached as
  `catalog.datasets.create`, not `createDataset`; `jobs.get`, not `jobs.getJob`.
- An injected queue or durable-queue handle ends in `Queue` (`runJobQueue`):
  services are the suffix-less nouns in a constructor.
- Alias long domain names at the top of a service or repository, aligned:
  `import API = Keychain.API.Credential;`, `import Credential = Keychain.Credential;`.
- Never invent a near-copy of an existing type. Use the one that exists
  (`Storage.File`, not an `AddedFile` that is a `FileChange` without its `op`). A
  trimmed-down shape an endpoint needs lives on its request; type it as
  `X.API.Y.Request['field']`. Listing rows are the one modelled subset, `X.Meta`.
- A function takes the narrowest thing it uses: `assertSameFormat(files, schema)`,
  not the version that contains the files.
- A method taking a request destructures it on its first line, top level only:
  keep a nested object whole when its fields only make sense with its name in
  front (`target.resourceRids`).
- A shared schema built on a base uses the base's `generateSchema(param)` to combine
  them, then `.extend({...})` only for new fields. `.extend` overriding a base field
  drops its brand.
- Use domain RID types instead of plain strings when the value is a known RID.
  Name them `rid`, `sourceRid`, `datasetRid`, and similar; do not rename RIDs to IDs.
- Use explicit types for public action contracts, SDK state, and component props.
- Give every class member an explicit access modifier (`public`, `protected`, `private`), as the SDK
  classes and server services do.
  Allow inference for straightforward local values.
- Follow the `FeatureSDKImpl` / `FeatureSDK.State` / `FeatureSDK.Actions` pattern.
  Expose selectors through the same namespace when the SDK has selectors.
- Prefer names such as `source`, `request`, `state`, and `resources` over opaque
  abbreviations when the scope contains several steps.
- Do not use `any`, double casts, or non-null assertions to hide a missing check or
  an incorrect design. Validate unknown values at boundaries and narrow them.
- Name operational constants such as stale times, polling intervals, and request
  timeouts. Keep their meaning and units clear.

## 6. Follow the existing frontend state pattern

- Wrap feature state in typed SDK classes backed by Zustand and Immer.
- Give each app that needs shared UI state its own SDK and global store. Keep
  domain data in the owning domain SDK, linkable state such as search and version
  in the URL, and transient interactions local to the component.
- Register every SDK in the SDK container (`@quarry/standard-ui/SDKs/SDKManager`, tsyringe, after
  PretzelGraph): `@SDK('Name')` on the class, `export const XSDK = SDK.get<XSDKImpl>('Name')`. An SDK that
  needs another resolves it with `SDK.get<OtherSDKImpl>('Other')` and a type-only import, rather than
  importing its instance (which can close an import cycle) or wiring it from the other SDK's actions.
- Use the established shallow-equality store pattern for selectors returning
  arrays or objects. Do not create unstable subscriptions that repeatedly render.
- SDK classes assemble the store, action groups, selectors, and query
  definitions. Do not put every API call inline in the SDK class.
- Actions visibly perform their steps: call the shared API, update the store,
  invalidate relevant queries when necessary, and return the result.
- Group related actions by domain responsibility, such as `source`, `sync`, and
  `run`, as in PretzelGraph's entity-oriented action groups. An SDK with no
  groups (Auth) puts its actions on the root class directly.
- Each action group is a class extending `ActionGroup` (`@quarry/standard-ui/SDKs/core`, with the browser `log`;
  standard-ui's own SDKs use it too). The SDK's actions are a class
  too — `XActions extends ActionGroup` in `actions/index.ts`, holding the groups as fields
  (`public readonly source = new SourceActions(this.sdk)`) — and the SDK has `actions = new XActions(this)`.
  Callers keep `XSDK.actions.source.create(...)`.
  Each group names its log once, like a server service
  (`protected readonly log = log.withContext('DataConnection.Actions.Sync')`). A write action handles its own
  failure, as PretzelGraph's do: `try { … } catch (error) { this.log.error('create failed', describeError(error));
  NotificationSDK.toast.error("Couldn't create source", { description: errorMessage(error) }); throw error }`.
  Log `describeError(error)`, never the raw error (it carries the session token and request body). Rethrow,
  so the caller can still react (keep its dialog open). Reads (query functions) don't notify — their screen
  shows the failed load. Don't also show a notified failure inline.
- Do not add reducers just for symmetry. Direct Immer updates in actions are
  sufficient while state is shallow. Introduce reducers when nested state or
  genuinely shared transitions make them useful.
- Read `SDK.state` inside callbacks and asynchronous operations. Subscribe with
  `useStore` only to data the component needs for rendering.
- Selectors derive values; they do not fetch, mutate, or perform side effects.

## 7. TanStack Query owns request state

- Declare query keys, query functions, stale times, and polling policy in the SDK's
  `query` object. Do not duplicate them across components.
- Use `SDK.useWith(selector, query => [...])` to combine store selection with query
  subscriptions. Destructure individual query results into meaningful names.
- One `useWith` per SDK per component: every query a component reads from an SDK goes
  in that one call, beside its selector (`const [dataset, [datasetRequest,
  versionRequest]] = CatalogSDK.useWith(…)`), never a second call with `() => null`.
  A second call only when its queries depend on what the first one returned.
- Handle `isPending`, `isLoading`, `isFetching`, `error`, and `refetch` explicitly
  where the screen needs them. Distinguish initial loading from a background
  refresh; do not unnecessarily discard usable data during a refresh.
- Do not introduce a generic query-state renderer that obscures those decisions.
- Do not copy request status into Zustand or add parallel loading/error state for
  a query TanStack Query already manages.
- Keep shared domain data in the SDK store; TanStack Query manages request
  lifecycle, freshness, caching, retries, and prefetching.
- Store or cache only, per PretzelGraph: put an entity in the SDK store when it is
  shared by RID, read by several screens or SDKs, changed locally (by actions or
  other SDKs' events), or derived from by selectors (PretzelGraph: library metas,
  gateway connections, vault credentials). Leave read-only results that belong to
  one screen and its parameters in the query cache only: the action returns the
  response without `setState`, the selector is `() => null`, and the component
  reads `request.data` (PretzelGraph: publication history, resource-loader
  options; Quarry: dataset views and previews). Don't keep the same data in both.
- Use `fetch` when subsequent logic needs populated store state. Use `prefetch`
  for nonblocking preparation. Do not replace an awaited route dependency with
  fire-and-forget loading.
- Use the shared QuerySDK client and provider; do not create feature-specific
  QueryClient instances.

```tsx
const [projects, [projectsRequest]] = LibrarySDK.useWith(
    LibrarySDK.selectors.projects,
    query => [query.projects],
)

if (projectsRequest.isPending && projects.length === 0)
    return <ProjectsSkeleton />

if (projectsRequest.isError)
    return <ProjectsError error={projectsRequest.error} />
```

## 8. Routing and authentication follow PretzelGraph's patterns

- Use TanStack Router's file-based routes when wiring the frontend. Do not invent
  a parallel navigation system or use component state as a substitute for routes.
- Let the router plugin generate the route tree; never hand-edit generated output.
- An app's routes live in its own folder, `src/apps/<app>/routes/`, mounted at `/<app>` by
  `src/routes.config.ts`; `src/routes/` holds only the shell's routes (root, workspace layout, auth, playground).
- An app's folder: `definition.ts`, `routes/`, `components/`.
  - `routes/route.tsx` is the app's layout route: `<App.Root app={xApp}><Outlet /></App.Root>`, rendered once around
    every page of the app. Pages never render `App.Root`; they render the parts they fill (`App.Navbar`,
    `App.Content`, …) and read the app with `App.useApp()`.
  - The home (`/<app>`) is defined in `routes/index.tsx` itself, as `App.Home`; a resource page's route renders its
    page component from `components/`.
  - Everything else the app renders lives in `components/`.
  - A resource page's entry point is its route `loader`: on `enter` it awaits the owning SDK's `open(rid, xApp.id)` —
    one request returning the page's data and recording the audit `open` server-side, in the same transaction — with
    `pendingComponent: App.Pending`, `pendingMs: 0`, `preloadStaleTime: 0`, and `orNotFound`. A preload only
    prefetches the plain gets. Pages load through `open`; `get` is for everything else (pickers, breadcrumbs,
    refetches). New resource types get their own `POST …/:rid/open` (docs/design/audit.md §4).
- Pass typed auth state through router context. Put access checks in route
  `beforeLoad` hooks, with public paths explicitly identified.
- Initialize auth before protected route loaders run. Keep bootstrap/loading UI
  separate from the routed application.
- Distinguish session existence from workspace access: `hasSession` and
  `access: 'checking' | 'granted' | 'denied' | 'unreachable'`.
- A failed network request does not prove the user is signed out. Handle an
  unreachable API separately from an authentication or membership refusal.
- Keep GoTrue token handling in the shared auth client/API interceptor path.
  Components must not construct authorization headers themselves.
- Clear session-scoped SDK state and the shared query client centrally when auth
  ends. Review pending requests and subscriptions so old-session work cannot
  repopulate cleared state. Do not scatter cleanup across logout buttons.
- Do not add session wrappers, request frameworks, or auth abstractions without
  first explaining why the existing approach cannot handle the actual case.

## 9. UI and async behavior stay explicit

- A dialog renders one DialogSDK template from its first frame — never a loading dialog swapped for the real
  one, never a template switched on state. Swapping remounts the dialog, and its overlay's fade restarts (a
  flicker). Load inside it: the body or step shows a spinner, or an error with a retry, while data loads.
- Forms never hold their fields in `useState`. Every form is react-hook-form, as in PretzelGraph:
  `useForm<z.input<typeof Schema>, unknown, z.output<typeof Schema>>({ resolver: zodResolver(Schema), defaultValues })`,
  with `Schema` built from the shared request schema (`X.API.….Request.extend({ …messages… })`); fields through
  standard-ui's `Form.Field` / `Form.Item` / `Form.Label` / `Form.Control` / `Form.Message`; submit with
  `form.handleSubmit`; pending from `form.formState.isSubmitting`; a server error with `form.setError('root', …)`.
  A field that resets others (a template switch) uses `form.setValue`. `useState` is for UI state only.
- Use Blueprint for UI controls and Tailwind for layout and spacing. Reuse
  established Quarry components before adding wrappers around the library.
- Style with Tailwind and standard-ui's palette tokens only: no new CSS, no hex
  colours. Text roles, colours and dialog rules are in `docs/design/typography.md`.
- Clickable text and back links are `Button variant='minimal'` (`asChild` around a
  `Link`), never a hand-styled `Link` or `<button>`.
- Popovers, menus and pickers keep their pointer arrow; never `pointer={false}`.
  Clip an inner wrapper instead.
- Menu and select items hover grey (`--accent`) with the text unchanged; a primary
  tint is opt-in per item (`variant='primary'`).
- A component waits for all its queries behind one skeleton shaped like it; fields
  never pop in one by one.
- Follow the existing dialog ownership and composition pattern. Do not introduce
  another dialog framework or manager when one already exists.
- Dialogs belong to their SDK, as in PretzelGraph: `SDKs/<X>SDK/dialogs/<entity>-dialogs.tsx` exports
  `open<Verb><Entity>Dialog(args)`, which pushes the dialog (`DialogSDK.actions.push`); the dialog's
  component stays private to that file. `dialogs/index.ts` collects them in `_create<X>Dialogs_()`, grouped by
  the entity they're about, as the SDK's actions are, each named without it (`folder: { openCreate:
  openCreateFolderDialog }`); the SDK exposes `public readonly dialogs`. Screens call
  `XSDK.dialogs.folder.openCreate({ … })` — never push dialogs themselves, and never keep dialog components in
  `ui/`. Unlike PretzelGraph, whose dialogs are flat.
- Keep form validation, submission, pending state, success, and failure paths easy
  to identify. Do not hide them in dense callbacks or nested expressions.
- Keep credential values local to the form or operation that needs them. Do not
  persist revealed secrets in general SDK stores, query caches, or logs.
- Show actionable failures. Do not swallow errors silently or report success when
  an operation failed. A catch may omit duplicate UI reporting only when the
  responsible layer already reports the failure.

## 10. Preserve Quarry's backend boundaries

- Controllers validate contracts. Services own business operations and their
  transaction boundaries. Repositories own SQL.
- Only Quarry's one server (`platform/server`, every application's module in one
  process) accesses the application database. Workers and executors use the
  server's internal API contracts.
- An application reaches another only through its facade — the one service its
  module exports (`ForgeService`, `CatalogService`) — injected directly, never its
  sub-services, repositories or DB modules, and never its HTTP. Its `src/index.ts`
  exports only its module and facade, and other packages' paths map to that file
  alone (`package-boundaries.test.ts`). A facade exposes the sub-services other
  applications need as `public readonly` fields, and they're called through it
  (`forge.recipes.publish`, `catalog.datasets.get`); the facade itself keeps only
  what spans them. Inside an application, sub-services are used directly.
- Default to NestJS CLS `@Transactional()` on service methods that call a
  repository, including reads and thin wrappers. Also use it when a service
  coordinates database work across other services. Put access gates above it.
  Keep long-running external work outside the transaction and preserve deliberate
  independent commits, such as denial auditing.
- Keep `@Transactional()` above `@Repository.Operation()` on repository methods.
  Default propagation joins the current transaction on that connection, even
  across applications, or opens one for a standalone call. Await calls on the
  same transaction sequentially. A separate connection, such as Holocron's
  tabular index, has its own transaction.
- A repository can call its own methods. Access another service's repository
  only when its module explicitly exports it for that purpose, as with
  `AuditRepository.recordOpen`. Otherwise go through services.
- On the main database, `@Repository.Operation()` applies the first argument's
  identity under `quarry_user` or `quarry_service` and restores the caller's
  identity on return. Use `accepts` to restrict the permitted principal kinds.
- Preserve the caller's principal through service and repository calls. Use
  service principals only for actual system work.
- For atomic resource creation, put `@EnsureResource` below
  `@Transactional()` and `@Repository.Operation()`.
- Preserve RLS for plain row access. Use `@SecurityGate` or explicit assertions for
  business rules and effects RLS cannot express, as documented in Gatekeeper.
- Follow the existing liveness and `@AllowTrashed` rules instead of adding ad hoc
  checks or bypasses.
- A service method that finds nothing throws (`get` → `NotFoundException`); it
  doesn't return `null` for its callers to check. Repositories may return `null`.
- A method returns what it touched: `lock` returns the locked row, `insert` the
  inserted rows.

## 11. A service's structure

- One service per domain concept, one controller per audience. A concept's folder is
  `services/<concept>/`: its module, its service, its repository, and a
  `controllers/` folder with one controller per caller — `http.controller.ts`
  (users), `internal-http.controller.ts` (workers), `runtime-http.controller.ts`,
  `agent-http.controller.ts` — each with its own guard, registered by the module
  that provides its service. A new caller is a new controller, not a new service;
  a new service is for a new concept. Other applications aren't an audience: they
  inject the facade.
- The facade (`<App>Service`) is the service of the app's main concept, not a
  forwarder: `ForgeService` is builds, `CodeWorkspaceService` is workspaces. It is
  the app's entry point, so it sits at the root of `src/`, beside its module,
  `index.ts` and `<app>.db.ts`. Secondary concepts are sub-services in
  `src/services/<concept>/`. Its module's `exports` is its facade, nothing more.
  applications/forge/microservice is the reference. The guard, the request
  middleware and the kernel's modules are `KernelModule`'s, once per server — never
  repeated in an application.
- A schema's `XDB` namespace (rows, `toDomain`, `Tables`, `database`) lives in its own
  `<x>.db.ts`, never inside a repository file.
- API contract names: `X.API` is the main server's API (`Forge.API.CreateBuild`);
  `<Process>API` is a separate process's own HTTP server (`OSEnvironment.NodeAPI`);
  `<Some API>.Audience<Y>` is one non-user caller's routes on it
  (`OSEnvironment.API.AudienceNode`). Older names (`Forge.API.Agent`,
  `CodeWorkspace.API.Worker`) are renamed only when asked.

## 12. Comments, staging and verification

- No comment unless it says why. Keep it short, factual and one line. Put extended
  design explanations in documentation.
- A change that touches a service or repository also gets a small cleanup pass of
  that file: `public` on public members, three-line spacing, aliases, comments that
  only restate the code removed, dense lines expanded. Keep it behaviour-neutral.
- Stage your changes by hunk so the user can review the implementation in
  `git diff`. Stage Markdown files, tests, `*.module.ts` files and mechanical
  changes such as renames, imports, aliases, spacing, comments and configuration.
  When formatting and logic share a hunk, stage the formatting alone with an
  index-only patch. For example, split a signature across lines in the index
  while leaving its new types and implementation unstaged for review.
  Leave logic unstaged, even in files that also contain mechanical edits.
  Preserve unrelated work and its staging state.
- Do not add apology comments, conversation history, dated progress notes, or
  essays explaining routine code.
- Read the finished files before presenting them. Passing a formatter or
  typecheck does not establish readable code or architectural fit.
- Check every changed file for compressed statements, dense JSX, vague names,
  misplaced responsibilities, and unnecessary abstractions.
- While the user is still asking for changes, typecheck only. Run tests only when
  the user says they're done, and then only the touched files or workspace. Run a
  build when build wiring changes.
- Do not add tests that merely mirror formatting or trivial implementation details.
- Run `git diff --check` and inspect new files too. Preserve unrelated work.
- Report verification accurately: distinguish source inspection, typechecking,
  builds, mocked behavior, and live integration testing.
- Do not call a scaffold runnable until its entry point, routes, providers,
  styles, and startup commands are wired and verified.
