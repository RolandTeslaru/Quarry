# Architecture

Read [the reviewer contract](README.md#reviewers). Trace one real use case end
to end and inspect the nearest existing feature. Which decisions does the caller
still need to make?

**Before implementation**, compare the proposed ownership, files and public types
with the existing primitives. Identify the smallest design that meets the user’s
goal. Point out a missing primitive only when concrete callers would share it.
Return a recommendation and any decision that materially needs the user. Stop there.

**After implementation**, check what actually shipped in the diff.

- Can a new resource reuse the versioning or storage path without copying services?
  Distinguish a required facade or permission boundary from conversion-only wrappers.
- Do the domain namespace, API, service, repository and SDK each own one decision?
  Look for existing decorators, registries and controls that already express it.
- Can a route restore shareable state? Does each shared store have multiple readers
  or a lifetime that requires it? Can component state or ordinary CSS do the rest?
- Does the public API express the user’s operation, including batch boundaries?
  Show the extra work a caller would have to repeat.

Cite the affected caller and the implementation that could own the behavior.
Respect choices the user has already settled.
