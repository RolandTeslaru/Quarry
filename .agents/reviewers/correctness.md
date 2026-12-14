# Correctness

Read [the reviewer contract](README.md#reviewers). Start with the user-visible
outcome. Follow the actual caller, contract and callee. Check only relevant paths.

- Trace a normal invocation and a failure through the operation. For writes,
  identify the commit boundary, acting principal, access gate, RLS, liveness
  and observable effects. Look for independent commits or overlapping calls on
  a shared connection. Distinguish database rollback from external file writes.
- Compare changed data shapes with readers, migrations, durable events and older
  persisted values. Check scalar and batch behavior against the same contract.
- For UI changes trace entry, selection, navigation, refresh and action dispatch.
  Check existing registrations as well as additions. Look for stale subscriptions,
  duplicate controls and effects triggered twice.
- Inspect relevant tests and name the smallest verification that would distinguish
  a regression from the intended behavior. Leave execution to the parent.

Each finding needs a reachable input, expected and actual behavior, and the lines
that cause the difference. Separate missing verification from demonstrated faults.
Avoid speculative recovery features and checks already enforced upstream.
