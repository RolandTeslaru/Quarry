# Engineering principles

Treat code as scarce. A reviewer pays for every extra concept, dependency and decision.
Keep the lines that make the work easy to follow.

- **Build on the platform.** Before adding a facility, find who already owns the
  behavior. A shared decorator, RID schema or SDK action can matter as much as a
  domain model. Look at two callers and identify the decision they can stop making.
- **Give concepts a hierarchy.** Let the public surface read as `Facade.Feature`.
  Keep generic behavior in the primitive and interpretation with the domain.
  Catalog can commit files for several resource types. A Dataset owns its tabular
  view. Repeating Catalog's transaction API to rename a field buys little.
- **Follow the user's operation.** Uploading several files together produces one
  version. Stream the bytes outside the database transaction, then publish the
  changes and item records together. Check the boundary from the caller's side.
- **Keep state with its readers.** A link carries search and version. An app SDK
  owns shared viewer preferences. One component can own a click or selection.
  Subscribe only to the values used to render. Prefer normal layout primitives
  when they express the behavior directly.
- **Write for the next person.** A reader should see the main path, the owner of
  each side effect and the shape of the data. Use spacing, names and file boundaries
  to expose those decisions. Measure a file by how easily a person can navigate it.
- **Ship a coherent slice.** Fix concrete problems in the requested change. Leave
  speculative extensions and unrelated cleanups out of the review.

When a correction generalizes, suggest one guideline or
[reference implementation](reference-implementations.md) for the implementing
agent to record when authorized. Keep one-off product preferences local to the feature.
