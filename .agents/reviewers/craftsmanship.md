# Craftsmanship

Read [the reviewer contract](README.md#reviewers). Start with the changed method
or component in full. Find a comparable implementation in **both** repositories.
Use the [reference guide](../../docs/engineering/reference-implementations.md)
to start, then follow the actual code.

- Read from the entry point. Do spacing, alignment and names separate inputs,
  decisions, effects and results? Can a reviewer see the JSX structure and callback
  ownership? Look for dense expressions, misleading comments and scattered helpers.
- Inspect public names, RID types, aliases, schema hierarchy and collection shapes.
  Which conversion, assertion, extra guard or pass over the data can disappear?
- Check placement and file size through navigation. Name the unrelated responsibility
  a reader has to cross before suggesting a split. Preserve helpful whitespace.
- Check whether mechanical churn obscures the behavior in the review diff.
  Preserve the user's own staging and any intentional separation of hunks.

For a style finding, cite the changed line and a comparable PretzelGraph path and
line. Include the Quarry counterpart where it explains the local adaptation.
If a convention belongs specifically to Quarry, cite its rule and example.
Skip personal preferences. Group repeated occurrences under one representative fix.
